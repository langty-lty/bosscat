use crate::{
    presence,
    server::{codex_aborted_state, coding_tool, Notify, SharedHub},
    state::{now_ms, project_name, IncomingEvent, Source},
};
use serde_json::Value;
use std::{
    collections::HashMap,
    fs::{self, File},
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    thread,
    time::{Duration, UNIX_EPOCH},
};

#[derive(Default)]
struct Cursor {
    path: Option<PathBuf>,
    size: u64,
    modified: u64,
    offset: u64,
    id: String,
    project: Option<String>,
    activity_state: String,
}

fn metadata(v: &Value, cursor: &mut Cursor) {
    if v["type"] == "session_meta" {
        if let Some(id) = v["payload"]["id"].as_str() {
            cursor.id = id.into();
        }
        cursor.project = v["payload"]["cwd"].as_str().map(project_name);
    } else {
        if let Some(id) = v["sessionId"].as_str() {
            cursor.id = id.into();
        }
        if let Some(cwd) = v["cwd"].as_str() {
            cursor.project = Some(project_name(cwd));
        }
    }
}

pub fn parse_codex_line(v: &Value) -> Option<IncomingEvent> {
    let payload = &v["payload"];
    let kind = payload["type"].as_str()?;
    let mut e = IncomingEvent {
        provider: "codex".into(),
        name: Some("Codex".into()),
        window_hint: Some("Codex".into()),
        ..Default::default()
    };
    e.state = if needs_input(kind) {
        e.waiting_message = Some("Your input is needed".into());
        "waiting"
    } else {
        match (v["type"].as_str()?, kind) {
            ("event_msg", "task_started") => "thinking",
            ("event_msg", "agent_reasoning" | "reasoning")
            | ("response_item", "reasoning" | "agent_reasoning") => "coding",
            ("response_item", "function_call" | "custom_tool_call") => {
                let name = payload["name"].as_str().unwrap_or("Tool");
                if needs_input(name) {
                    e.waiting_message = Some("Your input is needed".into());
                    e.state = "waiting".into();
                    e.detail = Some("Input or permission requested".into());
                    return Some(e);
                }
                e.tool_name = Some(name.into());
                e.tool_call_delta = Some(1);
                if coding_tool(name) {
                    "coding"
                } else {
                    "tool"
                }
            }
            ("event_msg", "token_count") => {
                e.tokens_total = payload["info"]["total_token_usage"]["total_tokens"].as_u64();
                e.counters_only = true;
                "thinking"
            }
            ("event_msg", "task_complete") => "done",
            (_, "turn_aborted") => codex_aborted_state(payload["reason"].as_str()),
            (_, "error") => "error",
            _ => return None,
        }
    }
    .into();
    e.intensity = Some(if e.state == "coding" {
        0.85
    } else if e.state == "tool" {
        0.7
    } else {
        0.2
    });
    e.detail = Some("Local Codex activity".into());
    Some(e)
}

fn needs_input(kind: &str) -> bool {
    kind.contains("approval") || kind.contains("user_input")
}

fn activity_state(age: u64) -> &'static str {
    if age < 15_000 {
        "coding"
    } else if age < 28_000 {
        "done"
    } else {
        "idle"
    }
}

fn recent_log(modified: u64, now: u64) -> bool {
    now.saturating_sub(modified) < 120_000
}

fn parse_claude_line(v: &Value) -> Option<IncomingEvent> {
    let mut e = IncomingEvent {
        provider: "claude".into(),
        name: Some("Claude Code".into()),
        window_hint: Some("Claude".into()),
        detail: Some("Local Claude activity".into()),
        ..Default::default()
    };
    if v["is_error"] == true {
        e.state = "error".into();
        return Some(e);
    }
    let content = v["message"]["content"].as_array();
    if content.is_some_and(|items| items.iter().any(|item| item["is_error"] == true)) {
        e.state = "error".into();
        return Some(e);
    }
    if v["message"]["stop_reason"] == "end_turn" {
        e.state = "done".into();
        return Some(e);
    }
    let mut calls = 0;
    if let Some(items) = content {
        for item in items {
            match item["type"].as_str() {
                Some("tool_use") => {
                    let tool = item["name"].as_str().unwrap_or("Tool");
                    e.state = if coding_tool(tool) { "coding" } else { "tool" }.into();
                    e.tool_name = Some(tool.into());
                    calls += 1;
                }
                Some("thinking") if e.state.is_empty() => e.state = "thinking".into(),
                _ => (),
            }
        }
    }
    if calls > 0 {
        e.tool_call_delta = Some(calls);
    }
    (!e.state.is_empty()).then_some(e)
}

fn tail_events(
    path: &Path,
    provider: &str,
    cursor: &mut Cursor,
    size: u64,
) -> std::io::Result<Vec<IncomingEvent>> {
    let mut file = File::open(path)?;
    let snapshot = cursor.id.is_empty() || size < cursor.size;
    if cursor.id.is_empty() || size < cursor.size {
        cursor.offset = 0;
        cursor.project = None;
        let stem = path.file_stem().unwrap_or_default().to_string_lossy();
        cursor.id =
            if provider == "codex" && stem.len() >= 36 && stem.is_char_boundary(stem.len() - 36) {
                stem[stem.len() - 36..].to_string()
            } else {
                stem.to_string()
            };
        let mut head = Vec::new();
        (&mut file).take(4096).read_to_end(&mut head)?;
        for line in head.split(|b| *b == b'\n') {
            if let Ok(v) = serde_json::from_slice::<Value>(line) {
                metadata(&v, cursor);
            }
        }
    }
    let start = cursor.offset.max(size.saturating_sub(16_384));
    file.seek(SeekFrom::Start(start))?;
    let mut tail = Vec::new();
    file.take(16_384).read_to_end(&mut tail)?;
    let mut position = start;
    let mut events = Vec::new();
    for (index, line) in tail.split_inclusive(|b| *b == b'\n').enumerate() {
        if !line.ends_with(b"\n") {
            break;
        }
        position += line.len() as u64;
        if index == 0 && start > cursor.offset {
            continue;
        }
        let Ok(v) = serde_json::from_slice::<Value>(line) else {
            continue;
        };
        metadata(&v, cursor);
        let parsed = if provider == "codex" {
            parse_codex_line(&v)
        } else {
            parse_claude_line(&v)
        };
        if let Some(mut event) = parsed {
            event.id = cursor.id.clone();
            event.project = cursor.project.clone();
            event.snapshot = snapshot;
            events.push(event);
        }
    }
    cursor.offset = position;
    Ok(events)
}

