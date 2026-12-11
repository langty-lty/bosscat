import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Minimal hook host for this node-only suite: preserve hook slots, effect
// dependencies and cleanup across explicit renders, without a DOM dependency.
const host = vi.hoisted(() => ({
  slots: [] as any[], cursor: 0, pending: [] as (() => void)[], cleanups: new Map<number, () => void>(), updates: 0,
}));
vi.mock("react", () => ({
  useState: (initial: any) => {
    const index = host.cursor++;
    if (!(index in host.slots)) host.slots[index] = typeof initial === "function" ? initial() : initial;
    return [host.slots[index], (next: any) => { host.updates++; host.slots[index] = typeof next === "function" ? next(host.slots[index]) : next; }];
  },
  useRef: (initial: any) => {
    const index = host.cursor++;
    return host.slots[index] ??= { current: initial };
  },
  useEffect: (effect: () => void | (() => void), deps: unknown[]) => {
    const index = host.cursor++;
    const previous = host.slots[index] as unknown[] | undefined;
    if (!previous || deps.some((dep, i) => !Object.is(dep, previous[i]))) {
      host.slots[index] = deps;
      host.pending.push(() => {
        host.cleanups.get(index)?.(); host.cleanups.delete(index);
        const cleanup = effect();
        if (cleanup) host.cleanups.set(index, cleanup);
      });
    }
  },
}));
function unmount() { for (const cleanup of host.cleanups.values()) cleanup(); host.cleanups.clear(); }
beforeEach(() => {
  host.slots = []; host.cursor = 0; host.pending = []; host.updates = 0;
  vi.useFakeTimers(); vi.setSystemTime(1_000_000);
});
afterEach(() => { unmount(); vi.useRealTimers(); vi.clearAllMocks(); });
import { formatPomodoroRemaining, POMODORO_PRESETS, usePomodoro } from "./usePomodoro";
function render(onComplete?: (minutes: number) => void) {
  host.cursor = 0;
  const result = usePomodoro(onComplete);
  host.pending.splice(0).forEach((effect) => effect());
  return result;
}

describe("pomodoro formatting", () => {
  it.each([[25 * 60_000, "25:00"], [249000, "04:09"], [248001, "04:09"], [1, "00:01"], [0, "00:00"], [-500, "00:00"], [NaN, "00:00"], [Infinity, "00:00"]])("formats %s ms", (remaining, expected) => {
    expect(formatPomodoroRemaining(Number(remaining))).toBe(expected);
  });
});

