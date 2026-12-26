use super::{
    keyring::{collection_key_account, load_collection_key_secret, session_keys},
    lifecycle::setup_manifest_with_remember,
    security::{commit_passphrase_change, prepare_passphrase_change},
    wrap::{unwrap_collection_key_trying_modes, unwrap_collection_key_with_recovery_key},
    *,
};
use crate::sync::types::{SyncError, SyncKeyPolicyMode, SyncProviderKind};
use std::cell::{Cell, RefCell};

/// Build an isolated collection without using the real operating-system credential store.
fn fixture(
    remember: bool,
) -> (
    tempfile::TempDir,
    super::lifecycle::SyncCollectionSetupOutcome,
) {
    let dir = tempfile::tempdir().unwrap();
    let outcome = setup_manifest_with_remember(
        dir.path(),
        SyncProviderKind::Google,
        SyncKeyPolicyMode::LocalPassphrase,
        "old-passphrase",
        true,
        None,
        None,
        None,
        Some(remember),
    )
    .unwrap();
    (dir, outcome)
}

#[test]
fn session_only_unlock_never_persists_and_is_lost_when_process_session_ends() {
    let (_dir, outcome) = fixture(false);
    let account = collection_key_account(&outcome.manifest);
    assert!(load_collection_key(&outcome.manifest).is_ok());
    assert!(load_collection_key_secret(&account).is_err());
    session_keys().lock().unwrap().remove(&account);
    assert!(load_collection_key(&outcome.manifest).is_err());
}

#[test]
fn remembered_unlock_survives_session_end_and_forget_clears_it() {
    let (_dir, outcome) = fixture(true);
    let account = collection_key_account(&outcome.manifest);
    session_keys().lock().unwrap().remove(&account);
    assert!(load_collection_key_secret(&account).is_ok());
    assert!(load_collection_key(&outcome.manifest).is_ok());
    clear_collection_key_cache(&outcome.manifest).unwrap();
    assert!(load_collection_key_secret(&account).is_err());
    assert!(load_collection_key(&outcome.manifest).is_err());
}

#[test]
fn forget_persists_opt_out_without_changing_backup_or_recovery_wraps() {
    let (dir, outcome) = fixture(true);
    let old = outcome.manifest;
    let forgotten =
        super::security::lock_collection_on_device(dir.path(), SyncProviderKind::Google, true)
            .unwrap();
    assert_eq!(forgotten.remember_on_device, Some(false));
    assert_eq!(forgotten.key_cache_unlocked_at, None);
    assert!(load_collection_key(&forgotten).is_err());
    assert_eq!(forgotten.key_wrap_ciphertext, old.key_wrap_ciphertext);
    assert_eq!(
        forgotten.recovery_key_wrap_ciphertext,
        old.recovery_key_wrap_ciphertext
    );
    assert_eq!(forgotten.sync_collection_id, old.sync_collection_id);
    assert_eq!(
        load_manifest(dir.path(), SyncProviderKind::Google)
            .unwrap()
            .unwrap()
            .remember_on_device,
        Some(false)
    );
    let mut unlocked = forgotten;
    unlocked.remember_on_device = Some(true);
    unlock_collection_key_with_passphrase(dir.path(), &mut unlocked, "old-passphrase").unwrap();
    assert!(load_collection_key_secret(&collection_key_account(&unlocked)).is_ok());
}

#[test]
fn legacy_manifest_without_device_preference_keeps_its_remembered_key() {
    let (_dir, outcome) = fixture(true);
    let key = load_collection_key(&outcome.manifest).unwrap();
    let mut json = serde_json::to_value(&outcome.manifest).unwrap();
    json.as_object_mut().unwrap().remove("rememberOnDevice");
    let legacy = serde_json::from_value(json).unwrap();
    assert_eq!(load_collection_key(&legacy).unwrap(), key);
}

#[test]
fn passphrase_change_rejects_a_mismatched_cached_data_key() {
    use base64::Engine;
    let (_dir, outcome) = fixture(true);
    super::keyring::save_collection_key_secret(
        &collection_key_account(&outcome.manifest),
        &base64::engine::general_purpose::STANDARD.encode([7u8; 32]),
    )
    .unwrap();
    assert_eq!(
        prepare_passphrase_change(&outcome.manifest, "old-passphrase", "new-passphrase")
            .unwrap_err()
            .code,
        "sync_collection_key_mismatch"
    );
}

#[test]
fn session_only_unlock_honors_the_existing_expiry() {
    let (_dir, mut outcome) = fixture(false);
    outcome.manifest.key_cache_unlocked_at = Some(1);
    assert!(load_collection_key(&outcome.manifest).is_err());
}

