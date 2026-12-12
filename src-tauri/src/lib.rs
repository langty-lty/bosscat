mod autostart;
mod focus;
mod hook_install;
mod hotkey;
mod input_pulse;
mod notify_os;
mod passthrough;
mod presence;
mod report;
mod server;
mod state;
mod updater;
mod usage;
mod watcher;

use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    Emitter, Manager, PhysicalPosition, WebviewWindow,
};

#[derive(Debug, PartialEq)]
struct TrayLabels {
    settings: &'static str,
    report: &'static str,
    urgent: &'static str,
    hover_fade: &'static str,
    ghost: &'static str,
    active_only: &'static str,
    merge_same_agent: &'static str,
    always_on_top: &'static str,
    sound: &'static str,
    pomodoro: &'static str,
    toggle: &'static str,
    reset: &'static str,
    check_update: &'static str,
    quit: &'static str,
}

fn tray_menu_labels(language: &str) -> TrayLabels {
    if language == "en" {
        TrayLabels {
            settings: "Settings…",
            report: "Daily Boss Report…",
            urgent: "Focus Urgent AI",
            hover_fade: "Hover Fade-Through",
            ghost: "Full Ghost Mode",
            active_only: "Active AIs Only",
            merge_same_agent: "One Pet per AI",
            always_on_top: "Always on Top",
            sound: "Sound Effects",
            pomodoro: "☕ 25m Coffee Focus",
            toggle: "Show / Hide Pets",
            reset: "Reset Position",
            check_update: "Check for Updates…",
            quit: "Quit BossCat",
        }
    } else {
        TrayLabels {
            settings: "打开设置…",
            report: "每日老板战报…",
            urgent: "跳转待审批窗口",
            hover_fade: "悬停虚化穿透",
            ghost: "全窗鼠标穿透",
            active_only: "仅显示干活中",
            merge_same_agent: "同类只显示 1 只",
            always_on_top: "始终置顶",
            sound: "音效开关",
            pomodoro: "☕ 25 分钟咖啡专注",
            toggle: "显示 / 隐藏桌宠",
            reset: "重置桌宠位置",
            check_update: "检查更新…",
            quit: "退出 BossCat",
        }
    }
}

struct TrayMenuHandles {
    settings: MenuItem<tauri::Wry>,
    report: MenuItem<tauri::Wry>,
    urgent: MenuItem<tauri::Wry>,
    hover_fade: CheckMenuItem<tauri::Wry>,
    ghost: CheckMenuItem<tauri::Wry>,
    active_only: CheckMenuItem<tauri::Wry>,
    merge_same_agent: CheckMenuItem<tauri::Wry>,
    always_on_top: CheckMenuItem<tauri::Wry>,
    sound: CheckMenuItem<tauri::Wry>,
    pomodoro: CheckMenuItem<tauri::Wry>,
    toggle: MenuItem<tauri::Wry>,
    reset: MenuItem<tauri::Wry>,
    check_update: MenuItem<tauri::Wry>,
    quit: MenuItem<tauri::Wry>,
    language: Mutex<String>,
}

impl TrayMenuHandles {
    fn new(app: &tauri::App) -> tauri::Result<Self> {
        let labels = tray_menu_labels("zh-CN");
        let item = |id, label| MenuItem::with_id(app, id, label, true, None::<&str>);
        let check = |id, label, checked| {
            CheckMenuItem::with_id(app, id, label, true, checked, None::<&str>)
        };
        Ok(Self {
            settings: item("settings", labels.settings)?,
            report: item("report", labels.report)?,
            urgent: item("urgent", labels.urgent)?,
            hover_fade: check("hover_fade", labels.hover_fade, false)?,
            ghost: check("ghost", labels.ghost, false)?,
            active_only: check("active_only", labels.active_only, false)?,
            merge_same_agent: check("merge_same_agent", labels.merge_same_agent, false)?,
            always_on_top: check("always_on_top", labels.always_on_top, true)?,
            sound: check("sound", labels.sound, false)?,
            pomodoro: check("pomodoro", labels.pomodoro, false)?,
            toggle: item("toggle", labels.toggle)?,
            reset: item("reset", labels.reset)?,
            check_update: item("check_update", labels.check_update)?,
            quit: item("quit", labels.quit)?,
            language: Mutex::new("zh-CN".into()),
        })
    }

    fn menu(&self, app: &tauri::App) -> tauri::Result<Menu<tauri::Wry>> {
        Menu::with_items(
            app,
            &[
                &self.settings,
                &self.report,
                &self.urgent,
                &PredefinedMenuItem::separator(app)?,
                &self.hover_fade,
                &self.ghost,
                &self.active_only,
                &self.merge_same_agent,
                &self.always_on_top,
                &self.sound,
                &self.pomodoro,
                &PredefinedMenuItem::separator(app)?,
                &self.toggle,
                &self.reset,
                &self.check_update,
                &PredefinedMenuItem::separator(app)?,
                &self.quit,
            ],
        )
    }

    fn set_labels(&self, labels: TrayLabels) -> tauri::Result<()> {
        self.settings.set_text(labels.settings)?;
        self.report.set_text(labels.report)?;
        self.urgent.set_text(labels.urgent)?;
        self.hover_fade.set_text(labels.hover_fade)?;
        self.ghost.set_text(labels.ghost)?;
        self.active_only.set_text(labels.active_only)?;
        self.merge_same_agent.set_text(labels.merge_same_agent)?;
        self.always_on_top.set_text(labels.always_on_top)?;
        self.sound.set_text(labels.sound)?;
        self.pomodoro.set_text(labels.pomodoro)?;
        self.toggle.set_text(labels.toggle)?;
        self.reset.set_text(labels.reset)?;
        self.check_update.set_text(labels.check_update)?;
        self.quit.set_text(labels.quit)
    }
}

#[derive(Clone, Debug, Default, PartialEq, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrayMenuSync {
    pub hover_fade: bool,
    pub ghost_mode: Option<bool>,
    pub active_only: bool,
    pub merge_same_agent: bool,
    pub always_on_top: bool,
    pub sound: bool,
    pub pomodoro_running: bool,
    pub language: Option<String>,
}

struct AppState {
    hub: server::SharedHub,
    info: state::HookConnectionInfo,
    stop: Arc<AtomicBool>,
    follow_keyboard: Arc<AtomicBool>,
    ghost_mode: Arc<AtomicBool>,
    interactive_regions: Arc<Mutex<Vec<passthrough::InteractiveRegion>>>,
    control_regions: Arc<Mutex<Vec<passthrough::InteractiveRegion>>>,
    hover_fade: Arc<AtomicBool>,
    hover_faded: Arc<AtomicBool>,
    cursor_events_ignored: AtomicBool,
    tray_menu: TrayMenuHandles,
    tray: Mutex<Option<tauri::tray::TrayIcon<tauri::Wry>>>,
    tray_status_enabled: Arc<AtomicBool>,
    global_hotkeys_enabled: Arc<AtomicBool>,
    workers: Mutex<Vec<std::thread::JoinHandle<()>>>,
}

