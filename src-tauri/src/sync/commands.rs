use super::collection::{
    check_key_wrap_snapshot, clear_disconnected_collection_key_cache,
    collection_key_cache_metadata_fresh, collection_key_wrap_object_name, commit_key_wrap_change,
    enforce_collection_key_cache_ttl, has_recovery_key_slot, invalidate_collection_verification,
    load_collection_key, load_manifest, lock_collection_on_device,
    parse_remote_collection_key_wrap, prepare_passphrase_change, reconcile_key_wrap_change,
    reconcile_verified_wrap, record_collection_verification, recovery_rotation_response,
    regenerate_recovery_key, remote_key_wrap_from_manifest, save_manifest_checked,
    set_collection_key_cache_ttl, setup_manifest_with_remember, unlock_verified_collection,
    validate_collection_passphrase, verify_collection_wrap, KeyWrapChange,
    RemoteCollectionKeyWrapV1, COLLECTION_SECURITY_LOCK, SYNC_COLLECTION_KEY_CACHE_TTL_SECS,
};
use super::domain_hosts::{apply_hosts_restore_records, load_hosts_sync_records, HostSyncRecord};
use super::domain_settings::{
    load_allowlisted_settings, project_syncable_settings, SettingsSyncRecord,
};
use super::domain_snippets::{
    apply_snippet_restore_records, load_snippet_sync_records, snippet_record_logical_id,
    SnippetSyncRecord,
};
use super::domain_tunnels::{
    apply_tunnel_restore_records, load_tunnel_sync_records, TunnelSyncRecord,
};
use super::profiles::{get_profile_async, now_secs, run_profile_io, upsert_profile_async};
use super::provider::{validate_provider_contract, ProviderUploadRecord, VaultProviderV1};
use super::providers::google::{
    google_has_accepted_credentials, google_requires_reconnect, legacy_google_token_snapshot,
    GoogleVaultProvider,
};
use super::types::{
    ProviderCapabilities, ProviderCredentialObject, ProviderStatusSnapshot,
    SyncCollectionDiscoverResult, SyncCollectionManifest, SyncCollectionSetupArgs,
    SyncCollectionSetupResult, SyncCollectionStatus, SyncCollectionUnlockArgs, SyncDomain,
    SyncDomainPolicy, SyncDomainStatus, SyncError, SyncKeyPolicyMode, SyncPolicyMode, SyncProfile,
    SyncProviderKind, SyncProviderStatus, SyncRestoreConflictItem, SyncRestoreCredentialsArgs,
    SyncRestoreCredentialsResult, SyncRestorePreviewResult, SyncResult, SyncUploadCredentialArgs,
    SyncUploadCredentialResult, SyncUploadCredentialsResult, SYNC_RECONNECT_REQUIRED,
};
use super::upload_state::{self, UploadState, UploadedCredential};
use crate::vault::credential::{normalize_record_credential, CredentialEnvelope};
use crate::vault::crypto::{
    decrypt_record, derive_secret_fingerprint, encrypt_record, EncryptedEnvelope, SecretKey,
};
use crate::vault::store::{VaultRestoreBatch, VaultRestoreBatchError, VaultService};
use crate::vault::types::PlaintextRecord;
use crate::vault::types::VaultStatus;
use base64::Engine;
use futures_util::{stream::BoxStream, FutureExt, Stream, StreamExt, TryFutureExt};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::Path;
use tauri::State;
use tokio::sync::Mutex;

fn sync_error_to_string(error: &SyncError) -> String {
    if error.code.eq_ignore_ascii_case("LOCAL_DISCONNECT_ONLY") {
        return error.message.clone();
    }
    format!("[{}] {}", error.code, error.message)
}

fn sync_local_error(code: &'static str, message: impl Into<String>) -> String {
    format!("[{code}] {}", message.into())
}

fn parse_provider(provider: &str) -> Result<SyncProviderKind, String> {
    SyncProviderKind::parse(provider)
        .ok_or_else(|| format!("[unknown_provider] Unknown provider: {provider}"))
}

fn provider_for(kind: SyncProviderKind) -> SyncResult<Box<dyn VaultProviderV1>> {
    let provider: Box<dyn VaultProviderV1> = match kind {
        SyncProviderKind::Google => Box::new(GoogleVaultProvider),
    };
    validate_provider_contract(provider.as_ref())?;
    Ok(provider)
}

fn default_profile(kind: SyncProviderKind) -> SyncProfile {
    SyncProfile {
        provider: kind.as_str().to_string(),
        connected: false,
        email: None,
        avatar_url: None,
        last_sync: None,
        last_error: None,
        last_error_code: None,
        domain_policies: default_domain_policies(),
        domain_statuses: default_domain_statuses(),
        updated_at: 0,
    }
}

fn default_domain_policies() -> Vec<SyncDomainPolicy> {
    vec![
        SyncDomainPolicy {
            domain: SyncDomain::Vault,
            enabled: true,
            mode: SyncPolicyMode::Manual,
        },
        SyncDomainPolicy {
            domain: SyncDomain::Hosts,
            enabled: true,
            mode: SyncPolicyMode::Manual,
        },
        SyncDomainPolicy {
            domain: SyncDomain::Tunnels,
            enabled: true,
            mode: SyncPolicyMode::Manual,
        },
        SyncDomainPolicy {
            domain: SyncDomain::Snippets,
            enabled: true,
            mode: SyncPolicyMode::Manual,
        },
        SyncDomainPolicy {
            domain: SyncDomain::Settings,
            enabled: true,
            mode: SyncPolicyMode::Manual,
        },
    ]
}

fn default_domain_statuses() -> Vec<SyncDomainStatus> {
    default_domain_policies()
        .into_iter()
        .map(|p| SyncDomainStatus {
            domain: p.domain,
            enabled: p.enabled,
            last_sync: None,
            last_error: None,
            last_error_code: None,
        })
        .collect()
}

fn ensure_domain_collections(profile: &mut SyncProfile) {
    if profile.domain_policies.is_empty() {
        profile.domain_policies = default_domain_policies();
    } else {
        for default_policy in default_domain_policies() {
            if profile
                .domain_policies
                .iter()
                .all(|policy| policy.domain != default_policy.domain)
            {
                profile.domain_policies.push(default_policy);
            }
        }
    }
    if profile.domain_statuses.is_empty() {
        profile.domain_statuses = default_domain_statuses();
    } else {
        for policy in &profile.domain_policies {
            if profile
                .domain_statuses
                .iter()
                .all(|status| status.domain != policy.domain)
            {
                profile.domain_statuses.push(SyncDomainStatus {
                    domain: policy.domain,
                    enabled: policy.enabled,
                    last_sync: None,
                    last_error: None,
                    last_error_code: None,
                });
            }
        }
        for status in &mut profile.domain_statuses {
            if let Some(policy) = profile
                .domain_policies
                .iter()
                .find(|policy| policy.domain == status.domain)
            {
                status.enabled = policy.enabled;
            }
        }
    }
    migrate_legacy_opt_in_domain_defaults(profile);
}

fn migrate_legacy_opt_in_domain_defaults(profile: &mut SyncProfile) {
    let app_data_domains = [
        SyncDomain::Tunnels,
        SyncDomain::Snippets,
        SyncDomain::Settings,
    ];
    let looks_like_old_defaults = app_data_domains.iter().all(|domain| {
        let policy_disabled = profile
            .domain_policies
            .iter()
            .find(|policy| policy.domain == *domain)
            .map(|policy| !policy.enabled)
            .unwrap_or(false);
        let status_is_untouched = profile
            .domain_statuses
            .iter()
            .find(|status| status.domain == *domain)
            .map(|status| {
                status.last_sync.is_none()
                    && status.last_error.is_none()
                    && status.last_error_code.is_none()
            })
            .unwrap_or(true);
        policy_disabled && status_is_untouched
    });

    if !looks_like_old_defaults {
        return;
    }

    for domain in app_data_domains {
        if let Some(policy) = profile
            .domain_policies
            .iter_mut()
            .find(|policy| policy.domain == domain)
        {
            policy.enabled = true;
        }
        if let Some(status) = profile
            .domain_statuses
            .iter_mut()
            .find(|status| status.domain == domain)
        {
            status.enabled = true;
        }
    }
}

fn is_domain_enabled(profile: &SyncProfile, domain: SyncDomain) -> bool {
    profile
        .domain_policies
        .iter()
        .find(|p| p.domain == domain)
        .map(|p| p.enabled)
        .unwrap_or(true)
}

fn domain_last_sync(profile: &SyncProfile, domain: SyncDomain) -> Option<u64> {
    profile
        .domain_statuses
        .iter()
        .find(|status| status.domain == domain)
        .and_then(|status| status.last_sync)
}

/// Read current domain policy through the blocking owner before admitting provider work.
async fn ensure_domain_enabled_for_provider(
    data_dir: &Path,
    provider: SyncProviderKind,
    domain: SyncDomain,
) -> Result<(), String> {
    let mut profile = get_profile_async(data_dir, provider)
        .await
        .map_err(|e| sync_error_to_string(&e))?
        .unwrap_or_else(|| default_profile(provider));
    ensure_domain_collections(&mut profile);
    if is_domain_enabled(&profile, domain) {
        Ok(())
    } else {
        Err(format!(
            "[sync_domain_disabled] {} sync is disabled for this provider profile.",
            domain.as_str()
        ))
    }
}

fn status_from_profile(
    mut profile: SyncProfile,
    provider_kind: SyncProviderKind,
    capabilities: ProviderCapabilities,
) -> SyncProviderStatus {
    ensure_domain_collections(&mut profile);
    SyncProviderStatus {
        provider: provider_kind.as_str().to_string(),
        connected: profile.connected,
        email: profile.email,
        avatar_url: profile.avatar_url,
        last_sync: profile.last_sync,
        last_error: profile.last_error,
        last_error_code: profile.last_error_code,
        domain_statuses: profile.domain_statuses,
        capabilities,
    }
}

fn sync_profile_from_snapshot(
    kind: SyncProviderKind,
    snapshot: ProviderStatusSnapshot,
    existing: Option<SyncProfile>,
) -> SyncProfile {
    let mut profile = existing.unwrap_or_else(|| default_profile(kind));
    ensure_domain_collections(&mut profile);
    profile.connected = snapshot.connected;
    profile.email = snapshot.email.or(profile.email);
    profile.avatar_url = snapshot.avatar_url.or(profile.avatar_url);
    profile.last_sync = snapshot.last_sync.or(profile.last_sync);
    profile.last_error = None;
    profile.last_error_code = None;
    profile
}

/// Preserve the current terminal rejection at status publication until replacement credentials are accepted.
fn profile_from_status_snapshot(
    kind: SyncProviderKind,
    snapshot: ProviderStatusSnapshot,
    existing: Option<SyncProfile>,
    current_grant_rejected: bool,
    accepted_credentials: bool,
) -> SyncProfile {
    let stored_rejection = existing
        .as_ref()
        .is_some_and(|profile| profile.last_error_code.as_deref() == Some(SYNC_RECONNECT_REQUIRED));
    if current_grant_rejected || (stored_rejection && !accepted_credentials) {
        let mut profile = existing.unwrap_or_else(|| default_profile(kind));
        ensure_domain_collections(&mut profile);
        profile.connected = false;
        profile.last_error_code = Some(SYNC_RECONNECT_REQUIRED.to_string());
        profile.last_error.get_or_insert_with(|| {
            "Google sign-in has expired or been revoked. Reconnect Google Drive to continue.".into()
        });
        return profile;
    }
    sync_profile_from_snapshot(kind, snapshot, existing)
}

/// Recheck the profile and token cache inside the serialized callback, including legacy adoption.
async fn publish_provider_status_snapshot(
    data_dir: &Path,
    kind: SyncProviderKind,
    snapshot: ProviderStatusSnapshot,
) -> SyncResult<SyncProfile> {
    let current_data_dir = data_dir.to_path_buf();
    upsert_profile_async(data_dir, kind, move |old| {
        profile_from_status_snapshot(
            kind,
            snapshot.clone(),
            old,
            google_requires_reconnect(&current_data_dir),
            google_has_accepted_credentials(&current_data_dir),
        )
    })
    .await
}

fn snapshot_from_legacy(
    provider: SyncProviderKind,
    data_dir: &Path,
) -> Option<ProviderStatusSnapshot> {
    match provider {
        SyncProviderKind::Google => legacy_google_token_snapshot(data_dir),
    }
}

/// Preserve terminal-error precedence and ignore obsolete grant rejections at profile publication.
fn profile_with_sync_error(
    existing: Option<SyncProfile>,
    provider: SyncProviderKind,
    code: &'static str,
    message: &str,
    current_grant_rejected: bool,
) -> SyncProfile {
    let mut profile = existing.unwrap_or_else(|| default_profile(provider));
    ensure_domain_collections(&mut profile);
    // A delayed old invalid_grant cannot overwrite accepted replacement credentials,
    // even after their short-lived access token has been evicted.
    if code == SYNC_RECONNECT_REQUIRED && !current_grant_rejected {
        return profile;
    }
    let reconnect_required = code == SYNC_RECONNECT_REQUIRED
        || profile.last_error_code.as_deref() == Some(SYNC_RECONNECT_REQUIRED);
    // Cancelling a reconnect or hitting another error does not restore the rejected grant.
    profile.last_error_code = Some(
        if reconnect_required {
            SYNC_RECONNECT_REQUIRED
        } else {
            code
        }
        .to_string(),
    );
    profile.last_error = Some(message.to_string());
    if reconnect_required {
        profile.connected = false;
    }
    profile
}

/// Await persisted provider failure metadata without blocking an async runtime worker.
async fn record_sync_error(
    data_dir: &Path,
    provider: SyncProviderKind,
    code: &'static str,
    message: impl Into<String>,
) {
    let message = message.into();
    let data_dir_owned = data_dir.to_path_buf();
    let _ = upsert_profile_async(data_dir, provider, move |existing| {
        profile_with_sync_error(
            existing,
            provider,
            code,
            &message,
            google_requires_reconnect(&data_dir_owned),
        )
    })
    .await;
}

/// Persist the domain and provider error together through the serialized profile owner.
async fn record_domain_sync_error(
    data_dir: &Path,
    provider: SyncProviderKind,
    domain: SyncDomain,
    code: &'static str,
    message: impl Into<String>,
) {
    let message = message.into();
    let _ = upsert_profile_async(data_dir, provider, move |existing| {
        let mut profile = existing.unwrap_or_else(|| default_profile(provider));
        ensure_domain_collections(&mut profile);
        profile.last_error_code = Some(code.to_string());
        profile.last_error = Some(message.clone());
        if let Some(status) = profile
            .domain_statuses
            .iter_mut()
            .find(|s| s.domain == domain)
        {
            status.last_error_code = Some(code.to_string());
            status.last_error = Some(message.clone());
        }
        profile
    })
    .await;
}

/// Publish successful domain metadata only after provider work has completed.
async fn record_domain_sync_success(
    data_dir: &Path,
    provider: SyncProviderKind,
    domain: SyncDomain,
    synced_at: u64,
) -> Result<(), SyncError> {
    upsert_profile_async(data_dir, provider, move |existing| {
        let mut profile = existing.unwrap_or_else(|| default_profile(provider));
        ensure_domain_collections(&mut profile);
        profile.connected = true;
        profile.last_sync = Some(synced_at);
        profile.last_error = None;
        profile.last_error_code = None;
        let enabled = is_domain_enabled(&profile, domain);
        if let Some(status) = profile
            .domain_statuses
            .iter_mut()
            .find(|s| s.domain == domain)
        {
            status.enabled = enabled;
            status.last_sync = Some(synced_at);
            status.last_error = None;
            status.last_error_code = None;
        }
        profile
    })
    .await?;
    Ok(())
}

/// Await removal of persisted provider error metadata through the profile owner.
async fn clear_sync_error(data_dir: &Path, provider: SyncProviderKind) {
    let _ = upsert_profile_async(data_dir, provider, move |existing| {
        let mut profile = existing.unwrap_or_else(|| default_profile(provider));
        ensure_domain_collections(&mut profile);
        profile.last_error = None;
        profile.last_error_code = None;
        profile
    })
    .await;
}

const SYNC_COLLECTION_PASSPHRASE_MIN_LENGTH: usize = 12;

fn resolve_discovered_sync_collection_id(
    mut collection_ids: Vec<String>,
    preferred_sync_collection_id: Option<&str>,
    provider_label: &str,
) -> Result<Option<String>, String> {
    collection_ids.sort();
    collection_ids.dedup();

    let preferred = preferred_sync_collection_id
        .map(str::trim)
        .filter(|value| !value.is_empty());

    if let Some(id) = preferred {
        if collection_ids.iter().any(|existing| existing == id) {
            return Ok(Some(id.to_string()));
        }
        return Err(
            "[sync_collection_id_not_found] Selected encrypted sync collection was not found on google."
                .to_string(),
        );
    }

    match collection_ids.len() {
        0 => Ok(None),
        1 => Ok(collection_ids.into_iter().next()),
        count => Err(format!(
            "[sync_collection_ambiguous_remote] Found {count} existing encrypted sync collections in {provider_label}. Choose which backup to link on this device."
        )),
    }
}

