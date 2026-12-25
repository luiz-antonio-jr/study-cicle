use serde::Deserialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::menu::{MenuBuilder, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager};

pub const TRAY_ID: &str = "main-tray";
pub const MENU_SHOW_WINDOW_ID: &str = "tray_show_window";
pub const MENU_TOGGLE_POMODORO_ID: &str = "tray_toggle_pomodoro";
pub const MENU_QUIT_ID: &str = "tray_quit";
pub const EVENT_TRAY_TOGGLE_POMODORO: &str = "tray-toggle-pomodoro";

const APP_TITLE: &str = "Ciclo de Estudos";
const MAX_SUBJECT_CHARS: usize = 36;
const MAX_CLOCK_CHARS: usize = 24;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrayPomodoroStatus {
    pub is_open: bool,
    pub is_running: bool,
    pub is_overtime: bool,
    pub mode: String,
    pub clock_text: String,
    pub subject_name: Option<String>,
}

pub struct TrayRuntimeState {
    minimize_to_tray: AtomicBool,
    is_quitting: AtomicBool,
    toggle_menu_item: Mutex<Option<MenuItem<tauri::Wry>>>,
}

impl Default for TrayRuntimeState {
    fn default() -> Self {
        Self {
            minimize_to_tray: AtomicBool::new(true),
            is_quitting: AtomicBool::new(false),
            toggle_menu_item: Mutex::new(None),
        }
    }
}

impl TrayRuntimeState {
    pub fn minimize_to_tray(&self) -> bool {
        self.minimize_to_tray.load(Ordering::Relaxed)
    }

    pub fn set_minimize_to_tray(&self, enabled: bool) {
        self.minimize_to_tray.store(enabled, Ordering::Relaxed);
    }

    pub fn is_quitting(&self) -> bool {
        self.is_quitting.load(Ordering::Relaxed)
    }

    pub fn mark_quitting(&self) {
        self.is_quitting.store(true, Ordering::Relaxed);
    }

    fn set_toggle_menu_item(&self, item: MenuItem<tauri::Wry>) {
        if let Ok(mut guard) = self.toggle_menu_item.lock() {
            *guard = Some(item);
        }
    }

    fn update_toggle_menu_label(&self, label: &str) -> bool {
        if let Ok(guard) = self.toggle_menu_item.lock() {
            if let Some(item) = guard.as_ref() {
                return item.set_text(label).is_ok();
            }
        }
        false
    }
}

pub fn format_mode_label(mode: &str) -> &'static str {
    match mode {
        "focus" => "Foco",
        "shortBreak" => "Pausa curta",
        "longBreak" => "Pausa longa",
        _ => "Pomodoro",
    }
}

pub fn truncate_subject_name(name: &str, max_chars: usize) -> String {
    let sanitized = crate::notifications::sanitize_notification_text(name, usize::MAX);
    if sanitized.is_empty() || max_chars == 0 {
        return String::new();
    }
    let char_count = sanitized.chars().count();
    if char_count <= max_chars {
        return sanitized;
    }
    let mut truncated = sanitized
        .chars()
        .take(max_chars.saturating_sub(1))
        .collect::<String>();
    truncated.push('…');
    truncated
}

pub fn format_tray_tooltip(status: &TrayPomodoroStatus) -> String {
    if !status.is_open {
        return APP_TITLE.to_string();
    }

    let state_label = if status.is_overtime {
        if status.is_running {
            "Tempo extra".to_string()
        } else {
            "Tempo extra pausado".to_string()
        }
    } else {
        let mode_label = format_mode_label(&status.mode);
        if status.is_running {
            mode_label.to_string()
        } else {
            format!("{mode_label} pausado")
        }
    };

    let clock = crate::notifications::sanitize_notification_text(&status.clock_text, MAX_CLOCK_CHARS);
    let detail = if clock.is_empty() {
        state_label
    } else {
        format!("{state_label}: {clock}")
    };

    let subject = status
        .subject_name
        .as_deref()
        .map(|name| truncate_subject_name(name, MAX_SUBJECT_CHARS))
        .unwrap_or_default();

    if subject.is_empty() {
        format!("{APP_TITLE} — {detail}")
    } else {
        format!("{APP_TITLE} — {subject} ({detail})")
    }
}

