use super::{
    keyring::{collection_key_account, load_collection_key_secret, session_keys},
    lifecycle::setup_manifest_with_remember,
    manifest::{ManifestPublication, ManifestWriteError},
    security::{commit_key_wrap_change, prepare_passphrase_change, KeyWrapChange},
    wrap::{unwrap_collection_key_trying_modes, unwrap_collection_key_with_recovery_key},
    *,
};
use crate::sync::types::{SyncError, SyncKeyPolicyMode, SyncProviderKind};
use base64::Engine;
use std::cell::{Cell, RefCell};

/// Construct non-secret status for serialization tests without creating a collection or keyring entry.
fn rotation_status() -> crate::sync::types::SyncCollectionStatus {
    crate::sync::types::SyncCollectionStatus {
        provider: "google".into(),
        configured: true,
        sync_collection_id: Some("fixture".into()),
        key_policy_mode: Some(SyncKeyPolicyMode::CustomPassphrase),
        has_recovery_key: true,
        key_cached: true,
        key_cache_ttl_secs: Some(43200),
        remember_on_device: false,
        verification_error: None,
        verification_error_code: None,
    }
}

#[test]
fn recovery_rotation_response_keeps_success_json_unchanged() {
    let response = super::security::recovery_rotation_response(
        rotation_status(),
        Some("fixture-recovery-key".into()),
        Ok(()),
    )
    .unwrap();
    let json = serde_json::to_value(response).unwrap();
    assert_eq!(json.as_object().unwrap().len(), 2);
    assert_eq!(json["recoveryKey"], "fixture-recovery-key");
    assert!(json.get("incompleteRotation").is_none());
}

#[test]
fn recovery_rotation_response_preserves_uncertain_key_in_a_separate_secret_field() {
    for code in [
        "sync_collection_recovery_rotation_inconsistent",
        "sync_collection_recovery_rotation_upload_failed",
    ] {
        let secret = "fixture-generated-recovery-secret";
        let error = SyncError::new(code, "publication could not be confirmed");
        let response = super::security::recovery_rotation_response(
            rotation_status(),
            Some(secret.into()),
            Err(error),
        )
        .unwrap();
        assert_eq!(response.recovery_key.as_deref(), Some(secret));
        let warning = response.incomplete_rotation.unwrap();
        assert_eq!(warning.code, code);
        assert!(warning.warning.contains("incomplete"));
        assert!(warning.warning.contains("previous recovery key"));
        assert!(!warning.warning.contains(secret));
    }
}

#[test]
fn recovery_rotation_response_keeps_confirmed_rollback_as_an_error() {
    let error = super::security::recovery_rotation_response(
        rotation_status(),
        Some("fixture-unused-key".into()),
        Err(SyncError::new(
            "sync_collection_recovery_rotation_save_failed",
            "previous wrap restored",
        )),
    )
    .unwrap_err();
    assert_eq!(error.code, "sync_collection_recovery_rotation_save_failed");
    assert!(!error.message.contains("fixture-unused-key"));
}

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

#[test]
fn published_session_policy_never_restores_the_previous_os_credential() {
    let (dir, outcome) = fixture(true);
    let key = load_collection_key(&outcome.manifest).unwrap();
    let mut next = outcome.manifest;
    next.remember_on_device = Some(false);
    let error = super::keyring::persist_collection_key_and_manifest_using(
        dir.path(),
        &next,
        &key,
        |path, manifest| {
            save_manifest(path, manifest).unwrap();
            Err(ManifestWriteError {
                error: SyncError::new("disk_sync", "sync failed after publication"),
                publication: ManifestPublication::Published,
            })
        },
    )
    .unwrap_err();
    assert_eq!(error.code, "sync_collection_write_not_durable");
    let actual = load_manifest(dir.path(), SyncProviderKind::Google)
        .unwrap()
        .unwrap();
    assert_eq!(actual.remember_on_device, Some(false));
    assert!(load_collection_key_secret(&collection_key_account(&actual)).is_err());
    assert_eq!(load_collection_key(&actual).unwrap(), key);
}

