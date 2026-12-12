use std::{
    fs::{self, OpenOptions},
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
};

#[cfg(not(windows))]
const CODEX_NOTIFY_SH: &str = include_str!("../../scripts/codex-notify.sh");
#[cfg(windows)]
const CODEX_NOTIFY_PS1: &str = include_str!("../../scripts/codex-notify.ps1");

const SERVER_NOT_RUNNING: &str = "BossCat local hook server is not running.";
const INVALID_CLAUDE: &str =
    "~/.claude/settings.json is not a valid JSON object; skipped to protect your file.";
const CUSTOM_NOTIFY: &str = "~/.codex/config.toml already has a custom notify setting; copy the snippet manually if you wish to combine them.";
const CLAUDE_EVENTS: [&str; 8] = [
    "UserPromptSubmit",
    "PreToolUse",
    "PostToolUse",
    "PostToolUseFailure",
    "PermissionRequest",
    "Notification",
    "Stop",
    "SubagentStop",
];

#[derive(Clone, Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HookInstallResult {
    pub target_path: String,
    pub backup_path: Option<String>,
    pub script_path: Option<String>,
    pub port: u16,
}

fn file_error(path: &Path, error: impl std::fmt::Display) -> String {
    format!("{}: {error}", path.display())
}

fn sibling(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.as_os_str().to_os_string();
    name.push(suffix);
    name.into()
}

fn read_existing(path: &Path) -> Result<Option<Vec<u8>>, String> {
    match fs::symlink_metadata(path) {
        Ok(metadata) if !metadata.file_type().is_file() => {
            return Err(format!(
                "{} is not a regular file; skipped to protect it.",
                path.display()
            ));
        }
        Ok(_) => {}
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(file_error(path, error)),
    }
    fs::read(path)
        .map(Some)
        .map_err(|error| file_error(path, error))
}

// Keep the old file intact until the sibling has been completely written.
fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let metadata = match fs::symlink_metadata(path) {
        Ok(metadata) if metadata.file_type().is_file() => Some(metadata),
        Ok(_) => {
            return Err(format!(
                "{} is not a regular file; skipped to protect it.",
                path.display()
            ))
        }
        Err(error) if error.kind() == ErrorKind::NotFound => None,
        Err(error) => return Err(file_error(path, error)),
    };
    let temporary = sibling(path, ".bosscat.tmp");
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options
        .open(&temporary)
        .map_err(|error| file_error(&temporary, error))?;
    let result = (|| {
        if let Some(metadata) = metadata {
            file.set_permissions(metadata.permissions())?;
        }
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        replace_file(&temporary, path)
    })();
    if let Err(error) = result {
        let _ = fs::remove_file(&temporary);
        return Err(file_error(path, error));
    }
    Ok(())
}

fn replace_file(from: &Path, to: &Path) -> std::io::Result<()> {
    match fs::rename(from, to) {
        Ok(()) => Ok(()),
        #[cfg(windows)]
        Err(_) if to.exists() => {
            use std::os::windows::ffi::OsStrExt;
            #[link(name = "kernel32")]
            extern "system" {
                fn MoveFileExW(existing: *const u16, new: *const u16, flags: u32) -> i32;
            }
            let from: Vec<_> = from.as_os_str().encode_wide().chain(Some(0)).collect();
            let to: Vec<_> = to.as_os_str().encode_wide().chain(Some(0)).collect();
            if unsafe { MoveFileExW(from.as_ptr(), to.as_ptr(), 1 | 8) } == 0 {
                Err(std::io::Error::last_os_error())
            } else {
                Ok(())
            }
        }
        Err(error) => Err(error),
    }
}

fn backup(path: &Path, original: Option<&[u8]>) -> Result<Option<String>, String> {
    original
        .map(|bytes| {
            let path = sibling(path, ".bosscat.bak");
            write_atomic(&path, bytes)?;
            Ok(path.to_string_lossy().into_owned())
        })
        .transpose()
}

