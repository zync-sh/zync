use super::{
    keyring::remove_collection_key_cache,
    manifest::save_manifest_checked,
    unlock_collection_key_with_passphrase, unlock_collection_key_with_recovery_key,
    wrap::{
        apply_remote_key_wrap_to_manifest, remote_key_wrap_from_manifest, RemoteCollectionKeyWrapV1,
    },
};
use crate::sync::types::{
    SyncCollectionManifest, SyncCollectionUnlockArgs, SyncError, SyncProviderKind, SyncResult,
};
use base64::Engine;
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::{Duration, Instant},
};

/// A recent online check can be reused only inside this process and for this exact passphrase wrap.
pub const WRAP_VERIFICATION_TTL: Duration = Duration::from_secs(5 * 60);

struct VerifiedWrap {
    revision: String,
    checked_at: Instant,
    generation: u64,
}

type LeaseKey = (PathBuf, String, String);

/// Keep verification leases separate from the persisted unlock lifetime and OS credential store.
fn leases() -> &'static Mutex<HashMap<LeaseKey, VerifiedWrap>> {
    static LEASES: OnceLock<Mutex<HashMap<LeaseKey, VerifiedWrap>>> = OnceLock::new();
    LEASES.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Retain invalidation generations even after leases are removed, fencing delayed remote responses.
fn generations() -> &'static Mutex<HashMap<(String, String), u64>> {
    static GENERATIONS: OnceLock<Mutex<HashMap<(String, String), u64>>> = OnceLock::new();
    GENERATIONS.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Scope cancellation to the same provider and collection as key-cache invalidation.
fn generation_key(manifest: &SyncCollectionManifest) -> (String, String) {
    (
        manifest.provider.clone(),
        manifest.sync_collection_id.clone(),
    )
}

/// Read the current verification generation without granting a lease.
fn generation(manifest: &SyncCollectionManifest) -> u64 {
    *generations()
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .entry(generation_key(manifest))
        .or_default()
}

/// Reject a response that began before a reconnect, lock, or newer verification invalidated it.
fn ensure_generation(manifest: &SyncCollectionManifest, expected: u64) -> SyncResult<()> {
    if generation(manifest) != expected {
        return Err(SyncError::new(
            "sync_collection_verification_superseded",
            "Google encryption verification was superseded. Please retry.",
        ));
    }
    Ok(())
}

/// Include the installation path so independent profiles never share an online verification lease.
fn lease_key(data_dir: &Path, manifest: &SyncCollectionManifest) -> LeaseKey {
    (
        data_dir.to_path_buf(),
        manifest.provider.clone(),
        manifest.sync_collection_id.clone(),
    )
}

/// Derive a revision from existing wrap fields, including changes published by older clients.
/// Recovery-slot rotation and local cache-policy changes do not change the passphrase revision.
pub fn passphrase_wrap_revision(manifest: &SyncCollectionManifest) -> SyncResult<String> {
    let wrap = remote_key_wrap_from_manifest(manifest).ok_or_else(|| {
        SyncError::new(
            "sync_collection_key_wrap_missing",
            "Google encryption metadata has no passphrase wrap.",
        )
    })?;
    let bytes = serde_json::to_vec(&(
        wrap.version,
        wrap.provider,
        wrap.sync_collection_id,
        wrap.key_policy_mode,
        wrap.key_wrap_salt,
        wrap.key_wrap_nonce,
        wrap.key_wrap_ciphertext,
    ))
    .map_err(|_| {
        SyncError::new(
            "sync_collection_key_wrap_invalid",
            "Could not identify the Google encryption revision.",
        )
    })?;
    Ok(base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(&Sha256::digest(bytes)[..]))
}

/// A monotonic lease expires at its boundary and is never restored from a disk timestamp.
fn lease_fresh(lease: &VerifiedWrap, revision: &str, now: Instant) -> bool {
    lease.revision == revision
        && now
            .checked_duration_since(lease.checked_at)
            .is_some_and(|age| age < WRAP_VERIFICATION_TTL)
}