pub fn format_toggle_menu_label(status: &TrayPomodoroStatus) -> &'static str {
    if status.is_running {
        "Pausar Pomodoro"
    } else {
        "Iniciar Pomodoro"
    }
}

pub fn should_hide_on_close(minimize_to_tray: bool, is_quitting: bool) -> bool {
    minimize_to_tray && !is_quitting
}

pub fn show_and_focus_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let show_item =
        MenuItem::with_id(app, MENU_SHOW_WINDOW_ID, "Abrir janela", true, None::<&str>)?;
    let toggle_item = MenuItem::with_id(
        app,
        MENU_TOGGLE_POMODORO_ID,
        "Iniciar Pomodoro",
        true,
        None::<&str>,
    )?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, MENU_QUIT_ID, "Sair", true, None::<&str>)?;

    let menu = MenuBuilder::new(app)
        .items(&[&show_item, &toggle_item, &separator, &quit_item])
        .build()?;

    let tray_state = app.state::<TrayRuntimeState>();
    tray_state.set_toggle_menu_item(toggle_item);

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .tooltip(APP_TITLE)
        .show_menu_on_left_click(false)
        .on_menu_event(|app_handle, event| match event.id.as_ref() {
            MENU_SHOW_WINDOW_ID => show_and_focus_main_window(app_handle),
            MENU_TOGGLE_POMODORO_ID => {
                let _ = app_handle.emit(EVENT_TRAY_TOGGLE_POMODORO, ());
            }
            MENU_QUIT_ID => {
                app_handle.state::<TrayRuntimeState>().mark_quitting();
                app_handle.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| match event {
            TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            }
            | TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } => {
                show_and_focus_main_window(tray.app_handle());
            }
            _ => {}
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

pub fn apply_tray_status(
    app: &tauri::AppHandle,
    state: &TrayRuntimeState,
    status: &TrayPomodoroStatus,
) -> bool {
    let tooltip = format_tray_tooltip(status);
    let menu_label = format_toggle_menu_label(status);
    let mut updated = false;

    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        if tray.set_tooltip(Some(tooltip)).is_ok() {
            updated = true;
        }
    }

    if state.update_toggle_menu_label(menu_label) {
        updated = true;
    }

    updated
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_status(
        is_open: bool,
        is_running: bool,
        is_overtime: bool,
        mode: &str,
        clock_text: &str,
        subject_name: Option<&str>,
    ) -> TrayPomodoroStatus {
        TrayPomodoroStatus {
            is_open,
            is_running,
            is_overtime,
            mode: mode.to_string(),
            clock_text: clock_text.to_string(),
            subject_name: subject_name.map(str::to_string),
        }
    }

    #[test]
    fn format_mode_label_maps_known_modes_and_fallback() {
        assert_eq!(format_mode_label("focus"), "Foco");
        assert_eq!(format_mode_label("shortBreak"), "Pausa curta");
        assert_eq!(format_mode_label("longBreak"), "Pausa longa");
        assert_eq!(format_mode_label("unknown"), "Pomodoro");
    }

    #[test]
    fn format_tray_tooltip_formats_all_pomodoro_states() {
        assert_eq!(
            format_tray_tooltip(&make_status(false, false, false, "focus", "", None)),
            "Ciclo de Estudos"
        );
        assert_eq!(
            format_tray_tooltip(&make_status(
                true,
                true,
                false,
                "focus",
                "24:50",
                Some("Química")
            )),
            "Ciclo de Estudos — Química (Foco: 24:50)"
        );
        assert_eq!(
            format_tray_tooltip(&make_status(
                true,
                false,
                false,
                "focus",
                "24:50",
                Some("Química")
            )),
            "Ciclo de Estudos — Química (Foco pausado: 24:50)"
        );
        assert_eq!(
            format_tray_tooltip(&make_status(
                true,
                true,
                false,
                "shortBreak",
                "04:10",
                Some("Física")
            )),
            "Ciclo de Estudos — Física (Pausa curta: 04:10)"
        );
        assert_eq!(
            format_tray_tooltip(&make_status(
                true,
                false,
                false,
                "longBreak",
                "12:00",
                Some("Biologia")
            )),
            "Ciclo de Estudos — Biologia (Pausa longa pausado: 12:00)"
        );
        assert_eq!(
            format_tray_tooltip(&make_status(
                true,
                true,
                true,
                "focus",
                "+01:15",
                Some("Matemática")
            )),
            "Ciclo de Estudos — Matemática (Tempo extra: +01:15)"
        );
        assert_eq!(
            format_tray_tooltip(&make_status(
                true,
                false,
                true,
                "focus",
                "+01:15",
                Some("Matemática")
            )),
            "Ciclo de Estudos — Matemática (Tempo extra pausado: +01:15)"
        );
        assert_eq!(
            format_tray_tooltip(&make_status(true, true, false, "focus", "   ", None)),
            "Ciclo de Estudos — Foco"
        );
        assert_eq!(
            format_tray_tooltip(&make_status(true, true, false, "focus", "10:00", None)),
            "Ciclo de Estudos — Foco: 10:00"
        );
    }

    #[test]
    fn truncate_subject_name_handles_unicode_safely() {
        let long_subject = "Direito Constitucional e Administrativo Avançado para Concursos";
        let truncated = truncate_subject_name(long_subject, 20);
        assert_eq!(truncated.chars().count(), 20);
        assert!(truncated.ends_with('…'));
        assert_eq!(truncate_subject_name("  História  ", 20), "História");
        assert_eq!(truncate_subject_name("   ", 20), "");
        assert_eq!(truncate_subject_name("Matemática", 0), "");
    }

    #[test]
    fn format_toggle_menu_label_reflects_running_state() {
        assert_eq!(
            format_toggle_menu_label(&make_status(true, true, false, "focus", "20:00", None)),
            "Pausar Pomodoro"
        );
        assert_eq!(
            format_toggle_menu_label(&make_status(true, false, false, "focus", "20:00", None)),
            "Iniciar Pomodoro"
        );
        assert_eq!(
            format_toggle_menu_label(&make_status(false, false, false, "focus", "", None)),
            "Iniciar Pomodoro"
        );
    }

    #[test]
    fn should_hide_on_close_checks_preference_and_quit_flag() {
        assert!(should_hide_on_close(true, false));
        assert!(!should_hide_on_close(true, true));
        assert!(!should_hide_on_close(false, false));
        assert!(!should_hide_on_close(false, true));
    }

    #[test]
    fn format_tray_tooltip_sanitizes_control_chars_and_bounds_clock_text() {
        let long_clock = "25:00\n\t\u{0007}123456789012345678901234567890";
        let tooltip = format_tray_tooltip(&make_status(
            true,
            true,
            false,
            "focus",
            long_clock,
            Some("História\n\tGeral\u{0007}"),
        ));
        assert!(!tooltip.contains('\n'));
        assert!(!tooltip.contains('\t'));
        assert!(!tooltip.contains('\u{0007}'));
        assert!(tooltip.contains("História Geral"));
        let expected_clock =
            crate::notifications::sanitize_notification_text(long_clock, MAX_CLOCK_CHARS);
        assert!(tooltip.contains(&expected_clock));
        assert_eq!(expected_clock.chars().count(), MAX_CLOCK_CHARS);
    }
}
