use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    thread::{self, JoinHandle},
    time::Duration,
};
use tauri::WebviewWindow;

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

#[cfg(any(windows, test))]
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

#[cfg(any(windows, test))]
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

#[cfg(any(windows, test))]
#[derive(Default)]
struct PointerHold {
    was_down: bool,
    interactive: bool,
}

#[cfg(any(windows, test))]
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

pub fn spawn(
    window: WebviewWindow,
    ghost_mode: Arc<AtomicBool>,
    regions: Arc<Mutex<Vec<InteractiveRegion>>>,
    stop: Arc<AtomicBool>,
) -> JoinHandle<()> {
    thread::spawn(move || {
        #[cfg(windows)]
        windows::run(window, ghost_mode, regions, stop);
        #[cfg(not(windows))]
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
        fn GetAsyncKeyState(vk: i32) -> i16;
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
            thread::sleep(Duration::from_millis(25));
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
