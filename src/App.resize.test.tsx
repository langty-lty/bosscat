import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { currentMonitor, getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import { compactWindowSize } from "./preferences";
import { DOCK_MODES } from "./types/agent";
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
function moveWindow() {
  vi.mocked(listen).mock.calls.filter(([event]) => event === "tauri://move").at(-1)![1]({} as never);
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
  it.each(DOCK_MODES.filter((dock) => dock !== "free"))("snaps %s immediately and opens Settings inward", (dock) => {
    let tree = openSettings();
    vi.mocked(invoke).mockClear();
    settings(tree).onDock(dock);
    tree = render();
    const compact = compactWindowSize(1, 1, dock);
    const side = dock === "left" || dock === "right";
    expect(tree.props.className).toContain(`dock-${dock}`);
    expect(invoke).toHaveBeenCalledWith("snap_window_to_edge", { dock, width: side ? compact.width + 432 : Math.max(420, compact.width), height: compact.height });
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.dock", dock);
    settings(tree).onClose(); render();
    expect(invoke).toHaveBeenLastCalledWith("set_window_size", { ...compact, dock });
  });
  it("reapplies a selected edge and detaches with the Free command", () => {
    let tree = openSettings();
    settings(tree).onDock("right"); tree = render();
    vi.mocked(invoke).mockClear();
    settings(tree).onDock("right");
    expect(invoke).toHaveBeenCalledExactlyOnceWith("snap_window_to_edge", expect.objectContaining({ dock: "right" }));
    settings(tree).onDock("free"); tree = render();
    expect(invoke).toHaveBeenLastCalledWith("snap_window_to_edge", { dock: "free", width: 420, height: 374 });
    expect(settings(tree).dock).toBe("free");
  });
  it("debounces magnetic dragging, ignores programmatic moves, and snaps with Settings open", async () => {
    vi.mocked(invoke).mockImplementation(async (command) => command === "detect_dock_edge" ? "right" : undefined);
    let tree = render();
    await Promise.resolve();
    moveWindow(); vi.advanceTimersByTime(180);
    expect(invoke).not.toHaveBeenCalledWith("detect_dock_edge");
    vi.advanceTimersByTime(650); moveWindow(); vi.advanceTimersByTime(100); moveWindow(); vi.advanceTimersByTime(179);
    expect(invoke).not.toHaveBeenCalledWith("detect_dock_edge");
    vi.advanceTimersByTime(1); await Promise.resolve(); tree = render();
    expect(tree.props.className).toContain("dock-right");
    expect(invoke).toHaveBeenCalledWith("snap_window_to_edge", expect.objectContaining({ dock: "right" }));
    tree = openSettings(); vi.mocked(invoke).mockClear(); vi.advanceTimersByTime(900); moveWindow(); vi.advanceTimersByTime(180);
    await Promise.resolve();
    expect(invoke).toHaveBeenCalledWith("detect_dock_edge");
    const compact = compactWindowSize(1, 1, "right");
    expect(invoke).toHaveBeenCalledWith("snap_window_to_edge", { dock: "right", width: compact.width + 432, height: compact.height });
  });
  it("pulls an already right-docked window flush again after moving it off the edge", async () => {
    vi.mocked(invoke).mockImplementation(async (command) => command === "detect_dock_edge" ? "right" : undefined);
    let tree = openSettings();
    settings(tree).onDock("right"); tree = render();
    settings(tree).onClose(); render();
    await Promise.resolve();
    vi.advanceTimersByTime(900); vi.mocked(invoke).mockClear();
    moveWindow(); vi.advanceTimersByTime(180); await Promise.resolve();
    expect(invoke).toHaveBeenCalledWith("snap_window_to_edge", { ...compactWindowSize(1, 1, "right"), dock: "right" });
    vi.mocked(invoke).mockClear();
    moveWindow(); vi.advanceTimersByTime(180);
    expect(invoke).not.toHaveBeenCalled();
  });
  it.each(["shell", "cat"])("settles the %s drag immediately on release", async (surface) => {
    let release = () => {};
    const startDragging = vi.fn(() => new Promise<void>((resolve) => { release = resolve; }));
    vi.mocked(getCurrentWindow).mockReturnValue({ startDragging } as unknown as ReturnType<typeof getCurrentWindow>);
    vi.mocked(invoke).mockImplementation(async (command) => command === "detect_dock_edge" ? "right" : undefined);
    let tree = render(); await Promise.resolve(); vi.advanceTimersByTime(900);
    const desk = tree.props.children[0];
    if (surface === "shell") desk.props.onPointerDown({ button: 0, target: { closest: () => null } });
    else {
      // CatDeskCanvas calls this forwarded callback when its native drag resolves.
      void startDragging().then(desk.props.children[1].props.onDragEnd);
      expect(desk.props.children[1].props.onDragEnd).toEqual(expect.any(Function));
    }
    expect(invoke).not.toHaveBeenCalledWith("detect_dock_edge");
    release(); await Promise.resolve(); await Promise.resolve(); tree = render();
    expect(invoke).toHaveBeenCalledWith("detect_dock_edge");
    expect(tree.props.className).toContain("dock-right");
    expect(invoke).toHaveBeenCalledWith("snap_window_to_edge", expect.objectContaining({ dock: "right" }));
  });
  it.each(["slider", "wheel", "report"])("skips magnetic dragging during %s interaction", async (interaction) => {
    let tree = openSettings();
    await Promise.resolve(); vi.advanceTimersByTime(900);
    if (interaction === "slider") { settings(tree).onScaleDragStart(); tree = render(); }
    if (interaction === "wheel") {
      surface.dispatchEvent(Object.assign(new Event("wheel", { cancelable: true }), { ctrlKey: true, deltaY: 10, deltaMode: 0 }));
      tree = render();
    }
    if (interaction === "report") { tree.props.children[0].props.children[0].props.children[1].props.onClick(); tree = render(); }
    vi.mocked(invoke).mockClear();
    await tree.props.children[0].props.children[1].props.onDragEnd();
    expect(invoke).not.toHaveBeenCalledWith("detect_dock_edge");
  });
  it("registers installed tools at startup and remembers a live AI across new sessions", async () => {
    vi.mocked(invoke).mockImplementation(async (command) => command === "get_detected_agents" ? [{ key: "dsh", name: "DSH" }, { key: "workbuddy", name: "WorkBuddy" }] : undefined);
    let tree = openSettings();
    await Promise.resolve();
    tree = render();
    expect(settings(tree).knownAgents.dsh.character).toBe("whale");
    expect(settings(tree).knownAgents.workbuddy.character).toBe("overtime-cat");
    expect(invoke).toHaveBeenCalledWith("get_detected_agents");
    hooks.sessions = [createCat("dsh-today", "dsh").session];
    tree = render();
    settings(tree).onSelect("dsh-today");
    tree = render();
    settings(tree).onCharacter("lobster");
    tree = render();
    settings(tree).onSkin("sakura");
    tree = render();
    const saved = settings(tree).knownAgents;
    expect(saved.dsh).toMatchObject({ character: "lobster", skin: "sakura" });
    hooks.sessions = [];
    render();
    hooks.sessions = [createCat("dsh-tomorrow", "dsh").session];
    tree = render();
    expect(tree.props.children[0].props.children[1].props.cats[0]).toMatchObject({ character: "lobster", skin: "sakura" });
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.knownAgents", expect.stringContaining('"skin":"sakura"'));
    settings(tree).onKnownAgents({ ...saved, dsh: { ...saved.dsh, character: "whale", skin: "calico" } });
    tree = render();
    expect(tree.props.children[0].props.children[1].props.cats[0]).toMatchObject({ character: "whale", skin: "calico" });
  });
  it("uses the logical monitor work area for rendering while preserving the saved preference", async () => {
    hooks.sessions = [1, 2, 3, 4].map((id) => createCat(String(id)).session);
    vi.mocked(currentMonitor).mockResolvedValue({ workArea: { size: { width: 1920, height: 1080 } }, scaleFactor: 1.5 } as Awaited<ReturnType<typeof currentMonitor>>);
    let tree = openSettings();
    settings(tree).onScale(1.6);
    tree = render();
    await Promise.resolve();
    tree = render();
    expect(settings(tree).scale).toBe(1.6);
    expect(tree.props.children[0].props.children[1].props.scale).toBe(307 / 300);
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.scale", "1.6");
    expect(vi.mocked(invoke).mock.lastCall?.[1]).toMatchObject({ width: 1280 });
  });
  it.each(["en", "zh-CN"] as const)("hides the selected AI, keeps it online in Settings, and restores it in %s", (language) => {
    vi.stubGlobal("navigator", { language });
    hooks.sessions = [createCat("first", "t3").session, createCat("second", "codex").session];
    let tree = openSettings();
    settings(tree).onSelect("second"); tree = render();
    settings(tree).onToggleHidden("codex"); tree = render();
    expect(settings(tree).activeId).toBe("first");
    expect(settings(tree).cats.map((cat: any) => cat.session.id)).toEqual(["first"]);
    expect(settings(tree).knownAgents.codex.hidden).toBe(true);
    expect(settings(tree).onlineAgentKeys).toEqual(["t3", "codex"]);
    expect(tree.props.children[3].props.children).toBe(language === "zh-CN" ? "已隐藏 Codex，可在设置中恢复" : "Hidden Codex. Restore it in Settings.");
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.knownAgents", expect.stringContaining('"hidden":true'));
    hooks.sessions = [hooks.sessions[0], { ...hooks.sessions[1], id: "new-codex-session" }];
    tree = render(); tree = render();
    expect(settings(tree).knownAgents.codex.hidden).toBe(true);
    expect(settings(tree).cats).toHaveLength(1);
    settings(tree).onToggleHidden("codex"); tree = render();
    expect(settings(tree).cats.map((cat: any) => cat.session.id)).toEqual(["first", "new-codex-session"]);
    expect(settings(tree).activeId).toBe("first");
    expect(settings(tree).knownAgents.codex.hidden).toBe(false);
    expect(tree.props.children[3].props.children).toBe(language === "zh-CN" ? "已恢复显示 Codex" : "Codex is visible again");
  });
  it("keeps the resting desk and recovery hint when the last visible AI is hidden", () => {
    hooks.sessions = [createCat("only", "codex").session];
    let tree = openSettings();
    settings(tree).onToggleHidden("codex"); tree = render();
    expect(settings(tree).activeId).toBe("bosscat-idle");
    expect(settings(tree).cats).toHaveLength(1);
    expect(tree.props.children[0].props.children[1].props.idleDetail).toBe("1 hidden · restore in Settings");
    expect(settings(tree).knownAgents.codex.hidden).toBe(true);
    settings(tree).onToggleHidden("codex"); tree = render();
    expect(settings(tree).activeId).toBe("only");
    expect(settings(tree).cats[0].session.id).toBe("only");
  });
  it("leaves usable drawer space on a short monitor at maximum scale", async () => {
    vi.mocked(currentMonitor).mockResolvedValue({ workArea: { size: { width: 960, height: 540 } }, scaleFactor: 1 } as Awaited<ReturnType<typeof currentMonitor>>);
    let tree = openSettings(); settings(tree).onScale(1.6); render(); await Promise.resolve(); tree = render();
    const rendered = tree.props.children[0].props.children[1].props.scale;
    expect(settings(tree).scale).toBe(1.6);
    expect(compactWindowSize(rendered, 1).height).toBeLessThanOrEqual(348);
  });
  it("grows immediately during dragging, including newly appearing desks", () => {
    let tree = openSettings();
    settings(tree).onScaleDragStart();
    tree = render();
    vi.mocked(invoke).mockClear();
    settings(tree).onScale(1.6);
    tree = render();
    expect(invoke).toHaveBeenCalledExactlyOnceWith("set_window_size", { width: 532, height: 548 });
    hooks.sessions = [1, 2, 3, 4].map((id) => createCat(String(id)).session);
    render();
    expect(vi.mocked(invoke).mock.lastCall).toEqual(["set_window_size", { width: 1972, height: 548 }]);
    window.dispatchEvent(new Event("pointerup"));
    render();
    observerCallback(); observerCallback();
    expect(invoke).toHaveBeenCalledTimes(2);
  });
  it.each(["pointerup", "mouseup", "pointercancel", "blur"])("holds smaller dimensions until global %s and deduplicates observer notifications", (event) => {
    let tree = openSettings();
    settings(tree).onScale(1.6);
    tree = render();
    settings(tree).onScaleDragStart();
    tree = render();
    vi.mocked(invoke).mockClear();
    for (const scale of [1.3, 0.8, 0.5]) {
      settings(tree).onScale(scale);
      tree = render();
      expect(invoke).not.toHaveBeenCalled();
    }
    window.dispatchEvent(new Event(event));
    render();
    expect(invoke).toHaveBeenCalledExactlyOnceWith("set_window_size", { width: 420, height: 229 });
    observerCallback(); observerCallback();
    expect(invoke).toHaveBeenCalledTimes(1);
  });
  it("settles after 400ms without pointer release and resets the idle timer on changes", () => {
    let tree = openSettings();
    settings(tree).onScaleDragStart();
    tree = render();
    settings(tree).onScale(0.8);
    tree = render();
    vi.mocked(invoke).mockClear();
    vi.advanceTimersByTime(300);
    settings(tree).onScale(0.5);
    render();
    vi.advanceTimersByTime(399); render();
    expect(invoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1); render();
    expect(invoke).toHaveBeenCalledExactlyOnceWith("set_window_size", { width: 420, height: 229 });
  });
  it("targets the second live cat from Settings and persists its provider character", () => {
    hooks.sessions = [createCat("first", "t3").session, createCat("second", "codex").session];
    let tree = openSettings();
    settings(tree).onSelect("second");
    tree = render();
    expect(settings(tree).activeId).toBe("second");
    settings(tree).onCharacter("lobster");
    tree = render();
    const stage = tree.props.children[0].props.children[1].props;
    expect(stage.cats[0].character).toBe("whale");
    expect(stage.cats[1].character).toBe("lobster");
    settings(tree).onSkin("sakura");
    tree = render();
    expect(tree.props.children[0].props.children[1].props.cats.map((cat: any) => cat.skin)).toEqual(["tuxedo", "sakura"]);
    expect(settings(tree).knownAgents.codex.character).toBe("lobster");
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.knownAgents", expect.stringContaining('"character":"lobster"'));
    stage.onOpenSettings("first");
    tree = render();
    expect(settings(tree).activeId).toBe("first");
    expect(tree.props.children[0].props.children[1].props.settingsOpen).toBe(true);
  });
  it("resizes presets and Ctrl+wheel growth immediately, holding shrink until 160ms idle", () => {
    let tree = openSettings();
    vi.mocked(invoke).mockClear();
    settings(tree).onScale(1.3);
    render();
    expect(invoke).toHaveBeenCalledTimes(1);
    vi.mocked(invoke).mockClear();
    const wheel = (deltaY: number) => surface.dispatchEvent(Object.assign(new Event("wheel", { cancelable: true }), { ctrlKey: true, deltaY, deltaMode: 0 }));
    wheel(-100); render();
    expect(invoke).toHaveBeenCalledTimes(1);
    vi.mocked(invoke).mockClear();
    wheel(100); render();
    vi.advanceTimersByTime(100);
    wheel(100); render();
    vi.advanceTimersByTime(159); render();
    expect(invoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1); render();
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});
