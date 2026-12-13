use crate::presence::OpenAgent;
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::PathBuf,
    time::{SystemTime, UNIX_EPOCH},
};

// Leave room for eight desks after the frontend filters or merges candidates.
pub const MAX_LISTED_SESSIONS: usize = 16;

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
    #[serde(skip)]
    pub counters_only: bool,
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
    pub codex_notify_snippet: String,
    pub powershell_test_command: String,
    pub curl_test_command: String,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Source {
    Hook,
    Watcher,
    Presence,
}
struct TrackedSession {
    session: AgentSession,
    source: Source,
    state_since: u64,
    accounted_at: u64,
    active_ms: u64,
}
pub struct SessionHub {
    sessions: HashMap<String, TrackedSession>,
    open_providers: HashSet<String>,
    pub stats: DailyBossStats,
    stats_path: PathBuf,
    last_save: u64,
    last_tick: u64,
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
pub fn normalize_provider(value: &str) -> String {
    let slug: String = value
        .to_ascii_lowercase()
        .chars()
        .filter(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '_' | '-'))
        .take(32)
        .collect();
    if slug.is_empty() {
        "custom".into()
    } else {
        slug
    }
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

#[cfg(unix)]
pub(crate) mod unix_time {
    use std::{
        ffi::{c_char, c_int, c_long},
        mem::MaybeUninit,
    };

    // Full Darwin/glibc/musl layout, including the fields after tm_isdst.
    // On supported 64-bit macOS/Linux targets, time_t is a signed C long.
    #[repr(C)]
    pub(crate) struct Tm {
        pub(crate) tm_sec: c_int,
        pub(crate) tm_min: c_int,
        pub(crate) tm_hour: c_int,
        pub(crate) tm_mday: c_int,
        pub(crate) tm_mon: c_int,
        pub(crate) tm_year: c_int,
        pub(crate) tm_wday: c_int,
        pub(crate) tm_yday: c_int,
        pub(crate) tm_isdst: c_int,
        pub(crate) tm_gmtoff: c_long,
        pub(crate) tm_zone: *const c_char,
    }

    #[link(name = "c")]
    extern "C" {
        fn localtime_r(time: *const c_long, result: *mut Tm) -> *mut Tm;
        pub(crate) fn mktime(time: *mut Tm) -> c_long;
    }

