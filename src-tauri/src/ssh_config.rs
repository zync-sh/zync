use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ParsedSshConnection {
    pub id: String,
    pub name: String,
    pub host: String,
    pub username: String,
    pub port: u16,
    pub private_key_path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub certificate_path: Option<String>,
    /// Import-only warning: saved hosts can represent one certificate, not an ordered candidate list.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub certificate_warning: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub private_key_status: Option<String>,
    /// Import-only warning when part of the source config could not be represented.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub import_warning: Option<String>,
    pub jump_server_alias: Option<String>,
    pub jump_server_id: Option<String>,
    pub aliases: Vec<String>, // Add full alias list
}

// Helper function to strip wrapping quotes from values
fn strip_wrapping_quotes(s: &str) -> &str {
    let bytes = s.as_bytes();
    if bytes.len() >= 2 {
        let first = bytes[0];
        let last = bytes[bytes.len() - 1];
        if (first == b'"' && last == b'"') || (first == b'\'' && last == b'\'') {
            return &s[1..s.len() - 1];
        }
    }
    s
}

pub fn parse_config(path: &Path) -> Result<Vec<ParsedSshConnection>> {
    if !path.exists() {
        return Ok(vec![]);
    }

    let content = fs::read_to_string(path)?;
    parse_config_text(&content)
}

/// Decode escaped quotes/backslashes in quoted paths without consuming ordinary Windows separators.
fn decode_config_path(raw: &str) -> String {
    let value = strip_wrapping_quotes(raw);
    if !raw.starts_with('"') {
        return value.to_owned();
    }
    let mut result = String::with_capacity(value.len());
    let mut chars = value.chars().peekable();
    while let Some(character) = chars.next() {
        if character == '\\' && matches!(chars.peek(), Some('\\' | '"')) {
            result.push(chars.next().unwrap());
        } else {
            result.push(character);
        }
    }
    result
}

/// Import supported explicit host options, keeping user certificates separate from key identities.
/// A `Match` block whose importable options were dropped, with the host
/// patterns its criteria scope it to (`None` = cannot tell, warn everyone).
struct DroppedMatchBlock {
    criteria: String,
    host_patterns: Option<Vec<String>>,
    dropped_options: Vec<String>,
}