fn is_bosscat_claude_hook(hook: &serde_json::Value) -> bool {
    let Some(url) = hook.get("url").and_then(serde_json::Value::as_str) else {
        return false;
    };
    ["http://127.0.0.1:", "http://localhost:"]
        .iter()
        .any(|prefix| {
            url.strip_prefix(prefix)
                .and_then(|rest| rest.strip_suffix("/hooks/claude"))
                .is_some_and(|port| {
                    !port.is_empty() && port.bytes().all(|byte| byte.is_ascii_digit())
                })
        })
}

pub fn install_claude_hooks_in_home(home: &Path, port: u16) -> Result<HookInstallResult, String> {
    if port == 0 {
        return Err(SERVER_NOT_RUNNING.into());
    }
    let directory = home.join(".claude");
    let target = directory.join("settings.json");
    let original = read_existing(&target)?;
    let mut root: serde_json::Value = match &original {
        Some(bytes) => serde_json::from_slice(bytes).map_err(|_| INVALID_CLAUDE.to_string())?,
        None => serde_json::json!({}),
    };
    let root = root.as_object_mut().ok_or(INVALID_CLAUDE)?;
    let hooks = root.entry("hooks").or_insert_with(|| serde_json::json!({}));
    let hooks = hooks
        .as_object_mut()
        .ok_or("~/.claude/settings.json hooks is not an object; skipped to protect your file.")?;
    for event in CLAUDE_EVENTS {
        let groups = hooks.entry(event).or_insert_with(|| serde_json::json!([]));
        let groups = groups.as_array_mut().ok_or_else(|| format!("~/.claude/settings.json hooks.{event} is not an array; skipped to protect your file."))?;
        groups.retain_mut(|group| {
            let Some(inner) = group
                .get_mut("hooks")
                .and_then(serde_json::Value::as_array_mut)
            else {
                return true;
            };
            let before = inner.len();
            inner.retain(|hook| !is_bosscat_claude_hook(hook));
            // A mixed matcher group keeps its metadata and every user hook.
            inner.len() == before || !inner.is_empty()
        });
        groups.push(serde_json::json!({"hooks": [{
            "type": "http", "url": format!("http://127.0.0.1:{port}/hooks/claude"),
            "timeout": 2, "onFailure": "continue"
        }]}));
    }
    let mut text = serde_json::to_string_pretty(&root).map_err(|error| error.to_string())?;
    text.push('\n');
    fs::create_dir_all(&directory).map_err(|error| file_error(&directory, error))?;
    let backup_path = backup(&target, original.as_deref())?;
    write_atomic(&target, text.as_bytes())?;
    Ok(HookInstallResult {
        target_path: target.to_string_lossy().into_owned(),
        backup_path,
        script_path: None,
        port,
    })
}

#[derive(Clone, Copy, Default, PartialEq)]
enum Quote {
    #[default]
    None,
    Basic,
    Literal,
    MultilineBasic,
    MultilineLiteral,
}

#[derive(Default)]
struct TomlScope {
    quote: Quote,
    escaped: bool,
    brackets: usize,
    braces: usize,
}

impl TomlScope {
    fn at_assignment(&self) -> bool {
        self.quote == Quote::None && self.brackets == 0 && self.braces == 0
    }

