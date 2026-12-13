use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    thread::{self, JoinHandle},
    time::Duration,
};
use tauri::WebviewWindow;
#[cfg(any(windows, target_os = "macos"))]
use tauri::{Emitter, Manager};

pub(crate) fn restore_cursor_events(
    window: &WebviewWindow,
    cursor_events_ignored: &AtomicBool,
) -> Result<(), String> {
    // Restore natively now; callers must not wait for the next cursor sample.
    window
        .set_ignore_cursor_events(false)
        .map_err(|e| e.to_string())?;
    cursor_events_ignored.store(false, Ordering::Relaxed);
    Ok(())
}

#[cfg(target_os = "macos")]
pub fn is_alt_modifier_down() -> bool {
    (unsafe { macos::CGEventSourceFlagsState(0) } & 0x0008_0000) != 0
}

#[cfg(windows)]
pub fn is_alt_modifier_down() -> bool {
    (unsafe { windows::GetAsyncKeyState(0x12) }) < 0
}

#[cfg(not(any(windows, target_os = "macos")))]
pub fn is_alt_modifier_down() -> bool {
    false
}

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
pub fn decide_cursor_and_fade(
    ghost_mode: bool,
    hover_fade: bool,
    alt_down: bool,
    regions: &[InteractiveRegion],
    cursor_in_region: bool,
    cursor_in_control: bool,
    pointer_down_while_interactive: bool,
) -> (bool, bool) {
    if ghost_mode {
        (true, false)
    } else if pointer_down_while_interactive {
        (false, false)
    } else if hover_fade && !alt_down {
        if cursor_in_control {
            (false, false)
        } else if cursor_in_region {
            (true, true)
        } else {
            (!regions.is_empty(), false)
        }
    } else {
        (
            decide_ignore_cursor(false, regions, cursor_in_region || cursor_in_control, false),
            false,
        )
    }
}

#[cfg(any(windows, target_os = "macos", test))]
fn cursor_within_window(local: (f64, f64), width: f64, height: f64) -> Option<(f64, f64)> {
    let (x, y) = local;
    (x.is_finite() && y.is_finite() && x >= 0.0 && y >= 0.0 && x < width && y < height)
        .then_some(local)
}

#[cfg(any(windows, target_os = "macos"))]
fn update_cursor_sample(
    window: &WebviewWindow,
    ghost_mode: &AtomicBool,
    regions: &Mutex<Vec<InteractiveRegion>>,
    local: Option<(f64, f64)>,
    down: bool,
    alt_down: bool,
    pointer: &mut PointerHold,
) {
    let Some(state) = window.try_state::<crate::AppState>() else {
        return;
    };
    let visible = window.is_visible().unwrap_or(false);
    let local = local.filter(|_| visible).and_then(|local| {
        let size = window.inner_size().ok()?;
        let scale = window.scale_factor().ok()?;
        if !scale.is_finite() || scale <= 0.0 {
            return None;
        }
        cursor_within_window(
            local,
            f64::from(size.width) / scale,
            f64::from(size.height) / scale,
        )
    });
    let (Ok(regions), Ok(controls)) = (regions.lock(), state.control_regions.lock()) else {
        return;
    };
    // Missing/outside coordinates are a miss, so a stale faded state is cleared.
    let inside = local.is_some_and(|(x, y)| point_in_regions(x, y, &regions));
    let control = local.is_some_and(|(x, y)| point_in_regions(x, y, &controls));
    let ghost = ghost_mode.load(Ordering::Relaxed);
    let last_ignore = state.cursor_events_ignored.load(Ordering::Relaxed);
    if !visible {
        *pointer = PointerHold::default();
    }
    let holding = pointer.observe(
        down && visible,
        (inside || control) && !ghost && !last_ignore,
    );
    let (next_ignore, next_faded) = decide_cursor_and_fade(
        ghost,
        state.hover_fade.load(Ordering::Relaxed),
        alt_down,
        &regions,
        inside,
        control,
        holding,
    );
    if next_ignore != last_ignore && window.set_ignore_cursor_events(next_ignore).is_ok() {
        state
            .cursor_events_ignored
            .store(next_ignore, Ordering::Relaxed);
    }
    if state.hover_faded.swap(next_faded, Ordering::Relaxed) != next_faded {
        let _ = window.emit("hover-fade-changed", next_faded);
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
        #[cfg(any(windows, target_os = "macos"))]
        run(window, ghost_mode, regions, stop);
        #[cfg(not(any(windows, target_os = "macos")))]
        {
            let _ = (window, ghost_mode, regions);
            while !stop.load(Ordering::Relaxed) {
                thread::sleep(Duration::from_millis(25));
            }
        }
    })
}