/// Report the device preference together with actual availability of the selected unlock key.
fn collection_status_from_manifest(
    provider: SyncProviderKind,
    manifest: Option<super::types::SyncCollectionManifest>,
) -> SyncCollectionStatus {
    match manifest {
        Some(m) => SyncCollectionStatus {
            provider: provider.as_str().to_string(),
            configured: true,
            sync_collection_id: Some(m.sync_collection_id.clone()),
            key_policy_mode: Some(m.key_policy_mode),
            has_recovery_key: has_recovery_key_slot(&m),
            key_cached: collection_key_cache_metadata_fresh(&m) && load_collection_key(&m).is_ok(),
            remember_on_device: m.remember_on_device.unwrap_or(true),
            verification_error: None,
            verification_error_code: None,
            key_cache_ttl_secs: Some(
                m.key_cache_ttl_secs
                    .unwrap_or(SYNC_COLLECTION_KEY_CACHE_TTL_SECS),
            ),
        },
        None => SyncCollectionStatus {
            provider: provider.as_str().to_string(),
            configured: false,
            sync_collection_id: None,
            key_policy_mode: None,
            has_recovery_key: false,
            key_cached: false,
            remember_on_device: false,
            verification_error: None,
            verification_error_code: None,
            key_cache_ttl_secs: None,
        },
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncHostsSnapshotResult {
    pub domain: String,
    pub count: u64,
    pub records: Vec<HostSyncRecord>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncHostsChangesArgs {
    #[serde(default)]
    pub logical_ids: Option<Vec<String>>,
    #[serde(default)]
    pub include_all: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncHostsChangesResult {
    pub domain: String,
    pub count: u64,
    pub since: Option<u64>,
    pub records: Vec<HostSyncRecord>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncHostsUploadResult {
    pub domain: String,
    pub host_logical_ids: Vec<String>,
    pub uploaded: u64,
    pub credentials_uploaded: u64,
    pub skipped: u64,
    pub synced_at: u64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncHostsRestoreArgs {
    #[serde(default)]
    pub logical_ids: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncHostsRestoreResult {
    pub domain: String,
    pub scanned: u64,
    pub restored: u64,
    pub updated: u64,
    pub credentials_scanned: u64,
    pub credentials_restored: u64,
    pub credentials_updated: u64,
    pub credentials_skipped: u64,
    pub credentials_conflicts: u64,
    pub credentials_failed: u64,
    pub credential_refs_relinked: u64,
    pub skipped: u64,
    pub failed: u64,
    pub synced_at: u64,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncConnectionsRestoreArgs {
    #[serde(default)]
    pub host_logical_ids: Option<Vec<String>>,
    #[serde(default = "default_true")]
    pub include_host_definitions: bool,
    #[serde(default = "default_true")]
    pub include_tunnels: bool,
    #[serde(default = "default_true")]
    pub include_host_snippets: bool,
    #[serde(default = "default_true")]
    pub include_referenced_credentials: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncConnectionsBundledDomainResult {
    pub domain: String,
    pub scanned: u64,
    pub restored: u64,
    pub updated: u64,
    pub skipped: u64,
    pub skipped_orphaned: u64,
    pub failed: u64,
    pub synced_at: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncConnectionsRestoreResult {
    pub hosts: SyncHostsRestoreResult,
    pub tunnels: Option<SyncConnectionsBundledDomainResult>,
    pub host_snippets: Option<SyncConnectionsBundledDomainResult>,
    pub synced_at: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncConnectionsRestorePreviewResult {
    pub provider: String,
    pub hosts_selected: u64,
    pub hosts_new: u64,
    pub hosts_existing: u64,
    pub referenced_credentials: u64,
    pub hosts_failed: u64,
    pub tunnels_scanned: Option<u64>,
    pub tunnels_restorable: Option<u64>,
    pub tunnels_orphaned: Option<u64>,
    pub host_snippets_scanned: Option<u64>,
    pub host_snippets_restorable: Option<u64>,
    pub host_snippets_orphaned: Option<u64>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SyncSnippetsRestoreArgs {
    #[serde(default)]
    pub global_only: bool,
    #[serde(default)]
    pub host_connection_ids: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncRemoteHostInventoryItem {
    pub provider: String,
    pub collection_id: String,
    pub logical_id: String,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub folder: Option<String>,
    pub tags: Vec<String>,
    pub is_favorite: bool,
    pub updated_at: u64,
    pub revision: u64,
    pub has_auth_ref: bool,
    pub credential_id: Option<String>,
    pub local_exists: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncHostsRemoteInventoryResult {
    pub provider: String,
    pub collection_id: String,
    pub scanned: u64,
    pub hosts: Vec<SyncRemoteHostInventoryItem>,
    pub skipped: u64,
    pub failed: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncTunnelsSnapshotResult {
    pub domain: String,
    pub count: u64,
    pub records: Vec<TunnelSyncRecord>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncSnippetsSnapshotResult {
    pub domain: String,
    pub count: u64,
    pub records: Vec<SnippetSyncRecord>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncDomainUploadResult {
    pub domain: String,
    pub uploaded: u64,
    pub skipped: u64,
    pub missing_host_logical_ids: Vec<String>,
    pub synced_at: u64,
}

/// Optional record scope keeps existing full-domain upload callers compatible.
#[derive(Debug, Clone, Copy, Default, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum SyncDomainUploadScope {
    #[default]
    All,
    Hosts,
    Global,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncDomainUploadArgs {
    #[serde(default)]
    pub scope: SyncDomainUploadScope,
    #[serde(default)]
    pub host_logical_ids: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncDomainRestoreResult {
    pub domain: String,
    pub scanned: u64,
    pub restored: u64,
    pub updated: u64,
    pub skipped: u64,
    pub failed: u64,
    pub synced_at: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncDomainPoliciesResult {
    pub provider: String,
    pub policies: Vec<SyncDomainPolicy>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncDomainPolicySetArgs {
    pub domain: String,
    pub enabled: bool,
    #[serde(default)]
    pub mode: Option<SyncPolicyMode>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SyncCredentialPlaintextV1 {
    logical_id: String,
    kind: String,
    label: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    secret: String,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    secret_values: BTreeMap<String, String>,
    notes: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    credential: Option<CredentialEnvelope>,
    revision: u64,
    updated_at: u64,
    #[serde(default)]
    deleted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SyncCredentialEncryptedV1 {
    version: u32,
    provider: String,
    sync_collection_id: String,
    logical_id: String,
    revision: u64,
    updated_at: u64,
    aad: String,
    nonce: String,
    ciphertext: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SyncHostsEncryptedV1 {
    version: u32,
    domain: String,
    provider: String,
    sync_collection_id: String,
    logical_id: String,
    revision: u64,
    updated_at: u64,
    aad: String,
    nonce: String,
    ciphertext: String,
}

fn credential_object_name(sync_collection_id: &str, logical_id: &str) -> String {
    format!(
        "zync-sync-{}-credential-{}.zcred",
        sync_collection_id, logical_id
    )
}

fn credential_aad(sync_collection_id: &str, logical_id: &str, revision: u64) -> String {
    format!(
        "zync:sync-credential:v1|collection:{sync_collection_id}|logical:{logical_id}|revision:{revision}"
    )
}

fn hosts_object_name(sync_collection_id: &str, logical_id: &str) -> String {
    format!(
        "zync-sync-{}-hosts-{}.zhost",
        sync_collection_id, logical_id
    )
}

fn hosts_aad(sync_collection_id: &str, logical_id: &str, revision: u64) -> String {
    format!(
        "zync:sync-hosts:v1|collection:{sync_collection_id}|logical:{logical_id}|revision:{revision}"
    )
}

fn domain_object_name(
    sync_collection_id: &str,
    domain: &str,
    logical_id: &str,
    ext: &str,
) -> String {
    format!(
        "zync-sync-{}-{}-{}.{}",
        sync_collection_id, domain, logical_id, ext
    )
}

fn domain_aad(sync_collection_id: &str, domain: &str, logical_id: &str, revision: u64) -> String {
    format!(
        "zync:sync-{domain}:v1|collection:{sync_collection_id}|logical:{logical_id}|revision:{revision}"
    )
}

/// App-data domains currently derive their upload revision from `updated_at`;
/// vault credential revisions remain independent monotonic counters.
fn default_revision(updated_at: u64) -> u64 {
    if updated_at == 0 {
        1
    } else {
        updated_at
    }
}

fn is_credential_object_name(object_name: &str) -> bool {
    object_name.contains("-credential-") && object_name.ends_with(".zcred")
}

fn is_domain_object_name(object_name: &str, domain: &str, extension: &str) -> bool {
    object_name.contains(&format!("-{}-", domain)) && object_name.ends_with(extension)
}

struct DomainUploadMeta<'a> {
    domain: &'a str,
    logical_id: &'a str,
    revision: u64,
    updated_at: u64,
    extension: &'a str,
}

/// Encrypt one domain record and await both its upload and any failure metadata write.
async fn upload_domain_record<T: serde::Serialize>(
    provider_impl: &dyn VaultProviderV1,
    app: &tauri::AppHandle,
    provider: SyncProviderKind,
    manifest: &super::types::SyncCollectionManifest,
    secret_key: &SecretKey,
    data_dir: &Path,
    payload: &T,
    meta: DomainUploadMeta<'_>,
) -> Result<u64, String> {
    let plaintext_bytes = serde_json::to_vec(payload).map_err(|e| {
        format!(
            "[sync_serialize_failed] Failed to serialize {} record: {e}",
            meta.domain
        )
    })?;
    let aad = domain_aad(
        &manifest.sync_collection_id,
        meta.domain,
        meta.logical_id,
        meta.revision,
    );
    let envelope = encrypt_record(secret_key, &plaintext_bytes, aad.as_bytes()).map_err(|e| {
        format!(
            "[sync_encrypt_failed] Failed to encrypt {} record: {e}",
            meta.domain
        )
    })?;
    let encrypted = SyncHostsEncryptedV1 {
        version: 1,
        domain: meta.domain.to_string(),
        provider: provider.as_str().to_string(),
        sync_collection_id: manifest.sync_collection_id.clone(),
        logical_id: meta.logical_id.to_string(),
        revision: meta.revision,
        updated_at: meta.updated_at,
        aad,
        nonce: base64::engine::general_purpose::STANDARD.encode(envelope.nonce),
        ciphertext: base64::engine::general_purpose::STANDARD.encode(envelope.ciphertext),
    };
    let payload_bytes = serde_json::to_vec(&encrypted).map_err(|e| {
        format!(
            "[sync_serialize_failed] Failed to serialize encrypted {} record: {e}",
            meta.domain
        )
    })?;
    let object_name = domain_object_name(
        &manifest.sync_collection_id,
        meta.domain,
        meta.logical_id,
        meta.extension,
    );
    provider_impl
        .upload_credential_record(app, &object_name, payload_bytes)
        .or_else(async |error| {
            if let Some(domain) = SyncDomain::parse(meta.domain) {
                record_domain_sync_error(
                    data_dir,
                    provider,
                    domain,
                    error.code,
                    error.message.clone(),
                )
                .await;
            } else {
                record_sync_error(data_dir, provider, error.code, error.message.clone()).await;
            }
            Err(sync_error_to_string(&error))
        })
        .await
}

#[derive(Clone)]
struct DomainCollectResult<T> {
    scanned: u64,
    skipped: u64,
    failed: u64,
    records: Vec<T>,
}

/// Download matching domain objects in ordered bounded windows and account for every outcome.
async fn collect_domain_records<T>(
    provider_impl: &dyn VaultProviderV1,
    app: &tauri::AppHandle,
    manifest: &super::types::SyncCollectionManifest,
    secret_key: &SecretKey,
    domain: &str,
    extension: &str,
) -> Result<DomainCollectResult<T>, String>
where
    T: serde::de::DeserializeOwned,
{
    let kind = SyncProviderKind::parse(&manifest.provider).ok_or_else(|| {
        format!(
            "[unknown_provider] Unknown provider in sync collection manifest: {}",
            manifest.provider
        )
    })?;
    let remote_objects =
        list_collection_objects_cached(provider_impl, app, kind, &manifest.sync_collection_id)
            .await?;

    let mut scanned = 0u64;
    let mut skipped = 0u64;
    let mut failed = 0u64;
    let mut records = Vec::<T>::new();

    let objects = remote_objects
        .into_iter()
        .filter(|object| is_domain_object_name(&object.object_name, domain, extension))
        .collect();
    let mut downloaded = read_provider_objects_parallel(provider_impl, app, objects);
    while let Some((_object, result)) = downloaded.next().await {
        scanned = scanned.saturating_add(1);
        let payload = match result {
            Ok(v) => v,
            Err(_) => {
                failed += 1;
                continue;
            }
        };
        let encrypted: SyncHostsEncryptedV1 = match serde_json::from_slice(&payload) {
            Ok(v) => v,
            Err(_) => {
                failed += 1;
                continue;
            }
        };
        if encrypted.domain != domain || encrypted.sync_collection_id != manifest.sync_collection_id
        {
            skipped += 1;
            continue;
        }
        let envelope = match decode_sync_hosts_envelope(&encrypted) {
            Ok(v) => v,
            Err(_) => {
                failed += 1;
                continue;
            }
        };
        let expected_aad = domain_aad(
            &manifest.sync_collection_id,
            domain,
            &encrypted.logical_id,
            encrypted.revision,
        );
        let plaintext = match decrypt_record(secret_key, &envelope, expected_aad.as_bytes()) {
            Ok(v) => v,
            Err(_) => {
                failed += 1;
                continue;
            }
        };
        let record: T = match serde_json::from_slice(&plaintext) {
            Ok(v) => v,
            Err(_) => {
                failed += 1;
                continue;
            }
        };
        records.push(record);
    }

    Ok(DomainCollectResult {
        scanned,
        skipped,
        failed,
        records,
    })
}

impl SyncCredentialPlaintextV1 {
    fn normalize(&mut self) {
        let mut record = PlaintextRecord {
            id: self.logical_id.clone(),
            logical_id: Some(self.logical_id.clone()),
            kind: self.kind.clone(),
            label: self.label.clone(),
            secret: self.secret.clone(),
            secret_values: self.secret_values.clone(),
            notes: self.notes.clone(),
            credential: self.credential.clone(),
            revision: self.revision,
            created_at: self.updated_at,
            updated_at: self.updated_at,
        };
        normalize_record_credential(&mut record);
        self.kind = record.kind.clone();
        self.secret.clear();
        self.secret_values = record.secret_values.clone();
        self.credential = record.credential.clone();
    }
}

struct RemoteHostCollectResult {
    scanned: u64,
    skipped: u64,
    failed: u64,
    records: Vec<(HostSyncRecord, u64)>,
}

/// Resolve which provider host objects to download.
/// When a logical-id filter is present, download only those named files (O(filter)),
/// not every host in the collection (was O(all hosts) — made Keep-and-open very slow).
fn host_objects_for_collect(
    collection_id: &str,
    logical_id_filter: Option<&HashSet<String>>,
    listed: Vec<ProviderCredentialObject>,
) -> Vec<ProviderCredentialObject> {
    if let Some(filter) = logical_id_filter {
        if !filter.is_empty() {
            return filter
                .iter()
                .map(|logical_id| ProviderCredentialObject {
                    object_name: hosts_object_name(collection_id, logical_id),
                    object_id: None,
                    content_checksum: None,
                })
                .collect();
        }
    }
    listed
        .into_iter()
        .filter(|object| is_domain_object_name(&object.object_name, "hosts", ".zhost"))
        .collect()
}

/// Resolve selected credential object names without downloading unrelated credentials.
fn credential_objects_for_restore(
    collection_id: &str,
    requested_logical_ids: Option<&HashSet<String>>,
    listed: Vec<ProviderCredentialObject>,
) -> Vec<ProviderCredentialObject> {
    let mut by_name: HashMap<String, ProviderCredentialObject> = HashMap::new();
    for object in listed {
        by_name.insert(object.object_name.clone(), object);
    }
    if let Some(filter) = requested_logical_ids {
        if !filter.is_empty() {
            return filter
                .iter()
                .map(|logical_id| {
                    let object_name = credential_object_name(collection_id, logical_id);
                    by_name
                        .get(&object_name)
                        .cloned()
                        .unwrap_or(ProviderCredentialObject {
                            object_name,
                            object_id: None,
                            content_checksum: None,
                        })
                })
                .collect();
        }
    }
    by_name
        .into_values()
        .filter(|object| is_credential_object_name(&object.object_name))
        .collect()
}

const DRIVE_READ_CONCURRENCY: usize = 8;
const DRIVE_READ_MAX_ATTEMPTS: u32 = 3;

fn is_retryable_drive_read_error(message: &str) -> bool {
    let lower = message.to_ascii_lowercase();
    lower.contains("429")
        || lower.contains("403")
        || lower.contains("rate limit")
        || lower.contains("timeout")
        || lower.contains("temporar")
        || lower.contains("connection reset")
        || lower.contains("provider_http_failed")
}

async fn read_provider_object_with_retry(
    provider: &dyn VaultProviderV1,
    app: &tauri::AppHandle,
    object: &ProviderCredentialObject,
) -> Result<Vec<u8>, SyncError> {
    let mut attempt = 0u32;
    loop {
        attempt = attempt.saturating_add(1);
        match provider.read_credential_record(app, object).await {
            Ok(bytes) => return Ok(bytes),
            Err(error) => {
                let message = sync_error_to_string(&error);
                if attempt >= DRIVE_READ_MAX_ATTEMPTS || !is_retryable_drive_read_error(&message) {
                    return Err(error);
                }
                let delay_ms = 200u64.saturating_mul(1u64 << (attempt.saturating_sub(1)));
                tokio::time::sleep(std::time::Duration::from_millis(delay_ms)).await;
            }
        }
    }
}

/// Keep only the active request window and deliver each payload directly to its consumer.
fn read_provider_objects_parallel<'a>(
    provider: &'a dyn VaultProviderV1,
    app: &'a tauri::AppHandle,
    objects: Vec<ProviderCredentialObject>,
) -> BoxStream<'a, (ProviderCredentialObject, Result<Vec<u8>, String>)> {
    super::work_window::read_window(objects, DRIVE_READ_CONCURRENCY, move |object| async move {
        let result =
            std::panic::AssertUnwindSafe(read_provider_object_with_retry(provider, app, &object))
                .catch_unwind()
                .await;
        let result = match result {
            Ok(result) => result.map_err(|error| sync_error_to_string(&error)),
            Err(_) => Err("[sync_drive_read_task_failed] Provider read panicked".into()),
        };
        (object, result)
    })
    .boxed()
}

/// Consume ordered bounded host downloads while retaining decode and filter accounting.
async fn collect_remote_host_records(
    provider_impl: &dyn VaultProviderV1,
    app: &tauri::AppHandle,
    provider: SyncProviderKind,
    manifest: &super::types::SyncCollectionManifest,
    secret_key: &SecretKey,
    logical_id_filter: Option<&HashSet<String>>,
) -> Result<RemoteHostCollectResult, String> {
    // Full listing only when we need every host (inventory / unfiltered restore).
    // Filtered restore constructs object names and downloads those files only.
    let listed = if logical_id_filter.map(|f| !f.is_empty()).unwrap_or(false) {
        cached_listing(&manifest.sync_collection_id, provider).unwrap_or_default()
    } else {
        list_collection_objects_cached(provider_impl, app, provider, &manifest.sync_collection_id)
            .await?
    };

    let remote_objects =
        host_objects_for_collect(&manifest.sync_collection_id, logical_id_filter, listed);

    let mut scanned = 0u64;
    let mut skipped = 0u64;
    let mut failed = 0u64;
    let mut records = Vec::<(HostSyncRecord, u64)>::new();

    let mut downloaded = read_provider_objects_parallel(provider_impl, app, remote_objects);
    while let Some((_object, result)) = downloaded.next().await {
        scanned = scanned.saturating_add(1);
        let payload = match result {
            Ok(bytes) => bytes,
            Err(_) => {
                failed = failed.saturating_add(1);
                continue;
            }
        };
        let encrypted: SyncHostsEncryptedV1 = match serde_json::from_slice(&payload) {
            Ok(parsed) => parsed,
            Err(_) => {
                failed = failed.saturating_add(1);
                continue;
            }
        };
        if encrypted.sync_collection_id != manifest.sync_collection_id
            || encrypted.domain != "hosts"
            || encrypted.provider != provider.as_str()
        {
            skipped = skipped.saturating_add(1);
            continue;
        }
        if let Some(filter) = logical_id_filter {
            let lid = encrypted.logical_id.as_str();
            let lid_norm = normalize_host_connection_id(lid);
            let matched = filter.contains(lid)
                || filter.contains(&lid_norm)
                || filter
                    .iter()
                    .any(|candidate| normalize_host_connection_id(candidate) == lid_norm);
            if !matched {
                skipped = skipped.saturating_add(1);
                continue;
            }
        }
        let envelope = match decode_sync_hosts_envelope(&encrypted) {
            Ok(env) => env,
            Err(_) => {
                failed = failed.saturating_add(1);
                continue;
            }
        };
        let expected_aad = hosts_aad(
            &manifest.sync_collection_id,
            &encrypted.logical_id,
            encrypted.revision,
        );
        let plaintext = match decrypt_record(secret_key, &envelope, expected_aad.as_bytes()) {
            Ok(bytes) => bytes,
            Err(_) => {
                failed = failed.saturating_add(1);
                continue;
            }
        };
        let mut record: HostSyncRecord = match serde_json::from_slice(&plaintext) {
            Ok(parsed) => parsed,
            Err(_) => {
                failed = failed.saturating_add(1);
                continue;
            }
        };
        if record.logical_id.trim().is_empty() {
            record.logical_id = encrypted.logical_id;
        }
        records.push((record, encrypted.revision));
    }

    Ok(RemoteHostCollectResult {
        scanned,
        skipped,
        failed,
        records,
    })
}

fn decode_sync_envelope(record: &SyncCredentialEncryptedV1) -> Result<EncryptedEnvelope, String> {
    let nonce_bytes = base64::engine::general_purpose::STANDARD
        .decode(&record.nonce)
        .map_err(|e| format!("[sync_decode_failed] Invalid nonce encoding: {e}"))?;
    let nonce: [u8; 24] = nonce_bytes
        .as_slice()
        .try_into()
        .map_err(|_| "[sync_decode_failed] Invalid nonce size in provider record".to_string())?;

    let ciphertext = base64::engine::general_purpose::STANDARD
        .decode(&record.ciphertext)
        .map_err(|e| format!("[sync_decode_failed] Invalid ciphertext encoding: {e}"))?;

    Ok(EncryptedEnvelope { nonce, ciphertext })
}

fn decode_sync_hosts_envelope(record: &SyncHostsEncryptedV1) -> Result<EncryptedEnvelope, String> {
    let nonce_bytes = base64::engine::general_purpose::STANDARD
        .decode(&record.nonce)
        .map_err(|e| format!("[sync_decode_failed] Invalid nonce encoding: {e}"))?;
    let ciphertext = base64::engine::general_purpose::STANDARD
        .decode(&record.ciphertext)
        .map_err(|e| format!("[sync_decode_failed] Invalid ciphertext encoding: {e}"))?;

    let nonce: [u8; 24] = nonce_bytes
        .try_into()
        .map_err(|_| "[sync_decode_failed] Invalid nonce length".to_string())?;

    Ok(EncryptedEnvelope { nonce, ciphertext })
}

fn normalize_requested_logical_ids(args: &SyncRestoreCredentialsArgs) -> Option<HashSet<String>> {
    args.logical_ids.as_ref().map(|ids| {
        ids.iter()
            .map(|id| id.trim())
            .filter(|id| !id.is_empty())
            .map(str::to_string)
            .collect()
    })
}

fn normalize_resolve_conflict_ids(args: &SyncRestoreCredentialsArgs) -> HashSet<String> {
    args.resolve_conflict_logical_ids
        .as_ref()
        .map(|ids| {
            ids.iter()
                .map(|id| id.trim())
                .filter(|id| !id.is_empty())
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum RestoreDecision {
    RestoreNew,
    UpdateExisting,
    ApplyDelete,
    SkipStale,
    SkipAlreadyDeleted,
    Conflict,
}

fn same_payload(existing: &PlaintextRecord, remote: &SyncCredentialPlaintextV1) -> bool {
    existing.kind == remote.kind
        && existing.label == remote.label
        && existing.secret_values == remote.secret_values
        && existing.notes == remote.notes
        && existing.credential == remote.credential
}

fn decide_restore_action(
    existing: Option<&PlaintextRecord>,
    remote: &SyncCredentialPlaintextV1,
) -> RestoreDecision {
    let Some(local) = existing else {
        return if remote.deleted {
            RestoreDecision::SkipAlreadyDeleted
        } else {
            RestoreDecision::RestoreNew
        };
    };

    if remote.deleted {
        if remote.revision > local.revision
            || (remote.revision == local.revision && remote.updated_at >= local.updated_at)
        {
            return RestoreDecision::ApplyDelete;
        }
        return RestoreDecision::SkipAlreadyDeleted;
    }

    if remote.revision > local.revision {
        return RestoreDecision::UpdateExisting;
    }
    if remote.revision < local.revision {
        return RestoreDecision::SkipStale;
    }

    // Same revision: compare payload and timestamps.
    if same_payload(local, remote) {
        return RestoreDecision::SkipStale;
    }
    if remote.updated_at > local.updated_at {
        return RestoreDecision::UpdateExisting;
    }
    if remote.updated_at < local.updated_at {
        return RestoreDecision::SkipStale;
    }

    RestoreDecision::Conflict
}

fn parse_remote_sync_record(
    payload: &[u8],
    expected_collection_id: &str,
    secret_key: &SecretKey,
) -> Result<(String, SyncCredentialPlaintextV1), String> {
    let encrypted = serde_json::from_slice::<SyncCredentialEncryptedV1>(payload)
        .map_err(|e| format!("[sync_parse_failed] Failed to parse encrypted record: {e}"))?;

    if encrypted.version != 1 {
        return Err(format!(
            "[sync_schema_unsupported] Unsupported provider record version: {}",
            encrypted.version
        ));
    }
    if encrypted.sync_collection_id != expected_collection_id {
        return Err(
            "[sync_collection_mismatch] Provider record belongs to a different sync collection"
                .to_string(),
        );
    }

    let logical_id = encrypted.logical_id.trim().to_string();
    if logical_id.is_empty() {
        return Err("[sync_logical_id_missing] Provider record missing logical id".to_string());
    }
    if crate::ai::is_local_only_credential_logical_id(&logical_id) {
        return Err(
            "[sync_local_only_credential] AI provider credentials are local-only and cannot be restored from sync."
                .to_string(),
        );
    }

    let envelope = decode_sync_envelope(&encrypted)?;
    let expected_aad = credential_aad(expected_collection_id, &logical_id, encrypted.revision);
    let plaintext_bytes = decrypt_record(secret_key, &envelope, expected_aad.as_bytes())
        .map_err(|e| format!("[sync_decrypt_failed] Failed to decrypt provider record: {e}"))?;
    let mut plaintext = serde_json::from_slice::<SyncCredentialPlaintextV1>(&plaintext_bytes)
        .map_err(|e| format!("[sync_parse_failed] Failed to parse decrypted payload: {e}"))?;
    plaintext.normalize();
    if plaintext.logical_id.trim().is_empty() {
        plaintext.logical_id = logical_id.clone();
    }
    if plaintext.logical_id != logical_id {
        return Err(
            "[sync_logical_id_mismatch] Provider header/payload logical id mismatch".to_string(),
        );
    }
    Ok((logical_id, plaintext))
}

/// Build the complete sync payload once for encryption and keyed upload equality.
fn credential_sync_plaintext(record: &PlaintextRecord) -> SyncCredentialPlaintextV1 {
    SyncCredentialPlaintextV1 {
        logical_id: VaultService::record_logical_id(record),
        kind: record.kind.clone(),
        label: record.label.clone(),
        secret: String::new(),
        secret_values: record.secret_values.clone(),
        notes: record.notes.clone(),
        credential: record.credential.clone(),
        revision: record.revision,
        updated_at: record.updated_at,
        deleted: false,
    }
}

/// Fingerprint every encrypted field without persisting plaintext or an unkeyed secret hash.
fn credential_upload_fingerprint(
    record: &PlaintextRecord,
    key: &SecretKey,
) -> Result<String, String> {
    let json = zeroize::Zeroizing::new(
        serde_json::to_string(&credential_sync_plaintext(record))
            .map_err(|error| format!("[sync_serialize_failed] {error}"))?,
    );
    derive_secret_fingerprint(key, &json)
        .map_err(|error| format!("[sync_fingerprint_failed] {error}"))
}

/// Encrypt the canonical credential payload with its collection-bound authenticated metadata.
fn build_credential_provider_record(
    kind: SyncProviderKind,
    manifest: &SyncCollectionManifest,
    secret_key: &SecretKey,
    record: &PlaintextRecord,
) -> Result<(String, ProviderUploadRecord), String> {
    let logical_id = VaultService::record_logical_id(record);
    if crate::ai::is_local_only_credential_logical_id(&logical_id) {
        return Err(
            "[sync_local_only_credential] AI provider credentials are local-only and cannot be synced."
                .to_string(),
        );
    }
    let plaintext = credential_sync_plaintext(record);

    let plaintext_bytes = serde_json::to_vec(&plaintext)
        .map_err(|e| format!("[sync_serialize_failed] Failed to serialize credential: {e}"))?;
    let aad = credential_aad(&manifest.sync_collection_id, &logical_id, record.revision);
    let envelope = encrypt_record(secret_key, &plaintext_bytes, aad.as_bytes()).map_err(|e| {
        format!("[sync_encrypt_failed] Failed to encrypt credential for provider sync: {e}")
    })?;

    let encrypted = SyncCredentialEncryptedV1 {
        version: 1,
        provider: kind.as_str().to_string(),
        sync_collection_id: manifest.sync_collection_id.clone(),
        logical_id: logical_id.clone(),
        revision: record.revision,
        updated_at: record.updated_at,
        aad,
        nonce: base64::engine::general_purpose::STANDARD.encode(envelope.nonce),
        ciphertext: base64::engine::general_purpose::STANDARD.encode(envelope.ciphertext),
    };
    let payload = serde_json::to_vec(&encrypted).map_err(|e| {
        format!("[sync_serialize_failed] Failed to serialize encrypted record: {e}")
    })?;
    let object_name = credential_object_name(&manifest.sync_collection_id, &logical_id);

    Ok((
        logical_id,
        ProviderUploadRecord {
            object_name,
            payload,
        },
    ))
}

fn credential_is_syncable(record: &PlaintextRecord) -> bool {
    !crate::ai::is_local_only_credential_logical_id(&VaultService::record_logical_id(record))
}

#[derive(Debug, Default, Clone, Copy)]
struct CredentialRestoreStats {
    scanned: u64,
    restored: u64,
    updated: u64,
    tombstones_applied: u64,
    skipped: u64,
    conflicts: u64,
    failed: u64,
}

fn host_auth_credential_ids(records: &[HostSyncRecord]) -> HashSet<String> {
    records
        .iter()
        .filter_map(|record| record.auth_ref.as_ref())
        .filter_map(|auth_ref| auth_ref.credential_id.as_deref())
        .map(str::trim)
        .filter(|id| !id.is_empty())
        .map(str::to_string)
        .collect()
}

fn normalize_host_connection_id(value: &str) -> String {
    value.trim().to_ascii_lowercase()
}

fn host_connection_id_set(records: &[HostSyncRecord]) -> HashSet<String> {
    records
        .iter()
        .map(|record| normalize_host_connection_id(&record.logical_id))
        .collect()
}

fn local_host_connection_id_set(provider_data_dir: &Path) -> Result<HashSet<String>, String> {
    Ok(load_hosts_sync_records(provider_data_dir)
        .map_err(|e| sync_error_to_string(&e))?
        .into_iter()
        .map(|record| normalize_host_connection_id(&record.logical_id))
        .collect())
}

fn resolve_bundle_eligible_host_ids(
    remote_records: &[HostSyncRecord],
    local_host_ids: &HashSet<String>,
    include_host_definitions: bool,
) -> HashSet<String> {
    let remote_ids = host_connection_id_set(remote_records);
    if include_host_definitions {
        return remote_ids;
    }
    remote_ids
        .into_iter()
        .filter(|id| local_host_ids.contains(id))
        .collect()
}

fn host_connection_id_matches(set: &HashSet<String>, connection_id: &str) -> bool {
    set.contains(&normalize_host_connection_id(connection_id))
}

fn filter_host_records_for_eligible_hosts(
    records: Vec<HostSyncRecord>,
    eligible_host_ids: &HashSet<String>,
) -> Vec<HostSyncRecord> {
    records
        .into_iter()
        .filter(|record| host_connection_id_matches(eligible_host_ids, &record.logical_id))
        .collect()
}

fn filter_tunnel_records_for_hosts(
    records: Vec<TunnelSyncRecord>,
    eligible_host_ids: &HashSet<String>,
) -> (Vec<TunnelSyncRecord>, u64) {
    let mut skipped_orphaned = 0u64;
    let filtered = records
        .into_iter()
        .filter(|record| {
            if host_connection_id_matches(eligible_host_ids, &record.connection_id) {
                true
            } else {
                skipped_orphaned = skipped_orphaned.saturating_add(1);
                false
            }
        })
        .collect();
    (filtered, skipped_orphaned)
}

fn filter_host_scoped_snippet_records(
    records: Vec<SnippetSyncRecord>,
    eligible_host_ids: &HashSet<String>,
) -> (Vec<SnippetSyncRecord>, u64) {
    let mut skipped_orphaned = 0u64;
    let filtered = records
        .into_iter()
        .filter(|record| {
            let Some(connection_id) = record
                .connection_id
                .as_deref()
                .map(str::trim)
                .filter(|value| !value.is_empty())
            else {
                // Global snippets (no connection_id) are excluded from host-scoped restore
                // but are not orphaned host references.
                return false;
            };
            if host_connection_id_matches(eligible_host_ids, connection_id) {
                true
            } else {
                skipped_orphaned = skipped_orphaned.saturating_add(1);
                false
            }
        })
        .collect();
    (filtered, skipped_orphaned)
}

fn filter_global_snippet_records(records: Vec<SnippetSyncRecord>) -> (Vec<SnippetSyncRecord>, u64) {
    let mut skipped_host_scoped = 0u64;
    let filtered = records
        .into_iter()
        .filter(|record| {
            let is_global = record
                .connection_id
                .as_deref()
                .map(str::trim)
                .is_none_or(|value| value.is_empty());
            if is_global {
                true
            } else {
                skipped_host_scoped = skipped_host_scoped.saturating_add(1);
                false
            }
        })
        .collect();
    (filtered, skipped_host_scoped)
}

/// Select host dependencies without changing the records or exposing global snippets in a host upload.
fn select_snippet_upload_records(
    records: Vec<SnippetSyncRecord>,
    scope: SyncDomainUploadScope,
    eligible_host_ids: &HashSet<String>,
) -> (Vec<SnippetSyncRecord>, u64) {
    let count = records.len() as u64;
    let selected = match scope {
        SyncDomainUploadScope::All => records,
        SyncDomainUploadScope::Hosts => {
            filter_host_scoped_snippet_records(records, eligible_host_ids).0
        }
        SyncDomainUploadScope::Global => filter_global_snippet_records(records).0,
    };
    let skipped = count - selected.len() as u64;
    (selected, skipped)
}

/// Intersect live hosts with the acknowledged upload batch; an explicit empty batch never means all hosts.
fn restrict_upload_hosts(
    mut eligible: HashSet<String>,
    requested: &Option<Vec<String>>,
) -> HashSet<String> {
    if let Some(requested) = requested {
        let requested = requested
            .iter()
            .map(|id| normalize_host_connection_id(id))
            .collect::<HashSet<_>>();
        eligible.retain(|id| requested.contains(id));
    }
    eligible
}

/// Distinguish hosts lost after acknowledgement from unrelated records intentionally excluded by scope.
fn upload_host_scope(
    eligible: HashSet<String>,
    requested: &Option<Vec<String>>,
) -> (HashSet<String>, Vec<String>) {
    let mut missing = requested
        .as_ref()
        .map(|ids| {
            ids.iter()
                .map(|id| normalize_host_connection_id(id))
                .filter(|id| !eligible.contains(id))
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    missing.sort();
    missing.dedup();
    (restrict_upload_hosts(eligible, requested), missing)
}

fn normalize_tunnel_records(records: Vec<TunnelSyncRecord>) -> Vec<TunnelSyncRecord> {
    records
        .into_iter()
        .map(|mut record| {
            if record.logical_id.trim().is_empty() {
                record.logical_id = format!(
                    "{}:{}:{}:{}",
                    record.connection_id.trim().to_ascii_lowercase(),
                    record.local_port,
                    record.remote_host.trim().to_ascii_lowercase(),
                    record.remote_port
                );
            }
            record
        })
        .collect()
}

fn normalize_snippet_records(records: Vec<SnippetSyncRecord>) -> Vec<SnippetSyncRecord> {
    records
        .into_iter()
        .map(|mut record| {
            if record.logical_id.trim().is_empty() {
                record.logical_id = snippet_record_logical_id(&record);
            }
            record
        })
        .collect()
}

/// Restore required credentials before publishing hosts and their repaired references.
async fn execute_hosts_restore_step(
    app: &tauri::AppHandle,
    vault: &Mutex<VaultService>,
    provider_impl: &dyn VaultProviderV1,
    provider_data_dir: &Path,
    kind: SyncProviderKind,
    manifest: &SyncCollectionManifest,
    secret_key: &SecretKey,
    scanned: u64,
    skipped: u64,
    failed: u64,
    records: Vec<HostSyncRecord>,
    include_referenced_credentials: bool,
    apply_host_records: bool,
) -> Result<SyncHostsRestoreResult, String> {
    let credential_ids = host_auth_credential_ids(&records);
    let vault_ready_for_credentials =
        if include_referenced_credentials && !credential_ids.is_empty() {
            local_vault_ready_for_credential_restore(vault).await?
        } else {
            false
        };
    let credential_stats = if !include_referenced_credentials || credential_ids.is_empty() {
        CredentialRestoreStats::default()
    } else if vault_ready_for_credentials {
        restore_credentials_from_provider_records(
            app,
            vault,
            provider_impl,
            provider_data_dir,
            kind,
            manifest,
            secret_key,
            Some(&credential_ids),
            &HashSet::new(),
        )
        .await?
    } else {
        // Hosts/tunnels can still land. Keys stay on Drive until Local Vault exists.
        CredentialRestoreStats {
            skipped: credential_ids.len() as u64,
            ..CredentialRestoreStats::default()
        }
    };

    let (restored, updated) = if apply_host_records {
        apply_hosts_restore_records(provider_data_dir, &records)
            .map_err(|e| sync_error_to_string(&e))?
    } else {
        (0, 0)
    };
    let credential_refs_relinked = if include_referenced_credentials
        && !credential_ids.is_empty()
        && vault_ready_for_credentials
    {
        let svc = vault.lock().await;
        crate::vault::commands::repair_connection_refs(provider_data_dir, &svc)
            .map(|result| result.relinked_item_ids as u64)
            .map_err(|e| sync_local_error("vault_ref_repair_failed", e.to_string()))?
    } else {
        0
    };
    let synced_at = now_secs();
    if apply_host_records {
        record_domain_sync_success(provider_data_dir, kind, SyncDomain::Hosts, synced_at)
            .await
            .map_err(|e| sync_error_to_string(&e))?;
    }

    Ok(SyncHostsRestoreResult {
        domain: "hosts".to_string(),
        scanned,
        restored,
        updated,
        credentials_scanned: credential_stats.scanned,
        credentials_restored: credential_stats.restored,
        credentials_updated: credential_stats.updated,
        credentials_skipped: credential_stats.skipped,
        credentials_conflicts: credential_stats.conflicts,
        credentials_failed: credential_stats.failed,
        credential_refs_relinked,
        skipped,
        failed,
        synced_at,
    })
}

async fn local_vault_ready_for_credential_restore(
    vault: &Mutex<VaultService>,
) -> Result<bool, String> {
    let mut svc = vault.lock().await;
    match svc
        .status()
        .map_err(|e| sync_local_error("vault_status_failed", e.to_string()))?
    {
        VaultStatus::Unlocked { .. } => Ok(true),
        VaultStatus::Locked { .. } | VaultStatus::Uninitialized => Ok(false),
    }
}

async fn ensure_unlocked_vault_for_credential_restore(
    vault: &Mutex<VaultService>,
    context: &str,
) -> Result<(), String> {
    let mut svc = vault.lock().await;
    match svc
        .status()
        .map_err(|e| sync_local_error("vault_status_failed", e.to_string()))?
    {
        VaultStatus::Unlocked { .. } => Ok(()),
        VaultStatus::Locked { .. } => Err(format!(
            "[vault_locked] Unlock the local vault before restoring {context}."
        )),
        VaultStatus::Uninitialized => Err(format!(
            "[vault_uninitialized] Initialize the local vault before restoring {context}."
        )),
    }
}

// Work windows limit additional decrypted payload and lock hold time, never restore size.
const CREDENTIAL_RESTORE_BATCH_RECORDS: usize = 32;
const CREDENTIAL_RESTORE_BATCH_BYTES: usize = 1024 * 1024;

/// One validated provider record retained only until its bounded write window completes.
struct PreparedCredentialRestore {
    object_name: String,
    logical_id: String,
    plaintext: SyncCredentialPlaintextV1,
}

/// Route the same restore policy through either a shared transaction or the single-write fallback.
enum CredentialRestoreWriter<'a, 'vault> {
    Direct(&'a VaultService),
    Batch(&'a mut VaultRestoreBatch<'vault>),
}

impl CredentialRestoreWriter<'_, '_> {
    /// Resolve identity from the active write view, including earlier records in a batch.
    fn item_get_by_logical_id(
        &self,
        id: &str,
    ) -> Result<PlaintextRecord, crate::vault::error::VaultError> {
        match self {
            Self::Direct(svc) => svc.item_get_by_logical_id(id),
            Self::Batch(batch) => batch.item_get_by_logical_id(id),
        }
    }
    /// Preserve the existing native tombstone implementation in both write modes.
    fn item_delete(&mut self, id: &str) -> Result<(), crate::vault::error::VaultError> {
        match self {
            Self::Direct(svc) => svc.item_delete(id),
            Self::Batch(batch) => batch.item_delete(id),
        }
    }
    /// Create through the existing sync-specific validation and encryption path.
    fn item_create_from_sync(
        &mut self,
        label: &str,
        kind: &str,
        values: &BTreeMap<String, String>,
        notes: Option<&str>,
        credential: Option<&CredentialEnvelope>,
        id: &str,
        revision: u64,
        updated_at: u64,
    ) -> Result<PlaintextRecord, crate::vault::error::VaultError> {
        match self {
            Self::Direct(svc) => svc.item_create_from_sync(
                label, kind, values, notes, credential, id, revision, updated_at,
            ),
            Self::Batch(batch) => batch.item_create_from_sync(
                label, kind, values, notes, credential, id, revision, updated_at,
            ),
        }
    }
    /// Retain remote revisions/timestamps and revision snapshots through either write mode.
    fn item_apply_sync_restore(
        &mut self,
        item_id: &str,
        logical_id: &str,
        label: &str,
        kind: &str,
        values: &BTreeMap<String, String>,
        notes: Option<&str>,
        credential: Option<&CredentialEnvelope>,
        revision: u64,
        updated_at: u64,
    ) -> Result<PlaintextRecord, crate::vault::error::VaultError> {
        match self {
            Self::Direct(svc) => svc.item_apply_sync_restore(
                item_id, logical_id, label, kind, values, notes, credential, revision, updated_at,
            ),
            Self::Batch(batch) => batch.item_apply_sync_restore(
                item_id, logical_id, label, kind, values, notes, credential, revision, updated_at,
            ),
        }
    }
}

/// Apply the existing create/update/delete/conflict rules without committing a result early.
fn apply_credential_restore(
    writer: &mut CredentialRestoreWriter<'_, '_>,
    logical_id: &str,
    plaintext: &SyncCredentialPlaintextV1,
    resolve_conflict_logical_ids: &HashSet<String>,
) -> anyhow::Result<RestoreDecision> {
    match writer.item_get_by_logical_id(logical_id) {
        Ok(existing) => {
            let decision = decide_restore_action(Some(&existing), plaintext);
            match decision {
                RestoreDecision::UpdateExisting => writer
                    .item_apply_sync_restore(
                        &existing.id,
                        logical_id,
                        &plaintext.label,
                        &plaintext.kind,
                        &plaintext.secret_values,
                        plaintext.notes.as_deref(),
                        plaintext.credential.as_ref(),
                        plaintext.revision,
                        plaintext.updated_at,
                    )
                    .map(|_| decision)
                    .map_err(|e| anyhow::anyhow!("[vault_update_failed] {e}")),
                RestoreDecision::ApplyDelete => writer
                    .item_delete(&existing.id)
                    .map(|_| decision)
                    .map_err(|e| anyhow::anyhow!("[vault_delete_failed] {e}")),
                RestoreDecision::Conflict if resolve_conflict_logical_ids.contains(logical_id) => {
                    writer
                        .item_apply_sync_restore(
                            &existing.id,
                            logical_id,
                            &plaintext.label,
                            &plaintext.kind,
                            &plaintext.secret_values,
                            plaintext.notes.as_deref(),
                            plaintext.credential.as_ref(),
                            plaintext.revision,
                            plaintext.updated_at,
                        )
                        .map(|_| RestoreDecision::UpdateExisting)
                        .map_err(|e| anyhow::anyhow!("[vault_update_failed] {e}"))
                }
                _ => Ok::<_, anyhow::Error>(decision),
            }
        }
        Err(crate::vault::error::VaultError::RecordNotFound(_)) => {
            let decision = decide_restore_action(None, plaintext);
            match decision {
                RestoreDecision::RestoreNew => writer
                    .item_create_from_sync(
                        &plaintext.label,
                        &plaintext.kind,
                        &plaintext.secret_values,
                        plaintext.notes.as_deref(),
                        plaintext.credential.as_ref(),
                        logical_id,
                        plaintext.revision,
                        plaintext.updated_at,
                    )
                    .map(|_| decision)
                    .map_err(|e| anyhow::anyhow!("[vault_create_failed] {e}")),
                _ => Ok::<_, anyhow::Error>(decision),
            }
        }
        Err(error) => Err(anyhow::anyhow!("[vault_lookup_failed] {error}")),
    }
}

/// Commit once; retry safely aborted windows individually, never replay an uncertain commit.
fn apply_credential_restore_chunk(
    svc: &VaultService,
    records: &[PreparedCredentialRestore],
    resolve_conflict_ids: &HashSet<String>,
) -> Vec<Result<RestoreDecision, String>> {
    if records.is_empty() {
        return Vec::new();
    }
    let result: Result<Vec<RestoreDecision>, VaultRestoreBatchError<anyhow::Error>> = svc
        .with_sync_restore_batch(|batch| {
            let mut writer = CredentialRestoreWriter::Batch(batch);
            records
                .iter()
                .map(|record| {
                    apply_credential_restore(
                        &mut writer,
                        &record.logical_id,
                        &record.plaintext,
                        resolve_conflict_ids,
                    )
                })
                .collect()
        });
    match result {
        Ok(decisions) => decisions.into_iter().map(Ok).collect(),
        Err(VaultRestoreBatchError::Aborted(_)) => {
            let mut writer = CredentialRestoreWriter::Direct(svc);
            records
                .iter()
                .map(|record| {
                    apply_credential_restore(
                        &mut writer,
                        &record.logical_id,
                        &record.plaintext,
                        resolve_conflict_ids,
                    )
                    .map_err(|error| error.to_string())
                })
                .collect()
        }
        Err(VaultRestoreBatchError::Commit(error)) => records
            .iter()
            .map(|_| Err(format!("[vault_commit_failed] {error}")))
            .collect(),
    }
}

/// Apply a bounded write window under one vault guard and count only completed durable outcomes.
async fn flush_credential_restore_chunk(
    vault: &Mutex<VaultService>,
    records: &mut Vec<PreparedCredentialRestore>,
    resolve_conflict_ids: &HashSet<String>,
    stats: &mut CredentialRestoreStats,
) {
    if records.is_empty() {
        return;
    }
    let outcomes = {
        let svc = vault.lock().await;
        apply_credential_restore_chunk(&svc, records, resolve_conflict_ids)
    };
    for (record, outcome) in records.drain(..).zip(outcomes) {
        match outcome {
            Ok(RestoreDecision::RestoreNew) => stats.restored = stats.restored.saturating_add(1),
            Ok(RestoreDecision::UpdateExisting) => stats.updated = stats.updated.saturating_add(1),
            Ok(RestoreDecision::ApplyDelete) => {
                stats.tombstones_applied = stats.tombstones_applied.saturating_add(1)
            }
            Ok(RestoreDecision::SkipStale | RestoreDecision::SkipAlreadyDeleted) => {
                stats.skipped = stats.skipped.saturating_add(1)
            }
            Ok(RestoreDecision::Conflict) => {
                stats.conflicts = stats.conflicts.saturating_add(1);
                eprintln!("[sync] Conflict detected for '{}' (same revision/timestamp with divergent payload)", record.logical_id);
            }
            Err(error) => {
                stats.failed = stats.failed.saturating_add(1);
                eprintln!(
                    "[sync] Failed applying provider object '{}': {}",
                    record.object_name, error
                );
            }
        }
    }
}

/// Restore every selected provider record using bounded local transactions and unchanged transport.
async fn restore_credentials_from_provider_records(
    app: &tauri::AppHandle,
    vault: &Mutex<VaultService>,
    provider_impl: &dyn VaultProviderV1,
    provider_data_dir: &Path,
    kind: SyncProviderKind,
    manifest: &SyncCollectionManifest,
    secret_key: &SecretKey,
    requested_logical_ids: Option<&HashSet<String>>,
    resolve_conflict_logical_ids: &HashSet<String>,
) -> Result<CredentialRestoreStats, String> {
    ensure_unlocked_vault_for_credential_restore(vault, "provider credentials").await?;

    let listed =
        list_collection_objects_cached(provider_impl, app, kind, &manifest.sync_collection_id)
            .or_else(async |message| {
                record_sync_error(
                    provider_data_dir,
                    kind,
                    "sync_credentials_list_failed",
                    message.clone(),
                )
                .await;
                Err(message)
            })
            .await?;

    let remote_objects =
        credential_objects_for_restore(&manifest.sync_collection_id, requested_logical_ids, listed);

    let downloaded = read_provider_objects_parallel(provider_impl, app, remote_objects);
    Ok(restore_downloaded_credentials(
        vault,
        downloaded,
        &manifest.sync_collection_id,
        secret_key,
        requested_logical_ids,
        resolve_conflict_logical_ids,
    )
    .await)
}

/// Parse/filter downloaded payloads outside the vault lock and apply bounded local write windows.
async fn restore_downloaded_credentials<S>(
    vault: &Mutex<VaultService>,
    mut downloaded: S,
    collection_id: &str,
    secret_key: &SecretKey,
    requested_logical_ids: Option<&HashSet<String>>,
    resolve_conflict_logical_ids: &HashSet<String>,
) -> CredentialRestoreStats
where
    S: Stream<Item = (ProviderCredentialObject, Result<Vec<u8>, String>)> + Unpin,
{
    let mut stats = CredentialRestoreStats {
        scanned: 0,
        ..Default::default()
    };
    let mut pending = Vec::with_capacity(CREDENTIAL_RESTORE_BATCH_RECORDS);
    let mut pending_bytes = 0usize;

    while let Some((object, payload_result)) = downloaded.next().await {
        stats.scanned = stats.scanned.saturating_add(1);
        let payload = match payload_result {
            Ok(bytes) => bytes,
            Err(error) => {
                stats.failed = stats.failed.saturating_add(1);
                eprintln!(
                    "[sync] Failed to read provider object '{}': {error}",
                    object.object_name
                );
                continue;
            }
        };

        // An oversized record is still restored on its own, never rejected by this work budget.
        if !pending.is_empty()
            && payload.len() > CREDENTIAL_RESTORE_BATCH_BYTES.saturating_sub(pending_bytes)
        {
            flush_credential_restore_chunk(
                vault,
                &mut pending,
                resolve_conflict_logical_ids,
                &mut stats,
            )
            .await;
            pending_bytes = 0;
        }
        let (logical_id, plaintext) =
            match parse_remote_sync_record(&payload, collection_id, secret_key) {
                Ok(parsed) => parsed,
                Err(error) => {
                    if error.starts_with("[sync_collection_mismatch]") {
                        stats.skipped = stats.skipped.saturating_add(1);
                    } else {
                        stats.failed = stats.failed.saturating_add(1);
                        eprintln!(
                            "[sync] Failed to parse provider object '{}': {}",
                            object.object_name, error
                        );
                    }
                    continue;
                }
            };

        if let Some(filter) = requested_logical_ids {
            if !filter.contains(&logical_id) {
                stats.skipped = stats.skipped.saturating_add(1);
                continue;
            }
        }

        pending.push(PreparedCredentialRestore {
            object_name: object.object_name,
            logical_id,
            plaintext,
        });
        pending_bytes = pending_bytes.saturating_add(payload.len());
        if pending.len() >= CREDENTIAL_RESTORE_BATCH_RECORDS
            || pending_bytes >= CREDENTIAL_RESTORE_BATCH_BYTES
        {
            flush_credential_restore_chunk(
                vault,
                &mut pending,
                resolve_conflict_logical_ids,
                &mut stats,
            )
            .await;
            pending_bytes = 0;
        }
    }
    flush_credential_restore_chunk(
        vault,
        &mut pending,
        resolve_conflict_logical_ids,
        &mut stats,
    )
    .await;

    stats
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncDownloadResult {
    pub item_count: u64,
    pub vault_id: Option<String>,
}

#[tauri::command]
pub async fn sync_hosts_snapshot(app: tauri::AppHandle) -> Result<SyncHostsSnapshotResult, String> {
    let data_dir = crate::commands::get_data_dir(&app);
    let records = load_hosts_sync_records(&data_dir).map_err(|e| sync_error_to_string(&e))?;
    Ok(SyncHostsSnapshotResult {
        domain: "hosts".to_string(),
        count: records.len() as u64,
        records,
    })
}

/// Return host changes using the last successful persisted domain timestamp.
#[tauri::command]
pub async fn sync_hosts_changes(
    app: tauri::AppHandle,
    provider: String,
    args: SyncHostsChangesArgs,
) -> Result<SyncHostsChangesResult, String> {
    let kind = parse_provider(&provider)?;
    let data_dir = crate::commands::get_data_dir(&app);
    let mut records = load_hosts_sync_records(&data_dir).map_err(|e| sync_error_to_string(&e))?;

    let id_filter: Option<HashSet<String>> = args.logical_ids.as_ref().map(|ids| {
        ids.iter()
            .map(|id| id.trim())
            .filter(|id| !id.is_empty())
            .map(str::to_string)
            .collect()
    });
    if let Some(filter) = id_filter.as_ref() {
        records.retain(|record| filter.contains(&record.logical_id));
    }

    let profile = get_profile_async(&data_dir, kind)
        .await
        .map_err(|e| sync_error_to_string(&e))?;
    let since = profile
        .as_ref()
        .and_then(|profile| domain_last_sync(profile, SyncDomain::Hosts));
    if !args.include_all {
        if let Some(watermark) = since {
            records.retain(|record| record.updated_at > watermark);
        }
    }

    Ok(SyncHostsChangesResult {
        domain: "hosts".to_string(),
        count: records.len() as u64,
        since,
        records,
    })
}

/// Publish credentials before dependent hosts and await the final profile update.
#[tauri::command]
pub async fn sync_hosts_upload(
    app: tauri::AppHandle,
    vault: State<'_, Mutex<VaultService>>,
    provider: String,
    args: SyncHostsChangesArgs,
) -> Result<SyncHostsUploadResult, String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let provider_data_dir = crate::commands::get_data_dir(&app);
    ensure_domain_enabled_for_provider(&provider_data_dir, kind, SyncDomain::Hosts).await?;
    let manifest =
        load_verified_collection(&app, provider_impl.as_ref(), &provider_data_dir, kind).await?;
    let collection_key = load_collection_key(&manifest).map_err(|e| sync_error_to_string(&e))?;
    let secret_key = SecretKey::from_bytes(collection_key);

    let mut changes = sync_hosts_changes(app.clone(), provider.clone(), args).await?;
    let host_records_with_auth = changes
        .records
        .iter()
        .filter(|record| record.auth_ref.is_some())
        .count();
    let mut credential_upload_records = Vec::with_capacity(host_records_with_auth);
    let mut skipped_host_logical_ids = HashSet::<String>::new();
    if host_records_with_auth > 0 {
        let mut records_by_logical_id = HashMap::<String, PlaintextRecord>::new();

        let mut svc = vault.lock().await;
        match svc
            .status()
            .map_err(|e| sync_local_error("vault_status_failed", e.to_string()))?
        {
            VaultStatus::Unlocked { .. } => {}
            VaultStatus::Locked { .. } => {
                return Err("[vault_locked] Unlock the Local Vault before syncing hosts with vault-backed credentials.".to_string())
            }
            VaultStatus::Uninitialized => {
                return Err("[vault_uninitialized] Initialize the Local Vault before syncing hosts with vault-backed credentials.".to_string())
            }
        }
        let active_vault_id = svc.vault_id();

        for host_record in &mut changes.records {
            let Some(auth_ref) = host_record.auth_ref.as_mut() else {
                continue;
            };
            let requested_credential_id = auth_ref
                .credential_id
                .as_deref()
                .map(str::trim)
                .filter(|value| !value.is_empty());
            let item_id = auth_ref.item_id.trim();

            let resolved_record = requested_credential_id
                .and_then(|credential_id| svc.item_get_by_logical_id(credential_id).ok())
                .or_else(|| {
                    if item_id.is_empty() {
                        None
                    } else {
                        svc.item_get(item_id).ok()
                    }
                });

            let Some(record) = resolved_record else {
                skipped_host_logical_ids.insert(host_record.logical_id.clone());
                continue;
            };

            let logical_id = VaultService::record_logical_id(&record);
            if logical_id.trim().is_empty() {
                skipped_host_logical_ids.insert(host_record.logical_id.clone());
                continue;
            }

            auth_ref.credential_id = Some(logical_id.clone());
            auth_ref.item_id = record.id.clone();
            if let Some(vault_id) = active_vault_id.as_ref() {
                auth_ref.vault_id = vault_id.clone();
            }
            records_by_logical_id.entry(logical_id).or_insert(record);
        }

        if !skipped_host_logical_ids.is_empty() {
            changes
                .records
                .retain(|record| !skipped_host_logical_ids.contains(&record.logical_id));
        }

        let mut records_to_upload = records_by_logical_id.into_iter().collect::<Vec<_>>();
        records_to_upload.sort_by(|(left, _), (right, _)| left.cmp(right));
        for (_, record) in records_to_upload {
            let (_, upload_record) =
                build_credential_provider_record(kind, &manifest, &secret_key, &record)?;
            credential_upload_records.push(upload_record);
        }
    }

    let mut upload_records = Vec::with_capacity(changes.records.len());
    for record in &changes.records {
        let revision = if record.updated_at == 0 {
            1
        } else {
            record.updated_at
        };
        let plaintext_bytes = serde_json::to_vec(record)
            .map_err(|e| format!("[sync_serialize_failed] Failed to serialize host record: {e}"))?;
        let aad = hosts_aad(&manifest.sync_collection_id, &record.logical_id, revision);
        let envelope = encrypt_record(&secret_key, &plaintext_bytes, aad.as_bytes())
            .map_err(|e| format!("[sync_encrypt_failed] Failed to encrypt host record: {e}"))?;

        let encrypted = SyncHostsEncryptedV1 {
            version: 1,
            domain: "hosts".to_string(),
            provider: kind.as_str().to_string(),
            sync_collection_id: manifest.sync_collection_id.clone(),
            logical_id: record.logical_id.clone(),
            revision,
            updated_at: record.updated_at,
            aad,
            nonce: base64::engine::general_purpose::STANDARD.encode(envelope.nonce),
            ciphertext: base64::engine::general_purpose::STANDARD.encode(envelope.ciphertext),
        };
        let payload = serde_json::to_vec(&encrypted).map_err(|e| {
            format!("[sync_serialize_failed] Failed to serialize encrypted host record: {e}")
        })?;
        let object_name = hosts_object_name(&manifest.sync_collection_id, &record.logical_id);
        upload_records.push(ProviderUploadRecord {
            object_name,
            payload,
        });
    }

    let credentials_uploaded = credential_upload_records.len() as u64;
    let credential_synced_at = if credential_upload_records.is_empty() {
        0
    } else {
        provider_impl
            .upload_credential_records(&app, credential_upload_records)
            .or_else(async |error| {
                record_sync_error(&provider_data_dir, kind, error.code, error.message.clone())
                    .await;
                Err(sync_error_to_string(&error))
            })
            .await?
    };
    let uploaded = upload_records.len() as u64;
    let host_synced_at = if upload_records.is_empty() {
        0
    } else {
        provider_impl
            .upload_credential_records(&app, upload_records)
            .or_else(async |error| {
                record_sync_error(&provider_data_dir, kind, error.code, error.message.clone())
                    .await;
                Err(sync_error_to_string(&error))
            })
            .await?
    };
    let latest_synced_at = credential_synced_at.max(host_synced_at);
    let skipped = changes.count.saturating_sub(uploaded);
    let profile_sync_at = if uploaded > 0 || credentials_uploaded > 0 {
        latest_synced_at
    } else {
        now_secs()
    };
    record_domain_sync_success(&provider_data_dir, kind, SyncDomain::Hosts, profile_sync_at)
        .await
        .map_err(|e| sync_error_to_string(&e))?;
    clear_connections_drive_snapshot();

    Ok(SyncHostsUploadResult {
        domain: "hosts".to_string(),
        host_logical_ids: changes
            .records
            .iter()
            .map(|record| record.logical_id.clone())
            .collect(),
        uploaded,
        credentials_uploaded,
        skipped,
        synced_at: profile_sync_at,
    })
}

/// Read remote host inventory with awaited failure reporting and current domain policy.
#[tauri::command]
pub async fn sync_hosts_remote_inventory(
    app: tauri::AppHandle,
    provider: String,
) -> Result<SyncHostsRemoteInventoryResult, String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let provider_data_dir = crate::commands::get_data_dir(&app);
    ensure_domain_enabled_for_provider(&provider_data_dir, kind, SyncDomain::Hosts).await?;
    let manifest =
        load_verified_collection(&app, provider_impl.as_ref(), &provider_data_dir, kind).await?;
    let collection_key = load_collection_key(&manifest).map_err(|e| sync_error_to_string(&e))?;
    let secret_key = SecretKey::from_bytes(collection_key);
    let local_host_ids = load_hosts_sync_records(&provider_data_dir)
        .map_err(|e| sync_error_to_string(&e))?
        .into_iter()
        .map(|record| record.logical_id)
        .collect::<HashSet<_>>();

    let collected = collect_remote_host_records(
        provider_impl.as_ref(),
        &app,
        kind,
        &manifest,
        &secret_key,
        None,
    )
    .or_else(async |message| {
        record_sync_error(
            &provider_data_dir,
            kind,
            "sync_hosts_inventory_failed",
            message.clone(),
        )
        .await;
        Err(message)
    })
    .await?;

    let mut hosts = collected
        .records
        .into_iter()
        .map(|(record, revision)| {
            let credential_id = record
                .auth_ref
                .as_ref()
                .and_then(|auth_ref| auth_ref.credential_id.clone());
            SyncRemoteHostInventoryItem {
                provider: kind.as_str().to_string(),
                collection_id: manifest.sync_collection_id.clone(),
                logical_id: record.logical_id.clone(),
                name: record.name,
                host: record.host,
                port: record.port,
                username: record.username,
                folder: record.folder,
                tags: record.tags,
                is_favorite: record.is_favorite,
                updated_at: record.updated_at,
                revision,
                has_auth_ref: record.auth_ref.is_some(),
                credential_id,
                local_exists: local_host_ids.contains(&record.logical_id),
            }
        })
        .collect::<Vec<_>>();
    hosts.sort_by(|left, right| {
        left.name
            .to_ascii_lowercase()
            .cmp(&right.name.to_ascii_lowercase())
            .then_with(|| left.host.cmp(&right.host))
            .then_with(|| left.logical_id.cmp(&right.logical_id))
    });

    Ok(SyncHostsRemoteInventoryResult {
        provider: kind.as_str().to_string(),
        collection_id: manifest.sync_collection_id,
        scanned: collected.scanned,
        hosts,
        skipped: collected.skipped,
        failed: collected.failed,
    })
}

/// Restore host records under current policy and preserve credential dependency ordering.
#[tauri::command]
pub async fn sync_hosts_restore(
    app: tauri::AppHandle,
    vault: State<'_, Mutex<VaultService>>,
    provider: String,
    args: SyncHostsRestoreArgs,
) -> Result<SyncHostsRestoreResult, String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let provider_data_dir = crate::commands::get_data_dir(&app);
    ensure_domain_enabled_for_provider(&provider_data_dir, kind, SyncDomain::Hosts).await?;
    let manifest =
        load_verified_collection(&app, provider_impl.as_ref(), &provider_data_dir, kind).await?;
    let collection_key = load_collection_key(&manifest).map_err(|e| sync_error_to_string(&e))?;
    let secret_key = SecretKey::from_bytes(collection_key);
    let logical_id_filter = args.logical_ids.map(|ids| {
        ids.into_iter()
            .map(|id| id.trim().to_string())
            .filter(|id| !id.is_empty())
            .collect::<HashSet<_>>()
    });

    let collected = collect_remote_host_records(
        provider_impl.as_ref(),
        &app,
        kind,
        &manifest,
        &secret_key,
        logical_id_filter.as_ref(),
    )
    .or_else(async |message| {
        record_sync_error(
            &provider_data_dir,
            kind,
            "sync_hosts_restore_failed",
            message.clone(),
        )
        .await;
        Err(message)
    })
    .await?;
    let scanned = collected.scanned;
    let skipped = collected.skipped;
    let failed = collected.failed;
    let records = collected
        .records
        .into_iter()
        .map(|(record, _revision)| record)
        .collect::<Vec<_>>();

    execute_hosts_restore_step(
        &app,
        &vault,
        provider_impl.as_ref(),
        &provider_data_dir,
        kind,
        &manifest,
        &secret_key,
        scanned,
        skipped,
        failed,
        records,
        true,
        true,
    )
    .await
}

#[derive(Clone)]
struct ConnectionsRestoreScope {
    records: Vec<HostSyncRecord>,
    scanned: u64,
    skipped: u64,
    failed: u64,
}

#[derive(Clone)]
struct ConnectionsDriveSnapshot {
    collection_id: String,
    provider: SyncProviderKind,
    host_filter: Option<HashSet<String>>,
    hosts: ConnectionsRestoreScope,
    hosts_ready: bool,
    listed_objects: Vec<ProviderCredentialObject>,
    tunnels: Option<DomainCollectResult<TunnelSyncRecord>>,
    snippets: Option<DomainCollectResult<SnippetSyncRecord>>,
}

static CONNECTIONS_DRIVE_SNAPSHOT: std::sync::Mutex<Option<ConnectionsDriveSnapshot>> =
    std::sync::Mutex::new(None);

fn clear_connections_drive_snapshot() {
    if let Ok(mut guard) = CONNECTIONS_DRIVE_SNAPSHOT.lock() {
        *guard = None;
    }
}

fn snapshot_collection_matches(
    snap: &ConnectionsDriveSnapshot,
    collection_id: &str,
    provider: SyncProviderKind,
) -> bool {
    snap.collection_id == collection_id && snap.provider == provider
}

fn cached_hosts_scope(
    collection_id: &str,
    provider: SyncProviderKind,
    filter: Option<&HashSet<String>>,
) -> Option<ConnectionsRestoreScope> {
    let guard = CONNECTIONS_DRIVE_SNAPSHOT.lock().ok()?;
    let snap = guard.as_ref()?;
    if !snapshot_collection_matches(snap, collection_id, provider) || !snap.hosts_ready {
        return None;
    }
    match (&snap.host_filter, filter) {
        (None, None) => Some(snap.hosts.clone()),
        (None, Some(want)) => Some(filter_cached_host_scope(&snap.hosts, want)),
        (Some(cached), Some(want)) if want.iter().all(|id| cached.contains(id)) => {
            Some(filter_cached_host_scope(&snap.hosts, want))
        }
        _ => None,
    }
}

fn filter_cached_host_scope(
    scope: &ConnectionsRestoreScope,
    want: &HashSet<String>,
) -> ConnectionsRestoreScope {
    let by_id: HashMap<String, &HostSyncRecord> = scope
        .records
        .iter()
        .map(|record| (normalize_host_connection_id(&record.logical_id), record))
        .collect();
    let mut keep: HashSet<String> = HashSet::new();
    let mut stack: Vec<String> = want.iter().cloned().collect();
    while let Some(id) = stack.pop() {
        let norm = normalize_host_connection_id(&id);
        if !keep.insert(norm.clone()) {
            continue;
        }
        if let Some(record) = by_id.get(&norm) {
            if let Some(jump_id) = record.jump_server_id.as_ref() {
                stack.push(jump_id.clone());
            }
        }
    }
    let records: Vec<HostSyncRecord> = scope
        .records
        .iter()
        .filter(|record| keep.contains(&normalize_host_connection_id(&record.logical_id)))
        .cloned()
        .collect();
    let retained = records.len() as u64;
    ConnectionsRestoreScope {
        scanned: retained,
        // Filtered cache hits are exact subsets of a successful full fetch.
        skipped: 0,
        failed: 0,
        records,
    }
}

fn remember_hosts_scope(
    collection_id: &str,
    provider: SyncProviderKind,
    filter: Option<HashSet<String>>,
    scope: &ConnectionsRestoreScope,
) {
    let Ok(mut guard) = CONNECTIONS_DRIVE_SNAPSHOT.lock() else {
        return;
    };
    match guard.as_mut() {
        Some(snap) if snapshot_collection_matches(snap, collection_id, provider) => {
            if filter.is_none() {
                snap.host_filter = None;
                snap.hosts = scope.clone();
                snap.hosts_ready = true;
            } else if snap.host_filter.is_some() || !snap.hosts_ready {
                snap.host_filter = filter;
                snap.hosts = scope.clone();
                snap.hosts_ready = true;
            }
        }
        _ => {
            *guard = Some(ConnectionsDriveSnapshot {
                collection_id: collection_id.to_string(),
                provider,
                host_filter: filter,
                hosts: scope.clone(),
                hosts_ready: true,
                listed_objects: Vec::new(),
                tunnels: None,
                snippets: None,
            });
        }
    }
}

fn cached_tunnels(
    collection_id: &str,
    provider: SyncProviderKind,
) -> Option<DomainCollectResult<TunnelSyncRecord>> {
    let guard = CONNECTIONS_DRIVE_SNAPSHOT.lock().ok()?;
    let snap = guard.as_ref()?;
    if !snapshot_collection_matches(snap, collection_id, provider) {
        return None;
    }
    snap.tunnels.clone()
}

fn cached_snippets(
    collection_id: &str,
    provider: SyncProviderKind,
) -> Option<DomainCollectResult<SnippetSyncRecord>> {
    let guard = CONNECTIONS_DRIVE_SNAPSHOT.lock().ok()?;
    let snap = guard.as_ref()?;
    if !snapshot_collection_matches(snap, collection_id, provider) {
        return None;
    }
    snap.snippets.clone()
}

fn remember_tunnels(
    collection_id: &str,
    provider: SyncProviderKind,
    collected: &DomainCollectResult<TunnelSyncRecord>,
) {
    let Ok(mut guard) = CONNECTIONS_DRIVE_SNAPSHOT.lock() else {
        return;
    };
    if let Some(snap) = guard.as_mut() {
        if snapshot_collection_matches(snap, collection_id, provider) {
            snap.tunnels = Some(collected.clone());
        }
    }
}

fn cached_listing(
    collection_id: &str,
    provider: SyncProviderKind,
) -> Option<Vec<ProviderCredentialObject>> {
    let guard = CONNECTIONS_DRIVE_SNAPSHOT.lock().ok()?;
    let snap = guard.as_ref()?;
    if !snapshot_collection_matches(snap, collection_id, provider) {
        return None;
    }
    if snap.listed_objects.is_empty() {
        return None;
    }
    Some(snap.listed_objects.clone())
}

fn remember_listing(
    collection_id: &str,
    provider: SyncProviderKind,
    listed: &[ProviderCredentialObject],
) {
    let Ok(mut guard) = CONNECTIONS_DRIVE_SNAPSHOT.lock() else {
        return;
    };
    match guard.as_mut() {
        Some(snap) if snapshot_collection_matches(snap, collection_id, provider) => {
            snap.listed_objects = listed.to_vec();
        }
        _ => {
            *guard = Some(ConnectionsDriveSnapshot {
                collection_id: collection_id.to_string(),
                provider,
                host_filter: None,
                hosts: ConnectionsRestoreScope {
                    records: Vec::new(),
                    scanned: 0,
                    skipped: 0,
                    failed: 0,
                },
                hosts_ready: false,
                listed_objects: listed.to_vec(),
                tunnels: None,
                snippets: None,
            });
        }
    }
}

async fn list_collection_objects_cached(
    provider_impl: &dyn VaultProviderV1,
    app: &tauri::AppHandle,
    kind: SyncProviderKind,
    collection_id: &str,
) -> Result<Vec<ProviderCredentialObject>, String> {
    if let Some(listed) = cached_listing(collection_id, kind) {
        return Ok(listed);
    }
    let listed = provider_impl
        .list_collection_records(app, collection_id)
        .await
        .map_err(|e| sync_error_to_string(&e))?;
    remember_listing(collection_id, kind, &listed);
    Ok(listed)
}

fn remember_snippets(
    collection_id: &str,
    provider: SyncProviderKind,
    collected: &DomainCollectResult<SnippetSyncRecord>,
) {
    let Ok(mut guard) = CONNECTIONS_DRIVE_SNAPSHOT.lock() else {
        return;
    };
    if let Some(snap) = guard.as_mut() {
        if snapshot_collection_matches(snap, collection_id, provider) {
            snap.snippets = Some(collected.clone());
        }
    }
}

async fn load_hosts_scope_for_connections_restore(
    provider_impl: &dyn VaultProviderV1,
    app: &tauri::AppHandle,
    kind: SyncProviderKind,
    provider_data_dir: &Path,
    manifest: &super::types::SyncCollectionManifest,
    secret_key: &SecretKey,
    host_logical_ids: Option<Vec<String>>,
    error_code: &'static str,
) -> Result<ConnectionsRestoreScope, String> {
    let filter = normalize_host_logical_id_filter(host_logical_ids.clone());
    if let Some(scope) = cached_hosts_scope(&manifest.sync_collection_id, kind, filter.as_ref()) {
        return Ok(scope);
    }
    let scope = prepare_connections_restore_scope(
        provider_impl,
        app,
        kind,
        provider_data_dir,
        manifest,
        secret_key,
        host_logical_ids,
        error_code,
    )
    .await?;
    remember_hosts_scope(&manifest.sync_collection_id, kind, filter, &scope);
    Ok(scope)
}

async fn load_tunnels_for_connections_restore(
    provider_impl: &dyn VaultProviderV1,
    app: &tauri::AppHandle,
    kind: SyncProviderKind,
    manifest: &super::types::SyncCollectionManifest,
    secret_key: &SecretKey,
) -> Result<DomainCollectResult<TunnelSyncRecord>, String> {
    if let Some(cached) = cached_tunnels(&manifest.sync_collection_id, kind) {
        return Ok(cached);
    }
    let collected = collect_domain_records::<TunnelSyncRecord>(
        provider_impl,
        app,
        manifest,
        secret_key,
        "tunnels",
        ".ztun",
    )
    .await?;
    remember_tunnels(&manifest.sync_collection_id, kind, &collected);
    Ok(collected)
}

async fn load_snippets_for_connections_restore(
    provider_impl: &dyn VaultProviderV1,
    app: &tauri::AppHandle,
    kind: SyncProviderKind,
    manifest: &super::types::SyncCollectionManifest,
    secret_key: &SecretKey,
) -> Result<DomainCollectResult<SnippetSyncRecord>, String> {
    if let Some(cached) = cached_snippets(&manifest.sync_collection_id, kind) {
        return Ok(cached);
    }
    let collected = collect_domain_records::<SnippetSyncRecord>(
        provider_impl,
        app,
        manifest,
        secret_key,
        "snippets",
        ".zsnp",
    )
    .await?;
    remember_snippets(&manifest.sync_collection_id, kind, &collected);
    Ok(collected)
}

/// Trim-only filter for object-name construction (preserves original casing).
fn normalize_host_logical_id_filter(ids: Option<Vec<String>>) -> Option<HashSet<String>> {
    ids.map(|ids| {
        ids.into_iter()
            .map(|id| id.trim().to_string())
            .filter(|id| !id.is_empty())
            .collect::<HashSet<_>>()
    })
}

/// Resolve the requested host dependency scope with awaited provider error metadata.
async fn prepare_connections_restore_scope(
    provider_impl: &dyn VaultProviderV1,
    app: &tauri::AppHandle,
    kind: SyncProviderKind,
    provider_data_dir: &Path,
    manifest: &super::types::SyncCollectionManifest,
    secret_key: &SecretKey,
    host_logical_ids: Option<Vec<String>>,
    error_code: &'static str,
) -> Result<ConnectionsRestoreScope, String> {
    let initial_filter = normalize_host_logical_id_filter(host_logical_ids);
    let local_ids = local_host_connection_id_set(provider_data_dir).unwrap_or_default();

    // Unfiltered restore: single full collect (existing behavior).
    if initial_filter.is_none() {
        let collected =
            collect_remote_host_records(provider_impl, app, kind, manifest, secret_key, None)
                .or_else(async |message| {
                    record_sync_error(provider_data_dir, kind, error_code, message.clone()).await;
                    Err(message)
                })
                .await?;
        let records = collected
            .records
            .into_iter()
            .map(|(record, _revision)| record)
            .collect::<Vec<_>>();
        return Ok(ConnectionsRestoreScope {
            records,
            scanned: collected.scanned,
            skipped: collected.skipped,
            failed: collected.failed,
        });
    }

    // Filtered restore (Keep / Keep-and-open): also pull jump-host chain so connect works.
    // Membership uses normalized ids; object names keep original casing via fetch_name_by_norm.
    let mut pending_norm: HashSet<String> = HashSet::new();
    let mut fetch_name_by_norm: HashMap<String, String> = HashMap::new();
    for id in initial_filter.unwrap_or_default() {
        let norm = normalize_host_connection_id(&id);
        if norm.is_empty() {
            continue;
        }
        pending_norm.insert(norm.clone());
        fetch_name_by_norm.entry(norm).or_insert(id);
    }

    let mut fetched_norm: HashSet<String> = HashSet::new();
    let mut by_logical_id: HashMap<String, HostSyncRecord> = HashMap::new();
    let mut scanned = 0u64;
    let mut skipped = 0u64;
    let mut failed = 0u64;

    for _depth in 0..10 {
        let to_fetch_names: HashSet<String> = pending_norm
            .difference(&fetched_norm)
            .map(|norm| {
                fetch_name_by_norm
                    .get(norm)
                    .cloned()
                    .unwrap_or_else(|| norm.clone())
            })
            .collect();
        if to_fetch_names.is_empty() {
            break;
        }

        let collected = collect_remote_host_records(
            provider_impl,
            app,
            kind,
            manifest,
            secret_key,
            Some(&to_fetch_names),
        )
        .or_else(async |message| {
            record_sync_error(provider_data_dir, kind, error_code, message.clone()).await;
            Err(message)
        })
        .await?;

        scanned = scanned.saturating_add(collected.scanned);
        skipped = skipped.saturating_add(collected.skipped);
        failed = failed.saturating_add(collected.failed);

        pending_norm.clear();
        for (record, _revision) in collected.records {
            let record_key = normalize_host_connection_id(&record.logical_id);
            fetched_norm.insert(record_key.clone());
            fetch_name_by_norm
                .entry(record_key.clone())
                .or_insert_with(|| record.logical_id.clone());
            if let Some(jump_id) = record
                .jump_server_id
                .as_ref()
                .map(|id| id.trim().to_string())
                .filter(|id| !id.is_empty())
            {
                let jump_key = normalize_host_connection_id(&jump_id);
                let already_local = local_ids.contains(&jump_key);
                let already_batch =
                    fetched_norm.contains(&jump_key) || by_logical_id.contains_key(&jump_key);
                if !already_local && !already_batch {
                    pending_norm.insert(jump_key.clone());
                    fetch_name_by_norm.entry(jump_key).or_insert(jump_id);
                }
            }
            by_logical_id.insert(record_key, record);
        }
    }

    Ok(ConnectionsRestoreScope {
        records: by_logical_id.into_values().collect(),
        scanned,
        skipped,
        failed,
    })
}

struct BundledDomainRestoreCounts {
    scanned: u64,
    restorable: u64,
    orphaned: u64,
}

async fn preview_bundled_tunnel_counts_for_hosts(
    provider_impl: &dyn VaultProviderV1,
    app: &tauri::AppHandle,
    kind: SyncProviderKind,
    manifest: &super::types::SyncCollectionManifest,
    secret_key: &SecretKey,
    eligible_host_ids: &HashSet<String>,
) -> Result<BundledDomainRestoreCounts, String> {
    let collected =
        load_tunnels_for_connections_restore(provider_impl, app, kind, manifest, secret_key)
            .await?;
    let normalized = normalize_tunnel_records(collected.records);
    let (filtered, skipped_orphaned) =
        filter_tunnel_records_for_hosts(normalized, eligible_host_ids);
    Ok(BundledDomainRestoreCounts {
        scanned: collected.scanned,
        restorable: filtered.len() as u64,
        orphaned: skipped_orphaned,
    })
}

async fn preview_bundled_host_snippet_counts_for_hosts(
    provider_impl: &dyn VaultProviderV1,
    app: &tauri::AppHandle,
    kind: SyncProviderKind,
    manifest: &super::types::SyncCollectionManifest,
    secret_key: &SecretKey,
    eligible_host_ids: &HashSet<String>,
) -> Result<BundledDomainRestoreCounts, String> {
    let collected =
        load_snippets_for_connections_restore(provider_impl, app, kind, manifest, secret_key)
            .await?;
    let normalized = normalize_snippet_records(collected.records);
    let (filtered, skipped_orphaned) =
        filter_host_scoped_snippet_records(normalized, eligible_host_ids);
    Ok(BundledDomainRestoreCounts {
        scanned: collected.scanned,
        restorable: filtered.len() as u64,
        orphaned: skipped_orphaned,
    })
}

/// Restore the selected connection bundle and persist domain outcomes after application.
#[tauri::command]
pub async fn sync_connections_restore(
    app: tauri::AppHandle,
    vault: State<'_, Mutex<VaultService>>,
    provider: String,
    args: SyncConnectionsRestoreArgs,
) -> Result<SyncConnectionsRestoreResult, String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let provider_data_dir = crate::commands::get_data_dir(&app);
    ensure_domain_enabled_for_provider(&provider_data_dir, kind, SyncDomain::Hosts).await?;
    let manifest =
        load_verified_collection(&app, provider_impl.as_ref(), &provider_data_dir, kind).await?;
    let collection_key = load_collection_key(&manifest).map_err(|e| sync_error_to_string(&e))?;
    let secret_key = SecretKey::from_bytes(collection_key);
    let scope = load_hosts_scope_for_connections_restore(
        provider_impl.as_ref(),
        &app,
        kind,
        &provider_data_dir,
        &manifest,
        &secret_key,
        args.host_logical_ids.clone(),
        "sync_connections_restore_failed",
    )
    .await?;
    let records = scope.records;
    let local_host_ids = local_host_connection_id_set(&provider_data_dir)?;
    let eligible_host_ids =
        resolve_bundle_eligible_host_ids(&records, &local_host_ids, args.include_host_definitions);

    let eligible_records = filter_host_records_for_eligible_hosts(records, &eligible_host_ids);
    let hosts = execute_hosts_restore_step(
        &app,
        &vault,
        provider_impl.as_ref(),
        &provider_data_dir,
        kind,
        &manifest,
        &secret_key,
        scope.scanned,
        scope.skipped,
        scope.failed,
        eligible_records,
        args.include_referenced_credentials,
        args.include_host_definitions,
    )
    .await?;

    let mut latest_synced_at = hosts.synced_at;

    let tunnels = if args.include_tunnels {
        ensure_domain_enabled_for_provider(&provider_data_dir, kind, SyncDomain::Tunnels).await?;
        let collected = load_tunnels_for_connections_restore(
            provider_impl.as_ref(),
            &app,
            kind,
            &manifest,
            &secret_key,
        )
        .await?;
        let normalized = normalize_tunnel_records(collected.records);
        let (filtered, skipped_orphaned) =
            filter_tunnel_records_for_hosts(normalized, &eligible_host_ids);
        let (restored, updated) = apply_tunnel_restore_records(&provider_data_dir, &filtered)
            .map_err(|e| sync_error_to_string(&e))?;
        let synced_at = now_secs();
        record_domain_sync_success(&provider_data_dir, kind, SyncDomain::Tunnels, synced_at)
            .await
            .map_err(|e| sync_error_to_string(&e))?;
        latest_synced_at = latest_synced_at.max(synced_at);
        Some(SyncConnectionsBundledDomainResult {
            domain: "tunnels".to_string(),
            scanned: collected.scanned,
            restored,
            updated,
            skipped: collected.skipped,
            skipped_orphaned,
            failed: collected.failed,
            synced_at,
        })
    } else {
        None
    };

    let host_snippets = if args.include_host_snippets {
        ensure_domain_enabled_for_provider(&provider_data_dir, kind, SyncDomain::Snippets).await?;
        let collected = load_snippets_for_connections_restore(
            provider_impl.as_ref(),
            &app,
            kind,
            &manifest,
            &secret_key,
        )
        .await?;
        let normalized = normalize_snippet_records(collected.records);
        let (filtered, skipped_orphaned) =
            filter_host_scoped_snippet_records(normalized, &eligible_host_ids);
        let (restored, updated) = apply_snippet_restore_records(&provider_data_dir, &filtered)
            .map_err(|e| sync_error_to_string(&e))?;
        let synced_at = now_secs();
        record_domain_sync_success(&provider_data_dir, kind, SyncDomain::Snippets, synced_at)
            .await
            .map_err(|e| sync_error_to_string(&e))?;
        latest_synced_at = latest_synced_at.max(synced_at);
        Some(SyncConnectionsBundledDomainResult {
            domain: "snippets".to_string(),
            scanned: collected.scanned,
            restored,
            updated,
            skipped: collected.skipped,
            skipped_orphaned,
            failed: collected.failed,
            synced_at,
        })
    } else {
        None
    };

    Ok(SyncConnectionsRestoreResult {
        hosts,
        tunnels,
        host_snippets,
        synced_at: latest_synced_at,
    })
}

/// Preview the selected connection bundle without applying its records.
#[tauri::command]
pub async fn sync_connections_restore_preview(
    app: tauri::AppHandle,
    provider: String,
    args: SyncConnectionsRestoreArgs,
) -> Result<SyncConnectionsRestorePreviewResult, String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let provider_data_dir = crate::commands::get_data_dir(&app);
    ensure_domain_enabled_for_provider(&provider_data_dir, kind, SyncDomain::Hosts).await?;
    let manifest =
        load_verified_collection(&app, provider_impl.as_ref(), &provider_data_dir, kind).await?;
    let collection_key = load_collection_key(&manifest).map_err(|e| sync_error_to_string(&e))?;
    let secret_key = SecretKey::from_bytes(collection_key);
    let local_host_ids = local_host_connection_id_set(&provider_data_dir)?;
    let scope = load_hosts_scope_for_connections_restore(
        provider_impl.as_ref(),
        &app,
        kind,
        &provider_data_dir,
        &manifest,
        &secret_key,
        args.host_logical_ids.clone(),
        "sync_connections_restore_preview_failed",
    )
    .await?;
    let eligible_host_ids = resolve_bundle_eligible_host_ids(
        &scope.records,
        &local_host_ids,
        args.include_host_definitions,
    );
    let hosts_selected = if args.include_host_definitions {
        scope.records.len() as u64
    } else {
        eligible_host_ids.len() as u64
    };
    let mut hosts_new = 0u64;
    let mut hosts_existing = 0u64;
    if args.include_host_definitions {
        for record in &scope.records {
            if host_connection_id_matches(&local_host_ids, &record.logical_id) {
                hosts_existing = hosts_existing.saturating_add(1);
            } else {
                hosts_new = hosts_new.saturating_add(1);
            }
        }
    }
    let referenced_credentials = if args.include_referenced_credentials {
        let eligible_records =
            filter_host_records_for_eligible_hosts(scope.records.clone(), &eligible_host_ids);
        host_auth_credential_ids(&eligible_records).len() as u64
    } else {
        0
    };

    let (tunnels_scanned, tunnels_restorable, tunnels_orphaned) = if args.include_tunnels {
        ensure_domain_enabled_for_provider(&provider_data_dir, kind, SyncDomain::Tunnels).await?;
        let counts = preview_bundled_tunnel_counts_for_hosts(
            provider_impl.as_ref(),
            &app,
            kind,
            &manifest,
            &secret_key,
            &eligible_host_ids,
        )
        .await?;
        (
            Some(counts.scanned),
            Some(counts.restorable),
            Some(counts.orphaned),
        )
    } else {
        (None, None, None)
    };

    let (host_snippets_scanned, host_snippets_restorable, host_snippets_orphaned) = if args
        .include_host_snippets
    {
        ensure_domain_enabled_for_provider(&provider_data_dir, kind, SyncDomain::Snippets).await?;
        let counts = preview_bundled_host_snippet_counts_for_hosts(
            provider_impl.as_ref(),
            &app,
            kind,
            &manifest,
            &secret_key,
            &eligible_host_ids,
        )
        .await?;
        (
            Some(counts.scanned),
            Some(counts.restorable),
            Some(counts.orphaned),
        )
    } else {
        (None, None, None)
    };

    Ok(SyncConnectionsRestorePreviewResult {
        provider: kind.as_str().to_string(),
        hosts_selected,
        hosts_new,
        hosts_existing,
        referenced_credentials,
        hosts_failed: scope.failed,
        tunnels_scanned,
        tunnels_restorable,
        tunnels_orphaned,
        host_snippets_scanned,
        host_snippets_restorable,
        host_snippets_orphaned,
    })
}

#[tauri::command]
pub async fn sync_tunnels_snapshot(
    app: tauri::AppHandle,
) -> Result<SyncTunnelsSnapshotResult, String> {
    let data_dir = crate::commands::get_data_dir(&app);
    let records = load_tunnel_sync_records(&data_dir).map_err(|e| sync_error_to_string(&e))?;
    Ok(SyncTunnelsSnapshotResult {
        domain: "tunnels".to_string(),
        count: records.len() as u64,
        records,
    })
}

#[tauri::command]
pub async fn sync_snippets_snapshot(
    app: tauri::AppHandle,
) -> Result<SyncSnippetsSnapshotResult, String> {
    let data_dir = crate::commands::get_data_dir(&app);
    let records = load_snippet_sync_records(&data_dir).map_err(|e| sync_error_to_string(&e))?;
    Ok(SyncSnippetsSnapshotResult {
        domain: "snippets".to_string(),
        count: records.len() as u64,
        records,
    })
}

/// Encrypt and upload tunnel records before persisting successful domain metadata.
#[tauri::command]
pub async fn sync_tunnels_upload(
    app: tauri::AppHandle,
    provider: String,
    args: Option<SyncDomainUploadArgs>,
) -> Result<SyncDomainUploadResult, String> {
    let args = args.unwrap_or_default();
    let scope = args.scope;
    if scope == SyncDomainUploadScope::Global {
        return Err(sync_local_error(
            "invalid_sync_upload_scope",
            "Tunnels do not have a global-snippet scope.",
        ));
    }
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let data_dir = crate::commands::get_data_dir(&app);
    ensure_domain_enabled_for_provider(&data_dir, kind, SyncDomain::Tunnels).await?;
    let manifest = load_verified_collection(&app, provider_impl.as_ref(), &data_dir, kind).await?;
    let collection_key = load_collection_key(&manifest).map_err(|e| sync_error_to_string(&e))?;
    let secret_key = SecretKey::from_bytes(collection_key);
    let records = load_tunnel_sync_records(&data_dir).map_err(|e| sync_error_to_string(&e))?;
    let (records, skipped, missing_host_logical_ids) = if scope == SyncDomainUploadScope::Hosts {
        let (eligible, missing) = upload_host_scope(
            local_host_connection_id_set(&data_dir)?,
            &args.host_logical_ids,
        );
        let (records, skipped) = filter_tunnel_records_for_hosts(records, &eligible);
        (records, skipped, missing)
    } else {
        (records, 0, Vec::new())
    };
    let mut uploaded = 0u64;
    let mut latest_synced_at = 0u64;
    for record in records {
        let revision = default_revision(record.updated_at);
        let synced_at = upload_domain_record(
            provider_impl.as_ref(),
            &app,
            kind,
            &manifest,
            &secret_key,
            &data_dir,
            &record,
            DomainUploadMeta {
                domain: "tunnels",
                logical_id: &record.logical_id,
                revision,
                updated_at: record.updated_at,
                extension: "ztun",
            },
        )
        .await?;
        latest_synced_at = latest_synced_at.max(synced_at);
        uploaded = uploaded.saturating_add(1);
    }
    let synced_at = if uploaded > 0 {
        latest_synced_at
    } else {
        now_secs()
    };
    record_domain_sync_success(&data_dir, kind, SyncDomain::Tunnels, synced_at)
        .await
        .map_err(|e| sync_error_to_string(&e))?;
    clear_connections_drive_snapshot();
    Ok(SyncDomainUploadResult {
        domain: "tunnels".to_string(),
        uploaded,
        skipped,
        missing_host_logical_ids,
        synced_at,
    })
}

/// Upload the selected snippet records under current provider policy.
#[tauri::command]
pub async fn sync_snippets_upload(
    app: tauri::AppHandle,
    provider: String,
    args: Option<SyncDomainUploadArgs>,
) -> Result<SyncDomainUploadResult, String> {
    let args = args.unwrap_or_default();
    let scope = args.scope;
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let data_dir = crate::commands::get_data_dir(&app);
    ensure_domain_enabled_for_provider(&data_dir, kind, SyncDomain::Snippets).await?;
    let manifest = load_verified_collection(&app, provider_impl.as_ref(), &data_dir, kind).await?;
    let collection_key = load_collection_key(&manifest).map_err(|e| sync_error_to_string(&e))?;
    let secret_key = SecretKey::from_bytes(collection_key);
    let records = load_snippet_sync_records(&data_dir).map_err(|e| sync_error_to_string(&e))?;
    let (eligible_host_ids, missing_host_logical_ids) = if scope == SyncDomainUploadScope::Hosts {
        upload_host_scope(
            local_host_connection_id_set(&data_dir)?,
            &args.host_logical_ids,
        )
    } else {
        (HashSet::new(), Vec::new())
    };
    let (records, skipped) = select_snippet_upload_records(records, scope, &eligible_host_ids);
    let mut uploaded = 0u64;
    let mut latest_synced_at = 0u64;
    for record in records {
        let revision = default_revision(record.updated_at);
        let synced_at = upload_domain_record(
            provider_impl.as_ref(),
            &app,
            kind,
            &manifest,
            &secret_key,
            &data_dir,
            &record,
            DomainUploadMeta {
                domain: "snippets",
                logical_id: &record.logical_id,
                revision,
                updated_at: record.updated_at,
                extension: "zsnp",
            },
        )
        .await?;
        latest_synced_at = latest_synced_at.max(synced_at);
        uploaded = uploaded.saturating_add(1);
    }
    let synced_at = if uploaded > 0 {
        latest_synced_at
    } else {
        now_secs()
    };
    record_domain_sync_success(&data_dir, kind, SyncDomain::Snippets, synced_at)
        .await
        .map_err(|e| sync_error_to_string(&e))?;
    clear_connections_drive_snapshot();
    Ok(SyncDomainUploadResult {
        domain: "snippets".to_string(),
        uploaded,
        skipped,
        missing_host_logical_ids,
        synced_at,
    })
}

/// Restore validated tunnel records from bounded downloads and persist the result.
#[tauri::command]
pub async fn sync_tunnels_restore(
    app: tauri::AppHandle,
    provider: String,
) -> Result<SyncDomainRestoreResult, String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let data_dir = crate::commands::get_data_dir(&app);
    ensure_domain_enabled_for_provider(&data_dir, kind, SyncDomain::Tunnels).await?;
    let manifest = load_verified_collection(&app, provider_impl.as_ref(), &data_dir, kind).await?;
    let collection_key = load_collection_key(&manifest).map_err(|e| sync_error_to_string(&e))?;
    let secret_key = SecretKey::from_bytes(collection_key);
    let collected = collect_domain_records::<TunnelSyncRecord>(
        provider_impl.as_ref(),
        &app,
        &manifest,
        &secret_key,
        "tunnels",
        ".ztun",
    )
    .await?;
    let records = collected
        .records
        .into_iter()
        .map(|mut record| {
            if record.logical_id.trim().is_empty() {
                record.logical_id = format!(
                    "{}:{}:{}:{}",
                    record.connection_id.trim().to_ascii_lowercase(),
                    record.local_port,
                    record.remote_host.trim().to_ascii_lowercase(),
                    record.remote_port
                );
            }
            record
        })
        .collect::<Vec<_>>();
    let (restored, updated) =
        apply_tunnel_restore_records(&data_dir, &records).map_err(|e| sync_error_to_string(&e))?;
    let synced_at = now_secs();
    record_domain_sync_success(&data_dir, kind, SyncDomain::Tunnels, synced_at)
        .await
        .map_err(|e| sync_error_to_string(&e))?;
    Ok(SyncDomainRestoreResult {
        domain: "tunnels".into(),
        scanned: collected.scanned,
        restored,
        updated,
        skipped: collected.skipped,
        failed: collected.failed,
        synced_at,
    })
}

/// Restore validated snippet records while preserving domain filtering and failure counts.
#[tauri::command]
pub async fn sync_snippets_restore(
    app: tauri::AppHandle,
    provider: String,
    args: SyncSnippetsRestoreArgs,
) -> Result<SyncDomainRestoreResult, String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let data_dir = crate::commands::get_data_dir(&app);
    ensure_domain_enabled_for_provider(&data_dir, kind, SyncDomain::Snippets).await?;
    let manifest = load_verified_collection(&app, provider_impl.as_ref(), &data_dir, kind).await?;
    let collection_key = load_collection_key(&manifest).map_err(|e| sync_error_to_string(&e))?;
    let secret_key = SecretKey::from_bytes(collection_key);
    let collected = collect_domain_records::<SnippetSyncRecord>(
        provider_impl.as_ref(),
        &app,
        &manifest,
        &secret_key,
        "snippets",
        ".zsnp",
    )
    .await?;
    let mut records = normalize_snippet_records(collected.records);
    let mut skipped = collected.skipped;
    if args.global_only {
        let (filtered, skipped_host_scoped) = filter_global_snippet_records(records);
        records = filtered;
        skipped = skipped.saturating_add(skipped_host_scoped);
    } else if let Some(host_connection_ids) = args.host_connection_ids {
        let eligible_host_ids = host_connection_ids
            .into_iter()
            .map(|id| normalize_host_connection_id(&id))
            .filter(|id| !id.is_empty())
            .collect::<HashSet<_>>();
        let (filtered, skipped_orphaned) =
            filter_host_scoped_snippet_records(records, &eligible_host_ids);
        records = filtered;
        skipped = skipped.saturating_add(skipped_orphaned);
    }
    let (restored, updated) =
        apply_snippet_restore_records(&data_dir, &records).map_err(|e| sync_error_to_string(&e))?;
    let synced_at = now_secs();
    record_domain_sync_success(&data_dir, kind, SyncDomain::Snippets, synced_at)
        .await
        .map_err(|e| sync_error_to_string(&e))?;
    Ok(SyncDomainRestoreResult {
        domain: "snippets".into(),
        scanned: collected.scanned,
        restored,
        updated,
        skipped,
        failed: collected.failed,
        synced_at,
    })
}

/// Upload allowlisted settings and await the corresponding profile checkpoint.
#[tauri::command]
pub async fn sync_settings_upload(
    app: tauri::AppHandle,
    provider: String,
) -> Result<SyncDomainUploadResult, String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let data_dir = crate::commands::get_data_dir(&app);
    ensure_domain_enabled_for_provider(&data_dir, kind, SyncDomain::Settings).await?;
    let manifest = load_verified_collection(&app, provider_impl.as_ref(), &data_dir, kind).await?;
    let collection_key = load_collection_key(&manifest).map_err(|e| sync_error_to_string(&e))?;
    let secret_key = SecretKey::from_bytes(collection_key);
    let existing = collect_domain_records::<SettingsSyncRecord>(
        provider_impl.as_ref(),
        &app,
        &manifest,
        &secret_key,
        "settings",
        ".zset",
    )
    .await?
    .records
    .into_iter()
    .max_by_key(|record| record.updated_at);
    let record = load_allowlisted_settings(&app, existing.as_ref()).await?;
    let revision = default_revision(record.updated_at);
    let synced_at = upload_domain_record(
        provider_impl.as_ref(),
        &app,
        kind,
        &manifest,
        &secret_key,
        &data_dir,
        &record,
        DomainUploadMeta {
            domain: "settings",
            logical_id: &record.logical_id,
            revision,
            updated_at: record.updated_at,
            extension: "zset",
        },
    )
    .await?;
    record_domain_sync_success(&data_dir, kind, SyncDomain::Settings, synced_at)
        .await
        .map_err(|e| sync_error_to_string(&e))?;
    Ok(SyncDomainUploadResult {
        domain: "settings".to_string(),
        uploaded: 1,
        skipped: 0,
        missing_host_logical_ids: Vec::new(),
        synced_at,
    })
}

/// Restore only supported settings and persist successful domain metadata.
#[tauri::command]
pub async fn sync_settings_restore(
    app: tauri::AppHandle,
    provider: String,
) -> Result<SyncDomainRestoreResult, String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let data_dir = crate::commands::get_data_dir(&app);
    ensure_domain_enabled_for_provider(&data_dir, kind, SyncDomain::Settings).await?;
    let manifest = load_verified_collection(&app, provider_impl.as_ref(), &data_dir, kind).await?;
    let collection_key = load_collection_key(&manifest).map_err(|e| sync_error_to_string(&e))?;
    let secret_key = SecretKey::from_bytes(collection_key);
    let collected = collect_domain_records::<SettingsSyncRecord>(
        provider_impl.as_ref(),
        &app,
        &manifest,
        &secret_key,
        "settings",
        ".zset",
    )
    .await?;
    for parsed in collected.records {
        let settings: serde_json::Value = crate::commands::settings_get(app.clone()).await?;
        let mut merged = settings.as_object().cloned().unwrap_or_default();
        merged.extend(project_syncable_settings(&parsed.payload));
        crate::commands::settings_set(app.clone(), serde_json::Value::Object(merged)).await?;
    }

    let synced_at = now_secs();
    record_domain_sync_success(&data_dir, kind, SyncDomain::Settings, synced_at)
        .await
        .map_err(|e| sync_error_to_string(&e))?;
    Ok(SyncDomainRestoreResult {
        domain: "settings".to_string(),
        scanned: collected.scanned,
        restored: if collected.scanned > 0 { 1 } else { 0 },
        updated: 0,
        skipped: collected.skipped,
        failed: collected.failed,
        synced_at,
    })
}

/// Read actual unlock availability and expire outdated device keys.
#[tauri::command]
pub async fn sync_collection_status(
    app: tauri::AppHandle,
    provider: String,
    force_refresh: Option<bool>,
) -> Result<SyncCollectionStatus, String> {
    let _operation = COLLECTION_SECURITY_LOCK.lock().await;
    let kind = parse_provider(&provider)?;
    let provider_data_dir = crate::commands::get_data_dir(&app);
    let mut manifest =
        load_manifest(&provider_data_dir, kind).map_err(|e| sync_error_to_string(&e))?;
    let mut verification_error = None;
    let mut verification_error_code = None;
    if let Some(ref mut m) = manifest {
        let _ = enforce_collection_key_cache_ttl(&provider_data_dir, m)
            .map_err(|e| sync_error_to_string(&e))?;
        if collection_key_cache_metadata_fresh(m) && load_collection_key(m).is_ok() {
            let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
            if let Err(error) = verify_provider_collection(
                &app,
                provider_impl.as_ref(),
                &provider_data_dir,
                m,
                force_refresh.unwrap_or(false),
            )
            .await
            {
                verification_error = Some(error.message);
                verification_error_code = Some(error.code.to_string());
            }
        }
    }
    let mut status = collection_status_from_manifest(kind, manifest);
    if verification_error.is_some() {
        status.key_cached = false;
        status.verification_error = verification_error;
        status.verification_error_code = verification_error_code;
    }
    Ok(status)
}

/// Read Drive through the existing provider boundary while the caller holds the security gate.
async fn verify_provider_collection(
    app: &tauri::AppHandle,
    provider: &dyn VaultProviderV1,
    data_dir: &Path,
    manifest: &mut SyncCollectionManifest,
    force: bool,
) -> SyncResult<()> {
    let id = manifest.sync_collection_id.clone();
    verify_collection_wrap(data_dir, manifest, force, || async {
        download_remote_collection_key_wrap(provider, app, &id).await
    })
    .await
}

/// All encrypted backup commands must pass the same native freshness gate before reading a cached key.
async fn load_verified_collection(
    app: &tauri::AppHandle,
    provider: &dyn VaultProviderV1,
    data_dir: &Path,
    kind: SyncProviderKind,
) -> Result<SyncCollectionManifest, String> {
    let _operation = COLLECTION_SECURITY_LOCK.lock().await;
    let mut manifest = load_manifest(data_dir, kind)
        .map_err(|e| sync_error_to_string(&e))?
        .ok_or_else(|| {
            "[sync_collection_not_configured] Set up Google encryption first.".to_string()
        })?;
    enforce_collection_key_cache_ttl(data_dir, &mut manifest)
        .map_err(|e| sync_error_to_string(&e))?;
    if !collection_key_cache_metadata_fresh(&manifest) || load_collection_key(&manifest).is_err() {
        return Err(
            "[sync_collection_key_missing] Unlock Google encryption on this device first."
                .to_string(),
        );
    }
    verify_provider_collection(app, provider, data_dir, &mut manifest, false)
        .await
        .map_err(|e| sync_error_to_string(&e))?;
    Ok(manifest)
}

#[tauri::command]
pub async fn sync_collection_discover_remote(
    app: tauri::AppHandle,
    provider: String,
) -> Result<SyncCollectionDiscoverResult, String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let collections = provider_impl
        .discover_sync_collection_summaries(&app)
        .await
        .map_err(|e| sync_error_to_string(&e))?;
    Ok(SyncCollectionDiscoverResult { collections })
}

/// Configure Google encryption with an explicit remembered or session-only unlock choice.
#[tauri::command]
pub async fn sync_collection_setup(
    app: tauri::AppHandle,
    vault: State<'_, Mutex<VaultService>>,
    provider: String,
    args: SyncCollectionSetupArgs,
) -> Result<SyncCollectionSetupResult, String> {
    let _operation = COLLECTION_SECURITY_LOCK.lock().await;
    clear_connections_drive_snapshot();
    let kind = parse_provider(&provider)?;
    let provider_data_dir = crate::commands::get_data_dir(&app);
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;

    let passphrase = args
        .passphrase
        .as_deref()
        .map(str::trim)
        .unwrap_or_default()
        .to_string();
    let recovery_key = args
        .recovery_key
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string);
    // Recovery-key-only unlock may omit passphrase. Whenever a passphrase is
    // supplied, always validate length and (for local-passphrase mode) the vault.
    let recovery_only = recovery_key.is_some() && passphrase.is_empty();
    if !recovery_only && passphrase.len() < SYNC_COLLECTION_PASSPHRASE_MIN_LENGTH {
        let label = if matches!(args.key_policy_mode, SyncKeyPolicyMode::LocalPassphrase) {
            "Local Vault passphrase"
        } else {
            "Sync passphrase"
        };
        return Err(format!(
            "[invalid_sync_passphrase_length] {label} must be at least {} characters.",
            SYNC_COLLECTION_PASSPHRASE_MIN_LENGTH
        ));
    }
    if !recovery_only && matches!(args.key_policy_mode, SyncKeyPolicyMode::LocalPassphrase) {
        let mut svc = vault.lock().await;
        match svc
            .status()
            .map_err(|e| sync_local_error("vault_status_failed", e.to_string()))?
        {
            VaultStatus::Uninitialized => return Err(
                "[vault_uninitialized] Initialize the local vault before setting up provider sync."
                    .to_string(),
            ),
            VaultStatus::Locked { .. } | VaultStatus::Unlocked { .. } => {
                svc.verify_passphrase(&passphrase).map_err(|_| {
                    "[sync_collection_passphrase_mismatch] Local Vault passphrase did not unlock this vault."
                        .to_string()
                })?;
            }
        }
    }

    let mut existing_manifest =
        load_manifest(&provider_data_dir, kind).map_err(|e| sync_error_to_string(&e))?;
    let discovered_sync_collection_id = if existing_manifest.is_none() {
        let collection_ids = provider_impl
            .discover_sync_collection_ids(&app)
            .await
            .map_err(|e| sync_error_to_string(&e))?;
        resolve_discovered_sync_collection_id(
            collection_ids,
            args.sync_collection_id.as_deref(),
            kind.as_str(),
        )?
    } else {
        None
    };

    // Existing devices must check Drive too; a local remembered key cannot authorize an old password.
    let collection_id = existing_manifest
        .as_ref()
        .map(|m| m.sync_collection_id.as_str())
        .or(discovered_sync_collection_id.as_deref());
    let remote_key_wrap = if let Some(id) = collection_id {
        download_remote_collection_key_wrap(provider_impl.as_ref(), &app, id)
            .await
            .map_err(|e| sync_error_to_string(&e))?
    } else {
        None
    };
    if let Some(ref mut local) = existing_manifest {
        invalidate_collection_verification(local);
        if let Some(remote) = &remote_key_wrap {
            reconcile_verified_wrap(&provider_data_dir, local, remote)
                .map_err(|e| sync_error_to_string(&e))?;
        } else if local.verified_passphrase_revision.is_some() {
            return Err("[sync_collection_remote_wrap_missing] The current encryption key wrap is missing from Drive. Restore it before unlocking this backup.".to_string());
        }
        if recovery_key.is_none() && local.key_wrap_salt.is_some() {
            validate_collection_passphrase(local, &passphrase)
                .map_err(|e| sync_error_to_string(&e))?;
        }
    } else if discovered_sync_collection_id.is_some() && remote_key_wrap.is_none() {
        return Err("[sync_collection_key_unrecoverable] No encryption key wrap was found for this Drive backup. Recover from a device that still has its encryption metadata.".to_string());
    }
    let linking_existing_backup = remote_key_wrap.is_some();

    let mut outcome = setup_manifest_with_remember(
        &provider_data_dir,
        kind,
        args.key_policy_mode,
        &passphrase,
        args.has_recovery_key && !linking_existing_backup,
        discovered_sync_collection_id,
        remote_key_wrap,
        recovery_key.as_deref(),
        args.remember_on_device,
    )
    .map_err(|e| sync_error_to_string(&e))?;

    // Relink must not rewrite the Drive wrap. A previous bug re-wrapped with a
    // mistyped passphrase and uploaded it, locking the user out of the original.
    // Recovery-key unlock with an empty passphrase also preserves the existing wrap.
    let mut verification_error = None;
    // Legacy recovery-only adoption preserves its passphrase slot and publishes it after authentication.
    if !linking_existing_backup {
        if upload_remote_collection_key_wrap(provider_impl.as_ref(), &app, &outcome.manifest)
            .await
            .is_err()
        {
            verification_error = Some("Could not confirm the Google encryption metadata on Drive. Save your recovery key and unlock again while online before using backup actions.".to_string());
        }
    }
    if verification_error.is_none() {
        if let Err(error) =
            record_collection_verification(&provider_data_dir, &mut outcome.manifest)
        {
            verification_error = Some(error.message);
        }
    }
    let mut status = collection_status_from_manifest(kind, Some(outcome.manifest));
    if verification_error.is_some() {
        status.key_cached = false;
        status.verification_error = verification_error;
    }
    Ok(SyncCollectionSetupResult {
        status,
        recovery_key: outcome.recovery_key,
        incomplete_rotation: None,
    })
}

/// Retrieve the authenticated collection key wrap with bounded retry and error reporting.
async fn download_remote_collection_key_wrap(
    provider_impl: &dyn VaultProviderV1,
    app: &tauri::AppHandle,
    sync_collection_id: &str,
) -> SyncResult<Option<RemoteCollectionKeyWrapV1>> {
    let object_name = collection_key_wrap_object_name(sync_collection_id);
    let object = ProviderCredentialObject {
        object_name: object_name.clone(),
        object_id: None,
        content_checksum: None,
    };
    let bytes = match read_provider_object_with_retry(provider_impl, app, &object).await {
        Ok(bytes) => bytes,
        // Only the explicit missing-object code means "no wrap yet" (older backups).
        // Do not match substring "not found" — HTTP 404/401 messages can contain that
        // and would hide real provider/auth failures.
        Err(error) if error.code == "provider_object_not_found" => return Ok(None),
        Err(error) => return Err(error),
    };
    parse_remote_collection_key_wrap(&bytes).map(Some)
}

async fn upload_remote_collection_key_wrap(
    provider_impl: &dyn VaultProviderV1,
    app: &tauri::AppHandle,
    manifest: &super::types::SyncCollectionManifest,
) -> Result<(), String> {
    let wrap = remote_key_wrap_from_manifest(manifest).ok_or_else(|| {
        "[sync_collection_key_wrap_missing] Local manifest has no key wrap to upload.".to_string()
    })?;
    let payload = serde_json::to_vec_pretty(&wrap).map_err(|e| {
        format!("[sync_collection_key_wrap_encode_failed] Failed to serialize key wrap: {e}")
    })?;
    let object_name = collection_key_wrap_object_name(&manifest.sync_collection_id);
    provider_impl
        .upload_credential_record(app, &object_name, payload)
        .await
        .map_err(|e| sync_error_to_string(&e))?;
    Ok(())
}

/// Re-read before publication or compensation and reject an observed conflict.
/// Drive's read/write gap remains best-effort; this is not an atomic compare-and-exchange.
async fn replace_remote_collection_key_wrap(
    provider: &dyn VaultProviderV1,
    app: &tauri::AppHandle,
    expected: &SyncCollectionManifest,
    replacement: &SyncCollectionManifest,
) -> SyncResult<()> {
    let remote =
        download_remote_collection_key_wrap(provider, app, &expected.sync_collection_id).await?;
    check_key_wrap_snapshot(expected, remote.as_ref())?;
    upload_remote_collection_key_wrap(provider, app, replacement)
        .await
        .map_err(|error| SyncError::new("sync_collection_key_wrap_upload_failed", error))
}

/// Check the local snapshot before rebasing an explicitly confirmed retry on the latest Drive settings.
async fn prepare_current_key_wrap(
    provider: &dyn VaultProviderV1,
    app: &tauri::AppHandle,
    data_dir: &Path,
    manifest: &mut SyncCollectionManifest,
    accept_remote_changes: bool,
) -> SyncResult<()> {
    let remote =
        download_remote_collection_key_wrap(provider, app, &manifest.sync_collection_id).await?;
    reconcile_key_wrap_change(data_dir, manifest, remote.as_ref(), accept_remote_changes)
}

/// Authenticate a backup secret and retain its key according to the device preference.
#[tauri::command]
pub async fn sync_collection_unlock(
    app: tauri::AppHandle,
    provider: String,
    args: SyncCollectionUnlockArgs,
) -> Result<SyncCollectionStatus, String> {
    let _operation = COLLECTION_SECURITY_LOCK.lock().await;
    let kind = parse_provider(&provider)?;
    let provider_data_dir = crate::commands::get_data_dir(&app);
    let mut manifest = load_manifest(&provider_data_dir, kind)
        .map_err(|e| sync_error_to_string(&e))?
        .ok_or_else(|| {
            "[sync_collection_not_configured] Sync collection is not configured. Set up sync key first."
                .to_string()
        })?;

    let recovery_key = args
        .recovery_key
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let passphrase = args
        .passphrase
        .as_deref()
        .map(str::trim)
        .unwrap_or_default();
    if recovery_key.is_none() && passphrase.len() < SYNC_COLLECTION_PASSPHRASE_MIN_LENGTH {
        return Err(format!(
            "[invalid_sync_passphrase_length] Sync passphrase must be at least {} characters.",
            SYNC_COLLECTION_PASSPHRASE_MIN_LENGTH
        ));
    }
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let id = manifest.sync_collection_id.clone();
    unlock_verified_collection(
        &provider_data_dir,
        &mut manifest,
        &args,
        || async { download_remote_collection_key_wrap(provider_impl.as_ref(), &app, &id).await },
        |snapshot| {
            let provider = provider_impl.as_ref();
            let app = &app;
            async move {
                upload_remote_collection_key_wrap(provider, app, &snapshot)
                    .await
                    .map_err(|error| {
                        SyncError::new("sync_collection_key_wrap_upload_failed", error)
                    })
            }
        },
    )
    .await
    .map_err(|e| sync_error_to_string(&e))?;

    Ok(collection_status_from_manifest(kind, Some(manifest)))
}

/// Publish and commit a new recovery wrap while preserving the collection data key.
#[tauri::command]
pub async fn sync_collection_regenerate_recovery_key(
    app: tauri::AppHandle,
    provider: String,
    accept_remote_changes: Option<bool>,
) -> Result<SyncCollectionSetupResult, String> {
    let _operation = COLLECTION_SECURITY_LOCK.lock().await;
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let provider_data_dir = crate::commands::get_data_dir(&app);
    let mut previous_manifest = load_manifest(&provider_data_dir, kind)
        .map_err(|e| sync_error_to_string(&e))?
        .ok_or_else(|| {
            "[sync_collection_not_configured] Set up Google encryption first.".to_string()
        })?;
    enforce_collection_key_cache_ttl(&provider_data_dir, &mut previous_manifest)
        .map_err(|e| sync_error_to_string(&e))?;
    prepare_current_key_wrap(
        provider_impl.as_ref(),
        &app,
        &provider_data_dir,
        &mut previous_manifest,
        accept_remote_changes.unwrap_or(false),
    )
    .await
    .map_err(|e| sync_error_to_string(&e))?;
    let outcome =
        regenerate_recovery_key(previous_manifest.clone()).map_err(|e| sync_error_to_string(&e))?;
    let commit =
        commit_key_wrap_change(
            KeyWrapChange::RecoveryKey,
            &previous_manifest,
            &outcome.manifest,
            |expected, manifest| {
                let provider = provider_impl.as_ref();
                let app = &app;
                async move {
                    replace_remote_collection_key_wrap(provider, app, &expected, &manifest).await
                }
            },
            |manifest| save_manifest_checked(&provider_data_dir, manifest),
        )
        .await;
    let manifest = if commit.is_ok() {
        outcome.manifest
    } else {
        load_manifest(&provider_data_dir, kind)
            .ok()
            .flatten()
            .unwrap_or(previous_manifest)
    };
    finish_recovery_rotation(
        &provider_data_dir,
        kind,
        manifest,
        outcome.recovery_key,
        commit,
    )
}

/// Preserve published recovery material when post-commit verification fails, retaining the normal success shape.
fn finish_recovery_rotation(
    data_dir: &Path,
    kind: SyncProviderKind,
    mut manifest: SyncCollectionManifest,
    recovery_key: Option<String>,
    mut commit: SyncResult<()>,
) -> Result<SyncCollectionSetupResult, String> {
    if commit.is_ok() {
        if let Err(error) = record_collection_verification(data_dir, &mut manifest) {
            invalidate_collection_verification(&manifest);
            commit = Err(SyncError::new(
                "sync_collection_recovery_rotation_inconsistent",
                format!(
                    "The new recovery key was published, but local verification failed. {}",
                    error.message
                ),
            ));
        }
    } else {
        invalidate_collection_verification(&manifest);
    }
    let status = collection_status_from_manifest(kind, Some(manifest));
    recovery_rotation_response(status, recovery_key, commit).map_err(|e| sync_error_to_string(&e))
}

/// Authenticate the current Drive passphrase and replace its wrap without rewriting backup records.
#[tauri::command]
pub async fn sync_collection_change_passphrase(
    app: tauri::AppHandle,
    provider: String,
    args: super::types::SyncCollectionChangePassphraseArgs,
) -> Result<SyncCollectionStatus, String> {
    let _operation = COLLECTION_SECURITY_LOCK.lock().await;
    let current = zeroize::Zeroizing::new(args.current_passphrase);
    let next = zeroize::Zeroizing::new(args.new_passphrase);
    if current.trim().len() < SYNC_COLLECTION_PASSPHRASE_MIN_LENGTH
        || next.trim().len() < SYNC_COLLECTION_PASSPHRASE_MIN_LENGTH
    {
        return Err(format!(
            "[invalid_sync_passphrase_length] Passphrases must be at least {} characters.",
            SYNC_COLLECTION_PASSPHRASE_MIN_LENGTH
        ));
    }
    let kind = parse_provider(&provider)?;
    let data_dir = crate::commands::get_data_dir(&app);
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let mut previous = load_manifest(&data_dir, kind)
        .map_err(|e| sync_error_to_string(&e))?
        .ok_or_else(|| {
            "[sync_collection_not_configured] Set up Google encryption first.".to_string()
        })?;
    enforce_collection_key_cache_ttl(&data_dir, &mut previous)
        .map_err(|e| sync_error_to_string(&e))?;
    if !collection_key_cache_metadata_fresh(&previous) {
        return Err("[sync_collection_key_missing] Unlock Google encryption before changing its passphrase.".to_string());
    }
    prepare_current_key_wrap(
        provider_impl.as_ref(),
        &app,
        &data_dir,
        &mut previous,
        args.accept_remote_changes,
    )
    .await
    .map_err(|e| sync_error_to_string(&e))?;
    let preparation = previous.clone();
    let mut changed = tauri::async_runtime::spawn_blocking(move || {
        prepare_passphrase_change(&preparation, current.trim(), next.trim())
    })
    .await
    .map_err(|_| {
        "[sync_collection_passphrase_change_failed] Could not prepare the passphrase change."
            .to_string()
    })?
    .map_err(|e| sync_error_to_string(&e))?;
    commit_key_wrap_change(
        KeyWrapChange::Passphrase,
        &previous,
        &changed,
        |expected, manifest| {
            let provider = provider_impl.as_ref();
            let app = &app;
            async move {
                replace_remote_collection_key_wrap(provider, app, &expected, &manifest).await
            }
        },
        |manifest| save_manifest_checked(&data_dir, manifest),
    )
    .await
    .map_err(|e| sync_error_to_string(&e))?;
    record_collection_verification(&data_dir, &mut changed)
        .map_err(|e| sync_error_to_string(&e))?;
    Ok(collection_status_from_manifest(kind, Some(changed)))
}

/// Clear Google collection unlock material on this device.
#[tauri::command]
pub async fn sync_collection_lock(
    app: tauri::AppHandle,
    provider: String,
) -> Result<SyncCollectionStatus, String> {
    let _operation = COLLECTION_SECURITY_LOCK.lock().await;
    let kind = parse_provider(&provider)?;
    let data_dir = crate::commands::get_data_dir(&app);
    let manifest =
        lock_collection_on_device(&data_dir, kind, false).map_err(|e| sync_error_to_string(&e))?;
    Ok(collection_status_from_manifest(kind, Some(manifest)))
}

/// Remove remembered and session unlock keys and persist the device opt-out.
#[tauri::command]
pub async fn sync_collection_forget_key(
    app: tauri::AppHandle,
    provider: String,
) -> Result<SyncCollectionStatus, String> {
    let _operation = COLLECTION_SECURITY_LOCK.lock().await;
    let kind = parse_provider(&provider)?;
    let data_dir = crate::commands::get_data_dir(&app);
    let manifest =
        lock_collection_on_device(&data_dir, kind, true).map_err(|e| sync_error_to_string(&e))?;
    Ok(collection_status_from_manifest(kind, Some(manifest)))
}

/// Update the existing bounded device unlock lifetime.
#[tauri::command]
pub async fn sync_collection_set_cache_ttl(
    app: tauri::AppHandle,
    provider: String,
    ttl_secs: u64,
) -> Result<SyncCollectionStatus, String> {
    let _operation = COLLECTION_SECURITY_LOCK.lock().await;
    if !(300..=604800).contains(&ttl_secs) {
        return Err(
            "[invalid_sync_cache_ttl] Cache TTL must be between 300 and 604800 seconds."
                .to_string(),
        );
    }
    let kind = parse_provider(&provider)?;
    let provider_data_dir = crate::commands::get_data_dir(&app);
    let manifest = set_collection_key_cache_ttl(&provider_data_dir, kind, ttl_secs)
        .map_err(|e| sync_error_to_string(&e))?;
    Ok(collection_status_from_manifest(kind, Some(manifest)))
}

/// Refresh provider status while serializing only semantically changed profile metadata.
#[tauri::command]
pub async fn sync_status(
    app: tauri::AppHandle,
    provider: String,
) -> Result<SyncProviderStatus, String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let provider_data_dir = crate::commands::get_data_dir(&app);

    let existing = get_profile_async(&provider_data_dir, kind)
        .await
        .map_err(|e| sync_error_to_string(&e))?;

    let profile = if existing.is_none() {
        if let Some(snapshot) = snapshot_from_legacy(kind, &provider_data_dir) {
            publish_provider_status_snapshot(&provider_data_dir, kind, snapshot)
                .await
                .map_err(|e| sync_error_to_string(&e))?
        } else {
            default_profile(kind)
        }
    } else {
        existing.expect("checked is_some")
    };

    match provider_impl.status(&app).await {
        Ok(snapshot) => {
            let profile = publish_provider_status_snapshot(&provider_data_dir, kind, snapshot)
                .await
                .map_err(|e| sync_error_to_string(&e))?;
            Ok(status_from_profile(
                profile,
                provider_impl.kind(),
                provider_impl.capabilities(),
            ))
        }
        Err(error) => {
            record_sync_error(&provider_data_dir, kind, error.code, error.message.clone()).await;
            // Read back the serialized result: terminal precedence and stale-error rejection
            // must agree between the returned status and the persisted profile.
            let degraded = get_profile_async(&provider_data_dir, kind)
                .await
                .ok()
                .flatten()
                .unwrap_or_else(|| {
                    profile_with_sync_error(
                        Some(profile),
                        kind,
                        error.code,
                        &error.message,
                        google_requires_reconnect(&provider_data_dir),
                    )
                });
            Ok(status_from_profile(
                degraded,
                provider_impl.kind(),
                provider_impl.capabilities(),
            ))
        }
    }
}

/// Read persisted domain policies without placing filesystem I/O on an async worker.
#[tauri::command]
pub async fn sync_domain_policies(
    app: tauri::AppHandle,
    provider: String,
) -> Result<SyncDomainPoliciesResult, String> {
    let kind = parse_provider(&provider)?;
    let provider_data_dir = crate::commands::get_data_dir(&app);
    let mut profile = get_profile_async(&provider_data_dir, kind)
        .await
        .map_err(|e| sync_error_to_string(&e))?
        .unwrap_or_else(|| default_profile(kind));
    ensure_domain_collections(&mut profile);
    Ok(SyncDomainPoliciesResult {
        provider: kind.as_str().to_string(),
        policies: profile.domain_policies,
    })
}

/// Persist one domain policy change through the bounded blocking owner.
#[tauri::command]
pub async fn sync_domain_policy_set(
    app: tauri::AppHandle,
    provider: String,
    args: SyncDomainPolicySetArgs,
) -> Result<SyncDomainPoliciesResult, String> {
    let kind = parse_provider(&provider)?;
    let domain = SyncDomain::parse(&args.domain)
        .ok_or_else(|| format!("[invalid_domain] Unknown domain: {}", args.domain))?;
    let provider_data_dir = crate::commands::get_data_dir(&app);
    let mode = args.mode.unwrap_or(SyncPolicyMode::Manual);
    let updated = upsert_profile_async(&provider_data_dir, kind, move |existing| {
        let mut profile = existing.unwrap_or_else(|| default_profile(kind));
        ensure_domain_collections(&mut profile);
        if let Some(policy) = profile
            .domain_policies
            .iter_mut()
            .find(|p| p.domain == domain)
        {
            policy.enabled = args.enabled;
            policy.mode = mode;
        }
        if let Some(status) = profile
            .domain_statuses
            .iter_mut()
            .find(|s| s.domain == domain)
        {
            status.enabled = args.enabled;
        }
        profile
    })
    .await
    .map_err(|e| sync_error_to_string(&e))?;
    Ok(SyncDomainPoliciesResult {
        provider: kind.as_str().to_string(),
        policies: updated.domain_policies,
    })
}

/// Connect the provider and await durable local identity and status metadata.
#[tauri::command]
pub async fn sync_connect(
    app: tauri::AppHandle,
    provider: String,
) -> Result<SyncProviderStatus, String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let provider_data_dir = crate::commands::get_data_dir(&app);

    let identity = provider_impl
        .connect(&app)
        .or_else(async |error| {
            record_sync_error(&provider_data_dir, kind, error.code, error.message.clone()).await;
            Err(sync_error_to_string(&error))
        })
        .await?;

    let status_snapshot = provider_impl
        .status(&app)
        .await
        .unwrap_or(ProviderStatusSnapshot {
            connected: true,
            email: identity.email.clone(),
            avatar_url: identity.avatar_url.clone(),
            last_sync: None,
        });

    let profile = upsert_profile_async(&provider_data_dir, kind, move |existing| {
        let mut profile = sync_profile_from_snapshot(kind, status_snapshot.clone(), existing);
        profile.connected = true;
        profile.email = identity.email.clone().or(profile.email);
        profile.avatar_url = identity.avatar_url.clone().or(profile.avatar_url);
        profile
    })
    .await
    .map_err(|e| sync_error_to_string(&e))?;

    clear_sync_error(&provider_data_dir, kind).await;
    Ok(status_from_profile(
        profile,
        provider_impl.kind(),
        provider_impl.capabilities(),
    ))
}

/// Remove local provider access and await the disconnected profile state.
#[tauri::command]
pub async fn sync_disconnect(app: tauri::AppHandle, provider: String) -> Result<(), String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let provider_data_dir = crate::commands::get_data_dir(&app);

    match provider_impl.disconnect(&app).await {
        Ok(()) => {
            clear_disconnected_collection_key_cache(&provider_data_dir, kind).await;
            let _ = upsert_profile_async(&provider_data_dir, kind, move |existing| {
                let mut profile = existing.unwrap_or_else(|| default_profile(kind));
                profile.connected = false;
                profile.email = None;
                profile.avatar_url = None;
                profile
            })
            .await;
            clear_sync_error(&provider_data_dir, kind).await;
            clear_connections_drive_snapshot();
            Ok(())
        }
        Err(error) => {
            let profile_error = error.clone();
            let _ = upsert_profile_async(&provider_data_dir, kind, move |existing| {
                let mut profile = existing.unwrap_or_else(|| default_profile(kind));
                profile.connected = false;
                profile.email = None;
                profile.avatar_url = None;
                profile.last_error = Some(profile_error.message.clone());
                profile.last_error_code = Some(profile_error.code.to_string());
                profile
            })
            .await;
            Err(sync_error_to_string(&error))
        }
    }
}

/// Retain the explicit legacy full-vault backup path and its success/error reporting.
#[tauri::command]
pub async fn sync_upload(
    app: tauri::AppHandle,
    vault: State<'_, Mutex<VaultService>>,
    provider: String,
) -> Result<u64, String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let provider_data_dir = crate::commands::get_data_dir(&app);
    ensure_domain_enabled_for_provider(&provider_data_dir, kind, SyncDomain::Vault).await?;
    let tmp_path = provider_data_dir.join("vault.redb.sync-tmp");

    {
        let mut svc = vault.lock().await;
        svc.export_vault(&tmp_path)
            .map_err(|e| sync_local_error("vault_export_failed", e.to_string()))?;
    }

    let file_bytes = match tokio::fs::read(&tmp_path).await {
        Ok(bytes) => {
            let _ = tokio::fs::remove_file(&tmp_path).await;
            bytes
        }
        Err(error) => {
            let _ = tokio::fs::remove_file(&tmp_path).await;
            return Err(sync_local_error("sync_temp_read_failed", error.to_string()));
        }
    };

    let ts = provider_impl
        .upload_vault_blob(&app, file_bytes)
        .or_else(async |error| {
            record_sync_error(&provider_data_dir, kind, error.code, error.message.clone()).await;
            Err(sync_error_to_string(&error))
        })
        .await?;

    record_domain_sync_success(&provider_data_dir, kind, SyncDomain::Vault, ts)
        .await
        .map_err(|e| sync_error_to_string(&e))?;

    Ok(ts)
}

/// Unconditionally republish one selected credential as an explicit reconciliation action.
#[tauri::command]
pub async fn sync_upload_credential(
    app: tauri::AppHandle,
    vault: State<'_, Mutex<VaultService>>,
    provider: String,
    args: SyncUploadCredentialArgs,
) -> Result<SyncUploadCredentialResult, String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let provider_data_dir = crate::commands::get_data_dir(&app);
    ensure_domain_enabled_for_provider(&provider_data_dir, kind, SyncDomain::Vault).await?;

    let manifest =
        load_verified_collection(&app, provider_impl.as_ref(), &provider_data_dir, kind).await?;

    let collection_key = load_collection_key(&manifest).map_err(|e| sync_error_to_string(&e))?;
    let secret_key = SecretKey::from_bytes(collection_key);

    let record = {
        let svc = vault.lock().await;
        svc.item_get(&args.item_id)
            .map_err(|e| format!("[vault_item_load_failed] {e}"))?
    };

    let (logical_id, upload_record) =
        build_credential_provider_record(kind, &manifest, &secret_key, &record)?;
    let object_name = upload_record.object_name.clone();

    let synced_at = provider_impl
        .upload_credential_record(&app, &upload_record.object_name, upload_record.payload)
        .or_else(async |error| {
            record_sync_error(&provider_data_dir, kind, error.code, error.message.clone()).await;
            Err(sync_error_to_string(&error))
        })
        .await?;

    record_domain_sync_success(&provider_data_dir, kind, SyncDomain::Vault, synced_at)
        .await
        .map_err(|e| sync_error_to_string(&e))?;

    Ok(SyncUploadCredentialResult {
        provider: kind.as_str().to_string(),
        logical_id,
        revision: record.revision,
        object_name,
        synced_at,
    })
}

struct CredentialUploadPlan {
    uploads: Vec<ProviderUploadRecord>,
    checkpoint: BTreeMap<String, UploadedCredential>,
}

/// Encrypt only records that cannot be verified against the last successful upload and fresh inventory.
fn plan_credential_uploads(
    provider: SyncProviderKind,
    manifest: &SyncCollectionManifest,
    secret_key: &SecretKey,
    records: &[PlaintextRecord],
    previous: Option<&BTreeMap<String, UploadedCredential>>,
    inventory: &[ProviderCredentialObject],
    force_full: bool,
) -> Result<CredentialUploadPlan, String> {
    let mut inventory_by_name: HashMap<&str, Vec<&ProviderCredentialObject>> = HashMap::new();
    for object in inventory {
        inventory_by_name
            .entry(&object.object_name)
            .or_default()
            .push(object);
    }
    let mut checkpoint = BTreeMap::new();
    let mut uploads = Vec::new();
    for record in records {
        let logical_id = VaultService::record_logical_id(record);
        let fingerprint = credential_upload_fingerprint(record, secret_key)?;
        let object_name = credential_object_name(&manifest.sync_collection_id, &logical_id);
        let remote = inventory_by_name
            .get(object_name.as_str())
            .map(Vec::as_slice)
            .unwrap_or_default();
        if let Some(old) = previous
            .and_then(|collection| collection.get(&logical_id))
            .filter(|old| !force_full && upload_state::unchanged(old, &fingerprint, remote))
        {
            checkpoint.insert(logical_id, old.clone());
            continue;
        }
        let (_, upload_record) =
            build_credential_provider_record(provider, manifest, secret_key, record)?;
        checkpoint.insert(
            logical_id,
            UploadedCredential {
                fingerprint,
                encrypted_checksum: upload_state::encrypted_checksum(&upload_record.payload),
            },
        );
        uploads.push(upload_record);
    }
    Ok(CredentialUploadPlan {
        uploads,
        checkpoint,
    })
}

/// Upload changed credentials against fresh inventory, or explicitly republish all live credentials.
#[tauri::command]
pub async fn sync_upload_credentials(
    app: tauri::AppHandle,
    vault: State<'_, Mutex<VaultService>>,
    provider: String,
    force_full: Option<bool>,
) -> Result<SyncUploadCredentialsResult, String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let provider_data_dir = crate::commands::get_data_dir(&app);
    ensure_domain_enabled_for_provider(&provider_data_dir, kind, SyncDomain::Vault).await?;
    let gate = upload_state::upload_gate(&provider_data_dir);
    let _upload_guard = gate.lock().await;

    let manifest =
        load_verified_collection(&app, provider_impl.as_ref(), &provider_data_dir, kind).await?;

    let collection_key = load_collection_key(&manifest).map_err(|e| sync_error_to_string(&e))?;
    let secret_key = SecretKey::from_bytes(collection_key);

    let records: Vec<PlaintextRecord> = {
        let mut svc = vault.lock().await;
        match svc
            .status()
            .map_err(|e| sync_local_error("vault_status_failed", e.to_string()))?
        {
            VaultStatus::Unlocked { .. } => {}
            VaultStatus::Locked { .. } => {
                return Err(
                    "[vault_locked] Unlock the local vault before syncing credentials.".to_string(),
                )
            }
            VaultStatus::Uninitialized => {
                return Err(
                    "[vault_uninitialized] Initialize the local vault before syncing credentials."
                        .to_string(),
                )
            }
        }
        svc.item_list()
            .map_err(|e| format!("[vault_list_failed] {e}"))?
            .into_iter()
            .filter(credential_is_syncable)
            .collect()
    };

    let force_full = force_full.unwrap_or(false);
    let state_root = provider_data_dir.clone();
    let mut checkpoint = run_profile_io(move || Ok(UploadState::load(&state_root)))
        .await
        .map_err(|error| sync_error_to_string(&error))?;
    let previous = checkpoint.collections.get(&manifest.sync_collection_id);
    // Without fresh inventory, send every record rather than risk skipping an unverified backup.
    let inventory = if !force_full
        && !records.is_empty()
        && previous.is_some_and(|records| !records.is_empty())
    {
        provider_impl
            .list_credential_records(&app, &manifest.sync_collection_id)
            .await
            .unwrap_or_default()
    } else {
        Vec::new()
    };
    let total_records = records.len() as u64;
    let plan = plan_credential_uploads(
        kind,
        &manifest,
        &secret_key,
        &records,
        previous,
        &inventory,
        force_full,
    )?;
    drop(records);
    let uploaded = plan.uploads.len() as u64;
    let synced_at = if plan.uploads.is_empty() {
        now_secs()
    } else {
        provider_impl
            .upload_credential_records(&app, plan.uploads)
            .or_else(async |error| {
                record_sync_error(&provider_data_dir, kind, error.code, error.message.clone())
                    .await;
                Err(sync_error_to_string(&error))
            })
            .await?
    };

    // Publish only after every scheduled upload succeeded; unchanged checkpoints need no fsync.
    if checkpoint.collections.len() != 1 || previous != Some(&plan.checkpoint) {
        checkpoint.collections.clear();
        checkpoint
            .collections
            .insert(manifest.sync_collection_id.clone(), plan.checkpoint);
        let state_root = provider_data_dir.clone();
        if let Err(error) = run_profile_io(move || {
            checkpoint
                .save(&state_root)
                .map_err(|error| SyncError::new("sync_checkpoint_write_failed", error.to_string()))
        })
        .await
        {
            eprintln!("[sync] Could not save credential upload optimization state: {error}");
        }
    }
    record_domain_sync_success(&provider_data_dir, kind, SyncDomain::Vault, synced_at)
        .await
        .map_err(|e| sync_error_to_string(&e))?;

    Ok(SyncUploadCredentialsResult {
        provider: kind.as_str().to_string(),
        uploaded,
        skipped: total_records - uploaded,
        synced_at,
    })
}

/// Preview credential restore decisions from ordered bounded provider downloads.
#[tauri::command]
pub async fn sync_restore_preview(
    app: tauri::AppHandle,
    vault: State<'_, Mutex<VaultService>>,
    provider: String,
    args: SyncRestoreCredentialsArgs,
) -> Result<SyncRestorePreviewResult, String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let provider_data_dir = crate::commands::get_data_dir(&app);
    ensure_domain_enabled_for_provider(&provider_data_dir, kind, SyncDomain::Vault).await?;

    {
        let mut svc = vault.lock().await;
        match svc
            .status()
            .map_err(|e| sync_local_error("vault_status_failed", e.to_string()))?
        {
            VaultStatus::Unlocked { .. } => {}
            VaultStatus::Locked { .. } => {
                return Err(
                    "[vault_locked] Unlock the local vault before previewing provider credentials."
                        .to_string(),
                )
            }
            VaultStatus::Uninitialized => {
                return Err(
                    "[vault_uninitialized] Initialize the local vault before previewing provider credentials."
                        .to_string(),
                )
            }
        }
    }

    let manifest =
        load_verified_collection(&app, provider_impl.as_ref(), &provider_data_dir, kind).await?;
    let collection_key = load_collection_key(&manifest).map_err(|e| sync_error_to_string(&e))?;
    let secret_key = SecretKey::from_bytes(collection_key);

    let requested_logical_ids = normalize_requested_logical_ids(&args);
    let remote_objects = provider_impl
        .list_credential_records(&app, &manifest.sync_collection_id)
        .or_else(async |error| {
            record_sync_error(&provider_data_dir, kind, error.code, error.message.clone()).await;
            Err(sync_error_to_string(&error))
        })
        .await?;
    let mut scanned = 0u64;
    let mut restorable = 0u64;
    let mut updatable = 0u64;
    let mut tombstoned = 0u64;
    let mut stale = 0u64;
    let mut conflicts = 0u64;
    let mut failed = 0u64;
    let mut conflict_items: Vec<SyncRestoreConflictItem> = Vec::new();

    let objects = remote_objects
        .into_iter()
        .filter(|object| is_credential_object_name(&object.object_name))
        .collect();
    let mut downloaded = read_provider_objects_parallel(provider_impl.as_ref(), &app, objects);
    while let Some((object, result)) = downloaded.next().await {
        scanned = scanned.saturating_add(1);

        let payload = match result {
            Ok(bytes) => bytes,
            Err(error) => {
                failed = failed.saturating_add(1);
                eprintln!(
                    "[sync] Preview failed reading provider object '{}': {}",
                    object.object_name, error
                );
                continue;
            }
        };

        let (logical_id, plaintext) =
            match parse_remote_sync_record(&payload, &manifest.sync_collection_id, &secret_key) {
                Ok(parsed) => parsed,
                Err(error) => {
                    if error.starts_with("[sync_collection_mismatch]") {
                        stale = stale.saturating_add(1);
                    } else {
                        failed = failed.saturating_add(1);
                        eprintln!(
                            "[sync] Preview failed parsing provider object '{}': {}",
                            object.object_name, error
                        );
                    }
                    continue;
                }
            };

        if let Some(filter) = requested_logical_ids.as_ref() {
            if !filter.contains(&logical_id) {
                stale = stale.saturating_add(1);
                continue;
            }
        }

        let (decision, maybe_conflict_item) = {
            let svc = vault.lock().await;
            match svc.item_get_by_logical_id(&logical_id) {
                Ok(existing) => {
                    let decision = decide_restore_action(Some(&existing), &plaintext);
                    let conflict_item = if decision == RestoreDecision::Conflict {
                        Some(SyncRestoreConflictItem {
                            logical_id: logical_id.clone(),
                            kind: plaintext.kind.clone(),
                            label: plaintext.label.clone(),
                            local_revision: existing.revision,
                            local_updated_at: existing.updated_at,
                            remote_revision: plaintext.revision,
                            remote_updated_at: plaintext.updated_at,
                            remote_deleted: plaintext.deleted,
                        })
                    } else {
                        None
                    };
                    (decision, conflict_item)
                }
                Err(crate::vault::error::VaultError::RecordNotFound(_)) => {
                    (decide_restore_action(None, &plaintext), None)
                }
                Err(error) => {
                    failed = failed.saturating_add(1);
                    eprintln!(
                        "[sync] Preview lookup failed for logical id '{}': {}",
                        logical_id, error
                    );
                    continue;
                }
            }
        };

        match decision {
            RestoreDecision::RestoreNew => restorable = restorable.saturating_add(1),
            RestoreDecision::UpdateExisting => updatable = updatable.saturating_add(1),
            RestoreDecision::ApplyDelete => tombstoned = tombstoned.saturating_add(1),
            RestoreDecision::SkipStale | RestoreDecision::SkipAlreadyDeleted => {
                stale = stale.saturating_add(1)
            }
            RestoreDecision::Conflict => {
                conflicts = conflicts.saturating_add(1);
                if let Some(item) = maybe_conflict_item {
                    conflict_items.push(item);
                }
            }
        }
    }

    Ok(SyncRestorePreviewResult {
        provider: kind.as_str().to_string(),
        scanned,
        restorable,
        updatable,
        tombstoned,
        stale,
        conflicts,
        failed,
        conflict_items,
    })
}

/// Restore selected credentials before updating the persisted provider success checkpoint.
#[tauri::command]
pub async fn sync_restore_credentials(
    app: tauri::AppHandle,
    vault: State<'_, Mutex<VaultService>>,
    provider: String,
    args: SyncRestoreCredentialsArgs,
) -> Result<SyncRestoreCredentialsResult, String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let provider_data_dir = crate::commands::get_data_dir(&app);
    ensure_domain_enabled_for_provider(&provider_data_dir, kind, SyncDomain::Vault).await?;

    {
        let mut svc = vault.lock().await;
        match svc
            .status()
            .map_err(|e| sync_local_error("vault_status_failed", e.to_string()))?
        {
            VaultStatus::Unlocked { .. } => {}
            VaultStatus::Locked { .. } => {
                return Err(
                    "[vault_locked] Unlock the local vault before restoring provider credentials."
                        .to_string(),
                )
            }
            VaultStatus::Uninitialized => {
                return Err(
                    "[vault_uninitialized] Initialize the local vault before restoring provider credentials."
                        .to_string(),
                )
            }
        }
    }

    let manifest =
        load_verified_collection(&app, provider_impl.as_ref(), &provider_data_dir, kind).await?;
    let collection_key = load_collection_key(&manifest).map_err(|e| sync_error_to_string(&e))?;
    let secret_key = SecretKey::from_bytes(collection_key);

    let requested_logical_ids = normalize_requested_logical_ids(&args);
    let resolve_conflict_logical_ids = normalize_resolve_conflict_ids(&args);
    let stats = restore_credentials_from_provider_records(
        &app,
        &vault,
        provider_impl.as_ref(),
        &provider_data_dir,
        kind,
        &manifest,
        &secret_key,
        requested_logical_ids.as_ref(),
        &resolve_conflict_logical_ids,
    )
    .await?;

    let ts = now_secs();
    record_domain_sync_success(&provider_data_dir, kind, SyncDomain::Vault, ts)
        .await
        .map_err(|e| sync_error_to_string(&e))?;

    Ok(SyncRestoreCredentialsResult {
        provider: kind.as_str().to_string(),
        scanned: stats.scanned,
        restored: stats.restored,
        updated: stats.updated,
        tombstones_applied: stats.tombstones_applied,
        skipped: stats.skipped,
        conflicts: stats.conflicts,
        failed: stats.failed,
        synced_at: ts,
    })
}

/// Import the explicit legacy full-vault backup and await its final profile update.
#[tauri::command]
pub async fn sync_download(
    app: tauri::AppHandle,
    vault: State<'_, Mutex<VaultService>>,
    provider: String,
) -> Result<SyncDownloadResult, String> {
    let kind = parse_provider(&provider)?;
    let provider_impl = provider_for(kind).map_err(|e| sync_error_to_string(&e))?;
    let provider_data_dir = crate::commands::get_data_dir(&app);
    ensure_domain_enabled_for_provider(&provider_data_dir, kind, SyncDomain::Vault).await?;

    let (bytes, ts) = provider_impl
        .download_vault_blob(&app)
        .or_else(async |error| {
            record_sync_error(&provider_data_dir, kind, error.code, error.message.clone()).await;
            Err(sync_error_to_string(&error))
        })
        .await?;

    let tmp_path = provider_data_dir.join("vault.redb.download-tmp");
    tokio::fs::write(&tmp_path, &bytes)
        .await
        .map_err(|e| sync_local_error("sync_temp_write_failed", e.to_string()))?;

    let imported_status = {
        let mut svc = vault.lock().await;
        if let Err(e) = svc.import_vault(&tmp_path) {
            let _ = tokio::fs::remove_file(&tmp_path).await;
            return Err(sync_local_error("vault_import_failed", e.to_string()));
        }
        svc.status()
            .map_err(|e| sync_local_error("vault_status_failed", e.to_string()))?
    };
    let _ = tokio::fs::remove_file(&tmp_path).await;

    upsert_profile_async(&provider_data_dir, kind, move |existing| {
        let mut profile = existing.unwrap_or_else(|| default_profile(kind));
        profile.connected = true;
        profile.last_sync = Some(ts);
        profile.last_error = None;
        profile.last_error_code = None;
        profile
    })
    .await
    .map_err(|e| sync_error_to_string(&e))?;

    let (item_count, vault_id) = match imported_status {
        VaultStatus::Locked {
            item_count,
            vault_id,
            ..
        } => (item_count, Some(vault_id)),
        VaultStatus::Unlocked {
            item_count,
            vault_id,
        } => (item_count, Some(vault_id)),
        VaultStatus::Uninitialized => (0, None),
    };

    Ok(SyncDownloadResult {
        item_count,
        vault_id,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sync::collection::save_manifest;
    use crate::types::{CredentialItemKind, CredentialPurpose, CredentialRef};
    use crate::vault::credential::secret_values_from_legacy;
    use crate::vault::types::PlaintextRecord;

    #[test]
    fn scoped_upload_reports_acknowledged_hosts_lost_after_host_publication() {
        let live = HashSet::from(["host-a".to_string(), "unrelated-local".to_string()]);
        let (eligible, missing) = upload_host_scope(
            live.clone(),
            &Some(vec!["host-a".into(), "deleted-host".into()]),
        );
        assert_eq!(eligible, HashSet::from(["host-a".to_string()]));
        assert_eq!(missing, vec!["deleted-host".to_string()]);
        let (_, missing) = upload_host_scope(live, &Some(vec!["host-a".into()]));
        assert!(missing.is_empty());
        // Independent uploads provide no acknowledged host set, even if the live set becomes empty.
        for live in [HashSet::from(["host-a".to_string()]), HashSet::new()] {
            let (eligible, missing) = upload_host_scope(live.clone(), &None);
            assert_eq!(eligible, live);
            assert!(missing.is_empty());
        }
        assert_eq!(
            SyncDomainUploadArgs::default().scope,
            SyncDomainUploadScope::All
        );
    }

    #[tokio::test]
    async fn recovery_publication_conflict_rejects_without_returning_unused_recovery_material() {
        let dir = tempfile::tempdir().unwrap();
        let manifest = credential_test_manifest();
        let saved = std::cell::Cell::new(false);
        let commit = commit_key_wrap_change(
            KeyWrapChange::RecoveryKey,
            &manifest,
            &manifest,
            |_, _| async {
                Err(SyncError::new(
                    "sync_collection_wrap_conflict",
                    "fixture conflict",
                ))
            },
            |_| {
                saved.set(true);
                Ok(())
            },
        )
        .await;
        let error = finish_recovery_rotation(
            dir.path(),
            SyncProviderKind::Google,
            manifest,
            Some("fixture-unused-recovery-key".into()),
            commit,
        )
        .unwrap_err();
        assert_eq!(error, "[sync_collection_wrap_conflict] fixture conflict");
        assert!(!saved.get());
        assert!(!error.contains("fixture-unused-recovery-key"));
    }

    #[tokio::test]
    async fn queued_status_snapshot_preserves_a_rejection_written_before_its_callback() {
        let dir = tempfile::tempdir().unwrap();
        let kind = SyncProviderKind::Google;
        let snapshot = ProviderStatusSnapshot {
            connected: true,
            email: Some("fixture@example.test".into()),
            avatar_url: None,
            last_sync: Some(123),
        };
        publish_provider_status_snapshot(dir.path(), kind, snapshot.clone())
            .await
            .unwrap();
        let early_profile = get_profile_async(dir.path(), kind).await.unwrap().unwrap();
        assert!(early_profile.connected);

        let (started, ready) = tokio::sync::oneshot::channel();
        let (release, resume) = std::sync::mpsc::channel();
        let data_dir = dir.path().to_path_buf();
        let owner = run_profile_io(move || {
            started.send(()).unwrap();
            resume.recv().unwrap();
            super::super::profiles::upsert_profile(&data_dir, kind, |old| {
                profile_with_sync_error(
                    old,
                    kind,
                    SYNC_RECONNECT_REQUIRED,
                    "fixture rejection",
                    true,
                )
            })
        });
        tokio::pin!(owner);
        assert!(futures_util::poll!(&mut owner).is_pending());
        ready.await.unwrap();
        let publication = publish_provider_status_snapshot(dir.path(), kind, snapshot);
        tokio::pin!(publication);
        assert!(futures_util::poll!(&mut publication).is_pending());
        release.send(()).unwrap();
        owner.await.unwrap();
        let profile = publication.await.unwrap();
        assert!(!profile.connected);
        assert_eq!(
            profile.last_error_code.as_deref(),
            Some(SYNC_RECONNECT_REQUIRED)
        );
        assert_eq!(profile.last_error.as_deref(), Some("fixture rejection"));
        assert_eq!(profile.last_sync, Some(123));
        let persisted = get_profile_async(dir.path(), kind).await.unwrap().unwrap();
        assert_eq!(
            serde_json::to_value(profile).unwrap(),
            serde_json::to_value(persisted).unwrap()
        );
    }

    #[test]
    fn status_publication_requires_accepted_credentials_to_clear_terminal_rejection() {
        let kind = SyncProviderKind::Google;
        let snapshot = ProviderStatusSnapshot {
            connected: true,
            email: Some("fixture-replacement@example.test".into()),
            avatar_url: None,
            last_sync: None,
        };
        let rejected = profile_with_sync_error(
            Some(sync_profile_from_snapshot(kind, snapshot.clone(), None)),
            kind,
            SYNC_RECONNECT_REQUIRED,
            "fixture rejected grant",
            true,
        );
        for current_grant_rejected in [false, true] {
            let preserved = profile_from_status_snapshot(
                kind,
                snapshot.clone(),
                Some(rejected.clone()),
                current_grant_rejected,
                false,
            );
            assert!(!preserved.connected);
            assert_eq!(
                preserved.last_error_code.as_deref(),
                Some(SYNC_RECONNECT_REQUIRED)
            );
        }
        let restored =
            profile_from_status_snapshot(kind, snapshot.clone(), Some(rejected), false, true);
        assert!(restored.connected);
        assert!(restored.last_error_code.is_none());
        let first_rejection = profile_from_status_snapshot(kind, snapshot, None, true, false);
        assert!(!first_rejection.connected);
        assert_eq!(
            first_rejection.last_error_code.as_deref(),
            Some(SYNC_RECONNECT_REQUIRED)
        );
    }

    #[tokio::test]
    async fn terminal_oauth_error_preserves_backup_and_identity_until_explicit_reconnect() {
        let dir = tempfile::tempdir().unwrap();
        let manifest = credential_test_manifest();
        save_manifest(dir.path(), &manifest).unwrap();
        let before = serde_json::to_value(&manifest).unwrap();
        upsert_profile_async(dir.path(), SyncProviderKind::Google, |_| {
            let mut profile = default_profile(SyncProviderKind::Google);
            profile.connected = true;
            profile.email = Some("fixture@example.test".into());
            profile.last_sync = Some(123);
            profile
        })
        .await
        .unwrap();
        upsert_profile_async(dir.path(), SyncProviderKind::Google, |existing| {
            profile_with_sync_error(
                existing,
                SyncProviderKind::Google,
                SYNC_RECONNECT_REQUIRED,
                "fixture expired grant",
                true,
            )
        })
        .await
        .unwrap();
        let profile = get_profile_async(dir.path(), SyncProviderKind::Google)
            .await
            .unwrap()
            .unwrap();
        assert!(!profile.connected);
        assert_eq!(
            profile.last_error_code.as_deref(),
            Some(SYNC_RECONNECT_REQUIRED)
        );
        assert_eq!(profile.email.as_deref(), Some("fixture@example.test"));
        assert_eq!(profile.last_sync, Some(123));
        record_sync_error(
            dir.path(),
            SyncProviderKind::Google,
            "oauth_access_denied",
            "fixture reconnect cancelled",
        )
        .await;
        let profile = get_profile_async(dir.path(), SyncProviderKind::Google)
            .await
            .unwrap()
            .unwrap();
        assert!(!profile.connected);
        assert_eq!(
            profile.last_error_code.as_deref(),
            Some(SYNC_RECONNECT_REQUIRED)
        );
        let reconnected = sync_profile_from_snapshot(
            SyncProviderKind::Google,
            ProviderStatusSnapshot {
                connected: true,
                email: Some("fixture@example.test".into()),
                avatar_url: None,
                last_sync: None,
            },
            Some(profile),
        );
        assert!(reconnected.connected);
        assert!(reconnected.last_error_code.is_none());
        assert_eq!(reconnected.last_sync, Some(123));
        upsert_profile_async(dir.path(), SyncProviderKind::Google, move |_| {
            reconnected.clone()
        })
        .await
        .unwrap();
        record_sync_error(
            dir.path(),
            SyncProviderKind::Google,
            SYNC_RECONNECT_REQUIRED,
            "fixture obsolete grant error",
        )
        .await;
        let after = get_profile_async(dir.path(), SyncProviderKind::Google)
            .await
            .unwrap()
            .unwrap();
        assert!(after.connected);
        assert!(after.last_error_code.is_none());
        assert_eq!(
            serde_json::to_value(
                load_manifest(dir.path(), SyncProviderKind::Google)
                    .unwrap()
                    .unwrap()
            )
            .unwrap(),
            before
        );
    }

    #[test]
    fn ordinary_status_errors_preserve_a_stored_reconnect_marker() {
        let mut existing = default_profile(SyncProviderKind::Google);
        existing.last_error_code = Some(SYNC_RECONNECT_REQUIRED.into());
        existing.connected = false;
        existing.last_sync = Some(123);
        let profile = profile_with_sync_error(
            Some(existing),
            SyncProviderKind::Google,
            "provider_http_failed",
            "fixture offline",
            false,
        );
        let status = status_from_profile(
            profile,
            SyncProviderKind::Google,
            GoogleVaultProvider.capabilities(),
        );
        assert!(!status.connected);
        assert_eq!(
            status.last_error_code.as_deref(),
            Some(SYNC_RECONNECT_REQUIRED)
        );
        assert_eq!(status.last_error.as_deref(), Some("fixture offline"));
        assert_eq!(status.last_sync, Some(123));
    }

    #[test]
    fn recovery_rotation_preserves_its_secret_after_post_commit_verification_save_failure() {
        let dir = tempfile::tempdir().unwrap();
        let mut manifest = credential_test_manifest();
        manifest.key_wrap_salt = Some(
            super::super::types::Base64EncodedData::try_from(
                base64::engine::general_purpose::STANDARD.encode([1; 32]),
            )
            .unwrap(),
        );
        manifest.key_wrap_nonce = Some(
            super::super::types::Base64EncodedData::try_from(
                base64::engine::general_purpose::STANDARD.encode([2; 24]),
            )
            .unwrap(),
        );
        manifest.key_wrap_ciphertext = Some(
            super::super::types::Base64EncodedData::try_from(
                base64::engine::general_purpose::STANDARD.encode([3; 48]),
            )
            .unwrap(),
        );
        // The wrap transaction succeeded, but the subsequent verification-marker save cannot replace this path.
        std::fs::create_dir(dir.path().join("sync-collection-google.json")).unwrap();
        let response = finish_recovery_rotation(
            dir.path(),
            SyncProviderKind::Google,
            manifest.clone(),
            Some("fixture-new-recovery-key".into()),
            Ok(()),
        )
        .unwrap();
        assert_eq!(
            response.recovery_key.as_deref(),
            Some("fixture-new-recovery-key")
        );
        let warning = response.incomplete_rotation.unwrap();
        assert_eq!(
            warning.code,
            "sync_collection_recovery_rotation_inconsistent"
        );
        assert!(warning.warning.contains("local verification failed"));
        assert!(!warning.warning.contains("fixture-new-recovery-key"));
        std::fs::remove_dir(dir.path().join("sync-collection-google.json")).unwrap();
        let response = finish_recovery_rotation(
            dir.path(),
            SyncProviderKind::Google,
            manifest,
            Some("fixture-new-recovery-key".into()),
            Ok(()),
        )
        .unwrap();
        assert!(response.incomplete_rotation.is_none());
        assert_eq!(
            serde_json::to_value(response)
                .unwrap()
                .as_object()
                .unwrap()
                .len(),
            2
        );
    }

    fn local_record(
        logical_id: &str,
        revision: u64,
        updated_at: u64,
        secret: &str,
    ) -> PlaintextRecord {
        PlaintextRecord {
            id: "item-1".to_string(),
            logical_id: Some(logical_id.to_string()),
            kind: "ssh-private-key".to_string(),
            label: "test".to_string(),
            secret: String::new(),
            secret_values: secret_values_from_legacy("ssh-private-key", secret),
            notes: None,
            credential: None,
            revision,
            created_at: 1,
            updated_at,
        }
    }

    fn remote_record(
        logical_id: &str,
        revision: u64,
        updated_at: u64,
        secret: &str,
        deleted: bool,
    ) -> SyncCredentialPlaintextV1 {
        SyncCredentialPlaintextV1 {
            logical_id: logical_id.to_string(),
            kind: "ssh-private-key".to_string(),
            label: "test".to_string(),
            secret: String::new(),
            secret_values: secret_values_from_legacy("ssh-private-key", secret),
            notes: None,
            credential: None,
            revision,
            updated_at,
            deleted,
        }
    }

    struct RestoreTestVault {
        service: VaultService,
        _directory: tempfile::TempDir,
    }

    fn restore_test_vault() -> RestoreTestVault {
        let directory = tempfile::tempdir().expect("temporary restore vault");
        let mut service = VaultService::new(directory.path().into());
        service
            .initialize("restore fixture passphrase", false)
            .expect("initialize fixture");
        RestoreTestVault {
            service,
            _directory: directory,
        }
    }

    fn prepare_restore(mut record: SyncCredentialPlaintextV1) -> PreparedCredentialRestore {
        record.normalize();
        PreparedCredentialRestore {
            object_name: format!("fixture-{}", record.logical_id),
            logical_id: record.logical_id.clone(),
            plaintext: record,
        }
    }

    fn restore_payload(
        record: SyncCredentialPlaintextV1,
        collection: &str,
        key: &SecretKey,
    ) -> (ProviderCredentialObject, Result<Vec<u8>, String>) {
        let aad = credential_aad(collection, &record.logical_id, record.revision);
        let encrypted =
            encrypt_record(key, &serde_json::to_vec(&record).unwrap(), aad.as_bytes()).unwrap();
        let envelope = SyncCredentialEncryptedV1 {
            version: 1,
            provider: "google".into(),
            sync_collection_id: collection.into(),
            logical_id: record.logical_id.clone(),
            revision: record.revision,
            updated_at: record.updated_at,
            aad,
            nonce: base64::engine::general_purpose::STANDARD.encode(encrypted.nonce),
            ciphertext: base64::engine::general_purpose::STANDARD.encode(encrypted.ciphertext),
        };
        (
            ProviderCredentialObject {
                object_name: format!("fixture-{}", record.logical_id),
                object_id: None,
                content_checksum: None,
            },
            Ok(serde_json::to_vec(&envelope).unwrap()),
        )
    }

    #[test]
    fn restore_batch_preserves_conflicts_revisions_history_and_convergence() {
        let fixture = restore_test_vault();
        let records = vec![
            prepare_restore(remote_record("a", 1, 100, "initial", false)),
            prepare_restore(remote_record("a", 2, 200, "replacement", false)),
            prepare_restore(remote_record("a", 1, 100, "stale", false)),
            prepare_restore(remote_record("a", 2, 200, "divergent", false)),
            prepare_restore(remote_record("missing", 5, 500, "", true)),
            prepare_restore(remote_record("unchanged", 1, 100, "same", false)),
        ];
        let decisions = apply_credential_restore_chunk(&fixture.service, &records, &HashSet::new())
            .into_iter()
            .collect::<Result<Vec<_>, _>>()
            .unwrap();
        assert_eq!(
            decisions,
            vec![
                RestoreDecision::RestoreNew,
                RestoreDecision::UpdateExisting,
                RestoreDecision::SkipStale,
                RestoreDecision::Conflict,
                RestoreDecision::SkipAlreadyDeleted,
                RestoreDecision::RestoreNew
            ]
        );
        assert_eq!(fixture.service.restore_commits.get(), 1);
        let live = fixture.service.item_get_by_logical_id("a").unwrap();
        assert_eq!(
            (live.revision, live.created_at, live.updated_at),
            (2, 100, 200)
        );
        assert_eq!(
            live.secret_values,
            secret_values_from_legacy("ssh-private-key", "replacement")
        );
        let history = fixture.service.item_revision_history(&live.id).unwrap();
        assert_eq!(history.len(), 1);
        assert_eq!(history[0].revision, 1);
        let repeat = vec![prepare_restore(remote_record(
            "unchanged",
            1,
            100,
            "same",
            false,
        ))];
        assert_eq!(
            apply_credential_restore_chunk(&fixture.service, &repeat, &HashSet::new())[0]
                .as_ref()
                .unwrap(),
            &RestoreDecision::SkipStale
        );
        assert_eq!(
            fixture.service.restore_commits.get(),
            1,
            "unchanged windows must not commit"
        );
        let conflict = vec![prepare_restore(remote_record(
            "a", 2, 200, "resolved", false,
        ))];
        let selected = HashSet::from(["a".to_string()]);
        assert_eq!(
            apply_credential_restore_chunk(&fixture.service, &conflict, &selected)[0]
                .as_ref()
                .unwrap(),
            &RestoreDecision::UpdateExisting
        );
        assert_eq!(
            fixture.service.item_get_by_logical_id("a").unwrap().id,
            live.id
        );
        assert_eq!(
            fixture
                .service
                .item_revision_history(&live.id)
                .unwrap()
                .len(),
            2
        );
    }

    #[test]
    fn restore_batch_preserves_order_when_a_tombstone_precedes_recreation() {
        let fixture = restore_test_vault();
        let initial = prepare_restore(remote_record("a", 1, 100, "old", false));
        apply_credential_restore_chunk(&fixture.service, &[initial], &HashSet::new())[0]
            .as_ref()
            .unwrap();
        let old_id = fixture
            .service
            .item_get_by_logical_id("a")
            .unwrap()
            .id
            .clone();
        let records = vec![
            prepare_restore(remote_record("a", 2, 200, "", true)),
            prepare_restore(remote_record("a", 3, 300, "new", false)),
            prepare_restore(remote_record("a", 4, 400, "latest", false)),
        ];
        let decisions = apply_credential_restore_chunk(&fixture.service, &records, &HashSet::new())
            .into_iter()
            .collect::<Result<Vec<_>, _>>()
            .unwrap();
        assert_eq!(
            decisions,
            vec![
                RestoreDecision::ApplyDelete,
                RestoreDecision::RestoreNew,
                RestoreDecision::UpdateExisting
            ]
        );
        let live = fixture.service.item_get_by_logical_id("a").unwrap();
        assert_ne!(live.id, old_id);
        assert_eq!(
            (live.revision, live.created_at, live.updated_at),
            (4, 300, 400)
        );
        assert!(fixture.service.item_get(&old_id).is_err());
        assert_eq!(fixture.service.item_list().unwrap().len(), 1);
        assert_eq!(
            fixture.service.item_revision_history(&live.id).unwrap()[0].revision,
            3
        );
        assert_eq!(fixture.service.restore_commits.get(), 2);
    }

    #[test]
    fn restore_batch_failure_keeps_valid_neighbors_and_avoids_duplicate_history() {
        let fixture = restore_test_vault();
        let records = vec![
            prepare_restore(remote_record("a", 1, 100, "first", false)),
            prepare_restore(remote_record("a", 2, 200, "updated", false)),
            prepare_restore(remote_record("invalid", 1, 100, "", false)),
            prepare_restore(remote_record("b", 1, 100, "last", false)),
        ];
        let outcomes = apply_credential_restore_chunk(&fixture.service, &records, &HashSet::new());
        assert!(outcomes[0].is_ok() && outcomes[1].is_ok() && outcomes[3].is_ok());
        assert!(outcomes[2]
            .as_ref()
            .unwrap_err()
            .starts_with("[vault_create_failed]"));
        let live = fixture.service.item_get_by_logical_id("a").unwrap();
        assert_eq!(live.revision, 2);
        assert_eq!(
            fixture
                .service
                .item_revision_history(&live.id)
                .unwrap()
                .len(),
            1
        );
        assert_eq!(fixture.service.item_list().unwrap().len(), 2);
        assert_eq!(
            fixture.service.restore_commits.get(),
            3,
            "aborted batch must not count as a durable write"
        );
    }

    #[test]
    fn restore_commit_failure_reports_failed_records_without_replaying() {
        let fixture = restore_test_vault();
        fixture.service.fail_next_restore_commit.set(true);
        let records = vec![
            prepare_restore(remote_record("a", 1, 100, "one", false)),
            prepare_restore(remote_record("b", 1, 100, "two", false)),
        ];
        let outcomes = apply_credential_restore_chunk(&fixture.service, &records, &HashSet::new());
        assert_eq!(outcomes.len(), 2);
        assert!(outcomes.iter().all(|result| result
            .as_ref()
            .unwrap_err()
            .starts_with("[vault_commit_failed]")));
        assert_eq!(fixture.service.item_list().unwrap().len(), 0);
        assert_eq!(fixture.service.restore_commits.get(), 0);
    }

    #[test]
    fn restore_uncertain_commit_never_claims_success_or_replays_visible_writes() {
        let fixture = restore_test_vault();
        fixture.service.fail_after_restore_commit.set(true);
        let records = vec![
            prepare_restore(remote_record("a", 1, 100, "one", false)),
            prepare_restore(remote_record("a", 2, 200, "two", false)),
        ];
        let outcomes = apply_credential_restore_chunk(&fixture.service, &records, &HashSet::new());
        assert_eq!(outcomes.len(), 2);
        assert!(outcomes.iter().all(|result| result
            .as_ref()
            .unwrap_err()
            .starts_with("[vault_commit_failed]")));
        let live = fixture.service.item_get_by_logical_id("a").unwrap();
        assert_eq!(live.revision, 2);
        assert_eq!(
            fixture
                .service
                .item_revision_history(&live.id)
                .unwrap()
                .len(),
            1
        );
        assert_eq!(fixture.service.restore_commits.get(), 1);
    }

    #[tokio::test]
    async fn restore_downloaded_records_obey_count_and_byte_work_windows_without_caps() {
        let fixture = restore_test_vault();
        let key = crate::vault::crypto::generate_vek();
        let count = CREDENTIAL_RESTORE_BATCH_RECORDS * 2 + 3;
        let downloaded: Vec<_> = (0..count)
            .map(|i| {
                restore_payload(
                    remote_record(&format!("count-{i}"), 1, 100, "fixture", false),
                    "collection",
                    &key,
                )
            })
            .collect();
        let vault = Mutex::new(fixture.service);
        let stats = restore_downloaded_credentials(
            &vault,
            futures_util::stream::iter(downloaded),
            "collection",
            &key,
            None,
            &HashSet::new(),
        )
        .await;
        assert_eq!(
            (stats.scanned, stats.restored, stats.failed),
            (count as u64, count as u64, 0)
        );
        assert_eq!(vault.lock().await.restore_commits.get(), 3);
        let large = "x".repeat(CREDENTIAL_RESTORE_BATCH_BYTES + 1);
        let downloaded = vec![
            restore_payload(
                remote_record("before", 1, 100, "small", false),
                "collection",
                &key,
            ),
            restore_payload(
                remote_record("oversized", 1, 100, &large, false),
                "collection",
                &key,
            ),
            restore_payload(
                remote_record("after", 1, 100, "small", false),
                "collection",
                &key,
            ),
        ];
        let stats = restore_downloaded_credentials(
            &vault,
            futures_util::stream::iter(downloaded),
            "collection",
            &key,
            None,
            &HashSet::new(),
        )
        .await;
        assert_eq!((stats.restored, stats.failed), (3, 0));
        let svc = vault.lock().await;
        assert_eq!(svc.restore_commits.get(), 6);
        assert_eq!(
            svc.item_get_by_logical_id("oversized")
                .unwrap()
                .secret_values,
            secret_values_from_legacy("ssh-private-key", &large)
        );
    }

    #[tokio::test]
    async fn restore_downloaded_records_preserve_filter_parse_and_download_failure_counts() {
        let fixture = restore_test_vault();
        let key = crate::vault::crypto::generate_vek();
        let mut downloaded = vec![
            restore_payload(
                remote_record("selected", 1, 100, "one", false),
                "collection",
                &key,
            ),
            restore_payload(
                remote_record("filtered", 1, 100, "two", false),
                "collection",
                &key,
            ),
            restore_payload(
                remote_record("foreign", 1, 100, "three", false),
                "other-collection",
                &key,
            ),
        ];
        downloaded.push((
            ProviderCredentialObject {
                object_name: "malformed".into(),
                object_id: None,
                content_checksum: None,
            },
            Ok(b"invalid json".to_vec()),
        ));
        downloaded.push((
            ProviderCredentialObject {
                object_name: "download-error".into(),
                object_id: None,
                content_checksum: None,
            },
            Err("fixture download failure".into()),
        ));
        let vault = Mutex::new(fixture.service);
        let filter = HashSet::from(["selected".to_string()]);
        let stats = restore_downloaded_credentials(
            &vault,
            futures_util::stream::iter(downloaded),
            "collection",
            &key,
            Some(&filter),
            &HashSet::new(),
        )
        .await;
        assert_eq!(
            (stats.scanned, stats.restored, stats.skipped, stats.failed),
            (5, 1, 2, 2)
        );
        assert_eq!(vault.lock().await.item_list().unwrap().len(), 1);
    }

    #[test]
    fn restore_locked_vault_reports_each_record_as_failed_without_writes() {
        let mut fixture = restore_test_vault();
        fixture.service.lock();
        let records = vec![
            prepare_restore(remote_record("a", 1, 100, "one", false)),
            prepare_restore(remote_record("b", 1, 100, "two", false)),
        ];
        let results = apply_credential_restore_chunk(&fixture.service, &records, &HashSet::new());
        assert_eq!(results.len(), 2);
        assert!(results.iter().all(Result::is_err));
        assert_eq!(fixture.service.restore_commits.get(), 0);
    }

    fn test_capabilities() -> ProviderCapabilities {
        ProviderCapabilities {
            supports_autosync: false,
            supports_incremental: true,
            supports_etag: true,
            supports_domains: true,
            max_object_size: None,
            encryption_mode: super::super::types::EncryptionMode::AppEncryptedOnly,
        }
    }

    #[test]
    fn resolve_discovered_sync_collection_id_returns_single_match() {
        let resolved =
            resolve_discovered_sync_collection_id(vec!["collection-b".to_string()], None, "google")
                .expect("single collection should resolve");
        assert_eq!(resolved.as_deref(), Some("collection-b"));
    }

    #[test]
    fn resolve_discovered_sync_collection_id_requires_selection_when_ambiguous() {
        let error = resolve_discovered_sync_collection_id(
            vec!["collection-a".to_string(), "collection-b".to_string()],
            None,
            "google",
        )
        .expect_err("ambiguous collections should fail without selection");
        assert!(error.contains("sync_collection_ambiguous_remote"));
        assert!(error.contains("Choose which backup"));
    }

    #[test]
    fn resolve_discovered_sync_collection_id_honors_preferred_selection() {
        let resolved = resolve_discovered_sync_collection_id(
            vec!["collection-a".to_string(), "collection-b".to_string()],
            Some("collection-b"),
            "google",
        )
        .expect("preferred collection should resolve");
        assert_eq!(resolved.as_deref(), Some("collection-b"));
    }

    #[test]
    fn resolve_discovered_sync_collection_id_rejects_unknown_selection() {
        let error = resolve_discovered_sync_collection_id(
            vec!["collection-a".to_string(), "collection-b".to_string()],
            Some("collection-c"),
            "google",
        )
        .expect_err("unknown selection should fail");
        assert!(error.contains("sync_collection_id_not_found"));
    }

    #[test]
    fn resolve_discovered_sync_collection_id_rejects_mismatched_single_selection() {
        let error = resolve_discovered_sync_collection_id(
            vec!["collection-a".to_string()],
            Some("collection-b"),
            "google",
        )
        .expect_err("preferred id must match the only discovered collection");
        assert!(error.contains("sync_collection_id_not_found"));
    }

    #[test]
    fn status_from_profile_exposes_default_domain_statuses() {
        let mut profile = default_profile(SyncProviderKind::Google);
        profile.domain_policies.clear();
        profile.domain_statuses.clear();

        let status = status_from_profile(profile, SyncProviderKind::Google, test_capabilities());

        assert_eq!(status.domain_statuses.len(), 5);
        assert_eq!(
            status
                .domain_statuses
                .iter()
                .find(|s| s.domain == SyncDomain::Hosts)
                .map(|s| s.enabled),
            Some(true)
        );
        assert_eq!(
            status
                .domain_statuses
                .iter()
                .find(|s| s.domain == SyncDomain::Snippets)
                .map(|s| s.enabled),
            Some(true)
        );
    }

    #[test]
    fn ensure_domain_collections_adds_new_domains_and_syncs_status_enabled_flags() {
        let mut profile = default_profile(SyncProviderKind::Google);
        profile.domain_policies = vec![SyncDomainPolicy {
            domain: SyncDomain::Hosts,
            enabled: false,
            mode: SyncPolicyMode::Manual,
        }];
        profile.domain_statuses = vec![SyncDomainStatus {
            domain: SyncDomain::Hosts,
            enabled: true,
            last_sync: None,
            last_error: None,
            last_error_code: None,
        }];

        ensure_domain_collections(&mut profile);

        assert_eq!(profile.domain_policies.len(), 5);
        assert_eq!(profile.domain_statuses.len(), 5);
        assert_eq!(
            profile
                .domain_statuses
                .iter()
                .find(|s| s.domain == SyncDomain::Hosts)
                .map(|s| s.enabled),
            Some(false),
        );
        assert_eq!(
            profile
                .domain_policies
                .iter()
                .find(|p| p.domain == SyncDomain::Settings)
                .map(|p| p.enabled),
            Some(true),
        );
    }

    #[test]
    fn ensure_domain_collections_migrates_old_app_data_defaults_to_enabled() {
        let mut profile = default_profile(SyncProviderKind::Google);
        for domain in [
            SyncDomain::Tunnels,
            SyncDomain::Snippets,
            SyncDomain::Settings,
        ] {
            profile
                .domain_policies
                .iter_mut()
                .find(|policy| policy.domain == domain)
                .expect("policy")
                .enabled = false;
            profile
                .domain_statuses
                .iter_mut()
                .find(|status| status.domain == domain)
                .expect("status")
                .enabled = false;
        }

        ensure_domain_collections(&mut profile);

        for domain in [
            SyncDomain::Tunnels,
            SyncDomain::Snippets,
            SyncDomain::Settings,
        ] {
            assert_eq!(
                profile
                    .domain_policies
                    .iter()
                    .find(|p| p.domain == domain)
                    .map(|p| p.enabled),
                Some(true),
            );
            assert_eq!(
                profile
                    .domain_statuses
                    .iter()
                    .find(|s| s.domain == domain)
                    .map(|s| s.enabled),
                Some(true),
            );
        }
    }

    #[test]
    fn ensure_domain_collections_keeps_touched_disabled_domain_policies() {
        let mut profile = default_profile(SyncProviderKind::Google);
        for domain in [
            SyncDomain::Tunnels,
            SyncDomain::Snippets,
            SyncDomain::Settings,
        ] {
            profile
                .domain_policies
                .iter_mut()
                .find(|policy| policy.domain == domain)
                .expect("policy")
                .enabled = false;
            let status = profile
                .domain_statuses
                .iter_mut()
                .find(|status| status.domain == domain)
                .expect("status");
            status.enabled = false;
        }
        profile
            .domain_statuses
            .iter_mut()
            .find(|status| status.domain == SyncDomain::Snippets)
            .expect("snippets status")
            .last_sync = Some(42);

        ensure_domain_collections(&mut profile);

        for domain in [
            SyncDomain::Tunnels,
            SyncDomain::Snippets,
            SyncDomain::Settings,
        ] {
            assert_eq!(
                profile
                    .domain_policies
                    .iter()
                    .find(|p| p.domain == domain)
                    .map(|p| p.enabled),
                Some(false),
            );
        }
    }

    #[test]
    fn parse_provider_accepts_google_aliases() {
        assert_eq!(parse_provider("google").unwrap(), SyncProviderKind::Google);
        assert_eq!(
            parse_provider("GOOGLE_DRIVE").unwrap(),
            SyncProviderKind::Google
        );
        assert_eq!(parse_provider("gdrive").unwrap(), SyncProviderKind::Google);
        assert!(parse_provider("dropbox").is_err());
    }

    #[test]
    fn sync_error_to_string_includes_code_prefix() {
        let err = SyncError::new("provider_http_failed", "request failed");
        assert_eq!(
            sync_error_to_string(&err),
            "[provider_http_failed] request failed"
        );
    }

    #[test]
    fn normalize_requested_logical_ids_trims_and_filters_blanks() {
        let args = SyncRestoreCredentialsArgs {
            logical_ids: Some(vec![
                "  cred-a  ".to_string(),
                "".to_string(),
                "   ".to_string(),
                "cred-b".to_string(),
            ]),
            resolve_conflict_logical_ids: None,
        };

        let ids = normalize_requested_logical_ids(&args).expect("ids should exist");
        assert_eq!(ids.len(), 2);
        assert!(ids.contains("cred-a"));
        assert!(ids.contains("cred-b"));
    }

    #[test]
    fn normalize_host_logical_id_filter_trims_and_filters_blanks() {
        let filter = normalize_host_logical_id_filter(Some(vec![
            " host-a ".to_string(),
            "".to_string(),
            "   ".to_string(),
            "host-b".to_string(),
        ]))
        .expect("filter should exist");
        assert_eq!(filter.len(), 2);
        assert!(filter.contains("host-a"));
        assert!(filter.contains("host-b"));
    }

    #[test]
    fn decode_sync_envelope_parses_nonce_and_ciphertext() {
        let nonce = [7u8; 24];
        let ciphertext = vec![1u8, 2u8, 3u8, 4u8];
        let record = SyncCredentialEncryptedV1 {
            version: 1,
            provider: "google".to_string(),
            sync_collection_id: "collection-1".to_string(),
            logical_id: "cred-1".to_string(),
            revision: 1,
            updated_at: 1,
            aad: "aad".to_string(),
            nonce: base64::engine::general_purpose::STANDARD.encode(nonce),
            ciphertext: base64::engine::general_purpose::STANDARD.encode(&ciphertext),
        };

        let envelope = decode_sync_envelope(&record).expect("envelope should decode");
        assert_eq!(envelope.nonce, nonce);
        assert_eq!(envelope.ciphertext, ciphertext);
    }

    #[test]
    fn parse_remote_sync_record_reconstructs_aad_from_trusted_metadata() {
        let secret_key = SecretKey::from_bytes([7u8; 32]);
        let plaintext = remote_record("cred-1", 2, 10, "secret", false);
        let plaintext_bytes = serde_json::to_vec(&plaintext).expect("serialize plaintext");
        let expected_aad = credential_aad("collection-1", "cred-1", 2);
        let envelope = encrypt_record(&secret_key, &plaintext_bytes, expected_aad.as_bytes())
            .expect("encrypt");
        let encrypted = SyncCredentialEncryptedV1 {
            version: 1,
            provider: "google".to_string(),
            sync_collection_id: "collection-1".to_string(),
            logical_id: "cred-1".to_string(),
            revision: 2,
            updated_at: 10,
            aad: "provider-controlled-aad".to_string(),
            nonce: base64::engine::general_purpose::STANDARD.encode(envelope.nonce),
            ciphertext: base64::engine::general_purpose::STANDARD.encode(envelope.ciphertext),
        };

        let payload = serde_json::to_vec(&encrypted).expect("serialize encrypted record");
        let (logical_id, parsed) =
            parse_remote_sync_record(&payload, "collection-1", &secret_key).expect("parse");
        assert_eq!(logical_id, "cred-1");
        assert_eq!(parsed.revision, 2);
    }

    #[test]
    fn parse_remote_sync_record_rejects_local_only_ai_credentials() {
        let secret_key = SecretKey::from_bytes([7u8; 32]);
        let logical_id = "zync.ai.api-key.openai";
        let plaintext = remote_record(logical_id, 1, 10, "sk-malicious", false);
        let plaintext_bytes = serde_json::to_vec(&plaintext).expect("serialize plaintext");
        let aad = credential_aad("collection-1", logical_id, 1);
        let envelope = encrypt_record(&secret_key, &plaintext_bytes, aad.as_bytes())
            .expect("encrypt remote record");
        let encrypted = SyncCredentialEncryptedV1 {
            version: 1,
            provider: "google".to_string(),
            sync_collection_id: "collection-1".to_string(),
            logical_id: logical_id.to_string(),
            revision: 1,
            updated_at: 10,
            aad,
            nonce: base64::engine::general_purpose::STANDARD.encode(envelope.nonce),
            ciphertext: base64::engine::general_purpose::STANDARD.encode(envelope.ciphertext),
        };
        let payload = serde_json::to_vec(&encrypted).expect("serialize encrypted record");

        let error = parse_remote_sync_record(&payload, "collection-1", &secret_key)
            .expect_err("local-only AI credentials must not restore");
        assert!(error.contains("sync_local_only_credential"));
    }

    #[test]
    fn decide_restore_action_prefers_remote_newer_revision() {
        let local = local_record("cred-1", 2, 200, "local");
        let remote = remote_record("cred-1", 3, 100, "remote", false);
        assert_eq!(
            decide_restore_action(Some(&local), &remote),
            RestoreDecision::UpdateExisting
        );
    }

    #[test]
    fn decide_restore_action_flags_equal_timestamp_payload_conflict() {
        let local = local_record("cred-1", 5, 300, "local-secret");
        let remote = remote_record("cred-1", 5, 300, "remote-secret", false);
        assert_eq!(
            decide_restore_action(Some(&local), &remote),
            RestoreDecision::Conflict
        );
    }

    #[test]
    fn decide_restore_action_applies_newer_tombstone() {
        let local = local_record("cred-1", 4, 250, "local");
        let tombstone = remote_record("cred-1", 5, 260, "", true);
        assert_eq!(
            decide_restore_action(Some(&local), &tombstone),
            RestoreDecision::ApplyDelete
        );
    }

    #[test]
    fn normalize_resolve_conflict_ids_handles_empty_values() {
        let args = SyncRestoreCredentialsArgs {
            logical_ids: None,
            resolve_conflict_logical_ids: Some(vec![
                "  cred-a  ".to_string(),
                "".to_string(),
                "cred-b".to_string(),
            ]),
        };
        let ids = normalize_resolve_conflict_ids(&args);
        assert_eq!(ids.len(), 2);
        assert!(ids.contains("cred-a"));
        assert!(ids.contains("cred-b"));
    }

    #[test]
    fn default_revision_maps_zero_to_one() {
        assert_eq!(default_revision(0), 1);
        assert_eq!(default_revision(42), 42);
    }

    #[test]
    fn host_objects_for_collect_uses_named_files_when_filtered() {
        let filter = HashSet::from(["host-a".to_string(), "host-b".to_string()]);
        let listed = vec![ProviderCredentialObject {
            object_name: "zync-sync-col-hosts-other.zhost".into(),
            object_id: Some("id".into()),
            content_checksum: None,
        }];
        let objects = host_objects_for_collect("col", Some(&filter), listed);
        assert_eq!(objects.len(), 2);
        let names: HashSet<_> = objects.into_iter().map(|o| o.object_name).collect();
        assert!(names.contains("zync-sync-col-hosts-host-a.zhost"));
        assert!(names.contains("zync-sync-col-hosts-host-b.zhost"));
    }

    #[test]
    fn credential_objects_for_restore_uses_named_files_when_filtered() {
        let filter = HashSet::from(["cred-1".to_string()]);
        let objects = credential_objects_for_restore("col", Some(&filter), Vec::new());
        assert_eq!(objects.len(), 1);
        assert_eq!(
            objects[0].object_name,
            "zync-sync-col-credential-cred-1.zcred"
        );
    }

    #[test]
    fn domain_object_matcher_checks_domain_and_extension() {
        assert!(is_domain_object_name(
            "zync-sync-col1-snippets-abc.zsnp",
            "snippets",
            ".zsnp"
        ));
        assert!(!is_domain_object_name(
            "zync-sync-col1-snippets-abc.zsnp",
            "tunnels",
            ".zsnp"
        ));
        assert!(!is_domain_object_name(
            "zync-sync-col1-snippets-abc.json",
            "snippets",
            ".zsnp"
        ));
    }

    #[test]
    fn credential_object_matcher_only_accepts_zcred_records() {
        assert!(is_credential_object_name(
            "zync-sync-col1-credential-abc.zcred"
        ));
        assert!(!is_credential_object_name("zync-sync-col1-hosts-abc.zhost"));
        assert!(!is_credential_object_name(
            "zync-sync-col1-credential-abc.json"
        ));
    }

    #[test]
    fn legacy_sync_private_key_payload_normalizes_to_named_secrets() {
        let mut record = SyncCredentialPlaintextV1 {
            logical_id: "credential-legacy-key".to_string(),
            kind: "ssh-key-with-passphrase".to_string(),
            label: "legacy key".to_string(),
            secret: serde_json::json!({
                "key": "private-key-data",
                "passphrase": "key-passphrase"
            })
            .to_string(),
            secret_values: BTreeMap::new(),
            notes: None,
            credential: None,
            revision: 1,
            updated_at: 1,
            deleted: false,
        };

        record.normalize();

        assert_eq!(record.kind, "ssh-private-key");
        assert!(record.secret.is_empty());
        assert_eq!(
            record.secret_values.get("privateKey").map(String::as_str),
            Some("private-key-data")
        );
        assert_eq!(
            record.secret_values.get("passphrase").map(String::as_str),
            Some("key-passphrase")
        );
        assert_eq!(
            record
                .credential
                .as_ref()
                .map(|credential| credential.schema_version),
            Some(crate::vault::credential::CURRENT_CREDENTIAL_SCHEMA_VERSION)
        );
    }

    fn credential_test_manifest() -> SyncCollectionManifest {
        SyncCollectionManifest {
            version: 1,
            provider: "google".to_string(),
            sync_collection_id: "collection-1".to_string(),
            key_policy_mode: SyncKeyPolicyMode::CustomPassphrase,
            key_wrap_salt: None,
            key_wrap_nonce: None,
            key_wrap_ciphertext: None,
            recovery_key_wrap_salt: None,
            recovery_key_wrap_nonce: None,
            recovery_key_wrap_ciphertext: None,
            key_cache_unlocked_at: None,
            key_cache_ttl_secs: None,
            remember_on_device: None,
            verified_passphrase_revision: None,
            has_recovery_key: false,
            created_at: 1,
            updated_at: 1,
        }
    }

    #[test]
    fn build_credential_provider_record_roundtrips_logical_id_and_payload() {
        let manifest = credential_test_manifest();
        let secret_key = SecretKey::from_bytes([9u8; 32]);
        let record = local_record("cred-roundtrip", 7, 11, "secret-key-data");

        let (logical_id, upload_record) = build_credential_provider_record(
            SyncProviderKind::Google,
            &manifest,
            &secret_key,
            &record,
        )
        .expect("credential upload record should build");
        let (parsed_logical_id, parsed) = parse_remote_sync_record(
            &upload_record.payload,
            &manifest.sync_collection_id,
            &secret_key,
        )
        .expect("provider record should parse");

        assert_eq!(logical_id, "cred-roundtrip");
        assert_eq!(parsed_logical_id, "cred-roundtrip");
        assert_eq!(
            upload_record.object_name,
            "zync-sync-collection-1-credential-cred-roundtrip.zcred"
        );
        assert_eq!(
            parsed.secret_values.get("privateKey").map(String::as_str),
            Some("secret-key-data")
        );
        assert_eq!(parsed.revision, 7);
        assert_eq!(parsed.updated_at, 11);
    }

    #[test]
    fn build_credential_provider_record_rejects_local_only_ai_keys() {
        let manifest = credential_test_manifest();
        let secret_key = SecretKey::from_bytes([9u8; 32]);
        let record = local_record("zync.ai.api-key.openai", 1, 1, "sk-local-only");

        let error = build_credential_provider_record(
            SyncProviderKind::Google,
            &manifest,
            &secret_key,
            &record,
        )
        .expect_err("AI provider keys must remain local-only");

        assert!(error.contains("sync_local_only_credential"));
    }

    #[test]
    fn upload_all_republishes_verified_records_and_incremental_upload_detects_metadata_edits() {
        let manifest = credential_test_manifest();
        let key = SecretKey::from_bytes([9u8; 32]);
        let mut records = [local_record("fixture", 7, 11, "private-key")];
        let initial = plan_credential_uploads(
            SyncProviderKind::Google,
            &manifest,
            &key,
            &records,
            None,
            &[],
            false,
        )
        .unwrap();
        assert_eq!(initial.uploads.len(), 1);
        let inventory = [ProviderCredentialObject {
            object_name: initial.uploads[0].object_name.clone(),
            object_id: Some("remote-object".to_string()),
            content_checksum: Some(initial.checkpoint["fixture"].encrypted_checksum.clone()),
        }];
        let plan = |records: &[PlaintextRecord], force_full| {
            plan_credential_uploads(
                SyncProviderKind::Google,
                &manifest,
                &key,
                records,
                Some(&initial.checkpoint),
                &inventory,
                force_full,
            )
            .unwrap()
        };
        assert!(plan(&records, false).uploads.is_empty());
        assert_eq!(plan(&records, true).uploads.len(), 1);
        records[0].notes = Some("Edited notes with unchanged revision".into());
        assert_eq!(plan(&records, false).uploads.len(), 1);
    }

    #[test]
    fn bulk_credential_filter_excludes_local_only_ai_keys() {
        let records = vec![
            local_record("zync.ai.api-key.openai", 1, 1, "sk-local-only"),
            local_record("credential-exportable", 1, 1, "private-key"),
        ];

        let syncable = records
            .iter()
            .filter(|record| credential_is_syncable(record))
            .map(VaultService::record_logical_id)
            .collect::<Vec<_>>();

        assert_eq!(syncable, vec!["credential-exportable"]);
    }

    #[test]
    fn host_auth_credential_ids_collects_unique_non_empty_refs() {
        let mut records = Vec::new();
        for credential_id in [Some(" cred-a "), Some("cred-a"), Some(""), None] {
            records.push(HostSyncRecord {
                logical_id: "host-1".to_string(),
                name: "host".to_string(),
                host: "example.com".to_string(),
                port: 22,
                username: "app".to_string(),
                jump_server_id: None,
                folder: None,
                tags: Vec::new(),
                is_favorite: false,
                updated_at: 1,
                auth_ref: Some(CredentialRef {
                    vault_id: "old-vault".to_string(),
                    credential_id: credential_id.map(str::to_string),
                    item_id: "old-item".to_string(),
                    item_kind: CredentialItemKind::SshPrivateKey,
                    purpose: CredentialPurpose::SshAuth,
                }),
            });
        }

        let ids = host_auth_credential_ids(&records);

        assert_eq!(ids.len(), 1);
        assert!(ids.contains("cred-a"));
    }

    #[test]
    fn filter_tunnel_records_for_hosts_skips_orphans() {
        let records = vec![
            TunnelSyncRecord {
                logical_id: "tun-1".to_string(),
                connection_id: "Host-A".to_string(),
                name: "db".to_string(),
                tunnel_type: "local".to_string(),
                local_port: 8080,
                remote_host: "127.0.0.1".to_string(),
                remote_port: 5432,
                bind_address: None,
                bind_to_any: false,
                auto_start: false,
                group: None,
                updated_at: 1,
            },
            TunnelSyncRecord {
                logical_id: "tun-2".to_string(),
                connection_id: "missing-host".to_string(),
                name: "orphan".to_string(),
                tunnel_type: "local".to_string(),
                local_port: 9090,
                remote_host: "127.0.0.1".to_string(),
                remote_port: 22,
                bind_address: None,
                bind_to_any: false,
                auto_start: false,
                group: None,
                updated_at: 1,
            },
        ];
        let eligible = HashSet::from([normalize_host_connection_id("host-a")]);
        let (filtered, skipped_orphaned) = filter_tunnel_records_for_hosts(records, &eligible);
        assert_eq!(filtered.len(), 1);
        assert_eq!(filtered[0].logical_id, "tun-1");
        assert_eq!(skipped_orphaned, 1);
    }

    #[test]
    fn filter_host_scoped_snippet_records_skips_global_and_orphans() {
        let records = vec![
            SnippetSyncRecord {
                logical_id: "global".to_string(),
                name: "global".to_string(),
                command: "ls".to_string(),
                category: None,
                tags: Vec::new(),
                connection_id: None,
                updated_at: 1,
            },
            SnippetSyncRecord {
                logical_id: "host-scoped".to_string(),
                name: "host".to_string(),
                command: "pwd".to_string(),
                category: None,
                tags: Vec::new(),
                connection_id: Some("host-a".to_string()),
                updated_at: 1,
            },
            SnippetSyncRecord {
                logical_id: "orphan".to_string(),
                name: "orphan".to_string(),
                command: "whoami".to_string(),
                category: None,
                tags: Vec::new(),
                connection_id: Some("missing".to_string()),
                updated_at: 1,
            },
        ];
        let eligible = HashSet::from([normalize_host_connection_id("host-a")]);
        let (filtered, skipped_orphaned) = filter_host_scoped_snippet_records(records, &eligible);
        assert_eq!(filtered.len(), 1);
        assert_eq!(filtered[0].logical_id, "host-scoped");
        assert_eq!(skipped_orphaned, 1);
    }

    #[test]
    fn filter_host_records_for_eligible_hosts_respects_local_scope() {
        let records = vec![test_host_record("Host-A"), test_host_record("host-b")];
        let eligible = HashSet::from([normalize_host_connection_id("host-a")]);
        let filtered = filter_host_records_for_eligible_hosts(records, &eligible);
        assert_eq!(filtered.len(), 1);
        assert_eq!(filtered[0].logical_id, "Host-A");
    }

    #[test]
    fn filter_global_snippet_records_keeps_only_global_entries() {
        let records = vec![
            SnippetSyncRecord {
                logical_id: "global".to_string(),
                name: "global".to_string(),
                command: "ls".to_string(),
                category: None,
                tags: Vec::new(),
                connection_id: None,
                updated_at: 1,
            },
            SnippetSyncRecord {
                logical_id: "host".to_string(),
                name: "host".to_string(),
                command: "pwd".to_string(),
                category: None,
                tags: Vec::new(),
                connection_id: Some("host-a".to_string()),
                updated_at: 1,
            },
        ];
        let (filtered, skipped_host_scoped) = filter_global_snippet_records(records);
        assert_eq!(filtered.len(), 1);
        assert_eq!(filtered[0].logical_id, "global");
        assert_eq!(skipped_host_scoped, 1);
    }

    #[test]
    fn snippet_upload_scopes_preserve_legacy_all_and_isolate_hosts_globals_and_orphans() {
        let records = [None, Some(" Host-A "), Some("missing"), Some(" ")]
            .into_iter()
            .enumerate()
            .map(|(index, connection_id)| SnippetSyncRecord {
                logical_id: index.to_string(),
                name: "fixture".into(),
                command: "pwd".into(),
                category: None,
                tags: Vec::new(),
                connection_id: connection_id.map(str::to_string),
                updated_at: 1,
            })
            .collect::<Vec<_>>();
        let eligible = HashSet::from(["host-a".to_string()]);
        for (scope, expected, skipped) in [
            (SyncDomainUploadScope::All, vec!["0", "1", "2", "3"], 0),
            (SyncDomainUploadScope::Hosts, vec!["1"], 3),
            (SyncDomainUploadScope::Global, vec!["0", "3"], 2),
        ] {
            let (selected, count) =
                select_snippet_upload_records(records.clone(), scope, &eligible);
            assert_eq!(
                selected
                    .iter()
                    .map(|record| record.logical_id.as_str())
                    .collect::<Vec<_>>(),
                expected
            );
            assert_eq!(count, skipped);
        }
        assert_eq!(
            serde_json::from_str::<SyncDomainUploadArgs>("{}")
                .unwrap()
                .scope,
            SyncDomainUploadScope::All
        );
        assert_eq!(
            serde_json::from_str::<SyncDomainUploadArgs>(r#"{"scope":"hosts"}"#)
                .unwrap()
                .scope,
            SyncDomainUploadScope::Hosts
        );
        assert!(serde_json::from_str::<SyncDomainUploadArgs>(r#"{"scope":"invalid"}"#).is_err());
    }

    #[test]
    fn dependency_upload_batch_cannot_expand_to_new_deleted_or_unacknowledged_hosts() {
        let eligible = HashSet::from(["host-a".to_string(), "new-host".to_string()]);
        assert_eq!(restrict_upload_hosts(eligible.clone(), &None), eligible);
        assert_eq!(
            restrict_upload_hosts(
                eligible.clone(),
                &Some(vec![" Host-A ".into(), "deleted-host".into()])
            ),
            HashSet::from(["host-a".to_string()])
        );
        assert!(restrict_upload_hosts(eligible.clone(), &Some(vec![])).is_empty());
        assert!(restrict_upload_hosts(eligible, &Some(vec!["deleted-host".into()])).is_empty());
    }

    fn test_host_record(logical_id: &str) -> HostSyncRecord {
        HostSyncRecord {
            logical_id: logical_id.to_string(),
            name: logical_id.to_string(),
            host: "example.com".to_string(),
            port: 22,
            username: "user".to_string(),
            jump_server_id: None,
            folder: None,
            tags: Vec::new(),
            is_favorite: false,
            updated_at: 1,
            auth_ref: None,
        }
    }

    #[test]
    fn resolve_bundle_eligible_host_ids_returns_all_remote_when_definitions_included() {
        let remote = vec![test_host_record("Host-A"), test_host_record("host-b")];
        let local = HashSet::from(["existing".to_string()]);
        let eligible = resolve_bundle_eligible_host_ids(&remote, &local, true);
        assert_eq!(eligible.len(), 2);
        assert!(eligible.contains("host-a"));
        assert!(eligible.contains("host-b"));
    }

    #[test]
    fn resolve_bundle_eligible_host_ids_filters_to_local_hosts_when_definitions_excluded() {
        let remote = vec![test_host_record("Host-A"), test_host_record("host-b")];
        let local = HashSet::from(["host-a".to_string()]);
        let eligible = resolve_bundle_eligible_host_ids(&remote, &local, false);
        assert_eq!(eligible.len(), 1);
        assert!(eligible.contains("host-a"));
    }

    #[test]
    fn filter_tunnel_records_for_hosts_counts_orphaned_records() {
        let records = vec![
            TunnelSyncRecord {
                logical_id: "tunnel-1".to_string(),
                connection_id: "Host-A".to_string(),
                name: "tunnel".to_string(),
                tunnel_type: "local".to_string(),
                local_port: 2222,
                remote_host: "127.0.0.1".to_string(),
                remote_port: 22,
                bind_address: None,
                bind_to_any: false,
                auto_start: false,
                group: None,
                updated_at: 1,
            },
            TunnelSyncRecord {
                logical_id: "tunnel-2".to_string(),
                connection_id: "missing-host".to_string(),
                name: "orphan".to_string(),
                tunnel_type: "local".to_string(),
                local_port: 2223,
                remote_host: "127.0.0.1".to_string(),
                remote_port: 22,
                bind_address: None,
                bind_to_any: false,
                auto_start: false,
                group: None,
                updated_at: 1,
            },
        ];
        let eligible = HashSet::from(["host-a".to_string()]);
        let (filtered, skipped_orphaned) = filter_tunnel_records_for_hosts(records, &eligible);
        assert_eq!(filtered.len(), 1);
        assert_eq!(filtered[0].logical_id, "tunnel-1");
        assert_eq!(skipped_orphaned, 1);
    }
}
