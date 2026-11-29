//! Explicit, per-hop compatibility for legacy SSH negotiation.

use crate::types::ConnectionConfig;
use russh::{cipher, kex, keys::Algorithm, mac, AlgorithmKind};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
pub(crate) enum LegacyAlgorithm {
    #[serde(rename = "diffie-hellman-group-exchange-sha1")]
    GroupExchange,
    #[serde(rename = "diffie-hellman-group14-sha1")]
    Group14,
    #[serde(rename = "diffie-hellman-group1-sha1")]
    Group1,
    #[serde(rename = "aes128-cbc")]
    Aes128Cbc,
    #[serde(rename = "aes192-cbc")]
    Aes192Cbc,
    #[serde(rename = "aes256-cbc")]
    Aes256Cbc,
    #[serde(rename = "ssh-dss")]
    DsaHostKey,
    #[serde(rename = "hmac-sha1-etm@openssh.com")]
    HmacSha1Etm,
    #[serde(rename = "hmac-sha1")]
    HmacSha1,
}

impl LegacyAlgorithm {
    fn name(self) -> &'static str {
        match self {
            Self::GroupExchange => "diffie-hellman-group-exchange-sha1",
            Self::Group14 => "diffie-hellman-group14-sha1",
            Self::Group1 => "diffie-hellman-group1-sha1",
            Self::Aes128Cbc => "aes128-cbc",
            Self::Aes192Cbc => "aes192-cbc",
            Self::Aes256Cbc => "aes256-cbc",
            Self::DsaHostKey => "ssh-dss",
            Self::HmacSha1Etm => "hmac-sha1-etm@openssh.com",
            Self::HmacSha1 => "hmac-sha1",
        }
    }

    fn matches_kind(self, kind: &AlgorithmKind) -> bool {
        match self {
            Self::Aes128Cbc | Self::Aes192Cbc | Self::Aes256Cbc => {
                matches!(kind, AlgorithmKind::Cipher)
            }
            Self::DsaHostKey => matches!(kind, AlgorithmKind::Key),
            Self::HmacSha1Etm | Self::HmacSha1 => matches!(kind, AlgorithmKind::Mac),
            Self::GroupExchange | Self::Group14 | Self::Group1 => {
                matches!(kind, AlgorithmKind::Kex)
            }
        }
    }
}

const SUPPORTED: [LegacyAlgorithm; 9] = [
    LegacyAlgorithm::Group14,
    LegacyAlgorithm::GroupExchange,
    LegacyAlgorithm::Group1,
    LegacyAlgorithm::Aes128Cbc,
    LegacyAlgorithm::Aes192Cbc,
    LegacyAlgorithm::Aes256Cbc,
    LegacyAlgorithm::DsaHostKey,
    LegacyAlgorithm::HmacSha1Etm,
    LegacyAlgorithm::HmacSha1,
];

