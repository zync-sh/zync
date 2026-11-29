//! Validated per-hop algorithm selections and the compiled catalog used by the editor.

use russh::{cipher, client::Config, compression, kex, keys, mac};
use serde::Serialize;
use std::collections::BTreeMap;

pub(crate) type Selection = BTreeMap<String, Vec<String>>;

#[derive(Serialize)]
pub(crate) struct Category {
    id: &'static str,
    label: &'static str,
    algorithms: Vec<String>,
    defaults: Vec<String>,
}

/// List only algorithms usable by this build, excluding unencrypted transport and KEX markers.
pub(crate) fn catalog() -> Vec<Category> {
    let defaults = Config::default().preferred;
    let mut categories = vec![
        Category {
            id: "kex",
            label: "Key exchange",
            algorithms: kex::ALL_KEX_ALGORITHMS
                .iter()
                .map(|a| a.as_ref().to_owned())
                .filter(|a: &String| !is_marker(a) && a != "none")
                .collect(),
            defaults: defaults
                .kex
                .iter()
                .map(|a| a.as_ref().to_owned())
                .filter(|a: &String| !is_marker(a))
                .collect(),
        },
        Category {
            id: "key",
            label: "Server host keys",
            algorithms: keys::key::ALL_KEY_TYPES
                .iter()
                .map(|a| a.as_str().to_owned())
                .collect(),
            defaults: defaults.key.iter().map(|a| a.as_str().to_owned()).collect(),
        },
        Category {
            id: "cipher",
            label: "Ciphers",
            algorithms: cipher::ALL_CIPHERS
                .iter()
                .map(|a| a.as_ref().to_owned())
                .filter(|a: &String| a != "none" && a != "clear")
                .collect(),
            defaults: defaults
                .cipher
                .iter()
                .map(|a| a.as_ref().to_owned())
                .collect(),
        },
        Category {
            id: "mac",
            label: "MACs",
            algorithms: mac::ALL_MAC_ALGORITHMS
                .iter()
                .map(|a| a.as_ref().to_owned())
                .filter(|a: &String| a != "none")
                .collect(),
            defaults: defaults.mac.iter().map(|a| a.as_ref().to_owned()).collect(),
        },
        Category {
            id: "compression",
            label: "Compression",
            algorithms: compression::ALL_COMPRESSION_ALGORITHMS
                .iter()
                .map(|a| a.as_ref().to_owned())
                .collect(),
            defaults: defaults
                .compression
                .iter()
                .map(|a| a.as_ref().to_owned())
                .collect(),
        },
    ];
    // Checkbox selection preserves this order, keeping backend defaults preferred.
    for category in &mut categories {
        category.algorithms.sort_by_key(|name| {
            category
                .defaults
                .iter()
                .position(|default| default == name)
                .unwrap_or(usize::MAX)
        });
    }
    categories
}

fn is_marker(name: &str) -> bool {
    name.starts_with("ext-info-") || name.starts_with("kex-strict-")
}

