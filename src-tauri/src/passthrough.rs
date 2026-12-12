use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    thread::{self, JoinHandle},
    time::Duration,
};
use tauri::WebviewWindow;

#[cfg(target_os = "macos")]
pub fn is_primary_mouse_button_down() -> bool {
    unsafe { macos::macos_primary_button_down() }
}

#[cfg(windows)]
pub fn is_primary_mouse_button_down() -> bool {
    unsafe { windows::GetAsyncKeyState(0x01) < 0 }
}

#[cfg(not(any(windows, target_os = "macos")))]
pub fn is_primary_mouse_button_down() -> bool {
    false
}

#[derive(Clone, Debug, PartialEq, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InteractiveRegion {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

pub fn sanitize_regions(regions: Vec<InteractiveRegion>) -> Vec<InteractiveRegion> {
    regions
        .into_iter()
        .filter(|region| {
            region.x.is_finite()
                && region.y.is_finite()
                && region.width.is_finite()
                && region.height.is_finite()
                && region.width > 0.0
                && region.height > 0.0
        })
        .take(64)
        .collect()
}

#[cfg(any(windows, target_os = "macos", test))]
pub fn point_in_regions(lx: f64, ly: f64, regions: &[InteractiveRegion]) -> bool {
    lx.is_finite()
        && ly.is_finite()
        && regions.iter().any(|region| {
            lx >= region.x
                && ly >= region.y
                && lx - region.x <= region.width
                && ly - region.y <= region.height
        })
}

#[cfg(any(windows, target_os = "macos", test))]
pub fn decide_ignore_cursor(
    ghost_mode: bool,
    regions: &[InteractiveRegion],
    cursor_in_region: bool,
    pointer_down_while_interactive: bool,
) -> bool {
    if ghost_mode {
        true
    } else if regions.is_empty() || pointer_down_while_interactive {
        false
    } else {
        !cursor_in_region
    }
}

#[cfg(any(windows, target_os = "macos", test))]
#[derive(Default)]
struct PointerHold {
    was_down: bool,
    interactive: bool,
}

#[cfg(any(windows, target_os = "macos", test))]
impl PointerHold {
    fn observe(&mut self, down: bool, interactive: bool) -> bool {
        if !down {
            self.interactive = false;
        } else if !self.was_down {
            self.interactive = interactive;
        }
        self.was_down = down;
        self.interactive
    }
}

#[cfg(any(target_os = "macos", test))]
fn local_cursor_from_logical_point(
    cursor_x: f64,
    cursor_y: f64,
    win_x_px: i32,
    win_y_px: i32,
    scale: f64,
) -> Option<(f64, f64)> {
    if !cursor_x.is_finite() || !cursor_y.is_finite() || !scale.is_finite() || scale <= 0.0 {
        return None;
    }
    // Quartz already reports logical points; only the window origin needs scaling.
    let lx = cursor_x - f64::from(win_x_px) / scale;
    let ly = cursor_y - f64::from(win_y_px) / scale;
    (lx.is_finite() && ly.is_finite()).then_some((lx, ly))
}

pub fn spawn(
    window: WebviewWindow,
    ghost_mode: Arc<AtomicBool>,
    regions: Arc<Mutex<Vec<InteractiveRegion>>>,
    stop: Arc<AtomicBool>,
) -> JoinHandle<()> {
    thread::spawn(move || {
        #[cfg(windows)]
        windows::run(window, ghost_mode, regions, stop);
        #[cfg(target_os = "macos")]
        macos::run(window, ghost_mode, regions, stop);
        #[cfg(not(any(windows, target_os = "macos")))]
        {
            let _ = (window, ghost_mode, regions);
            while !stop.load(Ordering::Relaxed) {
                thread::sleep(Duration::from_millis(25));
            }
        }
    })
}

#[cfg(windows)]
mod windows {
    use super::*;
    use tauri::Manager;

    #[repr(C)]
    #[derive(Default)]
    struct Point {
        x: i32,
        y: i32,
    }

    #[link(name = "user32")]
    extern "system" {
        fn GetCursorPos(point: *mut Point) -> i32;
        pub(super) fn GetAsyncKeyState(vk: i32) -> i16;
    }

    #[derive(Default)]
    struct Monitor {
        pending: bool,
        pointer: PointerHold,
    }

