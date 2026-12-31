use super::super::profiles::now_secs;
use super::super::types::{SyncCollectionManifest, SyncError, SyncResult};
use super::manifest::{
    save_manifest, save_manifest_checked, ManifestPublication, ManifestWriteError,
};
use base64::Engine;

pub const SYNC_COLLECTION_KEY_CACHE_TTL_SECS: u64 = 12 * 60 * 60;
use std::collections::HashMap;
use std::path::Path;
use std::sync::{Mutex, OnceLock};
use zeroize::Zeroizing;

/// Session-only keys never leave this process and are zeroized when forgotten.
pub(super) fn session_keys() -> &'static Mutex<HashMap<String, Zeroizing<[u8; 32]>>> {
    static KEYS: OnceLock<Mutex<HashMap<String, Zeroizing<[u8; 32]>>>> = OnceLock::new();
    KEYS.get_or_init(|| Mutex::new(HashMap::new()))
}

#[cfg(not(test))]
const SYNC_COLLECTION_KEYRING_SERVICE: &str = "Zync Sync Collection Keys";

/// Load a key from the selected session or OS credential store without falling back across policies.
pub fn load_collection_key(manifest: &SyncCollectionManifest) -> SyncResult<[u8; 32]> {
    let account = collection_key_account(manifest);
    if manifest.remember_on_device == Some(false) {
        if !collection_key_cache_metadata_fresh(manifest) {
            return Err(SyncError::new(
                "sync_collection_key_missing",
                "The Google encryption unlock period has expired.",
            ));
        }
        if let Some(key) = session_keys()
            .lock()
            .map_err(|_| {
                SyncError::new(
                    "sync_collection_session_failed",
                    "Session key storage is unavailable",
                )
            })?
            .get(&account)
        {
            return Ok(**key);
        }
        return Err(SyncError::new(
            "sync_collection_key_missing",
            "Unlock Google encryption on this device first.",
        ));
    }
    let encoded = load_collection_key_secret(&account)?;
    decode_collection_key(&encoded)
}

/// Check whether the selected device cache currently contains a usable key.
#[cfg_attr(not(test), allow(dead_code))]
pub fn is_collection_key_cached(manifest: &SyncCollectionManifest) -> bool {
    load_collection_key(manifest).is_ok()
}

pub fn collection_key_cache_metadata_fresh(manifest: &SyncCollectionManifest) -> bool {
    let Some(anchor) = manifest.key_cache_unlocked_at else {
        return false;
    };
    let ttl = manifest
        .key_cache_ttl_secs
        .unwrap_or(SYNC_COLLECTION_KEY_CACHE_TTL_SECS);
    now_secs().saturating_sub(anchor) < ttl
}

/// Remove both session-only and OS-remembered unlock material.
pub fn clear_collection_key_cache(manifest: &SyncCollectionManifest) -> SyncResult<()> {
    super::freshness::invalidate_collection_verification(manifest);
    remove_collection_key_cache(manifest)
}

/// Remove stale key material during reconciliation without cancelling that verification's own generation.
pub(super) fn remove_collection_key_cache(manifest: &SyncCollectionManifest) -> SyncResult<()> {
    let account = collection_key_account(manifest);
    session_keys()
        .lock()
        .map_err(|_| {
            SyncError::new(
                "sync_collection_session_failed",
                "Session key storage is unavailable",
            )
        })?
        .remove(&account);
    delete_collection_key_secret(&account)
}

pub fn enforce_collection_key_cache_ttl(
    data_dir: &Path,
    manifest: &mut SyncCollectionManifest,
) -> SyncResult<bool> {
    // No unlock anchor means nothing to expire — avoid clear+save churn.
    if manifest.key_cache_unlocked_at.is_none() {
        return Ok(false);
    }
    if collection_key_cache_metadata_fresh(manifest) {
        return Ok(false);
    }

    let now = now_secs();
    clear_collection_key_cache(manifest)?;
    manifest.key_cache_unlocked_at = None;
    manifest.updated_at = now;
    save_manifest(data_dir, manifest)?;
    Ok(true)
}