#[test]
fn changing_passphrase_preserves_data_key_recovery_and_device_preference() {
    let (dir, outcome) = fixture(false);
    let old = outcome.manifest;
    let key = load_collection_key(&old).unwrap();
    let changed = prepare_passphrase_change(&old, "old-passphrase", "new-passphrase").unwrap();
    assert_eq!(
        unwrap_collection_key_trying_modes(&changed, "new-passphrase").unwrap(),
        key
    );
    assert!(unwrap_collection_key_trying_modes(&changed, "old-passphrase").is_err());
    assert_eq!(
        unwrap_collection_key_with_recovery_key(&changed, outcome.recovery_key.as_deref().unwrap())
            .unwrap(),
        key
    );
    assert_eq!(changed.sync_collection_id, old.sync_collection_id);
    assert_eq!(changed.remember_on_device, old.remember_on_device);
    assert_eq!(
        changed.recovery_key_wrap_ciphertext,
        old.recovery_key_wrap_ciphertext
    );
    assert_eq!(changed.key_policy_mode, SyncKeyPolicyMode::CustomPassphrase);
    assert_eq!(
        load_manifest(dir.path(), SyncProviderKind::Google)
            .unwrap()
            .unwrap()
            .key_wrap_ciphertext,
        old.key_wrap_ciphertext
    );
    assert!(prepare_passphrase_change(&old, "wrong-passphrase", "new-passphrase").is_err());
}

#[test]
fn session_unlock_rolls_back_persistent_material_when_manifest_cannot_be_saved() {
    let (dir, outcome) = fixture(true);
    let mut manifest = outcome.manifest;
    let account = collection_key_account(&manifest);
    let original = load_collection_key_secret(&account).unwrap();
    manifest.remember_on_device = Some(false);
    let blocker = dir.path().join("not-a-directory");
    std::fs::write(&blocker, b"block").unwrap();
    assert!(
        unlock_collection_key_with_passphrase(&blocker, &mut manifest, "old-passphrase").is_err()
    );
    assert_eq!(load_collection_key_secret(&account).unwrap(), original);
    assert!(!session_keys().lock().unwrap().contains_key(&account));
}

#[tokio::test]
async fn passphrase_publish_failure_never_commits_locally() {
    let (_dir, outcome) = fixture(true);
    let saved = Cell::new(false);
    let error = commit_passphrase_change(
        &outcome.manifest,
        &outcome.manifest,
        |_| async { Err(SyncError::new("offline", "offline")) },
        |_| {
            saved.set(true);
            Ok(())
        },
    )
    .await
    .unwrap_err();
    assert_eq!(
        error.code,
        "sync_collection_passphrase_change_upload_failed"
    );
    assert!(!saved.get());
}

#[tokio::test]
async fn local_commit_failure_restores_the_exact_previous_remote_wrap() {
    let (_dir, outcome) = fixture(true);
    let mut changed = outcome.manifest.clone();
    changed.updated_at += 10;
    let uploaded = RefCell::new(Vec::new());
    let error = commit_passphrase_change(
        &outcome.manifest,
        &changed,
        |manifest| {
            uploaded.borrow_mut().push(manifest.updated_at);
            async { Ok(()) }
        },
        |_| Err(SyncError::new("disk", "disk")),
    )
    .await
    .unwrap_err();
    assert_eq!(error.code, "sync_collection_passphrase_change_save_failed");
    assert_eq!(
        *uploaded.borrow(),
        vec![changed.updated_at, outcome.manifest.updated_at]
    );
}

#[tokio::test]
async fn rollback_failure_reports_uncertain_state_without_claiming_success() {
    let (_dir, outcome) = fixture(true);
    let calls = Cell::new(0);
    let error = commit_passphrase_change(
        &outcome.manifest,
        &outcome.manifest,
        |_| {
            calls.set(calls.get() + 1);
            let rollback = calls.get() > 1;
            async move {
                if rollback {
                    Err(SyncError::new("offline", "offline"))
                } else {
                    Ok(())
                }
            }
        },
        |_| Err(SyncError::new("disk", "disk")),
    )
    .await
    .unwrap_err();
    assert_eq!(error.code, "sync_collection_passphrase_change_inconsistent");
}

#[tokio::test]
async fn successful_publish_commits_only_after_upload() {
    let (_dir, outcome) = fixture(true);
    let uploaded = Cell::new(false);
    commit_passphrase_change(
        &outcome.manifest,
        &outcome.manifest,
        |_| {
            uploaded.set(true);
            async { Ok(()) }
        },
        |_| {
            assert!(uploaded.get());
            Ok(())
        },
    )
    .await
    .unwrap();
}