#[cfg(any(windows, target_os = "macos", test))]
#[derive(Clone, Copy, Default, PartialEq, Eq)]
struct SampleKey {
    cursor: Option<(i32, i32)>,
    down: bool,
    alt_down: bool,
    ghost: bool,
    hover_fade: bool,
    regions_hash: u64,
}

#[cfg(any(windows, target_os = "macos", test))]
fn regions_hash(regions: &[InteractiveRegion], controls: &[InteractiveRegion]) -> u64 {
    use std::hash::{DefaultHasher, Hasher};
    let mut hash = DefaultHasher::new();
    for group in [regions, controls] {
        hash.write_usize(group.len());
        for r in group {
            for value in [r.x, r.y, r.width, r.height] {
                hash.write_u64(value.to_bits());
            }
        }
    }
    hash.finish()
}

#[cfg(any(windows, target_os = "macos", test))]
#[derive(Default)]
struct SampleGate {
    last: Option<SampleKey>,
    ticks_since_dispatch: u8,
}

#[cfg(any(windows, target_os = "macos", test))]
impl SampleGate {
    fn should_dispatch(&mut self, sample: SampleKey) -> bool {
        // Refresh window geometry and visibility every 15 idle polls (~240 ms).
        self.ticks_since_dispatch += 1;
        if self.last == Some(sample) && self.ticks_since_dispatch < 15 {
            return false;
        }
        self.last = Some(sample);
        self.ticks_since_dispatch = 0;
        true
    }
}

#[cfg(target_os = "macos")]
use macos as platform;
#[cfg(windows)]
use windows as platform;