pub(super) fn persist_collection_key(
    manifest: &SyncCollectionManifest,
    key: &[u8; 32],
) -> SyncResult<()> {
    let account = collection_key_account(manifest);
    let encoded = base64::engine::general_purpose::STANDARD.encode(key);
    save_collection_key_secret(&account, &encoded)?;
    Ok(())
}

/// Commit the selected cache policy with manifest rollback on a failed local write.
pub(super) fn persist_collection_key_and_manifest(
    data_dir: &Path,
    manifest: &SyncCollectionManifest,
    key: &[u8; 32],
) -> SyncResult<()> {
    persist_collection_key_and_manifest_using(data_dir, manifest, key, save_manifest_checked)
}

/// Keep credential storage consistent with read-back state, including errors after publication.
pub(super) fn persist_collection_key_and_manifest_using<Save>(
    data_dir: &Path,
    manifest: &SyncCollectionManifest,
    key: &[u8; 32],
    save: Save,
) -> SyncResult<()>
where
    Save: FnOnce(&Path, &SyncCollectionManifest) -> Result<(), ManifestWriteError>,
{
    let account = collection_key_account(manifest);
    let previous_secret = load_optional_collection_key_secret(&account)?;
    let mut session = session_keys().lock().map_err(|_| {
        SyncError::new(
            "sync_collection_session_failed",
            "Session key storage is unavailable",
        )
    })?;
    if manifest.remember_on_device.unwrap_or(true) {
        persist_collection_key(manifest, key)?;
    } else {
        delete_collection_key_secret(&account)?;
    }
    if let Err(write_error) = save(data_dir, manifest) {
        let error = write_error.error;
        if write_error.publication == ManifestPublication::Published {
            if manifest.remember_on_device == Some(false) {
                session.insert(account, Zeroizing::new(*key));
            } else {
                session.remove(&account);
            }
            return Err(SyncError::new("sync_collection_write_not_durable", format!("Unlock settings were published but their durability could not be confirmed. Unlock storage matches the published settings. {}", error.message)));
        }
        if write_error.publication == ManifestPublication::Unknown {
            session.remove(&account);
            let cleanup = delete_collection_key_secret(&account);
            return Err(SyncError::new("sync_collection_manifest_state_unknown", format!("The saved unlock policy could not be verified. Unlock again after resolving the storage error. {}{}", error.message, cleanup.err().map(|e| format!(" Removing remembered unlock also failed: {}", e.message)).unwrap_or_default())));
        }
        let rollback_result = match previous_secret {
            Some(secret) => save_collection_key_secret(&account, &secret),
            None => delete_collection_key_secret(&account),
        };
        if let Err(rollback_error) = rollback_result {
            return Err(SyncError::new(
                "sync_collection_keyring_rollback_failed",
                format!(
                    "{}; additionally failed to restore the previous cached sync key: {}",
                    error.message, rollback_error.message
                ),
            ));
        }
        return Err(error);
    }
    if manifest.remember_on_device == Some(false) {
        session.insert(account, Zeroizing::new(*key));
    } else {
        session.remove(&account);
    }
    Ok(())
}

pub(super) fn decode_collection_key(encoded: &str) -> SyncResult<[u8; 32]> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded)
        .map_err(|e| {
            SyncError::new(
                "sync_collection_key_decode_failed",
                format!("Failed to decode sync collection key: {e}"),
            )
        })?;
    let key: [u8; 32] = bytes
        .as_slice()
        .try_into()
        .map_err(|_| SyncError::new("sync_collection_key_decode_failed", "Invalid key size"))?;
    Ok(key)
}