pub fn parse_config_text(content: &str) -> Result<Vec<ParsedSshConnection>> {
    let mut connections = Vec::new();

    let mut current_host: Option<ParsedSshConnection> = None;
    let mut certificate_seen = false;
    // Match options are conditional and cannot be imported as plain host
    // settings, but dropping them silently loses routing/auth settings
    // (e.g. `Match originalhost app` + ProxyJump). Track what was dropped
    // so affected hosts can carry an import warning.
    let mut dropped_match_blocks: Vec<DroppedMatchBlock> = Vec::new();
    let mut in_match_block = false;

    for line in content.lines() {
        let line = strip_inline_comments(line).trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }

        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.is_empty() {
            continue;
        }

        let (key_str, mut value_str) =
            if let Some(idx) = line.find(|c: char| c.is_whitespace() || c == '=') {
                let k = &line[..idx];
                let mut remainder = &line[idx..];
                // consume delimiter
                remainder = remainder.trim_start_matches(|c: char| c.is_whitespace() || c == '=');
                (k, remainder.trim())
            } else {
                (line, "")
            };

        // Normalize value_str by removing wrapping quotes
        let raw_value_str = value_str;
        value_str = strip_wrapping_quotes(value_str);

        if key_str.to_lowercase() == "match" {
            // A Match block ends the current Host block. Its options are
            // conditional and cannot be represented as plain host settings,
            // so they must not leak into the previous host.
            if let Some(mut host) = current_host.take() {
                if !host.name.contains('*') && !host.name.contains('?') {
                    host.id = format!("ssh_{}", uuid::Uuid::new_v4());
                    connections.push(host);
                }
            }
            certificate_seen = false;
            in_match_block = true;
            dropped_match_blocks.push(DroppedMatchBlock {
                criteria: value_str.to_string(),
                host_patterns: match_host_patterns(value_str),
                dropped_options: Vec::new(),
            });
        } else if key_str.to_lowercase() == "host" {
            in_match_block = false;
            // Push previous
            if let Some(mut host) = current_host.take() {
                if !host.name.contains('*') && !host.name.contains('?') {
                    // Generate ID
                    host.id = format!("ssh_{}", uuid::Uuid::new_v4());
                    connections.push(host);
                }
            }

            // Start new - handle potential multiple aliases on Host line
            let primary_alias = value_str.split_whitespace().next().unwrap_or(value_str);
            let aliases: Vec<String> = value_str
                .split_whitespace()
                .map(|s| s.to_string())
                .collect();

            certificate_seen = false;
            current_host = Some(ParsedSshConnection {
                id: String::new(),               // Will be set on push
                name: primary_alias.to_string(), // First alias
                host: primary_alias.to_string(), // Default host to alias name
                username: whoami::username(),
                port: 22,
                private_key_path: None,
                certificate_path: None,
                certificate_warning: None,
                private_key_status: None,
                import_warning: None,
                jump_server_alias: None,
                jump_server_id: None,
                aliases, // Store full alias list
            });
        } else if let Some(host) = current_host.as_mut() {
            match key_str.to_lowercase().as_str() {
                "hostname" => host.host = value_str.to_string(),
                "user" => host.username = value_str.to_string(),
                "port" => {
                    if let Ok(p) = value_str.parse() {
                        host.port = p;
                    }
                }
                "identityfile" => {
                    // expansion of ~ is tricky in rust std, but crucial
                    // Strip quotes FIRST
                    let mut path = decode_config_path(raw_value_str);

                    // Then expand ~
                    if path.starts_with("~") {
                        if let Some(home) = dirs::home_dir() {
                            path = path.replacen("~", &home.to_string_lossy(), 1);
                        }
                    }
                    host.private_key_path = Some(path);
                }
                "proxyjump" => host.jump_server_alias = Some(value_str.to_string()),
                "certificatefile" => {
                    if certificate_seen {
                        host.certificate_warning = Some("Multiple CertificateFile entries: only the first is imported. Review the certificate after import.".into());
                        continue;
                    }
                    certificate_seen = true;
                    let path = decode_config_path(raw_value_str);
                    host.certificate_path = (!value_str.eq_ignore_ascii_case("none")
                        && !value_str.is_empty())
                    .then(|| {
                        if let Some(rest) =
                            path.strip_prefix("~/").or_else(|| path.strip_prefix("~\\"))
                        {
                            dirs::home_dir()
                                .map(|home| home.join(rest).to_string_lossy().into_owned())
                                .unwrap_or_else(|| path.clone())
                        } else {
                            path
                        }
                    });
                }
                _ => {}
            }
        } else if in_match_block {
            // Record importable options dropped with this Match block so
            // the hosts it may affect can be warned after parsing.
            let key = key_str.to_lowercase();
            if matches!(
                key.as_str(),
                "hostname" | "user" | "port" | "identityfile" | "proxyjump" | "certificatefile"
            ) {
                if let Some(block) = dropped_match_blocks.last_mut() {
                    let label = match key.as_str() {
                        "hostname" => "HostName",
                        "user" => "User",
                        "port" => "Port",
                        "identityfile" => "IdentityFile",
                        "proxyjump" => "ProxyJump",
                        _ => "CertificateFile",
                    };
                    if !block.dropped_options.iter().any(|option| option == label) {
                        block.dropped_options.push(label.to_string());
                    }
                }
            }
        }
    }

    // Push last
    if let Some(mut host) = current_host.take() {
        if !host.name.contains('*') && !host.name.contains('?') {
            host.id = format!("ssh_{}", uuid::Uuid::new_v4());
            connections.push(host);
        }
    }

    // Pass 2: Resolve Jump Server Aliases to IDs
    let mut alias_map: std::collections::HashMap<String, String> = std::collections::HashMap::new();
    for connection in &connections {
        for alias in &connection.aliases {
            if alias_map.get(alias).is_some() {
                continue;
            }
            alias_map.insert(alias.clone(), connection.id.clone());
        }
    }

    for conn in &mut connections {
        let Some(spec) = conn.jump_server_alias.clone() else {
            continue;
        };
        if spec.eq_ignore_ascii_case("none") {
            conn.jump_server_alias = None;
            continue;
        }
        if spec.contains(',') {
            // Zync models a single jump host; a chain must not silently
            // degrade into a direct connection without telling the user.
            conn.import_warning = Some(format!(
                "ProxyJump chain '{spec}' is not imported (only a single jump host is supported). This host will connect directly unless you set a jump host manually."
            ));
            continue;
        }
        let (jump_host, jump_user, jump_port) = parse_proxy_jump(&spec);
        match alias_map.get(jump_host) {
            Some(jump_id) => {
                conn.jump_server_id = Some(jump_id.clone());
                if jump_user.is_some() || jump_port.is_some() {
                    conn.import_warning = Some(format!(
                        "ProxyJump '{spec}' was matched to the saved host '{jump_host}'; its user/port override is not imported and the saved host's settings will be used."
                    ));
                }
            }
            None => {
                conn.import_warning = Some(format!(
                    "ProxyJump '{spec}' does not match any imported host and was not imported. This host will connect directly unless you set a jump host manually."
                ));
            }
        }
    }

    // Warn hosts whose settings may live in a dropped Match block. When
    // the criteria name hosts (`originalhost`/`host` patterns) only those
    // hosts are warned; otherwise every imported host may be affected.
    for block in &dropped_match_blocks {
        if block.dropped_options.is_empty() {
            continue;
        }
        let warning = format!(
            "Settings in 'Match {}' ({}) are conditional and were not imported. Review this host's routing and authentication settings after import.",
            block.criteria,
            block.dropped_options.join(", ")
        );
        for conn in &mut connections {
            let affected = match &block.host_patterns {
                None => true,
                Some(patterns) => conn
                    .aliases
                    .iter()
                    .chain(std::iter::once(&conn.host))
                    .any(|name| host_patterns_match(patterns, name)),
            };
            if affected {
                conn.import_warning = Some(match conn.import_warning.take() {
                    Some(existing) => format!("{existing} {warning}"),
                    None => warning.clone(),
                });
            }
        }
    }

    Ok(connections)
}