#[derive(Clone, serde::Serialize, Debug, PartialEq)]
pub struct DetectedAgent {
    pub key: String,
    pub name: String,
}

struct WatchSource {
    provider: &'static str,
    name: &'static str,
    hint: &'static str,
    roots: Vec<PathBuf>,
    activity: bool,
}

fn sources(home: &Path, appdata: Option<&Path>, local: Option<&Path>) -> Vec<WatchSource> {
    let mut sources: Vec<_> = [
        ("codex", "Codex", "Codex", ".codex/sessions", false),
        ("claude", "Claude Code", "Claude", ".claude/projects", false),
        (
            "gemini",
            "Gemini",
            "Antigravity",
            ".gemini/antigravity",
            true,
        ),
        ("dsh", "DSH", "DSH", ".dsh/sessions", true),
        ("workbuddy", "WorkBuddy", "WorkBuddy", ".workbuddy", true),
        ("cursor", "Cursor", "Cursor", ".cursor", true),
        ("opencode", "OpenCode", "OpenCode", ".opencode", true),
        (
            "windsurf",
            "Windsurf",
            "Windsurf",
            ".codeium/windsurf",
            true,
        ),
        ("trae", "Trae", "Trae", ".trae", true),
        ("kiro", "Kiro", "Kiro", ".kiro", true),
        ("kimi", "Kimi", "Kimi", ".kimi", true),
        ("qwen", "Qwen", "Qwen", ".qwen", true),
    ]
    .into_iter()
    .map(|(provider, name, hint, root, activity)| WatchSource {
        provider,
        name,
        hint,
        roots: vec![home.join(root)],
        activity,
    })
    .collect();
    for source in &mut sources {
        match source.provider {
            "dsh" => source
                .roots
                .push(home.join(".dsh/storages/session_projcache/sessions")),
            "gemini" => source
                .roots
                .push(home.join(".t3/userdata/providers/antigravity")),
            "workbuddy" => {
                for base in [appdata, local].into_iter().flatten() {
                    source.roots.push(base.join("WorkBuddy"));
                }
            }
            "cursor" | "windsurf" | "trae" | "kiro" => {
                if let Some(base) = appdata {
                    source
                        .roots
                        .push(base.join(format!("{}/User/workspaceStorage", source.name)));
                }
            }
            "opencode" => source.roots.push(home.join(".local/share/opencode")),
            _ => (),
        }
        #[cfg(target_os = "macos")]
        match source.provider {
            "workbuddy" => source.roots.extend([
                home.join("Library/Application Support/WorkBuddy"),
                home.join("Library/Logs/WorkBuddy"),
            ]),
            "cursor" | "windsurf" | "trae" | "kiro" => source.roots.push(home.join(format!(
                "Library/Application Support/{}/User/workspaceStorage",
                source.name
            ))),
            _ => (),
        }
    }
    sources
}

fn detected_agents(sources: &[WatchSource]) -> Vec<DetectedAgent> {
    sources
        .iter()
        .filter(|source| source.roots.iter().any(|root| root.is_dir()))
        .map(|source| DetectedAgent {
            key: source.provider.into(),
            name: source.name.into(),
        })
        .collect()
}

pub fn get_detected_agents(home: &Path) -> Vec<DetectedAgent> {
    let appdata = std::env::var_os("APPDATA").map(PathBuf::from);
    let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
    detected_agents(&sources(home, appdata.as_deref(), local.as_deref()))
}

fn safe_activity_name(name: &str) -> bool {
    let name = name.to_ascii_lowercase();
    !["cred", "auth", "secret", "token"]
        .iter()
        .any(|part| name.contains(part))
        && ![".env", ".pem", ".key"]
            .iter()
            .any(|extension| name.ends_with(extension))
        && name != ".env"
        && !name.starts_with(".env.")
}

fn recent_files(
    root: &Path,
    depth: usize,
    now: u64,
    activity: bool,
    output: &mut Vec<(PathBuf, u64, u64)>,
    budget: &mut usize,
) {
    if depth == 0 || *budget == 0 {
        return;
    }
    let Ok(entries) = fs::read_dir(root) else {
        return;
    };
    let mut entries: Vec<_> = entries.flatten().take(*budget).collect();
    entries.sort_by_key(|entry| std::cmp::Reverse(entry.file_name()));
    for entry in entries {
        if *budget == 0 {
            break;
        }
        *budget -= 1;
        if !safe_activity_name(&entry.file_name().to_string_lossy()) {
            continue;
        }
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        if kind.is_symlink() {
            continue;
        }
        let path = entry.path();
        if kind.is_dir() {
            if !["node_modules", ".git", "cache", "target"]
                .contains(&entry.file_name().to_string_lossy().as_ref())
            {
                recent_files(&path, depth - 1, now, activity, output, budget);
            }
        } else if kind.is_file() {
            let extension = path.extension().unwrap_or_default().to_string_lossy();
            if extension != "jsonl"
                && !(activity
                    && (extension == "zstd"
                        || (extension == "json"
                            && path.parent().is_some_and(|parent| {
                                let mut components = parent.components().rev();
                                ["sessions", "session_projcache", "storages", ".dsh"]
                                    .iter()
                                    .all(|name| {
                                        components
                                            .next()
                                            .is_some_and(|component| component.as_os_str() == *name)
                                    })
                            }))
                        || extension == "db-wal"
                        || extension == "sqlite-wal"
                        || extension == "log"
                        || (extension == "md"
                            && path.components().any(|c| c.as_os_str() == "brain"))))
            {
                continue;
            }
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            let modified = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|t| t.as_millis() as u64)
                .unwrap_or(0);
            if now.saturating_sub(modified) < 600_000 {
                output.push((path, meta.len(), modified));
            }
        }
    }
}

