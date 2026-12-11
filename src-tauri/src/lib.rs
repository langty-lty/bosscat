mod focus;
mod report;
mod server;
mod state;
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
fn get_daily_stats(state: tauri::State<'_, AppState>) -> Result<state::DailyBossStats, String> {
    let mut hub = state.hub.lock().map_err(|_| "Session hub unavailable")?;
    hub.tick(state::now_ms());
    Ok(hub.stats.clone())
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
fn set_click_through(window: WebviewWindow, ignore: bool) -> Result<(), String> {
    window
        .set_ignore_cursor_events(ignore)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn set_always_on_top(window: WebviewWindow, enabled: bool) -> Result<(), String> {
    window.set_always_on_top(enabled).map_err(|e| e.to_string())
}

#[tauri::command]
fn set_window_size(window: WebviewWindow, width: f64, height: f64) -> Result<(), String> {
    window
        .set_size(checked_size(width, height)?)
        .map_err(|e| e.to_string())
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
            set_click_through,
            set_always_on_top,
            set_window_size,
            reset_window_position,
            get_live_sessions,
            get_daily_stats,
            get_hook_info,
            report::save_report_png,
            focus_session_window
        ])
        .setup(|app| {
            let hub = Arc::new(Mutex::new(state::SessionHub::new(
                app.path().app_local_data_dir()?.join("daily-stats.json"),
            )));
            let stop = Arc::new(AtomicBool::new(false));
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
            app.manage(AppState {
                hub,
                info,
                stop,
                workers: Mutex::new(workers),
            });
            let toggle =
                MenuItem::with_id(app, "toggle", "Show / Hide BossCat", true, None::<&str>)?;
            let demo = MenuItem::with_id(app, "demo", "Demo Console", true, None::<&str>)?;
            let report = MenuItem::with_id(app, "report", "Daily Report", true, None::<&str>)?;
            let reset = MenuItem::with_id(app, "reset", "Reset Position", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&toggle, &demo, &report, &reset, &quit])?;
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
                            "toggle" => (|| {
                                if window.is_visible().map_err(|e| e.to_string())? {
                                    window.hide().map_err(|e| e.to_string())
                                } else {
                                    window.show().map_err(|e| e.to_string())?;
                                    window.set_focus().map_err(|e| e.to_string())
                                }
                            })(),
                            "demo" => (|| {
                                window.show().map_err(|e| e.to_string())?;
                                window.set_focus().map_err(|e| e.to_string())?;
                                window
                                    .emit("open-demo-console", ())
                                    .map_err(|e| e.to_string())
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
    use super::checked_size;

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
