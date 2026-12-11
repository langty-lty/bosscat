import { useEffect, useRef, useState } from "react";

export const POMODORO_PRESETS = [25, 45] as const;
export type PomodoroMinutes = typeof POMODORO_PRESETS[number];

export function formatPomodoroRemaining(remainingMs: number): string {
  const seconds = Number.isFinite(remainingMs) ? Math.ceil(Math.max(0, remainingMs) / 1000) : 0;
  return `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}

interface TimerState {
  running: boolean;
  paused: boolean;
  minutes: PomodoroMinutes;
  remainingMs: number;
  endAtMs: number | null;
}

export function usePomodoro(onComplete?: (minutes: number) => void) {
  const timer = useRef<TimerState>({ running: false, paused: false, minutes: 25, remainingMs: 25 * 60_000, endAtMs: null });
  const [snapshot, setSnapshot] = useState<TimerState>(() => ({ ...timer.current }));
  const complete = useRef(onComplete);
  complete.current = onComplete;
  const publish = () => setSnapshot({ ...timer.current });
  const tick = () => {
    const current = timer.current;
    if (!current.running || current.paused || current.endAtMs === null) return;
    current.remainingMs = Math.max(0, current.endAtMs - Date.now());
    const finished = current.remainingMs <= 0;
    if (finished) { current.running = false; current.paused = false; current.endAtMs = null; }
    publish();
    if (finished) complete.current?.(current.minutes);
  };

  useEffect(() => {
    if (!snapshot.running || snapshot.paused) return;
    let timeout: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const current = timer.current;
      if (!current.running || current.paused || current.endAtMs === null) return;
      timeout = setTimeout(() => { tick(); schedule(); }, Math.min(1000, Math.max(0, current.endAtMs - Date.now())));
    };
    // The final tick can be shorter than a second after a subsecond pause.
    schedule();
    return () => clearTimeout(timeout);
  }, [snapshot.running, snapshot.paused, snapshot.endAtMs]);

  const start = (minutes: PomodoroMinutes = timer.current.minutes) => {
    const duration = minutes * 60_000;
    timer.current = { running: true, paused: false, minutes, remainingMs: duration, endAtMs: Date.now() + duration };
    publish();
  };
  const togglePause = () => {
    const current = timer.current;
    if (!current.running) return;
    if (!current.paused) {
      tick();
      if (!current.running) return;
      current.paused = true;
      current.endAtMs = null;
    } else {
      current.paused = false;
      current.endAtMs = Date.now() + current.remainingMs;
    }
    publish();
  };
  const reset = () => {
    timer.current = { running: false, paused: false, minutes: timer.current.minutes, remainingMs: timer.current.minutes * 60_000, endAtMs: null };
    publish();
  };
  return {
    running: snapshot.running, paused: snapshot.paused, minutes: snapshot.minutes, remainingMs: snapshot.remainingMs,
    formatted: formatPomodoroRemaining(snapshot.remainingMs), progress: Math.max(0, Math.min(1, 1 - snapshot.remainingMs / (snapshot.minutes * 60_000))),
    start, togglePause, reset,
  };
}