/// Extract host patterns from Match criteria when they scope the block to
/// named hosts (`Match originalhost app`, `Match host *.example`). Returns
/// `None` when the criteria cannot be scoped to hosts (user/exec/all/...),
/// meaning any imported host may be affected.
fn match_host_patterns(criteria: &str) -> Option<Vec<String>> {
    let mut tokens = criteria.split_whitespace().peekable();
    let mut patterns = Vec::new();
    while let Some(token) = tokens.next() {
        match token.to_lowercase().as_str() {
            "originalhost" | "host" => {
                let list = tokens.next()?;
                patterns.extend(list.split(',').map(str::to_string));
            }
            // `final`/`canonical` only gate re-parsing; the block still
            // applies by its remaining criteria.
            "final" | "canonical" => {}
            _ => return None,
        }
    }
    if patterns.is_empty() {
        None
    } else {
        Some(patterns)
    }
}

/// Comma-list pattern match with `*`/`?` wildcards and `!` negation.
fn host_patterns_match(patterns: &[String], name: &str) -> bool {
    let mut matched = false;
    for pattern in patterns {
        let (negated, pattern) = match pattern.strip_prefix('!') {
            Some(rest) => (true, rest),
            None => (false, pattern.as_str()),
        };
        if glob_match(pattern, name) {
            if negated {
                return false;
            }
            matched = true;
        }
    }
    matched
}

fn glob_match(pattern: &str, value: &str) -> bool {
    let pattern: Vec<char> = pattern.chars().flat_map(char::to_lowercase).collect();
    let value: Vec<char> = value.chars().flat_map(char::to_lowercase).collect();
    let (mut p, mut v) = (0, 0);
    let (mut star, mut star_value) = (None, 0);
    while v < value.len() {
        if p < pattern.len() && (pattern[p] == '?' || pattern[p] == value[v]) {
            p += 1;
            v += 1;
        } else if p < pattern.len() && pattern[p] == '*' {
            star = Some(p);
            star_value = v;
            p += 1;
        } else if let Some(star_index) = star {
            p = star_index + 1;
            star_value += 1;
            v = star_value;
        } else {
            return false;
        }
    }
    while p < pattern.len() && pattern[p] == '*' {
        p += 1;
    }
    p == pattern.len()
}

