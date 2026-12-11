use crate::{
    server::{coding_tool, Notify, SharedHub},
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
            (_, "turn_aborted" | "error") => "error",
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
                    && (extension == "log"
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

pub fn watch(
    home: PathBuf,
    hub: SharedHub,
    stop: Arc<AtomicBool>,
    notify: Notify,
) -> thread::JoinHandle<()> {
    thread::spawn(move || {
        let mut cursors: HashMap<PathBuf, Cursor> = HashMap::new();
        while !stop.load(Ordering::Relaxed) {
            let now = now_ms();
            let before = hub.lock().map(|h| h.list()).unwrap_or_default();
            for (provider, relative, activity) in [
                ("codex", ".codex/sessions", false),
                ("claude", ".claude/projects", false),
                ("t3", ".t3", true),
                ("gemini", ".gemini/antigravity", true),
            ] {
                let mut files = Vec::new();
                let mut budget = 8192;
                recent_files(
                    &home.join(relative),
                    10,
                    now,
                    activity,
                    &mut files,
                    &mut budget,
                );
                if activity {
                    files.sort_by_key(|(_, _, modified)| std::cmp::Reverse(*modified));
                    files.truncate(1);
                }
                for (path, size, modified) in files {
                    let cursor_key = if activity {
                        PathBuf::from(format!("{provider}-activity"))
                    } else {
                        path.clone()
                    };
                    let cursor = cursors.entry(cursor_key).or_default();
                    let same_file = cursor.path.as_ref() == Some(&path);
                    if !activity
                        && (!recent_log(modified, now)
                            || (same_file && cursor.size == size && cursor.modified == modified))
                    {
                        continue;
                    }
                    let events = if activity {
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
                            id: format!("{provider}-activity"),
                            provider: provider.into(),
                            name: Some(
                                if provider == "t3" {
                                    "T3 Code"
                                } else {
                                    "Gemini"
                                }
                                .into(),
                            ),
                            state: state.into(),
                            intensity: Some(if state == "coding" { 0.82 } else { 0.0 }),
                            window_hint: Some(
                                if provider == "t3" {
                                    "T3 Code"
                                } else {
                                    "Antigravity"
                                }
                                .into(),
                            ),
                            detail: Some("Recent local log activity (estimated)".into()),
                            ..Default::default()
                        }]
                    } else {
                        match tail_events(&path, provider, cursor, size) {
                            Ok(events) => events,
                            Err(_) => continue,
                        }
                    };
                    cursor.size = size;
                    cursor.modified = modified;
                    cursor.path = Some(path);
                    if let Ok(mut h) = hub.lock() {
                        for event in events {
                            let _ = h.update(
                                event,
                                Source::Watcher,
                                if activity { now } else { modified.min(now) },
                            );
                        }
                    }
                }
            }
            cursors.retain(|_, c| now.saturating_sub(c.modified) < 600_000);
            let changed = if let Ok(mut h) = hub.lock() {
                h.tick(now);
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
        let t3 = home.join(".t3/session/transcript.jsonl");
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
        let discovered = wait_until(&|| hub.lock().unwrap().list().len() == 4);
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
                home.join(format!(".t3/session/other-{index}.jsonl")),
                "activity",
            )
            .unwrap();
            rotated &= wait_until(&|| {
                hub.lock()
                    .unwrap()
                    .list()
                    .iter()
                    .any(|s| s.provider == "t3" && s.updated_at >= changed_at)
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
        let t3_sessions: Vec<_> = sessions.iter().filter(|s| s.provider == "t3").collect();
        assert_eq!(
            t3_sessions.len(),
            1,
            "rotating active T3 files must not clone cats"
        );
        assert_eq!(t3_sessions[0].id, "t3-activity");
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