fn scan_source(
    source: &WatchSource,
    now: u64,
    cursors: &mut HashMap<PathBuf, Cursor>,
) -> Vec<(IncomingEvent, u64)> {
    let mut files = Vec::new();
    let mut budget = 8192;
    for root in &source.roots {
        if root.is_dir() {
            recent_files(root, 10, now, source.activity, &mut files, &mut budget);
        }
    }
    if matches!(source.provider, "workbuddy" | "cursor") {
        files.retain(|(path, _, _)| {
            source.roots.iter().any(|root| {
                let Ok(relative) = path.strip_prefix(root) else {
                    return false;
                };
                root.file_name()
                    .is_some_and(|name| name.eq_ignore_ascii_case("workspaceStorage"))
                    || (cfg!(target_os = "macos")
                        && source.provider == "workbuddy"
                        && (root.ends_with("Library/Application Support/WorkBuddy")
                            || root.ends_with("Library/Logs/WorkBuddy")))
                    || relative.parent().is_some_and(|parent| {
                        parent.components().any(|component| {
                            let name = component.as_os_str().to_string_lossy().to_ascii_lowercase();
                            name.contains("session") || name.contains("log")
                        })
                    })
            })
        });
    }
    if source.activity {
        files.sort_by_key(|(_, _, modified)| std::cmp::Reverse(*modified));
        files.truncate(1);
    }
    let mut output = Vec::new();
    for (path, size, modified) in files {
        let cursor_key = if source.activity {
            PathBuf::from(format!("{}-activity", source.provider))
        } else {
            path.clone()
        };
        let cursor = cursors.entry(cursor_key).or_default();
        let same_file = cursor.path.as_ref() == Some(&path);
        if !source.activity
            && (!recent_log(modified, now)
                || (same_file && cursor.size == size && cursor.modified == modified))
        {
            continue;
        }
        let events = if source.activity {
            let age = now.saturating_sub(modified);
            if cursor.path.is_none() && age >= 35_000 {
                continue;
            }
            let state = activity_state(age);
            if same_file
                && cursor.size == size
                && cursor.modified == modified
                && cursor.activity_state == state
            {
                continue;
            }
            cursor.activity_state = state.into();
            vec![IncomingEvent {
                id: format!("{}-activity", source.provider),
                provider: source.provider.into(),
                name: Some(source.name.into()),
                state: state.into(),
                intensity: Some(if state == "coding" { 0.82 } else { 0.0 }),
                window_hint: Some(
                    if source.provider == "gemini"
                        && source.roots.iter().any(|root| {
                            root.ends_with(".t3/userdata/providers/antigravity")
                                && path.starts_with(root)
                        })
                    {
                        "T3 Code"
                    } else {
                        source.hint
                    }
                    .into(),
                ),
                detail: Some("Recent local log activity (estimated)".into()),
                ..Default::default()
            }]
        } else {
            match tail_events(&path, source.provider, cursor, size) {
                Ok(events) => events,
                Err(_) => continue,
            }
        };
        cursor.size = size;
        cursor.modified = modified;
        cursor.path = Some(path);
        output.extend(events.into_iter().map(|event| {
            (
                event,
                if source.activity {
                    now
                } else {
                    modified.min(now)
                },
            )
        }));
    }
    output
}

