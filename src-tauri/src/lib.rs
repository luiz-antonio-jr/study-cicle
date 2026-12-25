mod notifications;
mod security;
mod tray;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;
use std::time::Duration;
use tauri::Manager;

static ALARM_WAV: OnceLock<Vec<u8>> = OnceLock::new();
const ALARM_COOLDOWN: Duration = Duration::from_millis(1000);
const NOTIFICATION_COOLDOWN: Duration = Duration::from_millis(400);

struct IpcRateLimiters {
    alarm: security::CooldownLimiter,
    alarm_available: AtomicBool,
    notification: security::CooldownLimiter,
}

impl Default for IpcRateLimiters {
    fn default() -> Self {
        Self {
            alarm: security::CooldownLimiter::new(ALARM_COOLDOWN),
            alarm_available: AtomicBool::new(false),
            notification: security::CooldownLimiter::new(NOTIFICATION_COOLDOWN),
        }
    }
}

fn build_alarm_wav() -> Vec<u8> {
    let sample_rate: u32 = 44_100;
    let duration_secs: f64 = 1.75;
    let num_samples = (sample_rate as f64 * duration_secs) as usize;

    // Two crisp pleasant bell bursts: C5 -> E5 -> G5
    let notes: &[(f64, f64, f64)] = &[
        (523.25, 0.00, 0.34),
        (659.25, 0.14, 0.36),
        (783.99, 0.28, 0.48),
        (523.25, 0.86, 0.34),
        (659.25, 1.00, 0.36),
        (783.99, 1.14, 0.56),
    ];

    let data_bytes = (num_samples * 2) as u32;
    let mut wav = Vec::with_capacity(44 + data_bytes as usize);

    // RIFF/WAVE header (PCM, 1 channel, 44.1kHz, 16-bit LE)
    wav.extend_from_slice(b"RIFF");
    wav.extend_from_slice(&(36 + data_bytes).to_le_bytes());
    wav.extend_from_slice(b"WAVE");
    wav.extend_from_slice(b"fmt ");
    wav.extend_from_slice(&16u32.to_le_bytes());
    wav.extend_from_slice(&1u16.to_le_bytes()); // PCM
    wav.extend_from_slice(&1u16.to_le_bytes()); // mono
    wav.extend_from_slice(&sample_rate.to_le_bytes());
    wav.extend_from_slice(&(sample_rate * 2).to_le_bytes()); // byte rate
    wav.extend_from_slice(&2u16.to_le_bytes()); // block align
    wav.extend_from_slice(&16u16.to_le_bytes()); // bits per sample
    wav.extend_from_slice(b"data");
    wav.extend_from_slice(&data_bytes.to_le_bytes());

    let two_pi = std::f64::consts::TAU;
    for i in 0..num_samples {
        let t = i as f64 / sample_rate as f64;
        let mut sample = 0.0f64;

        for &(freq, start, dur) in notes {
            let local = t - start;
            if local >= 0.0 && local <= dur {
                let attack = (local / 0.012).min(1.0);
                let decay = (-local * 5.2).exp();
                let env = attack * decay;
                // Fundamental + subtle second harmonic for a bell-like chime
                let wave = (two_pi * freq * local).sin()
                    + 0.25 * (two_pi * freq * 2.0 * local).sin();
                sample += 0.36 * env * wave;
            }
        }

        let clamped = sample.clamp(-0.95, 0.95);
        let pcm = (clamped * i16::MAX as f64) as i16;
        wav.extend_from_slice(&pcm.to_le_bytes());
    }

    wav
}

fn alarm_wav_bytes() -> &'static [u8] {
    ALARM_WAV.get_or_init(build_alarm_wav).as_slice()
}

#[cfg(target_os = "linux")]
fn play_native_alarm(cache_dir: Option<std::path::PathBuf>) -> bool {
    use std::path::PathBuf;
    use std::process::Command;

    let private_dir = cache_dir.or_else(|| {
        std::env::var_os("XDG_RUNTIME_DIR")
            .filter(|val| !val.is_empty())
            .map(|dir| PathBuf::from(dir).join("ciclo-de-estudos"))
    });

    let Some(dir) = private_dir else {
        return false;
    };

    let wav = alarm_wav_bytes();
    let Ok(path) = security::write_private_alarm_file(&dir, "ciclo-de-estudos-alarm.wav", wav)
    else {
        return false;
    };

    for player in ["pw-play", "paplay", "aplay"] {
        let mut cmd = Command::new(security::resolve_unix_binary(player));
        cmd.arg(&path);
        if security::spawn_and_reap(cmd) {
            return true;
        }
    }

    false
}

