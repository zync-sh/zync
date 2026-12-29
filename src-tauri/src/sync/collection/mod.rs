mod freshness;
mod keyring;
mod lifecycle;
mod manifest;
mod security;
mod wrap;

/// Serialize collection state, verification acknowledgements and provider credential replacement.
pub(crate) static COLLECTION_SECURITY_LOCK: tokio::sync::Mutex<()> =
    tokio::sync::Mutex::const_new(());

pub use freshness::{
    begin_collection_credential_change, invalidate_collection_verification,
    reconcile_verified_wrap, record_collection_verification, unlock_verified_collection,
    verify_collection_wrap,
};

pub use keyring::{
    clear_collection_key_cache, collection_key_cache_metadata_fresh,
    enforce_collection_key_cache_ttl, load_collection_key, SYNC_COLLECTION_KEY_CACHE_TTL_SECS,
};
pub use lifecycle::{
    regenerate_recovery_key, set_collection_key_cache_ttl, setup_manifest_with_remember,
    unlock_collection_key_with_passphrase, unlock_collection_key_with_recovery_key,
};
pub use manifest::{load_manifest, save_manifest, save_manifest_checked};
pub use security::{
    check_key_wrap_snapshot, clear_disconnected_collection_key_cache, commit_key_wrap_change,
    lock_collection_on_device, prepare_passphrase_change, reconcile_key_wrap_change,
    recovery_rotation_response, validate_collection_passphrase, KeyWrapChange,
};
pub use wrap::{
    collection_key_wrap_object_name, has_recovery_key_slot, parse_remote_collection_key_wrap,
    remote_key_wrap_from_manifest, RemoteCollectionKeyWrapV1,
};

#[cfg(test)]
mod security_tests;
#[cfg(test)]
mod tests;
