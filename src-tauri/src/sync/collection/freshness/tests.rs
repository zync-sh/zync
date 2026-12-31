use super::super::{
    clear_collection_key_cache,
    keyring::{load_collection_key, persist_collection_key_and_manifest},
    lifecycle::setup_manifest_with_remember,
    manifest::load_manifest,
    security::prepare_passphrase_change,
};
use super::*;
use crate::sync::types::{Base64EncodedData, SyncKeyPolicyMode, SyncProviderKind};
use base64::Engine;
use std::cell::Cell;

/// Exercise persistence and both key stores with synthetic wrap bytes; no live Drive or OS keyring is used.
fn fixture(remember: bool) -> (tempfile::TempDir, SyncCollectionManifest) {
    let dir = tempfile::tempdir().unwrap();
    let manifest = SyncCollectionManifest {
        version: 1,
        provider: "google".into(),
        sync_collection_id: uuid::Uuid::new_v4().to_string(),
        key_policy_mode: SyncKeyPolicyMode::CustomPassphrase,
        key_wrap_salt: Some(encoded(&[1; 32])),
        key_wrap_nonce: Some(encoded(&[2; 24])),
        key_wrap_ciphertext: Some(encoded(&[3; 48])),
        recovery_key_wrap_salt: None,
        recovery_key_wrap_nonce: None,
        recovery_key_wrap_ciphertext: None,
        key_cache_unlocked_at: Some(crate::sync::profiles::now_secs()),
        key_cache_ttl_secs: Some(43200),
        remember_on_device: Some(remember),
        verified_passphrase_revision: None,
        has_recovery_key: false,
        created_at: 1,
        updated_at: 1,
    };
    persist_collection_key_and_manifest(dir.path(), &manifest, &[9; 32]).unwrap();
    (dir, manifest)
}

/// Build structurally valid wrap fields without running a password KDF in metadata-only tests.
fn encoded(bytes: &[u8]) -> Base64EncodedData {
    Base64EncodedData::try_from(base64::engine::general_purpose::STANDARD.encode(bytes)).unwrap()
}

#[test]
fn lease_boundary_is_monotonic_revision_bound_and_not_persisted() {
    let (dir, mut manifest) = fixture(true);
    assert!(!collection_wrap_verification_fresh(dir.path(), &manifest));
    record_collection_verification(dir.path(), &mut manifest).unwrap();
    assert!(collection_wrap_verification_fresh(dir.path(), &manifest));
    let now = Instant::now();
    let lease = VerifiedWrap {
        revision: "current".into(),
        checked_at: now,
        generation: 0,
    };
    assert!(lease_fresh(
        &lease,
        "current",
        now + WRAP_VERIFICATION_TTL - Duration::from_nanos(1)
    ));
    assert!(!lease_fresh(&lease, "current", now + WRAP_VERIFICATION_TTL));
    assert!(!lease_fresh(&lease, "old", now));
    assert!(!lease_fresh(
        &lease,
        "current",
        now - Duration::from_secs(1)
    ));
    invalidate_collection_verification(&manifest);
    let reloaded = load_manifest(dir.path(), SyncProviderKind::Google)
        .unwrap()
        .unwrap();
    assert!(!collection_wrap_verification_fresh(dir.path(), &reloaded));
    assert!(load_collection_key(&reloaded).is_ok());
}

#[tokio::test]
async fn invalidation_during_a_remote_read_rejects_the_old_response_before_publication() {
    let (dir, mut manifest) = fixture(true);
    let original = serde_json::to_value(&manifest).unwrap();
    let invalidated = manifest.clone();
    let mut remote = remote_key_wrap_from_manifest(&manifest).unwrap();
    remote.key_wrap_ciphertext = encoded(&[7; 48]).as_str().into();
    let (send, receive) = tokio::sync::oneshot::channel();
    let started = tokio::sync::Notify::new();
    let verification = verify_collection_wrap(dir.path(), &mut manifest, true, || async {
        started.notify_one();
        Ok(Some(receive.await.unwrap()))
    });
    let reconnect = async {
        started.notified().await;
        invalidate_collection_verification(&invalidated);
        send.send(remote).unwrap();
    };
    let (result, ()) = tokio::join!(verification, reconnect);
    assert_eq!(
        result.unwrap_err().code,
        "sync_collection_verification_superseded"
    );
    assert!(!collection_wrap_verification_fresh(dir.path(), &manifest));
    assert_eq!(serde_json::to_value(&manifest).unwrap(), original);
    assert_eq!(load_collection_key(&manifest).unwrap(), [9; 32]);
    let remote = remote_key_wrap_from_manifest(&manifest).unwrap();
    verify_collection_wrap(dir.path(), &mut manifest, true, || async {
        Ok(Some(remote))
    })
    .await
    .unwrap();
    assert!(collection_wrap_verification_fresh(dir.path(), &manifest));
}