    fn update(
        window: &WebviewWindow,
        ghost_mode: &AtomicBool,
        regions: &Mutex<Vec<InteractiveRegion>>,
        pointer: &mut PointerHold,
    ) {
        if !window.is_visible().unwrap_or(false) {
            *pointer = PointerHold::default();
            return;
        }
        let mut cursor = Point::default();
        if unsafe { GetCursorPos(&mut cursor) } == 0 {
            return;
        }
        let (Ok(origin), Ok(scale)) = (window.inner_position(), window.scale_factor()) else {
            return;
        };
        if !scale.is_finite() || scale <= 0.0 {
            return;
        }
        let Ok(regions) = regions.lock() else {
            return;
        };
        let cursor_in_region = point_in_regions(
            (f64::from(cursor.x) - f64::from(origin.x)) / scale,
            (f64::from(cursor.y) - f64::from(origin.y)) / scale,
            &regions,
        );
        let ghost_mode = ghost_mode.load(Ordering::Relaxed);
        let state = window.state::<crate::AppState>();
        let last_applied = state.cursor_events_ignored.load(Ordering::Relaxed);
        let down = unsafe { GetAsyncKeyState(0x01) < 0 || GetAsyncKeyState(0x02) < 0 };
        let holding = pointer.observe(down, cursor_in_region && !ghost_mode && !last_applied);
        let next_ignore = decide_ignore_cursor(ghost_mode, &regions, cursor_in_region, holding);
        if next_ignore != last_applied && window.set_ignore_cursor_events(next_ignore).is_ok() {
            state
                .cursor_events_ignored
                .store(next_ignore, Ordering::Relaxed);
        }
    }

    pub fn run(
        window: WebviewWindow,
        ghost_mode: Arc<AtomicBool>,
        regions: Arc<Mutex<Vec<InteractiveRegion>>>,
        stop: Arc<AtomicBool>,
    ) {
        let monitor = Arc::new(Mutex::new(Monitor::default()));
        while !stop.load(Ordering::Relaxed) {
            thread::sleep(Duration::from_millis(16));
            let Ok(mut current) = monitor.lock() else {
                break;
            };
            if current.pending {
                continue;
            }
            current.pending = true;
            drop(current);
            let (window, ghost_mode, regions, stop, monitor) = (
                window.clone(),
                ghost_mode.clone(),
                regions.clone(),
                stop.clone(),
                monitor.clone(),
            );
            // Queue at most one sample; never block shutdown waiting for the UI thread.
            let target = window.clone();
            if window
                .run_on_main_thread(move || {
                    if let Ok(mut current) = monitor.lock() {
                        if !stop.load(Ordering::Relaxed) {
                            update(&target, &ghost_mode, &regions, &mut current.pointer);
                        }
                        current.pending = false;
                    }
                })
                .is_err()
            {
                break;
            }
        }
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use super::*;
    use std::ffi::c_void;
    use tauri::Manager;

    const COMBINED_SESSION_STATE: i32 = 0;
    const LEFT_MOUSE_BUTTON: u32 = 0;
    const RIGHT_MOUSE_BUTTON: u32 = 1;
    const POLL_INTERVAL: Duration = Duration::from_millis(16);

    #[repr(C)]
    struct CGPoint {
        x: f64,
        y: f64,
    }

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventCreate(source: *const c_void) -> *mut c_void;
        fn CGEventGetLocation(event: *const c_void) -> CGPoint;
        fn CGEventSourceButtonState(state_id: i32, button: u32) -> bool;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFRelease(cf: *const c_void);
    }

    pub(super) unsafe fn macos_primary_button_down() -> bool {
        CGEventSourceButtonState(COMBINED_SESSION_STATE, LEFT_MOUSE_BUTTON)
    }

    #[derive(Default)]
    struct Monitor {
        pending: bool,
        pointer: PointerHold,
    }

    fn update(
        window: &WebviewWindow,
        ghost_mode: &AtomicBool,
        regions: &Mutex<Vec<InteractiveRegion>>,
        pointer: &mut PointerHold,
    ) {
        if !window.is_visible().unwrap_or(false) {
            *pointer = PointerHold::default();
            return;
        }
        // A null source selects the session's default event source.
        let event = unsafe { CGEventCreate(std::ptr::null()) };
        if event.is_null() {
            // Keep the last applied mode and retry; there is no owned event to release.
            return;
        }
        // Read the owned event and release it before any fallible window operation.
        let cursor = unsafe {
            let cursor = CGEventGetLocation(event);
            CFRelease(event);
            cursor
        };
        let (Ok(origin), Ok(scale)) = (window.outer_position(), window.scale_factor()) else {
            return;
        };
        let Some((lx, ly)) =
            local_cursor_from_logical_point(cursor.x, cursor.y, origin.x, origin.y, scale)
        else {
            return;
        };
        let Ok(regions) = regions.lock() else {
            return;
        };
        let cursor_in_region = point_in_regions(lx, ly, &regions);
        let ghost_mode = ghost_mode.load(Ordering::Relaxed);
        let state = window.state::<crate::AppState>();
        let last_applied = state.cursor_events_ignored.load(Ordering::Relaxed);
        // Session button state survives focus changes. PointerHold latches the
        // initial interactive press until release, even after leaving a region.
        let down = unsafe {
            CGEventSourceButtonState(COMBINED_SESSION_STATE, LEFT_MOUSE_BUTTON)
                || CGEventSourceButtonState(COMBINED_SESSION_STATE, RIGHT_MOUSE_BUTTON)
        };
        let holding = pointer.observe(down, cursor_in_region && !ghost_mode && !last_applied);
        let next_ignore = decide_ignore_cursor(ghost_mode, &regions, cursor_in_region, holding);
        if next_ignore != last_applied && window.set_ignore_cursor_events(next_ignore).is_ok() {
            state
                .cursor_events_ignored
                .store(next_ignore, Ordering::Relaxed);
        }
    }

