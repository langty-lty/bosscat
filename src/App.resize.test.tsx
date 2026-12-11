import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { currentMonitor } from "@tauri-apps/api/window";
import { createCat } from "./demo/scenarios";
import App from "./App";

// Run App's hooks without a DOM; child canvases are deliberately not mounted.
const hooks = vi.hoisted(() => ({ index: 0, slots: [] as any[], pending: [] as (() => void)[], sessions: [] as any[] }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: any) => {
    const index = hooks.index++;
    if (!(index in hooks.slots)) hooks.slots[index] = typeof initial === "function" ? initial() : initial;
    return [hooks.slots[index], (value: any) => { hooks.slots[index] = typeof value === "function" ? value(hooks.slots[index]) : value; }];
  },
  useRef: (initial: any) => hooks.slots[hooks.index++] ??= { current: initial },
  useCallback: (callback: any, deps: any[]) => {
    const index = hooks.index++;
    if (!hooks.slots[index] || deps.some((dep, i) => dep !== hooks.slots[index].deps[i])) hooks.slots[index] = { callback, deps };
    return hooks.slots[index].callback;
  },
  useEffect: (effect: () => any, deps: any[]) => {
    const index = hooks.index++;
    const previous = hooks.slots[index];
    if (!previous || deps.some((dep, i) => dep !== previous.deps[i])) {
      hooks.pending.push(() => { previous?.cleanup?.(); hooks.slots[index] = { deps, cleanup: effect() }; });
    }
  },
}));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true, invoke: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn().mockResolvedValue(() => {}) }));
vi.mock("@tauri-apps/api/window", () => ({ currentMonitor: vi.fn(), getCurrentWindow: vi.fn() }));
vi.mock("./hooks/useLiveSessions", () => ({ useLiveSessions: () => ({ sessions: hooks.sessions, error: "" }) }));

let surface: EventTarget;
let observerCallback: () => void;
const observe = vi.fn();
function render() {
  hooks.index = 0;
  const tree = App();
  tree.props.ref.current = { querySelector: () => null, querySelectorAll: (selector: string) => {
    expect(selector).toBe(".settings-panel, .boss-report");
    return [];
  } };
  tree.props.children[0].props.ref.current = surface;
  hooks.pending.splice(0).forEach((effect) => effect());
  return tree;
}
function settings(tree: ReturnType<typeof App>) {
  return tree.props.children[1].props;
}
function openSettings() {
  const tree = render();
  tree.props.children[0].props.children[0].props.children[0].props.onClick();
  return render();
}

beforeEach(() => {
  vi.useFakeTimers();
  hooks.sessions = [];
  vi.mocked(currentMonitor).mockResolvedValue(null);
  surface = new EventTarget();
  const windowEvents = new EventTarget();
  vi.stubGlobal("window", Object.assign(windowEvents, { setTimeout, clearTimeout }));
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
  vi.stubGlobal("navigator", { language: "en" });
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { observerCallback = callback; }
    observe = observe;
    disconnect() {}
  });
});
afterEach(() => {
  hooks.slots.forEach((slot) => slot?.cleanup?.());
  hooks.slots = []; hooks.pending = [];
  vi.clearAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers();
});

describe("steady scale controls", () => {
  it("uses the logical monitor work area for rendering while preserving the saved preference", async () => {
    hooks.sessions = [1, 2, 3, 4].map((id) => createCat(String(id)).session);
    vi.mocked(currentMonitor).mockResolvedValue({ workArea: { size: { width: 1920 } }, scaleFactor: 1.5 } as Awaited<ReturnType<typeof currentMonitor>>);
    let tree = openSettings();
    settings(tree).onScale(1.6);
    tree = render();
    await Promise.resolve();
    tree = render();
    expect(settings(tree).scale).toBe(1.6);
    expect(tree.props.children[0].props.children[1].props.scale).toBe(308 / 300);
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.scale", "1.6");
    expect(vi.mocked(invoke).mock.lastCall?.[1]).toMatchObject({ width: 1280 });
  });
  it.each(["pointerup", "pointercancel", "blur"])("defers window sizing until global %s and deduplicates observer notifications", (event) => {
    let tree = openSettings();
    vi.mocked(invoke).mockClear();
    settings(tree).onScaleDragStart();
    tree = render();
    for (const scale of [0.5, 0.8, 1.3, 1.6]) {
      settings(tree).onScale(scale);
      tree = render();
      expect(tree.props.children[0].props.children[1].props.scale).toBe(scale);
      expect(invoke).not.toHaveBeenCalled();
    }
    window.dispatchEvent(new Event(event));
    render();
    expect(invoke).toHaveBeenCalledExactlyOnceWith("set_window_size", { width: 528, height: 548 });
    observerCallback(); observerCallback();
    expect(invoke).toHaveBeenCalledTimes(1);
  });
  it("resizes presets immediately and waits 160ms after the last Ctrl+wheel", () => {
    const tree = openSettings();
    vi.mocked(invoke).mockClear();
    settings(tree).onScale(1.3);
    render();
    expect(invoke).toHaveBeenCalledTimes(1);
    vi.mocked(invoke).mockClear();
    const wheel = () => surface.dispatchEvent(Object.assign(new Event("wheel", { cancelable: true }), { ctrlKey: true, deltaY: -100, deltaMode: 0 }));
    wheel(); render();
    vi.advanceTimersByTime(100);
    wheel(); render();
    vi.advanceTimersByTime(159); render();
    expect(invoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1); render();
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});