#[test]
fn stale_lease_publication_cannot_replace_a_newer_verification() {
    let (dir, mut manifest) = fixture(false);
    let expected = invalidate_collection_verification(&manifest);
    invalidate_collection_verification(&manifest);
    record_collection_verification(dir.path(), &mut manifest).unwrap();
    assert_eq!(
        record_verification_at(dir.path(), &mut manifest, expected)
            .unwrap_err()
            .code,
        "sync_collection_verification_superseded"
    );
    assert!(collection_wrap_verification_fresh(dir.path(), &manifest));
    invalidate_collection_verification(&manifest);
    assert!(!collection_wrap_verification_fresh(dir.path(), &manifest));
}

#[tokio::test]
async fn credential_replacement_waits_for_acknowledgement_then_requires_a_fresh_backup_check() {
    let (dir, mut manifest) = fixture(false);
    let acknowledgement = super::super::COLLECTION_SECURITY_LOCK.lock().await;
    let replacement = begin_collection_credential_change(dir.path(), SyncProviderKind::Google);
    tokio::pin!(replacement);
    assert!(futures_util::poll!(&mut replacement).is_pending());

    // A delayed setup/rotation acknowledgement may finish only before replacement gets the gate.
    record_collection_verification(dir.path(), &mut manifest).unwrap();
    assert!(collection_wrap_verification_fresh(dir.path(), &manifest));
    drop(acknowledgement);
    let replacement = replacement.await.unwrap();
    assert!(!collection_wrap_verification_fresh(dir.path(), &manifest));

    // No backup can reuse the preceding account's acknowledgement during credential persistence.
    let backup = super::super::COLLECTION_SECURITY_LOCK.lock();
    tokio::pin!(backup);
    assert!(futures_util::poll!(&mut backup).is_pending());
    drop(replacement);
    let _backup = backup.await;
    let remote = remote_key_wrap_from_manifest(&manifest).unwrap();
    let fetched = Cell::new(false);
    verify_collection_wrap(dir.path(), &mut manifest, false, || async {
        fetched.set(true);
        Ok(Some(remote))
    })
    .await
    .unwrap();
    assert!(fetched.get());
    assert!(collection_wrap_verification_fresh(dir.path(), &manifest));
}

#[tokio::test]
async fn aborted_credential_replacement_never_restores_the_previous_accounts_lease() {
    let (dir, mut manifest) = fixture(false);
    record_collection_verification(dir.path(), &mut manifest).unwrap();
    let replacement = begin_collection_credential_change(dir.path(), SyncProviderKind::Google)
        .await
        .unwrap();
    assert!(!collection_wrap_verification_fresh(dir.path(), &manifest));
    // Persistence can fail or the OAuth task can be cancelled before publication.
    drop(replacement);
    assert!(!collection_wrap_verification_fresh(dir.path(), &manifest));
    assert_eq!(load_collection_key(&manifest).unwrap(), [9; 32]);
}