#[test]
fn checked_manifest_save_distinguishes_unpublished_published_and_unknown_failures() {
    let (dir, outcome) = fixture(true);
    let previous = outcome.manifest;
    let mut next = previous.clone();
    next.updated_at += 1;
    for (scenario, expected) in [
        (0, ManifestPublication::NotPublished),
        (1, ManifestPublication::Published),
        (2, ManifestPublication::Unknown),
        (3, ManifestPublication::Unknown),
    ] {
        save_manifest(dir.path(), &previous).unwrap();
        let error =
            super::manifest::save_manifest_checked_using(dir.path(), &next, |path, manifest| {
                if scenario == 1 {
                    save_manifest(path, manifest)?;
                }
                if scenario == 2 {
                    std::fs::remove_file(path.join("sync-collection-google.json")).unwrap();
                }
                if scenario == 3 {
                    std::fs::write(path.join("sync-collection-google.json"), b"invalid").unwrap();
                }
                Err(SyncError::new("sync", "injected synchronization failure"))
            })
            .unwrap_err();
        assert_eq!(error.publication, expected, "scenario {scenario}");
    }
}

#[test]
fn unknown_manifest_state_clears_unlock_material_instead_of_guessing_the_policy() {
    let (dir, outcome) = fixture(true);
    let key = load_collection_key(&outcome.manifest).unwrap();
    let error = super::keyring::persist_collection_key_and_manifest_using(
        dir.path(),
        &outcome.manifest,
        &key,
        |_, _| {
            Err(ManifestWriteError {
                error: SyncError::new("read", "unreadable manifest"),
                publication: ManifestPublication::Unknown,
            })
        },
    )
    .unwrap_err();
    assert_eq!(error.code, "sync_collection_manifest_state_unknown");
    assert!(load_collection_key(&outcome.manifest).is_err());
    assert!(load_collection_key_secret(&collection_key_account(&outcome.manifest)).is_err());
}

#[tokio::test]
async fn published_local_change_is_restored_before_drive_is_rolled_back() {
    let (dir, outcome) = fixture(true);
    let previous = outcome.manifest;
    let mut changed = previous.clone();
    changed.updated_at += 10;
    let saves = Cell::new(0);
    let uploads = RefCell::new(Vec::new());
    let error = commit_key_wrap_change(
        KeyWrapChange::Passphrase,
        &previous,
        &changed,
        |_expected, manifest| {
            if !uploads.borrow().is_empty() {
                assert_eq!(
                    load_manifest(dir.path(), SyncProviderKind::Google)
                        .unwrap()
                        .unwrap()
                        .updated_at,
                    previous.updated_at
                );
            }
            uploads.borrow_mut().push(manifest.updated_at);
            async { Ok(()) }
        },
        |manifest| {
            saves.set(saves.get() + 1);
            save_manifest_checked(dir.path(), manifest)?;
            if saves.get() == 1 {
                Err(ManifestWriteError {
                    error: SyncError::new("sync", "post-publication failure"),
                    publication: ManifestPublication::Published,
                })
            } else {
                Ok(())
            }
        },
    )
    .await
    .unwrap_err();
    assert_eq!(error.code, "sync_collection_passphrase_change_save_failed");
    assert_eq!(saves.get(), 2);
    assert_eq!(
        *uploads.borrow(),
        vec![changed.updated_at, previous.updated_at]
    );
    assert_eq!(
        load_manifest(dir.path(), SyncProviderKind::Google)
            .unwrap()
            .unwrap()
            .updated_at,
        previous.updated_at
    );
}