pub fn watch(
    home: PathBuf,
    hub: SharedHub,
    stop: Arc<AtomicBool>,
    notify: Notify,
) -> thread::JoinHandle<()> {
    thread::spawn(move || {
        let appdata = std::env::var_os("APPDATA").map(PathBuf::from);
        let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
        let sources = sources(&home, appdata.as_deref(), local.as_deref());
        let mut cursors: HashMap<PathBuf, Cursor> = HashMap::new();
        let mut scan_presence = true;
        while !stop.load(Ordering::Relaxed) {
            let now = now_ms();
            let before = hub.lock().map(|h| h.list()).unwrap_or_default();
            for source in &sources {
                let events = scan_source(source, now, &mut cursors);
                if let Ok(mut h) = hub.lock() {
                    for (event, timestamp) in events {
                        let _ = h.update(event, Source::Watcher, timestamp);
                    }
                }
            }
            cursors.retain(|_, c| now.saturating_sub(c.modified) < 600_000);
            let open_agents = scan_presence.then(presence::scan_open_agents);
            scan_presence = !scan_presence;
            let changed = if let Ok(mut h) = hub.lock() {
                if let Some(open_agents) = open_agents {
                    h.sync_presence(open_agents, now);
                } else {
                    h.tick(now);
                }
                before != h.list()
            } else {
                false
            };
            if changed {
                notify();
            }
            for _ in 0..12 {
                if stop.load(Ordering::Relaxed) {
                    break;
                }
                thread::sleep(Duration::from_millis(100));
            }
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn discovers_only_existing_roots_once_per_provider() {
        let home = std::env::temp_dir().join(format!("bosscat-discovery-{}", now_ms()));
        let appdata = home.join("roaming");
        let local = home.join("local");
        for root in [
            ".dsh/sessions",
            ".codex/sessions",
            ".workbuddy",
            "roaming/WorkBuddy",
            "local/WorkBuddy",
            "roaming/Cursor/User/workspaceStorage",
            ".local/share/opencode",
        ] {
            fs::create_dir_all(home.join(root)).unwrap();
        }
        let detected = detected_agents(&sources(&home, Some(&appdata), Some(&local)));
        assert_eq!(
            detected
                .iter()
                .map(|agent| agent.key.as_str())
                .collect::<Vec<_>>(),
            ["codex", "dsh", "workbuddy", "cursor", "opencode"]
        );
        assert_eq!(detected[1].name, "DSH");
        assert!(get_detected_agents(&home)
            .iter()
            .any(|agent| agent.key == "dsh"));
        assert!(detected_agents(&sources(&home.join("missing"), None, None)).is_empty());
        fs::remove_dir_all(home).unwrap();
    }

    #[test]
    fn appdata_discovers_and_scans_all_editor_workspace_storage_roots() {
        let home = std::env::temp_dir().join(format!("bosscat-appdata-editors-{}", now_ms()));
        let appdata = home.join("roaming");
        for (provider, name) in [
            ("cursor", "Cursor"),
            ("windsurf", "Windsurf"),
            ("trae", "Trae"),
            ("kiro", "Kiro"),
        ] {
            let root = appdata.join(name).join("User").join("workspaceStorage");
            fs::create_dir_all(&root).unwrap();
            let sources = sources(&home, Some(&appdata), None);
            let source = sources.iter().find(|s| s.provider == provider).unwrap();
            assert!(source.roots.contains(&root), "{provider}");
            assert_eq!(
                detected_agents(&sources),
                [DetectedAgent {
                    key: provider.into(),
                    name: name.into(),
                }]
            );
            for relative in [
                PathBuf::from("activity.log"),
                PathBuf::from("workspace").join("state.db-wal"),
            ] {
                let path = root.join(relative);
                fs::create_dir_all(path.parent().unwrap()).unwrap();
                fs::write(&path, b"\xff\x00PRIVATE_UNREADABLE_CONTENT").unwrap();
                let mut cursors = HashMap::new();
                let now = now_ms();
                let events = scan_source(source, now, &mut cursors);
                assert_eq!(events.len(), 1, "{provider}: {path:?}");
                assert_eq!(events[0].0.provider, provider);
                assert_eq!(events[0].0.state, "coding");
                assert!(!format!("{events:?}").contains("PRIVATE"));
                assert!(scan_source(source, now + 1, &mut cursors).is_empty());
                fs::remove_file(path).unwrap();
            }
            fs::remove_dir_all(root).unwrap();
        }
        fs::remove_dir_all(home).unwrap();
    }

    #[test]
    fn dsh_projection_json_requires_exact_parent_components() {
        let home = std::env::temp_dir().join(format!("bosscat-dsh-components-{}", now_ms()));
        let projection_root = home
            .join(".dsh")
            .join("storages")
            .join("session_projcache")
            .join("sessions");
        let valid = projection_root.join("session.json");
        for path in [
            valid.clone(),
            projection_root.join("nested").join("session.json"),
            home.join(".dsh")
                .join("storages")
                .join("session_projcache")
                .join("sessions-old")
                .join("session.json"),
            home.join("other")
                .join("storages")
                .join("session_projcache")
                .join("sessions")
                .join("session.json"),
        ] {
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, b"PRIVATE_JSON").unwrap();
        }
        let mut files = Vec::new();
        let mut budget = 8192;
        recent_files(&home, 10, now_ms(), true, &mut files, &mut budget);
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].0, valid);
        fs::remove_dir_all(home).unwrap();
    }

    #[test]
    fn gemini_discovery_ignores_the_host_and_merges_both_antigravity_roots() {
        let home = std::env::temp_dir().join(format!("bosscat-gemini-discovery-{}", now_ms()));
        fs::create_dir_all(home.join(".t3")).unwrap();
        assert!(detected_agents(&sources(&home, None, None)).is_empty());
        for root in [".t3/userdata/providers/antigravity", ".gemini/antigravity"] {
            let path = home.join(root);
            fs::create_dir_all(&path).unwrap();
            assert_eq!(
                detected_agents(&sources(&home, None, None)),
                [DetectedAgent {
                    key: "gemini".into(),
                    name: "Gemini".into(),
                }]
            );
            fs::remove_dir(&path).unwrap();
        }
        for root in [".t3/userdata/providers/antigravity", ".gemini/antigravity"] {
            fs::create_dir_all(home.join(root)).unwrap();
        }
        assert_eq!(detected_agents(&sources(&home, None, None)).len(), 1);
        assert!(home.starts_with(std::env::temp_dir()));
        fs::remove_dir_all(home).unwrap();
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_discovers_and_scans_application_support_and_log_roots() {
        let home = std::env::temp_dir().join(format!("bosscat-macos-roots-{}", now_ms()));
        for (provider, relative) in [
            (
                "cursor",
                "Library/Application Support/Cursor/User/workspaceStorage",
            ),
            ("workbuddy", "Library/Application Support/WorkBuddy"),
            ("workbuddy", "Library/Logs/WorkBuddy"),
            (
                "windsurf",
                "Library/Application Support/Windsurf/User/workspaceStorage",
            ),
            (
                "trae",
                "Library/Application Support/Trae/User/workspaceStorage",
            ),
            (
                "kiro",
                "Library/Application Support/Kiro/User/workspaceStorage",
            ),
        ] {
            let root = home.join(relative);
            fs::create_dir_all(&root).unwrap();
            // Direct log files must work, including WorkBuddy's separate Logs root.
            fs::write(root.join("activity.log"), b"PRIVATE CONTENT").unwrap();
            let sources = sources(&home, None, None);
            let source = sources.iter().find(|s| s.provider == provider).unwrap();
            assert!(source.roots.contains(&root));
            assert_eq!(
                detected_agents(&sources),
                [DetectedAgent {
                    key: provider.into(),
                    name: source.name.into(),
                }]
            );
            assert!(get_detected_agents(&home).iter().any(|a| a.key == provider));
            let mut cursors = HashMap::new();
            let now = now_ms();
            let events = scan_source(source, now, &mut cursors);
            assert_eq!(events.len(), 1, "{relative}");
            assert_eq!(events[0].0.provider, provider);
            assert_eq!(events[0].0.state, "coding");
            assert!(!format!("{events:?}").contains("PRIVATE"));
            assert!(scan_source(source, now + 1, &mut cursors).is_empty());
            fs::write(root.join("secrets.log"), b"PRIVATE CONTENT").unwrap();
            fs::remove_file(root.join("activity.log")).unwrap();
            assert!(scan_source(source, now_ms(), &mut cursors).is_empty());
            fs::remove_dir_all(&root).unwrap();
        }
        assert!(detected_agents(&sources(&home, None, None)).is_empty());
        fs::remove_dir_all(home).unwrap();
    }

    #[test]
    fn gemini_activity_uses_one_session_and_focuses_the_latest_host() {
        let home = std::env::temp_dir().join(format!("bosscat-gemini-activity-{}", now_ms()));
        let t3 = home.join(".t3/userdata/providers/antigravity/brain/session/transcript.jsonl");
        let standalone = home.join(".gemini/antigravity/brain/session/task.md");
        let ignored = home.join(".t3/userdata/host.jsonl");
        let now = now_ms();
        for (path, modified) in [
            (&t3, now - 2000),
            (&standalone, now - 1000),
            (&ignored, now),
        ] {
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, "SECRET metadata-only activity").unwrap();
            File::options()
                .write(true)
                .open(path)
                .unwrap()
                .set_times(
                    fs::FileTimes::new().set_modified(UNIX_EPOCH + Duration::from_millis(modified)),
                )
                .unwrap();
        }
        let source = sources(&home, None, None)
            .into_iter()
            .find(|source| source.provider == "gemini")
            .unwrap();
        let mut cursors = HashMap::new();
        for (path, hint, modified) in [
            (&standalone, "Antigravity", now - 1000),
            (&t3, "T3 Code", now + 1000),
            (&standalone, "Antigravity", now + 2000),
        ] {
            File::options()
                .write(true)
                .open(path)
                .unwrap()
                .set_times(
                    fs::FileTimes::new().set_modified(UNIX_EPOCH + Duration::from_millis(modified)),
                )
                .unwrap();
            let events = scan_source(&source, now + 2000, &mut cursors);
            assert_eq!(events.len(), 1);
            let event = &events[0].0;
            assert_eq!(event.id, "gemini-activity");
            assert_eq!(event.provider, "gemini");
            assert_eq!(event.name.as_deref(), Some("Gemini"));
            assert_eq!(event.window_hint.as_deref(), Some(hint));
            assert_eq!(event.state, "coding");
            assert!(!format!("{event:?}").contains("SECRET"));
            assert_eq!(cursors.len(), 1);
            assert!(scan_source(&source, now + 2001, &mut cursors).is_empty());
        }
        assert!(home.starts_with(std::env::temp_dir()));
        fs::remove_dir_all(home).unwrap();
    }

    #[test]
    fn compressed_dsh_sessions_are_metadata_only_and_never_clone() {
        let home = std::env::temp_dir().join(format!("bosscat-dsh-{}", now_ms()));
        let root = home.join(".dsh/sessions/2026/12/thread");
        fs::create_dir_all(&root).unwrap();
        let path = root.join("session.v4.jsonl.zstd");
        fs::write(&path, b"\xff\x00PRIVATE_COMPRESSED_CONTENT").unwrap();
        #[cfg(windows)]
        let locked = {
            use std::os::windows::fs::OpenOptionsExt;
            fs::OpenOptions::new()
                .write(true)
                .share_mode(0)
                .open(&path)
                .unwrap()
        };
        let source = sources(&home, None, None)
            .into_iter()
            .find(|source| source.provider == "dsh")
            .unwrap();
        let mut cursors = HashMap::new();
        let now = now_ms();
        let events = scan_source(&source, now, &mut cursors);
        assert_eq!(
            events.len(),
            1,
            "a session locked against content reads still works"
        );
        assert_eq!(events[0].0.id, "dsh-activity");
        assert_eq!(events[0].0.provider, "dsh");
        assert_eq!(events[0].0.name.as_deref(), Some("DSH"));
        assert_eq!(events[0].0.window_hint.as_deref(), Some("DSH"));
        assert_eq!(events[0].0.state, "coding");
        assert!(!format!("{events:?}").contains("PRIVATE"));
        assert!(scan_source(&source, now + 1, &mut cursors).is_empty());
        assert_eq!(
            scan_source(&source, now + 16_000, &mut cursors)[0].0.state,
            "done"
        );
        assert_eq!(
            scan_source(&source, now + 29_000, &mut cursors)[0].0.state,
            "idle"
        );
        #[cfg(windows)]
        drop(locked);
        fs::write(&path, b"CHANGED_SIZE_ONLY").unwrap();
        fs::write(root.join("other.jsonl"), b"NOT_JSON").unwrap();
        assert_eq!(scan_source(&source, now_ms(), &mut cursors).len(), 1);
        assert_eq!(cursors.len(), 1);
        fs::remove_file(&path).unwrap();
        fs::remove_file(root.join("other.jsonl")).unwrap();
        for name in [
            ".credentials.yaml",
            "credentials.log",
            "AUTH.jsonl",
            "secrets.zstd",
            "tokens.log",
            "config.env",
            "cert.pem",
            "private.key",
            ".env.local",
        ] {
            fs::write(root.join(name), b"PRIVATE").unwrap();
            assert!(!safe_activity_name(name));
        }
        fs::create_dir(root.join("auth-sessions")).unwrap();
        fs::write(root.join("auth-sessions/activity.log"), b"PRIVATE").unwrap();
        assert!(scan_source(&source, now_ms(), &mut cursors).is_empty());
        fs::remove_dir_all(home).unwrap();
    }

    #[test]
    fn dsh_projection_cache_is_discovered_and_tracks_metadata_without_reading() {
        let home = std::env::temp_dir().join(format!("bosscat-dsh-projection-{}", now_ms()));
        let root = home.join(".dsh/storages/session_projcache/sessions");
        fs::create_dir_all(&root).unwrap();
        let path = root.join("session-background.json");
        fs::write(&path, b"\xff\x00PRIVATE_UNREADABLE_CONTENT").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&path, fs::Permissions::from_mode(0o000)).unwrap();
        }
        #[cfg(windows)]
        let locked = {
            use std::os::windows::fs::OpenOptionsExt;
            fs::OpenOptions::new()
                .write(true)
                .share_mode(0)
                .open(&path)
                .unwrap()
        };
        let sources = sources(&home, None, None);
        let source = sources
            .iter()
            .find(|source| source.provider == "dsh")
            .unwrap();
        let detected = detected_agents(&sources);
        let mut cursors = HashMap::new();
        let now = now_ms();
        let events = scan_source(source, now, &mut cursors);
        let unchanged = scan_source(source, now + 1, &mut cursors);
        // Metadata changes must be visible even when the size and contents are unchanged.
        let modified = now - 5_000;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&path, fs::Permissions::from_mode(0o600)).unwrap();
        }
        #[cfg(windows)]
        drop(locked);
        File::options()
            .write(true)
            .open(&path)
            .unwrap()
            .set_times(
                fs::FileTimes::new().set_modified(UNIX_EPOCH + Duration::from_millis(modified)),
            )
            .unwrap();
        let updated = scan_source(source, now + 1, &mut cursors);
        let settled = scan_source(source, now + 30_000, &mut cursors);
        fs::remove_dir_all(home).unwrap();
        assert_eq!(
            detected,
            [DetectedAgent {
                key: "dsh".into(),
                name: "DSH".into()
            }]
        );
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].0.id, "dsh-activity");
        assert_eq!(events[0].0.state, "coding");
        assert_eq!(events[0].0.window_hint.as_deref(), Some("DSH"));
        assert!(!format!("{events:?}").contains("PRIVATE"));
        assert!(unchanged.is_empty());
        assert_eq!(updated.len(), 1);
        assert_eq!(updated[0].0.state, "coding");
        assert_eq!(settled[0].0.state, "idle");
        assert_eq!(cursors.len(), 1);
        assert!(cursors.values().all(|cursor| cursor.offset == 0));
    }

    #[test]
    fn dsh_projection_json_does_not_enable_unrelated_json_or_duplicate_activity() {
        let home = std::env::temp_dir().join(format!("bosscat-dsh-json-scope-{}", now_ms()));
        for relative in [
            ".dsh/sessions/session-unrelated.json",
            ".dsh/storages/session_projcache/sessions/secrets.json",
            ".workbuddy/sessions/session-unrelated.json",
            ".cursor/session_projcache/sessions/session-unrelated.json",
        ] {
            let path = home.join(relative);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, b"PRIVATE_JSON").unwrap();
        }
        let sources = sources(&home, None, None);
        for provider in ["dsh", "workbuddy", "cursor"] {
            let source = sources
                .iter()
                .find(|source| source.provider == provider)
                .unwrap();
            assert!(
                scan_source(source, now_ms(), &mut HashMap::new()).is_empty(),
                "{provider}"
            );
        }
        let source = sources
            .iter()
            .find(|source| source.provider == "dsh")
            .unwrap();
        let projection = home.join(".dsh/storages/session_projcache/sessions/session-active.json");
        fs::write(&projection, b"PRIVATE_JSON").unwrap();
        let compressed = home.join(".dsh/sessions/session.v4.jsonl.zstd");
        fs::write(&compressed, b"PRIVATE_COMPRESSED").unwrap();
        let mut cursors = HashMap::new();
        let events = scan_source(source, now_ms(), &mut cursors);
        fs::remove_file(compressed).unwrap();
        let _ = scan_source(source, now_ms(), &mut cursors);
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].0.id, "dsh-activity");
        assert_eq!(cursors.len(), 1);
        assert_eq!(
            cursors.values().next().unwrap().path.as_ref(),
            Some(&projection)
        );
        fs::remove_dir_all(home).unwrap();
    }

    #[test]
    fn workbuddy_combines_roots_and_wal_activity_but_ignores_unrelated_files() {
        let home = std::env::temp_dir().join(format!("bosscat-workbuddy-{}", now_ms()));
        let appdata = home.join("roaming");
        let local = home.join("local");
        for root in [
            home.join(".workbuddy"),
            appdata.join("WorkBuddy"),
            local.join("WorkBuddy"),
        ] {
            fs::create_dir_all(root.join("sessions")).unwrap();
            fs::write(root.join("sessions/activity.db-wal"), b"PRIVATE").unwrap();
            fs::write(root.join("unrelated.log"), b"PRIVATE").unwrap();
        }
        let source = sources(&home, Some(&appdata), Some(&local))
            .into_iter()
            .find(|source| source.provider == "workbuddy")
            .unwrap();
        let mut cursors = HashMap::new();
        let events = scan_source(&source, now_ms(), &mut cursors);
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].0.id, "workbuddy-activity");
        assert_eq!(events[0].0.name.as_deref(), Some("WorkBuddy"));
        assert_eq!(cursors.len(), 1);
        for root in &source.roots {
            let activity = root.join("sessions/activity.db-wal");
            if activity.is_file() {
                fs::remove_file(activity).unwrap();
            }
        }
        assert!(scan_source(&source, now_ms(), &mut cursors).is_empty());
        fs::remove_dir_all(home).unwrap();
    }
    #[test]
    fn codex_detects_approval_and_input_requests_without_copying_content() {
        for kind in [
            "request_user_input",
            "exec_approval_request",
            "apply_patch_approval_request",
            "approval_required",
            "user_input_request",
            "custom_approval",
            "custom_user_input",
        ] {
            let event = parse_codex_line(&serde_json::json!({ "type": "event_msg", "payload": { "type": kind, "text": "SECRET" } })).unwrap();
            assert_eq!(event.state, "waiting", "{kind}");
            assert_eq!(
                event.waiting_message.as_deref(),
                Some("Your input is needed")
            );
            assert!(!format!("{event:?}").contains("SECRET"));
        }
        for kind in ["function_call", "custom_tool_call"] {
            let event = parse_codex_line(&serde_json::json!({ "type": "response_item", "payload": { "type": kind, "name": "functions.request_user_input", "arguments": "SECRET" } })).unwrap();
            assert_eq!(event.state, "waiting");
        }
    }
    #[test]
    fn codex_maps_real_work_errors_and_completion() {
        for (outer, kind, state) in [
            ("response_item", "reasoning", "coding"),
            ("event_msg", "agent_reasoning", "coding"),
            ("event_msg", "turn_aborted", "error"),
            ("event_msg", "error", "error"),
            ("event_msg", "task_complete", "done"),
        ] {
            let event = parse_codex_line(
                &serde_json::json!({ "type": outer, "payload": { "type": kind } }),
            )
            .unwrap();
            assert_eq!(event.state, state);
            if state == "coding" {
                assert_eq!(event.intensity, Some(0.85));
            }
        }
        for (tool, state) in [("apply_patch", "coding"), ("web_search", "tool")] {
            let event = parse_codex_line(&serde_json::json!({ "type": "response_item", "payload": { "type": "function_call", "name": tool } })).unwrap();
            assert_eq!(event.state, state);
        }
    }

    #[test]
    fn codex_aborted_turns_distinguish_cancellation_from_errors() {
        let path = std::env::temp_dir().join(format!("bosscat-codex-aborted-{}.json", now_ms()));
        let mut hub = crate::state::SessionHub::new(path.clone());
        let mut error_count = 0;
        for (index, (reason, state)) in [
            (Some("interrupted"), "idle"),
            (Some("  InTeRrUpTeD  "), "idle"),
            (Some("cancelled"), "idle"),
            (Some(" CANCELED "), "idle"),
            (Some("user_interrupted"), "idle"),
            (Some("aborted_by_user"), "idle"),
            (None, "error"),
            (Some(""), "error"),
            (Some("failed"), "error"),
            (Some("error"), "error"),
            (Some("timeout"), "error"),
        ]
        .into_iter()
        .enumerate()
        {
            let mut line = serde_json::json!({
                "type": "event_msg",
                "payload": { "type": "turn_aborted" }
            });
            if let Some(reason) = reason {
                line["payload"]["reason"] = reason.into();
            }
            let mut event = parse_codex_line(&line).unwrap();
            assert_eq!(event.state, state, "reason: {reason:?}");
            event.id = format!("aborted-{index}");
            hub.update(event, Source::Watcher, 1000).unwrap();
            error_count += u64::from(state == "error");
            assert_eq!(hub.stats.error_count, error_count);
        }
        let _ = fs::remove_file(path);
    }

    #[test]
    fn stale_logs_are_not_revived_and_estimated_activity_settles() {
        assert!(recent_log(1000, 120_999));
        assert!(!recent_log(1000, 121_000));
        assert!(!recent_log(1000, 900_000));
        assert_eq!(activity_state(0), "coding");
        assert_eq!(activity_state(14_999), "coding");
        assert_eq!(activity_state(15_000), "done");
        assert_eq!(activity_state(27_999), "done");
        assert_eq!(activity_state(28_000), "idle");
        assert_eq!(activity_state(35_001), "idle");
    }
    #[test]
    fn token_counters_do_not_dismiss_a_pending_approval_or_restart_a_finished_turn() {
        let path = std::env::temp_dir().join(format!("bosscat-approval-tail-{}.jsonl", now_ms()));
        for state in ["request_user_input", "task_complete"] {
            let mut cursor = Cursor::default();
            fs::write(&path, format!("{{\"type\":\"event_msg\",\"payload\":{{\"type\":\"{state}\"}}}}\n{{\"type\":\"event_msg\",\"payload\":{{\"type\":\"token_count\",\"info\":{{\"total_token_usage\":{{\"total_tokens\":42}}}}}}}}\n")).unwrap();
            let events = tail_events(
                &path,
                "codex",
                &mut cursor,
                fs::metadata(&path).unwrap().len(),
            )
            .unwrap();
            let stats_path = path.with_extension("json");
            let mut hub = crate::state::SessionHub::new(stats_path.clone());
            for event in events {
                hub.update(event, Source::Watcher, 1000).unwrap();
            }
            assert_eq!(hub.list()[0].tokens_total, 42);
            assert_eq!(
                hub.list()[0].state,
                if state == "request_user_input" {
                    "waiting"
                } else {
                    "done"
                }
            );
            let mut count = parse_codex_line(
                &serde_json::json!({"type":"event_msg","payload":{"type":"token_count"}}),
            )
            .unwrap();
            count.id = hub.list()[0].id.clone();
            hub.update(count, Source::Watcher, 14_000).unwrap();
            assert_eq!(
                hub.list()[0].state,
                if state == "request_user_input" {
                    "waiting"
                } else {
                    "idle"
                }
            );
            let _ = fs::remove_file(stats_path);
        }
        fs::remove_file(path).unwrap();
    }
    #[test]
    fn background_watcher_detects_agents_emits_changes_and_stops() {
        use std::{
            io::Write,
            sync::{atomic::AtomicUsize, Mutex},
            time::Instant,
        };
        let home = std::env::temp_dir().join(format!("bosscat-watch-{}", now_ms()));
        let codex = home.join(".codex/sessions/2026/12/11/thread.jsonl");
        let claude = home.join(".claude/projects/project/claude.jsonl");
        let t3 = home.join(".t3/userdata/providers/antigravity/brain/session/transcript.jsonl");
        let gemini = home.join(".gemini/antigravity/brain/session/task.md");
        for path in [&codex, &claude, &t3, &gemini] {
            fs::create_dir_all(path.parent().unwrap()).unwrap();
        }
        fs::write(&codex, "{\"type\":\"session_meta\",\"payload\":{\"id\":\"codex-test\",\"cwd\":\"C:/project\"}}\n{\"type\":\"response_item\",\"payload\":{\"type\":\"reasoning\"}}\n").unwrap();
        fs::write(&claude, "{\"sessionId\":\"claude-test\",\"message\":{\"content\":[{\"type\":\"thinking\",\"thinking\":\"SECRET\"}]}}\n").unwrap();
        fs::write(&t3, "SECRET non-JSON transcript").unwrap();
        fs::write(&gemini, "SECRET brain content").unwrap();
        let stale = codex.with_file_name("stale.jsonl");
        fs::write(&stale, "{\"type\":\"session_meta\",\"payload\":{\"id\":\"stale-codex\"}}\n{\"type\":\"response_item\",\"payload\":{\"type\":\"reasoning\"}}\n").unwrap();
        File::options()
            .write(true)
            .open(&stale)
            .unwrap()
            .set_times(
                fs::FileTimes::new()
                    .set_modified(UNIX_EPOCH + Duration::from_millis(now_ms() - 121_000)),
            )
            .unwrap();
        let hub = Arc::new(Mutex::new(crate::state::SessionHub::new(
            home.join("stats.json"),
        )));
        let stop = Arc::new(AtomicBool::new(false));
        let notifications = Arc::new(AtomicUsize::new(0));
        let count = notifications.clone();
        let worker = watch(
            home.clone(),
            hub.clone(),
            stop.clone(),
            Arc::new(move || {
                count.fetch_add(1, Ordering::Relaxed);
            }),
        );
        let wait_until = |condition: &dyn Fn() -> bool| {
            let deadline = Instant::now() + Duration::from_secs(5);
            while !condition() && Instant::now() < deadline {
                thread::sleep(Duration::from_millis(20));
            }
            condition()
        };
        let discovered = wait_until(&|| {
            let sessions = hub.lock().unwrap().list();
            ["codex-test", "claude-test", "gemini-activity"]
                .iter()
                .all(|id| sessions.iter().any(|session| session.id == *id))
        });
        let mut file = fs::OpenOptions::new().append(true).open(&codex).unwrap();
        writeln!(file, "{{\"type\":\"response_item\",\"payload\":{{\"type\":\"function_call\",\"name\":\"apply_patch\",\"arguments\":\"SECRET CODE\"}}}}").unwrap();
        drop(file);
        let grew = wait_until(&|| {
            hub.lock()
                .unwrap()
                .list()
                .iter()
                .any(|s| s.id == "codex-test" && s.state == "coding")
        });
        let mut rotated = true;
        for index in 0..3 {
            thread::sleep(Duration::from_millis(20));
            let changed_at = now_ms();
            fs::write(
                home.join(format!(
                    ".t3/userdata/providers/antigravity/brain/session/other-{index}.jsonl"
                )),
                "activity",
            )
            .unwrap();
            rotated &= wait_until(&|| {
                hub.lock()
                    .unwrap()
                    .list()
                    .iter()
                    .any(|s| s.id == "gemini-activity" && s.updated_at >= changed_at)
            });
        }
        stop.store(true, Ordering::Relaxed);
        worker.join().unwrap();
        let sessions = hub.lock().unwrap().list();
        assert!(home.starts_with(std::env::temp_dir()));
        fs::remove_dir_all(home).unwrap();
        assert!(discovered && grew);
        assert!(rotated);
        assert!(sessions.iter().all(|s| s.id != "stale-codex"));
        assert!(sessions.iter().any(|s| s.id == "claude-test"));
        assert!(sessions.iter().all(|s| s.provider != "t3"));
        let gemini_sessions: Vec<_> = sessions.iter().filter(|s| s.provider == "gemini").collect();
        assert_eq!(
            gemini_sessions.len(),
            1,
            "rotating Antigravity files across hosts must not clone cats"
        );
        assert_eq!(gemini_sessions[0].id, "gemini-activity");
        assert_eq!(gemini_sessions[0].window_hint.as_deref(), Some("T3 Code"));
        assert!(notifications.load(Ordering::Relaxed) >= 2);
        assert!(sessions
            .iter()
            .all(|s| !format!("{s:?}").contains("SECRET")));
    }
    #[test]
    fn codex_tail_tracks_metadata_tokens_and_partial_lines_without_replays() {
        let path = std::env::temp_dir().join(format!("bosscat-tail-{}.jsonl", now_ms()));
        fs::write(&path, concat!(
            "{\"type\":\"session_meta\",\"payload\":{\"id\":\"test-thread\",\"cwd\":\"C:/private/project\"}}\n",
            "{\"type\":\"response_item\",\"payload\":{\"type\":\"reasoning\",\"text\":\"SECRET\"}}\n",
            "{\"type\":\"response_item\",\"payload\":{\"type\":\"custom_tool_call\",\"name\":\"apply_patch\",\"input\":\"SECRET CODE\"}}\n",
            "{\"type\":\"event_msg\",\"payload\":{\"type\":\"token_count\",\"info\":{\"total_token_usage\":{\"total_tokens\":42}}}}\n",
            "{\"type\":\"event_msg\",\"payload\":{\"type\":\"task_complete\"}}"
        )).unwrap();
        let mut cursor = Cursor::default();
        let size = fs::metadata(&path).unwrap().len();
        let events = tail_events(&path, "codex", &mut cursor, size).unwrap();
        assert_eq!(events.len(), 3);
        assert_eq!(events[0].state, "coding");
        assert_eq!(events[1].state, "coding");
        assert_eq!(events[2].tokens_total, Some(42));
        assert_eq!(events[1].id, "test-thread");
        assert!(!format!("{events:?}").contains("SECRET"));
        cursor.size = size;
        use std::io::Write;
        let mut file = fs::OpenOptions::new().append(true).open(&path).unwrap();
        writeln!(file).unwrap();
        let events = tail_events(&path, "codex", &mut cursor, size + 1).unwrap();
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].state, "done");
        assert!(tail_events(&path, "codex", &mut cursor, size + 1)
            .unwrap()
            .is_empty());
        drop(file);
        fs::remove_file(path).unwrap();
    }
    #[test]
    fn claude_content_is_never_copied() {
        let e = parse_claude_line(&serde_json::json!({ "message": { "content": [{ "type": "tool_use", "name": "Write", "input": { "content": "SECRET" } }] } })).unwrap();
        assert_eq!(e.state, "coding");
        assert!(!format!("{e:?}").contains("SECRET"));
        assert_eq!(
            parse_claude_line(&serde_json::json!({ "message": { "stop_reason": "end_turn" } }))
                .unwrap()
                .state,
            "done"
        );
        assert_eq!(
            parse_claude_line(&serde_json::json!({ "is_error": true }))
                .unwrap()
                .state,
            "error"
        );
    }
}