#[tokio::test]
async fn disconnect_cleanup_waits_for_unlock_persistence_and_removes_both_cache_policies() {
    for remember in [false, true] {
        let (dir, mut manifest) = fixture(remember);
        let revision = passphrase_wrap_revision(&manifest).unwrap();
        let unlock = super::super::COLLECTION_SECURITY_LOCK.lock().await;
        let cleanup = super::super::clear_disconnected_collection_key_cache(
            dir.path(),
            SyncProviderKind::Google,
        );
        tokio::pin!(cleanup);
        assert!(futures_util::poll!(&mut cleanup).is_pending());
        persist_collection_key_and_manifest(dir.path(), &manifest, &[5; 32]).unwrap();
        record_collection_verification(dir.path(), &mut manifest).unwrap();
        assert_eq!(load_collection_key(&manifest).unwrap(), [5; 32]);
        drop(unlock);
        cleanup.await;
        assert!(load_collection_key(&manifest).is_err());
        let locked = load_manifest(dir.path(), SyncProviderKind::Google)
            .unwrap()
            .unwrap();
        assert!(load_collection_key(&locked).is_err());
        assert!(locked.key_cache_unlocked_at.is_none());
        assert_eq!(locked.remember_on_device, Some(remember));
        assert_eq!(passphrase_wrap_revision(&locked).unwrap(), revision);
        assert!(!collection_wrap_verification_fresh(dir.path(), &locked));
    }
}

#[tokio::test]
async fn unchanged_remote_wrap_preserves_both_unlock_policies_and_reuses_a_recent_check() {
    for remember in [false, true] {
        let (dir, mut manifest) = fixture(remember);
        let remote = remote_key_wrap_from_manifest(&manifest).unwrap();
        verify_collection_wrap(dir.path(), &mut manifest, false, || async {
            Ok(Some(remote))
        })
        .await
        .unwrap();
        assert_eq!(load_collection_key(&manifest).unwrap(), [9; 32]);
        assert_eq!(manifest.remember_on_device, Some(remember));
        let fetched = Cell::new(false);
        verify_collection_wrap(dir.path(), &mut manifest, false, || async {
            fetched.set(true);
            Err(SyncError::new("offline", "offline"))
        })
        .await
        .unwrap();
        assert!(!fetched.get());
    }
}

#[tokio::test]
async fn changed_passphrase_removes_session_and_remembered_keys_but_preserves_encrypted_data() {
    for remember in [false, true] {
        let (dir, mut manifest) = fixture(remember);
        std::fs::write(
            dir.path().join("encrypted-backup.fixture"),
            "keep-encrypted-data",
        )
        .unwrap();
        record_collection_verification(dir.path(), &mut manifest).unwrap();
        let mut remote = remote_key_wrap_from_manifest(&manifest).unwrap();
        remote.key_wrap_ciphertext = encoded(&[4; 48]).as_str().into();
        verify_collection_wrap(dir.path(), &mut manifest, true, || async {
            Ok(Some(remote))
        })
        .await
        .unwrap();
        assert!(load_collection_key(&manifest).is_err());
        assert!(manifest.key_cache_unlocked_at.is_none());
        assert_eq!(manifest.remember_on_device, Some(remember));
        assert_eq!(
            std::fs::read_to_string(dir.path().join("encrypted-backup.fixture")).unwrap(),
            "keep-encrypted-data"
        );
        let loaded = load_manifest(dir.path(), SyncProviderKind::Google)
            .unwrap()
            .unwrap();
        assert_eq!(loaded.key_wrap_ciphertext, manifest.key_wrap_ciphertext);
        assert!(loaded.key_cache_unlocked_at.is_none());
    }
}

#[tokio::test]
async fn recovery_rotation_alone_does_not_revoke_remembered_unlock() {
    let (dir, mut manifest) = fixture(true);
    record_collection_verification(dir.path(), &mut manifest).unwrap();
    let revision = manifest.verified_passphrase_revision.clone();
    let mut remote = remote_key_wrap_from_manifest(&manifest).unwrap();
    remote.recovery_key_wrap_salt = Some(encoded(&[4; 32]).as_str().into());
    remote.recovery_key_wrap_nonce = Some(encoded(&[5; 24]).as_str().into());
    remote.recovery_key_wrap_ciphertext = Some(encoded(&[6; 48]).as_str().into());
    verify_collection_wrap(dir.path(), &mut manifest, true, || async {
        Ok(Some(remote))
    })
    .await
    .unwrap();
    assert_eq!(manifest.verified_passphrase_revision, revision);
    assert_eq!(load_collection_key(&manifest).unwrap(), [9; 32]);
    assert!(manifest.has_recovery_key);
}

