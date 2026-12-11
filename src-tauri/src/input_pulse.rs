use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    thread::{self, JoinHandle},
    time::Duration,
};

#[cfg(any(windows, target_os = "macos", test))]
#[derive(Default)]
struct TypingIntensityTracker {
    activity: std::collections::VecDeque<(u64, u32)>,
    last_emit: Option<u64>,
}

#[cfg(any(windows, target_os = "macos", test))]
impl TypingIntensityTracker {
    fn observe(&mut self, now_ms: u64, edges: u32) -> Option<f64> {
        const WINDOW_MS: u64 = 1500;
        const EMIT_INTERVAL_MS: u64 = 120;

        while self
            .activity
            .front()
            .is_some_and(|(time, _)| now_ms.saturating_sub(*time) >= WINDOW_MS)
        {
            self.activity.pop_front();
        }
        if edges == 0 {
            return None;
        }
        self.activity.push_back((now_ms, edges));
        if self
            .last_emit
            .is_some_and(|time| now_ms.saturating_sub(time) < EMIT_INTERVAL_MS)
        {
            return None;
        }
        self.last_emit = Some(now_ms);
        let weighted_edges: f64 = self
            .activity
            .iter()
            .map(|(time, count)| {
                f64::from(*count) * (1.0 - now_ms.saturating_sub(*time) as f64 / WINDOW_MS as f64)
            })
            .sum();
        Some(0.35 + 0.65 * (weighted_edges / 12.0).min(1.0))
    }
}

#[cfg(any(windows, target_os = "macos", test))]
#[derive(Clone, serde::Serialize)]
struct TypingPulse {
    intensity: f64,
    timestamp: u64,
}

#[cfg(any(target_os = "macos", test))]
fn counter_delta(previous: &mut Option<u32>, current: u32) -> u32 {
    previous
        .replace(current)
        .map_or(0, |last| current.wrapping_sub(last).min(16))
}

#[cfg(any(windows, test))]
fn is_activity_key(vk: i32) -> bool {
    (0x08..=0xFE).contains(&vk) && !matches!(vk, 0x10..=0x12 | 0x5B..=0x5C | 0xA0..=0xA5)
}

pub fn watch(
    app: tauri::AppHandle,
    enabled: Arc<AtomicBool>,
    stop: Arc<AtomicBool>,
) -> JoinHandle<()> {
    thread::spawn(move || {
        #[cfg(windows)]
        windows::run(app, enabled, stop);
        #[cfg(target_os = "macos")]
        macos::run(app, enabled, stop);
        #[cfg(not(any(windows, target_os = "macos")))]
        {
            let _ = (app, enabled);
            while !stop.load(Ordering::Relaxed) {
                thread::sleep(Duration::from_millis(250));
            }
        }
    })
}

#[cfg(windows)]
mod windows {
    use super::*;
    use std::time::Instant;
    use tauri::Emitter;

    #[link(name = "user32")]
    extern "system" {
        fn GetAsyncKeyState(vk: i32) -> i16;
    }

    fn rising_edges(previous: &mut [bool; 256]) -> u32 {
        let mut edges = 0;
        for vk in (0x08..=0xFE).filter(|vk| is_activity_key(*vk)) {
            // Retain only the down bit for edge detection; never decode or expose a key.
            let down = unsafe { GetAsyncKeyState(vk) } < 0;
            let was_down = &mut previous[vk as usize];
            edges += u32::from(down && !*was_down);
            *was_down = down;
        }
        edges
    }

    pub fn run(app: tauri::AppHandle, enabled: Arc<AtomicBool>, stop: Arc<AtomicBool>) {
        let mut previous = [false; 256];
        let mut tracker = TypingIntensityTracker::default();
        let mut was_enabled = false;
        let start = Instant::now();
        while !stop.load(Ordering::Relaxed) {
            if !enabled.load(Ordering::Relaxed) {
                previous.fill(false);
                tracker = TypingIntensityTracker::default();
                was_enabled = false;
                thread::sleep(Duration::from_millis(250));
                continue;
            }
            let edges = rising_edges(&mut previous);
            // The first sample establishes a baseline for keys held before opt-in.
            if was_enabled {
                if let Some(intensity) = tracker.observe(start.elapsed().as_millis() as u64, edges)
                {
                    if enabled.load(Ordering::Relaxed) && !stop.load(Ordering::Relaxed) {
                        let _ = app.emit(
                            "user-typing-pulse",
                            TypingPulse {
                                intensity,
                                timestamp: crate::state::now_ms(),
                            },
                        );
                    }
                }
            }
            was_enabled = true;
            thread::sleep(Duration::from_millis(40));
        }
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use super::*;
    use std::time::Instant;
    use tauri::Emitter;

    const COMBINED_SESSION_STATE: i32 = 0;
    const KEY_DOWN: u32 = 10;

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventSourceCounterForEventType(state_id: i32, event_type: u32) -> u32;
    }