    // Track strings, arrays and comments without interpreting or rewriting user TOML.
    fn consume(&mut self, line: &str) -> Result<(), String> {
        let bytes = line.as_bytes();
        let mut index = 0;
        while index < bytes.len() {
            let byte = bytes[index];
            match self.quote {
                Quote::Basic | Quote::MultilineBasic if self.escaped => self.escaped = false,
                Quote::Basic | Quote::MultilineBasic if byte == b'\\' => self.escaped = true,
                Quote::Basic if byte == b'"' => self.quote = Quote::None,
                Quote::Literal if byte == b'\'' => self.quote = Quote::None,
                Quote::MultilineBasic | Quote::MultilineLiteral => {
                    let delimiter = if self.quote == Quote::MultilineBasic {
                        b'"'
                    } else {
                        b'\''
                    };
                    if bytes[index..].starts_with(&[delimiter; 3]) {
                        self.quote = Quote::None;
                        index += 2;
                    }
                }
                Quote::None => match byte {
                    b'#' => break,
                    b'"' | b'\'' => {
                        if bytes[index..].starts_with(&[byte; 3]) {
                            self.quote = if byte == b'"' {
                                Quote::MultilineBasic
                            } else {
                                Quote::MultilineLiteral
                            };
                            index += 2;
                        } else {
                            self.quote = if byte == b'"' {
                                Quote::Basic
                            } else {
                                Quote::Literal
                            };
                        }
                    }
                    b'[' => self.brackets += 1,
                    b']' => {
                        self.brackets = self
                            .brackets
                            .checked_sub(1)
                            .ok_or("Unbalanced TOML array; skipped to protect your file.")?
                    }
                    b'{' => self.braces += 1,
                    b'}' => {
                        self.braces = self
                            .braces
                            .checked_sub(1)
                            .ok_or("Unbalanced TOML inline table; skipped to protect your file.")?
                    }
                    _ => {}
                },
                _ => {}
            }
            index += 1;
        }
        if matches!(self.quote, Quote::Basic | Quote::Literal) {
            return Err("Unterminated TOML string; skipped to protect your file.".into());
        }
        Ok(())
    }
}

fn notify_value(line: &str) -> Option<&str> {
    let line = line.trim_start();
    let tail = ["notify", "\"notify\"", "'notify'"]
        .iter()
        .find_map(|key| line.strip_prefix(key))?;
    tail.trim_start().strip_prefix('=')
}

fn merge_codex_notify(original: &str, notify_line: &str) -> Result<String, String> {
    let mut scope = TomlScope::default();
    let mut offset = 0;
    let mut table = original.len();
    let mut notify_start = None;
    let mut notify_span = None;
    for line in original.split_inclusive('\n') {
        if scope.at_assignment() {
            if line.trim_start().starts_with('[') {
                table = offset;
                break;
            }
            if let Some(value) = notify_value(line) {
                if notify_span.is_some() {
                    return Err(
                        "Duplicate top-level notify settings; skipped to protect your file.".into(),
                    );
                }
                notify_start = Some(offset);
                scope.consume(value)?;
            } else {
                scope.consume(line)?;
            }
        } else {
            scope.consume(line)?;
        }
        offset += line.len();
        if scope.at_assignment() {
            if let Some(start) = notify_start.take() {
                notify_span = Some(start..offset);
            }
        }
    }
    if !scope.at_assignment() || notify_start.is_some() {
        return Err("Unterminated TOML value; skipped to protect your file.".into());
    }
    if let Some(span) = notify_span {
        let old = &original[span.clone()];
        if !["codex-notify.sh", "codex-notify.ps1", "bosscat"]
            .iter()
            .any(|part| old.contains(part))
        {
            return Err(CUSTOM_NOTIFY.into());
        }
        return Ok(format!(
            "{}{}\n{}",
            &original[..span.start],
            notify_line,
            &original[span.end..]
        ));
    }
    let mut result = original[..table].to_string();
    if !result.is_empty() && !result.ends_with('\n') {
        result.push('\n');
    }
    result.push_str(notify_line);
    result.push('\n');
    if table < original.len() {
        result.push('\n');
        result.push_str(&original[table..]);
    }
    Ok(result)
}

fn toml_string_content(value: &str) -> String {
    let mut escaped = String::new();
    for character in value.chars() {
        match character {
            '\\' => escaped.push_str("\\\\"),
            '"' => escaped.push_str("\\\""),
            '\n' => escaped.push_str("\\n"),
            '\r' => escaped.push_str("\\r"),
            '\t' => escaped.push_str("\\t"),
            control if control.is_control() => {
                use std::fmt::Write;
                let _ = write!(escaped, "\\u{:04X}", u32::from(control));
            }
            other => escaped.push(other),
        }
    }
    escaped
}