#[tokio::test]
async fn forced_and_expired_checks_fail_closed_without_erasing_a_retained_key() {
    let (dir, mut manifest) = fixture(true);
    record_collection_verification(dir.path(), &mut manifest).unwrap();
    let error = verify_collection_wrap(dir.path(), &mut manifest, true, || async {
        Err(SyncError::new("offline", "fixture-provider-detail"))
    })
    .await
    .unwrap_err();
    assert_eq!(error.code, "offline");
    assert!(error.message.contains("fixture-provider-detail"));
    assert!(!collection_wrap_verification_fresh(dir.path(), &manifest));
    assert!(load_collection_key(&manifest).is_ok());
    record_collection_verification(dir.path(), &mut manifest).unwrap();
    leases()
        .lock()
        .unwrap()
        .get_mut(&lease_key(dir.path(), &manifest))
        .unwrap()
        .checked_at -= WRAP_VERIFICATION_TTL;
    let error = verify_collection_wrap(dir.path(), &mut manifest, false, || async { Ok(None) })
        .await
        .unwrap_err();
    assert_eq!(error.code, "sync_collection_remote_wrap_missing");
    assert!(!collection_wrap_verification_fresh(dir.path(), &manifest));
}

#[tokio::test]
async fn another_collection_and_malformed_remote_metadata_never_replace_local_state() {
    for malformed in [false, true] {
        let (dir, mut manifest) = fixture(false);
        let previous = serde_json::to_value(&manifest).unwrap();
        let mut remote = remote_key_wrap_from_manifest(&manifest).unwrap();
        if malformed {
            remote.key_wrap_nonce = "invalid".into();
        } else {
            remote.sync_collection_id = "different-collection".into();
        }
        assert!(
            verify_collection_wrap(dir.path(), &mut manifest, true, || async {
                Ok(Some(remote))
            })
            .await
            .is_err()
        );
        assert_eq!(serde_json::to_value(&manifest).unwrap(), previous);
        assert!(load_collection_key(&manifest).is_ok());
        assert!(!collection_wrap_verification_fresh(dir.path(), &manifest));
    }
}

#[test]
fn a_failed_revision_save_grants_no_lease_and_never_restores_an_invalidated_key() {
    let (dir, mut manifest) = fixture(true);
    record_collection_verification(dir.path(), &mut manifest).unwrap();
    let mut remote = remote_key_wrap_from_manifest(&manifest).unwrap();
    remote.key_wrap_ciphertext = encoded(&[4; 48]).as_str().into();
    let path = dir.path().join("sync-collection-google.json");
    std::fs::remove_file(&path).unwrap();
    std::fs::create_dir(&path).unwrap();
    assert!(reconcile_verified_wrap(dir.path(), &mut manifest, &remote).is_err());
    assert!(load_collection_key(&manifest).is_err());
    assert!(!collection_wrap_verification_fresh(dir.path(), &manifest));
}

#[test]
fn revision_is_bound_to_profile_and_detects_older_clients_without_a_revision_field() {
    let (dir, mut manifest) = fixture(true);
    record_collection_verification(dir.path(), &mut manifest).unwrap();
    let other_dir = tempfile::tempdir().unwrap();
    assert!(!collection_wrap_verification_fresh(
        other_dir.path(),
        &manifest
    ));
    manifest.key_wrap_ciphertext = Some(encoded(&[8; 48]));
    assert!(!collection_wrap_verification_fresh(dir.path(), &manifest));
    let mut json = serde_json::to_value(&manifest).unwrap();
    json.as_object_mut()
        .unwrap()
        .remove("verifiedPassphraseRevision");
    let legacy: SyncCollectionManifest = serde_json::from_value(json).unwrap();
    assert!(legacy.verified_passphrase_revision.is_none());
    assert!(!collection_wrap_verification_fresh(dir.path(), &legacy));
}