#[cfg(target_os = "windows")]
fn play_native_alarm(_cache_dir: Option<std::path::PathBuf>) -> bool {
    use std::ffi::c_void;

    #[link(name = "winmm")]
    extern "system" {
        fn PlaySoundW(psz_sound: *const c_void, hmod: *mut c_void, fdw_sound: u32) -> i32;
    }

    const SND_ASYNC: u32 = 0x0001;
    const SND_NODEFAULT: u32 = 0x0002;
    const SND_MEMORY: u32 = 0x0004;

    let wav = alarm_wav_bytes();
    // Safety: `wav` lives in a `'static` `OnceLock<Vec<u8>>`, so the pointer
    // remains valid for the entire duration of async playback.
    let result = unsafe {
        PlaySoundW(
            wav.as_ptr() as *const c_void,
            std::ptr::null_mut(),
            SND_MEMORY | SND_ASYNC | SND_NODEFAULT,
        )
    };
    result != 0
}

#[cfg(not(any(target_os = "linux", target_os = "windows")))]
fn play_native_alarm(_cache_dir: Option<std::path::PathBuf>) -> bool {
    false
}

#[tauri::command]
fn play_alarm(app: tauri::AppHandle, limiters: tauri::State<'_, IpcRateLimiters>) -> bool {
    if !limiters.alarm.try_acquire() {
        return limiters.alarm_available.load(Ordering::Relaxed);
    }
    let cache_dir = app.path().app_cache_dir().ok();
    let played = play_native_alarm(cache_dir);
    if played {
        limiters.alarm_available.store(true, Ordering::Relaxed);
    }
    played
}

#[tauri::command]
fn send_notification(
    limiters: tauri::State<'_, IpcRateLimiters>,
    title: String,
    body: String,
) -> bool {
    if !limiters.notification.try_acquire() {
        return false;
    }
    notifications::send_native_notification(&title, &body)
}

#[tauri::command]
fn update_tray_status(
    app: tauri::AppHandle,
    state: tauri::State<'_, tray::TrayRuntimeState>,
    status: tray::TrayPomodoroStatus,
) -> bool {
    tray::apply_tray_status(&app, &state, &status)
}

#[tauri::command]
fn set_minimize_to_tray(state: tauri::State<'_, tray::TrayRuntimeState>, enabled: bool) -> bool {
    state.set_minimize_to_tray(enabled);
    enabled
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(IpcRateLimiters::default())
        .manage(tray::TrayRuntimeState::default())
        .setup(|app| {
            if let Err(err) = tray::setup_tray(app) {
                eprintln!("failed to initialize system tray: {err}");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let state = window.app_handle().state::<tray::TrayRuntimeState>();
                if tray::should_hide_on_close(state.minimize_to_tray(), state.is_quitting()) {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            play_alarm,
            send_notification,
            update_tray_status,
            set_minimize_to_tray
        ])
        .run(tauri::generate_context!())
        .expect("error while running Ciclo de Estudos");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn alarm_wav_has_valid_riff_pcm_header() {
        let wav = build_alarm_wav();
        assert!(wav.len() > 44);
        assert_eq!(&wav[0..4], b"RIFF");
        assert_eq!(&wav[8..12], b"WAVE");
        assert_eq!(&wav[12..16], b"fmt ");
        assert_eq!(&wav[36..40], b"data");

        let audio_format = u16::from_le_bytes([wav[20], wav[21]]);
        let channels = u16::from_le_bytes([wav[22], wav[23]]);
        let sample_rate = u32::from_le_bytes([wav[24], wav[25], wav[26], wav[27]]);
        let byte_rate = u32::from_le_bytes([wav[28], wav[29], wav[30], wav[31]]);
        let block_align = u16::from_le_bytes([wav[32], wav[33]]);
        let bits_per_sample = u16::from_le_bytes([wav[34], wav[35]]);
        let riff_size = u32::from_le_bytes([wav[4], wav[5], wav[6], wav[7]]);
        let data_size = u32::from_le_bytes([wav[40], wav[41], wav[42], wav[43]]);

        assert_eq!(audio_format, 1);
        assert_eq!(channels, 1);
        assert_eq!(sample_rate, 44_100);
        assert_eq!(byte_rate, 44_100 * 2);
        assert_eq!(block_align, 2);
        assert_eq!(bits_per_sample, 16);
        assert_eq!(data_size as usize, wav.len() - 44);
        assert_eq!(riff_size, 36 + data_size);
    }

    #[test]
    fn alarm_wav_has_non_silent_clamped_samples() {
        let wav = build_alarm_wav();
        let max_allowed = (0.95 * i16::MAX as f64).ceil() as i16;
        let mut has_non_zero = false;

        for chunk in wav[44..].chunks_exact(2) {
            let sample = i16::from_le_bytes([chunk[0], chunk[1]]);
            assert!(
                sample.abs() <= max_allowed,
                "sample {sample} exceeded clamp limit {max_allowed}"
            );
            if sample != 0 {
                has_non_zero = true;
            }
        }

        assert!(has_non_zero, "alarm WAV should contain audible samples");
    }

    #[test]
    fn alarm_wav_bytes_is_cached_and_consistent() {
        let first = alarm_wav_bytes();
        let second = alarm_wav_bytes();
        assert_eq!(first.as_ptr(), second.as_ptr());
        assert_eq!(first.len(), second.len());
    }
}
