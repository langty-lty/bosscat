mod autostart;
mod focus;
mod input_pulse;
mod passthrough;
mod presence;
mod report;
mod server;
mod state;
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
    cursor_events_ignored: AtomicBool,
    ghost_menu: MenuItem<tauri::Wry>,
    workers: Mutex<Vec<std::thread::JoinHandle<()>>>,
}

impl AppState {
    fn shutdown(&self) {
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
) -> Result<(), String> {
    *state
        .interactive_regions
        .lock()
        .map_err(|_| "Interactive regions unavailable")? = passthrough::sanitize_regions(regions);
    Ok(())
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
    Ok(detect_dock_from_rect(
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
            get_autostart,
            set_autostart,
            set_follow_keyboard,
            set_ghost_mode,
            get_ghost_mode,
            set_interactive_regions,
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
            report::save_report_png,
            focus_session_window
        ])
        .setup(|app| {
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
                cursor_events_ignored: AtomicBool::new(false),
                ghost_menu: ghost.clone(),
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
            TrayIconBuilder::new()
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
                            "toggle" => (|| {
                                if window.is_visible().map_err(|e| e.to_string())? {
                                    window.hide().map_err(|e| e.to_string())
                                } else {
                                    window.show().map_err(|e| e.to_string())?;
                                    window.set_focus().map_err(|e| e.to_string())
                                }
                            })(),
                            "settings" => (|| {
                                window.show().map_err(|e| e.to_string())?;
                                window.set_focus().map_err(|e| e.to_string())?;
                                window.emit("open-settings", ()).map_err(|e| e.to_string())
                            })(),
                            "report" => (|| {
                                window.show().map_err(|e| e.to_string())?;
                                window.set_focus().map_err(|e| e.to_string())?;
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
                })
                .build(app)?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Failed to build BossCat")
        .run(|app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                app.state::<AppState>().shutdown();
            }
        });
}

#[cfg(test)]
mod tests {
    use super::{
        checked_dock, checked_size, clamp_window_position, detect_dock_from_rect,
        position_for_dock, DOCK_SNAP_THRESHOLD,
    };
    use tauri::{PhysicalPosition, PhysicalRect, PhysicalSize};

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
    fn window_size_rejects_invalid_dimensions() {
        for value in [0.0, -1.0, f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            assert!(checked_size(value, 260.0).is_err());
            assert!(checked_size(440.0, value).is_err());
        }
        let size = checked_size(440.0, 260.0).unwrap();
        assert_eq!((size.width, size.height), (440.0, 260.0));
    }
}