#[tokio::test]
async fn a_stale_device_rejects_the_old_password_after_remote_reconciliation() {
    let dir = tempfile::tempdir().unwrap();
    let created = setup_manifest_with_remember(
        dir.path(),
        SyncProviderKind::Google,
        SyncKeyPolicyMode::CustomPassphrase,
        "fixture-old-passphrase",
        true,
        None,
        None,
        None,
        Some(true),
    )
    .unwrap();
    let recovery_key = created.recovery_key.unwrap();
    let mut old = created.manifest;
    let data_key = load_collection_key(&old).unwrap();
    let migrated = Cell::new(false);
    let legacy_args = SyncCollectionUnlockArgs {
        passphrase: Some("fixture-old-passphrase".into()),
        recovery_key: None,
        remember_on_device: None,
    };
    unlock_verified_collection(
        dir.path(),
        &mut old,
        &legacy_args,
        || async { Ok(None) },
        |_| async {
            migrated.set(true);
            Ok(())
        },
    )
    .await
    .unwrap();
    assert!(migrated.get());
    assert!(old.verified_passphrase_revision.is_some());
    let changed =
        prepare_passphrase_change(&old, "fixture-old-passphrase", "fixture-new-passphrase")
            .unwrap();
    let remote = remote_key_wrap_from_manifest(&changed).unwrap();
    let mut args = SyncCollectionUnlockArgs {
        passphrase: Some("fixture-old-passphrase".into()),
        recovery_key: None,
        remember_on_device: None,
    };
    let current = remote.clone();
    let error = unlock_verified_collection(
        dir.path(),
        &mut old,
        &args,
        || async { Ok(Some(current)) },
        |_| async { panic!("Verified metadata must not be republished") },
    )
    .await
    .unwrap_err();
    assert_eq!(error.code, "sync_collection_key_unwrap_failed");
    assert!(load_collection_key(&old).is_err());
    args.passphrase = Some("fixture-new-passphrase".into());
    unlock_verified_collection(
        dir.path(),
        &mut old,
        &args,
        || async { Ok(Some(remote)) },
        |_| async { panic!("Verified metadata must not be republished") },
    )
    .await
    .unwrap();
    assert_eq!(load_collection_key(&old).unwrap(), data_key);
    clear_collection_key_cache(&old).unwrap();
    let remote = remote_key_wrap_from_manifest(&changed).unwrap();
    args.passphrase = None;
    args.recovery_key = Some(recovery_key);
    args.remember_on_device = Some(false);
    unlock_verified_collection(
        dir.path(),
        &mut old,
        &args,
        || async { Ok(Some(remote)) },
        |_| async { panic!("Recovery unlock cannot overwrite verified metadata") },
    )
    .await
    .unwrap();
    assert_eq!(load_collection_key(&old).unwrap(), data_key);
    assert_eq!(old.remember_on_device, Some(false));
}

#[tokio::test]
async fn explicit_unlock_checks_drive_even_with_a_recent_lease_and_never_downgrades_verified_metadata(
) {
    let (dir, mut manifest) = fixture(true);
    record_collection_verification(dir.path(), &mut manifest).unwrap();
    let args = SyncCollectionUnlockArgs {
        passphrase: Some("fixture-passphrase".into()),
        recovery_key: None,
        remember_on_device: None,
    };
    let error = unlock_verified_collection(
        dir.path(),
        &mut manifest,
        &args,
        || async { Err(SyncError::new("offline", "offline")) },
        |_| async { panic!("Offline reads cannot publish") },
    )
    .await
    .unwrap_err();
    assert_eq!(error.code, "offline");
    assert!(!collection_wrap_verification_fresh(dir.path(), &manifest));
    let error = unlock_verified_collection(
        dir.path(),
        &mut manifest,
        &args,
        || async { Ok(None) },
        |_| async { panic!("Known Drive metadata cannot be recreated from an old local wrap") },
    )
    .await
    .unwrap_err();
    assert_eq!(error.code, "sync_collection_remote_wrap_missing");
}

