use super::super::types::{SyncCollectionManifest, SyncError, SyncProviderKind, SyncResult};
use std::path::{Path, PathBuf};

pub(super) const SYNC_COLLECTION_VERSION: u32 = 1;

/// Read-back state after an attempted replacement reports an error, without claiming durability.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ManifestPublication {
    Published,
    NotPublished,
    Unknown,
}

/// Preserve the write failure together with whether its attempted contents are visible on disk.
#[derive(Debug)]
pub struct ManifestWriteError {
    pub error: SyncError,
    pub publication: ManifestPublication,
}

/// Save while distinguishing a failed replacement from an error after the new manifest became visible.
pub fn save_manifest_checked(
    data_dir: &Path,
    manifest: &SyncCollectionManifest,
) -> Result<(), ManifestWriteError> {
    save_manifest_checked_using(data_dir, manifest, save_manifest)
}

/// Classify injected filesystem failures using the same preimage and read-back checks as production.
pub(super) fn save_manifest_checked_using<Save>(
    data_dir: &Path,
    manifest: &SyncCollectionManifest,
    save: Save,
) -> Result<(), ManifestWriteError>
where
    Save: FnOnce(&Path, &SyncCollectionManifest) -> SyncResult<()>,
{
    let path = provider_from_str(&manifest.provider)
        .ok()
        .map(|provider| manifest_path(data_dir, provider));
    let previous = path.as_deref().map(read_manifest_bytes);
    save(data_dir, manifest).map_err(|error| {
        let publication = match path.as_deref().map(read_manifest_bytes) {
            Some(Ok(Some(bytes))) => {
                let matches_attempt = serde_json::from_slice::<serde_json::Value>(&bytes)
                    .ok()
                    .zip(serde_json::to_value(manifest).ok())
                    .is_some_and(|(actual, expected)| actual == expected);
                if matches_attempt {
                    ManifestPublication::Published
                } else if matches!(&previous, Some(Ok(Some(old))) if old == &bytes) {
                    ManifestPublication::NotPublished
                } else {
                    ManifestPublication::Unknown
                }
            }
            Some(Ok(None)) if matches!(&previous, Some(Ok(None))) => {
                ManifestPublication::NotPublished
            }
            _ => ManifestPublication::Unknown,
        };
        ManifestWriteError { error, publication }
    })
}

/// Preserve an exact preimage so a missing or replaced old manifest is never called an unpublished failure.
fn read_manifest_bytes(path: &Path) -> std::io::Result<Option<Vec<u8>>> {
    match std::fs::read(path) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(error)
            if matches!(
                error.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            Ok(None)
        }
        Err(error) => Err(error),
    }
}

fn manifest_path(data_dir: &Path, provider: SyncProviderKind) -> PathBuf {
    data_dir.join(format!("sync-collection-{}.json", provider.as_str()))
}

pub fn load_manifest(
    data_dir: &Path,
    provider: SyncProviderKind,
) -> SyncResult<Option<SyncCollectionManifest>> {
    let path = manifest_path(data_dir, provider);
    if !path.exists() {
        return Ok(None);
    }

    let raw = std::fs::read_to_string(&path).map_err(|e| {
        SyncError::new(
            "sync_collection_read_failed",
            format!("Failed to read sync collection manifest: {e}"),
        )
    })?;

    let mut manifest = serde_json::from_str::<SyncCollectionManifest>(&raw).map_err(|e| {
        SyncError::new(
            "sync_collection_parse_failed",
            format!("Failed to parse sync collection manifest: {e}"),
        )
    })?;

    if manifest.version != SYNC_COLLECTION_VERSION {
        return Err(SyncError::new(
            "sync_collection_version_unsupported",
            format!(
                "Unsupported sync collection manifest version {} (expected {}).",
                manifest.version, SYNC_COLLECTION_VERSION
            ),
        ));
    }

    if manifest.provider.is_empty() {
        manifest.provider = provider.as_str().to_string();
    }

    Ok(Some(manifest))
}

pub fn save_manifest(data_dir: &Path, manifest: &SyncCollectionManifest) -> SyncResult<()> {
    std::fs::create_dir_all(data_dir).map_err(|e| {
        SyncError::new(
            "sync_collection_write_failed",
            format!("Failed to create sync collection dir: {e}"),
        )
    })?;

    let payload = serde_json::to_string_pretty(manifest).map_err(|e| {
        SyncError::new(
            "sync_collection_write_failed",
            format!("Failed to serialize sync collection manifest: {e}"),
        )
    })?;

    let final_path = manifest_path(data_dir, provider_from_str(&manifest.provider)?);
    crate::atomic_io::durable_replace(&final_path, payload.as_bytes()).map_err(|e| {
        SyncError::new(
            "sync_collection_write_failed",
            format!("Failed to write sync collection manifest: {e}"),
        )
    })
}

pub(super) fn provider_from_str(value: &str) -> SyncResult<SyncProviderKind> {
    SyncProviderKind::parse(value).ok_or_else(|| {
        SyncError::new(
            "sync_collection_invalid_provider",
            format!("Invalid provider in sync collection manifest: {value}"),
        )
    })
}
