use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[cfg(any(target_os = "windows", test))]
use std::ffi::OsStr;

#[cfg(any(target_os = "linux", test))]
use std::fs::{self, DirBuilder, OpenOptions};
#[cfg(not(any(target_os = "linux", test)))]
use std::fs::{self, OpenOptions};
#[cfg(any(target_os = "linux", test))]
use std::io::{self, Read, Write};
#[cfg(not(any(target_os = "linux", test)))]
use std::io::Write;
#[cfg(any(target_os = "linux", test))]
use std::os::unix::fs::{DirBuilderExt, MetadataExt, OpenOptionsExt, PermissionsExt};
#[cfg(any(target_os = "linux", test))]
use std::sync::atomic::AtomicU64;

#[cfg(any(target_os = "linux", test))]
static TEMP_FILE_COUNTER: AtomicU64 = AtomicU64::new(0);

const MAX_CONCURRENT_CHILDREN: usize = 4;
pub const MAX_BACKUP_BYTES: usize = 5 * 1024 * 1024;
const MAX_BACKUP_FILENAME_LENGTH: usize = 80;
const CHILD_REAP_TIMEOUT: Duration = Duration::from_secs(15);
const CHILD_REAP_POLL_INTERVAL: Duration = Duration::from_millis(50);
static ACTIVE_CHILDREN: AtomicUsize = AtomicUsize::new(0);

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

/// Atomically reserves a concurrency slot if active count is strictly below `max`.
pub fn try_acquire_child_slot(counter: &AtomicUsize, max: usize) -> bool {
    counter
        .try_update(Ordering::AcqRel, Ordering::Acquire, |current| {
            (current < max).then_some(current + 1)
        })
        .is_ok()
}

struct ChildSlotGuard(&'static AtomicUsize);

impl Drop for ChildSlotGuard {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::AcqRel);
    }
}

/// Waits for a spawned child process up to `timeout`; terminates and reaps it on expiry
/// so hung helpers never permanently exhaust concurrency slots.
pub fn wait_with_timeout(child: &mut Child, timeout: Duration) -> bool {
    let start = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(_)) => return true,
            Ok(None) => {
                let elapsed = start.elapsed();
                if elapsed >= timeout {
                    let _ = child.kill();
                    let _ = child.wait();
                    return false;
                }
                let remaining = timeout.saturating_sub(elapsed);
                std::thread::sleep(CHILD_REAP_POLL_INTERVAL.min(remaining));
            }
            Err(_) => {
                let _ = child.kill();
                let _ = child.wait();
                return false;
            }
        }
    }
}

/// Spawns a child process with detached stdio and reaps it on a background thread
/// so finished processes never remain as zombies, capped to a bounded concurrency limit.
pub fn spawn_and_reap(mut cmd: Command) -> bool {
    if !try_acquire_child_slot(&ACTIVE_CHILDREN, MAX_CONCURRENT_CHILDREN) {
        return false;
    }
    let guard = ChildSlotGuard(&ACTIVE_CHILDREN);

    let Ok(child) = cmd
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
    else {
        return false;
    };

    let shared_child: Arc<Mutex<Option<Child>>> = Arc::new(Mutex::new(Some(child)));
    let reaper_child = Arc::clone(&shared_child);

    let spawn_result = std::thread::Builder::new()
        .name("child-reaper".to_string())
        .spawn(move || {
            let _slot_guard = guard;
            let maybe_child = match reaper_child.lock() {
                Ok(mut lock) => lock.take(),
                Err(poisoned) => poisoned.into_inner().take(),
            };
            if let Some(mut proc_handle) = maybe_child {
                let _ = wait_with_timeout(&mut proc_handle, CHILD_REAP_TIMEOUT);
            }
        });

    if spawn_result.is_err() {
        let maybe_child = match shared_child.lock() {
            Ok(mut lock) => lock.take(),
            Err(poisoned) => poisoned.into_inner().take(),
        };
        if let Some(mut proc_handle) = maybe_child {
            let _ = wait_with_timeout(&mut proc_handle, CHILD_REAP_TIMEOUT);
        }
        // `guard` was already dropped with the rejected thread closure
        return false;
    }

    true
}

/// Resolves a Unix executable strictly inside `trusted_dirs`, requiring a regular file
/// (allowing standard distro symlinks), executable permissions, and no world-writable bit.
#[cfg(any(unix, test))]
pub fn resolve_unix_binary_in(name: &str, trusted_dirs: &[&Path]) -> Option<PathBuf> {
    if name.is_empty() || name.contains('/') || name.contains('\0') {
        return None;
    }

    for dir in trusted_dirs {
        let candidate = dir.join(name);
        let Ok(meta) = std::fs::metadata(&candidate) else {
            continue;
        };
        if !meta.is_file() {
            continue;
        }
        #[cfg(unix)]
        {
            let mode = meta.permissions().mode();
            if (mode & 0o111) == 0 || (mode & 0o002) != 0 {
                continue;
            }
        }
        return Some(candidate);
    }

    None
}