    pub fn run(
        window: WebviewWindow,
        ghost_mode: Arc<AtomicBool>,
        regions: Arc<Mutex<Vec<InteractiveRegion>>>,
        stop: Arc<AtomicBool>,
    ) {
        let monitor = Arc::new(Mutex::new(Monitor::default()));
        while !stop.load(Ordering::Relaxed) {
            thread::sleep(POLL_INTERVAL);
            let Ok(mut current) = monitor.lock() else {
                break;
            };
            if current.pending {
                continue;
            }
            current.pending = true;
            drop(current);
            let (window, ghost_mode, regions, stop, monitor) = (
                window.clone(),
                ghost_mode.clone(),
                regions.clone(),
                stop.clone(),
                monitor.clone(),
            );
            // Keep one queued sample and let shutdown finish without waiting for the UI thread.
            let target = window.clone();
            if window
                .run_on_main_thread(move || {
                    if let Ok(mut current) = monitor.lock() {
                        if !stop.load(Ordering::Relaxed) {
                            update(&target, &ghost_mode, &regions, &mut current.pointer);
                        }
                        current.pending = false;
                    }
                })
                .is_err()
            {
                break;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn region() -> InteractiveRegion {
        InteractiveRegion {
            x: 10.0,
            y: 20.0,
            width: 30.0,
            height: 40.0,
        }
    }

    #[test]
    fn logical_cursor_uses_unscaled_points_at_scale_one() {
        assert_eq!(
            local_cursor_from_logical_point(125.5, 240.25, 100, 200, 1.0),
            Some((25.5, 40.25))
        );
    }

    #[test]
    fn logical_cursor_scales_only_the_window_origin_at_scale_two() {
        assert_eq!(
            local_cursor_from_logical_point(125.5, 240.25, 200, 400, 2.0),
            Some((25.5, 40.25))
        );
        assert_eq!(
            local_cursor_from_logical_point(125.5, 240.25, 201, 401, 2.0),
            Some((25.0, 39.75))
        );
    }

    #[test]
    fn logical_cursor_handles_negative_secondary_monitor_origins() {
        for (win_x, win_y, scale) in [(-1920, -1080, 1.0), (-3840, -2160, 2.0)] {
            assert_eq!(
                local_cursor_from_logical_point(-1894.5, -1039.75, win_x, win_y, scale),
                Some((25.5, 40.25))
            );
        }
    }

    #[test]
    fn logical_cursor_rejects_invalid_scales() {
        for scale in [0.0, -1.0, f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            assert_eq!(
                local_cursor_from_logical_point(125.5, 240.25, 100, 200, scale),
                None
            );
        }
    }

    #[test]
    fn logical_cursor_rejects_non_finite_points_and_conversion_overflow() {
        for invalid in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            assert_eq!(
                local_cursor_from_logical_point(invalid, 240.25, 100, 200, 1.0),
                None
            );
            assert_eq!(
                local_cursor_from_logical_point(125.5, invalid, 100, 200, 1.0),
                None
            );
        }
        assert_eq!(
            local_cursor_from_logical_point(0.0, 0.0, i32::MAX, 0, f64::MIN_POSITIVE),
            None
        );
    }

    #[test]
    fn hits_inside_and_on_all_region_boundaries() {
        let regions = [region()];
        for (x, y) in [
            (25.0, 40.0),
            (10.0, 20.0),
            (40.0, 60.0),
            (10.0, 60.0),
            (40.0, 20.0),
            (25.0, 20.0),
            (25.0, 60.0),
            (10.0, 40.0),
            (40.0, 40.0),
        ] {
            assert!(point_in_regions(x, y, &regions), "at ({x}, {y})");
        }
    }

    #[test]
    fn misses_outside_empty_and_non_finite_points() {
        for (x, y) in [(9.9, 40.0), (40.1, 40.0), (25.0, 19.9), (25.0, 60.1)] {
            assert!(!point_in_regions(x, y, &[region()]));
        }
        assert!(!point_in_regions(25.0, 40.0, &[]));
        for invalid in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            assert!(!point_in_regions(invalid, 40.0, &[region()]));
            assert!(!point_in_regions(25.0, invalid, &[region()]));
        }
    }

    #[test]
    fn hits_any_region_with_fractional_or_negative_coordinates() {
        let regions = [
            region(),
            InteractiveRegion {
                x: -5.5,
                y: -3.25,
                width: 2.5,
                height: 1.25,
            },
        ];
        assert!(point_in_regions(-4.0, -2.5, &regions));
        assert!(point_in_regions(25.0, 40.0, &regions));
        assert!(!point_in_regions(0.0, 0.0, &regions));
    }

    #[test]
    fn sanitization_rejects_non_finite_coordinates_and_dimensions() {
        for invalid in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            for regions in [
                vec![InteractiveRegion {
                    x: invalid,
                    ..region()
                }],
                vec![InteractiveRegion {
                    y: invalid,
                    ..region()
                }],
                vec![InteractiveRegion {
                    width: invalid,
                    ..region()
                }],
                vec![InteractiveRegion {
                    height: invalid,
                    ..region()
                }],
            ] {
                assert!(sanitize_regions(regions).is_empty());
            }
        }
    }

