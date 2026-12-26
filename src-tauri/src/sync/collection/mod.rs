mod keyring;
mod lifecycle;
mod manifest;
mod security;
mod wrap;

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
    commit_key_wrap_change, lock_collection_on_device, prepare_passphrase_change,
    recovery_rotation_response, KeyWrapChange,
};
pub use wrap::apply_remote_key_wrap_to_manifest;
pub use wrap::{
    collection_key_wrap_object_name, has_recovery_key_slot, remote_key_wrap_from_manifest,
    RemoteCollectionKeyWrapV1,
};

#[cfg(test)]
mod security_tests;
#[cfg(test)]
mod tests;