#[cfg(target_os = "linux")]
pub fn resolve_unix_binary(name: &str) -> Option<PathBuf> {
    let dirs: Vec<&Path> = TRUSTED_UNIX_BIN_DIRS.iter().map(Path::new).collect();
    resolve_unix_binary_in(name, &dirs)
}

#[cfg(any(target_os = "windows", test))]
pub fn resolve_windows_powershell_from(system_root: Option<&OsStr>) -> Option<PathBuf> {
    let root = system_root?;
    if root.is_empty() {
        return None;
    }
    Some(
        PathBuf::from(root)
            .join("System32")
            .join("WindowsPowerShell")
            .join("v1.0")
            .join("powershell.exe"),
    )
}

#[cfg(target_os = "windows")]
fn windows_system_root() -> Option<std::ffi::OsString> {
    use std::os::windows::ffi::OsStringExt;

    #[link(name = "kernel32")]
    extern "system" {
        fn GetSystemWindowsDirectoryW(lp_buffer: *mut u16, u_size: u32) -> u32;
    }

    let mut buf = [0u16; 512];
    // Safety: `buf` is valid writable memory of length `buf.len()` `u16` elements.
    let len = unsafe { GetSystemWindowsDirectoryW(buf.as_mut_ptr(), buf.len() as u32) };
    if len == 0 || (len as usize) >= buf.len() {
        return None;
    }
    Some(std::ffi::OsString::from_wide(&buf[..len as usize]))
}

#[cfg(target_os = "windows")]
pub fn resolve_windows_powershell() -> Option<PathBuf> {
    let candidate = resolve_windows_powershell_from(windows_system_root().as_deref())?;
    candidate.is_file().then_some(candidate)
}

#[cfg(any(target_os = "linux", test))]
fn set_unix_mode(path: &Path, mode: u32) -> io::Result<()> {
    let perms = fs::Permissions::from_mode(mode);
    fs::set_permissions(path, perms)
}