/// Append explicit exceptions after the default preferences, in a fixed order.
pub(super) fn apply(config: &mut russh::client::Config, approvals: &[LegacyAlgorithm]) {
    for algorithm in SUPPORTED
        .into_iter()
        .filter(|algorithm| approvals.contains(algorithm))
    {
        let already_selected = match algorithm {
            LegacyAlgorithm::Aes128Cbc
            | LegacyAlgorithm::Aes192Cbc
            | LegacyAlgorithm::Aes256Cbc => config
                .preferred
                .cipher
                .iter()
                .any(|name| name.as_ref() == algorithm.name()),
            LegacyAlgorithm::DsaHostKey => config
                .preferred
                .key
                .iter()
                .any(|name| name.as_str() == algorithm.name()),
            LegacyAlgorithm::HmacSha1 | LegacyAlgorithm::HmacSha1Etm => config
                .preferred
                .mac
                .iter()
                .any(|name| name.as_ref() == algorithm.name()),
            _ => config
                .preferred
                .kex
                .iter()
                .any(|name| name.as_ref() == algorithm.name()),
        };
        if already_selected {
            continue;
        }
        match algorithm {
            LegacyAlgorithm::GroupExchange => config.preferred.kex.to_mut().push(kex::DH_GEX_SHA1),
            LegacyAlgorithm::Group14 => config.preferred.kex.to_mut().push(kex::DH_G14_SHA1),
            LegacyAlgorithm::Group1 => config.preferred.kex.to_mut().push(kex::DH_G1_SHA1),
            LegacyAlgorithm::Aes128Cbc => {
                config.preferred.cipher.to_mut().push(cipher::AES_128_CBC)
            }
            LegacyAlgorithm::Aes192Cbc => {
                config.preferred.cipher.to_mut().push(cipher::AES_192_CBC)
            }
            LegacyAlgorithm::Aes256Cbc => {
                config.preferred.cipher.to_mut().push(cipher::AES_256_CBC)
            }
            LegacyAlgorithm::DsaHostKey => config.preferred.key.to_mut().push(Algorithm::Dsa),
            LegacyAlgorithm::HmacSha1Etm => config.preferred.mac.to_mut().push(mac::HMAC_SHA1_ETM),
            LegacyAlgorithm::HmacSha1 => config.preferred.mac.to_mut().push(mac::HMAC_SHA1),
        }
    }
}