/// Reject invalid or empty categories before mutating preferences, preserving protocol markers.
pub(super) fn apply(config: &mut Config, selection: &Selection) -> anyhow::Result<()> {
    let catalog = catalog();
    for (id, names) in selection {
        let category = catalog
            .iter()
            .find(|category| category.id == id)
            .ok_or_else(|| anyhow::anyhow!("Unknown SSH algorithm category: {id}"))?;
        anyhow::ensure!(
            !names.is_empty(),
            "Select at least one SSH algorithm for {id}"
        );
        anyhow::ensure!(
            names.len() <= category.algorithms.len(),
            "Too many SSH algorithms for {id}"
        );
        for (index, name) in names.iter().enumerate() {
            anyhow::ensure!(
                category.algorithms.contains(name),
                "Unsupported SSH algorithm for {id}: {name}"
            );
            anyhow::ensure!(
                !names[..index].contains(name),
                "Duplicate SSH algorithm for {id}: {name}"
            );
        }
    }
    for (id, names) in selection {
        match id.as_str() {
            "kex" => {
                let markers = config
                    .preferred
                    .kex
                    .iter()
                    .filter(|a| is_marker(a.as_ref()))
                    .copied()
                    .collect::<Vec<_>>();
                config.preferred.kex = names
                    .iter()
                    .map(|name| kex::Name::try_from(name.as_str()).unwrap())
                    .chain(markers)
                    .collect::<Vec<_>>()
                    .into();
            }
            "key" => {
                config.preferred.key = names
                    .iter()
                    .map(|name| {
                        keys::key::ALL_KEY_TYPES
                            .iter()
                            .find(|a| a.as_str() == name)
                            .unwrap()
                            .clone()
                    })
                    .collect::<Vec<_>>()
                    .into()
            }
            "cipher" => {
                config.preferred.cipher = names
                    .iter()
                    .map(|name| cipher::Name::try_from(name.as_str()).unwrap())
                    .collect::<Vec<_>>()
                    .into()
            }
            "mac" => {
                config.preferred.mac = names
                    .iter()
                    .map(|name| mac::Name::try_from(name.as_str()).unwrap())
                    .collect::<Vec<_>>()
                    .into()
            }
            "compression" => {
                config.preferred.compression = names
                    .iter()
                    .map(|name| compression::Name::try_from(name.as_str()).unwrap())
                    .collect::<Vec<_>>()
                    .into()
            }
            _ => unreachable!("validated category"),
        }
    }
    Ok(())
}

/// Expose compiled capabilities to the editor without opening a network connection.
#[tauri::command]
pub(crate) fn ssh_algorithm_catalog() -> Vec<Category> {
    catalog()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_includes_supported_options_and_filters_protocol_only_values() {
        let catalog = catalog();
        for category in &catalog {
            assert!(!category.defaults.is_empty());
            assert!(category
                .defaults
                .iter()
                .all(|name| category.algorithms.contains(name)));
            assert_eq!(
                &category.algorithms[..category.defaults.len()],
                category.defaults.as_slice()
            );
        }
        let names = |id| {
            &catalog
                .iter()
                .find(|group| group.id == id)
                .unwrap()
                .algorithms
        };
        assert!(names("cipher").contains(&"aes128-gcm@openssh.com".into()));
        assert!(names("key").contains(&"sk-ssh-ed25519@openssh.com".into()));
        for curve in ["256", "384", "521"] {
            assert!(names("kex").contains(&format!("ecdh-sha2-nistp{curve}")));
        }
        assert!(!names("cipher").contains(&"none".into()));
        assert!(!names("mac").contains(&"none".into()));
    }

    #[test]
    fn manual_choices_are_hop_local_and_keep_kex_extensions() {
        let mut client = Config::default();
        let baseline = Config::default();
        let selection = BTreeMap::from([
            ("kex".into(), vec!["ecdh-sha2-nistp256".into()]),
            ("cipher".into(), vec!["aes128-gcm@openssh.com".into()]),
            ("compression".into(), vec!["zlib@openssh.com".into()]),
        ]);
        apply(&mut client, &selection).unwrap();
        assert_eq!(client.preferred.cipher.as_ref(), &[cipher::AES_128_GCM]);
        assert!(client.preferred.kex.contains(&kex::ECDH_SHA2_NISTP256));
        for name in baseline
            .preferred
            .kex
            .iter()
            .filter(|name| is_marker(name.as_ref()))
        {
            assert!(client.preferred.kex.contains(name));
        }
        assert_eq!(client.preferred.key, baseline.preferred.key);
        assert_eq!(
            Config::default().preferred.cipher,
            baseline.preferred.cipher
        );
    }

    #[test]
    fn invalid_choices_fail_before_mutating_preferences() {
        for (id, names) in [
            ("cipher", vec![]),
            ("cipher", vec!["none"]),
            ("mac", vec!["none"]),
            ("kex", vec!["ext-info-c"]),
            ("key", vec!["made-up"]),
            ("invalid", vec!["aes128-ctr"]),
            ("cipher", vec!["aes128-ctr", "aes128-ctr"]),
        ] {
            let selection =
                BTreeMap::from([(id.into(), names.into_iter().map(str::to_owned).collect())]);
            let mut client = Config::default();
            assert!(apply(&mut client, &selection).is_err());
            assert_eq!(client.preferred.cipher, Config::default().preferred.cipher);
        }
    }
}