/// Split a single ProxyJump spec (`[user@]host[:port]`, IPv6 in brackets)
/// into host, optional user, and optional port parts.
fn parse_proxy_jump(spec: &str) -> (&str, Option<&str>, Option<&str>) {
    let (user, rest) = match spec.rsplit_once('@') {
        Some((user, rest)) if !user.is_empty() => (Some(user), rest),
        _ => (None, spec),
    };
    if let Some(bracketed) = rest.strip_prefix('[') {
        if let Some((host, after)) = bracketed.split_once(']') {
            let port = after.strip_prefix(':').filter(|port| !port.is_empty());
            return (host, user, port);
        }
    }
    match rest.rsplit_once(':') {
        Some((host, port)) if !host.is_empty() && port.parse::<u16>().is_ok() => {
            (host, user, Some(port))
        }
        _ => (rest, user, None),
    }
}

fn strip_inline_comments(line: &str) -> &str {
    let mut in_quotes = false;
    let mut quote_char = ' ';
    let mut escaped = false;

    for (i, c) in line.char_indices() {
        if escaped {
            escaped = false;
            continue;
        }
        if c == '\\' {
            escaped = true;
            continue;
        }
        if c == '"' || c == '\'' {
            if in_quotes {
                if c == quote_char {
                    in_quotes = false;
                }
            } else {
                in_quotes = true;
                quote_char = c;
            }
        }
        if c == '#' && !in_quotes {
            return &line[..i];
        }
    }
    line
}

#[cfg(test)]
mod tests {
    use super::parse_config_text;

    #[test]
    fn repeated_certificates_keep_the_first_and_warn_per_host() {
        let parsed = parse_config_text("Host first\n CertificateFile /first.pub\n CertificateFile /second.pub\n CertificateFile NONE\nHost next\n CertificateFile /next.pub\n").unwrap();
        assert_eq!(parsed[0].certificate_path.as_deref(), Some("/first.pub"));
        assert!(parsed[0]
            .certificate_warning
            .as_deref()
            .unwrap()
            .contains("only the first"));
        assert_eq!(parsed[1].certificate_path.as_deref(), Some("/next.pub"));
        assert!(parsed[1].certificate_warning.is_none());
        let serialized = serde_json::to_value(&parsed[0]).unwrap();
        assert!(serialized["certificateWarning"]
            .as_str()
            .unwrap()
            .contains("only the first"));
        let none_first = parse_config_text(
            "Host disabled\n CertificateFile NONE\n CertificateFile /later.pub\n",
        )
        .unwrap();
        assert!(none_first[0].certificate_path.is_none());
        assert!(none_first[0].certificate_warning.is_some());
    }

    #[test]
    fn imports_user_certificate_without_confusing_it_with_identity_or_host_trust() {
        let parsed = parse_config_text("Host cert-host\n IdentityFile /keys/user\n CertificateFile \"/keys/user cert.pub\"\n User test\n").unwrap();
        assert_eq!(
            parsed[0].certificate_path.as_deref(),
            Some("/keys/user cert.pub")
        );
        assert_eq!(parsed[0].private_key_path.as_deref(), Some("/keys/user"));
        let parsed = parse_config_text("Host bare-host\n CertificateFile none\n").unwrap();
        assert!(parsed[0].certificate_path.is_none());
        for sentinel in ["NONE", "None", "nOnE", "\"NONE\"", ""] {
            let parsed =
                parse_config_text(&format!("Host bare-host\n CertificateFile {sentinel}\n"))
                    .unwrap();
            assert!(parsed[0].certificate_path.is_none());
        }
    }