    pub fn run(app: tauri::AppHandle, enabled: Arc<AtomicBool>, stop: Arc<AtomicBool>) {
        let mut previous = None;
        let mut tracker = TypingIntensityTracker::default();
        let start = Instant::now();
        while !stop.load(Ordering::Relaxed) {
            if !enabled.load(Ordering::Relaxed) {
                previous = None;
                tracker = TypingIntensityTracker::default();
                thread::sleep(Duration::from_millis(120));
                continue;
            }
            // Read only the aggregate key-down count; no key codes or text are captured.
            let current =
                unsafe { CGEventSourceCounterForEventType(COMBINED_SESSION_STATE, KEY_DOWN) };
            let edges = counter_delta(&mut previous, current);
            if let Some(intensity) = tracker.observe(start.elapsed().as_millis() as u64, edges) {
                if enabled.load(Ordering::Relaxed) && !stop.load(Ordering::Relaxed) {
                    let _ = app.emit(
                        "user-typing-pulse",
                        TypingPulse {
                            intensity,
                            timestamp: crate::state::now_ms(),
                        },
                    );
                }
            }
            thread::sleep(Duration::from_millis(35));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn typing_pulse_serializes_the_shared_event_contract() {
        let payload = serde_json::to_value(TypingPulse {
            intensity: 0.75,
            timestamp: 1234,
        })
        .unwrap();
        assert_eq!(
            payload,
            serde_json::json!({ "intensity": 0.75, "timestamp": 1234 })
        );
    }

    #[test]
    fn counter_delta_first_sample_only_establishes_a_baseline() {
        let mut previous = None;
        assert_eq!(counter_delta(&mut previous, 100), 0);
        assert_eq!(previous, Some(100));
    }

    #[test]
    fn counter_delta_counts_increments_and_updates_the_baseline() {
        let mut previous = Some(100);
        assert_eq!(counter_delta(&mut previous, 105), 5);
        assert_eq!(previous, Some(105));
        assert_eq!(counter_delta(&mut previous, 105), 0);
        assert_eq!(counter_delta(&mut previous, 108), 3);
        assert_eq!(previous, Some(108));
    }

    #[test]
    fn counter_delta_handles_u32_wraparound() {
        let mut previous = Some(u32::MAX - 2);
        assert_eq!(counter_delta(&mut previous, 2), 5);
        assert_eq!(previous, Some(2));
    }

    #[test]
    fn counter_delta_caps_large_jumps_without_carrying_them_forward() {
        let mut previous = Some(100);
        assert_eq!(counter_delta(&mut previous, 1000), 16);
        assert_eq!(previous, Some(1000));
        assert_eq!(counter_delta(&mut previous, 1001), 1);
    }

    #[test]
    fn zero_edges_never_emit_even_after_activity() {
        let mut tracker = TypingIntensityTracker::default();
        assert_eq!(tracker.observe(0, 0), None);
        assert_eq!(tracker.observe(2000, 0), None);
        assert!(tracker.observe(2001, 4).is_some());
        assert_eq!(tracker.observe(2121, 0), None);
        assert_eq!(tracker.observe(4000, 0), None);
        assert!(tracker.activity.is_empty());
    }

    #[test]
    fn bursts_scale_smoothly_within_the_intensity_range() {
        let mut previous = 0.35;
        for edges in 1..=12 {
            let intensity = TypingIntensityTracker::default().observe(0, edges).unwrap();
            assert!((0.35..=1.0).contains(&intensity));
            assert!(intensity > previous);
            assert!(intensity - previous < 0.06);
            previous = intensity;
        }
        assert_eq!(previous, 1.0);
        assert_eq!(
            TypingIntensityTracker::default().observe(0, u32::MAX),
            Some(1.0)
        );
    }

    #[test]
    fn activity_decays_and_expires_after_the_idle_window() {
        let mut tracker = TypingIntensityTracker::default();
        tracker.observe(0, 8);
        let early = tracker.observe(120, 1).unwrap();
        let late = tracker.observe(1499, 1).unwrap();
        assert!(late < early);
        let after_idle = tracker.observe(3000, 1).unwrap();
        let fresh = TypingIntensityTracker::default().observe(3000, 1).unwrap();
        assert_eq!(after_idle, fresh);
        assert!(after_idle < late);
        assert_eq!(tracker.activity.len(), 1);
    }

    #[test]
    fn pulses_are_rate_limited_but_suppressed_edges_contribute() {
        let mut tracker = TypingIntensityTracker::default();
        let first = tracker.observe(0, 1).unwrap();
        assert_eq!(tracker.observe(40, 2), None);
        assert_eq!(tracker.observe(119, 1), None);
        assert!(tracker.observe(120, 1).unwrap() > first);
        assert_eq!(tracker.observe(239, 1), None);
        assert!(tracker.observe(240, 1).is_some());
    }

    #[test]
    fn excludes_mouse_buttons_and_pure_modifier_keys() {
        for vk in (0x01..=0x06)
            .chain(0x10..=0x12)
            .chain(0x5B..=0x5C)
            .chain(0xA0..=0xA5)
        {
            assert!(!is_activity_key(vk));
        }
        for vk in [0x08, 0x0D, 0x20, 0x41, 0x70, 0xFE] {
            assert!(is_activity_key(vk));
        }
    }
}
