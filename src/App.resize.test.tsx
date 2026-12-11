import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { currentMonitor, getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import { compactWindowSize } from "./preferences";
import { DOCK_MODES } from "./types/agent";
import { createCat } from "./demo/scenarios";
import App from "./App";
import { soundEngine } from "./audio/soundEngine";
import { useInteractiveRegions } from "./hooks/useInteractiveRegions";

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
vi.mock("@tauri-apps/api/core", () => ({ isTauri: vi.fn(() => true), invoke: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn().mockResolvedValue(() => {}) }));
vi.mock("@tauri-apps/api/window", () => ({ currentMonitor: vi.fn(), getCurrentWindow: vi.fn() }));
vi.mock("./hooks/useLiveSessions", () => ({ useLiveSessions: () => ({ sessions: hooks.sessions, error: "" }) }));
vi.mock("./hooks/useInteractiveRegions", () => ({ useInteractiveRegions: vi.fn() }));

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
function stage(tree: ReturnType<typeof App>) { return tree.props.children[0].props.children[1].props; }
function emit(event: string, payload: unknown) {
  const callback = vi.mocked(listen).mock.calls.filter(([name]) => name === event).at(-1)![1];
  callback({ payload } as never);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(isTauri).mockReturnValue(true);
  hooks.sessions = [];
  vi.mocked(currentMonitor).mockResolvedValue(null);
  surface = new EventTarget();
  const windowEvents = new EventTarget();
  vi.stubGlobal("window", Object.assign(windowEvents, { setTimeout, clearTimeout, setInterval, clearInterval }));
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
  vi.clearAllMocks(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers();
});

describe("steady scale controls", () => {
  it("passes layout, waiting-session and toast changes to interactive region measurement", () => {
    let tree = openSettings();
    expect(useInteractiveRegions).toHaveBeenLastCalledWith(tree.props.ref, "free", [1, 1, true, false, false, '[["bosscat-idle",false]]']);
    hooks.sessions = [createCat("approval", "codex", "waiting").session];
    tree = render();
    settings(tree).onNotify("Updated");
    tree = render();
    expect(useInteractiveRegions).toHaveBeenLastCalledWith(tree.props.ref, "free", [1, 1, true, false, true, '[["approval",true]]']);
  });
  it.each(DOCK_MODES.filter((dock) => dock !== "free"))("snaps %s immediately and opens Settings inward", (dock) => {
    let tree = openSettings();
    vi.mocked(invoke).mockClear();
    settings(tree).onDock(dock);
    tree = render();
    const compact = compactWindowSize(1, 1, dock);
    const side = dock === "left" || dock === "right";
    expect(tree.props.className).toContain(`dock-${dock}`);
    expect(invoke).toHaveBeenCalledWith("snap_window_to_edge", { dock, width: side ? compact.width + 372 : Math.max(360, compact.width), height: compact.height });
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
    expect(invoke).toHaveBeenLastCalledWith("snap_window_to_edge", { dock: "free", width: 360, height: 374 });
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
    expect(invoke).toHaveBeenCalledWith("snap_window_to_edge", { dock: "right", width: compact.width + 372, height: compact.height });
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
    hooks.sessions = [createCat("first", "dsh").session, createCat("second", "codex").session];
    let tree = openSettings();
    settings(tree).onSelect("second"); tree = render();
    settings(tree).onToggleHidden("codex"); tree = render();
    expect(settings(tree).activeId).toBe("first");
    expect(settings(tree).cats.map((cat: any) => cat.session.id)).toEqual(["first"]);
    expect(settings(tree).knownAgents.codex.hidden).toBe(true);
    expect(settings(tree).onlineAgentKeys).toEqual(["dsh", "codex"]);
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
    expect(invoke).toHaveBeenCalledExactlyOnceWith("set_window_size", { width: 360, height: 229 });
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
    expect(invoke).toHaveBeenCalledExactlyOnceWith("set_window_size", { width: 360, height: 229 });
  });
  it("targets the second live cat from Settings and persists its provider character", () => {
    hooks.sessions = [createCat("first", "dsh").session, createCat("second", "codex").session];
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

describe("companion interactions and desktop preferences", () => {
  it.each(["resting", "standby"])("follows keys on a %s idle pet, renews the timeout, and leaves live data intact", (kind) => {
    if (kind === "standby") hooks.sessions = [createCat("standby", "codex", "idle").session];
    const original = JSON.stringify(hooks.sessions);
    let tree = render();
    expect(invoke).toHaveBeenCalledWith("set_follow_keyboard", { enabled: true });
    emit("user-typing-pulse", { intensity: 0.85, timestamp: Date.now() });
    tree = render();
    expect(stage(tree).cats[0].session).toMatchObject({ state: "coding", intensity: 0.85 });
    expect(JSON.stringify(hooks.sessions)).toBe(original);
    tree = openSettings();
    expect(settings(tree).cats[0].session.state).toBe("idle");
    vi.advanceTimersByTime(1300); render();
    emit("user-typing-pulse", { intensity: 2, timestamp: Date.now() });
    tree = render();
    expect(stage(tree).cats[0].session.intensity).toBe(1);
    vi.advanceTimersByTime(1399); tree = render(); expect(stage(tree).cats[0].session.state).toBe("coding");
    vi.advanceTimersByTime(1); tree = render(); expect(stage(tree).cats[0].session.state).toBe("idle");
    expect(JSON.stringify(hooks.sessions)).toBe(original);
    expect(vi.mocked(invoke).mock.calls.some(([command]) => /stats|report/.test(command))).toBe(false);
  });
  it.each(["coding", "thinking", "tool", "waiting", "error", "done"] as const)("never overrides real AI %s with user typing", (state) => {
    hooks.sessions = [createCat("active", "codex", state, 0.2).session, createCat("standby", "claude", "idle").session];
    render();
    emit("user-typing-pulse", { intensity: 0.95, timestamp: Date.now() });
    const tree = render();
    expect(stage(tree).cats[0].session).toBe(hooks.sessions[0]);
    expect(stage(tree).cats[0].session).toMatchObject({ state, intensity: 0.2 });
    expect(stage(tree).cats[1].session.state).toBe("coding");
    vi.advanceTimersByTime(1400);
    expect(stage(render()).cats[0].session.state).toBe(state);
  });
  it("honors saved keyboard/banter preferences and their exact IPC toggles", () => {
    vi.stubGlobal("localStorage", { getItem: (key: string) => ["bosscat.followKeyboard", "bosscat.banter"].includes(key) ? "false" : null, setItem: vi.fn() });
    let tree = openSettings();
    expect(settings(tree).followKeyboard).toBe(false); expect(settings(tree).banterEnabled).toBe(false);
    expect(invoke).toHaveBeenCalledWith("set_follow_keyboard", { enabled: false });
    emit("user-typing-pulse", { intensity: 1, timestamp: Date.now() });
    expect(stage(render()).cats[0].session.state).toBe("idle");
    settings(tree).onFollowKeyboard(); settings(tree).onBanter(); tree = render();
    expect(invoke).toHaveBeenCalledWith("set_follow_keyboard", { enabled: true });
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.followKeyboard", "true");
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.banter", "true");
    expect(stage(tree).cats[0].session.state).toBe("coding");
    settings(tree).onFollowKeyboard(); tree = render();
    expect(stage(tree).cats[0].session.state).toBe("idle");
    emit("user-typing-pulse", { intensity: NaN, timestamp: 0 });
    expect(stage(render()).cats[0].session.state).toBe("idle");
  });
  it("pets immediately, protects the pet bubble from banter, and clears it after 2.6 seconds", () => {
    const pet = vi.spyOn(soundEngine, "pet");
    let tree = render();
    stage(tree).onPet(stage(tree).cats[0].session);
    tree = render();
    const reaction = stage(tree).reactions["bosscat-idle"];
    expect(reaction).toMatchObject({ pet: true, pettedUntil: Date.now() + 1800, until: Date.now() + 2600, text: expect.any(String) });
    expect(pet).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1801); tree = render();
    expect(stage(tree).reactions["bosscat-idle"].text).toBe(reaction.text);
    vi.advanceTimersByTime(799); tree = render();
    expect(stage(tree).reactions["bosscat-idle"]).toBeUndefined();
  });
  it("shows tasteful periodic/state banter, expires it, and still allows petting when banter is muted", () => {
    let tree = render();
    expect(stage(tree).reactions).toEqual({});
    vi.advanceTimersByTime(24000); tree = render();
    expect(stage(tree).reactions["bosscat-idle"].until).toBe(Date.now() + 4200);
    vi.advanceTimersByTime(4200); tree = render();
    expect(stage(tree).reactions).toEqual({});
    hooks.sessions = [createCat("active", "codex", "coding").session];
    tree = render(); tree = render();
    expect(stage(tree).reactions.active.text).not.toBe("");
    const until = stage(tree).reactions.active.until;
    hooks.sessions = [{ ...hooks.sessions[0], state: "error" }]; tree = render(); tree = render();
    expect(stage(tree).reactions.active.until).toBe(until);
    tree = openSettings(); settings(tree).onBanter(); tree = render(); tree = render();
    expect(stage(tree).reactions).toEqual({});
    stage(tree).onPet(stage(tree).cats[0].session); tree = render();
    expect(stage(tree).reactions.active.pet).toBe(true);
  });
  it("loads OS preferences and uses backend-returned autostart and ghost values", async () => {
    vi.mocked(invoke).mockImplementation(async (command, args: any) => {
      if (command === "get_detected_agents") return [];
      if (command === "get_autostart") return true;
      if (command === "get_ghost_mode") return false;
      if (command === "set_autostart" || command === "set_ghost_mode") return args.enabled;
    });
    let tree = openSettings(); await Promise.resolve(); tree = render();
    expect(settings(tree).autostart).toBe(true); expect(settings(tree).ghostMode).toBe(false);
    settings(tree).onAutostart(); await Promise.resolve(); tree = render();
    expect(invoke).toHaveBeenCalledWith("set_autostart", { enabled: false });
    expect(settings(tree).autostart).toBe(false);
    settings(tree).onGhostMode(); await Promise.resolve(); tree = render();
    expect(invoke).toHaveBeenCalledWith("set_ghost_mode", { enabled: true });
    expect(tree.props.children[1]).toBe(false);
    expect(tree.props.children[3].props.children).toBe("Ghost mode on · disable from system tray");
    emit("ghost-mode-changed", false); tree = openSettings();
    expect(settings(tree).ghostMode).toBe(false);
  });
  it("keeps a tray change newer than a delayed startup ghost query", async () => {
    let finish = (_enabled: boolean) => {};
    vi.mocked(invoke).mockImplementation(async (command) => {
      if (command === "get_detected_agents") return [];
      if (command === "get_ghost_mode") return new Promise<boolean>((resolve) => { finish = resolve; });
      return false;
    });
    let tree = openSettings();
    emit("ghost-mode-changed", true); render();
    finish(false); await Promise.resolve(); await Promise.resolve();
    tree = openSettings();
    expect(settings(tree).ghostMode).toBe(true);
  });
  it.each(["autostart", "ghost_mode"] as const)("keeps a new %s toggle newer than a delayed startup query", async (preference) => {
    let finish = (_enabled: boolean) => {};
    vi.mocked(invoke).mockImplementation(async (command, args: any) => {
      if (command === "get_detected_agents") return [];
      if (command === `get_${preference}`) return new Promise<boolean>((resolve) => { finish = resolve; });
      if (command === `set_${preference}`) return args.enabled;
      return false;
    });
    let tree = openSettings();
    settings(tree)[preference === "autostart" ? "onAutostart" : "onGhostMode"]();
    await Promise.resolve(); render();
    finish(false); await Promise.resolve(); await Promise.resolve();
    tree = preference === "ghost_mode" ? openSettings() : render();
    expect(settings(tree)[preference === "autostart" ? "autostart" : "ghostMode"]).toBe(true);
  });
  it("reports IPC failures without claiming OS preferences changed", async () => {
    vi.mocked(invoke).mockImplementation(async (command) => {
      if (command === "get_detected_agents") return [];
      if (command === "set_autostart" || command === "set_ghost_mode") throw new Error("denied");
      return false;
    });
    let tree = openSettings(); await Promise.resolve(); tree = render();
    settings(tree).onAutostart(); await Promise.resolve(); tree = render();
    expect(settings(tree).autostart).toBe(false);
    expect(settings(tree).windowBusy).toBe(false);
    expect(tree.props.children[3].props.children).toContain("denied");
    settings(tree).onGhostMode(); await Promise.resolve(); tree = render();
    expect(settings(tree).ghostMode).toBe(false);
    expect(settings(tree).windowBusy).toBe(false);
  });
  it("cleans each late-resolving keyboard and ghost subscription exactly once", async () => {
    const releases: (() => void)[] = [];
    const cleanups = [vi.fn(), vi.fn()];
    vi.mocked(listen).mockImplementation((event) => {
      const index = ["user-typing-pulse", "ghost-mode-changed"].indexOf(event);
      if (index < 0) return Promise.resolve(() => {});
      return new Promise((resolve) => releases.push(() => resolve(cleanups[index])));
    });
    render();
    hooks.slots.forEach((slot) => slot?.cleanup?.());
    hooks.slots = [];
    releases.forEach((release) => release());
    await Promise.resolve(); await Promise.resolve();
    cleanups.forEach((cleanup) => expect(cleanup).toHaveBeenCalledOnce());
    vi.mocked(listen).mockResolvedValue(() => {});
  });
  it.each(["settings", "report"])("closes the %s panel on a tray ghost event and shows the recovery toast", async (panel) => {
    let tree = render(); await Promise.resolve();
    tree.props.children[0].props.children[0].props.children[panel === "settings" ? 0 : 1].props.onClick();
    tree = render();
    emit("ghost-mode-changed", true); tree = render();
    expect(tree.props.children[1]).toBe(false); expect(tree.props.children[2]).toBe(false);
    expect(tree.props.children[3].props.children).toBe("Ghost mode on · disable from system tray");
    tree = openSettings(); expect(settings(tree).ghostMode).toBe(true);
  });
  it("keeps desktop IPC guarded in a browser preview", () => {
    vi.mocked(isTauri).mockReturnValue(false);
    const tree = openSettings();
    settings(tree).onAutostart(); settings(tree).onGhostMode(); settings(tree).onFollowKeyboard(); render();
    expect(invoke).not.toHaveBeenCalled(); expect(listen).not.toHaveBeenCalled();
  });
});