    pub(crate) fn local_time(seconds: u64) -> Option<Tm> {
        let seconds = c_long::try_from(seconds).ok()?;
        let mut result = MaybeUninit::<Tm>::uninit();
        // localtime_r initializes the entire struct only on success.
        unsafe {
            if localtime_r(&seconds, result.as_mut_ptr()).is_null() {
                None
            } else {
                Some(result.assume_init())
            }
        }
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
    #[cfg(unix)]
    {
        let seconds = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        unix_time::local_time(seconds)
            .map(|tm| {
                format!(
                    "{:04}-{:02}-{:02}",
                    tm.tm_year + 1900,
                    tm.tm_mon + 1,
                    tm.tm_mday
                )
            })
            .unwrap_or_else(utc_today)
    }
    #[cfg(not(any(windows, unix)))]
    {
        utc_today()
    }
}

#[cfg(not(windows))]
fn utc_today() -> String {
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
            open_providers: HashSet::new(),
            stats,
            stats_path,
            last_save: 0,
            last_tick: 0,
            dirty: false,
        }
    }
    pub fn update(
        &mut self,
        mut event: IncomingEvent,
        source: Source,
        now: u64,
    ) -> Result<(), String> {
        if event.id.is_empty() || event.id.len() > 256 || event.id.chars().any(char::is_control) {
            return Err("Invalid session id".into());
        }
        event.provider = normalize_provider(&event.provider);
        if ![
            "idle", "thinking", "coding", "tool", "waiting", "error", "done",
        ]
        .contains(&event.state.as_str())
        {
            return Err("Invalid state".into());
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
        if event.counters_only {
            if let Some(tracked) = self.sessions.get(&event.id) {
                event.state = tracked.session.state.clone();
                event.intensity = Some(tracked.session.intensity);
                event.detail = tracked.session.detail.clone();
                event.tool_name = tracked.session.tool_name.clone();
                event.waiting_message = tracked.session.waiting_message.clone();
            }
        }
        if source != Source::Presence {
            self.sessions.retain(|_, t| {
                t.source != Source::Presence || t.session.provider != event.provider
            });
        }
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
                state_since: now,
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
        if s.state != event.state {
            tracked.state_since = now;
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
    pub fn sync_presence(&mut self, open: Vec<OpenAgent>, now: u64) {
        self.open_providers = open.iter().map(|agent| agent.provider.clone()).collect();
        self.tick(now);
        self.sessions.retain(|_, t| {
            t.source != Source::Presence || self.open_providers.contains(&t.session.provider)
        });
        for agent in open {
            if self
                .sessions
                .values()
                .any(|t| t.source != Source::Presence && t.session.provider == agent.provider)
            {
                continue;
            }
            let id = format!("{}-presence", agent.provider);
            let name = clean(&agent.name, 96);
            let hint = clean(&agent.window_hint, 96);
            if self.sessions.get(&id).is_some_and(|t| {
                t.session.name == name && t.session.window_hint.as_deref() == Some(hint.as_str())
            }) {
                continue;
            }
            let _ = self.update(
                IncomingEvent {
                    id,
                    provider: agent.provider,
                    name: Some(name),
                    state: "idle".into(),
                    intensity: Some(0.0),
                    detail: Some("App open · standing by".into()),
                    window_hint: Some(hint),
                    ..Default::default()
                },
                Source::Presence,
                now,
            );
        }
    }
    pub fn tick(&mut self, now: u64) {
        self.last_tick = self.last_tick.max(now);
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
            if ((active(&s.state) || s.state == "error")
                && now.saturating_sub(s.updated_at) >= 35_000)
                || (s.state == "done" && now.saturating_sub(t.state_since) >= 12_000)
            {
                t.state_since = if s.state == "done" {
                    t.state_since.saturating_add(12_000)
                } else {
                    s.updated_at.saturating_add(35_000)
                };
                s.state = "idle".into();
                s.intensity = 0.0;
                s.detail = None;
                s.tool_name = None;
            }
        }
        self.sessions.retain(|_, t| {
            self.open_providers.contains(&t.session.provider)
                || now.saturating_sub(t.session.updated_at) < 600_000
        });
        self.save(false);
    }
    pub fn list(&self) -> Vec<AgentSession> {
        self.list_with_limit(MAX_LISTED_SESSIONS)
    }
    pub fn list_with_limit(&self, limit: usize) -> Vec<AgentSession> {
        let now = self.last_tick;
        let all_idle = self.sessions.values().all(|t| t.session.state == "idle");
        let idle_limit = if all_idle { 90_000 } else { 45_000 };
        // Prune idle pets from the desk, retaining short-lived counters for resumed turns.
        let mut list: Vec<_> = self
            .sessions
            .values()
            .filter(|t| {
                t.session.state != "idle"
                    || self.open_providers.contains(&t.session.provider)
                    || now.saturating_sub(t.state_since) <= idle_limit
            })
            .map(|t| t.session.clone())
            .collect();
        list.sort_by(|a, b| {
            priority(&b.state)
                .cmp(&priority(&a.state))
                .then(b.updated_at.cmp(&a.updated_at))
                .then(a.id.cmp(&b.id))
        });
        list.truncate(limit);
        list.sort_by(|a, b| a.provider.cmp(&b.provider).then(a.id.cmp(&b.id)));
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
    fn hook_connection_info_defaults_to_an_empty_codex_notify_snippet() {
        let info = HookConnectionInfo::default();
        assert!(info.codex_notify_snippet.is_empty());
        assert_eq!(
            serde_json::to_value(info).unwrap()["codexNotifySnippet"],
            ""
        );
    }

    #[cfg(unix)]
    #[test]
    fn today_uses_the_local_calendar_and_iso_date_format() {
        let local_date = || {
            let tm = unix_time::local_time(now_ms() / 1000).unwrap();
            format!(
                "{:04}-{:02}-{:02}",
                tm.tm_year + 1900,
                tm.tm_mon + 1,
                tm.tm_mday
            )
        };
        let before = local_date();
        let date = today();
        let after = local_date();
        assert!(date == before || date == after);
        assert_eq!(date.len(), 10);
        assert!(date.bytes().enumerate().all(|(i, b)| {
            if i == 4 || i == 7 {
                b == b'-'
            } else {
                b.is_ascii_digit()
            }
        }));
    }

    #[cfg(all(unix, target_pointer_width = "64"))]
    #[test]
    fn unix_tm_layout_includes_timezone_fields() {
        use std::mem::{align_of, offset_of, size_of};
        use unix_time::Tm;

        assert_eq!(size_of::<Tm>(), 56);
        assert_eq!(align_of::<Tm>(), 8);
        assert_eq!(offset_of!(Tm, tm_gmtoff), 40);
        assert_eq!(offset_of!(Tm, tm_zone), 48);
    }

    fn open_codex() -> Vec<OpenAgent> {
        vec![OpenAgent {
            provider: "codex".into(),
            name: "Codex".into(),
            window_hint: "My project — Codex".into(),
        }]
    }

    #[test]
    fn presence_stays_idle_without_counting_standby_and_closes_immediately() {
        let path = std::env::temp_dir().join(format!("bosscat-presence-idle-{}.json", now_ms()));
        let mut hub = SessionHub::new(path.clone());
        hub.sync_presence(open_codex(), 1000);
        let session = &hub.list()[0];
        assert_eq!(session.id, "codex-presence");
        assert_eq!(session.provider, "codex");
        assert_eq!(session.name, "Codex");
        assert_eq!(session.state, "idle");
        assert_eq!(session.intensity, 0.0);
        assert_eq!(session.detail.as_deref(), Some("App open · standing by"));
        assert_eq!(session.window_hint.as_deref(), Some("My project — Codex"));
        let initial = hub.list();
        hub.sync_presence(open_codex(), 3400);
        assert_eq!(
            hub.list(),
            initial,
            "unchanged scans do not emit a heartbeat"
        );
        hub.tick(901_000);
        assert_eq!(hub.list().len(), 1);
        assert_eq!(hub.stats.total_active_seconds, 0);
        assert!(hub.stats.provider_seconds.is_empty());
        assert_eq!(hub.list()[0].active_seconds, 0);
        hub.sync_presence(Vec::new(), 901_001);
        assert!(hub.list().is_empty());
        assert!(hub.sessions.is_empty());
        let _ = fs::remove_file(path);
    }

    #[test]
    fn presence_keeps_hook_and_watcher_sessions_without_duplicates_or_extra_active_time() {
        for (label, source) in [("hook", Source::Hook), ("watcher", Source::Watcher)] {
            for presence_first in [false, true] {
                let path = std::env::temp_dir().join(format!(
                    "bosscat-presence-{label}-{presence_first}-{}.json",
                    now_ms()
                ));
                let mut hub = SessionHub::new(path.clone());
                if presence_first {
                    hub.sync_presence(open_codex(), 1000);
                }
                hub.update(
                    IncomingEvent {
                        id: "task".into(),
                        provider: "codex".into(),
                        state: "coding".into(),
                        ..Default::default()
                    },
                    source,
                    2000,
                )
                .unwrap();
                assert_eq!(
                    hub.list().len(),
                    1,
                    "real activity immediately replaces standby"
                );
                hub.sync_presence(open_codex(), 3000);
                assert_eq!(hub.sessions.len(), 1);
                assert_eq!(hub.list()[0].id, "task");
                assert_eq!(hub.list()[0].state, "coding");
                hub.tick(902_000);
                assert_eq!(hub.list().len(), 1);
                assert_eq!(hub.list()[0].state, "idle");
                assert_eq!(
                    hub.list()[0].updated_at,
                    2000,
                    "presence preserves task freshness"
                );
                assert_eq!(hub.stats.total_active_seconds, 35);
                assert_eq!(hub.stats.provider_seconds["codex"], 35);
                hub.sync_presence(open_codex(), 903_000);
                assert_eq!(hub.list()[0].id, "task");
                hub.sync_presence(Vec::new(), 904_000);
                assert!(
                    hub.list().is_empty(),
                    "closed apps resume normal stale cleanup"
                );
                let _ = fs::remove_file(path);
            }
        }
    }

    #[test]
    fn completed_open_session_remains_idle_until_app_closes() {
        let path = std::env::temp_dir().join(format!("bosscat-presence-done-{}.json", now_ms()));
        let mut hub = SessionHub::new(path.clone());
        hub.update(
            IncomingEvent {
                id: "completed".into(),
                provider: "codex".into(),
                state: "done".into(),
                ..Default::default()
            },
            Source::Hook,
            1000,
        )
        .unwrap();
        hub.sync_presence(open_codex(), 2000);
        hub.tick(13_000);
        assert_eq!(hub.list()[0].state, "idle");
        hub.tick(103_001);
        assert_eq!(hub.list().len(), 1);
        assert_eq!(hub.list()[0].id, "completed");
        assert_eq!(hub.stats.total_active_seconds, 0);
        hub.sync_presence(Vec::new(), 103_002);
        assert!(hub.list().is_empty());
        assert!(
            hub.sessions.contains_key("completed"),
            "recent task counters are retained"
        );
        let _ = fs::remove_file(path);
    }

    #[test]
    fn presence_deduplicates_updates_hints_and_only_retains_open_providers() {
        let path = std::env::temp_dir().join(format!("bosscat-presence-sync-{}.json", now_ms()));
        let mut hub = SessionHub::new(path.clone());
        let mut open = open_codex();
        open.extend(open_codex());
        open.push(OpenAgent {
            provider: "t3".into(),
            name: "T3 Code".into(),
            window_hint: "T3 Code".into(),
        });
        hub.sync_presence(open, 1000);
        assert_eq!(hub.list().len(), 2);
        let mut open = open_codex();
        open[0].window_hint = "Another project — Codex".into();
        hub.sync_presence(open, 2000);
        assert_eq!(hub.list().len(), 1);
        assert_eq!(
            hub.list()[0].window_hint.as_deref(),
            Some("Another project — Codex")
        );
        assert!(!hub.sessions.contains_key("t3-presence"));
        hub.sync_presence(Vec::new(), 2001);
        assert!(
            hub.list().is_empty(),
            "even a newly created idle presence disappears immediately"
        );
        assert_eq!(hub.stats.total_active_seconds, 0);
        let _ = fs::remove_file(path);
    }

    #[test]
    fn opening_an_app_restores_its_recent_idle_session_instead_of_adding_standby() {
        let path = std::env::temp_dir().join(format!("bosscat-presence-reopen-{}.json", now_ms()));
        let mut hub = SessionHub::new(path.clone());
        hub.update(
            IncomingEvent {
                id: "recent".into(),
                provider: "codex".into(),
                state: "idle".into(),
                ..Default::default()
            },
            Source::Watcher,
            1000,
        )
        .unwrap();
        hub.tick(91_001);
        assert!(hub.list().is_empty());
        hub.sync_presence(open_codex(), 92_000);
        assert_eq!(hub.list().len(), 1);
        assert_eq!(hub.list()[0].id, "recent");
        assert!(!hub.sessions.contains_key("codex-presence"));
        let _ = fs::remove_file(path);
    }

    #[test]
    fn arbitrary_provider_slugs_are_preserved_and_safe() {
        for (input, expected) in [
            ("DSH", "dsh"),
            ("WorkBuddy", "workbuddy"),
            (" My-Agent_42! /", "my-agent_42"),
            ("?!鲸", "custom"),
        ] {
            assert_eq!(normalize_provider(input), expected);
        }
        assert_eq!(normalize_provider(&"A".repeat(80)), "a".repeat(32));
        let path = std::env::temp_dir().join(format!("bosscat-provider-{}.json", now_ms()));
        let mut hub = SessionHub::new(path.clone());
        for provider in ["DSH", "WorkBuddy", "custom-bot"] {
            hub.update(
                IncomingEvent {
                    id: provider.into(),
                    provider: provider.into(),
                    state: "coding".into(),
                    ..Default::default()
                },
                Source::Hook,
                1000,
            )
            .unwrap();
        }
        hub.tick(2000);
        for key in ["dsh", "workbuddy", "custom-bot"] {
            assert!(hub.list().iter().any(|session| session.provider == key));
            assert_eq!(hub.stats.provider_seconds[key], 1);
        }
        let _ = fs::remove_file(path);
    }

    #[test]
    fn completion_celebrates_for_twelve_seconds_without_heartbeat_extension() {
        let path = std::env::temp_dir().join(format!("bosscat-celebrate-{}.json", now_ms()));
        let mut hub = SessionHub::new(path.clone());
        let done = || IncomingEvent {
            id: "done".into(),
            provider: "codex".into(),
            state: "done".into(),
            ..Default::default()
        };
        hub.update(done(), Source::Hook, 1000).unwrap();
        hub.update(done(), Source::Hook, 11_000).unwrap();
        hub.tick(12_999);
        assert_eq!(hub.list()[0].state, "done");
        hub.tick(13_000);
        assert_eq!(hub.list()[0].state, "idle");
        assert_eq!(hub.list()[0].intensity, 0.0);
        hub.tick(103_001);
        assert!(
            hub.list().is_empty(),
            "last idle session yields to the default resting pet"
        );
        let _ = fs::remove_file(path);
    }

    #[test]
    fn errors_cool_after_35_seconds_from_the_latest_event_then_hide_when_idle() {
        let path = std::env::temp_dir().join(format!("bosscat-error-cooldown-{}.json", now_ms()));
        let mut hub = SessionHub::new(path.clone());
        let error = || IncomingEvent {
            id: "error".into(),
            provider: "codex".into(),
            state: "error".into(),
            intensity: Some(0.9),
            detail: Some("Tool failed".into()),
            tool_name: Some("shell".into()),
            ..Default::default()
        };
        hub.update(error(), Source::Hook, 1000).unwrap();
        hub.tick(35_999);
        assert_eq!(hub.list()[0].state, "error");
        hub.update(error(), Source::Hook, 35_999).unwrap();
        hub.tick(36_000);
        assert_eq!(
            hub.list()[0].state,
            "error",
            "a new error renews the cooldown"
        );
        hub.tick(70_998);
        assert_eq!(hub.list()[0].state, "error");
        hub.tick(70_999);
        let cooled = &hub.list()[0];
        assert_eq!(cooled.state, "idle");
        assert_eq!(cooled.intensity, 0.0);
        assert_eq!(cooled.detail, None);
        assert_eq!(cooled.tool_name, None);
        assert_eq!(cooled.updated_at, 35_999);
        assert_eq!(hub.sessions["error"].state_since, 70_999);
        assert_eq!(hub.stats.error_count, 1);
        assert_eq!(hub.stats.total_active_seconds, 0);
        hub.tick(160_999);
        assert_eq!(hub.list().len(), 1);
        hub.tick(161_000);
        assert!(hub.list().is_empty());
        assert!(
            hub.sessions.contains_key("error"),
            "recent counters are retained"
        );
        let _ = fs::remove_file(path);
    }

    #[test]
    fn delayed_error_cooldown_preserves_idle_deadlines_and_open_app_presence() {
        for (label, open, waiting, idle_limit) in [
            ("alone", false, false, 90_000),
            ("beside-waiting", false, true, 45_000),
            ("open", true, false, 90_000),
        ] {
            let path = std::env::temp_dir()
                .join(format!("bosscat-error-cooldown-{label}-{}.json", now_ms()));
            let mut hub = SessionHub::new(path.clone());
            hub.update(
                IncomingEvent {
                    id: "error".into(),
                    provider: "codex".into(),
                    state: "error".into(),
                    ..Default::default()
                },
                Source::Hook,
                1000,
            )
            .unwrap();
            if open {
                hub.sync_presence(open_codex(), 2000);
            }
            if waiting {
                hub.update(
                    IncomingEvent {
                        id: "waiting".into(),
                        provider: "claude".into(),
                        state: "waiting".into(),
                        ..Default::default()
                    },
                    Source::Hook,
                    2000,
                )
                .unwrap();
            }
            // A delayed tick starts the idle timeout at the original cooldown deadline.
            let idle_deadline = 36_000 + idle_limit;
            hub.tick(idle_deadline);
            assert_eq!(hub.sessions["error"].session.state, "idle");
            assert_eq!(hub.sessions["error"].state_since, 36_000);
            assert!(hub.list().iter().any(|s| s.id == "error"));
            hub.tick(idle_deadline + 1);
            assert_eq!(hub.list().iter().any(|s| s.id == "error"), open);
            if open {
                assert_eq!(hub.list()[0].state, "idle");
                hub.sync_presence(Vec::new(), idle_deadline + 2);
                assert!(hub.list().is_empty());
            }
            let _ = fs::remove_file(path);
        }
    }

    #[test]
    fn idle_sessions_are_pruned_after_45_seconds_beside_working_agents() {
        let path = std::env::temp_dir().join(format!("bosscat-prune-{}.json", now_ms()));
        let mut hub = SessionHub::new(path.clone());
        let event = |id: &str, state: &str| IncomingEvent {
            id: id.into(),
            provider: "custom".into(),
            state: state.into(),
            ..Default::default()
        };
        hub.update(event("finished", "idle"), Source::Hook, 1000)
            .unwrap();
        hub.update(event("working", "coding"), Source::Hook, 30_000)
            .unwrap();
        // An idle heartbeat must not postpone the cleanup deadline.
        hub.update(event("finished", "idle"), Source::Hook, 40_000)
            .unwrap();
        hub.tick(46_000);
        assert_eq!(hub.list().len(), 2);
        hub.tick(46_001);
        assert_eq!(hub.list().len(), 1);
        assert_eq!(hub.list()[0].id, "working");
        let _ = fs::remove_file(path);
    }

    #[test]
    fn all_idle_crew_shrinks_after_90_seconds_but_keeps_waiting_alerts() {
        let path = std::env::temp_dir().join(format!("bosscat-all-idle-{}.json", now_ms()));
        let mut hub = SessionHub::new(path.clone());
        for id in ["a", "b"] {
            hub.update(
                IncomingEvent {
                    id: id.into(),
                    provider: "codex".into(),
                    state: "idle".into(),
                    ..Default::default()
                },
                Source::Hook,
                1000,
            )
            .unwrap();
        }
        hub.tick(91_000);
        assert_eq!(hub.list().len(), 2);
        hub.tick(91_001);
        assert!(hub.list().is_empty());
        hub.update(
            IncomingEvent {
                id: "approval".into(),
                provider: "codex".into(),
                state: "waiting".into(),
                ..Default::default()
            },
            Source::Hook,
            92_000,
        )
        .unwrap();
        hub.tick(200_000);
        assert_eq!(hub.list()[0].state, "waiting");
        let _ = fs::remove_file(path);
    }

    #[test]
    fn a_pruned_pet_resumes_without_recounting_cumulative_tokens() {
        let path = std::env::temp_dir().join(format!("bosscat-resume-{}.json", now_ms()));
        let mut hub = SessionHub::new(path.clone());
        let event = |state: &str, total| IncomingEvent {
            id: "resume".into(),
            provider: "codex".into(),
            state: state.into(),
            tokens_total: Some(total),
            ..Default::default()
        };
        hub.update(event("done", 100), Source::Hook, 1000).unwrap();
        hub.tick(103_001);
        assert!(hub.list().is_empty());
        hub.update(event("coding", 140), Source::Watcher, 104_000)
            .unwrap();
        assert_eq!(hub.list()[0].state, "coding");
        assert_eq!(hub.stats.total_tokens, 140);
        let _ = fs::remove_file(path);
    }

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
    fn desk_seats_stay_stable_when_timestamps_and_states_change() {
        let path = std::env::temp_dir().join(format!("bosscat-stable-seats-{}.json", now_ms()));
        let mut hub = SessionHub::new(path.clone());
        for index in 0..MAX_LISTED_SESSIONS {
            hub.update(
                IncomingEvent {
                    id: format!("session-{index:02}"),
                    provider: if index % 2 == 0 { "claude" } else { "codex" }.into(),
                    state: "coding".into(),
                    ..Default::default()
                },
                Source::Hook,
                1000 + index as u64 * 100,
            )
            .unwrap();
        }
        let keys = |sessions: Vec<AgentSession>| {
            sessions
                .into_iter()
                .map(|session| (session.provider, session.id))
                .collect::<Vec<_>>()
        };
        let expected: Vec<_> = ["claude", "codex"]
            .into_iter()
            .enumerate()
            .flat_map(|(parity, provider)| {
                (parity..MAX_LISTED_SESSIONS)
                    .step_by(2)
                    .map(move |index| (provider.to_string(), format!("session-{index:02}")))
            })
            .collect();
        assert_eq!(keys(hub.list()), expected);
        for (id, provider, state, now) in [
            ("session-00", "claude", "coding", 4000),
            ("session-01", "codex", "waiting", 5000),
        ] {
            hub.update(
                IncomingEvent {
                    id: id.into(),
                    provider: provider.into(),
                    state: state.into(),
                    ..Default::default()
                },
                Source::Hook,
                now,
            )
            .unwrap();
            assert_eq!(keys(hub.list()), expected);
        }
        let _ = fs::remove_file(path);
    }

    #[test]
    fn desk_selection_still_prefers_recent_sessions_before_assigning_seats() {
        for limit in [4, 8, MAX_LISTED_SESSIONS] {
            let path = std::env::temp_dir()
                .join(format!("bosscat-seat-selection-{limit}-{}.json", now_ms()));
            let mut hub = SessionHub::new(path.clone());
            for index in 0..=limit {
                hub.update(
                    IncomingEvent {
                        id: format!("session-{index:02}"),
                        provider: "codex".into(),
                        state: "coding".into(),
                        ..Default::default()
                    },
                    Source::Hook,
                    1000 + index as u64 * 100,
                )
                .unwrap();
            }
            let ids = |sessions: Vec<AgentSession>| {
                sessions.into_iter().map(|s| s.id).collect::<Vec<_>>()
            };
            let mut expected: Vec<_> = (1..=limit)
                .map(|index| format!("session-{index:02}"))
                .collect();
            assert_eq!(ids(hub.list_with_limit(limit)), expected);
            assert_eq!(hub.list().len(), MAX_LISTED_SESSIONS.min(limit + 1));
            assert_eq!(hub.list(), hub.list_with_limit(MAX_LISTED_SESSIONS));
            assert!(hub.list_with_limit(0).is_empty());
            assert_eq!(hub.list_with_limit(limit + 1).len(), limit + 1);
            hub.update(
                IncomingEvent {
                    id: "session-00".into(),
                    provider: "codex".into(),
                    state: "coding".into(),
                    ..Default::default()
                },
                Source::Hook,
                3000,
            )
            .unwrap();
            expected.remove(0);
            expected.insert(0, "session-00".into());
            assert_eq!(ids(hub.list_with_limit(limit)), expected);
            let _ = fs::remove_file(path);
        }
    }

    #[test]
    fn desk_selection_preserves_urgent_sessions_at_every_limit() {
        for limit in [4, 8, MAX_LISTED_SESSIONS] {
            let path = std::env::temp_dir()
                .join(format!("bosscat-seat-priority-{limit}-{}.json", now_ms()));
            let mut hub = SessionHub::new(path.clone());
            for (id, state) in [("waiting", "waiting"), ("error", "error")] {
                hub.update(
                    IncomingEvent {
                        id: id.into(),
                        provider: "codex".into(),
                        state: state.into(),
                        ..Default::default()
                    },
                    Source::Hook,
                    1000,
                )
                .unwrap();
            }
            // Insert in reverse order with tied timestamps to exercise the ID tie-breaker.
            for index in (0..limit).rev() {
                hub.update(
                    IncomingEvent {
                        id: format!("coding-{index:02}"),
                        provider: "codex".into(),
                        state: "coding".into(),
                        ..Default::default()
                    },
                    Source::Hook,
                    2000,
                )
                .unwrap();
            }
            let list = hub.list_with_limit(limit);
            let expected: Vec<_> = (0..limit - 2)
                .map(|index| format!("coding-{index:02}"))
                .chain(["error".into(), "waiting".into()])
                .collect();
            assert_eq!(list.into_iter().map(|s| s.id).collect::<Vec<_>>(), expected);
            let _ = fs::remove_file(path);
        }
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
        for index in 0..MAX_LISTED_SESSIONS - 4 {
            hub.update(
                IncomingEvent {
                    id: format!("idle-{index:02}"),
                    provider: "codex".into(),
                    state: "idle".into(),
                    ..Default::default()
                },
                Source::Hook,
                1000,
            )
            .unwrap();
        }
        let listed = hub.list();
        assert_eq!(listed.len(), MAX_LISTED_SESSIONS);
        assert_eq!(
            listed
                .iter()
                .take(5)
                .map(|s| s.id.as_str())
                .collect::<Vec<_>>(),
            ["a", "b", "c", "d", "e"]
        );
        assert!(!listed
            .iter()
            .any(|s| { s.id == format!("idle-{:02}", MAX_LISTED_SESSIONS - 5) }));
        assert_eq!(
            hub.list_with_limit(4)
                .iter()
                .map(|s| s.id.as_str())
                .collect::<Vec<_>>(),
            ["a", "b", "c", "d"]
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
        let waiting = hub.list().into_iter().find(|s| s.id == "b").unwrap();
        assert_eq!(waiting.state, "waiting");
        assert_eq!(waiting.name.chars().count(), 96);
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