#[tokio::test]
async fn missing_local_wrap_can_adopt_valid_remote_metadata_without_retaining_an_unbound_key() {
    let (dir, mut manifest) = fixture(true);
    let remote = remote_key_wrap_from_manifest(&manifest).unwrap();
    manifest.key_wrap_salt = None;
    manifest.key_wrap_nonce = None;
    manifest.key_wrap_ciphertext = None;
    reconcile_verified_wrap(dir.path(), &mut manifest, &remote).unwrap();
    assert!(manifest.key_wrap_salt.is_some());
    assert!(load_collection_key(&manifest).is_err());
}

#[tokio::test]
async fn verification_read_errors_keep_actual_reasons_and_block_every_unlock_path() {
    for (code, reason) in [
        (
            "provider_not_connected",
            "Not connected to Google Drive. Please connect first.",
        ),
        (
            "oauth_token_refresh_failed",
            "Token refresh failed: invalid_grant — authorization expired.",
        ),
        (
            "oauth_scope_missing",
            "Google Drive app-data access was not granted.",
        ),
        (
            "provider_http_failed",
            "HTTP status client error (403 Forbidden) for Google Drive.",
        ),
        (
            "keyring_access_failed",
            "The operating system denied access to the saved Google sign-in credential.",
        ),
        (
            "sync_collection_key_wrap_parse_failed",
            "The encryption metadata on Drive is invalid (line 1, column 2).",
        ),
        (
            "future_provider_error",
            "A future provider returned a specific actionable reason.",
        ),
    ] {
        for path in ["cached", "passphrase", "recovery"] {
            let (dir, mut manifest) = fixture(true);
            record_collection_verification(dir.path(), &mut manifest).unwrap();
            let args = SyncCollectionUnlockArgs {
                passphrase: Some("fixture-entered-passphrase".into()),
                recovery_key: (path == "recovery").then(|| "fixture-entered-recovery-key".into()),
                remember_on_device: None,
            };
            let error = if path == "cached" {
                verify_collection_wrap(dir.path(), &mut manifest, true, || async {
                    Err(SyncError::new(code, reason))
                })
                .await
                .unwrap_err()
            } else {
                unlock_verified_collection(
                    dir.path(),
                    &mut manifest,
                    &args,
                    || async { Err(SyncError::new(code, reason)) },
                    |_| async { panic!("Failed verification cannot publish local metadata") },
                )
                .await
                .unwrap_err()
            };
            assert_eq!(error.code, code);
            assert!(error
                .message
                .starts_with("Cannot verify the current Google encryption settings."));
            assert!(error.message.contains(reason));
            assert!(!error.message.contains("fixture-entered-passphrase"));
            assert!(!error.message.contains("fixture-entered-recovery-key"));
            assert!(!collection_wrap_verification_fresh(dir.path(), &manifest));
            assert!(load_collection_key(&manifest).is_ok());
        }
    }
}

#[test]
fn verification_read_errors_keep_a_diagnostic_code_when_the_provider_message_is_empty() {
    let error = verification_read_error(SyncError::new("provider_http_failed", "  "));
    assert_eq!(error.code, "provider_http_failed");
    assert!(error
        .message
        .contains("Drive metadata read failed (provider_http_failed)."));
}

#[test]
fn drive_wrap_parse_errors_report_location_without_echoing_payload_values() {
    use super::super::wrap::parse_remote_collection_key_wrap;
    let (dir, manifest) = fixture(true);
    let remote = remote_key_wrap_from_manifest(&manifest).unwrap();
    let mut json = serde_json::to_value(&remote).unwrap();
    let valid = serde_json::to_vec(&json).unwrap();
    assert!(parse_remote_collection_key_wrap(&valid).is_ok());
    json["keyPolicyMode"] = serde_json::json!("fixture-private-payload-sentinel");
    for bytes in [
        serde_json::to_vec(&json).unwrap(),
        b"{ invalid json".to_vec(),
    ] {
        let error = parse_remote_collection_key_wrap(&bytes).unwrap_err();
        assert_eq!(error.code, "sync_collection_key_wrap_parse_failed");
        assert!(error.message.contains("invalid or incompatible"));
        assert!(error.message.contains("line"));
        assert!(error.message.contains("column"));
        assert!(!error.message.contains("fixture-private-payload-sentinel"));
        assert!(!error.message.contains("invalid json"));
    }
    drop(dir);
}
