use super::{
    keyring::load_collection_key,
    wrap::{base64_data, unwrap_collection_key_trying_modes, wrap_collection_key},
};
use crate::sync::{
    profiles::now_secs,
    types::{SyncCollectionManifest, SyncError, SyncKeyPolicyMode, SyncResult},
};
use zeroize::Zeroizing;

/// Remove device unlock material without deleting collection metadata or encrypted records.
pub fn lock_collection_on_device(
    data_dir: &std::path::Path,
    provider: crate::sync::types::SyncProviderKind,
    forget: bool,
) -> SyncResult<SyncCollectionManifest> {
    let mut manifest = super::load_manifest(data_dir, provider)?.ok_or_else(|| {
        SyncError::new(
            "sync_collection_not_configured",
            "Set up Google encryption first.",
        )
    })?;
    super::clear_collection_key_cache(&manifest)?;
    manifest.key_cache_unlocked_at = None;
    if forget {
        manifest.remember_on_device = Some(false);
    }
    manifest.updated_at = now_secs();
    super::save_manifest(data_dir, &manifest)?;
    Ok(manifest)
}

/// Publish first, then save locally; restore the previous Drive wrap if the local commit fails.
pub async fn commit_passphrase_change<Upload, UploadFuture, Save>(
    previous: &SyncCollectionManifest,
    changed: &SyncCollectionManifest,
    mut upload: Upload,
    save: Save,
) -> SyncResult<()>
where
    Upload: FnMut(SyncCollectionManifest) -> UploadFuture,
    UploadFuture: std::future::Future<Output = SyncResult<()>>,
    Save: FnOnce(&SyncCollectionManifest) -> SyncResult<()>,
{
    upload(changed.clone()).await.map_err(|error| SyncError::new(
        "sync_collection_passphrase_change_upload_failed",
        format!("Could not confirm the Drive update. Keep both passphrases. If the new passphrase was accepted before the connection failed, use it to unlock again when online. {}", error.message),
    ))?;
    if let Err(error) = save(changed) {
        if upload(previous.clone()).await.is_err() {
            return Err(SyncError::new("sync_collection_passphrase_change_inconsistent", "Drive accepted the new passphrase, but this device could not save it or restore the previous Drive metadata. Keep both passphrases and unlock with the new passphrase when online."));
        }
        return Err(SyncError::new(
            "sync_collection_passphrase_change_save_failed",
            format!(
                "The local update failed. The previous Drive passphrase was restored. {}",
                error.message
            ),
        ));
    }
    Ok(())
}

/// Authenticate the authoritative wrap and prepare a new passphrase wrap without changing data or recovery keys.
pub fn prepare_passphrase_change(
    manifest: &SyncCollectionManifest,
    current_passphrase: &str,
    new_passphrase: &str,
) -> SyncResult<SyncCollectionManifest> {
    let key = Zeroizing::new(
        unwrap_collection_key_trying_modes(manifest, current_passphrase).map_err(|_| {
            SyncError::new(
                "sync_collection_passphrase_mismatch",
                "Current backup passphrase did not unlock the Drive backup.",
            )
        })?,
    );
    let cached = Zeroizing::new(load_collection_key(manifest)?);
    if *key != *cached {
        return Err(SyncError::new("sync_collection_key_mismatch", "The Drive backup does not match this device's unlock key. Lock and unlock Google encryption before changing its passphrase."));
    }
    let mut next = manifest.clone();
    next.key_policy_mode = SyncKeyPolicyMode::CustomPassphrase;
    let (salt, nonce, ciphertext) = wrap_collection_key(&next, &key, new_passphrase)?;
    next.key_wrap_salt = Some(base64_data(salt)?);
    next.key_wrap_nonce = Some(base64_data(nonce)?);
    next.key_wrap_ciphertext = Some(base64_data(ciphertext)?);
    next.updated_at = now_secs();
    Ok(next)
}