#[cfg(any(windows, target_os = "macos"))]
fn run(
    window: WebviewWindow,
    ghost_mode: Arc<AtomicBool>,
    regions: Arc<Mutex<Vec<InteractiveRegion>>>,
    stop: Arc<AtomicBool>,
) {
    #[derive(Default)]
    struct Monitor {
        pending: bool,
        pointer: PointerHold,
    }

    let monitor = Arc::new(Mutex::new(Monitor::default()));
    let mut gate = SampleGate::default();
    while !stop.load(Ordering::Relaxed) {
        thread::sleep(Duration::from_millis(16));
        let Ok(mut current) = monitor.lock() else {
            break;
        };
        if current.pending {
            continue;
        }
        // The worker may start before app.manage registers the state.
        let Some(state) = window.try_state::<crate::AppState>() else {
            continue;
        };
        let cursor = platform::cursor_position();
        let sample = SampleKey {
            cursor: cursor.map(|(x, y)| (x.round() as i32, y.round() as i32)),
            down: platform::button_down(),
            alt_down: is_alt_modifier_down(),
            ghost: ghost_mode.load(Ordering::Relaxed),
            hover_fade: state.hover_fade.load(Ordering::Relaxed),
            regions_hash: {
                let (Ok(pet), Ok(controls)) = (regions.lock(), state.control_regions.lock()) else {
                    break;
                };
                regions_hash(&pet, &controls)
            },
        };
        if !gate.should_dispatch(sample) {
            continue;
        }
        current.pending = true;
        drop(current);
        let (target, ghost_mode, regions, stop, monitor) = (
            window.clone(),
            ghost_mode.clone(),
            regions.clone(),
            stop.clone(),
            monitor.clone(),
        );
        // Queue at most one sample; never block shutdown waiting for the UI thread.
        if window
            .run_on_main_thread(move || {
                if let Ok(mut current) = monitor.lock() {
                    if !stop.load(Ordering::Relaxed) {
                        let local = cursor.and_then(|point| platform::local_cursor(&target, point));
                        update_cursor_sample(
                            &target,
                            &ghost_mode,
                            &regions,
                            local,
                            sample.down,
                            sample.alt_down,
                            &mut current.pointer,
                        );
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

#[cfg(windows)]
mod windows {
    use super::*;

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

    pub(super) fn cursor_position() -> Option<(f64, f64)> {
        let mut cursor = Point::default();
        (unsafe { GetCursorPos(&mut cursor) } != 0)
            .then_some((f64::from(cursor.x), f64::from(cursor.y)))
    }

    pub(super) fn button_down() -> bool {
        unsafe { GetAsyncKeyState(0x01) < 0 || GetAsyncKeyState(0x02) < 0 }
    }

    pub(super) fn local_cursor(window: &WebviewWindow, (x, y): (f64, f64)) -> Option<(f64, f64)> {
        let origin = window.inner_position().ok()?;
        let scale = window.scale_factor().ok()?;
        if !scale.is_finite() || scale <= 0.0 {
            return None;
        }
        Some((
            (x - f64::from(origin.x)) / scale,
            (y - f64::from(origin.y)) / scale,
        ))
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use super::*;
    use std::ffi::c_void;

    const COMBINED_SESSION_STATE: i32 = 0;
    const LEFT_MOUSE_BUTTON: u32 = 0;
    const RIGHT_MOUSE_BUTTON: u32 = 1;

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
        // CGEventFlags is CF_OPTIONS(uint64_t, CGEventFlags) in the macOS SDK.
        pub(super) fn CGEventSourceFlagsState(state_id: i32) -> u64;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFRelease(cf: *const c_void);
    }

    pub(super) unsafe fn macos_primary_button_down() -> bool {
        CGEventSourceButtonState(COMBINED_SESSION_STATE, LEFT_MOUSE_BUTTON)
    }

    pub(super) fn cursor_position() -> Option<(f64, f64)> {
        let event = unsafe { CGEventCreate(std::ptr::null()) };
        if event.is_null() {
            return None;
        }
        let cursor = unsafe {
            let cursor = CGEventGetLocation(event);
            CFRelease(event);
            cursor
        };
        (cursor.x.is_finite() && cursor.y.is_finite()).then_some((cursor.x, cursor.y))
    }

    pub(super) fn button_down() -> bool {
        unsafe {
            CGEventSourceButtonState(COMBINED_SESSION_STATE, LEFT_MOUSE_BUTTON)
                || CGEventSourceButtonState(COMBINED_SESSION_STATE, RIGHT_MOUSE_BUTTON)
        }
    }

    pub(super) fn local_cursor(window: &WebviewWindow, (x, y): (f64, f64)) -> Option<(f64, f64)> {
        let origin = window.outer_position().ok()?;
        let scale = window.scale_factor().ok()?;
        local_cursor_from_logical_point(x, y, origin.x, origin.y, scale)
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
    fn sample_gate_dispatches_first_then_every_fifteenth_idle_poll() {
        let mut gate = SampleGate::default();
        for tick in 0..=60 {
            assert_eq!(gate.should_dispatch(SampleKey::default()), tick % 15 == 0);
        }
    }

    #[test]
    fn sample_gate_dispatches_each_transition_and_resets_heartbeat() {
        let base = SampleKey {
            cursor: Some((0, 0)),
            ..Default::default()
        };
        let mut gate = SampleGate::default();
        assert!(gate.should_dispatch(base));
        for changed in [
            SampleKey {
                cursor: Some((-1, 0)),
                ..base
            },
            SampleKey {
                cursor: Some((0, 1)),
                ..base
            },
            SampleKey {
                cursor: None,
                ..base
            },
            SampleKey { down: true, ..base },
            SampleKey {
                alt_down: true,
                ..base
            },
            SampleKey {
                ghost: true,
                ..base
            },
            SampleKey {
                hover_fade: true,
                ..base
            },
            SampleKey {
                regions_hash: 1,
                ..base
            },
        ] {
            for _ in 0..14 {
                assert!(!gate.should_dispatch(base));
            }
            assert!(gate.should_dispatch(changed));
            assert!(!gate.should_dispatch(changed));
            assert!(gate.should_dispatch(base));
        }
    }

    #[test]
    fn sample_gate_distinguishes_pet_and_control_geometry() {
        let mut gate = SampleGate::default();
        let mut dispatch = |pet: &[InteractiveRegion], controls: &[InteractiveRegion]| {
            gate.should_dispatch(SampleKey {
                regions_hash: regions_hash(pet, controls),
                ..Default::default()
            })
        };
        assert!(dispatch(&[region()], &[]));
        assert!(!dispatch(&[region()], &[]));
        assert!(dispatch(&[], &[region()]));
        assert!(dispatch(
            &[],
            &[InteractiveRegion {
                x: 10.25,
                ..region()
            }]
        ));
        assert!(dispatch(&[region()], &[region()]));
        assert!(dispatch(
            &[InteractiveRegion {
                width: 31.0,
                ..region()
            }],
            &[region()]
        ));
    }

    #[test]
    fn fade_ghost_mode_overrides_controls_alt_and_pointer_holds() {
        for hover in [false, true] {
            for alt in [false, true] {
                for holding in [false, true] {
                    assert_eq!(
                        decide_cursor_and_fade(true, hover, alt, &[region()], true, true, holding),
                        (true, false)
                    );
                }
            }
        }
    }

    #[test]
    fn fade_interactive_pointer_holds_keep_drag_solid_even_outside() {
        for inside in [false, true] {
            for control in [false, true] {
                assert_eq!(
                    decide_cursor_and_fade(false, true, false, &[region()], inside, control, true),
                    (false, false)
                );
            }
        }
    }

    #[test]
    fn fade_pet_passes_through_but_controls_always_remain_solid() {
        assert_eq!(
            decide_cursor_and_fade(false, true, false, &[region()], true, false, false),
            (true, true)
        );
        for inside in [false, true] {
            assert_eq!(
                decide_cursor_and_fade(false, true, false, &[region()], inside, true, false),
                (false, false)
            );
        }
    }

    #[test]
    fn fade_empty_space_does_not_fade_and_initial_empty_regions_are_interactive() {
        assert_eq!(
            decide_cursor_and_fade(false, true, false, &[region()], false, false, false),
            (true, false)
        );
        assert_eq!(
            decide_cursor_and_fade(false, true, false, &[], false, false, false),
            (false, false)
        );
    }

    #[test]
    fn fade_alt_override_and_normal_mode_restore_solid_pet_and_controls() {
        for (hover, alt) in [(false, false), (false, true), (true, true)] {
            for (inside, control) in [(true, false), (false, true), (true, true)] {
                assert_eq!(
                    decide_cursor_and_fade(false, hover, alt, &[region()], inside, control, false),
                    (false, false)
                );
            }
            assert_eq!(
                decide_cursor_and_fade(false, hover, alt, &[region()], false, false, false),
                (true, false)
            );
        }
    }

    #[test]
    fn cursor_outside_window_cannot_hit_overflowing_frontend_regions() {
        for local in [
            (-1.0, 20.0),
            (20.0, -1.0),
            (100.0, 20.0),
            (20.0, 100.0),
            (f64::NAN, 20.0),
            (20.0, f64::INFINITY),
        ] {
            assert!(cursor_within_window(local, 100.0, 100.0).is_none());
        }
        assert_eq!(
            cursor_within_window((0.0, 99.5), 100.0, 100.0),
            Some((0.0, 99.5))
        );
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
