use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

#[cfg(any(target_os = "windows", test))]
use std::ffi::OsStr;

#[cfg(any(target_os = "linux", test))]
use std::fs::{self, DirBuilder, OpenOptions};
#[cfg(any(target_os = "linux", test))]
use std::io::{self, Write};
#[cfg(any(target_os = "linux", test))]
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt, PermissionsExt};
#[cfg(any(target_os = "linux", test))]
use std::sync::atomic::{AtomicU64, Ordering};

#[cfg(any(target_os = "linux", test))]
static TEMP_FILE_COUNTER: AtomicU64 = AtomicU64::new(0);

#[cfg(target_os = "linux")]
const TRUSTED_UNIX_BIN_DIRS: &[&str] = &["/usr/bin", "/bin", "/usr/local/bin"];

/// Simple cooldown rate limiter to prevent IPC-triggered process storms.
pub struct CooldownLimiter {
    min_interval: Duration,
    last_allowed: Mutex<Option<Instant>>,
}

impl CooldownLimiter {
    pub fn new(min_interval: Duration) -> Self {
        Self {
            min_interval,
            last_allowed: Mutex::new(None),
        }
    }

    pub fn try_acquire(&self) -> bool {
        self.try_acquire_at(Instant::now())
    }

    pub fn try_acquire_at(&self, now: Instant) -> bool {
        let mut guard = match self.last_allowed.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };

        if let Some(last) = *guard {
            if now.saturating_duration_since(last) < self.min_interval {
                return false;
            }
        }

        *guard = Some(now);
        true
    }
}

/// Spawns a child process with detached stdio and reaps it on a background thread
/// so finished processes never remain as zombies.
pub fn spawn_and_reap(mut cmd: Command) -> bool {
    let Ok(mut child) = cmd
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
    else {
        return false;
    };

    let _ = std::thread::Builder::new()
        .name("child-reaper".to_string())
        .spawn(move || {
            let _ = child.wait();
        });

    true
}

#[cfg(any(unix, test))]
pub fn resolve_unix_binary_in(name: &str, trusted_dirs: &[&Path]) -> PathBuf {
    for dir in trusted_dirs {
        let candidate = dir.join(name);
        if candidate.is_file() {
            return candidate;
        }
    }
    PathBuf::from(name)
}

#[cfg(target_os = "linux")]
pub fn resolve_unix_binary(name: &str) -> PathBuf {
    let dirs: Vec<&Path> = TRUSTED_UNIX_BIN_DIRS.iter().map(Path::new).collect();
    resolve_unix_binary_in(name, &dirs)
}

#[cfg(any(target_os = "windows", test))]
pub fn resolve_windows_powershell_from(system_root: Option<&OsStr>) -> PathBuf {
    if let Some(root) = system_root {
        if !root.is_empty() {
            let base = PathBuf::from(root);
            return base
                .join("System32")
                .join("WindowsPowerShell")
                .join("v1.0")
                .join("powershell.exe");
        }
    }
    PathBuf::from("powershell.exe")
}

#[cfg(target_os = "windows")]
pub fn resolve_windows_powershell() -> PathBuf {
    let candidate = resolve_windows_powershell_from(std::env::var_os("SystemRoot").as_deref());
    if candidate.is_file() {
        candidate
    } else {
        PathBuf::from("powershell.exe")
    }
}

#[cfg(any(target_os = "linux", test))]
fn set_unix_mode(path: &Path, mode: u32) -> io::Result<()> {
    let perms = fs::Permissions::from_mode(mode);
    fs::set_permissions(path, perms)
}