impl AppState {
    fn refresh_tray(&self) -> Result<(), String> {
        let sessions = self
            .hub
            .lock()
            .map_err(|_| "Session hub unavailable")?
            .list();
        let (mac_title, tooltip) =
            format_tray_status(&sessions, self.tray_status_enabled.load(Ordering::Relaxed));
        let tray = self
            .tray
            .lock()
            .map_err(|_| "System tray unavailable")?
            .clone();
        if let Some(tray) = tray {
            #[cfg(target_os = "macos")]
            let _ = tray.set_title(Some(&mac_title));
            #[cfg(not(target_os = "macos"))]
            let _ = mac_title;
            tray.set_tooltip(Some(&tooltip))
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    fn shutdown(&self, app: &tauri::AppHandle) {
        hotkey::shutdown(app);
        self.global_hotkeys_enabled.store(false, Ordering::Relaxed);
        self.stop.store(true, Ordering::Relaxed);
        if let Ok(mut workers) = self.workers.lock() {
            for worker in workers.drain(..) {
                let _ = worker.join();
            }
        }
        if let Ok(mut hub) = self.hub.lock() {
            hub.tick(state::now_ms());
            hub.save(true);
        }
    }
}

pub(crate) fn format_tray_status(
    sessions: &[state::AgentSession],
    enabled: bool,
) -> (String, String) {
    let mut waiting = 0;
    let mut errors = 0;
    let mut working = 0;
    for session in sessions {
        match session.state.as_str() {
            "waiting" => waiting += 1,
            "error" => errors += 1,
            "coding" | "tool" | "thinking" => working += 1,
            _ => {}
        }
    }
    let title = if !enabled {
        String::new()
    } else if waiting > 0 {
        format!(" ✋{waiting}")
    } else if errors > 0 {
        format!(" ⚠{errors}")
    } else if working > 0 {
        format!(" ⚡{working}")
    } else {
        String::new()
    };
    let mut tooltip = "BossCat".to_string();
    for (count, label) in [
        (working, "working"),
        (waiting, "waiting"),
        (errors, "error"),
    ] {
        if count > 0 {
            tooltip.push_str(&format!(" · {count} {label}"));
        }
    }
    (title, tooltip)
}

#[tauri::command]
fn get_app_version_info() -> updater::AppVersionInfo {
    updater::version_info()
}

#[tauri::command]
async fn check_app_update() -> Result<updater::UpdateCheckResult, String> {
    tauri::async_runtime::spawn_blocking(updater::check_github_update)
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn install_app_update(app: tauri::AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || updater::perform_in_app_update(&app))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
fn get_meeting_active() -> bool {
    presence::is_meeting_active()
}

#[tauri::command]
fn open_update_url(url: Option<String>) -> Result<String, String> {
    updater::open_update_page(url.as_deref())
}

#[tauri::command]
fn set_global_hotkeys(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    enabled: bool,
) -> Result<bool, String> {
    let enabled = hotkey::set_enabled(&app, enabled)?;
    state
        .global_hotkeys_enabled
        .store(enabled, Ordering::Relaxed);
    Ok(enabled)
}

#[tauri::command]
fn get_global_hotkeys(state: tauri::State<'_, AppState>) -> bool {
    state.global_hotkeys_enabled.load(Ordering::Relaxed)
}

#[tauri::command]
fn set_tray_status(state: tauri::State<'_, AppState>, enabled: bool) -> Result<bool, String> {
    state.tray_status_enabled.store(enabled, Ordering::Relaxed);
    state.refresh_tray()?;
    Ok(enabled)
}

#[tauri::command]
fn sync_tray_menu(state: tauri::State<'_, AppState>, prefs: TrayMenuSync) -> Result<(), String> {
    let menu = &state.tray_menu;
    for (item, checked) in [
        (&menu.hover_fade, prefs.hover_fade),
        (
            &menu.ghost,
            prefs
                .ghost_mode
                .unwrap_or_else(|| state.ghost_mode.load(Ordering::Relaxed)),
        ),
        (&menu.active_only, prefs.active_only),
        (&menu.merge_same_agent, prefs.merge_same_agent),
        (&menu.always_on_top, prefs.always_on_top),
        (&menu.sound, prefs.sound),
        (&menu.pomodoro, prefs.pomodoro_running),
    ] {
        item.set_checked(checked).map_err(|e| e.to_string())?;
    }
    let language = match prefs.language.as_deref().unwrap_or("zh-CN") {
        "en" => "en",
        _ => "zh-CN",
    };
    let mut applied_language = menu
        .language
        .lock()
        .map_err(|_| "Tray menu language unavailable")?;
    if applied_language.as_str() != language {
        menu.set_labels(tray_menu_labels(language))
            .map_err(|e| e.to_string())?;
        *applied_language = language.into();
    }
    Ok(())
}

#[tauri::command]
async fn send_system_notification(title: String, body: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || notify_os::send(&title, &body))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn get_live_sessions(
    state: tauri::State<'_, AppState>,
) -> Result<Vec<state::AgentSession>, String> {
    let mut hub = state.hub.lock().map_err(|_| "Session hub unavailable")?;
    hub.tick(state::now_ms());
    Ok(hub.list())
}

#[tauri::command]
fn get_detected_agents() -> Vec<watcher::DetectedAgent> {
    let mut detected = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(|home| watcher::get_detected_agents(&std::path::PathBuf::from(home)))
        .unwrap_or_default();
    for agent in presence::scan_open_agents() {
        if !detected.iter().any(|item| item.key == agent.provider) {
            detected.push(watcher::DetectedAgent {
                key: agent.provider,
                name: agent.name,
            });
        }
    }
    detected
}

#[tauri::command]
fn set_include_chat_apps(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    enabled: bool,
) -> Result<bool, String> {
    presence::set_include_chat_apps(enabled);
    // Synchronize immediately instead of waiting for the next watcher scan.
    let changed = {
        let mut hub = state.hub.lock().map_err(|_| "Session hub unavailable")?;
        let before = hub.list();
        hub.sync_presence(presence::scan_open_agents(), state::now_ms());
        before != hub.list()
    };
    if changed {
        let _ = app.emit("sessions-updated", ());
    }
    state.refresh_tray()?;
    Ok(enabled)
}

#[tauri::command]
fn get_daily_stats(state: tauri::State<'_, AppState>) -> Result<state::DailyBossStats, String> {
    let mut hub = state.hub.lock().map_err(|_| "Session hub unavailable")?;
    hub.tick(state::now_ms());
    Ok(hub.stats.clone())
}

#[tauri::command]
async fn get_token_usage(range: Option<String>) -> Result<usage::TokenUsageReport, String> {
    tauri::async_runtime::spawn_blocking(move || usage::get_token_usage(range.as_deref()))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
fn get_hook_info(state: tauri::State<'_, AppState>) -> state::HookConnectionInfo {
    state.info.clone()
}

fn hook_install_home() -> Result<std::path::PathBuf, String> {
    #[cfg(windows)]
    let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME"));
    #[cfg(not(windows))]
    let home = std::env::var_os("HOME");
    home.filter(|path| !path.is_empty())
        .map(std::path::PathBuf::from)
        .ok_or_else(|| "User home directory unavailable.".into())
}

#[tauri::command]
fn install_claude_hooks(
    state: tauri::State<'_, AppState>,
) -> Result<hook_install::HookInstallResult, String> {
    let port = if state.info.running {
        state.info.port
    } else {
        0
    };
    hook_install::install_claude_hooks_in_home(&hook_install_home()?, port)
}

#[tauri::command]
fn install_codex_notify(
    state: tauri::State<'_, AppState>,
) -> Result<hook_install::HookInstallResult, String> {
    let port = if state.info.running {
        state.info.port
    } else {
        0
    };
    hook_install::install_codex_notify_in_home(&hook_install_home()?, port)
}

fn select_urgent_session(sessions: &[state::AgentSession]) -> Option<&state::AgentSession> {
    sessions
        .iter()
        .filter(|session| session.id != "bosscat-idle")
        .filter_map(|session| {
            let rank = match session.state.as_str() {
                "waiting" => 0,
                "error" => 1,
                "coding" | "tool" => 2,
                "thinking" => 3,
                _ => return None,
            };
            Some((rank, std::cmp::Reverse(session.updated_at), session))
        })
        .min_by_key(|(rank, updated, _)| (*rank, *updated))
        .map(|(_, _, session)| session)
}

fn focus_urgent_in_state(state: &AppState) -> Result<String, String> {
    let sessions = {
        let mut hub = state.hub.lock().map_err(|_| "Session hub unavailable")?;
        hub.tick(state::now_ms());
        hub.list()
    };
    let session = select_urgent_session(&sessions).ok_or("No active AI session to focus.")?;
    focus::focus_window(
        session.window_hint.as_deref(),
        &session.provider,
        session.project.as_deref(),
    )
}

pub(crate) fn focus_most_urgent_session(app: &tauri::AppHandle) -> Result<String, String> {
    focus_urgent_in_state(&app.state::<AppState>())
}

#[tauri::command]
fn focus_urgent_session(state: tauri::State<'_, AppState>) -> Result<String, String> {
    focus_urgent_in_state(&state)
}

#[tauri::command]
fn focus_session_window(
    state: tauri::State<'_, AppState>,
    session_id: String,
) -> Result<String, String> {
    let sessions = state
        .hub
        .lock()
        .map_err(|_| "Session hub unavailable")?
        .list();
    let session = sessions
        .iter()
        .find(|s| s.id == session_id)
        .ok_or("Session is no longer active. Select a live cat and try again.")?;
    focus::focus_window(
        session.window_hint.as_deref(),
        &session.provider,
        session.project.as_deref(),
    )
}

#[tauri::command]
fn get_autostart() -> Result<bool, String> {
    autostart::is_enabled()
}

#[tauri::command]
fn set_autostart(enabled: bool) -> Result<bool, String> {
    autostart::set_enabled(enabled)
}

#[tauri::command]
fn set_follow_keyboard(state: tauri::State<'_, AppState>, enabled: bool) -> Result<(), String> {
    state.follow_keyboard.store(enabled, Ordering::Relaxed);
    Ok(())
}

fn apply_ghost_mode(
    app: &tauri::AppHandle,
    window: &WebviewWindow,
    ghost_flag: &AtomicBool,
    enabled: bool,
) -> Result<bool, String> {
    window
        .set_ignore_cursor_events(enabled)
        .map_err(|e| e.to_string())?;
    ghost_flag.store(enabled, Ordering::Relaxed);
    app.state::<AppState>()
        .cursor_events_ignored
        .store(enabled, Ordering::Relaxed);
    let menu_result = app.state::<AppState>().tray_menu.ghost.set_checked(enabled);
    app.emit("ghost-mode-changed", enabled)
        .map_err(|e| e.to_string())?;
    menu_result.map_err(|e| e.to_string())?;
    Ok(enabled)
}

#[cfg(any(windows, target_os = "macos"))]
pub(crate) fn toggle_ghost_mode(app: &tauri::AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("pet")
        .ok_or("Pet window unavailable")?;
    let state = app.state::<AppState>();
    apply_ghost_mode(
        app,
        &window,
        &state.ghost_mode,
        !state.ghost_mode.load(Ordering::Relaxed),
    )
    .map(|_| ())
}

pub(crate) fn toggle_pet_visibility(app: &tauri::AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("pet")
        .ok_or("Pet window unavailable")?;
    if window.is_visible().map_err(|e| e.to_string())? {
        window.hide().map_err(|e| e.to_string())
    } else {
        window.show().map_err(|e| e.to_string())?;
        window.set_focus().map_err(|e| e.to_string())
    }
}

fn show_interactive_pet_window(
    app: &tauri::AppHandle,
    window: &WebviewWindow,
) -> Result<(), String> {
    let state = app.state::<AppState>();
    if state.ghost_mode.load(Ordering::Relaxed) {
        apply_ghost_mode(app, window, &state.ghost_mode, false)?;
    }
    if state.cursor_events_ignored.load(Ordering::Relaxed) {
        passthrough::restore_cursor_events(window, &state.cursor_events_ignored)?;
    }
    if state.hover_faded.swap(false, Ordering::Relaxed) {
        let _ = window.emit("hover-fade-changed", false);
    }
    window.show().map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())
}

#[cfg(target_os = "macos")]
fn configure_macos_pet_window(window: &WebviewWindow) -> Result<(), String> {
    use std::ffi::{c_char, c_void};

    #[link(name = "objc")]
    extern "C" {
        fn sel_registerName(name: *const c_char) -> *mut c_void;
        fn objc_msgSend();
    }

    let ns_window = window.ns_window().map_err(|e| e.to_string())?;
    if ns_window.is_null() {
        return Err("Native pet window unavailable".into());
    }
    // setup calls this on the main thread while the NSWindow is alive. NSUInteger
    // is usize on both supported macOS ABIs; neither method uses a struct return.
    // objc_msgSend must be called through each method's exact, non-variadic type.
    unsafe {
        let get_behavior: unsafe extern "C" fn(*mut c_void, *mut c_void) -> usize =
            std::mem::transmute(objc_msgSend as unsafe extern "C" fn());
        let set_behavior: unsafe extern "C" fn(*mut c_void, *mut c_void, usize) =
            std::mem::transmute(objc_msgSend as unsafe extern "C" fn());
        let behavior = get_behavior(
            ns_window,
            sel_registerName(b"collectionBehavior\0".as_ptr().cast()),
        );
        let behavior = behavior
            | (1 << 0) // NSWindowCollectionBehaviorCanJoinAllSpaces
            | (1 << 4) // NSWindowCollectionBehaviorStationary
            | (1 << 8); // NSWindowCollectionBehaviorFullScreenAuxiliary
        set_behavior(
            ns_window,
            sel_registerName(b"setCollectionBehavior:\0".as_ptr().cast()),
            behavior,
        );
    }
    Ok(())
}

#[tauri::command]
fn set_ghost_mode(
    window: WebviewWindow,
    state: tauri::State<'_, AppState>,
    enabled: bool,
) -> Result<bool, String> {
    apply_ghost_mode(window.app_handle(), &window, &state.ghost_mode, enabled)
}

#[tauri::command]
fn get_ghost_mode(state: tauri::State<'_, AppState>) -> bool {
    state.ghost_mode.load(Ordering::Relaxed)
}

#[tauri::command]
fn set_interactive_regions(
    state: tauri::State<'_, AppState>,
    regions: Vec<passthrough::InteractiveRegion>,
    control_regions: Option<Vec<passthrough::InteractiveRegion>>,
) -> Result<(), String> {
    let mut interactive = state
        .interactive_regions
        .lock()
        .map_err(|_| "Interactive regions unavailable")?;
    let mut controls = state
        .control_regions
        .lock()
        .map_err(|_| "Control regions unavailable")?;
    *interactive = passthrough::sanitize_regions(regions);
    *controls = passthrough::sanitize_regions(control_regions.unwrap_or_default());
    Ok(())
}

fn apply_hover_fade(
    window: &WebviewWindow,
    state: &AppState,
    enabled: bool,
) -> Result<bool, String> {
    state.hover_fade.store(enabled, Ordering::Relaxed);
    let _ = state.tray_menu.hover_fade.set_checked(enabled);
    if !enabled {
        state.hover_faded.store(false, Ordering::Relaxed);
        let _ = window.emit("hover-fade-changed", false);
        if !state.ghost_mode.load(Ordering::Relaxed) {
            passthrough::restore_cursor_events(window, &state.cursor_events_ignored)?;
        }
    }
    Ok(enabled)
}

#[tauri::command]
fn set_hover_fade(
    window: WebviewWindow,
    state: tauri::State<'_, AppState>,
    enabled: bool,
) -> Result<bool, String> {
    apply_hover_fade(&window, &state, enabled)
}

#[tauri::command]
fn set_click_through(
    window: WebviewWindow,
    state: tauri::State<'_, AppState>,
    ignore: bool,
) -> Result<(), String> {
    let ignore = ignore || state.ghost_mode.load(Ordering::Relaxed);
    window
        .set_ignore_cursor_events(ignore)
        .map_err(|e| e.to_string())?;
    state.cursor_events_ignored.store(ignore, Ordering::Relaxed);
    Ok(())
}

#[tauri::command]
fn set_always_on_top(window: WebviewWindow, enabled: bool) -> Result<(), String> {
    window.set_always_on_top(enabled).map_err(|e| e.to_string())
}

#[tauri::command]
fn set_window_size(
    window: WebviewWindow,
    width: f64,
    height: f64,
    dock: Option<String>,
) -> Result<(), String> {
    if let Some(dock) = &dock {
        checked_dock(dock)?;
    }
    let mut size = checked_size(width, height)?;
    let monitor = window
        .current_monitor()
        .map_err(|e| e.to_string())?
        .or(window.primary_monitor().map_err(|e| e.to_string())?);
    if let Some(monitor) = &monitor {
        let area = monitor.work_area();
        size.width = size
            .width
            .min(area.size.width as f64 / monitor.scale_factor());
        size.height = size
            .height
            .min(area.size.height as f64 / monitor.scale_factor());
        let position = window.outer_position().map_err(|e| e.to_string())?;
        let current_size = window.outer_size().map_err(|e| e.to_string())?;
        let target_size = size.to_physical::<u32>(monitor.scale_factor());
        if let Some(position) = position_before_resize(
            position,
            current_size,
            target_size,
            area,
            dock.as_deref().unwrap_or("free"),
        ) {
            window.set_position(position).map_err(|e| e.to_string())?;
        }
    }
    window.set_size(size).map_err(|e| e.to_string())?;
    if let Some(monitor) = monitor {
        let position = window.outer_position().map_err(|e| e.to_string())?;
        let size = window.outer_size().map_err(|e| e.to_string())?;
        let clamped = position_for_dock(
            position,
            size,
            monitor.work_area(),
            dock.as_deref().unwrap_or("free"),
        );
        if clamped != position {
            window.set_position(clamped).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn checked_dock(dock: &str) -> Result<(), String> {
    match dock {
        "free" | "bottom" | "top" | "left" | "right" => Ok(()),
        _ => Err("Unknown dock mode".into()),
    }
}

fn position_before_resize(
    position: PhysicalPosition<i32>,
    current_size: tauri::PhysicalSize<u32>,
    target_size: tauri::PhysicalSize<u32>,
    area: &tauri::PhysicalRect<i32, u32>,
    dock: &str,
) -> Option<PhysicalPosition<i32>> {
    if target_size.width <= current_size.width && target_size.height <= current_size.height {
        return None;
    }
    let pre_clamped = position_for_dock(position, target_size, area, dock);
    // If one dimension shrinks while the other grows, the old frame must also
    // fit here. Finish aligning the shrinking dimension after set_size.
    let pre_clamped = clamp_window_position(pre_clamped, current_size, area);
    (pre_clamped != position).then_some(pre_clamped)
}

fn position_for_dock(
    position: PhysicalPosition<i32>,
    size: tauri::PhysicalSize<u32>,
    area: &tauri::PhysicalRect<i32, u32>,
    dock: &str,
) -> PhysicalPosition<i32> {
    let mut position = clamp_window_position(position, size, area);
    match dock {
        "left" => position.x = area.position.x,
        "right" => position.x = area.position.x + area.size.width.saturating_sub(size.width) as i32,
        "top" => position.y = area.position.y,
        "bottom" => {
            position.y = area.position.y + area.size.height.saturating_sub(size.height) as i32
        }
        _ => {}
    }
    position
}

fn detect_dock_from_rect(
    position: PhysicalPosition<i32>,
    size: tauri::PhysicalSize<u32>,
    area: &tauri::PhysicalRect<i32, u32>,
    threshold_px: i32,
) -> &'static str {
    let x = i64::from(position.x);
    let y = i64::from(position.y);
    let left = i64::from(area.position.x);
    let top = i64::from(area.position.y);
    [
        ("left", x - left),
        (
            "right",
            left + i64::from(area.size.width) - x - i64::from(size.width),
        ),
        ("top", y - top),
        (
            "bottom",
            top + i64::from(area.size.height) - y - i64::from(size.height),
        ),
    ]
    .into_iter()
    .filter(|(_, distance)| *distance <= i64::from(threshold_px.max(0)))
    .min_by_key(|(_, distance)| *distance)
    .map_or("free", |(edge, _)| edge)
}

fn detect_dock_or_dragging(
    dragging: bool,
    position: PhysicalPosition<i32>,
    size: tauri::PhysicalSize<u32>,
    area: &tauri::PhysicalRect<i32, u32>,
    threshold_px: i32,
) -> &'static str {
    if dragging {
        "dragging"
    } else {
        detect_dock_from_rect(position, size, area, threshold_px)
    }
}

#[tauri::command]
fn snap_window_to_edge(
    window: WebviewWindow,
    dock: String,
    width: f64,
    height: f64,
) -> Result<(), String> {
    checked_dock(&dock)?;
    set_window_size(window.clone(), width, height, Some(dock.clone()))?;
    if dock == "free" {
        if let Some(monitor) = window.current_monitor().map_err(|e| e.to_string())? {
            let area = monitor.work_area();
            let size = window.outer_size().map_err(|e| e.to_string())?;
            let mut position = window.outer_position().map_err(|e| e.to_string())?;
            let margin = (48.0 * monitor.scale_factor()).round() as i32;
            let right = area.position.x + area.size.width.saturating_sub(size.width) as i32;
            let bottom = area.position.y + area.size.height.saturating_sub(size.height) as i32;
            if position.x == area.position.x {
                position.x += margin;
            } else if position.x == right {
                position.x -= margin;
            }
            if position.y == area.position.y {
                position.y += margin;
            } else if position.y == bottom {
                position.y -= margin;
            }
            window
                .set_position(clamp_window_position(position, size, area))
                .map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

const DOCK_SNAP_THRESHOLD: f64 = 16.0;

#[tauri::command]
fn detect_dock_edge(window: WebviewWindow) -> Result<String, String> {
    let monitor = window
        .current_monitor()
        .map_err(|e| e.to_string())?
        .ok_or("No monitor available")?;
    let position = window.outer_position().map_err(|e| e.to_string())?;
    let size = window.outer_size().map_err(|e| e.to_string())?;
    Ok(detect_dock_or_dragging(
        passthrough::is_primary_mouse_button_down(),
        position,
        size,
        monitor.work_area(),
        (DOCK_SNAP_THRESHOLD * monitor.scale_factor()).round() as i32,
    )
    .into())
}

fn clamp_window_position(
    position: PhysicalPosition<i32>,
    size: tauri::PhysicalSize<u32>,
    area: &tauri::PhysicalRect<i32, u32>,
) -> PhysicalPosition<i32> {
    let clamp = |value: i32, start: i32, available: u32, used: u32| {
        let end = i64::from(start) + i64::from(available.saturating_sub(used));
        i64::from(value).clamp(i64::from(start), end) as i32
    };
    PhysicalPosition::new(
        clamp(position.x, area.position.x, area.size.width, size.width),
        clamp(position.y, area.position.y, area.size.height, size.height),
    )
}

fn checked_size(width: f64, height: f64) -> Result<tauri::LogicalSize<f64>, String> {
    if !width.is_finite() || !height.is_finite() || width <= 0.0 || height <= 0.0 {
        return Err("Window dimensions must be finite positive numbers".into());
    }
    Ok(tauri::LogicalSize::new(width, height))
}

#[tauri::command]
fn reset_window_position(window: WebviewWindow) -> Result<(), String> {
    let monitor = window
        .primary_monitor()
        .map_err(|e| e.to_string())?
        .ok_or("No primary monitor available")?;
    let area = monitor.work_area();
    let size = window.outer_size().map_err(|e| e.to_string())?;
    let margin = (16.0 * monitor.scale_factor()).round() as i32;
    let x = area.position.x + (area.size.width as i32 - size.width as i32 - margin).max(0);
    let y = area.position.y + (area.size.height as i32 - size.height as i32 - margin).max(0);
    window
        .set_position(PhysicalPosition::new(x, y))
        .map_err(|e| e.to_string())
}

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_app_version_info,
            check_app_update,
            install_app_update,
            get_meeting_active,
            open_update_url,
            get_autostart,
            set_autostart,
            set_follow_keyboard,
            set_ghost_mode,
            get_ghost_mode,
            set_global_hotkeys,
            get_global_hotkeys,
            set_tray_status,
            sync_tray_menu,
            send_system_notification,
            set_interactive_regions,
            set_hover_fade,
            set_include_chat_apps,
            set_click_through,
            set_always_on_top,
            set_window_size,
            snap_window_to_edge,
            detect_dock_edge,
            reset_window_position,
            get_live_sessions,
            get_detected_agents,
            get_daily_stats,
            get_token_usage,
            get_hook_info,
            install_claude_hooks,
            install_codex_notify,
            report::save_report_png,
            report::copy_report_png,
            report::save_character_pack,
            focus_session_window,
            focus_urgent_session
        ])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            let tray_menu = TrayMenuHandles::new(app)?;
            let menu = tray_menu.menu(app)?;
            let hub = Arc::new(Mutex::new(state::SessionHub::new(
                app.path().app_local_data_dir()?.join("daily-stats.json"),
            )));
            let stop = Arc::new(AtomicBool::new(false));
            let follow_keyboard = Arc::new(AtomicBool::new(false));
            let ghost_mode = Arc::new(AtomicBool::new(false));
            let interactive_regions = Arc::new(Mutex::new(Vec::new()));
            let handle = app.handle().clone();
            let notify: server::Notify = Arc::new(move || {
                let _ = handle.emit("sessions-updated", ());
                let app = handle.clone();
                // Never make a producer wait for UI work, especially while the
                // main thread joins producer threads during shutdown.
                let _ = handle.run_on_main_thread(move || {
                    if let Some(state) = app.try_state::<AppState>() {
                        if let Err(error) = state.refresh_tray() {
                            eprintln!("BossCat tray status update failed: {error}");
                        }
                    }
                });
            });
            let port = std::env::var("BOSSCAT_PORT")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(19283);
            let mut workers = Vec::new();
            let info = match server::bind(port) {
                Ok(listener) => {
                    let info = server::connection_info(listener.local_addr()?.port());
                    workers.push(server::serve(
                        listener,
                        hub.clone(),
                        stop.clone(),
                        notify.clone(),
                    ));
                    info
                }
                Err(error) => {
                    eprintln!("BossCat hook listener unavailable: {error}");
                    state::HookConnectionInfo::default()
                }
            };
            if let Some(home) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME"))
            {
                workers.push(watcher::watch(
                    home.into(),
                    hub.clone(),
                    stop.clone(),
                    notify,
                ));
            }
            workers.push(input_pulse::watch(
                app.handle().clone(),
                follow_keyboard.clone(),
                stop.clone(),
            ));
            if let Some(window) = app.get_webview_window("pet") {
                #[cfg(target_os = "macos")]
                {
                    window.set_visible_on_all_workspaces(true)?;
                    configure_macos_pet_window(&window)?;
                }
                workers.push(passthrough::spawn(
                    window,
                    ghost_mode.clone(),
                    interactive_regions.clone(),
                    stop.clone(),
                ));
            }
            app.manage(AppState {
                hub,
                info,
                stop,
                follow_keyboard,
                ghost_mode,
                interactive_regions,
                control_regions: Arc::new(Mutex::new(Vec::new())),
                hover_fade: Arc::new(AtomicBool::new(false)),
                hover_faded: Arc::new(AtomicBool::new(false)),
                cursor_events_ignored: AtomicBool::new(false),
                tray_menu,
                tray: Mutex::new(None),
                tray_status_enabled: Arc::new(AtomicBool::new(true)),
                global_hotkeys_enabled: Arc::new(AtomicBool::new(false)),
                workers: Mutex::new(workers),
            });
            let tray = TrayIconBuilder::new()
                .icon(
                    app.default_window_icon()
                        .ok_or("Missing application icon")?
                        .clone(),
                )
                .tooltip("BossCat")
                .menu(&menu)
                .on_menu_event(|app, event| {
                    if event.id.as_ref() == "quit" {
                        app.exit(0);
                        return;
                    }
                    if let Some(window) = app.get_webview_window("pet") {
                        let result: Result<(), String> = (|| match event.id.as_ref() {
                            "ghost" => {
                                let state = app.state::<AppState>();
                                apply_ghost_mode(
                                    app,
                                    &window,
                                    &state.ghost_mode,
                                    !state.ghost_mode.load(Ordering::Relaxed),
                                )
                                .map(|_| ())
                            }
                            "hover_fade" => {
                                let state = app.state::<AppState>();
                                let next = !state.hover_fade.load(Ordering::Relaxed);
                                apply_hover_fade(&window, &state, next)?;
                                if !state.ghost_mode.load(Ordering::Relaxed) {
                                    passthrough::restore_cursor_events(
                                        &window,
                                        &state.cursor_events_ignored,
                                    )?;
                                }
                                window
                                    .emit("tray-action", "toggle-hover-fade")
                                    .map_err(|e| e.to_string())
                            }
                            "toggle" => toggle_pet_visibility(app),
                            "settings" => {
                                show_interactive_pet_window(app, &window)?;
                                window.emit("open-settings", ()).map_err(|e| e.to_string())
                            }
                            "urgent" => focus_most_urgent_session(app).map(|_| ()),
                            "report" => {
                                show_interactive_pet_window(app, &window)?;
                                window
                                    .emit("open-boss-report", ())
                                    .map_err(|e| e.to_string())
                            }
                            "active_only" => window
                                .emit("tray-action", "toggle-active-only")
                                .map_err(|e| e.to_string()),
                            "merge_same_agent" => window
                                .emit("tray-action", "toggle-merge-same-agent")
                                .map_err(|e| e.to_string()),
                            "always_on_top" => window
                                .emit("tray-action", "toggle-always-on-top")
                                .map_err(|e| e.to_string()),
                            "sound" => window
                                .emit("tray-action", "toggle-sound")
                                .map_err(|e| e.to_string()),
                            "pomodoro" => window
                                .emit("tray-action", "toggle-pomodoro")
                                .map_err(|e| e.to_string()),
                            "reset" => {
                                reset_window_position(window.clone())?;
                                window
                                    .emit("tray-action", "reset-position")
                                    .map_err(|e| e.to_string())
                            }
                            "check_update" => {
                                show_interactive_pet_window(app, &window)?;
                                window
                                    .emit("tray-action", "check-update")
                                    .map_err(|e| e.to_string())
                            }
                            _ => Ok(()),
                        })();
                        if let Err(error) = result {
                            eprintln!("BossCat tray action failed: {error}");
                        }
                    }
                });
            #[cfg(target_os = "macos")]
            // Keep the requested explicit non-template setting on Tauri 2.13.
            #[allow(deprecated)]
            let tray = tray.icon_as_template(false);
            let tray = tray.build(app)?;
            let state = app.state::<AppState>();
            *state.tray.lock().map_err(|_| "System tray unavailable")? = Some(tray);
            state.refresh_tray()?;
            match hotkey::set_enabled(app.handle(), true) {
                Ok(enabled) => state
                    .global_hotkeys_enabled
                    .store(enabled, Ordering::Relaxed),
                Err(error) => eprintln!("BossCat global shortcuts unavailable: {error}"),
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Failed to build BossCat")
        .run(|app, event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event {
                if let Some(window) = app.get_webview_window("pet") {
                    if let Err(error) = show_interactive_pet_window(app, &window) {
                        eprintln!("BossCat reopen failed: {error}");
                    }
                }
            }
            if matches!(event, tauri::RunEvent::Exit) {
                app.state::<AppState>().shutdown(app);
            }
        });
}

#[cfg(test)]
mod tests {
    use super::{
        checked_dock, checked_size, clamp_window_position, detect_dock_from_rect,
        detect_dock_or_dragging, format_tray_status, position_before_resize, position_for_dock,
        tray_menu_labels, TrayLabels, TrayMenuSync, DOCK_SNAP_THRESHOLD,
    };
    use tauri::{PhysicalPosition, PhysicalRect, PhysicalSize};

    #[test]
    fn urgent_session_selection_ignores_idle_and_orders_priority_then_recency() {
        let make = |id: &str, status: &str, updated: u64| crate::state::AgentSession {
            id: id.into(),
            provider: "codex".into(),
            name: "Codex".into(),
            project: None,
            state: status.into(),
            intensity: 0.0,
            detail: None,
            tool_name: None,
            waiting_message: None,
            window_hint: None,
            tokens_total: 0,
            lines_changed: 0,
            tool_calls: 0,
            active_seconds: 0,
            updated_at: updated,
        };
        assert!(super::select_urgent_session(&[]).is_none());
        let mut sessions = vec![
            make("bosscat-idle", "waiting", 999),
            make("finished", "done", 999),
            make("idle", "idle", 999),
        ];
        assert!(super::select_urgent_session(&sessions).is_none());
        for (id, status, updated) in [
            ("think", "thinking", 100),
            ("code", "coding", 10),
            ("tool", "tool", 20),
            ("err", "error", 1),
            ("wait", "waiting", 0),
            ("recent", "waiting", 5),
        ] {
            sessions.push(make(id, status, updated));
            assert_eq!(super::select_urgent_session(&sessions).unwrap().id, id);
        }
    }

    #[test]
    fn tray_labels_default_to_chinese() {
        let expected = TrayLabels {
            settings: "打开设置…",
            report: "每日老板战报…",
            urgent: "跳转待审批窗口",
            hover_fade: "悬停虚化穿透",
            ghost: "全窗鼠标穿透",
            active_only: "仅显示干活中",
            merge_same_agent: "同类只显示 1 只",
            always_on_top: "始终置顶",
            sound: "音效开关",
            pomodoro: "☕ 25 分钟咖啡专注",
            toggle: "显示 / 隐藏桌宠",
            reset: "重置桌宠位置",
            check_update: "检查更新…",
            quit: "退出 BossCat",
        };
        for language in ["zh-CN", "", "unknown"] {
            assert_eq!(tray_menu_labels(language), expected);
        }
    }

    #[test]
    fn tray_labels_support_english() {
        assert_eq!(
            tray_menu_labels("en"),
            TrayLabels {
                settings: "Settings…",
                report: "Daily Boss Report…",
                urgent: "Focus Urgent AI",
                hover_fade: "Hover Fade-Through",
                ghost: "Full Ghost Mode",
                active_only: "Active AIs Only",
                merge_same_agent: "One Pet per AI",
                always_on_top: "Always on Top",
                sound: "Sound Effects",
                pomodoro: "☕ 25m Coffee Focus",
                toggle: "Show / Hide Pets",
                reset: "Reset Position",
                check_update: "Check for Updates…",
                quit: "Quit BossCat",
            }
        );
    }

    #[test]
    fn tray_sync_deserializes_frontend_camel_case_preferences() {
        let prefs: TrayMenuSync = serde_json::from_value(serde_json::json!({
            "hoverFade": true,
            "ghostMode": false,
            "activeOnly": true,
            "mergeSameAgent": true,
            "alwaysOnTop": false,
            "sound": true,
            "pomodoroRunning": true,
            "language": "en",
        }))
        .unwrap();
        assert_eq!(
            prefs,
            TrayMenuSync {
                hover_fade: true,
                ghost_mode: Some(false),
                active_only: true,
                merge_same_agent: true,
                always_on_top: false,
                sound: true,
                pomodoro_running: true,
                language: Some("en".into()),
            }
        );
    }

    #[test]
    fn tray_sync_preserves_absent_optional_ghost_mode_and_language() {
        let prefs = serde_json::from_value::<TrayMenuSync>(serde_json::json!({
            "hoverFade": false,
            "activeOnly": false,
            "mergeSameAgent": false,
            "alwaysOnTop": false,
            "sound": false,
            "pomodoroRunning": false,
        }))
        .unwrap();
        assert_eq!(prefs, TrayMenuSync::default());
    }

    fn status_session(state: &str) -> crate::state::AgentSession {
        serde_json::from_value(serde_json::json!({
            "id": state, "provider": "codex", "name": "Cat", "state": state,
            "intensity": 0.0, "tokensTotal": 0, "linesChanged": 0,
            "toolCalls": 0, "activeSeconds": 0, "updatedAt": 0,
        }))
        .unwrap()
    }

    #[test]
    fn tray_status_prioritizes_waiting_then_error_then_working() {
        let mut sessions: Vec<_> = [
            "coding", "tool", "thinking", "waiting", "error", "idle", "done",
        ]
        .into_iter()
        .map(status_session)
        .collect();
        assert_eq!(
            format_tray_status(&sessions, true),
            (
                " ✋1".into(),
                "BossCat · 3 working · 1 waiting · 1 error".into()
            )
        );
        sessions.retain(|session| session.state != "waiting");
        assert_eq!(format_tray_status(&sessions, true).0, " ⚠1");
        sessions.retain(|session| session.state != "error");
        assert_eq!(
            format_tray_status(&sessions, true),
            (" ⚡3".into(), "BossCat · 3 working".into())
        );
    }

    #[test]
    fn tray_status_idle_unknown_and_empty_do_not_take_menu_bar_space() {
        for sessions in [
            vec![],
            vec![
                status_session("idle"),
                status_session("done"),
                status_session("unknown"),
            ],
        ] {
            for enabled in [true, false] {
                assert_eq!(
                    format_tray_status(&sessions, enabled),
                    (String::new(), "BossCat".into())
                );
            }
        }
    }

    #[test]
    fn tray_status_counts_all_waiting_and_error_sessions_and_keeps_tooltip_when_disabled() {
        for (state, title, tooltip) in [
            ("waiting", " ✋2", "BossCat · 2 waiting"),
            ("error", " ⚠2", "BossCat · 2 error"),
        ] {
            let sessions = vec![status_session(state), status_session(state)];
            assert_eq!(
                format_tray_status(&sessions, true),
                (title.into(), tooltip.into())
            );
            assert_eq!(
                format_tray_status(&sessions, false),
                (String::new(), tooltip.into())
            );
        }
    }

    #[test]
    fn all_docks_snap_and_clamp_on_offset_monitor() {
        let area = PhysicalRect {
            position: PhysicalPosition::new(-1920, 30),
            size: PhysicalSize::new(1920, 1010),
        };
        let size = PhysicalSize::new(300, 280);
        for (dock, x, y) in [
            ("free", -1000, 400),
            ("left", -1920, 400),
            ("right", -300, 400),
            ("top", -1000, 30),
            ("bottom", -1000, 760),
        ] {
            assert_eq!(
                position_for_dock(PhysicalPosition::new(-1000, 400), size, &area, dock),
                PhysicalPosition::new(x, y)
            );
            assert!(checked_dock(dock).is_ok());
            let clamped = position_for_dock(PhysicalPosition::new(100, -100), size, &area, dock);
            assert!(clamped.x >= -1920 && clamped.x <= -300 && clamped.y >= 30 && clamped.y <= 760);
            assert_eq!(
                position_for_dock(
                    PhysicalPosition::new(-1000, 400),
                    PhysicalSize::new(3000, 2000),
                    &area,
                    dock
                ),
                area.position
            );
        }
        assert!(checked_dock("invalid").is_err());
    }

    #[test]
    fn held_primary_button_defers_docking_at_edges_corners_and_interior() {
        let area = PhysicalRect {
            position: PhysicalPosition::new(-1920, 30),
            size: PhysicalSize::new(1920, 1010),
        };
        let size = PhysicalSize::new(300, 280);
        for (x, y) in [
            (-1910, 300),
            (-310, 300),
            (-1000, 40),
            (-1000, 750),
            (-1920, 30),
            (-300, 760),
            (-1000, 400),
            (-2000, -50),
        ] {
            for threshold in [-1, 0, 16, i32::MAX] {
                assert_eq!(
                    detect_dock_or_dragging(
                        true,
                        PhysicalPosition::new(x, y),
                        size,
                        &area,
                        threshold,
                    ),
                    "dragging",
                    "at ({x}, {y}), threshold {threshold}",
                );
            }
        }
    }

    #[test]
    fn released_primary_button_restores_all_dock_results() {
        let area = PhysicalRect {
            position: PhysicalPosition::new(-1920, 30),
            size: PhysicalSize::new(1920, 1010),
        };
        let size = PhysicalSize::new(300, 280);
        for (x, y, expected) in [
            (-1910, 300, "left"),
            (-310, 300, "right"),
            (-1000, 40, "top"),
            (-1000, 750, "bottom"),
            (-1000, 400, "free"),
        ] {
            assert_eq!(
                detect_dock_or_dragging(false, PhysicalPosition::new(x, y), size, &area, 16),
                expected,
                "at ({x}, {y})",
            );
        }
    }

    #[test]
    fn magnetic_detection_handles_edges_corners_threshold_and_interior() {
        let area = PhysicalRect {
            position: PhysicalPosition::new(-1920, 30),
            size: PhysicalSize::new(1920, 1010),
        };
        let size = PhysicalSize::new(300, 280);
        for (x, y, expected) in [
            (-1910, 300, "left"),
            (-310, 300, "right"),
            (-1000, 50, "top"),
            (-1000, 750, "bottom"),
            (-1000, 400, "free"),
            (-1920, 30, "left"),
            (-300, 30, "right"),
            (-1896, 400, "left"),
            (-1895, 400, "free"),
            (-1928, 300, "left"),
        ] {
            assert_eq!(
                detect_dock_from_rect(PhysicalPosition::new(x, y), size, &area, 24),
                expected
            );
        }
        assert_eq!(
            detect_dock_from_rect(PhysicalPosition::new(-1880, 400), size, &area, 48),
            "left"
        );
    }

    #[test]
    fn magnetic_detection_captures_over_edges_and_picks_the_nearest_corner() {
        let area = PhysicalRect {
            position: PhysicalPosition::new(0, 0),
            size: PhysicalSize::new(1920, 1032),
        };
        let size = PhysicalSize::new(300, 280);
        for (x, y, expected) in [
            (-45, 300, "left"),
            (-100, 300, "left"),
            (1660, 300, "right"),
            (1720, 300, "right"),
            (800, -35, "top"),
            (800, -100, "top"),
            (800, 795, "bottom"),
            (800, 852, "bottom"),
            (16, 300, "left"),
            (17, 300, "free"),
            (800, 350, "free"),
            (12, 8, "top"),
            (-20, -45, "top"),
            (1660, -35, "right"),
            (1660, 795, "bottom"),
            (-45, -45, "left"),
            (1620, 0, "right"),
        ] {
            assert_eq!(
                detect_dock_from_rect(
                    PhysicalPosition::new(x, y),
                    size,
                    &area,
                    DOCK_SNAP_THRESHOLD.round() as i32,
                ),
                expected,
                "at ({x}, {y})"
            );
        }
    }

    #[test]
    fn magnetic_detection_requires_wall_contact_at_each_monitor_scale() {
        let area = PhysicalRect {
            position: PhysicalPosition::new(0, 0),
            size: PhysicalSize::new(1920, 1032),
        };
        let size = PhysicalSize::new(300, 280);
        for scale_factor in [1.0, 1.5, 2.0] {
            for (distance, snaps) in [
                (12, true),
                (16, true),
                (17, false),
                (25, false),
                (35, false),
                (70, false),
                (80, false),
                (-20, true),
            ] {
                let gap = (f64::from(distance) * scale_factor).round() as i32;
                for (x, y, edge) in [
                    (gap, 300, "left"),
                    (1620 - gap, 300, "right"),
                    (800, gap, "top"),
                    (800, 752 - gap, "bottom"),
                ] {
                    assert_eq!(
                        detect_dock_from_rect(
                            PhysicalPosition::new(x, y),
                            size,
                            &area,
                            (DOCK_SNAP_THRESHOLD * scale_factor).round() as i32,
                        ),
                        if snaps { edge } else { "free" },
                        "{distance}px from {edge} at scale {scale_factor}"
                    );
                }
            }
        }
    }

    #[test]
    fn window_growth_stays_in_monitor_work_area() {
        let area = PhysicalRect {
            position: PhysicalPosition::new(-1920, 30),
            size: PhysicalSize::new(1920, 1010),
        };
        let clamp = |x, y, width, height| {
            clamp_window_position(
                PhysicalPosition::new(x, y),
                PhysicalSize::new(width, height),
                &area,
            )
        };
        assert_eq!(clamp(-300, 900, 690, 600), PhysicalPosition::new(-690, 440));
        assert_eq!(
            clamp(-2000, -40, 460, 360),
            PhysicalPosition::new(-1920, 30)
        );
        assert_eq!(
            clamp(-1400, 300, 460, 360),
            PhysicalPosition::new(-1400, 300)
        );
        assert_eq!(clamp(-300, 900, 2200, 1200), area.position);
    }

    #[test]
    fn resize_growth_moves_before_expanding_at_right_and_bottom_docks() {
        let area = PhysicalRect {
            position: PhysicalPosition::new(0, 30),
            size: PhysicalSize::new(1920, 1010),
        };
        for (dock, position, expected) in [
            ("right", (1620, 300), (1230, 300)),
            ("bottom", (800, 760), (800, 440)),
        ] {
            assert_eq!(
                position_before_resize(
                    PhysicalPosition::new(position.0, position.1),
                    PhysicalSize::new(300, 280),
                    PhysicalSize::new(690, 600),
                    &area,
                    dock,
                ),
                Some(PhysicalPosition::new(expected.0, expected.1)),
                "{dock}"
            );
        }
    }

    #[test]
    fn resize_growth_preclamps_free_windows_at_scaled_offset_monitor_corners() {
        let area = PhysicalRect {
            position: PhysicalPosition::new(-3840, 60),
            size: PhysicalSize::new(3840, 2020),
        };
        assert_eq!(
            position_before_resize(
                PhysicalPosition::new(-600, 1520),
                PhysicalSize::new(600, 560),
                checked_size(690.0, 600.0).unwrap().to_physical::<u32>(2.0),
                &area,
                "free",
            ),
            Some(PhysicalPosition::new(-1380, 880))
        );
    }

    #[test]
    fn resize_shrink_aligns_only_after_the_window_is_smaller() {
        let area = PhysicalRect {
            position: PhysicalPosition::new(0, 30),
            size: PhysicalSize::new(1920, 1010),
        };
        let position = PhysicalPosition::new(1230, 440);
        let target = PhysicalSize::new(300, 280);
        for (dock, expected) in [("right", (1620, 440)), ("bottom", (1230, 760))] {
            assert_eq!(
                position_before_resize(position, PhysicalSize::new(690, 600), target, &area, dock,),
                None
            );
            assert_eq!(
                position_for_dock(position, target, &area, dock),
                PhysicalPosition::new(expected.0, expected.1)
            );
        }
    }

    #[test]
    fn resize_growth_does_not_move_when_the_target_already_fits() {
        let area = PhysicalRect {
            position: PhysicalPosition::new(0, 30),
            size: PhysicalSize::new(1920, 1010),
        };
        for dock in ["free", "left", "top"] {
            assert_eq!(
                position_before_resize(
                    PhysicalPosition::new(0, 30),
                    PhysicalSize::new(300, 280),
                    PhysicalSize::new(690, 600),
                    &area,
                    dock,
                ),
                None
            );
        }
    }

    #[test]
    fn resize_mixed_dimensions_keep_the_old_frame_inside_the_work_area() {
        let area = PhysicalRect {
            position: PhysicalPosition::new(0, 30),
            size: PhysicalSize::new(1920, 1010),
        };
        for (dock, current, target, expected, aligned) in [
            ("right", (690, 280), (300, 600), (1230, 440), (1620, 440)),
            ("bottom", (300, 600), (690, 280), (1230, 440), (1230, 760)),
        ] {
            let position = PhysicalPosition::new(1920 - current.0 as i32, 1040 - current.1 as i32);
            let target = PhysicalSize::new(target.0, target.1);
            let before = position_before_resize(
                position,
                PhysicalSize::new(current.0, current.1),
                target,
                &area,
                dock,
            );
            assert_eq!(before, Some(PhysicalPosition::new(expected.0, expected.1)));
            assert_eq!(
                position_for_dock(before.unwrap(), target, &area, dock),
                PhysicalPosition::new(aligned.0, aligned.1)
            );
        }
    }

    #[test]
    fn window_size_rejects_invalid_dimensions() {
        for value in [0.0, -1.0, f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            assert!(checked_size(value, 260.0).is_err());
            assert!(checked_size(440.0, value).is_err());
        }
        let size = checked_size(440.0, 260.0).unwrap();
        assert_eq!((size.width, size.height), (440.0, 260.0));
    }
}