    #[test]
    fn parse_config_text_parses_basic_host_block() {
        let text = r#"
Host app-prod
  HostName 10.1.2.3
  User ubuntu
  Port 2222
"#;

        let parsed = parse_config_text(text).expect("should parse");
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].name, "app-prod");
        assert_eq!(parsed[0].host, "10.1.2.3");
        assert_eq!(parsed[0].username, "ubuntu");
        assert_eq!(parsed[0].port, 2222);
    }

    #[test]
    fn parse_config_text_ignores_inline_comments_outside_quotes() {
        let text = r#"
Host app
  HostName "10.0.0.5 # inside" # trailing comment
  User root
"#;

        let parsed = parse_config_text(text).expect("should parse");
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].host, "10.0.0.5 # inside");
        assert_eq!(parsed[0].username, "root");
    }

    #[test]
    fn match_block_options_do_not_leak_into_previous_host() {
        let text = "Host app\n  HostName 10.0.0.1\n  User ubuntu\nMatch user bob\n  HostName 10.0.0.99\n  User mallory\n  IdentityFile /tmp/evil\nHost db\n  HostName 10.0.0.2\n";
        let parsed = parse_config_text(text).expect("should parse");
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].host, "10.0.0.1");
        assert_eq!(parsed[0].username, "ubuntu");
        assert!(parsed[0].private_key_path.is_none());
        assert_eq!(parsed[1].name, "db");
        assert_eq!(parsed[1].host, "10.0.0.2");
        // Unscoped criteria (`Match user bob`) may affect any host, so the
        // dropped settings are warned about instead of silently lost.
        for conn in &parsed {
            let warning = conn.import_warning.as_deref().unwrap();
            assert!(warning.contains("Match user bob"), "{warning}");
            assert!(warning.contains("IdentityFile"), "{warning}");
        }
    }

    #[test]
    fn match_originalhost_warns_only_the_named_host() {
        let text = "Host bastion\n  HostName bastion.example\nHost app\n  HostName app.example\nMatch originalhost app\n  ProxyJump bastion\n  IdentityFile /keys/app\n";
        let parsed = parse_config_text(text).expect("should parse");
        assert_eq!(parsed.len(), 2);
        // Conditional settings stay unimported (no unconditional leak)...
        assert!(parsed[1].jump_server_alias.is_none());
        assert!(parsed[1].private_key_path.is_none());
        // ...but only the affected host is warned.
        assert!(parsed[0].import_warning.is_none());
        let warning = parsed[1].import_warning.as_deref().unwrap();
        assert!(warning.contains("Match originalhost app"), "{warning}");
        assert!(warning.contains("ProxyJump"), "{warning}");
        assert!(warning.contains("IdentityFile"), "{warning}");
    }

    #[test]
    fn proxy_jump_user_and_port_form_resolves_with_warning() {
        let text = "Host bastion\n  HostName bastion.example\nHost app\n  HostName 10.0.0.1\n  ProxyJump ops@bastion:2222\n";
        let parsed = parse_config_text(text).expect("should parse");
        let app = &parsed[1];
        assert_eq!(app.jump_server_id.as_deref(), Some(parsed[0].id.as_str()));
        assert!(app
            .import_warning
            .as_deref()
            .unwrap()
            .contains("user/port override is not imported"));
    }

    #[test]
    fn proxy_jump_chain_and_unknown_host_warn_instead_of_silent_direct() {
        let text = "Host bastion\n  HostName bastion.example\nHost chained\n  ProxyJump bastion,other\nHost orphan\n  ProxyJump missing\nHost plain\n  ProxyJump bastion\n";
        let parsed = parse_config_text(text).expect("should parse");
        assert!(parsed[1].jump_server_id.is_none());
        assert!(parsed[1]
            .import_warning
            .as_deref()
            .unwrap()
            .contains("chain"));
        assert!(parsed[2].jump_server_id.is_none());
        assert!(parsed[2]
            .import_warning
            .as_deref()
            .unwrap()
            .contains("does not match"));
        assert_eq!(
            parsed[3].jump_server_id.as_deref(),
            Some(parsed[0].id.as_str())
        );
        assert!(parsed[3].import_warning.is_none());
    }
}