describe("focus timer", () => {
  it("starts idle at 25 minutes without allocating a timer", () => {
    expect(POMODORO_PRESETS).toEqual([25, 45]);
    expect(render()).toMatchObject({ running: false, paused: false, minutes: 25, remainingMs: 1500000, formatted: "25:00", progress: 0 });
    expect(vi.getTimerCount()).toBe(0);
  });
  it.each(POMODORO_PRESETS)("starts and completes %s minutes exactly once", (minutes) => {
    const complete = vi.fn(); render(complete).start(minutes);
    expect(render(complete)).toMatchObject({ running: true, paused: false, minutes, formatted: `${minutes}:00`, progress: 0 });
    vi.advanceTimersByTime(minutes * 60_000 - 1000);
    expect(render(complete).formatted).toBe("00:01"); expect(complete).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(complete).toHaveBeenCalledExactlyOnceWith(minutes);
    expect(render(complete)).toMatchObject({ running: false, paused: false, remainingMs: 0, formatted: "00:00", progress: 1 });
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(60_000); expect(complete).toHaveBeenCalledOnce();
  });
  it("defaults start() to the current selected duration", () => {
    render().start(45); render().reset(); render().start();
    expect(render()).toMatchObject({ minutes: 45, remainingMs: 2700000 });
  });
  it("pauses with subsecond precision and resumes without counting paused time", () => {
    render().start(); render(); vi.advanceTimersByTime(12_345);
    render().togglePause();
    const paused = render();
    expect(paused).toMatchObject({ running: true, paused: true, remainingMs: 1500000 - 12345 });
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(600_000);
    expect(render().remainingMs).toBe(paused.remainingMs);
    render().togglePause(); render(); vi.advanceTimersByTime(2000);
    expect(render().remainingMs).toBe(paused.remainingMs - 2000);
  });
  it("finishes at the exact subsecond deadline after resuming", () => {
    const complete = vi.fn(); render(complete).start(); render(complete);
    vi.advanceTimersByTime(12_345); render(complete).togglePause(); render(complete);
    vi.advanceTimersByTime(7000); render(complete).togglePause(); render(complete);
    vi.advanceTimersByTime(1500000 - 12345 - 1); expect(complete).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1); expect(complete).toHaveBeenCalledExactlyOnceWith(25);
    expect(render(complete).remainingMs).toBe(0);
  });
  it("uses the real deadline after a suspended or delayed interval", () => {
    render().start(); render();
    vi.setSystemTime(Date.now() + 80_000); vi.advanceTimersByTime(1000);
    expect(render()).toMatchObject({ remainingMs: 1500000 - 81000, formatted: "23:39" });
  });
  it("completes once after a background jump beyond its deadline", () => {
    const complete = vi.fn(); render(complete).start(); render(complete);
    vi.setSystemTime(Date.now() + 26 * 60_000); vi.advanceTimersByTime(1000);
    expect(complete).toHaveBeenCalledExactlyOnceWith(25);
    vi.advanceTimersByTime(5000); expect(complete).toHaveBeenCalledOnce();
    expect(render(complete).remainingMs).toBe(0);
  });
  it.each([false, true])("resets a timer when paused=%s", (pause) => {
    const complete = vi.fn(); render(complete).start(45); render(complete); vi.advanceTimersByTime(60_000);
    if (pause) { render(complete).togglePause(); render(complete); }
    render(complete).reset();
    expect(render(complete)).toMatchObject({ running: false, paused: false, minutes: 45, remainingMs: 2700000, progress: 0 });
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(45 * 60_000); expect(complete).not.toHaveBeenCalled();
  });
  it("ignores pause while idle or after completion", () => {
    render().togglePause(); expect(render().paused).toBe(false);
    render().start(); render(); vi.advanceTimersByTime(25 * 60_000); render().togglePause();
    expect(render()).toMatchObject({ running: false, paused: false, remainingMs: 0 });
  });
  it("restarts an active timer without retaining the earlier deadline", () => {
    const complete = vi.fn(); render(complete).start(); render(complete); vi.advanceTimersByTime(24 * 60_000);
    render(complete).start(45); render(complete); vi.advanceTimersByTime(60_000);
    expect(render(complete).formatted).toBe("44:00"); expect(complete).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);
  });
  it("uses the latest completion callback", () => {
    const old = vi.fn(), latest = vi.fn(); render(old).start(); render(latest);
    vi.advanceTimersByTime(25 * 60_000);
    expect(old).not.toHaveBeenCalled(); expect(latest).toHaveBeenCalledExactlyOnceWith(25);
  });
  it("handles expiry reached before pausing without a duplicate completion", () => {
    const complete = vi.fn(); render(complete).start(); render(complete);
    vi.setSystemTime(Date.now() + 25 * 60_000); render(complete).togglePause();
    expect(render(complete)).toMatchObject({ running: false, paused: false, remainingMs: 0 });
    expect(complete).toHaveBeenCalledExactlyOnceWith(25);
  });
  it("clears its interval on unmount", () => {
    const complete = vi.fn(); render(complete).start(); render(complete);
    unmount(); const updates = host.updates;
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(45 * 60_000);
    expect(host.updates).toBe(updates); expect(complete).not.toHaveBeenCalled();
  });
});
