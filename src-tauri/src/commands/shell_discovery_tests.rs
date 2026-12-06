use super::{dedupe_local_shells_by_executable, DetectedShell};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};

static NEXT_FIXTURE: AtomicUsize = AtomicUsize::new(0);

struct Fixture(PathBuf);

impl Fixture {
    fn new() -> Self {
        let id = NEXT_FIXTURE.fetch_add(1, Ordering::Relaxed);
        let path =
            std::env::temp_dir().join(format!("zync-shell-discovery-{}-{id}", std::process::id()));
        std::fs::create_dir(&path).unwrap();
        Self(path)
    }

    fn path(&self, relative: &str) -> PathBuf {
        self.0.join(relative)
    }

    fn executable(&self, relative: &str) -> PathBuf {
        let path = self.path(relative);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, b"fixture shell").unwrap();
        path
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn shell(path: &Path) -> DetectedShell {
    DetectedShell {
        id: path.to_str().unwrap().to_string(),
        label: path.file_name().unwrap().to_str().unwrap().to_string(),
        icon: None,
    }
}

#[test]
fn symlink_aliases_keep_the_first_default_path() {
    let fixture = Fixture::new();
    let executable = fixture.executable("bash");
    let alias = fixture.path("bin/bash");
    std::fs::create_dir(alias.parent().unwrap()).unwrap();
    std::os::unix::fs::symlink(&executable, &alias).unwrap();

    let shells = dedupe_local_shells_by_executable(vec![shell(&alias), shell(&executable)]);
    assert_eq!(shells.len(), 1);
    assert_eq!(shells[0].id, alias.to_str().unwrap());
    assert_eq!(shells[0].label, "bash");
}

#[test]
fn hard_link_aliases_share_executable_identity() {
    let fixture = Fixture::new();
    let executable = fixture.executable("bash");
    let alias = fixture.path("bin/bash");
    std::fs::create_dir(alias.parent().unwrap()).unwrap();
    std::fs::hard_link(&executable, &alias).unwrap();

    let shells = dedupe_local_shells_by_executable(vec![shell(&executable), shell(&alias)]);
    assert_eq!(shells.len(), 1);
    assert_eq!(shells[0].id, executable.to_str().unwrap());
}

#[test]
fn distinct_same_named_executables_have_distinguishable_labels() {
    let fixture = Fixture::new();
    let default = fixture.executable("local/bash");
    let other = fixture.executable("system/bash");

    let shells = dedupe_local_shells_by_executable(vec![shell(&default), shell(&other)]);
    assert_eq!(shells.len(), 2);
    assert_eq!(shells[0].id, default.to_str().unwrap());
    assert_eq!(shells[1].id, other.to_str().unwrap());
    assert_eq!(shells[0].label, format!("bash ({})", default.display()));
    assert_eq!(shells[1].label, format!("bash ({})", other.display()));
}

#[test]
fn distinct_invocation_names_for_one_executable_remain_available() {
    let fixture = Fixture::new();
    let executable = fixture.executable("bash");
    let sh = fixture.path("sh");
    let restricted = fixture.path("rbash");
    std::os::unix::fs::symlink(&executable, &sh).unwrap();
    std::os::unix::fs::symlink(&executable, &restricted).unwrap();

    let shells =
        dedupe_local_shells_by_executable(vec![shell(&executable), shell(&sh), shell(&restricted)]);
    let labels: Vec<_> = shells.iter().map(|shell| shell.label.as_str()).collect();
    assert_eq!(labels, vec!["bash", "sh", "rbash"]);
}

#[test]
fn unresolved_paths_are_preserved_and_exact_duplicates_are_removed() {
    let fixture = Fixture::new();
    let first = fixture.path("missing/bash");
    let second = fixture.path("other/bash");

    let shells =
        dedupe_local_shells_by_executable(vec![shell(&first), shell(&second), shell(&first)]);
    assert_eq!(shells.len(), 2);
    assert_eq!(shells[0].id, first.to_str().unwrap());
    assert_eq!(shells[1].id, second.to_str().unwrap());
    assert_ne!(shells[0].label, shells[1].label);
}
