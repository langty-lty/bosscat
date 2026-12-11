use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    fs,
    path::PathBuf,
    time::{SystemTime, UNIX_EPOCH},
};

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentSession {
    pub id: String,
    pub provider: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
    pub state: String,
    pub intensity: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub waiting_message: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub window_hint: Option<String>,
    pub tokens_total: u64,
    pub lines_changed: u64,
    pub tool_calls: u64,
    pub active_seconds: u64,
    pub updated_at: u64,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IncomingEvent {
    pub id: String,
    pub provider: String,
    pub state: String,
    pub name: Option<String>,
    pub project: Option<String>,
    pub intensity: Option<f64>,
    pub detail: Option<String>,
    pub tool_name: Option<String>,
    pub waiting_message: Option<String>,
    pub window_hint: Option<String>,
    pub tokens_delta: Option<u64>,
    pub lines_delta: Option<u64>,
    pub tool_call_delta: Option<u64>,
    pub tokens_total: Option<u64>,
    #[serde(skip)]
    pub snapshot: bool,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyBossStats {
    pub date: String,
    pub total_active_seconds: u64,
    pub total_tokens: u64,
    pub total_lines_changed: u64,
    pub total_tool_calls: u64,
    pub error_count: u64,
    pub waiting_count: u64,
    pub provider_seconds: HashMap<String, u64>,
}

#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HookConnectionInfo {
    pub port: u16,
    pub running: bool,
    pub event_url: String,
    pub claude_hook_url: String,
    pub codex_hook_url: String,
    pub claude_hook_snippet: String,
    pub powershell_test_command: String,
    pub curl_test_command: String,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Source {
    Hook,
    Watcher,
}
struct TrackedSession {
    session: AgentSession,
    source: Source,
    accounted_at: u64,
    active_ms: u64,
}
pub struct SessionHub {
    sessions: HashMap<String, TrackedSession>,
    pub stats: DailyBossStats,
    stats_path: PathBuf,
    last_save: u64,
    dirty: bool,
}

pub fn clean(value: &str, limit: usize) -> String {
    value
        .chars()
        .filter(|c| {
            !c.is_control() && !matches!(*c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
        })
        .take(limit)
        .collect::<String>()
        .trim()
        .to_string()
}
pub fn project_name(value: &str) -> String {
    clean(
        value
            .trim_end_matches(['/', '\\'])
            .rsplit(['/', '\\'])
            .next()
            .unwrap_or(""),
        96,
    )
}
pub fn active(state: &str) -> bool {
    matches!(state, "coding" | "tool" | "thinking")
}
fn priority(state: &str) -> u8 {
    match state {
        "waiting" => 6,
        "error" => 5,
        "coding" | "tool" => 4,
        "thinking" => 3,
        "done" => 2,
        _ => 1,
    }
}

fn today() -> String {
    #[cfg(windows)]
    {
        #[repr(C)]
        #[derive(Default)]
        struct LocalTime {
            year: u16,
            month: u16,
            weekday: u16,
            day: u16,
            hour: u16,
            minute: u16,
            second: u16,
            millis: u16,
        }
        #[link(name = "kernel32")]
        extern "system" {
            fn GetLocalTime(time: *mut LocalTime);
        }
        let mut t = LocalTime::default();
        unsafe {
            GetLocalTime(&mut t);
        }
        format!("{:04}-{:02}-{:02}", t.year, t.month, t.day)
    }
    #[cfg(not(windows))]
    {
        // shortcut: UTC day outside Windows; use a local calendar library when shipping other platforms.
        let z = (now_ms() / 86_400_000) as i64 + 719468;
        let era = z / 146097;
        let doe = z - era * 146097;
        let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
        let mut y = yoe + era * 400;
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        let mp = (5 * doy + 2) / 153;
        let d = doy - (153 * mp + 2) / 5 + 1;
        let m = mp + if mp < 10 { 3 } else { -9 };
        y += i64::from(m <= 2);
        format!("{y:04}-{m:02}-{d:02}")
    }
}

impl SessionHub {
    pub fn new(stats_path: PathBuf) -> Self {
        let date = today();
        let stats = fs::read(&stats_path)
            .ok()
            .and_then(|bytes| serde_json::from_slice::<DailyBossStats>(&bytes).ok())
            .filter(|s| s.date == date)
            .unwrap_or_else(|| DailyBossStats {
                date,
                ..Default::default()
            });
        Self {
            sessions: HashMap::new(),
            stats,
            stats_path,
            last_save: 0,
            dirty: false,
        }
    }
    pub fn update(&mut self, event: IncomingEvent, source: Source, now: u64) -> Result<(), String> {
        if event.id.is_empty() || event.id.len() > 256 || event.id.chars().any(char::is_control) {
            return Err("Invalid session id".into());
        }
        if !["codex", "claude", "gemini", "cursor", "t3", "custom"]
            .contains(&event.provider.as_str())
            || ![
                "idle", "thinking", "coding", "tool", "waiting", "error", "done",
            ]
            .contains(&event.state.as_str())
        {
            return Err("Invalid provider or state".into());
        }
        if self.sessions.get(&event.id).is_some_and(|t| {
            source == Source::Watcher
                && (now < t.session.updated_at
                    || (t.source == Source::Hook
                        && now <= t.session.updated_at.saturating_add(2000)))
        }) {
            return Ok(());
        }
        // Fresh hooks beat the overlapping log tail; a later turn can still resume monitoring.
        self.tick(now);
        if !self.sessions.contains_key(&event.id) && self.sessions.len() >= 256 {
            return Err("Session limit reached".into());
        }
        let tracked = self
            .sessions
            .entry(event.id.clone())
            .or_insert_with(|| TrackedSession {
                session: AgentSession {
                    id: event.id.clone(),
                    provider: event.provider.clone(),
                    name: event.provider.clone(),
                    project: None,
                    state: "idle".into(),
                    intensity: 0.0,
                    detail: None,
                    tool_name: None,
                    waiting_message: None,
                    window_hint: None,
                    tokens_total: 0,
                    lines_changed: 0,
                    tool_calls: 0,
                    active_seconds: 0,
                    updated_at: now,
                },
                source,
                accounted_at: now,
                active_ms: 0,
            });
        let s = &mut tracked.session;
        if !event.snapshot && event.state != s.state {
            if event.state == "waiting" {
                self.stats.waiting_count = self.stats.waiting_count.saturating_add(1);
            }
            if event.state == "error" {
                self.stats.error_count = self.stats.error_count.saturating_add(1);
            }
        }
        let tokens = event
            .tokens_total
            .map(|v| v.saturating_sub(s.tokens_total))
            .unwrap_or(event.tokens_delta.unwrap_or(0));
        s.tokens_total = s.tokens_total.saturating_add(tokens);
        let lines = event.lines_delta.unwrap_or(0);
        let calls = event.tool_call_delta.unwrap_or(0);
        s.lines_changed = s.lines_changed.saturating_add(lines);
        s.tool_calls = s.tool_calls.saturating_add(calls);
        if !event.snapshot {
            self.stats.total_tokens = self.stats.total_tokens.saturating_add(tokens);
            self.stats.total_lines_changed = self.stats.total_lines_changed.saturating_add(lines);
            self.stats.total_tool_calls = self.stats.total_tool_calls.saturating_add(calls);
        }
        s.provider = event.provider;
        s.state = event.state;
        s.intensity = event
            .intensity
            .filter(|v| v.is_finite())
            .unwrap_or(if active(&s.state) { 0.7 } else { 0.2 })
            .clamp(0.0, 1.0);
        if let Some(name) = event.name {
            s.name = clean(&name, 96);
        }
        if let Some(project) = event.project {
            s.project = Some(project_name(&project));
        }
        if let Some(hint) = event.window_hint {
            s.window_hint = Some(clean(&hint, 96));
        }
        s.detail = event.detail.map(|v| clean(&v, 96));
        s.tool_name = event.tool_name.map(|v| clean(&v, 64));
        s.waiting_message = if s.state == "waiting" {
            Some(
                event
                    .waiting_message
                    .map(|v| clean(&v, 96))
                    .unwrap_or_else(|| "Your input is needed".into()),
            )
        } else {
            None
        };
        s.updated_at = now;
        tracked.source = source;
        tracked.accounted_at =
            tracked
                .accounted_at
                .max(if event.snapshot { now_ms() } else { now });
        self.dirty = true;
        Ok(())
    }
    pub fn tick(&mut self, now: u64) {
        let date = today();
        if self.stats.date != date {
            self.save(true);
            self.stats = DailyBossStats {
                date,
                ..Default::default()
            };
            self.dirty = true;
            for t in self.sessions.values_mut() {
                t.accounted_at = now;
            }
        }
        for t in self.sessions.values_mut() {
            let s = &mut t.session;
            if active(&s.state) {
                let elapsed = now
                    .min(s.updated_at.saturating_add(35_000))
                    .saturating_sub(t.accounted_at);
                let before = t.active_ms / 1000;
                t.active_ms = t.active_ms.saturating_add(elapsed);
                let seconds = t.active_ms / 1000 - before;
                s.active_seconds = t.active_ms / 1000;
                self.stats.total_active_seconds =
                    self.stats.total_active_seconds.saturating_add(seconds);
                let count = self
                    .stats
                    .provider_seconds
                    .entry(s.provider.clone())
                    .or_default();
                *count = count.saturating_add(seconds);
                self.dirty |= seconds > 0;
            }
            t.accounted_at = t.accounted_at.max(now);
            if (active(&s.state) && now.saturating_sub(s.updated_at) >= 35_000)
                || (s.state == "done" && now.saturating_sub(s.updated_at) >= 25_000)
            {
                s.state = "idle".into();
                s.intensity = 0.0;
                s.detail = None;
                s.tool_name = None;
            }
        }
        self.sessions
            .retain(|_, t| now.saturating_sub(t.session.updated_at) < 600_000);
        self.save(false);
    }
    pub fn list(&self) -> Vec<AgentSession> {
        let mut list: Vec<_> = self.sessions.values().map(|t| t.session.clone()).collect();
        list.sort_by(|a, b| {
            priority(&b.state)
                .cmp(&priority(&a.state))
                .then(b.updated_at.cmp(&a.updated_at))
                .then(a.id.cmp(&b.id))
        });
        list.truncate(4);
        list
    }
    pub fn save(&mut self, force: bool) {
        let now = now_ms();
        if !self.dirty || (!force && now.saturating_sub(self.last_save) < 5000) {
            return;
        }
        let result = (|| -> std::io::Result<()> {
            if let Some(dir) = self.stats_path.parent() {
                fs::create_dir_all(dir)?;
            }
            let bytes = serde_json::to_vec_pretty(&self.stats)?;
            let temp = self.stats_path.with_extension("tmp");
            fs::write(&temp, bytes)?;
            // MoveFileEx replaces an existing destination atomically on Windows.
            #[cfg(windows)]
            {
                use std::os::windows::ffi::OsStrExt;
                #[link(name = "kernel32")]
                extern "system" {
                    fn MoveFileExW(from: *const u16, to: *const u16, flags: u32) -> i32;
                }
                let from: Vec<u16> = temp.as_os_str().encode_wide().chain(Some(0)).collect();
                let to: Vec<u16> = self
                    .stats_path
                    .as_os_str()
                    .encode_wide()
                    .chain(Some(0))
                    .collect();
                if unsafe { MoveFileExW(from.as_ptr(), to.as_ptr(), 9) } == 0 {
                    return Err(std::io::Error::last_os_error());
                }
            }
            #[cfg(not(windows))]
            fs::rename(temp, &self.stats_path)?;
            Ok(())
        })();
        if result.is_ok() {
            self.last_save = now;
            self.dirty = false;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snapshots_seed_totals_without_recounting_history_and_hooks_allow_later_turns() {
        let path = std::env::temp_dir().join(format!("bosscat-counters-{}.json", now_ms()));
        let mut hub = SessionHub::new(path.clone());
        let event = |state: &str, total, snapshot| IncomingEvent {
            id: "thread".into(),
            provider: "codex".into(),
            state: state.into(),
            tokens_total: Some(total),
            tool_call_delta: Some(1),
            snapshot,
            ..Default::default()
        };
        hub.update(event("thinking", 100, true), Source::Watcher, 1000)
            .unwrap();
        assert_eq!(hub.stats.total_tokens, 0);
        assert_eq!(hub.stats.total_tool_calls, 0);
        hub.update(event("coding", 120, false), Source::Watcher, 2000)
            .unwrap();
        hub.update(event("done", 120, false), Source::Hook, 3000)
            .unwrap();
        hub.update(event("coding", 120, false), Source::Watcher, 3500)
            .unwrap();
        assert_eq!(hub.list()[0].state, "done");
        hub.update(event("thinking", 150, false), Source::Watcher, 6000)
            .unwrap();
        assert_eq!(hub.list()[0].state, "thinking");
        assert_eq!(hub.stats.total_tokens, 50);
        hub.save(true);
        let _ = fs::remove_file(path);
    }
    #[test]
    fn priority_decay_privacy_and_source_precedence() {
        let path = std::env::temp_dir().join(format!("bosscat-hub-{}.json", now_ms()));
        let mut hub = SessionHub::new(path.clone());
        for (id, state) in [
            ("a", "coding"),
            ("b", "waiting"),
            ("c", "error"),
            ("d", "thinking"),
            ("e", "done"),
        ] {
            hub.update(
                IncomingEvent {
                    id: id.into(),
                    provider: "codex".into(),
                    state: state.into(),
                    name: Some("x\n".repeat(100)),
                    ..Default::default()
                },
                Source::Hook,
                1000,
            )
            .unwrap();
        }
        assert_eq!(
            hub.list().iter().map(|s| s.id.as_str()).collect::<Vec<_>>(),
            ["b", "c", "a", "d"]
        );
        hub.update(
            IncomingEvent {
                id: "b".into(),
                provider: "codex".into(),
                state: "done".into(),
                ..Default::default()
            },
            Source::Watcher,
            2000,
        )
        .unwrap();
        assert_eq!(hub.list()[0].state, "waiting");
        assert_eq!(hub.list()[0].name.chars().count(), 96);
        hub.tick(40_000);
        assert_eq!(hub.stats.total_active_seconds, 70);
        assert!(hub
            .sessions
            .values()
            .filter(|t| ["a", "d", "e"].contains(&t.session.id.as_str()))
            .all(|t| t.session.state == "idle"));
        hub.save(true);
        let loaded = SessionHub::new(path.clone());
        assert_eq!(loaded.stats.waiting_count, 1);
        assert!(!fs::read_to_string(&path).unwrap().contains("session"));
        hub.tick(601_001);
        assert!(hub.list().is_empty());
        let _ = fs::remove_file(path);
    }
}
