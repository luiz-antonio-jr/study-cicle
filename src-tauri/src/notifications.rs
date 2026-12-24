const MAX_TITLE_CHARS: usize = 120;
const MAX_BODY_CHARS: usize = 300;
#[cfg(any(target_os = "linux", test))]
const APP_NAME: &str = "Ciclo de Estudos";

pub fn sanitize_notification_text(input: &str, max_chars: usize) -> String {
    let mut normalized = String::with_capacity(input.len());
    let mut prev_space = false;

    for ch in input.trim().chars() {
        let mapped = if ch.is_control() || ch == '\n' || ch == '\r' || ch == '\t' {
            ' '
        } else {
            ch
        };
        if mapped == ' ' {
            if !prev_space && !normalized.is_empty() {
                normalized.push(' ');
                prev_space = true;
            }
        } else {
            normalized.push(mapped);
            prev_space = false;
        }
    }

    normalized
        .trim_end()
        .chars()
        .take(max_chars)
        .collect::<String>()
}

#[cfg(any(target_os = "linux", test))]
pub fn format_gvariant_string(input: &str) -> String {
    let mut escaped = String::with_capacity(input.len() + 2);
    escaped.push('\'');
    for ch in input.chars() {
        match ch {
            '\\' => escaped.push_str("\\\\"),
            '\'' => escaped.push_str("\\'"),
            _ => escaped.push(ch),
        }
    }
    escaped.push('\'');
    escaped
}

#[cfg(test)]
pub fn escape_xml_text(input: &str) -> String {
    let mut escaped = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '&' => escaped.push_str("&amp;"),
            '<' => escaped.push_str("&lt;"),
            '>' => escaped.push_str("&gt;"),
            '"' => escaped.push_str("&quot;"),
            '\'' => escaped.push_str("&apos;"),
            _ => escaped.push(ch),
        }
    }
    escaped
}

#[cfg(any(target_os = "windows", test))]
pub fn build_windows_toast_script() -> &'static str {
    concat!(
        "$title = $env:CICLO_NOTIF_TITLE; ",
        "$body = $env:CICLO_NOTIF_BODY; ",
        "$escTitle = [System.Security.SecurityElement]::Escape($title); ",
        "$escBody = [System.Security.SecurityElement]::Escape($body); ",
        "try { ",
        "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null; ",
        "[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] > $null; ",
        "$xml = New-Object Windows.Data.Xml.Dom.XmlDocument; ",
        "$template = \"<toast><visual><binding template='ToastGeneric'><text>$escTitle</text><text>$escBody</text></binding></visual></toast>\"; ",
        "$xml.LoadXml($template); ",
        "$toast = [Windows.UI.Notifications.ToastNotification]::new($xml); ",
        "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('com.luizantonio.ciclodeestudos').Show($toast); ",
        "} catch { ",
        "Add-Type -AssemblyName System.Windows.Forms; ",
        "Add-Type -AssemblyName System.Drawing; ",
        "$notify = New-Object System.Windows.Forms.NotifyIcon; ",
        "$notify.Icon = [System.Drawing.SystemIcons]::Information; ",
        "$notify.Visible = $true; ",
        "$notify.ShowBalloonTip(5000, $title, $body, [System.Windows.Forms.ToolTipIcon]::Info); ",
        "Start-Sleep -Seconds 6; ",
        "$notify.Dispose(); ",
        "}"
    )
}

#[cfg(target_os = "linux")]
fn dispatch_native_notification(title: &str, body: &str) -> bool {
    use std::process::{Command, Stdio};

    let notify_send_ok = Command::new("notify-send")
        .args(["--app-name", APP_NAME, "--", title, body])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .is_ok();

    if notify_send_ok {
        return true;
    }

    Command::new("gdbus")
        .args([
            "call",
            "--session",
            "--dest",
            "org.freedesktop.Notifications",
            "--object-path",
            "/org/freedesktop/Notifications",
            "--method",
            "org.freedesktop.Notifications.Notify",
            &format_gvariant_string(APP_NAME),
            "0",
            "''",
            &format_gvariant_string(title),
            &format_gvariant_string(body),
            "[]",
            "{}",
            "5000",
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .is_ok()
}

#[cfg(target_os = "windows")]
fn dispatch_native_notification(title: &str, body: &str) -> bool {
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    Command::new("powershell.exe")
        .creation_flags(CREATE_NO_WINDOW)
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            build_windows_toast_script(),
        ])
        .env("CICLO_NOTIF_TITLE", title)
        .env("CICLO_NOTIF_BODY", body)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .is_ok()
}

#[cfg(not(any(target_os = "linux", target_os = "windows")))]
fn dispatch_native_notification(_title: &str, _body: &str) -> bool {
    false
}

pub fn send_native_notification(title: &str, body: &str) -> bool {
    let clean_title = sanitize_notification_text(title, MAX_TITLE_CHARS);
    if clean_title.is_empty() {
        return false;
    }
    let clean_body = sanitize_notification_text(body, MAX_BODY_CHARS);
    dispatch_native_notification(&clean_title, &clean_body)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_notification_text_strips_controls_collapses_spaces_and_truncates() {
        assert_eq!(
            sanitize_notification_text("  Bloco\n\tde   foco\u{0007} concluído!  ", 100),
            "Bloco de foco concluído!"
        );
        assert_eq!(sanitize_notification_text("   \n\t  ", 50), "");
        assert_eq!(sanitize_notification_text("Matemática", 4), "Mate");
        assert_eq!(sanitize_notification_text("Árvore", 3), "Árv");
    }

    #[test]
    fn format_gvariant_string_escapes_backslashes_and_single_quotes() {
        assert_eq!(
            format_gvariant_string("Hora de 'foco' \\ agora"),
            "'Hora de \\'foco\\' \\\\ agora'"
        );
        assert_eq!(format_gvariant_string(APP_NAME), "'Ciclo de Estudos'");
    }

    #[test]
    fn escape_xml_text_escapes_special_characters() {
        assert_eq!(
            escape_xml_text("<tag a=\"1\" b='2'>A & B</tag>"),
            "&lt;tag a=&quot;1&quot; b=&apos;2&apos;&gt;A &amp; B&lt;/tag&gt;"
        );
    }

    #[test]
    fn build_windows_toast_script_uses_env_vars_and_balloon_fallback() {
        let script = build_windows_toast_script();
        assert!(script.contains("$env:CICLO_NOTIF_TITLE"));
        assert!(script.contains("$env:CICLO_NOTIF_BODY"));
        assert!(script.contains("ToastNotificationManager"));
        assert!(script.contains("com.luizantonio.ciclodeestudos"));
        assert!(script.contains("ShowBalloonTip"));
        assert!(script.contains("SecurityElement]::Escape"));
    }

    #[test]
    fn send_native_notification_rejects_empty_title() {
        assert!(!send_native_notification("   \n\t  ", "Corpo válido"));
    }
}
