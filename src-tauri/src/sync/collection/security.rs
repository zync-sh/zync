use super::{
    keyring::load_collection_key,
    manifest::{ManifestPublication, ManifestWriteError},
    wrap::{base64_data, unwrap_collection_key_trying_modes, wrap_collection_key},
};
use crate::sync::{
    profiles::now_secs,
    types::{SyncCollectionManifest, SyncError, SyncKeyPolicyMode, SyncResult},
};
use zeroize::Zeroizing;

/// Compare shared wrap fields and invalidate a stale lease; device preferences never cause conflicts.
pub fn check_key_wrap_snapshot(
    expected: &SyncCollectionManifest,
    remote: Option<&super::RemoteCollectionKeyWrapV1>,
) -> SyncResult<()> {
    let expected_wrap = super::remote_key_wrap_from_manifest(expected);
    let matches = match remote {
        Some(remote) => {
            serde_json::to_value(expected_wrap).ok() == serde_json::to_value(Some(remote)).ok()
        }
        None => expected.verified_passphrase_revision.is_none(),
    };
    if !matches {
        super::invalidate_collection_verification(expected);
        return Err(SyncError::new(
            "sync_collection_wrap_conflict",
            "Google encryption settings changed on Drive. Refresh from Drive, or explicitly retry using the latest settings. No changes were uploaded.",
        ));
    }
    Ok(())
}

/// Rebase only after explicit conflict acceptance, preserving the current remote slot not being changed.
pub fn reconcile_key_wrap_change(
    data_dir: &std::path::Path,
    manifest: &mut SyncCollectionManifest,
    remote: Option<&super::RemoteCollectionKeyWrapV1>,
    accept_remote_changes: bool,
) -> SyncResult<()> {
    if !accept_remote_changes {
        check_key_wrap_snapshot(manifest, remote)?;
    }
    if let Some(remote) = remote {
        super::reconcile_verified_wrap(data_dir, manifest, remote)?;
    } else if manifest.verified_passphrase_revision.is_some() {
        return Err(SyncError::new("sync_collection_remote_wrap_missing",
            "The current encryption key wrap is missing from Drive. Restore it before changing encryption settings."));
    }
    Ok(())
}

/// Explicit setup must authenticate an existing wrap instead of treating a remembered key as a password check.
pub fn validate_collection_passphrase(
    manifest: &SyncCollectionManifest,
    passphrase: &str,
) -> SyncResult<()> {
    let _key = Zeroizing::new(unwrap_collection_key_trying_modes(manifest, passphrase)?);
    Ok(())
}

/// Retain potentially active recovery material on uncertain publication without treating it as confirmed success.
pub fn recovery_rotation_response(
    status: crate::sync::types::SyncCollectionStatus,
    recovery_key: Option<String>,
    commit: SyncResult<()>,
) -> SyncResult<crate::sync::types::SyncCollectionSetupResult> {
    let incomplete_rotation = match commit {
        Ok(()) => None,
        Err(error) if recovery_key.is_some() && matches!(error.code,
            "sync_collection_recovery_rotation_inconsistent" | "sync_collection_recovery_rotation_upload_failed") => {
            Some(crate::sync::types::IncompleteRecoveryRotation {
                code: error.code,
                warning: format!("Recovery-key rotation is incomplete. The new key may already be active. Save this key and keep your previous recovery key until rotation is confirmed. {}", error.message),
            })
        }
        Err(error) => return Err(error),
    };
    Ok(crate::sync::types::SyncCollectionSetupResult {
        status,
        recovery_key,
        incomplete_rotation,
    })
}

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