/// Offer a retry only for a typed mismatch with an allowlisted peer algorithm.
pub(super) fn challenge(error: anyhow::Error, config: &ConnectionConfig) -> anyhow::Error {
    let Some(russh::Error::NoCommonAlgo { kind, theirs, .. }) =
        error.downcast_ref::<russh::Error>()
    else {
        return error;
    };
    let Some(algorithm) = SUPPORTED.into_iter().find(|algorithm| {
        !config.legacy_algorithms.contains(algorithm)
            && algorithm.matches_kind(kind)
            && theirs.iter().any(|offered| offered == algorithm.name())
    }) else {
        return error;
    };
    let challenge = serde_json::json!({
        "connectionId": config.id,
        "host": config.host,
        "port": config.port,
        "algorithm": algorithm,
    });
    anyhow::anyhow!("ZYNC_LEGACY_SSH:{challenge}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn retry_approvals_extend_explicit_lists_and_deselected_names_stay_absent() {
        let mut request: ConnectionConfig = serde_json::from_value(serde_json::json!({
            "id": "fixture", "name": "Fixture", "host": "fixture.invalid",
            "port": 22, "username": "fixture",
            "auth_method": { "type": "Password", "password": "" },
            "ssh_algorithms": {
                "kex": ["ecdh-sha2-nistp256"],
                "cipher": ["aes128-gcm@openssh.com"],
                "mac": ["hmac-sha2-256"]
            },
            "legacy_algorithms": ["diffie-hellman-group-exchange-sha1", "aes128-cbc", "hmac-sha1"]
        }))
        .unwrap();
        let mut client = russh::client::Config::default();
        super::super::algorithm_selection::apply(&mut client, &request.ssh_algorithms).unwrap();
        apply(&mut client, &request.legacy_algorithms);
        assert!(client.preferred.kex.contains(&kex::ECDH_SHA2_NISTP256));
        assert!(client.preferred.kex.contains(&kex::DH_GEX_SHA1));
        assert!(client.preferred.cipher.contains(&cipher::AES_128_CBC));
        assert!(client.preferred.mac.contains(&mac::HMAC_SHA1));
        // Applying approvals again must not create duplicate preferences.
        let approved = client.preferred.clone();
        apply(&mut client, &request.legacy_algorithms);
        assert_eq!(client.preferred.kex, approved.kex);
        assert_eq!(client.preferred.cipher, approved.cipher);
        assert_eq!(client.preferred.mac, approved.mac);

        // The editor sends the deselected CBC name in neither list nor approvals.
        request.legacy_algorithms.retain(|name| *name != LegacyAlgorithm::Aes128Cbc);
        let mut client = russh::client::Config::default();
        super::super::algorithm_selection::apply(&mut client, &request.ssh_algorithms).unwrap();
        apply(&mut client, &request.legacy_algorithms);
        assert_eq!(client.preferred.cipher.as_ref(), &[cipher::AES_128_GCM]);
    }

    #[test]
    fn challenges_are_limited_to_an_allowlisted_algorithm_in_the_failed_category() {
        let mut config: ConnectionConfig = serde_json::from_value(serde_json::json!({
            "id": "fixture",
            "name": "Fixture",
            "host": "fixture.invalid",
            "port": 2222,
            "username": "fixture",
            "auth_method": { "type": "Password", "password": "" }
        }))
        .unwrap();

        for (kind, offered, expected) in [
            (
                AlgorithmKind::Kex,
                vec![
                    "diffie-hellman-group1-sha1",
                    "diffie-hellman-group-exchange-sha1",
                ],
                Some("diffie-hellman-group-exchange-sha1"),
            ),
            (
                AlgorithmKind::Cipher,
                vec!["blowfish-cbc", "aes128-cbc"],
                Some("aes128-cbc"),
            ),
            (AlgorithmKind::Key, vec!["ssh-dss"], Some("ssh-dss")),
            (
                AlgorithmKind::Mac,
                vec!["hmac-sha1", "hmac-sha1-etm@openssh.com"],
                Some("hmac-sha1-etm@openssh.com"),
            ),
            (
                AlgorithmKind::Cipher,
                vec!["blowfish-cbc", "3des-cbc"],
                None,
            ),
            (AlgorithmKind::Mac, vec!["aes128-cbc"], None),
        ] {
            let error = russh::Error::NoCommonAlgo {
                kind,
                ours: Vec::new(),
                theirs: offered.into_iter().map(str::to_owned).collect(),
            };
            let result = challenge(error.into(), &config);
            if let Some(algorithm) = expected {
                let message = result.to_string();
                let payload = message.strip_prefix("ZYNC_LEGACY_SSH:").unwrap();
                let payload: serde_json::Value = serde_json::from_str(payload).unwrap();
                assert_eq!(payload["algorithm"], algorithm);
                assert_eq!(payload["connectionId"], "fixture");
                assert_eq!(payload["port"], 2222);
            } else {
                assert!(result.is::<russh::Error>());
            }
        }

        config.legacy_algorithms = vec![LegacyAlgorithm::Group14];
        let repeat = russh::Error::NoCommonAlgo {
            kind: AlgorithmKind::Kex,
            ours: vec![LegacyAlgorithm::Group14.name().into()],
            theirs: vec![LegacyAlgorithm::Group14.name().into()],
        };
        assert!(challenge(repeat.into(), &config).is::<russh::Error>());
    }

    #[test]
    fn separate_direction_mac_requirements_each_request_the_missing_approval() {
        let mut config: ConnectionConfig = serde_json::from_value(serde_json::json!({
            "id": "fixture", "name": "Fixture", "host": "fixture.invalid",
            "port": 22, "username": "fixture",
            "auth_method": { "type": "Password", "password": "" }
        }))
        .unwrap();
        // russh negotiates client-to-server and server-to-client MAC lists separately.
        for algorithm in [LegacyAlgorithm::HmacSha1Etm, LegacyAlgorithm::HmacSha1] {
            let mismatch = russh::Error::NoCommonAlgo {
                kind: AlgorithmKind::Mac,
                ours: Vec::new(),
                theirs: vec![algorithm.name().into()],
            };
            let message = challenge(mismatch.into(), &config).to_string();
            let payload: serde_json::Value =
                serde_json::from_str(message.strip_prefix("ZYNC_LEGACY_SSH:").unwrap()).unwrap();
            assert_eq!(payload["algorithm"], algorithm.name());
            config.legacy_algorithms.push(algorithm);
        }
        let mut client = russh::client::Config::default();
        apply(&mut client, &config.legacy_algorithms);
        assert!(client.preferred.mac.contains(&mac::HMAC_SHA1_ETM));
        assert!(client.preferred.mac.contains(&mac::HMAC_SHA1));
    }
}
