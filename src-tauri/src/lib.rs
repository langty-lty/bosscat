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
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    Emitter, Manager, PhysicalPosition, WebviewWindow,
};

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
    ghost_menu: MenuItem<tauri::Wry>,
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

fn ghost_mode_label(enabled: bool) -> &'static str {
    if enabled {
        "✓ 鼠标穿透中 (Exit Ghost Mode)"
    } else {
        "鼠标穿透 (Ghost Mode)"
    }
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
    let menu_result = app
        .state::<AppState>()
        .ghost_menu
        .set_text(ghost_mode_label(enabled));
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

#[tauri::command]
fn set_hover_fade(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    enabled: bool,
) -> Result<bool, String> {
    state.hover_fade.store(enabled, Ordering::Relaxed);
    if !enabled && state.hover_faded.swap(false, Ordering::Relaxed) {
        let _ = app.emit("hover-fade-changed", false);
    }
    Ok(enabled)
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
            open_update_url,
            get_autostart,
            set_autostart,
            set_follow_keyboard,
            set_ghost_mode,
            get_ghost_mode,
            set_global_hotkeys,
            get_global_hotkeys,
            set_tray_status,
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
            report::save_character_pack,
            focus_session_window
        ])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            let ghost =
                MenuItem::with_id(app, "ghost", ghost_mode_label(false), true, None::<&str>)?;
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
                ghost_menu: ghost.clone(),
                tray: Mutex::new(None),
                tray_status_enabled: Arc::new(AtomicBool::new(true)),
                global_hotkeys_enabled: Arc::new(AtomicBool::new(false)),
                workers: Mutex::new(workers),
            });
            let toggle = MenuItem::with_id(
                app,
                "toggle",
                "显示 / 隐藏 BossCat (Show / Hide)",
                true,
                None::<&str>,
            )?;
            let settings =
                MenuItem::with_id(app, "settings", "设置 (Settings)", true, None::<&str>)?;
            let report =
                MenuItem::with_id(app, "report", "每日战报 (Daily Report)", true, None::<&str>)?;
            let reset = MenuItem::with_id(
                app,
                "reset",
                "重置位置 (Reset Position)",
                true,
                None::<&str>,
            )?;
            let quit = MenuItem::with_id(app, "quit", "退出 (Quit)", true, None::<&str>)?;
            let menu =
                Menu::with_items(app, &[&toggle, &settings, &ghost, &report, &reset, &quit])?;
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
                        let result = match event.id.as_ref() {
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
                            "toggle" => toggle_pet_visibility(app),
                            "settings" => (|| {
                                show_interactive_pet_window(app, &window)?;
                                window.emit("open-settings", ()).map_err(|e| e.to_string())
                            })(),
                            "report" => (|| {
                                show_interactive_pet_window(app, &window)?;
                                window
                                    .emit("open-boss-report", ())
                                    .map_err(|e| e.to_string())
                            })(),
                            "reset" => reset_window_position(window),
                            _ => Ok(()),
                        };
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
        DOCK_SNAP_THRESHOLD,
    };
    use tauri::{PhysicalPosition, PhysicalRect, PhysicalSize};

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