pub(super) fn collection_key_account(manifest: &SyncCollectionManifest) -> String {
    format!(
        "{}:{}",
        manifest.provider.to_ascii_lowercase(),
        manifest.sync_collection_id
    )
}

#[cfg(not(test))]
pub(super) fn load_collection_key_secret(account: &str) -> SyncResult<String> {
    let entry = keyring::Entry::new(SYNC_COLLECTION_KEYRING_SERVICE, account)
        .map_err(|e| SyncError::new("sync_collection_keyring_failed", e.to_string()))?;
    entry
        .get_password()
        .map_err(|e| SyncError::new("sync_collection_keyring_failed", e.to_string()))
}

#[cfg(not(test))]
fn load_optional_collection_key_secret(account: &str) -> SyncResult<Option<String>> {
    let entry = keyring::Entry::new(SYNC_COLLECTION_KEYRING_SERVICE, account)
        .map_err(|e| SyncError::new("sync_collection_keyring_failed", e.to_string()))?;
    match entry.get_password() {
        Ok(secret) => Ok(Some(secret)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(SyncError::new(
            "sync_collection_keyring_failed",
            error.to_string(),
        )),
    }
}

#[cfg(not(test))]
fn save_collection_key_secret(account: &str, value: &str) -> SyncResult<()> {
    let entry = keyring::Entry::new(SYNC_COLLECTION_KEYRING_SERVICE, account)
        .map_err(|e| SyncError::new("sync_collection_keyring_failed", e.to_string()))?;
    entry
        .set_password(value)
        .map_err(|e| SyncError::new("sync_collection_keyring_failed", e.to_string()))
}

#[cfg(not(test))]
fn delete_collection_key_secret(account: &str) -> SyncResult<()> {
    let entry = keyring::Entry::new(SYNC_COLLECTION_KEYRING_SERVICE, account)
        .map_err(|e| SyncError::new("sync_collection_keyring_failed", e.to_string()))?;
    match entry.delete_credential() {
        Ok(()) => Ok(()),
        Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(SyncError::new(
            "sync_collection_keyring_failed",
            error.to_string(),
        )),
    }
}

#[cfg(test)]
pub(super) fn load_collection_key_secret(account: &str) -> SyncResult<String> {
    let store = key_store();
    let lock = store.lock().map_err(|_| {
        SyncError::new(
            "sync_collection_keyring_failed",
            "test key store lock poisoned",
        )
    })?;
    lock.get(account)
        .cloned()
        .ok_or_else(|| SyncError::new("sync_collection_keyring_failed", "key not found"))
}

#[cfg(test)]
fn load_optional_collection_key_secret(account: &str) -> SyncResult<Option<String>> {
    let store = key_store();
    let lock = store.lock().map_err(|_| {
        SyncError::new(
            "sync_collection_keyring_failed",
            "test key store lock poisoned",
        )
    })?;
    Ok(lock.get(account).cloned())
}

#[cfg(test)]
pub(super) fn save_collection_key_secret(account: &str, value: &str) -> SyncResult<()> {
    let store = key_store();
    let mut lock = store.lock().map_err(|_| {
        SyncError::new(
            "sync_collection_keyring_failed",
            "test key store lock poisoned",
        )
    })?;
    lock.insert(account.to_string(), value.to_string());
    Ok(())
}

#[cfg(test)]
fn delete_collection_key_secret(account: &str) -> SyncResult<()> {
    let store = key_store();
    let mut lock = store.lock().map_err(|_| {
        SyncError::new(
            "sync_collection_keyring_failed",
            "test key store lock poisoned",
        )
    })?;
    lock.remove(account);
    Ok(())
}

#[cfg(test)]
pub(super) fn key_store() -> &'static std::sync::Mutex<std::collections::HashMap<String, String>> {
    static STORE: std::sync::OnceLock<std::sync::Mutex<std::collections::HashMap<String, String>>> =
        std::sync::OnceLock::new();
    STORE.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()))
}