    #[test]
    fn sanitization_rejects_non_positive_dimensions_and_preserves_valid_regions() {
        for invalid in [0.0, -1.0] {
            assert!(sanitize_regions(vec![InteractiveRegion {
                width: invalid,
                ..region()
            }])
            .is_empty());
            assert!(sanitize_regions(vec![InteractiveRegion {
                height: invalid,
                ..region()
            }])
            .is_empty());
        }
        let valid = InteractiveRegion {
            x: -1.0,
            y: 0.0,
            ..region()
        };
        assert_eq!(sanitize_regions(vec![valid.clone()]), vec![valid]);
    }

    #[test]
    fn sanitization_caps_valid_regions_at_64_in_input_order() {
        let mut regions = vec![
            InteractiveRegion {
                width: 0.0,
                ..region()
            };
            70
        ];
        regions.extend((0..80).map(|x| InteractiveRegion {
            x: f64::from(x),
            ..region()
        }));
        let sanitized = sanitize_regions(regions);
        assert_eq!(sanitized.len(), 64);
        assert_eq!(sanitized.first().unwrap().x, 0.0);
        assert_eq!(sanitized.last().unwrap().x, 63.0);
    }

    #[test]
    fn ghost_mode_overrides_empty_regions_hits_and_active_drags() {
        for regions in [vec![], vec![region()]] {
            for inside in [false, true] {
                for holding in [false, true] {
                    assert!(decide_ignore_cursor(true, &regions, inside, holding));
                }
            }
        }
    }

    #[test]
    fn empty_regions_stay_interactive_before_frontend_reports() {
        for inside in [false, true] {
            for holding in [false, true] {
                assert!(!decide_ignore_cursor(false, &[], inside, holding));
            }
        }
    }

    #[test]
    fn active_pointer_hold_preserves_interaction_outside_regions() {
        for inside in [false, true] {
            assert!(!decide_ignore_cursor(false, &[region()], inside, true));
        }
    }

    #[test]
    fn ignores_only_points_outside_interactive_regions() {
        assert!(decide_ignore_cursor(false, &[region()], false, false));
        assert!(!decide_ignore_cursor(false, &[region()], true, false));
    }

    #[test]
    fn pointer_hold_latches_interactive_press_until_release() {
        let mut pointer = PointerHold::default();
        assert!(!pointer.observe(false, true));
        assert!(pointer.observe(true, true));
        assert!(pointer.observe(true, false));
        assert!(pointer.observe(true, false));
        assert!(!pointer.observe(false, false));
        assert!(!pointer.observe(true, false));
    }

    #[test]
    fn pointer_hold_does_not_capture_a_press_started_in_an_underlying_app() {
        let mut pointer = PointerHold::default();
        assert!(!pointer.observe(true, false));
        assert!(!pointer.observe(true, true));
        assert!(!pointer.observe(true, false));
        assert!(!pointer.observe(false, true));
        assert!(pointer.observe(true, true));
    }

    #[test]
    fn deserializes_the_shared_ipc_region_contract() {
        let decoded: InteractiveRegion =
            serde_json::from_str(r#"{"x":10,"y":20,"width":30,"height":40}"#).unwrap();
        assert_eq!(decoded, region());
    }
}
