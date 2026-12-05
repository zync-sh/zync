//! Session-local input boundaries for the stock Windows PowerShell line editor.

use base64::{engine::general_purpose::STANDARD, Engine};

/// Add a self-contained bootstrap only to an ordinary, compatible PowerShell shell.
/// EncodedCommand avoids quoting paths or writing scripts into user profiles.
pub fn configure(shell: &str, args: &mut Vec<String>) -> Option<String> {
    if !is_interactive_powershell(shell, args) || !crate::windows_conpty::supports_cursor_sync() {
        return None;
    }
    let nonce = uuid::Uuid::new_v4().to_string();
    args.extend([
        "-NoExit".to_string(),
        "-EncodedCommand".to_string(),
        encode(&nonce),
    ]);
    Some(nonce)
}

/// Never append startup code to another shell or an explicitly configured command/script.
fn is_interactive_powershell(shell: &str, args: &[String]) -> bool {
    let name = std::path::Path::new(shell)
        .file_stem()
        .and_then(|name| name.to_str());
    name.is_some_and(|name| {
        name.eq_ignore_ascii_case("powershell") || name.eq_ignore_ascii_case("pwsh")
    }) && args.iter().all(|arg| arg.eq_ignore_ascii_case("-NoLogo"))
}

/// PowerShell EncodedCommand consumes UTF-16LE, independently of the system locale.
fn encode(nonce: &str) -> String {
    let script = include_str!("powershell_prompt.ps1").replace("__ZYNC_PROMPT_NONCE__", nonce);
    STANDARD.encode(
        script
            .encode_utf16()
            .flat_map(u16::to_le_bytes)
            .collect::<Vec<_>>(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_unmodified_interactive_powershell_invocations_are_eligible() {
        assert!(is_interactive_powershell("powershell.exe", &[]));
        assert!(is_interactive_powershell(
            r"C:\Program Files\PowerShell\7\pwsh.exe",
            &["-NoLogo".into()]
        ));
        for shell in ["cmd.exe", "wsl.exe", "bash.exe", "other.exe"] {
            assert!(!is_interactive_powershell(shell, &[]));
        }
        for args in [
            vec!["-Command".into(), "Get-Date".into()],
            vec!["-File".into(), "script.ps1".into()],
        ] {
            assert!(!is_interactive_powershell("pwsh.exe", &args));
        }
    }

    #[test]
    fn bootstrap_does_not_autoload_an_absent_editor() {
        let root = std::env::temp_dir().join(format!("zync-editor-{}", uuid::Uuid::new_v4()));
        let module = root.join("PSReadLine");
        std::fs::create_dir_all(&module).unwrap();
        std::fs::write(
            module.join("PSReadLine.psm1"),
            "$global:ZyncTestEditorAutoloaded = $true; function PSConsoleHostReadLine { 'fixture' }; Export-ModuleMember -Function PSConsoleHostReadLine",
        ).unwrap();
        let script = format!(
            "$env:PSModulePath = '{}'; Remove-Module PSReadLine -ErrorAction SilentlyContinue; $global:ZyncTestEditorAutoloaded = $false; & {{ {} }}; if ($global:ZyncTestEditorAutoloaded -or (Get-Module PSReadLine)) {{ exit 9 }}; Get-Command PSConsoleHostReadLine -ErrorAction Stop | Out-Null; if (-not $global:ZyncTestEditorAutoloaded) {{ exit 10 }}",
            root.to_string_lossy().replace('\'', "''"),
            include_str!("powershell_prompt.ps1"),
        );
        let output = std::process::Command::new("powershell.exe")
            .args([
                "-NoLogo",
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                &script,
            ])
            .output();
        let _ = std::fs::remove_dir_all(&root);
        let output = output.expect("Windows PowerShell is available");
        assert!(
            output.status.success(),
            "status: {}; {}",
            output.status,
            String::from_utf8_lossy(&output.stderr)
        );
    }

    #[test]
    fn bootstrap_preserves_a_custom_console_editor() {
        let script = format!(
            "$global:module = 'original module'; $global:command = 'original command'; function global:PSConsoleHostReadLine {{ 'custom editor' }}; $before = $function:global:PSConsoleHostReadLine.ToString(); & {{ {} }}; if ($before -cne $function:global:PSConsoleHostReadLine.ToString() -or $global:module -cne 'original module' -or $global:command -cne 'original command') {{ exit 9 }}",
            include_str!("powershell_prompt.ps1")
        );
        let output = std::process::Command::new("powershell.exe")
            .args([
                "-NoLogo",
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                &script,
            ])
            .output()
            .expect("Windows PowerShell is available");
        assert!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stderr)
        );
    }

    #[test]
    fn wrapper_cleanup_follows_psreadline_and_preserves_replacement_editors() {
        for replace_editor in [false, true] {
            let replacement = if replace_editor {
                "function global:PSConsoleHostReadLine { 'user editor' }; $replacement = (Get-Item Function:\\PSConsoleHostReadLine).ScriptBlock"
            } else {
                ""
            };
            let assertion = if replace_editor {
                "if (-not $current -or -not [object]::ReferenceEquals($current.ScriptBlock, $replacement)) { exit 13 }"
            } else {
                "if ($current) { exit 14 }"
            };
            let script = format!(
                "Import-Module PSReadLine; $psrl = Get-Module PSReadLine; $global:cleanupCalls = 0; $psrl.OnRemove = {{ $global:cleanupCalls++ }}; & {{ {} }}; $wrapper = Get-Command PSConsoleHostReadLine -ListImported; if ($wrapper.ModuleName -ne 'ZyncPromptBoundary') {{ exit 11 }}; Import-Module $psrl -Global -NoClobber; if (-not [object]::ReferenceEquals((Get-Item Function:\\PSConsoleHostReadLine).ScriptBlock, $wrapper.ScriptBlock)) {{ exit 12 }}; {replacement}; Remove-Module PSReadLine; $current = Get-Item Function:\\PSConsoleHostReadLine -ErrorAction SilentlyContinue; {assertion}; if ($global:cleanupCalls -ne 1) {{ exit 15 }}; exit 0",
                include_str!("powershell_prompt.ps1"),
            );
            let output = std::process::Command::new("powershell.exe")
                .args([
                    "-NoLogo",
                    "-NoProfile",
                    "-NonInteractive",
                    "-Command",
                    &script,
                ])
                .output()
                .expect("Windows PowerShell is available");
            assert!(
                output.status.success(),
                "replacement: {replace_editor}; status: {}; {}",
                output.status,
                String::from_utf8_lossy(&output.stderr)
            );
        }
    }

    #[test]
    fn stock_editor_preserves_a_prompt_at_the_right_margin() {
        use portable_pty::{native_pty_system, CommandBuilder, PtySize};
        use std::io::{Read, Write};
        use std::time::{Duration, Instant};

        crate::windows_conpty::preload_sideloaded_conpty();
        if !crate::windows_conpty::supports_cursor_sync() {
            return;
        }
        let nonce = uuid::Uuid::new_v4().to_string();
        let bootstrap =
            include_str!("powershell_prompt.ps1").replace("__ZYNC_PROMPT_NONCE__", &nonce);
        let script = format!(
            "{bootstrap}\nSet-PSReadLineOption -HistorySaveStyle SaveNothing\nfunction prompt {{ 'PS ' + ('p' * 128) + '>' }}\nSet-PSReadLineKeyHandler -Key Ctrl+g -ScriptBlock {{ [Console]::Write(('ZYNC_TEST_CURSOR=' + [Console]::CursorLeft + ';HISTORY=' + @(Get-History).Count)) }}"
        );
        let encoded = STANDARD.encode(
            script
                .encode_utf16()
                .flat_map(u16::to_le_bytes)
                .collect::<Vec<_>>(),
        );
        let pair = native_pty_system()
            .openpty(PtySize {
                cols: 132,
                rows: 24,
                pixel_width: 0,
                pixel_height: 0,
            })
            .expect("open disposable ConPTY");
        let mut reader = pair.master.try_clone_reader().unwrap();
        let mut writer = pair.master.take_writer().unwrap();
        let mut command = CommandBuilder::new("powershell.exe");
        crate::pty_term_env::apply_local_pty_term_env(&mut command, "test");
        command.args([
            "-NoLogo",
            "-NoProfile",
            "-NoExit",
            "-EncodedCommand",
            &encoded,
        ]);
        let mut child = pair
            .slave
            .spawn_command(command)
            .expect("spawn disposable PowerShell");
        drop(pair.slave);
        let (tx, rx) = std::sync::mpsc::channel();
        let reader_thread = std::thread::spawn(move || {
            let mut bytes = [0u8; 8192];
            while let Ok(length) = reader.read(&mut bytes) {
                if length == 0 || tx.send(bytes[..length].to_vec()).is_err() {
                    break;
                }
            }
        });
        let result = (|| -> Result<(), String> {
            let deadline = Instant::now() + Duration::from_secs(10);
            let mut output = String::new();
            let mut device_answered = false;
            let mut inspected = false;
            let mut next_inspection = Instant::now();
            while Instant::now() < deadline {
                let bytes = rx.recv_timeout(Duration::from_millis(250));
                if let Ok(bytes) = bytes {
                    output.push_str(&String::from_utf8_lossy(&bytes));
                }
                if !device_answered && output.contains("\x1b[c") {
                    writer
                        .write_all(b"\x1b[?1;2c")
                        .map_err(|error| error.to_string())?;
                    device_answered = true;
                }
                if output.contains(&format!("133;B;zync={nonce}"))
                    && Instant::now() >= next_inspection
                {
                    writer
                        .write_all(b"\x07")
                        .map_err(|error| error.to_string())?;
                    inspected = true;
                    next_inspection = Instant::now() + Duration::from_millis(500);
                }
                if output.contains("ZYNC_TEST_CURSOR=0;HISTORY=0") {
                    return Ok(());
                }
            }
            let tail: String = output
                .chars()
                .skip(output.chars().count().saturating_sub(800))
                .collect();
            Err(format!("stock editor did not normalize its margin/history; editor seen: {inspected}; output: {tail:?}"))
        })();
        // Always release this test's child and reader before asserting a failure.
        let _ = child.kill();
        let _ = child.wait();
        drop(writer);
        drop(pair.master);
        let _ = reader_thread.join();
        assert!(result.is_ok(), "{}", result.unwrap_err());
    }

    #[test]
    fn bootstrap_encoding_is_self_contained_and_session_scoped() {
        let nonce = uuid::Uuid::new_v4().to_string();
        let bytes = STANDARD.decode(encode(&nonce)).unwrap();
        let utf16: Vec<u16> = bytes
            .chunks_exact(2)
            .map(|chunk| u16::from_le_bytes([chunk[0], chunk[1]]))
            .collect();
        let script = String::from_utf16(&utf16).unwrap();
        assert!(script.contains(&format!("133;B;zync={nonce}")));
        assert!(script.contains(&format!("133;C;zync={nonce}")));
        assert!(!script.contains("__ZYNC_PROMPT_NONCE__"));
        assert!(!script.contains("Set-PSReadLineKeyHandler"));
    }
}
