use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    fs::{self, File, Metadata},
    io::{BufRead, BufReader, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::{SystemTime, UNIX_EPOCH},
};

const DAY_MS: u64 = 86_400_000;
const MAX_FILES: usize = 500;

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyUsageBucket {
    pub date: String,
    pub total_tokens: u64,
    pub input_tokens: u64,
    pub output_tokens: u64,
    pub cached_tokens: u64,
    pub requests: u64,
    pub estimated_cost_usd: f64,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenUsageReport {
    pub range: String,
    pub total_tokens: u64,
    pub input_tokens: u64,
    pub output_tokens: u64,
    pub cached_tokens: u64,
    pub cache_write_tokens: u64,
    pub reasoning_tokens: u64,
    pub cache_hit_rate: f64,
    pub request_count: u64,
    pub estimated_cost_usd: f64,
    pub models: Vec<ModelUsage>,
    pub providers: Vec<ProviderUsage>,
    pub quotas: Vec<Quota>,
    pub daily: Vec<DailyUsageBucket>,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelUsage {
    pub model: String,
    pub provider: String,
    pub requests: u64,
    pub input_tokens: u64,
    pub output_tokens: u64,
    pub cached_tokens: u64,
    pub cache_write_tokens: u64,
    pub reasoning_tokens: u64,
    pub total_tokens: u64,
    pub estimated_cost_usd: f64,
    pub priced: bool,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderUsage {
    pub provider: String,
    pub requests: u64,
    pub total_tokens: u64,
    pub estimated_cost_usd: f64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Quota {
    pub provider: String,
    pub plan_type: String,
    pub used_percent: f64,
    pub window_minutes: u64,
    pub resets_at: u64,
}

// Deserialize an allowlist only: prompts, message content and tool/code fields are ignored.
#[derive(Default, Deserialize)]
struct LogEntry {
    timestamp: Option<String>,
    #[serde(rename = "type")]
    kind: Option<String>,
    payload: Option<Payload>,
    message: Option<Message>,
    #[serde(rename = "requestId")]
    request_id: Option<String>,
}

#[derive(Default, Deserialize)]
struct Payload {
    #[serde(rename = "type")]
    kind: Option<String>,
    model: Option<String>,
    info: Option<TokenInfo>,
    rate_limits: Option<RateLimits>,
}

#[derive(Default, Deserialize)]
struct TokenInfo {
    last_token_usage: Option<Tokens>,
    total_token_usage: Option<Tokens>,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq)]
#[serde(default)]
struct Tokens {
    input_tokens: u64,
    output_tokens: u64,
    #[serde(alias = "cache_read_input_tokens")]
    cached_input_tokens: u64,
    #[serde(alias = "cache_creation_input_tokens")]
    cache_write_input_tokens: u64,
    reasoning_output_tokens: u64,
    total_tokens: u64,
}

impl Tokens {
    fn delta(self, previous: Self) -> Self {
        Self {
            input_tokens: self.input_tokens.saturating_sub(previous.input_tokens),
            output_tokens: self.output_tokens.saturating_sub(previous.output_tokens),
            cached_input_tokens: self
                .cached_input_tokens
                .saturating_sub(previous.cached_input_tokens),
            cache_write_input_tokens: self
                .cache_write_input_tokens
                .saturating_sub(previous.cache_write_input_tokens),
            reasoning_output_tokens: self
                .reasoning_output_tokens
                .saturating_sub(previous.reasoning_output_tokens),
            total_tokens: self.total_tokens.saturating_sub(previous.total_tokens),
        }
    }

    fn normalize_total(&mut self) {
        if self.total_tokens == 0 {
            self.total_tokens = self.input_tokens.saturating_add(self.output_tokens);
        }
    }
}

#[derive(Default, Deserialize)]
struct Message {
    id: Option<String>,
    model: Option<String>,
    usage: Option<Tokens>,
}

#[derive(Deserialize)]
struct TranscriptEntry {
    step_index: Option<u64>,
    created_at: String,
    model: String,
    #[serde(default)]
    input_tokens: u64,
    #[serde(default)]
    cache_read_tokens: u64,
    #[serde(default)]
    output_tokens: u64,
}

#[derive(Deserialize)]
struct RateLimits {
    primary: Option<RateWindow>,
    plan_type: Option<String>,
}

#[derive(Deserialize)]
struct RateWindow {
    used_percent: f64,
    window_minutes: Option<u64>,
    resets_at: Option<u64>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Provider {
    Codex,
    Claude,
    Transcript,
}

fn provider_for_transcript_model(model: &str) -> &'static str {
    let model = model.to_ascii_lowercase();
    if model.contains("claude") {
        "claude"
    } else if ["gpt", "codex", "o1", "o3", "o4"]
        .iter()
        .any(|name| model.contains(name))
    {
        "codex"
    } else {
        "gemini"
    }
}

struct UsageEntry {
    timestamp: u64,
    model: String,
    tokens: Tokens,
    id: Option<String>,
}

#[derive(Default)]
struct ParsedFile {
    model: Option<String>,
    previous_total: Option<Tokens>,
    entries: Vec<UsageEntry>,
    quota: Option<(u64, Quota)>,
}

impl ParsedFile {
    fn parse_line(&mut self, line: &[u8], provider: Provider) {
        let needles: &[&str] = match provider {
            Provider::Codex => &["\"token_count\"", "\"turn_context\"", "\"session_meta\""],
            Provider::Claude => &["\"usage\""],
            Provider::Transcript => &["\"output_tokens\"", "\"input_tokens\""],
        };
        // Borrow the raw UTF-8 bytes; std substring search avoids per-byte iterator overhead.
        let Ok(raw) = std::str::from_utf8(line) else {
            return;
        };
        if !needles.iter().any(|needle| raw.contains(needle)) {
            return;
        }
        match provider {
            Provider::Transcript => self.transcript(line),
            Provider::Codex | Provider::Claude => {
                let Ok(entry) = serde_json::from_slice::<LogEntry>(line) else {
                    return;
                };
                if provider == Provider::Codex {
                    self.codex(entry);
                } else {
                    self.claude(entry);
                }
            }
        }
    }

    fn transcript(&mut self, line: &[u8]) {
        let Ok(entry) = serde_json::from_slice::<TranscriptEntry>(line) else {
            return;
        };
        let Some(timestamp) = parse_iso_timestamp_ms(&entry.created_at) else {
            return;
        };
        let input_tokens = entry.input_tokens.saturating_add(entry.cache_read_tokens);
        let total_tokens = input_tokens.saturating_add(entry.output_tokens);
        if total_tokens > 0 {
            self.entries.push(UsageEntry {
                timestamp,
                model: entry.model,
                tokens: Tokens {
                    input_tokens,
                    cached_input_tokens: entry.cache_read_tokens,
                    output_tokens: entry.output_tokens,
                    total_tokens,
                    ..Default::default()
                },
                id: entry.step_index.map(|step| step.to_string()),
            });
        }
    }

    fn codex(&mut self, entry: LogEntry) {
        let Some(payload) = entry.payload else {
            return;
        };
        match entry.kind.as_deref() {
            Some("turn_context" | "session_meta") => {
                if let Some(model) = payload.model {
                    self.model = Some(model);
                }
                return;
            }
            Some("event_msg") if payload.kind.as_deref() == Some("token_count") => {}
            _ => return,
        }
        let timestamp = entry.timestamp.as_deref().and_then(parse_iso_timestamp_ms);
        if let (Some(timestamp), Some(limits)) = (timestamp, payload.rate_limits) {
            if let Some(primary) = limits.primary {
                if primary.used_percent.is_finite()
                    && primary.used_percent >= 0.0
                    && self.quota.as_ref().is_none_or(|(at, _)| timestamp >= *at)
                {
                    self.quota = Some((
                        timestamp,
                        Quota {
                            provider: "codex".into(),
                            plan_type: limits.plan_type.unwrap_or_else(|| "unknown".into()),
                            used_percent: primary.used_percent,
                            window_minutes: primary.window_minutes.unwrap_or(0),
                            resets_at: primary.resets_at.unwrap_or(0),
                        },
                    ));
                }
            }
        }
        let Some(info) = payload.info else {
            return;
        };
        let duplicate =
            info.total_token_usage.is_some() && info.total_token_usage == self.previous_total;
        let tokens = info.last_token_usage.or_else(|| {
            info.total_token_usage
                .map(|total| total.delta(self.previous_total.unwrap_or_default()))
        });
        if let Some(total) = info.total_token_usage {
            // Retain pre-cutoff totals too, so the first in-range delta is accurate.
            self.previous_total = Some(total);
        }
        if duplicate {
            return;
        }
        if let (Some(timestamp), Some(mut tokens)) = (timestamp, tokens) {
            tokens.normalize_total();
            if tokens.total_tokens > 0 {
                self.entries.push(UsageEntry {
                    timestamp,
                    model: self.model.clone().unwrap_or_else(|| "codex".into()),
                    tokens,
                    id: None,
                });
            }
        }
    }

    fn claude(&mut self, entry: LogEntry) {
        let Some(timestamp) = entry.timestamp.as_deref().and_then(parse_iso_timestamp_ms) else {
            return;
        };
        let Some(message) = entry.message else {
            return;
        };
        let Some(mut tokens) = message.usage else {
            return;
        };
        tokens.input_tokens = tokens
            .input_tokens
            .saturating_add(tokens.cached_input_tokens)
            .saturating_add(tokens.cache_write_input_tokens);
        tokens.total_tokens = tokens.input_tokens.saturating_add(tokens.output_tokens);
        self.entries.push(UsageEntry {
            timestamp,
            model: message.model.unwrap_or_else(|| "claude".into()),
            tokens,
            id: message
                .id
                .filter(|id| !id.is_empty())
                .or_else(|| entry.request_id.filter(|id| !id.is_empty())),
        });
    }
}

struct LogFile {
    path: PathBuf,
    provider: Provider,
    modified: SystemTime,
    created: Option<SystemTime>,
    len: u64,
}

struct CachedFile {
    modified: SystemTime,
    created: Option<SystemTime>,
    offset: u64,
    tail: Option<TailState>,
    parsed: ParsedFile,
}

struct TailState {
    offset: u64,
    model: Option<String>,
    previous_total: Option<Tokens>,
    entries_len: usize,
    quota: Option<(u64, Quota)>,
}

#[derive(Default)]
struct UsageCache {
    files: HashMap<PathBuf, CachedFile>,
}

impl UsageCache {
    fn scan(&mut self, home: &Path, range: &str, cutoff: u64) -> TokenUsageReport {
        let mut files = Vec::new();
        for (path, provider) in [
            (home.join(".codex/sessions"), Provider::Codex),
            (home.join(".claude/projects"), Provider::Claude),
            (home.join(".gemini/antigravity/brain"), Provider::Transcript),
            (home.join(".t3/userdata"), Provider::Transcript),
        ] {
            collect_files(&path, provider, cutoff.saturating_sub(DAY_MS), &mut files);
        }
        files.sort_by(|a, b| b.modified.cmp(&a.modified).then(a.path.cmp(&b.path)));
        files.truncate(MAX_FILES);
        let selected: HashSet<_> = files.iter().map(|file| file.path.clone()).collect();
        self.files.retain(|path, _| selected.contains(path));
        for file in &files {
            self.update(file);
        }
        self.report(&files, range, cutoff)
    }

    fn update(&mut self, file: &LogFile) {
        let cached = self.files.get(&file.path);
        if cached.is_some_and(|cached| {
            cached.modified == file.modified
                && cached.offset == file.len
                && cached.created == file.created
        }) {
            return;
        }
        let Ok(mut source) = File::open(&file.path) else {
            self.files.remove(&file.path);
            return;
        };
        let append = cached.is_some_and(|cached| {
            cached.created == file.created
                && file.modified >= cached.modified
                && file.len > cached.offset
        });
        if !append {
            self.files.insert(
                file.path.clone(),
                CachedFile {
                    modified: file.modified,
                    created: file.created,
                    offset: 0,
                    tail: None,
                    parsed: ParsedFile::default(),
                },
            );
        }
        let cached = self.files.get_mut(&file.path).unwrap();
        if let Some(tail) = cached.tail.take() {
            cached.offset = tail.offset;
            cached.parsed.model = tail.model;
            cached.parsed.previous_total = tail.previous_total;
            cached.parsed.entries.truncate(tail.entries_len);
            cached.parsed.quota = tail.quota;
        }
        if source.seek(SeekFrom::Start(cached.offset)).is_err() {
            return;
        }
        // Read a consistent length even while the CLI appends new events.
        let mut reader = BufReader::with_capacity(64 * 1024, source.take(file.len - cached.offset));
        let mut line = Vec::new();
        loop {
            line.clear();
            match reader.read_until(b'\n', &mut line) {
                Ok(0) | Err(_) => break,
                Ok(size) => {
                    if !line.ends_with(b"\n") {
                        cached.tail = Some(TailState {
                            offset: cached.offset,
                            model: cached.parsed.model.clone(),
                            previous_total: cached.parsed.previous_total,
                            entries_len: cached.parsed.entries.len(),
                            quota: cached.parsed.quota.clone(),
                        });
                    }
                    cached.parsed.parse_line(&line, file.provider);
                    cached.offset += size as u64;
                }
            }
        }
        cached.modified = file.modified;
    }

    fn report(&self, files: &[LogFile], range: &str, cutoff: u64) -> TokenUsageReport {
        let mut models: HashMap<(&str, &str), ModelUsage> = HashMap::new();
        let mut daily = empty_daily_buckets(range, cutoff);
        let last_date = daily.last().map(|day| day.date.clone()).unwrap_or_default();
        let included = |entry: &UsageEntry| {
            entry.timestamp >= cutoff
                && (
                    // A zero cutoff is the internal unbounded metadata/benchmark scan.
                    cutoff == 0
                        || local_calendar_day(entry.timestamp)
                            .is_some_and(|day| calendar_date(day) <= last_date)
                )
        };
        let mut claude: HashMap<&str, &UsageEntry> = HashMap::new();
        let mut quota: Option<&(u64, Quota)> = None;
        for file in files {
            let Some(cached) = self.files.get(&file.path) else {
                continue;
            };
            if let Some(latest) = &cached.parsed.quota {
                if quota.is_none_or(|(timestamp, _)| latest.0 > *timestamp) {
                    quota = Some(latest);
                }
            }
            let mut transcript_steps = HashSet::new();
            for entry in &cached.parsed.entries {
                if file.provider == Provider::Transcript
                    && entry
                        .id
                        .as_deref()
                        .is_some_and(|id| !transcript_steps.insert(id))
                {
                    continue;
                }
                if file.provider == Provider::Claude {
                    if let Some(id) = entry.id.as_deref() {
                        let previous = claude.entry(id).or_insert(entry);
                        if (entry.tokens.output_tokens, entry.tokens.total_tokens)
                            > (previous.tokens.output_tokens, previous.tokens.total_tokens)
                        {
                            *previous = entry;
                        }
                        continue;
                    }
                }
                if included(entry) {
                    let provider = match file.provider {
                        Provider::Codex => "codex",
                        Provider::Claude => "claude",
                        Provider::Transcript => provider_for_transcript_model(&entry.model),
                    };
                    add_usage(&mut models, provider, entry);
                    add_daily_usage(&mut daily, entry);
                }
            }
        }
        for entry in claude.values().filter(|entry| included(entry)) {
            add_usage(&mut models, "claude", entry);
            add_daily_usage(&mut daily, entry);
        }
        let mut report = TokenUsageReport {
            range: range.into(),
            daily,
            models: models.into_values().collect(),
            quotas: quota
                .map(|(_, quota)| vec![quota.clone()])
                .unwrap_or_default(),
            ..Default::default()
        };
        report.models.sort_by(|a, b| {
            b.total_tokens
                .cmp(&a.total_tokens)
                .then(a.model.cmp(&b.model))
                .then(a.provider.cmp(&b.provider))
        });
        let mut providers: HashMap<String, ProviderUsage> = HashMap::new();
        for model in &mut report.models {
            (model.estimated_cost_usd, model.priced) = estimate_cost_usd(
                &model.model,
                model.input_tokens,
                model.cached_tokens,
                model.cache_write_tokens,
                model.output_tokens,
            );
            report.total_tokens = report.total_tokens.saturating_add(model.total_tokens);
            report.input_tokens = report.input_tokens.saturating_add(model.input_tokens);
            report.output_tokens = report.output_tokens.saturating_add(model.output_tokens);
            report.cached_tokens = report.cached_tokens.saturating_add(model.cached_tokens);
            report.cache_write_tokens = report
                .cache_write_tokens
                .saturating_add(model.cache_write_tokens);
            report.reasoning_tokens = report
                .reasoning_tokens
                .saturating_add(model.reasoning_tokens);
            report.request_count = report.request_count.saturating_add(model.requests);
            report.estimated_cost_usd += model.estimated_cost_usd;
            let provider =
                providers
                    .entry(model.provider.clone())
                    .or_insert_with(|| ProviderUsage {
                        provider: model.provider.clone(),
                        ..Default::default()
                    });
            provider.requests = provider.requests.saturating_add(model.requests);
            provider.total_tokens = provider.total_tokens.saturating_add(model.total_tokens);
            provider.estimated_cost_usd += model.estimated_cost_usd;
        }
        report.cache_hit_rate = if report.input_tokens > 0 {
            (report.cached_tokens as f64 / report.input_tokens as f64).clamp(0.0, 1.0)
        } else {
            0.0
        };
        report.providers = providers.into_values().collect();
        report.providers.sort_by(|a, b| {
            b.total_tokens
                .cmp(&a.total_tokens)
                .then(a.provider.cmp(&b.provider))
        });
        report
    }
}

fn add_usage<'a>(
    models: &mut HashMap<(&'a str, &'a str), ModelUsage>,
    provider: &'a str,
    entry: &'a UsageEntry,
) {
    let model = models
        .entry((provider, &entry.model))
        .or_insert_with(|| ModelUsage {
            model: entry.model.clone(),
            provider: provider.into(),
            ..Default::default()
        });
    model.requests = model.requests.saturating_add(1);
    model.input_tokens = model.input_tokens.saturating_add(entry.tokens.input_tokens);
    model.output_tokens = model
        .output_tokens
        .saturating_add(entry.tokens.output_tokens);
    model.cached_tokens = model
        .cached_tokens
        .saturating_add(entry.tokens.cached_input_tokens);
    model.cache_write_tokens = model
        .cache_write_tokens
        .saturating_add(entry.tokens.cache_write_input_tokens);
    model.reasoning_tokens = model
        .reasoning_tokens
        .saturating_add(entry.tokens.reasoning_output_tokens);
    model.total_tokens = model.total_tokens.saturating_add(entry.tokens.total_tokens);
}

fn empty_daily_buckets(range: &str, cutoff: u64) -> Vec<DailyUsageBucket> {
    let days = match range {
        "7d" => 7,
        "30d" => 30,
        _ => 1,
    };
    let first = local_calendar_day(cutoff).unwrap_or((cutoff / DAY_MS) as i64);
    (0..days)
        .map(|offset| DailyUsageBucket {
            date: calendar_date(first + offset),
            ..Default::default()
        })
        .collect()
}

fn add_daily_usage(daily: &mut [DailyUsageBucket], entry: &UsageEntry) {
    let Some(day) = local_calendar_day(entry.timestamp) else {
        return;
    };
    let date = calendar_date(day);
    let Ok(index) = daily.binary_search_by(|bucket| bucket.date.cmp(&date)) else {
        return;
    };
    let bucket = &mut daily[index];
    bucket.total_tokens = bucket
        .total_tokens
        .saturating_add(entry.tokens.total_tokens);
    bucket.input_tokens = bucket
        .input_tokens
        .saturating_add(entry.tokens.input_tokens);
    bucket.output_tokens = bucket
        .output_tokens
        .saturating_add(entry.tokens.output_tokens);
    bucket.cached_tokens = bucket
        .cached_tokens
        .saturating_add(entry.tokens.cached_input_tokens);
    bucket.requests = bucket.requests.saturating_add(1);
    bucket.estimated_cost_usd += estimate_cost_usd(
        &entry.model,
        entry.tokens.input_tokens,
        entry.tokens.cached_input_tokens,
        entry.tokens.cache_write_input_tokens,
        entry.tokens.output_tokens,
    )
    .0;
}

fn calendar_date(day: i64) -> String {
    let z = day + 719468;
    let era = z.div_euclid(146097);
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = mp + if mp < 10 { 3 } else { -9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}")
}

#[cfg(unix)]
fn local_calendar_day(timestamp: u64) -> Option<i64> {
    let local = crate::state::unix_time::local_time(timestamp / 1000)?;
    Some(days_from_civil(
        i64::from(local.tm_year) + 1900,
        i64::from(local.tm_mon) + 1,
        local.tm_mday.into(),
    ))
}

#[cfg(windows)]
fn local_calendar_day(timestamp: u64) -> Option<i64> {
    #[repr(C)]
    #[derive(Default)]
    struct Calendar {
        year: u16,
        month: u16,
        weekday: u16,
        day: u16,
        hour: u16,
        minute: u16,
        second: u16,
        millis: u16,
    }
    #[repr(C)]
    struct FileTime {
        low: u32,
        high: u32,
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn FileTimeToSystemTime(file: *const FileTime, time: *mut Calendar) -> i32;
        fn SystemTimeToTzSpecificLocalTime(
            zone: *const (),
            utc: *const Calendar,
            local: *mut Calendar,
        ) -> i32;
    }
    let ticks = timestamp
        .checked_add(11_644_473_600_000)?
        .checked_mul(10_000)?;
    let file = FileTime {
        low: ticks as u32,
        high: (ticks >> 32) as u32,
    };
    let mut utc = Calendar::default();
    let mut local = Calendar::default();
    unsafe {
        if FileTimeToSystemTime(&file, &mut utc) == 0
            || SystemTimeToTzSpecificLocalTime(std::ptr::null(), &utc, &mut local) == 0
        {
            return None;
        }
    }
    Some(days_from_civil(
        local.year.into(),
        local.month.into(),
        local.day.into(),
    ))
}

#[cfg(not(any(unix, windows)))]
fn local_calendar_day(timestamp: u64) -> Option<i64> {
    Some((timestamp / DAY_MS) as i64)
}

fn collect_files(path: &Path, provider: Provider, cutoff: u64, files: &mut Vec<LogFile>) {
    let Ok(metadata) = fs::symlink_metadata(path) else {
        return;
    };
    if metadata.file_type().is_symlink() || !metadata.is_dir() {
        return;
    }
    let Ok(entries) = fs::read_dir(path) else {
        return;
    };
    for entry in entries.flatten() {
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        if kind.is_symlink() {
            continue;
        }
        let path = entry.path();
        if kind.is_dir() {
            collect_files(&path, provider, cutoff, files);
        } else if kind.is_file()
            && match provider {
                Provider::Codex | Provider::Claude => {
                    path.extension().is_some_and(|ext| ext == "jsonl")
                }
                Provider::Transcript => {
                    path.ends_with(".system_generated/logs/transcript.jsonl")
                        && path.ancestors().any(|ancestor| {
                            ancestor.file_name().is_some_and(|name| name == "brain")
                        })
                }
            }
        {
            if let Ok(metadata) = entry.metadata() {
                if let Some(file) = log_file(path, provider, metadata, cutoff) {
                    files.push(file);
                }
            }
        }
    }
}

fn log_file(path: PathBuf, provider: Provider, metadata: Metadata, cutoff: u64) -> Option<LogFile> {
    let modified = metadata.modified().ok()?;
    let millis = modified.duration_since(UNIX_EPOCH).ok()?.as_millis();
    (millis >= cutoff as u128).then(|| LogFile {
        path,
        provider,
        modified,
        created: metadata.created().ok(),
        len: metadata.len(),
    })
}

pub fn get_token_usage(range: Option<&str>) -> Result<TokenUsageReport, String> {
    let range = range.unwrap_or("today");
    let days = match range {
        "today" => 1,
        "7d" => 7,
        "30d" => 30,
        _ => return Err("Unknown usage range; expected today, 7d or 30d".into()),
    };
    let cutoff = cutoff_ms(crate::state::now_ms(), days)?;
    let home = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .ok_or("Home directory unavailable")?;
    static CACHE: OnceLock<Mutex<UsageCache>> = OnceLock::new();
    let mut cache = CACHE
        .get_or_init(|| Mutex::new(UsageCache::default()))
        .lock()
        .map_err(|_| "Usage cache unavailable")?;
    Ok(cache.scan(Path::new(&home), range, cutoff))
}

// Family-level USD / 1M estimates supplied for analytics, not billing rates.
fn estimate_cost_usd(model: &str, input: u64, cached: u64, write: u64, output: u64) -> (f64, bool) {
    let model = model.to_ascii_lowercase();
    let (uncached_rate, cached_rate, write_rate, output_rate) = if model.contains("opus") {
        (15.0, 1.50, 18.75, 75.0)
    } else if model.contains("sonnet") {
        (3.0, 0.30, 3.75, 15.0)
    } else if model.contains("haiku") {
        (0.80, 0.08, 1.00, 4.0)
    } else if ["gpt-6", "gpt-5", "codex"]
        .iter()
        .any(|name| model.contains(name))
    {
        if ["mini", "nano", "luna"]
            .iter()
            .any(|tier| model.contains(tier))
        {
            (0.50, 0.05, 0.50, 2.0)
        } else {
            (2.50, 0.25, 2.50, 10.0)
        }
    } else if model.contains("gemini") || model.contains("neon") {
        (1.25, 0.125, 1.25, 10.0)
    } else {
        return (0.0, false);
    };
    let uncached = input.saturating_sub(cached).saturating_sub(write);
    (
        (uncached as f64 * uncached_rate
            + cached as f64 * cached_rate
            + write as f64 * write_rate
            + output as f64 * output_rate)
            / 1_000_000.0,
        true,
    )
}

fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let year = year - i64::from(month <= 2);
    let era = year.div_euclid(400);
    let yoe = year - era * 400;
    let month = month + if month > 2 { -3 } else { 9 };
    let doy = (153 * month + 2) / 5 + day - 1;
    era * 146097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719468
}

pub fn parse_iso_timestamp_ms(s: &str) -> Option<u64> {
    let bytes = s.as_bytes();
    if bytes.len() < 20
        || bytes.get(4) != Some(&b'-')
        || bytes.get(7) != Some(&b'-')
        || bytes.get(10) != Some(&b'T')
        || bytes.get(13) != Some(&b':')
        || bytes.get(16) != Some(&b':')
        || bytes.last() != Some(&b'Z')
    {
        return None;
    }
    let number = |start: usize, end: usize| -> Option<u64> {
        bytes
            .get(start..end)?
            .iter()
            .try_fold(0_u64, |value, digit| {
                digit
                    .is_ascii_digit()
                    .then(|| value * 10 + u64::from(*digit - b'0'))
            })
    };
    let (year, month, day) = (number(0, 4)?, number(5, 7)?, number(8, 10)?);
    let (hour, minute, second) = (number(11, 13)?, number(14, 16)?, number(17, 19)?);
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let month_days = match month {
        2 => {
            if leap {
                29
            } else {
                28
            }
        }
        4 | 6 | 9 | 11 => 30,
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        _ => return None,
    };
    if day == 0 || day > month_days || hour > 23 || minute > 59 || second > 59 {
        return None;
    }
    let mut millis = 0;
    if bytes.len() != 20 {
        if bytes.get(19) != Some(&b'.') || bytes.len() < 22 {
            return None;
        }
        for (index, digit) in bytes[20..bytes.len() - 1].iter().enumerate() {
            if !digit.is_ascii_digit() {
                return None;
            }
            if index < 3 {
                millis += u64::from(*digit - b'0') * [100, 10, 1][index];
            }
        }
    }
    let days = u64::try_from(days_from_civil(year as i64, month as i64, day as i64)).ok()?;
    Some(days * DAY_MS + (hour * 3600 + minute * 60 + second) * 1000 + millis)
}

#[cfg(windows)]
fn cutoff_ms(now: u64, days: u64) -> Result<u64, String> {
    #[repr(C)]
    #[derive(Default)]
    struct Calendar {
        year: u16,
        month: u16,
        weekday: u16,
        day: u16,
        hour: u16,
        minute: u16,
        second: u16,
        millis: u16,
    }
    #[repr(C)]
    struct FileTime {
        low: u32,
        high: u32,
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn FileTimeToSystemTime(file: *const FileTime, time: *mut Calendar) -> i32;
        fn SystemTimeToTzSpecificLocalTime(
            zone: *const (),
            utc: *const Calendar,
            local: *mut Calendar,
        ) -> i32;
        fn TzSpecificLocalTimeToSystemTime(
            zone: *const (),
            local: *const Calendar,
            utc: *mut Calendar,
        ) -> i32;
    }
    let ticks = now
        .checked_add(11_644_473_600_000)
        .and_then(|ms| ms.checked_mul(10_000))
        .ok_or("Usage timestamp out of range")?;
    let file = FileTime {
        low: ticks as u32,
        high: (ticks >> 32) as u32,
    };
    let mut utc = Calendar::default();
    let mut local = Calendar::default();
    unsafe {
        if FileTimeToSystemTime(&file, &mut utc) == 0
            || SystemTimeToTzSpecificLocalTime(std::ptr::null(), &utc, &mut local) == 0
        {
            return Err("Local usage calendar unavailable".into());
        }
    }
    let day = days_from_civil(local.year.into(), local.month.into(), local.day.into())
        - days.saturating_sub(1) as i64;
    // Convert the selected local calendar date back to UTC, including DST at midnight.
    let z = day + 719468;
    let era = z.div_euclid(146097);
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    local.day = (doy - (153 * mp + 2) / 5 + 1) as u16;
    local.month = (mp + if mp < 10 { 3 } else { -9 }) as u16;
    local.year = (yoe + era * 400 + i64::from(local.month <= 2)) as u16;
    local.hour = 0;
    local.minute = 0;
    local.second = 0;
    local.millis = 0;
    unsafe {
        if TzSpecificLocalTimeToSystemTime(std::ptr::null(), &local, &mut utc) == 0 {
            return Err("Local usage midnight unavailable".into());
        }
    }
    let days = days_from_civil(utc.year.into(), utc.month.into(), utc.day.into());
    let timestamp = days * DAY_MS as i64
        + (i64::from(utc.hour) * 3600 + i64::from(utc.minute) * 60 + i64::from(utc.second)) * 1000;
    Ok(timestamp.max(0) as u64)
}

#[cfg(unix)]
fn cutoff_ms(now: u64, days: u64) -> Result<u64, String> {
    use crate::state::unix_time;
    use std::ffi::c_int;

    let mut local = unix_time::local_time(now / 1000).ok_or("Local usage midnight unavailable")?;
    local.tm_hour = 0;
    local.tm_min = 0;
    local.tm_sec = 0;
    local.tm_isdst = -1;
    local.tm_mday -= days.saturating_sub(1).min(i32::MAX as u64) as c_int;
    // Normalize local calendar days with the offset/DST rules for that midnight.
    let midnight = unsafe { unix_time::mktime(&mut local) };
    if midnight == -1 {
        return Err("Local usage midnight unavailable".into());
    }
    (midnight.max(0) as u64)
        .checked_mul(1000)
        .ok_or_else(|| "Local usage midnight unavailable".into())
}

#[cfg(not(any(windows, unix)))]
fn cutoff_ms(now: u64, days: u64) -> Result<u64, String> {
    Ok((now / DAY_MS).saturating_sub(days.saturating_sub(1)) * DAY_MS)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};
    use std::{
        io::Write,
        sync::atomic::{AtomicU64, Ordering},
        time::{Duration, Instant},
    };

    struct Fixture(PathBuf);

    impl Fixture {
        fn new() -> Self {
            static NEXT: AtomicU64 = AtomicU64::new(0);
            let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(format!(
                ".usage-test-{}-{}",
                std::process::id(),
                NEXT.fetch_add(1, Ordering::Relaxed)
            ));
            fs::create_dir_all(&path).unwrap();
            Self(path)
        }

        fn write(&self, path: &str, values: &[Value]) -> PathBuf {
            let path = self.0.join(path);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(&path, lines(values)).unwrap();
            path
        }

        fn report(&self, cutoff: u64) -> TokenUsageReport {
            UsageCache::default().scan(&self.0, "today", cutoff)
        }
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn lines(values: &[Value]) -> String {
        values.iter().map(|value| format!("{value}\n")).collect()
    }

    fn ms(timestamp: &str) -> u64 {
        parse_iso_timestamp_ms(timestamp).unwrap()
    }

    fn codex(timestamp: &str, input: u64, cached: u64, output: u64) -> Value {
        json!({
            "timestamp": timestamp, "type": "event_msg",
            "payload": { "type": "token_count", "info": {
                "last_token_usage": { "input_tokens": input, "cached_input_tokens": cached,
                    "output_tokens": output, "reasoning_output_tokens": 7, "total_tokens": input + output },
                "total_token_usage": { "input_tokens": input, "cached_input_tokens": cached,
                    "output_tokens": output, "reasoning_output_tokens": 7, "total_tokens": input + output }
            }}
        })
    }

    fn claude(timestamp: &str, id: &str, output: u64) -> Value {
        json!({ "timestamp": timestamp, "type": "assistant", "requestId": "request-a",
            "message": { "id": id, "model": "claude-sonnet-4-5", "usage": {
                "input_tokens": 100, "output_tokens": output,
                "cache_read_input_tokens": 300, "cache_creation_input_tokens": 50
            }, "content": [{ "text": "PRIVATE PROMPT AND CODE" }] }
        })
    }

    fn transcript(timestamp: &str, step: u64, model: &str) -> Value {
        json!({
            "step_index": step, "created_at": timestamp, "model": model,
            "input_tokens": 2670, "cache_read_tokens": 456987, "output_tokens": 223
        })
    }

    #[test]
    fn antigravity_transcript_counts_uncached_and_cached_input_and_estimates_cost() {
        let fixture = Fixture::new();
        fixture.write(
            ".gemini/antigravity/brain/conversation/.system_generated/logs/transcript.jsonl",
            &[transcript("2026-12-11T09:26:37Z", 12, "gemini-4-neon-high")],
        );
        let report = fixture.report(0);
        assert_eq!(report.request_count, 1);
        assert_eq!(report.input_tokens, 459657);
        assert_eq!(report.cached_tokens, 456987);
        assert_eq!(report.output_tokens, 223);
        assert_eq!(report.total_tokens, 459880);
        assert_eq!((report.cache_write_tokens, report.reasoning_tokens), (0, 0));
        assert!((report.cache_hit_rate - 456987.0 / 459657.0).abs() < 1e-12);
        assert!((report.cache_hit_rate - 0.994).abs() < 0.001);
        assert!((report.estimated_cost_usd - 0.062690875).abs() < 1e-12);
        assert_eq!(report.models[0].model, "gemini-4-neon-high");
        assert_eq!(report.models[0].provider, "gemini");
        assert!(report.models[0].priced);
        assert_eq!(report.providers[0].provider, "gemini");
        assert!(report.quotas.is_empty());
    }

    #[test]
    fn transcript_models_resolve_to_the_underlying_provider() {
        for (model, provider) in [
            ("CLAUDE-OPUS-5-5", "claude"),
            ("claude-gpt", "claude"),
            ("GPT-6.1-sol", "codex"),
            ("codex", "codex"),
            ("o1-preview", "codex"),
            ("o3", "codex"),
            ("o4-mini", "codex"),
            ("gemini-4-neon-high", "gemini"),
            ("neon", "gemini"),
            ("carbon", "gemini"),
            ("hydrogen", "gemini"),
            ("unknown", "gemini"),
        ] {
            assert_eq!(provider_for_transcript_model(model), provider, "{model}");
        }
    }

    #[test]
    fn hosted_and_standalone_transcripts_group_by_model_provider() {
        let fixture = Fixture::new();
        let models = [
            ("gemini-4-neon-high", "gemini"),
            ("gemini-4-carbon-high", "gemini"),
            ("gemini-4-hydrogen", "gemini"),
            ("gemini-pro", "gemini"),
            ("claude-sonnet-4-5", "claude"),
            ("claude-opus-5-5", "claude"),
            ("claude-haiku-4", "claude"),
            ("gpt-6.1-sol", "codex"),
        ];
        let entries: Vec<_> = models
            .iter()
            .enumerate()
            .map(|(index, (model, _))| transcript("2026-12-11T09:26:37Z", index as u64, model))
            .collect();
        for root in [
            ".t3/userdata/providers/antigravity/brain/conversation",
            ".gemini/antigravity/brain/conversation",
        ] {
            fixture.write(
                &format!("{root}/.system_generated/logs/transcript.jsonl"),
                &entries,
            );
        }
        fixture.write(
            ".codex/sessions/native.jsonl",
            &[
                json!({ "type": "turn_context", "payload": { "model": "gpt-6.1-sol" } }),
                codex("2026-12-11T10:00:00Z", 10, 5, 1),
            ],
        );
        fixture.write(
            ".claude/projects/native.jsonl",
            &[claude("2026-12-11T10:00:00Z", "native", 20)],
        );
        let report = fixture.report(0);
        assert_eq!(report.request_count, 18);
        assert_eq!(report.total_tokens, 16 * 459880 + 11 + 470);
        assert_eq!(report.models.len(), models.len());
        for (model, provider) in models {
            let usage = report
                .models
                .iter()
                .find(|usage| usage.model == model)
                .unwrap();
            assert_eq!(usage.provider, provider, "{model}");
            assert_eq!(
                usage.requests,
                if matches!(model, "gpt-6.1-sol" | "claude-sonnet-4-5") {
                    3
                } else {
                    2
                }
            );
            assert!(usage.priced && usage.estimated_cost_usd > 0.0);
        }
        assert_eq!(report.providers.len(), 3);
        for (provider, requests) in [("gemini", 8), ("claude", 7), ("codex", 3)] {
            let usage = report
                .providers
                .iter()
                .find(|usage| usage.provider == provider)
                .unwrap();
            assert_eq!(usage.requests, requests);
        }
        assert!(report.models.iter().all(|usage| usage.provider != "t3"));
        assert!(report.providers.iter().all(|usage| usage.provider != "t3"));
    }

    #[test]
    fn transcript_scanner_only_selects_exact_log_path_and_never_full_transcripts() {
        let fixture = Fixture::new();
        let roots = [
            ".gemini/antigravity/brain/conversation",
            ".t3/userdata/profile/brain/conversation",
        ];
        let event = transcript("2026-12-11T09:26:37Z", 12, "gemini-4-neon-high");
        for root in roots {
            for name in [
                "transcript_full.jsonl",
                "other.jsonl",
                "transcript.jsonl.bak",
            ] {
                fixture.write(
                    &format!("{root}/.system_generated/logs/{name}"),
                    &[event.clone()],
                );
            }
            fixture.write(&format!("{root}/transcript.jsonl"), &[event.clone()]);
        }
        fixture.write(
            ".t3/userdata/profile/other/.system_generated/logs/transcript.jsonl",
            &[event.clone()],
        );
        assert_eq!(fixture.report(0).request_count, 0);
        for root in roots {
            fixture.write(
                &format!("{root}/.system_generated/logs/transcript.jsonl"),
                &[event.clone()],
            );
        }
        let mut cache = UsageCache::default();
        let report = cache.scan(&fixture.0, "today", 0);
        assert_eq!(report.request_count, 2);
        assert_eq!(report.total_tokens, 2 * 459880);
        assert_eq!(cache.files.len(), 2);
        assert!(cache
            .files
            .keys()
            .all(|path| path.file_name().unwrap() == "transcript.jsonl"));
    }

    #[test]
    fn transcript_created_at_filters_today_seven_and_thirty_day_ranges() {
        let fixture = Fixture::new();
        let timestamps = [
            "2026-12-11T09:26:37Z",
            "2026-12-08T09:26:37Z",
            "2026-11-26T09:26:37Z",
            "2026-11-06T09:26:37Z",
        ];
        for root in [
            ".gemini/antigravity/brain/conversation",
            ".t3/userdata/profile/brain/conversation",
        ] {
            fixture.write(
                &format!("{root}/.system_generated/logs/transcript.jsonl"),
                &timestamps
                    .iter()
                    .enumerate()
                    .map(|(i, timestamp)| transcript(timestamp, i as u64 + 1, "gemini-4-neon-high"))
                    .collect::<Vec<_>>(),
            );
        }
        let mut cache = UsageCache::default();
        for (range, days) in [("today", 1), ("7d", 7), ("30d", 30)] {
            let cutoff = cutoff_ms(ms("2026-12-11T12:00:00Z"), days).unwrap();
            let included = timestamps
                .iter()
                .filter(|timestamp| ms(timestamp) >= cutoff)
                .count() as u64;
            let requests = 2 * included;
            let report = cache.scan(&fixture.0, range, cutoff);
            assert_eq!(report.range, range);
            assert_eq!(report.request_count, requests, "{range}");
            assert_eq!(report.total_tokens, requests * 459880, "{range}");
        }
        assert_eq!(fixture.report(ms("2026-12-11T09:26:37Z")).request_count, 2);
        assert_eq!(
            fixture.report(ms("2026-12-11T09:26:37Z") + 1).request_count,
            0
        );
    }

    #[test]
    fn transcript_output_never_exposes_content_or_thinking() {
        let fixture = Fixture::new();
        for root in [
            ".gemini/antigravity/brain/conversation",
            ".t3/userdata/profile/brain/conversation",
        ] {
            let mut event = transcript("2026-12-11T09:26:37Z", 12, "gemini-4-neon-high");
            event["content"] = json!("PRIVATE CONTENT");
            event["thinking"] = json!("PRIVATE THINKING");
            fixture.write(
                &format!("{root}/.system_generated/logs/transcript.jsonl"),
                &[
                    json!({ "content": "PRIVATE TOOL RESULT ".repeat(65536), "thinking": "PRIVATE THOUGHT" }),
                    json!({ "created_at": "2026-12-11T09:26:37Z", "model": "gemini-4-neon-high",
                        "content": { "input_tokens": 999, "output_tokens": 999 } }),
                    event,
                ],
            );
        }
        let report = fixture.report(0);
        assert_eq!(report.request_count, 2);
        assert_eq!(report.total_tokens, 2 * 459880);
        let output = serde_json::to_string(&report).unwrap();
        for forbidden in ["PRIVATE", "content", "thinking", "step_index", "created_at"] {
            assert!(!output.contains(forbidden), "{forbidden}");
        }
    }

    #[test]
    fn transcript_cache_reuses_offsets_and_handles_appended_partial_and_repeated_steps() {
        for root in [
            ".gemini/antigravity/brain/conversation",
            ".t3/userdata/profile/brain/conversation",
        ] {
            let fixture = Fixture::new();
            let first = transcript("2026-12-11T09:26:37Z", 12, "gemini-4-neon-high");
            let path = fixture.write(
                &format!("{root}/.system_generated/logs/transcript.jsonl"),
                &[],
            );
            fs::write(&path, first.to_string()).unwrap();
            let mut cache = UsageCache::default();
            assert_eq!(cache.scan(&fixture.0, "today", 0).request_count, 1);
            let offset = cache.files[&path].offset;
            let pointer = cache.files[&path].parsed.entries.as_ptr();
            assert_eq!(cache.scan(&fixture.0, "today", 0).request_count, 1);
            assert_eq!(cache.files[&path].offset, offset);
            assert_eq!(cache.files[&path].parsed.entries.as_ptr(), pointer);
            let next = transcript("2026-12-11T10:00:00Z", 13, "claude-sonnet-4-5").to_string();
            let split = next.len() / 2;
            fs::OpenOptions::new()
                .append(true)
                .open(&path)
                .unwrap()
                .write_all(format!("\n{}", &next[..split]).as_bytes())
                .unwrap();
            assert_eq!(cache.scan(&fixture.0, "today", 0).request_count, 1);
            fs::OpenOptions::new()
                .append(true)
                .open(&path)
                .unwrap()
                .write_all(format!("{}\n{}\n", &next[split..], first).as_bytes())
                .unwrap();
            let report = cache.scan(&fixture.0, "today", 0);
            assert_eq!(report.request_count, 2);
            assert_eq!(report.total_tokens, 2 * 459880);
            assert_eq!(report.models.len(), 2);
            assert!(report.models.iter().all(|model| model.priced));
            assert_eq!(
                cache.files[&path].offset,
                fs::metadata(&path).unwrap().len()
            );
        }
    }

    #[test]
    fn transcript_parser_skips_invalid_metadata_and_saturates_token_arithmetic() {
        let fixture = Fixture::new();
        let mut invalid_tokens = transcript("2026-12-11T09:26:37Z", 1, "gemini-4-neon-high");
        invalid_tokens["input_tokens"] = json!(-1);
        let mut overflow = transcript("2026-12-11T09:26:37Z", 2, "gemini-4-neon-high");
        overflow["input_tokens"] = json!(u64::MAX);
        fixture.write(
            ".gemini/antigravity/brain/conversation/.system_generated/logs/transcript.jsonl",
            &[
                invalid_tokens,
                transcript("invalid", 3, "gemini-4-neon-high"),
                json!({ "step_index": 4, "created_at": "2026-12-11T09:26:37Z", "input_tokens": 5 }),
                json!({ "step_index": 5, "created_at": "2026-12-11T09:26:37Z", "model": "gemini-4-neon-high", "output_tokens": 5 }),
                json!({ "step_index": 6, "created_at": "2026-12-11T09:26:37Z", "model": "gemini-4-neon-high", "input_tokens": 0, "output_tokens": 0 }),
                overflow,
            ],
        );
        let report = fixture.report(0);
        assert_eq!(report.request_count, 2);
        assert_eq!(report.input_tokens, u64::MAX);
        assert_eq!(report.total_tokens, u64::MAX);
        assert_eq!(report.output_tokens, 228);
    }

    #[test]
    fn iso_timestamp_calendar_validation_and_fractions() {
        assert_eq!(parse_iso_timestamp_ms("1970-01-01T00:00:00Z"), Some(0));
        assert_eq!(ms("2026-12-09T07:29:36.805Z"), 1_796_801_376_805);
        assert_eq!(ms("1970-01-02T01:01:01.1Z"), 90_061_100);
        assert_eq!(ms("1970-01-01T00:00:00.123456789Z"), 123);
        assert_eq!(
            ms("2000-03-01T00:00:00Z") - ms("2000-02-28T00:00:00Z"),
            2 * DAY_MS
        );
        for invalid in [
            "",
            "2026-12-09",
            "2026-13-09T00:00:00Z",
            "2026-02-29T00:00:00Z",
            "1900-02-29T00:00:00Z",
            "2026-04-31T00:00:00Z",
            "2026-01-00T00:00:00Z",
            "2026-01-01T24:00:00Z",
            "2026-01-01T00:60:00Z",
            "2026-01-01T00:00:60Z",
            "2026-01-01T00:00:00.Z",
            "2026-01-01T00:00:00.xZ",
            "1969-12-31T00:00:00Z",
            "2026-01-01T00:00:00+08:00",
            "2026-01-01T00:00:000Z",
            "🐈-12-09T00:00:00Z",
        ] {
            assert_eq!(parse_iso_timestamp_ms(invalid), None, "{invalid}");
        }
    }

    #[test]
    fn codex_models_cache_reasoning_duplicate_totals_and_latest_quota() {
        let fixture = Fixture::new();
        let mut first = codex("2026-12-11T10:00:00Z", 100, 80, 20);
        first["payload"]["info"]["last_token_usage"]["cache_write_input_tokens"] = json!(5);
        first["payload"]["rate_limits"] = json!({ "plan_type": "pro", "primary": {
            "used_percent": 20.0, "window_minutes": 10080, "resets_at": 1797232248_u64
        }});
        let mut duplicate = first.clone();
        duplicate["timestamp"] = json!("2026-12-11T10:01:00Z");
        duplicate["payload"]["rate_limits"]["primary"]["used_percent"] = json!(33.0);
        fixture.write(
            ".codex/sessions/2026/a.jsonl",
            &[
                json!({ "type": "session_meta", "payload": { "model": "gpt-5" }}),
                json!({ "type": "turn_context", "payload": { "model": "gpt-6.1-sol" }}),
                first,
                duplicate,
                json!({ "type": "turn_context", "payload": { "model": "gpt-6-mini" }}),
                codex("2026-12-11T10:02:00Z", 200, 50, 30),
            ],
        );
        let mut older = codex("2026-12-10T10:00:00Z", 10, 0, 1);
        older["payload"]["rate_limits"] = json!({ "plan_type": "old", "primary": {
            "used_percent": 99.0, "window_minutes": 1, "resets_at": 1
        }});
        fixture.write(".codex/sessions/z.jsonl", &[older]);
        let report = fixture.report(ms("2026-12-11T00:00:00Z"));
        assert_eq!(report.request_count, 2);
        assert_eq!(
            (
                report.input_tokens,
                report.cached_tokens,
                report.output_tokens
            ),
            (300, 130, 50)
        );
        assert_eq!(
            (
                report.total_tokens,
                report.cache_write_tokens,
                report.reasoning_tokens
            ),
            (350, 5, 14)
        );
        assert!((report.cache_hit_rate - 130.0 / 300.0).abs() < 1e-12);
        assert_eq!(report.models[0].model, "gpt-6-mini");
        assert_eq!(report.models[1].model, "gpt-6.1-sol");
        assert_eq!(report.quotas.len(), 1);
        let quota = &report.quotas[0];
        assert_eq!(quota.provider, "codex");
        assert_eq!(quota.plan_type, "pro");
        assert_eq!(quota.used_percent, 33.0);
        assert_eq!((quota.window_minutes, quota.resets_at), (10080, 1797232248));
    }

    #[test]
    fn codex_delta_uses_pre_cutoff_baseline_and_nonnegative_resets() {
        let fixture = Fixture::new();
        let before = codex("2026-12-10T23:59:59Z", 1000, 600, 100);
        let mut delta = codex("2026-12-11T00:00:00Z", 1200, 750, 140);
        delta["payload"]["info"]
            .as_object_mut()
            .unwrap()
            .remove("last_token_usage");
        let mut reset = codex("2026-12-11T01:00:00Z", 10, 2, 1);
        reset["payload"]["info"]
            .as_object_mut()
            .unwrap()
            .remove("last_token_usage");
        let mut after_reset = codex("2026-12-11T02:00:00Z", 30, 7, 4);
        after_reset["payload"]["info"]
            .as_object_mut()
            .unwrap()
            .remove("last_token_usage");
        fixture.write(
            ".codex/sessions/a.jsonl",
            &[before, delta.clone(), delta, reset, after_reset],
        );
        let report = fixture.report(ms("2026-12-11T00:00:00Z"));
        assert_eq!(report.request_count, 2);
        assert_eq!(
            (
                report.input_tokens,
                report.cached_tokens,
                report.output_tokens
            ),
            (220, 155, 43)
        );
        assert_eq!(report.total_tokens, 263);
        assert_eq!(report.models[0].model, "codex");
    }

    #[test]
    fn claude_streaming_deduplicates_message_and_request_ids_across_files() {
        let fixture = Fixture::new();
        let first = claude("2026-12-11T10:00:00Z", "message-a", 5);
        let final_entry = claude("2026-12-11T10:00:01Z", "message-a", 20);
        let mut fallback = claude("2026-12-11T10:00:02Z", "", 10);
        fallback["message"].as_object_mut().unwrap().remove("model");
        fallback["requestId"] = json!("request-b");
        let mut fallback_final = fallback.clone();
        fallback_final["message"]
            .as_object_mut()
            .unwrap()
            .remove("id");
        fallback_final["message"]["usage"]["output_tokens"] = json!(30);
        fixture.write(
            ".claude/projects/project/a.jsonl",
            &[first, final_entry.clone(), fallback],
        );
        fixture.write(
            ".claude/projects/project/b.jsonl",
            &[final_entry, fallback_final],
        );
        let report = fixture.report(ms("2026-12-11T00:00:00Z"));
        assert_eq!(report.request_count, 2);
        assert_eq!(
            (
                report.input_tokens,
                report.output_tokens,
                report.total_tokens
            ),
            (900, 50, 950)
        );
        assert_eq!(
            (report.cached_tokens, report.cache_write_tokens),
            (600, 100)
        );
        assert!((report.cache_hit_rate - 2.0 / 3.0).abs() < 1e-12);
        assert_eq!(report.models[0].model, "claude");
        assert!(!report.models[0].priced);
    }

    #[test]
    fn today_seven_and_thirty_day_ranges_filter_event_timestamps() {
        let fixture = Fixture::new();
        let now = ms("2026-12-11T12:00:00Z");
        let entries = [
            ("2026-12-11T10:00:00Z", 10, 1),
            ("2026-12-10T10:00:00Z", 20, 2),
            ("2026-12-08T10:00:00Z", 30, 3),
            ("2026-11-26T10:00:00Z", 40, 4),
            ("2026-11-06T10:00:00Z", 50, 5),
        ];
        fixture.write(
            ".codex/sessions/a.jsonl",
            &entries
                .iter()
                .map(|(timestamp, input, output)| codex(timestamp, *input, 0, *output))
                .collect::<Vec<_>>(),
        );
        let mut cache = UsageCache::default();
        for (range, days) in [("today", 1), ("7d", 7), ("30d", 30)] {
            let cutoff = cutoff_ms(now, days).unwrap();
            let expected: u64 = entries
                .iter()
                .filter(|(timestamp, _, _)| ms(timestamp) >= cutoff)
                .map(|(_, input, output)| input + output)
                .sum();
            let report = cache.scan(&fixture.0, range, cutoff);
            assert_eq!(report.range, range);
            assert_eq!(report.total_tokens, expected, "{range}");
        }
    }

    #[test]
    fn daily_ranges_are_chronological_zero_filled_and_sum_to_report_totals() {
        let now = ms("2026-12-11T12:00:00Z");
        let fixture = Fixture::new();
        fixture.write(
            ".codex/sessions/a.jsonl",
            &[
                json!({ "type": "turn_context", "payload": { "model": "gpt-6.1-sol" } }),
                codex("2026-12-11T10:00:00Z", 100, 50, 20),
                codex("2026-12-08T10:00:00Z", 200, 75, 40),
                codex("2026-11-26T10:00:00Z", 300, 100, 60),
            ],
        );
        fixture.write(
            ".claude/projects/a.jsonl",
            &[
                claude("2026-12-11T10:00:00Z", "dedup", 1),
                claude("2026-12-11T10:00:01Z", "dedup", 20),
            ],
        );
        let mut cache = UsageCache::default();
        for (range, days) in [("today", 1), ("7d", 7), ("30d", 30)] {
            let cutoff = cutoff_ms(now, days).unwrap();
            let empty = Fixture::new();
            let quiet = UsageCache::default().scan(&empty.0, range, cutoff);
            assert_eq!(quiet.daily.len(), days as usize);
            assert!(quiet.daily.iter().all(|day| day.total_tokens == 0
                && day.requests == 0
                && day.estimated_cost_usd == 0.0));
            let report = cache.scan(&fixture.0, range, cutoff);
            assert_eq!(report.daily.len(), days as usize);
            assert!(report
                .daily
                .windows(2)
                .all(|pair| pair[0].date < pair[1].date));
            assert_eq!(
                report.daily.last().unwrap().date,
                calendar_date(local_calendar_day(now).unwrap())
            );
            assert!(report.daily.iter().all(|day| day.date.len() == 10));
            for (actual, expected) in [
                (
                    report.daily.iter().map(|day| day.total_tokens).sum::<u64>(),
                    report.total_tokens,
                ),
                (
                    report.daily.iter().map(|day| day.input_tokens).sum::<u64>(),
                    report.input_tokens,
                ),
                (
                    report
                        .daily
                        .iter()
                        .map(|day| day.output_tokens)
                        .sum::<u64>(),
                    report.output_tokens,
                ),
                (
                    report
                        .daily
                        .iter()
                        .map(|day| day.cached_tokens)
                        .sum::<u64>(),
                    report.cached_tokens,
                ),
                (
                    report.daily.iter().map(|day| day.requests).sum::<u64>(),
                    report.request_count,
                ),
            ] {
                assert_eq!(actual, expected, "{range}");
            }
            assert!(
                (report
                    .daily
                    .iter()
                    .map(|day| day.estimated_cost_usd)
                    .sum::<f64>()
                    - report.estimated_cost_usd)
                    .abs()
                    < 1e-12
            );
            if days > 1 {
                assert!(report.daily.iter().any(|day| day.requests == 0));
            }
        }
    }

    #[test]
    fn daily_buckets_use_local_midnight_and_exclude_future_calendar_days() {
        let now = ms("2026-11-02T12:00:00Z");
        let iso = |timestamp: u64| {
            let seconds = timestamp / 1000;
            format!(
                "{}T{:02}:{:02}:{:02}.{:03}Z",
                calendar_date((timestamp / DAY_MS) as i64),
                seconds / 3600 % 24,
                seconds / 60 % 60,
                seconds % 60,
                timestamp % 1000
            )
        };
        for (range, days) in [("today", 1), ("7d", 7), ("30d", 30)] {
            let cutoff = cutoff_ms(now, days).unwrap();
            let fixture = Fixture::new();
            fixture.write(
                ".codex/sessions/boundaries.jsonl",
                &[
                    codex(&iso(cutoff - 1), 40, 0, 4),
                    codex(&iso(cutoff), 10, 0, 1),
                    codex(&iso(cutoff_ms(now, 1).unwrap()), 20, 0, 2),
                    codex(&iso(now + 2 * DAY_MS), 30, 0, 3),
                ],
            );
            let report = UsageCache::default().scan(&fixture.0, range, cutoff);
            assert_eq!(report.total_tokens, 33, "{range}");
            assert_eq!(
                report.daily.iter().map(|day| day.total_tokens).sum::<u64>(),
                33
            );
            assert_eq!(report.daily.iter().map(|day| day.requests).sum::<u64>(), 2);
            assert_eq!(
                report.daily[0].date,
                calendar_date(local_calendar_day(cutoff).unwrap())
            );
        }
    }

    #[test]
    fn daily_calendar_dates_cross_leap_days_and_year_boundaries() {
        for (day, expected) in [
            (days_from_civil(2024, 2, 28) + 1, "2024-02-29"),
            (days_from_civil(2024, 2, 28) + 2, "2024-03-01"),
            (days_from_civil(2026, 12, 31) + 1, "2027-01-01"),
        ] {
            assert_eq!(calendar_date(day), expected);
        }
    }

    #[test]
    fn local_calendar_cutoffs_cross_months_and_leap_days() {
        for timestamp in [
            "2026-01-02T12:00:00Z",
            "2024-03-01T12:00:00Z",
            "2026-12-11T12:00:00Z",
        ] {
            let now = ms(timestamp);
            let today = cutoff_ms(now, 1).unwrap();
            assert!(today <= now && now - today < 25 * 3_600_000);
            for days in [7, 30] {
                // A calendar range may cross an offset change in the local zone.
                let earlier = cutoff_ms(now, days).unwrap();
                assert!(earlier < today);
                assert!((today - earlier).abs_diff((days - 1) * DAY_MS) <= 2 * 3_600_000);
            }
        }
    }

    #[cfg(unix)]
    #[test]
    fn unix_cutoffs_are_local_midnight_and_use_calendar_day_ranges() {
        let now = crate::state::now_ms();
        let today = cutoff_ms(now, 1).unwrap();
        assert!(today <= now && now - today < 25 * 3_600_000);
        assert_eq!(cutoff_ms(now, 0).unwrap(), today);
        for days in [1, 7, 30] {
            let cutoff = cutoff_ms(now, days).unwrap();
            let local = crate::state::unix_time::local_time(cutoff / 1000).unwrap();
            assert_eq!((local.tm_hour, local.tm_min, local.tm_sec), (0, 0, 0));
            if days > 1 {
                assert!(cutoff < today);
            }
        }
    }

    #[test]
    fn pricing_families_cache_rates_and_unknown_models() {
        for (model, rates) in [
            ("claude-opus-4", [15.0, 1.5, 18.75, 75.0]),
            ("claude-sonnet-4-5", [3.0, 0.3, 3.75, 15.0]),
            ("claude-haiku-4", [0.8, 0.08, 1.0, 4.0]),
            ("gpt-6.1-sol", [2.5, 0.25, 2.5, 10.0]),
            ("gpt-5-codex", [2.5, 0.25, 2.5, 10.0]),
            ("codex", [2.5, 0.25, 2.5, 10.0]),
            ("gpt-6-mini", [0.5, 0.05, 0.5, 2.0]),
            ("gpt-5-nano", [0.5, 0.05, 0.5, 2.0]),
            ("gpt-6-luna", [0.5, 0.05, 0.5, 2.0]),
            ("gemini-4-neon-high", [1.25, 0.125, 1.25, 10.0]),
            ("gemini-4-carbon-high", [1.25, 0.125, 1.25, 10.0]),
            ("gemini-4-hydrogen", [1.25, 0.125, 1.25, 10.0]),
            ("gemini-pro", [1.25, 0.125, 1.25, 10.0]),
            ("neon", [1.25, 0.125, 1.25, 10.0]),
        ] {
            let (cost, priced) =
                estimate_cost_usd(model, 3_000_000, 1_000_000, 1_000_000, 1_000_000);
            assert!(priced, "{model}");
            assert!((cost - rates.iter().sum::<f64>()).abs() < 1e-12, "{model}");
        }
        assert_eq!(
            estimate_cost_usd("unknown-mini", 100, 0, 0, 10),
            (0.0, false)
        );
        assert_eq!(estimate_cost_usd("claude", 100, 0, 0, 10), (0.0, false));
    }

    #[test]
    fn output_contract_contains_only_allowlisted_metadata() {
        let fixture = Fixture::new();
        let mut event = codex("2026-12-11T10:00:00Z", 100, 50, 20);
        event["payload"]["prompt"] = json!("PRIVATE PROMPT AND CODE");
        event["code"] = json!("PRIVATE PROMPT AND CODE");
        fixture.write(".codex/sessions/a.jsonl", &[
            json!({ "type": "response_item", "payload": {"content": "PRIVATE PROMPT AND CODE"} }), event
        ]);
        fixture.write(
            ".claude/projects/a.jsonl",
            &[claude("2026-12-11T10:00:00Z", "private-id", 20)],
        );
        let report = fixture.report(0);
        let value = serde_json::to_value(&report).unwrap();
        let output = value.to_string();
        for forbidden in [
            "PRIVATE",
            "prompt",
            "content",
            "private-id",
            "request-a",
            "input_tokens",
        ] {
            assert!(!output.contains(forbidden), "{forbidden}");
        }
        for field in [
            "range",
            "totalTokens",
            "inputTokens",
            "outputTokens",
            "cachedTokens",
            "cacheWriteTokens",
            "reasoningTokens",
            "cacheHitRate",
            "requestCount",
            "estimatedCostUsd",
            "models",
            "providers",
            "quotas",
            "daily",
        ] {
            assert!(value.get(field).is_some(), "{field}");
        }
        assert_eq!(value.as_object().unwrap().len(), 14);
        let daily_fields = [
            "date",
            "totalTokens",
            "inputTokens",
            "outputTokens",
            "cachedTokens",
            "requests",
            "estimatedCostUsd",
        ];
        for bucket in value["daily"].as_array().unwrap() {
            assert_eq!(bucket.as_object().unwrap().len(), daily_fields.len());
            for field in daily_fields {
                assert!(bucket.get(field).is_some(), "{field}");
            }
        }
        assert_eq!(value["models"][0]["provider"], "claude");
        assert_eq!(value["providers"][0]["provider"], "claude");
        assert!(report.estimated_cost_usd > 0.0);
    }

    #[test]
    fn sorting_is_descending_with_stable_name_ties_and_hit_rate_clamps() {
        let fixture = Fixture::new();
        fixture.write(
            ".codex/sessions/a.jsonl",
            &[
                json!({ "type": "session_meta", "payload": { "model": "z-unknown" } }),
                codex("2026-12-11T10:00:00Z", 10, 50, 0),
                json!({ "type": "turn_context", "payload": { "model": "a-unknown" } }),
                codex("2026-12-11T10:01:00Z", 10, 20, 0),
            ],
        );
        let report = fixture.report(0);
        assert_eq!(report.models[0].model, "a-unknown");
        assert_eq!(report.models[1].model, "z-unknown");
        assert_eq!(report.cache_hit_rate, 1.0);
        assert_eq!(report.estimated_cost_usd, 0.0);
        assert!(report.models.iter().all(|model| !model.priced));
        assert_eq!(Fixture::new().report(0).cache_hit_rate, 0.0);
    }

    #[test]
    fn cache_incremental_append_preserves_model_totals_and_reuses_entries() {
        let fixture = Fixture::new();
        let path = fixture.write(
            ".codex/sessions/a.jsonl",
            &[
                json!({ "type": "turn_context", "payload": { "model": "gpt-6.1-sol" } }),
                codex("2026-12-11T10:00:00Z", 10, 5, 1),
            ],
        );
        let mut cache = UsageCache::default();
        assert_eq!(cache.scan(&fixture.0, "today", 0).total_tokens, 11);
        let offset = cache.files[&path].offset;
        let pointer = cache.files[&path].parsed.entries.as_ptr();
        assert_eq!(cache.scan(&fixture.0, "today", 0).total_tokens, 11);
        assert_eq!(cache.files[&path].parsed.entries.as_ptr(), pointer);
        assert_eq!(cache.files[&path].offset, offset);
        let mut next = codex("2026-12-11T11:00:00Z", 40, 15, 3);
        next["payload"]["info"]
            .as_object_mut()
            .unwrap()
            .remove("last_token_usage");
        fs::OpenOptions::new()
            .append(true)
            .open(&path)
            .unwrap()
            .write_all(lines(&[next]).as_bytes())
            .unwrap();
        let report = cache.scan(&fixture.0, "today", 0);
        assert_eq!(report.total_tokens, 43);
        assert_eq!(report.request_count, 2);
        assert_eq!(report.models[0].model, "gpt-6.1-sol");
        assert_eq!(cache.files[&path].parsed.entries.len(), 2);
    }

    #[test]
    fn cache_handles_complete_and_incomplete_final_lines_without_double_counting() {
        let fixture = Fixture::new();
        let path = fixture.write(".codex/sessions/a.jsonl", &[]);
        let first = codex("2026-12-11T10:00:00Z", 10, 5, 1).to_string();
        fs::write(&path, &first).unwrap();
        let mut cache = UsageCache::default();
        assert_eq!(cache.scan(&fixture.0, "today", 0).total_tokens, 11);
        assert_eq!(cache.scan(&fixture.0, "today", 0).request_count, 1);
        let next = codex("2026-12-11T11:00:00Z", 20, 10, 2).to_string();
        let split = next.len() / 2;
        fs::OpenOptions::new()
            .append(true)
            .open(&path)
            .unwrap()
            .write_all(format!("\n{}", &next[..split]).as_bytes())
            .unwrap();
        assert_eq!(cache.scan(&fixture.0, "today", 0).request_count, 1);
        fs::OpenOptions::new()
            .append(true)
            .open(&path)
            .unwrap()
            .write_all(format!("{}\n", &next[split..]).as_bytes())
            .unwrap();
        let report = cache.scan(&fixture.0, "today", 0);
        assert_eq!(report.request_count, 2);
        assert_eq!(report.total_tokens, 33);
        assert_eq!(cache.files[&path].parsed.entries.len(), 2);
    }

    #[test]
    fn cache_rescans_truncated_or_rewritten_files_and_removes_deleted_files() {
        let fixture = Fixture::new();
        let path = fixture.write(
            ".codex/sessions/a.jsonl",
            &[codex("2026-12-11T10:00:00Z", 1000, 500, 100)],
        );
        let mut cache = UsageCache::default();
        assert_eq!(cache.scan(&fixture.0, "today", 0).total_tokens, 1100);
        fs::write(&path, lines(&[codex("2026-12-11T10:00:00Z", 10, 5, 1)])).unwrap();
        assert_eq!(cache.scan(&fixture.0, "today", 0).total_tokens, 11);
        let previous = fs::metadata(&path).unwrap().modified().unwrap();
        fs::write(&path, lines(&[codex("2026-12-11T10:00:00Z", 20, 5, 1)])).unwrap();
        File::options()
            .write(true)
            .open(&path)
            .unwrap()
            .set_times(fs::FileTimes::new().set_modified(previous + Duration::from_secs(1)))
            .unwrap();
        assert_eq!(cache.scan(&fixture.0, "today", 0).total_tokens, 21);
        fs::remove_file(&path).unwrap();
        assert_eq!(cache.scan(&fixture.0, "today", 0).request_count, 0);
        assert!(cache.files.is_empty());
    }

    #[test]
    fn scanner_skips_old_and_non_jsonl_files_and_caps_at_most_recent_five_hundred() {
        let fixture = Fixture::new();
        let value = codex("2026-12-11T10:00:00Z", 10, 0, 1);
        let old = fixture.write(".codex/sessions/old.jsonl", &[value.clone()]);
        let cutoff = ms("2026-12-11T00:00:00Z");
        File::options()
            .write(true)
            .open(&old)
            .unwrap()
            .set_times(
                fs::FileTimes::new()
                    .set_modified(UNIX_EPOCH + Duration::from_millis(cutoff - DAY_MS - 1)),
            )
            .unwrap();
        fixture.write(".codex/sessions/skip.txt", &[value.clone()]);
        for i in 0..=MAX_FILES {
            let path = fixture.write(&format!(".codex/sessions/{i:03}.jsonl"), &[value.clone()]);
            File::options()
                .write(true)
                .open(path)
                .unwrap()
                .set_times(
                    fs::FileTimes::new()
                        .set_modified(UNIX_EPOCH + Duration::from_millis(cutoff + i as u64)),
                )
                .unwrap();
        }
        let mut cache = UsageCache::default();
        let report = cache.scan(&fixture.0, "today", cutoff);
        assert_eq!(report.request_count, MAX_FILES as u64);
        assert_eq!(cache.files.len(), MAX_FILES);
        assert!(!cache.files.contains_key(&old));
        assert!(!cache
            .files
            .contains_key(&fixture.0.join(".codex/sessions/000.jsonl")));
    }

    #[test]
    fn scanner_ignores_symlinks_and_malformed_records() {
        let fixture = Fixture::new();
        let target = fixture.write(
            "private/log.jsonl",
            &[codex("2026-12-11T10:00:00Z", 10, 0, 1)],
        );
        let root = fixture.0.join(".codex/sessions");
        fs::create_dir_all(&root).unwrap();
        #[cfg(windows)]
        let linked = std::os::windows::fs::symlink_file(&target, root.join("link.jsonl"));
        #[cfg(unix)]
        let linked = std::os::unix::fs::symlink(&target, root.join("link.jsonl"));
        // Windows may require Developer Mode to create a symlink.
        if linked.is_ok() {
            assert_eq!(fixture.report(0).request_count, 0);
        }
        fs::write(root.join("bad.jsonl"), b"not json\n{\"type\":\"event_msg\",\"payload\":{\"type\":\"token_count\",\"info\":null}}\n").unwrap();
        assert_eq!(fixture.report(0).request_count, 0);
        assert!(get_token_usage(Some("all")).is_err());
    }

    #[test]
    #[ignore = "reads local numeric usage metadata to measure cold/warm scan latency"]
    fn benchmark_local_cold_warm_and_incremental_scan() {
        let home = std::env::var_os("USERPROFILE")
            .or_else(|| std::env::var_os("HOME"))
            .unwrap();
        let mut cache = UsageCache::default();
        let cutoff = cutoff_ms(crate::state::now_ms(), 30).unwrap();
        let start = Instant::now();
        let cold = cache.scan(Path::new(&home), "30d", cutoff);
        let cold_time = start.elapsed();
        let start = Instant::now();
        let warm = cache.scan(Path::new(&home), "30d", cutoff);
        let warm_time = start.elapsed();
        println!(
            "local usage: {} files, {} bytes; cold {:?}, warm/incremental {:?}; {} requests, {} tokens; appended {} requests",
            cache.files.len(),
            cache.files.values().map(|file| file.offset).sum::<u64>(),
            cold_time,
            warm_time,
            warm.request_count,
            warm.total_tokens,
            warm.request_count.saturating_sub(cold.request_count)
        );
        assert!(warm.total_tokens >= cold.total_tokens);
        assert!(warm.request_count >= cold.request_count);
        let start = Instant::now();
        let _ = cache.scan(Path::new(&home), "30d", cutoff);
        println!("immediate warm scan: {:?}", start.elapsed());
        let fixture = Fixture::new();
        let path = fixture.write(
            ".codex/sessions/a.jsonl",
            &[codex("2026-12-11T10:00:00Z", 100, 50, 10)],
        );
        let _ = cache.scan(&fixture.0, "today", 0);
        fs::OpenOptions::new()
            .append(true)
            .open(path)
            .unwrap()
            .write_all(lines(&[codex("2026-12-11T11:00:00Z", 200, 100, 20)]).as_bytes())
            .unwrap();
        let start = Instant::now();
        let appended = cache.scan(&fixture.0, "today", 0);
        println!(
            "controlled incremental scan (1 appended token event): {:?}",
            start.elapsed()
        );
        assert_eq!(appended.request_count, 2);
        assert_eq!(appended.total_tokens, 330);
    }
}