/// Writes or reuses an alarm WAV file inside a private `0700` directory with `0600`
/// permissions, refusing symlinks or non-regular files to mitigate TOCTOU/symlink attacks.
#[cfg(any(target_os = "linux", test))]
pub fn write_private_alarm_file(dir: &Path, filename: &str, data: &[u8]) -> io::Result<PathBuf> {
    if filename.is_empty() || filename.contains('/') || filename.contains('\0') {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "invalid alarm filename",
        ));
    }

    DirBuilder::new().recursive(true).mode(0o700).create(dir)?;
    set_unix_mode(dir, 0o700)?;

    let target = dir.join(filename);
    match fs::symlink_metadata(&target) {
        Ok(meta) => {
            if meta.file_type().is_symlink() || !meta.file_type().is_file() {
                return Err(io::Error::new(
                    io::ErrorKind::InvalidInput,
                    "refusing to use non-regular or symlink alarm file",
                ));
            }
            if fs::read(&target).ok().as_deref() == Some(data) {
                set_unix_mode(&target, 0o600)?;
                return Ok(target);
            }
        }
        Err(err) if err.kind() == io::ErrorKind::NotFound => {}
        Err(err) => return Err(err),
    }

    let seq = TEMP_FILE_COUNTER.fetch_add(1, Ordering::Relaxed);
    let tmp_name = format!(".{filename}.{}.{seq}.tmp", std::process::id());
    let tmp_path = dir.join(tmp_name);

    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(&tmp_path)?;

    if let Err(err) = file.write_all(data).and_then(|()| file.sync_all()) {
        drop(file);
        let _ = fs::remove_file(&tmp_path);
        return Err(err);
    }
    drop(file);

    if let Err(err) = fs::rename(&tmp_path, &target) {
        let _ = fs::remove_file(&tmp_path);
        return Err(err);
    }

    Ok(target)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn unique_test_dir(label: &str) -> PathBuf {
        let seq = TEMP_FILE_COUNTER.fetch_add(1, Ordering::Relaxed);
        std::env::temp_dir().join(format!(
            "ciclo-de-estudos-sec-test-{label}-{}-{seq}",
            std::process::id()
        ))
    }

    #[test]
    fn cooldown_limiter_enforces_minimum_interval() {
        let limiter = CooldownLimiter::new(Duration::from_millis(400));
        let start = Instant::now();

        assert!(limiter.try_acquire_at(start));
        assert!(!limiter.try_acquire_at(start + Duration::from_millis(100)));
        assert!(!limiter.try_acquire_at(start + Duration::from_millis(399)));
        assert!(limiter.try_acquire_at(start + Duration::from_millis(400)));
        assert!(!limiter.try_acquire_at(start + Duration::from_millis(600)));
        assert!(limiter.try_acquire_at(start + Duration::from_millis(850)));
    }

    #[test]
    fn resolve_unix_binary_prefers_trusted_dir_and_falls_back() {
        let dir = unique_test_dir("bin");
        fs::create_dir_all(&dir).expect("create test bin dir");
        let bin_path = dir.join("fake-player");
        fs::write(&bin_path, b"#!/bin/sh\n").expect("write fake binary");

        let resolved = resolve_unix_binary_in("fake-player", &[dir.as_path()]);
        assert_eq!(resolved, bin_path);

        let fallback = resolve_unix_binary_in("nonexistent-player", &[dir.as_path()]);
        assert_eq!(fallback, PathBuf::from("nonexistent-player"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn resolve_windows_powershell_builds_system32_path() {
        let resolved = resolve_windows_powershell_from(Some(OsStr::new("C:\\Windows")));
        let rendered = resolved.to_string_lossy();
        assert!(rendered.contains("C:\\Windows"));
        assert!(rendered.contains("System32"));
        assert!(rendered.contains("WindowsPowerShell"));
        assert!(rendered.contains("v1.0"));
        assert!(rendered.ends_with("powershell.exe"));

        assert_eq!(
            resolve_windows_powershell_from(None),
            PathBuf::from("powershell.exe")
        );
        assert_eq!(
            resolve_windows_powershell_from(Some(OsStr::new(""))),
            PathBuf::from("powershell.exe")
        );
    }

    #[cfg(unix)]
    #[test]
    fn write_private_alarm_file_writes_with_0600_and_reuses_matching_file() {
        let dir = unique_test_dir("alarm-ok");
        let data = b"RIFFfakewavdata";

        let path =
            write_private_alarm_file(&dir, "alarm.wav", data).expect("write private alarm file");
        assert_eq!(path, dir.join("alarm.wav"));
        assert_eq!(fs::read(&path).expect("read alarm file"), data);
        assert_eq!(
            fs::metadata(&dir).expect("dir meta").permissions().mode() & 0o777,
            0o700
        );
        assert_eq!(
            fs::metadata(&path).expect("file meta").permissions().mode() & 0o777,
            0o600
        );

        let mtime_before = fs::metadata(&path).expect("meta before").modified().ok();
        let reused = write_private_alarm_file(&dir, "alarm.wav", data).expect("reuse alarm file");
        assert_eq!(reused, path);
        let mtime_after = fs::metadata(&reused).expect("meta after").modified().ok();
        assert_eq!(mtime_before, mtime_after);

        let updated = b"RIFFupdateddata";
        write_private_alarm_file(&dir, "alarm.wav", updated).expect("update alarm file");
        assert_eq!(fs::read(&path).expect("read updated file"), updated);

        let _ = fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn write_private_alarm_file_refuses_symlink() {
        let dir = unique_test_dir("alarm-symlink");
        fs::create_dir_all(&dir).expect("create test dir");
        let victim = dir.join("victim.txt");
        let original_content = b"do-not-overwrite";
        fs::write(&victim, original_content).expect("write victim file");

        let link = dir.join("alarm.wav");
        std::os::unix::fs::symlink(&victim, &link).expect("create symlink");

        let err = write_private_alarm_file(&dir, "alarm.wav", b"RIFFpayload")
            .expect_err("symlink target must be rejected");
        assert_eq!(err.kind(), io::ErrorKind::InvalidInput);
        assert_eq!(fs::read(&victim).expect("read victim"), original_content);

        let _ = fs::remove_dir_all(&dir);
    }
}