/// Check freshness without performing I/O or accepting a lease for superseded local metadata.
pub fn collection_wrap_verification_fresh(
    data_dir: &Path,
    manifest: &SyncCollectionManifest,
) -> bool {
    let Ok(revision) = passphrase_wrap_revision(manifest) else {
        return false;
    };
    if manifest.verified_passphrase_revision.as_deref() != Some(revision.as_str()) {
        return false;
    }
    let generations = generations()
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let current = generations
        .get(&generation_key(manifest))
        .copied()
        .unwrap_or_default();
    leases()
        .lock()
        .ok()
        .and_then(|entries| {
            entries.get(&lease_key(data_dir, manifest)).map(|lease| {
                lease.generation == current && lease_fresh(lease, &revision, Instant::now())
            })
        })
        .unwrap_or(false)
}

/// Forget every lease for this collection when its unlock material is removed or a check fails.
pub fn invalidate_collection_verification(manifest: &SyncCollectionManifest) -> u64 {
    let mut generations = generations()
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let generation = generations.entry(generation_key(manifest)).or_default();
    *generation = generation.wrapping_add(1);
    if let Ok(mut entries) = leases().lock() {
        entries.retain(|(_, provider, id), _| {
            provider != &manifest.provider || id != &manifest.sync_collection_id
        });
    }
    *generation
}

/// Bind an acknowledged remote wrap to the local manifest before granting an in-memory lease.
pub fn record_collection_verification(
    data_dir: &Path,
    manifest: &mut SyncCollectionManifest,
) -> SyncResult<()> {
    let expected = generation(manifest);
    record_verification_at(data_dir, manifest, expected)
}

/// Fence old acknowledgements before replacing credentials; retain the guard through persistence and publication.
pub async fn begin_collection_credential_change(
    data_dir: &Path,
    provider: SyncProviderKind,
) -> SyncResult<tokio::sync::MutexGuard<'static, ()>> {
    let operation = super::COLLECTION_SECURITY_LOCK.lock().await;
    if let Some(manifest) = super::load_manifest(data_dir, provider)? {
        invalidate_collection_verification(&manifest);
    }
    Ok(operation)
}

/// Publish only in the originating generation; hold the generation guard through lease insertion.
fn record_verification_at(
    data_dir: &Path,
    manifest: &mut SyncCollectionManifest,
    expected: u64,
) -> SyncResult<()> {
    let generations = generations()
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    if generations
        .get(&generation_key(manifest))
        .copied()
        .unwrap_or_default()
        != expected
    {
        return Err(SyncError::new(
            "sync_collection_verification_superseded",
            "Google encryption verification was superseded. Please retry.",
        ));
    }
    let revision = passphrase_wrap_revision(manifest)?;
    if manifest.verified_passphrase_revision.as_deref() != Some(revision.as_str()) {
        let mut next = manifest.clone();
        next.verified_passphrase_revision = Some(revision.clone());
        save_manifest_checked(data_dir, &next).map_err(|error| error.error)?;
        *manifest = next;
    }
    leases()
        .lock()
        .map_err(|_| {
            SyncError::new(
                "sync_collection_verification_failed",
                "Google encryption verification is unavailable.",
            )
        })?
        .insert(
            lease_key(data_dir, manifest),
            VerifiedWrap {
                revision,
                checked_at: Instant::now(),
                generation: expected,
            },
        );
    Ok(())
}

/// Replace stale local metadata and remove both remembered and session keys before accepting a new revision.
pub fn reconcile_verified_wrap(
    data_dir: &Path,
    manifest: &mut SyncCollectionManifest,
    remote: &RemoteCollectionKeyWrapV1,
) -> SyncResult<()> {
    let expected = invalidate_collection_verification(manifest);
    reconcile_wrap_at(data_dir, manifest, remote, expected)
}

