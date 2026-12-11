//! Local PTY process environment for terminal identity and packaged-app isolation.
//!
//! Tools like fastfetch/chafa look at `TERM_PROGRAM`, `WT_SESSION`, `VSCODE_*`.
//! If Zync was launched from VS Code / Cursor, those leak into the shell and
//! the tool assumes it is still inside that IDE (no Sixel).

use portable_pty::CommandBuilder;

pub const LOCAL_PTY_TERM: &str = "xterm-256color";
pub const LOCAL_PTY_TERM_PROGRAM: &str = "zync";
pub const LOCAL_PTY_COLORTERM: &str = "truecolor";

pub fn is_foreign_terminal_identity_env(key: &str) -> bool {
    let k = key.to_ascii_uppercase();
    matches!(
        k.as_str(),
        "TERM_PROGRAM"
            | "TERM_PROGRAM_VERSION"
            | "TERM_SESSION_ID"
            | "WT_SESSION"
            | "WT_PROFILE_ID"
            | "WEZTERM_PANE"
            | "WEZTERM_UNIX_SOCKET"
            | "WEZTERM_EXECUTABLE"
            | "KITTY_WINDOW_ID"
            | "KITTY_PID"
            | "KITTY_LISTEN_ON"
            | "ITERM_SESSION_ID"
            | "ITERM_PROFILE"
            | "LC_TERMINAL"
            | "LC_TERMINAL_VERSION"
            | "ALACRITTY_SOCKET"
            | "ALACRITTY_WINDOW_ID"
            | "GHOSTTY_RESOURCES_DIR"
            | "GHOSTTY_BIN_DIR"
            | "ZED_TERM"
            | "INSIDE_EMACS"
            | "ELECTRON_RUN_AS_NODE"
            | "GIT_ASKPASS"
            | "SSH_ASKPASS"
            | "VSCODE_GIT_ASKPASS"
    ) || k.starts_with("VSCODE_")
        || k.starts_with("CURSOR_")
}

/// Give child shells Zync's terminal identity without leaking AppImage launch overrides.
pub fn apply_local_pty_term_env(cmd: &mut CommandBuilder, app_version: &str) {
    for (key, _) in std::env::vars() {
        if is_foreign_terminal_identity_env(&key) {
            cmd.env_remove(key);
        }
    }
    cmd.env("TERM", LOCAL_PTY_TERM);
    cmd.env("COLORTERM", LOCAL_PTY_COLORTERM);
    cmd.env("TERM_PROGRAM", LOCAL_PTY_TERM_PROGRAM);
    cmd.env("TERM_PROGRAM_VERSION", app_version);

    // Keep bundled libraries inside the app. In zsh, exported ARGV0 also replaces
    // every external command's argv[0], including command-not-found helpers.
    #[cfg(target_os = "linux")]
    if cmd.get_env("APPIMAGE").is_some() {
        for key in ["LD_LIBRARY_PATH", "APPIMAGE", "APPDIR", "OWD", "ARGV0"] {
            cmd.env_remove(key);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_vscode_and_windows_terminal_identity() {
        assert!(is_foreign_terminal_identity_env("TERM_PROGRAM"));
        assert!(is_foreign_terminal_identity_env("TERM_PROGRAM_VERSION"));
        assert!(is_foreign_terminal_identity_env("WT_SESSION"));
        assert!(is_foreign_terminal_identity_env("VSCODE_PID"));
        assert!(is_foreign_terminal_identity_env("vscode_ipc_hook"));
        assert!(is_foreign_terminal_identity_env("CURSOR_AGENT"));
        assert!(is_foreign_terminal_identity_env("GIT_ASKPASS"));
    }

    #[test]
    fn keeps_normal_shell_env() {
        assert!(!is_foreign_terminal_identity_env("TERM"));
        assert!(!is_foreign_terminal_identity_env("COLORTERM"));
        assert!(!is_foreign_terminal_identity_env("PATH"));
        assert!(!is_foreign_terminal_identity_env("HOME"));
        assert!(!is_foreign_terminal_identity_env("USERPROFILE"));
        assert!(!is_foreign_terminal_identity_env("SHELL"));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn appimage_shells_drop_launch_overrides_and_keep_user_environment() {
        let mut cmd = CommandBuilder::new("/bin/zsh");
        for key in ["APPIMAGE", "APPDIR", "OWD", "ARGV0", "LD_LIBRARY_PATH"] {
            cmd.env(key, "/tmp/Zync.AppImage");
        }
        cmd.env("PATH", "/usr/local/bin:/usr/bin");
        cmd.env("SSH_AUTH_SOCK", "/run/user/1000/keyring/ssh");

        apply_local_pty_term_env(&mut cmd, "test");

        for key in ["APPIMAGE", "APPDIR", "OWD", "ARGV0", "LD_LIBRARY_PATH"] {
            assert!(cmd.get_env(key).is_none(), "leaked {key}");
        }
        assert_eq!(
            cmd.get_env("PATH"),
            Some(std::ffi::OsStr::new("/usr/local/bin:/usr/bin"))
        );
        assert_eq!(
            cmd.get_env("SSH_AUTH_SOCK"),
            Some(std::ffi::OsStr::new("/run/user/1000/keyring/ssh"))
        );
        assert_eq!(
            cmd.get_env("TERM"),
            Some(std::ffi::OsStr::new(LOCAL_PTY_TERM))
        );
    }

    #[test]
    fn unpackaged_shells_keep_custom_library_and_invocation_environment() {
        let mut cmd = CommandBuilder::new("shell");
        cmd.env_remove("APPIMAGE");
        cmd.env("LD_LIBRARY_PATH", "/opt/user-libraries");
        cmd.env("ARGV0", "custom-command-name");

        apply_local_pty_term_env(&mut cmd, "test");

        assert_eq!(
            cmd.get_env("LD_LIBRARY_PATH"),
            Some(std::ffi::OsStr::new("/opt/user-libraries"))
        );
        assert_eq!(
            cmd.get_env("ARGV0"),
            Some(std::ffi::OsStr::new("custom-command-name"))
        );
    }
}