pub fn install_codex_notify_in_home(home: &Path, port: u16) -> Result<HookInstallResult, String> {
    if port == 0 {
        return Err(SERVER_NOT_RUNNING.into());
    }
    let hooks_dir = home.join(".bosscat").join("hooks");
    #[cfg(windows)]
    let script = hooks_dir.join("codex-notify.ps1");
    #[cfg(not(windows))]
    let script = hooks_dir.join("codex-notify.sh");
    #[cfg(windows)]
    let script_text = CODEX_NOTIFY_PS1;
    #[cfg(not(windows))]
    let script_text = CODEX_NOTIFY_SH;
    #[cfg(windows)]
    let escaped_path = toml_string_content(&script.to_string_lossy().replace('\\', "/"));
    #[cfg(not(windows))]
    let escaped_path = toml_string_content(&script.to_string_lossy());
    #[cfg(windows)]
    let notify_line = format!(
        r#"notify = ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "{escaped_path}", "-Port", "{port}"]"#
    );
    #[cfg(not(windows))]
    let notify_line = format!(r#"notify = ["/bin/bash", "{escaped_path}", "--port", "{port}"]"#);
    let config_dir = home.join(".codex");
    let target = config_dir.join("config.toml");
    let original = read_existing(&target)?;
    let text = match &original {
        Some(bytes) => std::str::from_utf8(bytes).map_err(|error| file_error(&target, error))?,
        None => "",
    };
    // Validate the merge before creating scripts, backups, or replacing any file.
    let updated = merge_codex_notify(text, &notify_line)?;
    fs::create_dir_all(&config_dir).map_err(|error| file_error(&config_dir, error))?;
    fs::create_dir_all(&hooks_dir).map_err(|error| file_error(&hooks_dir, error))?;
    write_atomic(&script, script_text.as_bytes())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&script, fs::Permissions::from_mode(0o755))
            .map_err(|error| file_error(&script, error))?;
    }
    let backup_path = backup(&target, original.as_deref())?;
    write_atomic(&target, updated.as_bytes())?;
    Ok(HookInstallResult {
        target_path: target.to_string_lossy().into_owned(),
        backup_path,
        script_path: Some(script.to_string_lossy().into_owned()),
        port,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};
    use std::sync::atomic::{AtomicU64, Ordering};

    static NEXT_HOME: AtomicU64 = AtomicU64::new(0);

    struct Home(PathBuf);

    impl Home {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!(
                "bosscat-hook-install-{}-{}-{}",
                std::process::id(),
                crate::state::now_ms(),
                NEXT_HOME.fetch_add(1, Ordering::Relaxed)
            ));
            fs::create_dir(&path).unwrap();
            Self(path)
        }

        fn write(&self, relative: &str, text: &str) -> PathBuf {
            let path = self.0.join(relative);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(&path, text).unwrap();
            path
        }
    }

    impl Drop for Home {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn read_json(path: &Path) -> Value {
        serde_json::from_slice(&fs::read(path).unwrap()).unwrap()
    }

    #[test]
    fn installers_reject_stopped_server_without_creating_files() {
        let home = Home::new();
        assert_eq!(
            install_claude_hooks_in_home(&home.0, 0),
            Err(SERVER_NOT_RUNNING.into())
        );
        assert_eq!(
            install_codex_notify_in_home(&home.0, 0),
            Err(SERVER_NOT_RUNNING.into())
        );
        assert_eq!(fs::read_dir(&home.0).unwrap().count(), 0);
    }

    #[test]
    fn claude_fresh_install_has_all_eight_events_and_camel_case_result() {
        let home = Home::new();
        let result = install_claude_hooks_in_home(&home.0, 19283).unwrap();
        assert_eq!(result.backup_path, None);
        assert_eq!(result.script_path, None);
        let target = Path::new(&result.target_path);
        let settings = read_json(target);
        assert_eq!(settings["hooks"].as_object().unwrap().len(), 8);
        for event in CLAUDE_EVENTS {
            assert_eq!(
                settings["hooks"][event],
                json!([{"hooks": [{"type": "http", "url": "http://127.0.0.1:19283/hooks/claude", "timeout": 2, "onFailure": "continue"}]}])
            );
        }
        assert!(fs::read(target).unwrap().ends_with(b"\n"));
        assert!(serde_json::to_value(result)
            .unwrap()
            .get("targetPath")
            .is_some());
    }

    #[test]
    fn claude_port_changes_replace_hooks_idempotently_and_backup_exact_bytes() {
        let home = Home::new();
        let first = install_claude_hooks_in_home(&home.0, 19283).unwrap();
        let original = fs::read(&first.target_path).unwrap();
        let second = install_claude_hooks_in_home(&home.0, 19284).unwrap();
        assert_eq!(fs::read(second.backup_path.unwrap()).unwrap(), original);
        let settings = read_json(Path::new(&second.target_path));
        for event in CLAUDE_EVENTS {
            assert_eq!(settings["hooks"][event].as_array().unwrap().len(), 1);
            assert_eq!(
                settings["hooks"][event][0]["hooks"][0]["url"],
                "http://127.0.0.1:19284/hooks/claude"
            );
        }
        let third = install_claude_hooks_in_home(&home.0, 19284).unwrap();
        assert_eq!(read_json(Path::new(&third.target_path)), settings);
    }

    #[test]
    fn claude_preserves_top_level_settings_custom_events_and_mixed_matcher_groups() {
        let home = Home::new();
        let user_hook = json!({"type": "command", "command": "user-notify"});
        let original = json!({"model": "user-model", "permissions": {"allow": ["Read"]}, "hooks": {
            "PreToolUse": [
                {"matcher": "Bash", "hooks": [user_hook.clone(), {"url": "http://localhost:1111/hooks/claude"}]},
                {"matcher": "Read", "hooks": [{"url": "http://127.0.0.1:2222/hooks/claude"}]},
                {"hooks": [{"url": "http://example.com:3333/hooks/claude"}]},
                {"hooks": []}
            ], "CustomEvent": [{"hooks": [user_hook.clone()]}]
        }});
        let text = format!("{}\r\n", serde_json::to_string(&original).unwrap());
        let target = home.write(".claude/settings.json", &text);
        let result = install_claude_hooks_in_home(&home.0, 19283).unwrap();
        let settings = read_json(&target);
        assert_eq!(settings["model"], original["model"]);
        assert_eq!(settings["permissions"], original["permissions"]);
        assert_eq!(
            settings["hooks"]["CustomEvent"],
            original["hooks"]["CustomEvent"]
        );
        let groups = settings["hooks"]["PreToolUse"].as_array().unwrap();
        assert_eq!(groups.len(), 4);
        assert_eq!(groups[0], json!({"matcher": "Bash", "hooks": [user_hook]}));
        assert_eq!(
            groups[1]["hooks"][0]["url"],
            "http://example.com:3333/hooks/claude"
        );
        assert_eq!(groups[2], json!({"hooks": []}));
        assert_eq!(
            fs::read(result.backup_path.unwrap()).unwrap(),
            text.as_bytes()
        );
    }

    #[test]
    fn claude_rejects_corrupt_json_and_wrong_shapes_without_modifying_files() {
        for text in [
            "{broken",
            "[]",
            "null",
            "{\"hooks\": []}",
            "{\"hooks\": {\"Stop\": {}}}",
        ] {
            let home = Home::new();
            let target = home.write(".claude/settings.json", text);
            assert!(install_claude_hooks_in_home(&home.0, 19283).is_err());
            assert_eq!(fs::read(&target).unwrap(), text.as_bytes());
            assert!(!sibling(&target, ".bosscat.bak").exists());
            assert!(!sibling(&target, ".bosscat.tmp").exists());
        }
    }

    #[test]
    fn codex_fresh_install_embeds_script_and_sets_executable_permissions() {
        let home = Home::new();
        let result = install_codex_notify_in_home(&home.0, 19283).unwrap();
        assert_eq!(result.backup_path, None);
        let config = fs::read_to_string(&result.target_path).unwrap();
        assert!(config.starts_with("notify = ["));
        assert!(config.contains("19283"));
        let script = Path::new(result.script_path.as_ref().unwrap());
        #[cfg(windows)]
        {
            assert_eq!(fs::read_to_string(script).unwrap(), CODEX_NOTIFY_PS1);
            assert!(config.contains("powershell.exe"));
            assert!(!config.contains('\\'));
        }
        #[cfg(not(windows))]
        assert_eq!(fs::read_to_string(script).unwrap(), CODEX_NOTIFY_SH);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(
                fs::metadata(script).unwrap().permissions().mode() & 0o777,
                0o755
            );
        }
    }

    #[test]
    fn codex_inserts_notify_before_tables_and_keeps_every_original_line() {
        for header in ["[mcp_servers.foo]", "[projects]", "[[agents]]"] {
            let home = Home::new();
            let text = format!("# notify = [\"custom\"]\r\nmodel = \"user-model\"\r\n\r\n{header}\r\nnotify = [\"table-value\"]\r\n");
            let target = home.write(".codex/config.toml", &text);
            let result = install_codex_notify_in_home(&home.0, 19283).unwrap();
            let updated = fs::read_to_string(target).unwrap();
            assert!(updated.starts_with(
                "# notify = [\"custom\"]\r\nmodel = \"user-model\"\r\n\r\nnotify = ["
            ));
            assert!(updated.contains(&format!("\n\n{header}\r\nnotify = [\"table-value\"]\r\n")));
            assert_eq!(
                fs::read(result.backup_path.unwrap()).unwrap(),
                text.as_bytes()
            );
        }
    }

    #[test]
    fn codex_appends_after_top_level_settings_without_a_trailing_newline() {
        assert_eq!(
            merge_codex_notify("model = \"x\"", "notify = []").unwrap(),
            "model = \"x\"\nnotify = []\n"
        );
    }

    #[test]
    fn codex_port_change_replaces_bosscat_notify_in_place_and_backs_up() {
        let home = Home::new();
        home.write(
            ".codex/config.toml",
            "model = \"user-model\"\n[mcp_servers.foo]\ncommand = \"foo\"\n",
        );
        let first = install_codex_notify_in_home(&home.0, 19283).unwrap();
        let original = fs::read(&first.target_path).unwrap();
        let second = install_codex_notify_in_home(&home.0, 19284).unwrap();
        let text = fs::read_to_string(&second.target_path).unwrap();
        assert_eq!(text.matches("notify = ").count(), 1);
        assert!(!text.contains("19283"));
        assert!(text.contains("19284"));
        assert!(text.starts_with("model = \"user-model\"\nnotify = ["));
        assert!(text.ends_with("[mcp_servers.foo]\ncommand = \"foo\"\n"));
        assert_eq!(fs::read(second.backup_path.unwrap()).unwrap(), original);
    }

    #[test]
    fn codex_replaces_multiline_notify_ignoring_quoted_brackets_and_comments() {
        let original = "model = 'x'\nnotify = [\n  '/bin/bash', # ]\n  '/old/bosscat/codex-notify.sh',\n  'argument with [ and ]',\n  \"escaped \\\" ]\",\n]\n[projects]\nvalue = true\n";
        assert_eq!(
            merge_codex_notify(original, "notify = [\"new\"]").unwrap(),
            "model = 'x'\nnotify = [\"new\"]\n[projects]\nvalue = true\n"
        );
    }

    #[test]
    fn codex_refuses_custom_notify_without_creating_backup_or_script() {
        for text in [
            "notify=[\"custom\"]\n",
            "notify = [\n  \"custom\", # ]\n  \"arg\",\n]\n[projects]\n",
            "'notify' = ['custom']\n",
            "\"notify\" = ['custom']\n",
        ] {
            let home = Home::new();
            let target = home.write(".codex/config.toml", text);
            assert_eq!(
                install_codex_notify_in_home(&home.0, 19283),
                Err(CUSTOM_NOTIFY.into())
            );
            assert_eq!(fs::read(&target).unwrap(), text.as_bytes());
            assert!(!sibling(&target, ".bosscat.bak").exists());
            assert!(!home.0.join(".bosscat").exists());
        }
    }

    #[test]
    fn toml_scope_does_not_confuse_multiline_strings_comments_or_other_keys_with_notify() {
        let text = "description = '''\n[not_a_table]\nnotify = ['not_a_setting']\n'''\nnotify_extra = [\n  '[not_a_table]',\n]\n# [not_a_table]\n[mcp_servers.foo]\ncommand = 'foo'\n";
        let updated = merge_codex_notify(text, "notify = []").unwrap();
        let table = text.find("[mcp_servers.foo]").unwrap();
        assert_eq!(
            updated,
            format!("{}notify = []\n\n{}", &text[..table], &text[table..])
        );
        assert!(merge_codex_notify("notify = [\n 'bosscat'\n", "notify = []").is_err());
        assert!(merge_codex_notify(
            "notify = ['bosscat']\nnotify = ['bosscat']\n",
            "notify = []"
        )
        .is_err());
    }

    #[test]
    fn codex_escapes_script_paths_as_toml_strings() {
        assert_eq!(
            toml_string_content("C:\\a\"b\n\t\r\u{1}"),
            "C:\\\\a\\\"b\\n\\t\\r\\u0001"
        );
        #[cfg(unix)]
        {
            let home = Home::new();
            let nested = home.0.join("a\\b\"c\n");
            fs::create_dir(&nested).unwrap();
            let result = install_codex_notify_in_home(&nested, 19283).unwrap();
            let text = fs::read_to_string(&result.target_path).unwrap();
            assert_eq!(text.lines().count(), 1);
            assert!(text.contains("a\\\\b\\\"c\\n"));
            assert!(Path::new(result.script_path.as_ref().unwrap()).exists());
        }
    }

    #[test]
    fn atomic_writer_refuses_an_existing_temporary_file() {
        let home = Home::new();
        let target = home.write("settings", "original");
        let temporary = sibling(&target, ".bosscat.tmp");
        fs::write(&temporary, "unrelated temporary file").unwrap();
        assert!(write_atomic(&target, b"replacement").is_err());
        assert_eq!(fs::read_to_string(target).unwrap(), "original");
        assert_eq!(
            fs::read_to_string(temporary).unwrap(),
            "unrelated temporary file"
        );
    }

    #[cfg(unix)]
    #[test]
    fn installers_refuse_symlink_targets_and_backups() {
        use std::os::unix::fs::symlink;
        let home = Home::new();
        let protected = home.write("protected", "{}");
        fs::create_dir(home.0.join(".claude")).unwrap();
        let target = home.0.join(".claude/settings.json");
        symlink(&protected, &target).unwrap();
        assert!(install_claude_hooks_in_home(&home.0, 19283).is_err());
        assert_eq!(fs::read_to_string(&protected).unwrap(), "{}");
        fs::remove_file(&target).unwrap();
        fs::write(&target, "{}").unwrap();
        symlink(&protected, sibling(&target, ".bosscat.bak")).unwrap();
        assert!(install_claude_hooks_in_home(&home.0, 19283).is_err());
        assert_eq!(fs::read_to_string(&protected).unwrap(), "{}");
        assert_eq!(fs::read_to_string(&target).unwrap(), "{}");
    }
}
