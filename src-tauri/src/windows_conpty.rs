//! Sideload Windows Terminal's ConPTY so Sixel/DCS reaches xterm.
//!
//! In-box conhost (kernel32 `CreatePseudoConsole`) drops Sixel. `portable-pty`
//! loads `conpty.dll` when that module is already in the process, then uses
//! `OpenConsole.exe` from the same directory.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

static CURSOR_SYNC_SUPPORTED: AtomicBool = AtomicBool::new(false);

/// True only when the DLL portable-pty will actually use has qualified resize synchronization.
pub fn supports_cursor_sync() -> bool {
    CURSOR_SYNC_SUPPORTED.load(Ordering::Relaxed)
}

/// Restrict the reflow handshake to the tested stable ConPTY version or newer.
fn version_supports_cursor_sync(version: Option<[u16; 4]>) -> bool {
    version.is_some_and(|version| version >= [1, 25, 2611, 9001])
}

pub fn conpty_arch_dir() -> &'static str {
    if cfg!(target_arch = "aarch64") {
        "arm64"
    } else {
        "x64"
    }
}

pub fn conpty_search_dirs() -> Vec<PathBuf> {
    let arch = conpty_arch_dir();
    let mut dirs = Vec::new();

    if let Some(baked) = option_env!("ZYNC_CONPTY_DIR") {
        if !baked.is_empty() {
            dirs.push(PathBuf::from(baked));
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            dirs.push(exe_dir.to_path_buf());
            dirs.push(exe_dir.join("conpty").join(arch));
            dirs.push(exe_dir.join("resources").join("conpty").join(arch));
            dirs.push(
                exe_dir
                    .join("resources")
                    .join("vendor")
                    .join("conpty")
                    .join(arch),
            );
            dirs.push(exe_dir.join("vendor").join("conpty").join(arch));
        }
    }

    dirs
}

pub fn find_conpty_dir() -> Option<PathBuf> {
    conpty_search_dirs()
        .into_iter()
        .find(|dir| dir.join("conpty.dll").is_file() && dir.join("OpenConsole.exe").is_file())
}

/// Load `conpty.dll` from the vendor pair before the first local PTY spawn.
pub fn preload_sideloaded_conpty() {
    match find_conpty_dir() {
        Some(dir) => {
            if let Err(err) = load_library(&dir.join("conpty.dll")) {
                log::warn!(
                    "[pty] failed to sideload ConPTY from {}: {err}",
                    dir.display()
                );
            } else {
                CURSOR_SYNC_SUPPORTED.store(
                    version_supports_cursor_sync(loaded_conpty_version()),
                    Ordering::Relaxed,
                );
            }
        }
        None => {
            log::warn!(
                "[pty] bundled ConPTY not found; in-box conhost may strip Sixel on local shells"
            );
        }
    }
}

/// Inspect the loaded module by name, matching portable-pty's GetModuleHandle lookup.
/// Missing/unreadable version metadata keeps the conservative in-box behavior.
fn loaded_conpty_version() -> Option<[u16; 4]> {
    use std::ffi::c_void;
    #[link(name = "kernel32")]
    extern "system" {
        fn GetModuleHandleW(name: *const u16) -> *mut c_void;
        fn GetModuleFileNameW(module: *mut c_void, filename: *mut u16, size: u32) -> u32;
    }
    #[link(name = "version")]
    extern "system" {
        fn GetFileVersionInfoSizeW(filename: *const u16, handle: *mut u32) -> u32;
        fn GetFileVersionInfoW(
            filename: *const u16,
            handle: u32,
            size: u32,
            data: *mut c_void,
        ) -> i32;
        fn VerQueryValueW(
            data: *const c_void,
            block: *const u16,
            value: *mut *mut c_void,
            size: *mut u32,
        ) -> i32;
    }
    let name: Vec<u16> = "conpty.dll\0".encode_utf16().collect();
    // All buffers live through their calls; returned version data is copied before allocation drops.
    unsafe {
        let module = GetModuleHandleW(name.as_ptr());
        if module.is_null() {
            return None;
        }
        let mut path = vec![0u16; 32768];
        let length = GetModuleFileNameW(module, path.as_mut_ptr(), path.len() as u32) as usize;
        if length == 0 || length >= path.len() {
            return None;
        }
        path.truncate(length + 1);
        let mut ignored = 0;
        let length = GetFileVersionInfoSizeW(path.as_ptr(), &mut ignored);
        if length == 0 {
            return None;
        }
        let mut data = vec![0u8; length as usize];
        if GetFileVersionInfoW(path.as_ptr(), 0, length, data.as_mut_ptr().cast()) == 0 {
            return None;
        }
        let mut value = std::ptr::null_mut();
        let mut size = 0;
        if VerQueryValueW(
            data.as_ptr().cast(),
            [92u16, 0].as_ptr(),
            &mut value,
            &mut size,
        ) == 0
            || value.is_null()
            || size < 13 * 4
        {
            return None;
        }
        let info = std::ptr::read_unaligned(value.cast::<[u32; 13]>());
        if info[0] != 0xfeef04bd {
            return None;
        }
        Some([
            (info[2] >> 16) as u16,
            info[2] as u16,
            (info[3] >> 16) as u16,
            info[3] as u16,
        ])
    }
}

fn load_library(path: &Path) -> Result<(), String> {
    use std::os::windows::ffi::OsStrExt;

    let wide: Vec<u16> = path
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    #[link(name = "kernel32")]
    extern "system" {
        fn LoadLibraryW(lp_file_name: *const u16) -> *mut std::ffi::c_void;
    }

    let handle = unsafe { LoadLibraryW(wide.as_ptr()) };
    if handle.is_null() {
        return Err(format!("{}", std::io::Error::last_os_error()));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cursor_sync_requires_a_qualified_loaded_version() {
        assert!(!version_supports_cursor_sync(None));
        assert!(!version_supports_cursor_sync(Some([1, 24, 2607, 10001])));
        assert!(!version_supports_cursor_sync(Some([1, 25, 2611, 9000])));
        assert!(version_supports_cursor_sync(Some([1, 25, 2611, 9001])));
        assert!(version_supports_cursor_sync(Some([1, 26, 0, 0])));
    }

    #[test]
    fn loaded_pair_exposes_its_actual_cursor_capability() {
        if find_conpty_dir().is_none() {
            return;
        }
        preload_sideloaded_conpty();
        let version =
            loaded_conpty_version().expect("bundled ConPTY has readable file version metadata");
        assert_eq!(
            supports_cursor_sync(),
            version_supports_cursor_sync(Some(version))
        );
    }

    #[test]
    fn arch_dir_matches_target() {
        if cfg!(target_arch = "aarch64") {
            assert_eq!(conpty_arch_dir(), "arm64");
        } else {
            assert_eq!(conpty_arch_dir(), "x64");
        }
    }

    #[test]
    fn search_dirs_include_exe_and_resources() {
        let dirs = conpty_search_dirs();
        assert!(!dirs.is_empty());
        let rendered: Vec<String> = dirs
            .iter()
            .map(|d| d.to_string_lossy().replace('\\', "/"))
            .collect();
        assert!(
            rendered.iter().any(|d| d.contains("/conpty/")
                || d.ends_with("/conpty")
                || d.contains("vendor/conpty")),
            "expected a conpty vendor path, got {rendered:?}"
        );
    }
}