/// Reconcile a remote response without changing its cancellation generation or reviving invalidated leases.
fn reconcile_wrap_at(
    data_dir: &Path,
    manifest: &mut SyncCollectionManifest,
    remote: &RemoteCollectionKeyWrapV1,
    expected: u64,
) -> SyncResult<()> {
    ensure_generation(manifest, expected)?;
    let mut next = manifest.clone();
    apply_remote_key_wrap_to_manifest(&mut next, remote)?;
    let revision = passphrase_wrap_revision(&next)?;
    let changed = passphrase_wrap_revision(manifest).ok().as_deref() != Some(revision.as_str())
        || manifest
            .verified_passphrase_revision
            .as_ref()
            .is_some_and(|previous| previous != &revision);
    if changed {
        remove_collection_key_cache(manifest)?;
        next.key_cache_unlocked_at = None;
    }
    next.verified_passphrase_revision = Some(revision);
    if serde_json::to_value(&next).ok() != serde_json::to_value(&*manifest).ok() {
        save_manifest_checked(data_dir, &next).map_err(|error| error.error)?;
    }
    *manifest = next;
    record_verification_at(data_dir, manifest, expected)
}

/// Verify Drive before admitting cached keys; network failures never extend an expired lease.
pub async fn verify_collection_wrap<Fetch, FetchFuture>(
    data_dir: &Path,
    manifest: &mut SyncCollectionManifest,
    force: bool,
    fetch: Fetch,
) -> SyncResult<()>
where
    Fetch: FnOnce() -> FetchFuture,
    FetchFuture: std::future::Future<Output = SyncResult<Option<RemoteCollectionKeyWrapV1>>>,
{
    if !force && collection_wrap_verification_fresh(data_dir, manifest) {
        return Ok(());
    }
    let expected = invalidate_collection_verification(manifest);
    let remote = fetch().await.map_err(verification_read_error)?.ok_or_else(|| SyncError::new(
        "sync_collection_remote_wrap_missing",
        "The Google encryption key wrap is missing from Drive. Unlock to publish legacy metadata, or restore the current key wrap if this backup was already verified.",
    ))?;
    reconcile_wrap_at(data_dir, manifest, &remote, expected)
}

/// Add verification context without losing the provider's actionable failure reason or stable error code.
fn verification_read_error(error: SyncError) -> SyncError {
    let reason = if error.message.trim().is_empty() {
        format!("Drive metadata read failed ({}).", error.code)
    } else {
        error.message
    };
    SyncError::new(
        error.code,
        format!("Cannot verify the current Google encryption settings. {reason}"),
    )
}

/// Authenticate only after reading Drive, including recovery unlock; publish legacy wraps only after explicit authentication.
/// The IPC caller validates passphrase length before entering this shared lifecycle boundary.
pub async fn unlock_verified_collection<Fetch, FetchFuture, Publish, PublishFuture>(
    data_dir: &Path,
    manifest: &mut SyncCollectionManifest,
    args: &SyncCollectionUnlockArgs,
    fetch: Fetch,
    publish: Publish,
) -> SyncResult<()>
where
    Fetch: FnOnce() -> FetchFuture,
    FetchFuture: std::future::Future<Output = SyncResult<Option<RemoteCollectionKeyWrapV1>>>,
    Publish: FnOnce(SyncCollectionManifest) -> PublishFuture,
    PublishFuture: std::future::Future<Output = SyncResult<()>>,
{
    let expected = invalidate_collection_verification(manifest);
    let remote = fetch().await.map_err(verification_read_error)?;
    ensure_generation(manifest, expected)?;
    let legacy = remote.is_none() && manifest.verified_passphrase_revision.is_none();
    if let Some(remote) = remote {
        reconcile_wrap_at(data_dir, manifest, &remote, expected)?;
    } else if !legacy {
        return Err(SyncError::new("sync_collection_remote_wrap_missing", "The current encryption key wrap is missing from Drive. Restore it before unlocking this backup."));
    }
    manifest.remember_on_device = args.remember_on_device.or(manifest.remember_on_device);
    let recovery = args
        .recovery_key
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    if let Some(recovery) = recovery {
        unlock_collection_key_with_recovery_key(data_dir, manifest, recovery)?;
    } else {
        let passphrase = args
            .passphrase
            .as_deref()
            .map(str::trim)
            .unwrap_or_default();
        unlock_collection_key_with_passphrase(data_dir, manifest, passphrase)?;
    }
    if legacy {
        publish(manifest.clone()).await?;
    }
    record_verification_at(data_dir, manifest, expected)
}

#[cfg(test)]
mod tests;