#[cfg(any(target_os = "linux", test))]
fn ensure_real_directory(dir: &Path) -> io::Result<()> {
    match fs::symlink_metadata(dir) {
        Ok(meta) => {
            if meta.file_type().is_symlink() || !meta.file_type().is_dir() {
                return Err(io::Error::new(
                    io::ErrorKind::InvalidInput,
                    "refusing to use non-directory or symlink alarm directory",
                ));
            }
            Ok(())
        }
        Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(err) => Err(err),
    }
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

    ensure_real_directory(dir)?;
    DirBuilder::new().recursive(true).mode(0o700).create(dir)?;
    let post_create_meta = fs::symlink_metadata(dir)?;
    if post_create_meta.file_type().is_symlink() || !post_create_meta.file_type().is_dir() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "refusing to use non-directory or symlink alarm directory",
        ));
    }
    set_unix_mode(dir, 0o700)?;

    let target = dir.join(filename);
    match fs::symlink_metadata(&target) {
        Ok(link_meta) => {
            if link_meta.file_type().is_symlink() || !link_meta.file_type().is_file() {
                return Err(io::Error::new(
                    io::ErrorKind::InvalidInput,
                    "refusing to use non-regular or symlink alarm file",
                ));
            }
            let mut existing = OpenOptions::new().read(true).open(&target)?;
            let file_meta = existing.metadata()?;
            if !file_meta.is_file()
                || file_meta.dev() != link_meta.dev()
                || file_meta.ino() != link_meta.ino()
            {
                return Err(io::Error::new(
                    io::ErrorKind::InvalidInput,
                    "alarm file changed during verification",
                ));
            }
            let mut existing_data = Vec::new();
            if existing.read_to_end(&mut existing_data).is_ok()
                && existing_data.as_slice() == data
            {
                existing.set_permissions(fs::Permissions::from_mode(0o600))?;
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

/// Validates and sanitizes a backup filename to ASCII `[A-Za-z0-9_-]` + `.json`.
pub fn sanitize_backup_filename(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.len() > MAX_BACKUP_FILENAME_LENGTH {
        return Err("Nome de arquivo de backup inválido.".to_string());
    }
    if trimmed.starts_with('.')
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains("..")
        || trimmed.contains('\0')
    {
        return Err("Nome de arquivo de backup contém caracteres não permitidos.".to_string());
    }
    let Some(stem) = trimmed.strip_suffix(".json") else {
        return Err("O arquivo de backup precisa ter extensão .json.".to_string());
    };
    if stem.is_empty()
        || !stem
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
    {
        return Err("Nome de arquivo de backup contém caracteres inválidos.".to_string());
    }
    Ok(format!("{stem}.json"))
}

/// Writes a validated JSON backup to `dir` without overwriting existing files or following symlinks.
pub fn write_unique_backup_file(
    dir: &Path,
    filename: &str,
    content: &str,
) -> Result<PathBuf, String> {
    if content.len() > MAX_BACKUP_BYTES {
        return Err("O backup excede o limite máximo de 5 MB.".to_string());
    }
    if serde_json::from_str::<serde_json::Value>(content).is_err() {
        return Err("Conteúdo JSON de backup inválido.".to_string());
    }

    let safe_name = sanitize_backup_filename(filename)?;
    let dir_meta =
        fs::symlink_metadata(dir).map_err(|_| "Pasta de destino inacessível.".to_string())?;
    if !dir_meta.is_dir() {
        return Err("Pasta de destino inválida para salvar o backup.".to_string());
    }

    let stem = safe_name.strip_suffix(".json").unwrap_or("backup");
    for suffix in 1..=99u32 {
        let candidate_name = if suffix == 1 {
            safe_name.clone()
        } else {
            format!("{stem}-{suffix}.json")
        };
        let target = dir.join(&candidate_name);

        let mut options = OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        options.mode(0o600);

        match options.open(&target) {
            Ok(mut file) => {
                if file
                    .write_all(content.as_bytes())
                    .and_then(|()| file.sync_all())
                    .is_err()
                {
                    drop(file);
                    let _ = fs::remove_file(&target);
                    return Err("Não foi possível gravar o arquivo de backup.".to_string());
                }
                return Ok(target);
            }
            Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(_) => return Err("Não foi possível criar o arquivo de backup.".to_string()),
        }
    }

    Err("Não foi possível encontrar um nome disponível para salvar o backup.".to_string())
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

    #[cfg(unix)]
    #[test]
    fn resolve_unix_binary_prefers_trusted_dir_and_returns_none_when_missing() {
        let dir = unique_test_dir("bin");
        fs::create_dir_all(&dir).expect("create test bin dir");

        let bin_path = dir.join("fake-player");
        fs::write(&bin_path, b"#!/bin/sh\n").expect("write fake binary");
        fs::set_permissions(&bin_path, fs::Permissions::from_mode(0o755))
            .expect("chmod fake binary");

        let non_exec_path = dir.join("non-exec-player");
        fs::write(&non_exec_path, b"#!/bin/sh\n").expect("write non-exec file");
        fs::set_permissions(&non_exec_path, fs::Permissions::from_mode(0o644))
            .expect("chmod non-exec file");

        let world_writable_path = dir.join("writable-player");
        fs::write(&world_writable_path, b"#!/bin/sh\n").expect("write writable file");
        fs::set_permissions(&world_writable_path, fs::Permissions::from_mode(0o777))
            .expect("chmod writable file");

        assert_eq!(
            resolve_unix_binary_in("fake-player", &[dir.as_path()]),
            Some(bin_path)
        );
        assert_eq!(
            resolve_unix_binary_in("non-exec-player", &[dir.as_path()]),
            None
        );
        assert_eq!(
            resolve_unix_binary_in("writable-player", &[dir.as_path()]),
            None
        );
        assert_eq!(
            resolve_unix_binary_in("nonexistent-player", &[dir.as_path()]),
            None
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn resolve_windows_powershell_builds_system32_path_and_returns_none_when_missing() {
        let resolved = resolve_windows_powershell_from(Some(OsStr::new("C:\\Windows")))
            .expect("expected resolved PowerShell path");
        let rendered = resolved.to_string_lossy();
        assert!(rendered.contains("C:\\Windows"));
        assert!(rendered.contains("System32"));
        assert!(rendered.contains("WindowsPowerShell"));
        assert!(rendered.contains("v1.0"));
        assert!(rendered.ends_with("powershell.exe"));

        assert_eq!(resolve_windows_powershell_from(None), None);
        assert_eq!(resolve_windows_powershell_from(Some(OsStr::new(""))), None);
    }

    #[test]
    fn try_acquire_child_slot_enforces_concurrency_cap() {
        let counter = AtomicUsize::new(0);
        assert!(try_acquire_child_slot(&counter, 2));
        assert!(try_acquire_child_slot(&counter, 2));
        assert!(!try_acquire_child_slot(&counter, 2));
        assert_eq!(counter.load(Ordering::Acquire), 2);
        counter.fetch_sub(1, Ordering::AcqRel);
        assert!(try_acquire_child_slot(&counter, 2));
    }

    #[cfg(unix)]
    #[test]
    fn wait_with_timeout_returns_true_for_fast_child() {
        let dirs = [Path::new("/usr/bin"), Path::new("/bin")];
        let Some(true_bin) = resolve_unix_binary_in("true", &dirs) else {
            return;
        };
        let mut child = Command::new(true_bin)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn true");
        assert!(wait_with_timeout(&mut child, Duration::from_secs(2)));
    }

    #[cfg(unix)]
    #[test]
    fn wait_with_timeout_kills_hung_child_after_deadline() {
        let dirs = [Path::new("/usr/bin"), Path::new("/bin")];
        let Some(sleep_bin) = resolve_unix_binary_in("sleep", &dirs) else {
            return;
        };
        let mut child = Command::new(sleep_bin)
            .arg("10")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn sleep");
        let start = Instant::now();
        assert!(!wait_with_timeout(&mut child, Duration::from_millis(50)));
        assert!(start.elapsed() < Duration::from_secs(2));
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

    #[cfg(unix)]
    #[test]
    fn write_private_alarm_file_refuses_symlink_directory() {
        let base = unique_test_dir("alarm-symlink-dir");
        let real_dir = base.join("real");
        fs::create_dir_all(&real_dir).expect("create real dir");
        let link_dir = base.join("link");
        std::os::unix::fs::symlink(&real_dir, &link_dir).expect("create symlink dir");

        let err = write_private_alarm_file(&link_dir, "alarm.wav", b"RIFFpayload")
            .expect_err("symlink directory must be rejected");
        assert_eq!(err.kind(), io::ErrorKind::InvalidInput);
        assert!(!real_dir.join("alarm.wav").exists());

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn sanitize_backup_filename_accepts_safe_names_and_rejects_traversal() {
        assert_eq!(
            sanitize_backup_filename("ciclo-de-estudos-backup-2026-12-28.json"),
            Ok("ciclo-de-estudos-backup-2026-12-28.json".to_string())
        );
        assert!(sanitize_backup_filename("../evil.json").is_err());
        assert!(sanitize_backup_filename("sub/backup.json").is_err());
        assert!(sanitize_backup_filename("sub\\backup.json").is_err());
        assert!(sanitize_backup_filename(".hidden.json").is_err());
        assert!(sanitize_backup_filename("backup.txt").is_err());
        assert!(sanitize_backup_filename("backup with spaces.json").is_err());
        assert!(sanitize_backup_filename("").is_err());
        assert!(sanitize_backup_filename(&format!("{}.json", "a".repeat(85))).is_err());
    }

    #[test]
    fn write_unique_backup_file_avoids_collisions_and_rejects_bad_payloads() {
        let dir = unique_test_dir("backup-ok");
        fs::create_dir_all(&dir).expect("create test backup dir");

        let valid_json = r#"{"format":"study-cycle-backup","schemaVersion":2}"#;
        let first =
            write_unique_backup_file(&dir, "backup-2026-12-28.json", valid_json).expect("first");
        let second =
            write_unique_backup_file(&dir, "backup-2026-12-28.json", valid_json).expect("second");

        assert_eq!(first, dir.join("backup-2026-12-28.json"));
        assert_eq!(second, dir.join("backup-2026-12-28-2.json"));
        assert_eq!(fs::read_to_string(&first).expect("read first"), valid_json);
        assert_eq!(fs::read_to_string(&second).expect("read second"), valid_json);

        assert!(write_unique_backup_file(&dir, "bad.json", "{not-json").is_err());
        assert!(
            write_unique_backup_file(&dir, "huge.json", &format!("\"{}\"", "x".repeat(MAX_BACKUP_BYTES)))
                .is_err()
        );
        assert!(write_unique_backup_file(&dir, "../escape.json", valid_json).is_err());

        let _ = fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn write_unique_backup_file_skips_existing_symlink_without_overwriting_target() {
        let dir = unique_test_dir("backup-symlink");
        fs::create_dir_all(&dir).expect("create test backup dir");
        let victim = dir.join("victim.txt");
        fs::write(&victim, "original").expect("write victim");
        let link = dir.join("backup-2026-12-28.json");
        std::os::unix::fs::symlink(&victim, &link).expect("create symlink");

        let valid_json = r#"{"ok":true}"#;
        let saved =
            write_unique_backup_file(&dir, "backup-2026-12-28.json", valid_json).expect("saved");
        assert_eq!(saved, dir.join("backup-2026-12-28-2.json"));
        assert_eq!(fs::read_to_string(&victim).expect("read victim"), "original");

        let _ = fs::remove_dir_all(&dir);
    }
}