#[tokio::test]
async fn failed_local_reconciliation_keeps_drive_and_reports_both_passphrases_required() {
    let (dir, outcome) = fixture(true);
    let previous = outcome.manifest;
    let mut changed = previous.clone();
    changed.updated_at += 10;
    let saves = Cell::new(0);
    let uploads = Cell::new(0);
    let error = commit_key_wrap_change(
        KeyWrapChange::Passphrase,
        &previous,
        &changed,
        |_expected, _manifest| {
            uploads.set(uploads.get() + 1);
            async { Ok(()) }
        },
        |manifest| {
            saves.set(saves.get() + 1);
            if saves.get() == 1 {
                save_manifest_checked(dir.path(), manifest)?;
                Err(ManifestWriteError {
                    error: SyncError::new("sync", "post-publication failure"),
                    publication: ManifestPublication::Published,
                })
            } else {
                Err(ManifestWriteError {
                    error: SyncError::new("disk", "restore failed"),
                    publication: ManifestPublication::NotPublished,
                })
            }
        },
    )
    .await
    .unwrap_err();
    assert_eq!(error.code, "sync_collection_passphrase_change_inconsistent");
    assert!(error.message.contains("both passphrases"));
    assert_eq!(uploads.get(), 1);
    assert_eq!(
        load_manifest(dir.path(), SyncProviderKind::Google)
            .unwrap()
            .unwrap()
            .updated_at,
        changed.updated_at
    );
}

#[tokio::test]
async fn recovery_rotation_preserves_a_newer_drive_passphrase_in_both_update_and_rollback() {
    let (_dir, outcome) = fixture(true);
    let local = outcome.manifest;
    let current =
        prepare_passphrase_change(&local, "old-passphrase", "new-drive-passphrase").unwrap();
    let mut snapshot = local;
    super::wrap::apply_remote_key_wrap_to_manifest(
        &mut snapshot,
        &remote_key_wrap_from_manifest(&current).unwrap(),
    )
    .unwrap();
    let rotated = regenerate_recovery_key(snapshot.clone()).unwrap();
    assert_eq!(
        rotated.manifest.key_wrap_ciphertext,
        current.key_wrap_ciphertext
    );
    assert!(unwrap_collection_key_trying_modes(&rotated.manifest, "old-passphrase").is_err());
    assert_eq!(
        unwrap_collection_key_trying_modes(&rotated.manifest, "new-drive-passphrase").unwrap(),
        load_collection_key(&current).unwrap()
    );
    assert_eq!(
        unwrap_collection_key_with_recovery_key(
            &rotated.manifest,
            rotated.recovery_key.as_deref().unwrap()
        )
        .unwrap(),
        load_collection_key(&current).unwrap()
    );
    let uploaded = RefCell::new(Vec::new());
    let error = commit_key_wrap_change(
        KeyWrapChange::RecoveryKey,
        &snapshot,
        &rotated.manifest,
        |_expected, manifest| {
            uploaded.borrow_mut().push(manifest);
            async { Ok(()) }
        },
        |_| {
            Err(ManifestWriteError {
                error: SyncError::new("disk", "disk"),
                publication: ManifestPublication::NotPublished,
            })
        },
    )
    .await
    .unwrap_err();
    assert_eq!(error.code, "sync_collection_recovery_rotation_save_failed");
    let uploaded = uploaded.borrow();
    assert_eq!(uploaded.len(), 2);
    for manifest in uploaded.iter() {
        assert_eq!(manifest.key_wrap_ciphertext, current.key_wrap_ciphertext);
    }
    assert_eq!(
        uploaded[1].recovery_key_wrap_ciphertext,
        snapshot.recovery_key_wrap_ciphertext
    );
}