/// Serialize best-effort disconnect cleanup with complete unlock and expiry transitions.
pub async fn clear_disconnected_collection_key_cache(
    data_dir: &std::path::Path,
    provider: crate::sync::types::SyncProviderKind,
) {
    let _operation = super::COLLECTION_SECURITY_LOCK.lock().await;
    if let Ok(Some(mut manifest)) = super::load_manifest(data_dir, provider) {
        let _ = super::clear_collection_key_cache(&manifest);
        manifest.key_cache_unlocked_at = None;
        manifest.updated_at = now_secs();
        let _ = super::save_manifest(data_dir, &manifest);
    }
}

/// Select actionable recovery guidance for the wrap being changed.
#[derive(Clone, Copy)]
pub enum KeyWrapChange {
    Passphrase,
    RecoveryKey,
}

/// Bound transaction failures to stable native error codes.
enum WrapFailure {
    Upload,
    Save,
    Inconsistent,
}

impl KeyWrapChange {
    /// Keep existing error codes while distinguishing password and recovery-key operations.
    fn error(self, stage: WrapFailure, message: String) -> SyncError {
        let code = match (self, stage) {
            (Self::Passphrase, WrapFailure::Upload) => {
                "sync_collection_passphrase_change_upload_failed"
            }
            (Self::Passphrase, WrapFailure::Save) => {
                "sync_collection_passphrase_change_save_failed"
            }
            (Self::Passphrase, WrapFailure::Inconsistent) => {
                "sync_collection_passphrase_change_inconsistent"
            }
            (Self::RecoveryKey, WrapFailure::Upload) => {
                "sync_collection_recovery_rotation_upload_failed"
            }
            (Self::RecoveryKey, WrapFailure::Save) => {
                "sync_collection_recovery_rotation_save_failed"
            }
            (Self::RecoveryKey, WrapFailure::Inconsistent) => {
                "sync_collection_recovery_rotation_inconsistent"
            }
        };
        SyncError::new(code, message)
    }

    /// Explain how to retain access when publication or rollback could not be confirmed.
    fn recovery_hint(self) -> &'static str {
        match self { Self::Passphrase => "Keep both passphrases and try them when unlocking online.", Self::RecoveryKey => "Keep your previous recovery key and retry regeneration while Google encryption remains unlocked." }
    }
}

/// Publish remotely, then locally; restore published local changes before rolling back Drive.
pub async fn commit_key_wrap_change<Upload, UploadFuture, Save>(
    operation: KeyWrapChange,
    previous: &SyncCollectionManifest,
    changed: &SyncCollectionManifest,
    mut upload: Upload,
    mut save: Save,
) -> SyncResult<()>
where
    Upload: FnMut(SyncCollectionManifest, SyncCollectionManifest) -> UploadFuture,
    UploadFuture: std::future::Future<Output = SyncResult<()>>,
    Save: FnMut(&SyncCollectionManifest) -> Result<(), ManifestWriteError>,
{
    upload(previous.clone(), changed.clone())
        .await
        .map_err(|error| {
            if error.code == "sync_collection_wrap_conflict" {
                return error;
            }
            operation.error(
                WrapFailure::Upload,
                format!(
                    "Could not confirm the Drive update. {} {}",
                    operation.recovery_hint(),
                    error.message
                ),
            )
        })?;
    if let Err(write_error) = save(changed) {
        if write_error.publication != ManifestPublication::NotPublished && save(previous).is_err() {
            return Err(operation.error(WrapFailure::Inconsistent, format!("The Drive update was accepted, but restoring the local encryption metadata could not be confirmed. {}", operation.recovery_hint())));
        }
        if upload(changed.clone(), previous.clone()).await.is_err() {
            return Err(operation.error(WrapFailure::Inconsistent, format!("The local update failed and restoring the previous Drive metadata could not be confirmed. {}", operation.recovery_hint())));
        }
        return Err(operation.error(
            WrapFailure::Save,
            format!(
                "The local update failed. The previous Drive encryption metadata was restored. {}",
                write_error.error.message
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
    next.verified_passphrase_revision = Some(super::freshness::passphrase_wrap_revision(&next)?);
    next.updated_at = now_secs();
    Ok(next)
}
