const TITLE_LIMIT: usize = 80;
const BODY_LIMIT: usize = 200;

pub(crate) fn sanitize_notification_text(input: &str, max_chars: usize) -> String {
    input
        .chars()
        .filter_map(|c| {
            if c.is_whitespace() {
                Some(' ')
            } else if c.is_control()
                || matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
            {
                None
            } else {
                Some(c)
            }
        })
        .skip_while(|c| c.is_whitespace())
        .take(max_chars)
        .collect::<String>()
        .trim_end()
        .to_string()
}

fn checked_text(title: &str, body: &str) -> Result<(String, String), String> {
    let title = sanitize_notification_text(title, TITLE_LIMIT);
    let body = sanitize_notification_text(body, BODY_LIMIT);
    if title.is_empty() || body.is_empty() {
        return Err("Notification title and body must not be empty".into());
    }
    Ok((title, body))
}

pub fn send(title: &str, body: &str) -> Result<(), String> {
    let (title, body) = checked_text(title, body)?;
    platform_send(&title, &body)
}

#[cfg(target_os = "macos")]
const APPLESCRIPT: &str =
    "on run argv\n display notification (item 2 of argv) with title (item 1 of argv)\nend run";

#[cfg(target_os = "macos")]
fn platform_send(title: &str, body: &str) -> Result<(), String> {
    let output = std::process::Command::new("/usr/bin/osascript")
        .args(["-e", APPLESCRIPT, "--", title, body])
        .output()
        .map_err(|e| format!("Could not launch native notification: {e}"))?;
    if output.status.success() {
        Ok(())
    } else {
        Err(format!("Native notification failed ({})", output.status))
    }
}

#[cfg(windows)]
const POWERSHELL: &str = r#"
$ErrorActionPreference = 'Stop'
try {
    [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null
    [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] > $null
    $xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
    $text = $xml.GetElementsByTagName('text')
    $text.Item(0).AppendChild($xml.CreateTextNode($env:BOSSCAT_NOTIFICATION_TITLE)) > $null
    $text.Item(1).AppendChild($xml.CreateTextNode($env:BOSSCAT_NOTIFICATION_BODY)) > $null
    $toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
    $notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('BossCat')
    if ($notifier.Setting -ne [Windows.UI.Notifications.NotificationSetting]::Enabled) { throw 'Notifications are unavailable' }
    $notifier.Show($toast)
} catch { exit 1 }
"#;

#[cfg(windows)]
fn platform_send(title: &str, body: &str) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    let output = std::process::Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", POWERSHELL])
        .env("BOSSCAT_NOTIFICATION_TITLE", title)
        .env("BOSSCAT_NOTIFICATION_BODY", body)
        .creation_flags(0x0800_0000)
        .output()
        .map_err(|e| format!("Could not launch native notification: {e}"))?;
    if output.status.success() {
        Ok(())
    } else {
        Err(format!("Native notification failed ({})", output.status))
    }
}

#[cfg(not(any(windows, target_os = "macos")))]
fn platform_send(_title: &str, _body: &str) -> Result<(), String> {
    Err("Native notifications unsupported on this platform".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn removes_controls_and_normalizes_line_breaks() {
        assert_eq!(
            sanitize_notification_text(" \0a\nb\r\nc\td\u{7f}\u{202e} ", 80),
            "a b  c d"
        );
        assert_eq!(
            sanitize_notification_text("a\u{2028}b\u{2029}c", 80),
            "a b c"
        );
    }

    #[test]
    fn truncates_unicode_by_characters_without_breaking_utf8() {
        assert_eq!(sanitize_notification_text("猫😺文", 2), "猫😺");
        assert_eq!(sanitize_notification_text("猫", 0), "");
        let (title, body) = checked_text(&"😺".repeat(81), &"中".repeat(201)).unwrap();
        assert_eq!(title.chars().count(), TITLE_LIMIT);
        assert_eq!(body.chars().count(), BODY_LIMIT);
    }

    #[test]
    fn empty_or_control_only_content_is_rejected_before_spawning() {
        for empty in ["", " \r\n\t", "\0\u{7f}\u{202e}"] {
            assert!(send(empty, "body").is_err());
            assert!(send("title", empty).is_err());
        }
    }

    #[test]
    fn quotes_backslashes_shell_syntax_chinese_and_emoji_stay_data() {
        let input = "\"'\\ $() `; <script>& -- 中文😺";
        assert_eq!(
            checked_text(input, input).unwrap(),
            (input.into(), input.into())
        );
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn applescript_is_fixed_and_uses_only_argv() {
        assert!(APPLESCRIPT.contains("on run argv"));
        assert!(APPLESCRIPT.contains("item 1 of argv"));
        assert!(APPLESCRIPT.contains("item 2 of argv"));
    }

    #[cfg(windows)]
    #[test]
    fn powershell_uses_environment_and_xml_text_nodes() {
        assert!(POWERSHELL.contains("$env:BOSSCAT_NOTIFICATION_TITLE"));
        assert!(POWERSHELL.contains("$env:BOSSCAT_NOTIFICATION_BODY"));
        assert!(POWERSHELL.contains("CreateTextNode"));
    }

    #[cfg(not(any(windows, target_os = "macos")))]
    #[test]
    fn unsupported_platform_returns_error_for_frontend_fallback() {
        assert_eq!(
            send("title", "body").unwrap_err(),
            "Native notifications unsupported on this platform"
        );
    }
}