#[tokio::test]
async fn passphrase_publish_failure_never_commits_locally() {
    let (_dir, outcome) = fixture(true);
    let saved = Cell::new(false);
    let error = commit_key_wrap_change(
        KeyWrapChange::Passphrase,
        &outcome.manifest,
        &outcome.manifest,
        |_expected, _manifest| async { Err(SyncError::new("offline", "offline")) },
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
    let error = commit_key_wrap_change(
        KeyWrapChange::Passphrase,
        &outcome.manifest,
        &changed,
        |_expected, manifest| {
            uploaded.borrow_mut().push(manifest.updated_at);
            async { Ok(()) }
        },
        |_| {
            Err(ManifestWriteError {
                error: SyncError::new("disk", "disk"),
                publication: ManifestPublication::NotPublished,
            })
        },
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
    let error = commit_key_wrap_change(
        KeyWrapChange::Passphrase,
        &outcome.manifest,
        &outcome.manifest,
        |_expected, _manifest| {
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
        |_| {
            Err(ManifestWriteError {
                error: SyncError::new("disk", "disk"),
                publication: ManifestPublication::NotPublished,
            })
        },
    )
    .await
    .unwrap_err();
    assert_eq!(error.code, "sync_collection_passphrase_change_inconsistent");
}

#[tokio::test]
async fn successful_publish_commits_only_after_upload() {
    let (_dir, outcome) = fixture(true);
    let uploaded = Cell::new(false);
    commit_key_wrap_change(
        KeyWrapChange::Passphrase,
        &outcome.manifest,
        &outcome.manifest,
        |_expected, _manifest| {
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

#[tokio::test]
async fn observed_conflict_rejects_a_snapshot_superseded_by_recovery_rotation() {
    let (_dir, outcome) = fixture(true);
    let previous = outcome.manifest;
    let mut changed = previous.clone();
    changed.updated_at += 10;
    changed.key_wrap_ciphertext = Some(
        crate::sync::types::Base64EncodedData::try_from(
            base64::engine::general_purpose::STANDARD.encode([6; 48]),
        )
        .unwrap(),
    );
    let mut latest = previous.clone();
    latest.recovery_key_wrap_ciphertext = Some(
        crate::sync::types::Base64EncodedData::try_from(
            base64::engine::general_purpose::STANDARD.encode([7; 48]),
        )
        .unwrap(),
    );
    let remote = RefCell::new(latest.clone());
    let saved = Cell::new(false);
    let error = commit_key_wrap_change(
        KeyWrapChange::Passphrase,
        &previous,
        &changed,
        |expected, replacement| {
            let check = check_key_wrap_snapshot(
                &expected,
                remote_key_wrap_from_manifest(&remote.borrow()).as_ref(),
            );
            let matches = check.is_ok();
            if matches {
                *remote.borrow_mut() = replacement;
            }
            async move {
                if matches {
                    Ok(())
                } else {
                    check
                }
            }
        },
        |_| {
            saved.set(true);
            Ok(())
        },
    )
    .await
    .unwrap_err();
    assert_eq!(error.code, "sync_collection_wrap_conflict");
    assert!(!saved.get());
    assert_eq!(
        serde_json::to_value(&*remote.borrow()).unwrap(),
        serde_json::to_value(&latest).unwrap()
    );
}

#[tokio::test]
async fn observed_compensation_conflict_preserves_a_later_recovery_slot() {
    let (_dir, outcome) = fixture(true);
    let previous = outcome.manifest;
    let mut changed = previous.clone();
    changed.updated_at += 10;
    changed.key_wrap_ciphertext = Some(
        crate::sync::types::Base64EncodedData::try_from(
            base64::engine::general_purpose::STANDARD.encode([6; 48]),
        )
        .unwrap(),
    );
    let remote = RefCell::new(previous.clone());
    let mut latest = changed.clone();
    latest.updated_at += 20;
    latest.recovery_key_wrap_ciphertext = Some(
        crate::sync::types::Base64EncodedData::try_from(
            base64::engine::general_purpose::STANDARD.encode([8; 48]),
        )
        .unwrap(),
    );
    let error = commit_key_wrap_change(
        KeyWrapChange::Passphrase,
        &previous,
        &changed,
        |expected, replacement| {
            let check = check_key_wrap_snapshot(
                &expected,
                remote_key_wrap_from_manifest(&remote.borrow()).as_ref(),
            );
            let matches = check.is_ok();
            if matches {
                *remote.borrow_mut() = replacement;
            }
            async move {
                if matches {
                    Ok(())
                } else {
                    check
                }
            }
        },
        |_| {
            *remote.borrow_mut() = latest.clone();
            Err(ManifestWriteError {
                error: SyncError::new("disk", "fixture failed local save"),
                publication: ManifestPublication::NotPublished,
            })
        },
    )
    .await
    .unwrap_err();
    assert_eq!(error.code, "sync_collection_passphrase_change_inconsistent");
    assert_eq!(
        serde_json::to_value(&*remote.borrow()).unwrap(),
        serde_json::to_value(&latest).unwrap()
    );
}

/// Shared conflict checks ignore local-only state but include both wrapping slots.
#[test]
fn wrap_conflicts_ignore_device_preferences_and_reject_missing_verified_metadata() {
    let (dir, outcome) = fixture(false);
    let previous = outcome.manifest;
    let remote = remote_key_wrap_from_manifest(&previous).unwrap();
    let mut device = previous.clone();
    device.updated_at += 1;
    device.remember_on_device = Some(true);
    device.key_cache_ttl_secs = Some(60);
    check_key_wrap_snapshot(&device, Some(&remote)).unwrap();
    check_key_wrap_snapshot(&device, None).unwrap();
    device.verified_passphrase_revision = Some("verified".into());
    assert_eq!(
        check_key_wrap_snapshot(&device, None).unwrap_err().code,
        "sync_collection_wrap_conflict"
    );
    let mut changed = remote.clone();
    changed.key_wrap_ciphertext.push('A');
    record_collection_verification(dir.path(), &mut device).unwrap();
    assert!(super::freshness::collection_wrap_verification_fresh(
        dir.path(),
        &device
    ));
    assert_eq!(
        check_key_wrap_snapshot(&device, Some(&changed))
            .unwrap_err()
            .code,
        "sync_collection_wrap_conflict"
    );
    assert!(!super::freshness::collection_wrap_verification_fresh(
        dir.path(),
        &device
    ));
}

/// Confirmed retries use Drive's recovery slot and still authenticate the current passphrase.
#[test]
fn explicit_conflict_retry_preserves_latest_recovery_and_rejects_wrong_passphrase() {
    let (dir, outcome) = fixture(false);
    let mut local = outcome.manifest;
    let latest = regenerate_recovery_key(local.clone()).unwrap();
    let remote = remote_key_wrap_from_manifest(&latest.manifest).unwrap();
    let previous = serde_json::to_value(&local).unwrap();
    let error =
        reconcile_key_wrap_change(dir.path(), &mut local, Some(&remote), false).unwrap_err();
    assert_eq!(error.code, "sync_collection_wrap_conflict");
    assert_eq!(serde_json::to_value(&local).unwrap(), previous);
    reconcile_key_wrap_change(dir.path(), &mut local, Some(&remote), true).unwrap();
    assert_eq!(
        prepare_passphrase_change(&local, "wrong-passphrase", "new-passphrase")
            .unwrap_err()
            .code,
        "sync_collection_passphrase_mismatch"
    );
    let changed = prepare_passphrase_change(&local, "old-passphrase", "new-passphrase").unwrap();
    assert_eq!(
        changed.recovery_key_wrap_ciphertext,
        latest.manifest.recovery_key_wrap_ciphertext
    );
    let recovered =
        unwrap_collection_key_with_recovery_key(&changed, latest.recovery_key.as_ref().unwrap())
            .unwrap();
    assert_eq!(recovered, load_collection_key(&local).unwrap());
}

/// A confirmed recovery retry cannot keep using a key invalidated by a remote passphrase change.
#[test]
fn recovery_retry_requires_unlock_after_adopting_a_new_passphrase() {
    let (dir, outcome) = fixture(false);
    let mut local = outcome.manifest;
    let latest = prepare_passphrase_change(&local, "old-passphrase", "remote-passphrase").unwrap();
    let remote = remote_key_wrap_from_manifest(&latest).unwrap();
    reconcile_key_wrap_change(dir.path(), &mut local, Some(&remote), true).unwrap();
    assert_eq!(
        regenerate_recovery_key(local.clone()).err().unwrap().code,
        "sync_collection_key_missing"
    );
    unlock_collection_key_with_passphrase(dir.path(), &mut local, "remote-passphrase").unwrap();
    let rotated = regenerate_recovery_key(local).unwrap();
    assert_eq!(
        rotated.manifest.key_wrap_ciphertext,
        latest.key_wrap_ciphertext
    );
    unwrap_collection_key_trying_modes(&rotated.manifest, "remote-passphrase").unwrap();
}
