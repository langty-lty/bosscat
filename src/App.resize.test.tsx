import { readMonitorLayout, saveMonitorLayout, getMonitorKey } from "./preferences";
import { sampleTokenUsage } from "./report/bossRank";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { currentMonitor, getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import { compactWindowSize, deskCanvasSize, deskGridDimensions, removeSlotAppearance, screenFitScale, setSlotAppearance } from "./preferences";
import { DOCK_MODES } from "./types/agent";
import { createCat } from "./demo/scenarios";
import App from "./App";
import { soundEngine } from "./audio/soundEngine";
import { useQuotaHud, type ProviderQuotaBadge } from "./hooks/useQuotaHud";
import { useInteractiveRegions } from "./hooks/useInteractiveRegions";

// Run App's hooks without a DOM; child canvases are deliberately not mounted.
const hooks = vi.hoisted(() => ({ index: 0, slots: [] as any[], pending: [] as (() => void)[], sessions: [] as any[], report: null as any, badges: {} as Record<string, ProviderQuotaBadge> }));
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
vi.mock("./hooks/useQuotaHud", () => ({ useQuotaHud: vi.fn((enabled: boolean) => ({ badges: enabled ? hooks.badges : {}, report: hooks.report })) }));
vi.mock("./hooks/useInteractiveRegions", () => ({ useInteractiveRegions: vi.fn() }));

let surface: EventTarget;
let drawer: { scrollHeight: number } | null;
let observerCallback: () => void;
const observe = vi.fn();
function render() {
  hooks.index = 0;
  const tree = App();
  tree.props.ref.current = { querySelector: () => drawer, querySelectorAll: (selector: string) => {
    expect(selector).toBe(".settings-panel, .boss-report");
    return drawer ? [drawer] : [];
  } };
  tree.props.children[0].props.ref.current = surface;
  hooks.pending.splice(0).forEach((effect) => effect());
  return tree;
}
function settings(tree: ReturnType<typeof App>) {
  return tree.props.children[1].props;
}
function toolbar(tree: ReturnType<typeof App>) { return tree.props.children[0].props.children[0].props; }
function toolbarButtons(tree: ReturnType<typeof App>) {
  const children = toolbar(tree).children;
  return (Array.isArray(children) ? children : [children]).filter(Boolean);
}
function openSettings() {
  toolbarButtons(render())[0].props.onClick();
  return render();
}
function openReport(tree = openSettings()) {
  settings(tree).onOpenReport();
  return render();
}
function moveWindow() {
  vi.mocked(listen).mock.calls.filter(([event]) => event === "tauri://move").at(-1)![1]({} as never);
}
function stage(tree: ReturnType<typeof App>) { return tree.props.children[0].props.children[1].props; }
function shellPointer(overrides: Record<string, unknown> = {}) {
  return { button: 0, buttons: 1, pointerId: 1, clientX: 100, clientY: 100, target: { closest: vi.fn(() => null) }, currentTarget: { setPointerCapture: vi.fn(), releasePointerCapture: vi.fn() }, ...overrides };
}
function emit(event: string, payload: unknown) {
  const callback = vi.mocked(listen).mock.calls.filter(([name]) => name === event).at(-1)![1];
  callback({ payload } as never);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(isTauri).mockReturnValue(true);
  hooks.sessions = []; hooks.badges = {}; hooks.report = null;
  drawer = null;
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

describe("compact toolbar", () => {
  it("keeps a single settings gear that opens and closes settings in one click", () => {
    let tree = render();
    expect(toolbarButtons(tree)).toHaveLength(1);
    expect(toolbarButtons(tree)[0].props).toMatchObject({ type: "button", className: "mini-toolbar-trigger", "aria-label": "Settings", "aria-pressed": false, children: "⚙" });
    expect(tree.props.children[1]).toBe(false); expect(tree.props.children[2]).toBe(false);
    toolbarButtons(tree)[0].props.onClick(); tree = render();
    expect(settings(tree)).toBeDefined(); expect(toolbarButtons(tree)[0].props["aria-pressed"]).toBe(true);
    toolbarButtons(tree)[0].props.onClick(); tree = render();
    expect(tree.props.children[1]).toBe(false);
    expect(toolbarButtons(tree)).toHaveLength(1);
  });
  it("opens report through settings and returns directly to settings with the gear", () => {
    let tree = openReport();
    expect(tree.props.children[1]).toBe(false); expect(tree.props.children[2]).toBeTruthy();
    expect(toolbarButtons(tree)).toHaveLength(1);
    toolbarButtons(tree)[0].props.onClick(); tree = render();
    expect(tree.props.children[1]).toBeTruthy(); expect(tree.props.children[2]).toBe(false);
  });
});

describe("build reminders and release updates", () => {
  const versionInfo = { currentVersion: "0.6.1", gitSha: "b7e513b", buildUnix: 1797014500, buildId: "0.6.1-b7e513b-1797014500", repoUrl: "https://github.com/test/bosscat" };
  const currentRelease = { currentVersion: "0.6.1", latestVersion: "0.6.1", hasUpdate: false, releaseUrl: "https://github.com/test/bosscat/releases", buildId: versionInfo.buildId };
  const newerRelease = { ...currentRelease, latestVersion: "0.7.0", hasUpdate: true, releaseUrl: "https://github.com/test/bosscat/releases/tag/v0.7.0" };
  function storage(lastSeen: string | null, autoCheck = true, language = "en") {
    const stored = new Map<string, string>([["bosscat.autoCheckUpdate", String(autoCheck)], ["bosscat.lang", language]]);
    if (lastSeen !== null) stored.set("bosscat.lastSeenBuildId", lastSeen);
    vi.stubGlobal("localStorage", { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value), removeItem: (key: string) => stored.delete(key) });
    return stored;
  }
  function backend(release = currentRelease, error?: string) {
    vi.mocked(invoke).mockImplementation(async (command) => {
      if (command === "get_app_version_info") return versionInfo;
      if (command === "check_app_update") { if (error) throw Error(error); return release; }
      if (command === "get_detected_agents") return [];
      return false;
    });
  }
  async function settled() { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); return render(); }
  function badge(tree: ReturnType<typeof App>) {
    return tree.props.children[0].props.children.find((node: any) => node?.props?.className?.startsWith("desktop-update-button"));
  }
  const checks = () => vi.mocked(invoke).mock.calls.filter(([command]) => command === "check_app_update");

  it.each([null, versionInfo.buildId])("keeps first installation / unchanged build %s quiet and minimal", async (lastSeen) => {
    const stored = storage(lastSeen); backend(); render();
    const tree = await settled();
    expect(stored.get("bosscat.lastSeenBuildId")).toBe(versionInfo.buildId);
    expect(badge(tree)).toBeUndefined(); expect(tree.props.children[3]).toBe("");
    expect(checks()).toHaveLength(1);
    expect(settings(openSettings()).versionInfo).toEqual(versionInfo);
  });
  it.each(["en", "zh-CN"])("announces a changed local build once, keeps the badge after toast expiry, and acknowledges it in %s", async (language) => {
    const stored = storage("0.6.1-earlier-build", true, language); backend(); render();
    let tree = await settled();
    expect(tree.props.children[3].props.children).toBe(language === "zh-CN" ? "✨ 已更新至最新版 v0.6.1 (b7e513b)" : "✨ Updated to v0.6.1 (b7e513b)");
    expect(stored.get("bosscat.lastSeenBuildId")).toBe(versionInfo.buildId);
    expect(badge(tree).props.children).toBe("✨ v0.6.1");
    expect(badge(tree).props.className).toContain("just-updated");
    expect(vi.mocked(useInteractiveRegions).mock.lastCall?.[2]).toContain(true);
    vi.advanceTimersByTime(3800); tree = render();
    expect(tree.props.children[3]).toBe(""); expect(badge(tree)).toBeDefined();
    badge(tree).props.onClick(); tree = render();
    expect(badge(tree)).toBeUndefined(); expect(settings(tree).versionInfo).toEqual(versionInfo);
    settings(tree).onLanguage(); render(); await settled();
    expect(vi.mocked(invoke).mock.calls.filter(([command]) => command === "get_app_version_info")).toHaveLength(1);
    hooks.slots.forEach((slot) => slot?.cleanup?.()); hooks.slots = []; hooks.pending = [];
    render(); tree = await settled();
    expect(badge(tree)).toBeUndefined(); expect(tree.props.children[3]).toBe("");
  });
  it("prioritizes a newer remote release over the just-updated badge and opens its release page", async () => {
    storage("older-local-build"); backend(newerRelease); render();
    let tree = await settled();
    expect(badge(tree).props.children).toBe("↑ v0.7.0");
    expect(badge(tree).props.className).toContain("has-update");
    badge(tree).props.onClick(); await settled();
    expect(invoke).toHaveBeenCalledWith("open_update_url", { url: newerRelease.releaseUrl });
    expect(tree.props.children[1]).toBe(false);
    tree = openSettings(); expect(settings(tree).availableUpdate).toEqual(newerRelease);
    settings(tree).onOpenUpdate(); await settled();
    expect(invoke).toHaveBeenCalledWith("open_update_url", { url: newerRelease.releaseUrl });
    expect(vi.mocked(useInteractiveRegions).mock.lastCall?.[2]).toContain("0.7.0");
  });
  it.each(["en", "zh-CN"])("reports current, available and failed manual checks in %s", async (language) => {
    storage(versionInfo.buildId, false, language); backend();
    let tree = openSettings(); tree = await settled();
    expect(checks()).toHaveLength(0);
    settings(tree).onCheckUpdate(); tree = await settled();
    expect(tree.props.children[3].props.children).toBe(language === "zh-CN" ? "✓ 当前已是最新版本 v0.6.1" : "✓ Already up to date v0.6.1");
    expect(settings(tree).checkingUpdate).toBe(false);
    expect(badge(tree)).toBeUndefined();
    backend(newerRelease); settings(tree).onCheckUpdate(); tree = await settled();
    expect(tree.props.children[3].props.children).toBe(language === "zh-CN" ? "发现新版本 v0.7.0" : "New version v0.7.0 available");
    expect(badge(tree).props.children).toBe("↑ v0.7.0");
    backend(currentRelease, "offline"); settings(tree).onCheckUpdate(); tree = await settled();
    expect(tree.props.children[3].props.children).toContain(language === "zh-CN" ? "检查更新失败" : "Update check failed");
    expect(tree.props.children[3].props.children).toContain("offline");
    expect(settings(tree).checkingUpdate).toBe(false);
    expect(badge(tree).props.children).toBe("↑ v0.7.0");
  });
  it("silences automatic failures and persists the automatic-check switch", async () => {
    const stored = storage(versionInfo.buildId); backend(currentRelease, "offline"); render();
    let tree = await settled();
    expect(tree.props.children[3]).toBe(""); expect(badge(tree)).toBeUndefined(); expect(checks()).toHaveLength(1);
    tree = openSettings(); settings(tree).onAutoCheckUpdate(); tree = render();
    expect(settings(tree).autoCheckUpdate).toBe(false); expect(stored.get("bosscat.autoCheckUpdate")).toBe("false");
    backend(newerRelease); settings(tree).onAutoCheckUpdate(); render(); tree = await settled();
    expect(stored.get("bosscat.autoCheckUpdate")).toBe("true"); expect(badge(tree).props.children).toBe("↑ v0.7.0");
  });
  it("shares an in-flight automatic check and blocks repeated manual clicks", async () => {
    storage(versionInfo.buildId); backend();
    let finish = (_result: typeof currentRelease) => {};
    vi.mocked(invoke).mockImplementation((command) => {
      if (command === "check_app_update") return new Promise((resolve) => { finish = resolve; });
      return Promise.resolve(command === "get_app_version_info" ? versionInfo : command === "get_detected_agents" ? [] : false);
    });
    let tree = openSettings();
    settings(tree).onCheckUpdate(); settings(tree).onCheckUpdate(); tree = render();
    expect(settings(tree).checkingUpdate).toBe(true); expect(checks()).toHaveLength(1);
    finish(newerRelease); tree = await settled();
    expect(settings(tree).checkingUpdate).toBe(false); expect(checks()).toHaveLength(1);
    expect(tree.props.children[3].props.children).toBe("New version v0.7.0 available");
  });
  it("reports failed release-page opening without clearing the release badge", async () => {
    storage(versionInfo.buildId); backend(newerRelease); render();
    let tree = await settled();
    vi.mocked(invoke).mockRejectedValueOnce(Error("denied"));
    badge(tree).props.onClick(); tree = await settled();
    expect(tree.props.children[3].props.children).toContain("Could not open update page");
    expect(tree.props.children[3].props.children).toContain("denied"); expect(badge(tree)).toBeDefined();
  });
  it("does not run desktop update commands in browser mode", async () => {
    storage("older-build"); backend(newerRelease); vi.mocked(isTauri).mockReturnValue(false);
    let tree = openSettings(); settings(tree).onCheckUpdate(); settings(tree).onOpenUpdate(); tree = await settled();
    expect(invoke).not.toHaveBeenCalled(); expect(badge(tree)).toBeUndefined();
    expect(tree.props.children[3].props.children).toBe("Window controls are available in the desktop app.");
  });
});

describe("steady scale controls", () => {
  it("persists merging, shows the busiest session, passes raw online counts and resizes the crew", () => {
    hooks.sessions = [createCat("b", "codex", "waiting").session, createCat("a", "codex", "coding").session, createCat("dsh", "dsh").session];
    let tree = openSettings();
    expect(settings(tree).mergeSameAgent).toBe(false);
    expect(settings(tree).onlineAgentCounts).toEqual({ codex: 2, dsh: 1 });
    expect(stage(tree).cats).toHaveLength(3);
    vi.mocked(invoke).mockClear();
    settings(tree).onMergeSameAgent(true); tree = render();
    expect(stage(tree).cats.map((cat: any) => cat.session.id)).toEqual(["b", "dsh"]);
    expect(stage(tree).cats[0]).toMatchObject({ agentSlot: 1, session: { name: "Codex" } });
    expect(settings(tree).onlineAgentCounts).toEqual({ codex: 2, dsh: 1 });
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.mergeSameAgent", "true");
    expect(invoke).toHaveBeenCalledWith("set_window_size", compactWindowSize(1, 2));
    settings(tree).onMergeSameAgent(false); tree = render();
    expect(stage(tree).cats.map((cat: any) => cat.session.name)).toEqual(["Codex 2", "Codex 1", "Dsh"]);
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.mergeSameAgent", "false");
  });
  it("loads persisted merging and slot appearances and restores separate pets when disabled", () => {
    const stored = new Map<string, string>([
      ["bosscat.mergeSameAgent", "true"], ["bosscat.palette", "calico"],
      ["bosscat.knownAgents", JSON.stringify({ codex: { key: "codex", name: "Codex", character: "lobster", lastSeen: 1, slots: { "2": { character: "whale", skin: "sakura" } } } })],
    ]);
    vi.stubGlobal("localStorage", { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value), removeItem: (key: string) => stored.delete(key) });
    hooks.sessions = [createCat("b", "codex", "waiting").session, createCat("a", "codex", "coding").session];
    let tree = openSettings();
    expect(settings(tree).mergeSameAgent).toBe(true);
    expect(stage(tree).cats).toHaveLength(1);
    expect(stage(tree).cats[0]).toMatchObject({ character: "lobster", skin: "calico", session: { id: "b", name: "Codex" } });
    settings(tree).onMergeSameAgent(false); tree = render();
    expect(stage(tree).cats).toMatchObject([{ character: "whale", skin: "sakura", agentSlot: 2 }, { character: "lobster", skin: "calico", agentSlot: 1 }]);
    expect(JSON.parse(stored.get("bosscat.knownAgents")!).codex.slots["2"]).toEqual({ character: "whale", skin: "sakura" });
  });
  it("edits the selected Codex slot independently, keeps raw agent names and preserves slots across merging", () => {
    hooks.sessions = [createCat("b", "codex", "waiting").session, createCat("a", "codex", "coding").session];
    let tree = openSettings();
    settings(tree).onSelect("a"); tree = render();
    settings(tree).onCharacter("lobster"); tree = render();
    settings(tree).onSkin("calico"); tree = render();
    settings(tree).onSelect("b"); tree = render();
    settings(tree).onCharacter("whale"); tree = render();
    settings(tree).onSkin("sakura"); tree = render();
    expect(settings(tree).knownAgents.codex).toMatchObject({ name: "Codex", character: "lobster", skin: "calico", slots: { "2": { character: "whale", skin: "sakura" } } });
    expect(settings(tree).defaultSkin).toBe("tuxedo");
    expect(stage(tree).cats).toMatchObject([{ agentSlot: 2, character: "whale", skin: "sakura" }, { agentSlot: 1, character: "lobster", skin: "calico" }]);
    hooks.sessions = [...hooks.sessions].reverse(); tree = render();
    expect(settings(tree).activeId).toBe("b"); expect(settings(tree).character).toBe("whale"); expect(settings(tree).skin).toBe("sakura");
    settings(tree).onMergeSameAgent(true); tree = render();
    expect(stage(tree).cats).toHaveLength(1);
    expect(stage(tree).cats[0]).toMatchObject({ agentSlot: 1, character: "lobster", skin: "calico" });
    settings(tree).onMergeSameAgent(false); tree = render();
    expect(settings(tree).character).toBe("whale");
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.knownAgents", expect.stringContaining('"2":{"character":"whale","skin":"sakura"}'));
  });
  it("applies AI-page slot configuration immediately and resets only that slot", () => {
    hooks.sessions = [createCat("a", "codex").session, createCat("b", "codex").session];
    let tree = openSettings();
    const info = { key: "codex", name: "Codex" };
    const next = setSlotAppearance(settings(tree).knownAgents, info, 2, { character: "whale", skin: "sakura" });
    settings(tree).onKnownAgents(next); tree = render();
    expect(stage(tree).cats).toMatchObject([{ character: "milk-dragon", skin: "tuxedo" }, { character: "whale", skin: "sakura" }]);
    settings(tree).onKnownAgents(removeSlotAppearance(settings(tree).knownAgents, "codex", 2)); tree = render();
    expect(stage(tree).cats).toMatchObject([{ character: "milk-dragon", skin: "tuxedo" }, { character: "milk-dragon", skin: "tuxedo" }]);
    expect(Object.hasOwn(settings(tree).knownAgents.codex, "slots")).toBe(false);
  });
  it("keeps custom AI identities and raw names when editing and hiding numbered sessions", () => {
    hooks.sessions = ["a", "b"].map((id) => ({ ...createCat(id, "custom").session, name: "MyCI" }));
    let tree = openSettings();
    settings(tree).onSelect("b"); tree = render();
    settings(tree).onCharacter("lobster"); tree = render();
    settings(tree).onSkin("sakura"); tree = render();
    expect(Object.keys(settings(tree).knownAgents)).toEqual(["myci"]);
    expect(settings(tree).knownAgents.myci).toMatchObject({ name: "MyCI", slots: { "2": { character: "lobster", skin: "sakura" } } });
    expect(stage(tree).cats[1]).toMatchObject({ agentKey: "myci", skin: "sakura" });
    settings(tree).onToggleHidden("myci"); tree = render();
    expect(settings(tree).activeId).toBe("bosscat-idle");
    expect(stage(tree).cats[0].session.id).toBe("bosscat-idle");
    expect(settings(tree).onlineAgentCounts).toEqual({ myci: 2 });
    settings(tree).onToggleHidden("myci"); tree = render();
    expect(stage(tree).cats[1]).toMatchObject({ agentSlot: 2, skin: "sakura", character: "lobster" });
  });
  it("passes layout, waiting-session and toast changes to interactive region measurement", () => {
    let tree = openSettings();
    expect(useInteractiveRegions).toHaveBeenLastCalledWith(tree.props.ref, "free", [1, 1, true, false, false, false, '[["bosscat-idle",false]]', false, undefined, false, "single", 8, false], false);
    hooks.sessions = [createCat("approval", "codex", "waiting").session];
    tree = render();
    settings(tree).onNotify("Updated");
    tree = render();
    expect(useInteractiveRegions).toHaveBeenLastCalledWith(tree.props.ref, "free", [1, 1, true, false, false, true, '[["approval",true]]', false, undefined, false, "single", 8, false], false);
  });
  it.each(DOCK_MODES.filter((dock) => dock !== "free"))("snaps %s immediately and opens Settings inward", (dock) => {
    let tree = openSettings();
    vi.mocked(invoke).mockClear();
    settings(tree).onDock(dock);
    tree = render();
    const compact = compactWindowSize(1, 1, dock);
    const side = dock === "left" || dock === "right";
    expect(tree.props.className).toContain(`dock-${dock}`);
    expect(invoke).toHaveBeenCalledWith("snap_window_to_edge", { dock, width: side ? compact.width + 420 : Math.max(408, compact.width), height: compact.height });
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
    expect(invoke).toHaveBeenLastCalledWith("snap_window_to_edge", { dock: "free", width: 408, height: 374 });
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
    expect(invoke).toHaveBeenCalledWith("snap_window_to_edge", { dock: "right", width: compact.width + 420, height: compact.height });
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
  it.each(["shell", "cat"])("waits for macOS mouse release before settling an early-resolved %s drag away from the right edge", async (dragSurface) => {
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "bosscat.dock" ? "right" : null, setItem: vi.fn() });
    const edges = ["dragging", "dragging", "free"];
    vi.mocked(invoke).mockImplementation(async (command) => command === "detect_dock_edge" ? edges.shift() : undefined);
    const startDragging = vi.fn().mockResolvedValue(undefined);
    vi.mocked(getCurrentWindow).mockReturnValue({ startDragging } as unknown as ReturnType<typeof getCurrentWindow>);
    let tree = render(); await Promise.resolve(); vi.advanceTimersByTime(900); vi.mocked(invoke).mockClear();
    expect(tree.props.className).toContain("dock-right");
    if (dragSurface === "shell") {
      const shell = tree.props.children[0].props; const pointer = shellPointer();
      shell.onPointerDown(pointer); shell.onPointerMove({ ...pointer, clientX: 106 });
    } else {
      expect(stage(tree).onDragStart).toEqual(expect.any(Function));
      stage(tree).onDragStart(); void startDragging().then(stage(tree).onDragEnd);
    }
    await Promise.resolve(); await Promise.resolve();
    expect(edges).toEqual(["dragging", "free"]);
    for (const remaining of [["free"], []]) {
      expect(render().props.className).toContain("dock-right");
      expect(vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "snap_window_to_edge")).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(120);
      expect(edges).toEqual(remaining);
    }
    tree = render();
    expect(tree.props.className).toContain("dock-free");
    expect(invoke).not.toHaveBeenCalledWith("snap_window_to_edge", expect.objectContaining({ dock: "right" }));
    const detections = vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "detect_dock_edge").length;
    await vi.advanceTimersByTimeAsync(360);
    expect(vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "detect_dock_edge")).toHaveLength(detections);
  });
  it.each(["shell", "cat"])("lets a real %s drag override a programmatic resize cooldown and clears DOM selection", async (dragSurface) => {
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "bosscat.dock" ? "right" : null, setItem: vi.fn() });
    const removeAllRanges = vi.fn(); Object.assign(window, { getSelection: () => ({ removeAllRanges }) });
    vi.mocked(invoke).mockImplementation(async (command) => command === "detect_dock_edge" ? "free" : undefined);
    const startDragging = vi.fn().mockResolvedValue(undefined);
    vi.mocked(getCurrentWindow).mockReturnValue({ startDragging } as unknown as ReturnType<typeof getCurrentWindow>);
    let tree = render(); await Promise.resolve(); vi.mocked(invoke).mockClear();
    // No clock advance: the initial right-dock resize still has its 650ms cooldown.
    if (dragSurface === "shell") {
      const shell = tree.props.children[0].props; const pointer = shellPointer();
      shell.onPointerDown(pointer); expect(removeAllRanges).toHaveBeenCalledOnce();
      shell.onPointerMove({ ...pointer, clientX: 106 });
      expect(removeAllRanges).toHaveBeenCalledTimes(2);
    } else {
      expect(stage(tree).onDragStart).toEqual(expect.any(Function));
      stage(tree).onDragStart(); expect(removeAllRanges).toHaveBeenCalledOnce();
      void startDragging().then(stage(tree).onDragEnd);
    }
    await Promise.resolve(); await Promise.resolve(); tree = render();
    expect(invoke).toHaveBeenCalledWith("detect_dock_edge");
    expect(tree.props.className).toContain("dock-free");
    expect(invoke).not.toHaveBeenCalledWith("snap_window_to_edge", expect.objectContaining({ dock: "right" }));
  });
  it.each(["dragging", "unexpected"])("cancels the pending %s settle retry on unmount", async (edge) => {
    vi.mocked(invoke).mockImplementation(async (command) => command === "detect_dock_edge" ? edge : undefined);
    const tree = render(); await Promise.resolve(); vi.advanceTimersByTime(900);
    await stage(tree).onDragEnd();
    expect(render().props.className).toContain("dock-free");
    vi.mocked(invoke).mockClear();
    hooks.slots.forEach((slot) => slot?.cleanup?.()); hooks.slots = [];
    await vi.advanceTimersByTimeAsync(240);
    expect(invoke).not.toHaveBeenCalled();
  });
  it("replaces a pending settle retry when another user drag begins", async () => {
    vi.mocked(invoke).mockImplementation(async (command) => command === "detect_dock_edge" ? "dragging" : undefined);
    const tree = render(); await Promise.resolve(); vi.advanceTimersByTime(900);
    await stage(tree).onDragEnd(); vi.mocked(invoke).mockClear();
    expect(stage(tree).onDragStart).toEqual(expect.any(Function));
    stage(tree).onDragStart();
    await vi.advanceTimersByTimeAsync(240);
    expect(invoke).not.toHaveBeenCalled();
  });
  it.each(["shell", "cat"])("settles the %s drag immediately on release", async (surface) => {
    let release = () => {};
    const startDragging = vi.fn(() => new Promise<void>((resolve) => { release = resolve; }));
    vi.mocked(getCurrentWindow).mockReturnValue({ startDragging } as unknown as ReturnType<typeof getCurrentWindow>);
    vi.mocked(invoke).mockImplementation(async (command) => command === "detect_dock_edge" ? "right" : undefined);
    let tree = render(); await Promise.resolve(); vi.advanceTimersByTime(900);
    const desk = tree.props.children[0];
    if (surface === "shell") {
      const pointer = shellPointer();
      desk.props.onPointerDown(pointer);
      expect(startDragging).not.toHaveBeenCalled();
      desk.props.onPointerMove({ ...pointer, clientX: 106 });
    }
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
  it("starts one shell drag only beyond 5px for the captured pointer", () => {
    const startDragging = vi.fn().mockResolvedValue(undefined);
    vi.mocked(getCurrentWindow).mockReturnValue({ startDragging } as unknown as ReturnType<typeof getCurrentWindow>);
    const shell = render().props.children[0].props;
    const pointer = shellPointer();
    shell.onPointerDown(pointer);
    expect(pointer.currentTarget.setPointerCapture).toHaveBeenCalledExactlyOnceWith(1);
    shell.onPointerMove({ ...pointer, clientX: 103, clientY: 104 }); // Exactly 5px.
    shell.onPointerMove({ ...pointer, pointerId: 2, clientX: 120 });
    expect(startDragging).not.toHaveBeenCalled();
    shell.onPointerMove({ ...pointer, clientX: 104, clientY: 104 });
    shell.onPointerMove({ ...pointer, clientX: 120 });
    expect(startDragging).toHaveBeenCalledOnce();
    expect(pointer.currentTarget.releasePointerCapture).toHaveBeenCalledExactlyOnceWith(1);
  });
  it.each(["onPointerUp", "onPointerCancel", "onLostPointerCapture"])("cancels a pending shell drag on %s", (event) => {
    const shell = render().props.children[0].props;
    const pointer = shellPointer();
    shell.onPointerDown(pointer);
    shell[event](pointer);
    shell.onPointerMove({ ...pointer, clientX: 120 });
    expect(getCurrentWindow).not.toHaveBeenCalled();
  });
  it.each([".cat-canvas-wrap", "button", "secondary button", "browser"])("ignores shell dragging from %s", (target) => {
    if (target === "browser") vi.mocked(isTauri).mockReturnValue(false);
    const shell = render().props.children[0].props;
    const pointer = shellPointer({
      button: target === "secondary button" ? 2 : 0,
      target: { closest: (selector: string) => selector.includes(target) ? {} : null },
    });
    shell.onPointerDown(pointer);
    shell.onPointerMove({ ...pointer, clientX: 120 });
    expect(pointer.currentTarget.setPointerCapture).not.toHaveBeenCalled();
    expect(getCurrentWindow).not.toHaveBeenCalled();
  });
  it("does not start a shell drag if the primary button is no longer held", () => {
    const shell = render().props.children[0].props;
    const pointer = shellPointer();
    shell.onPointerDown(pointer);
    shell.onPointerMove({ ...pointer, clientX: 120, buttons: 0 });
    shell.onPointerMove({ ...pointer, clientX: 130 });
    expect(getCurrentWindow).not.toHaveBeenCalled();
  });
  it.each(["slider", "wheel", "report"])("skips magnetic dragging during %s interaction", async (interaction) => {
    let tree = openSettings();
    await Promise.resolve(); vi.advanceTimersByTime(900);
    if (interaction === "slider") { settings(tree).onScaleDragStart(); tree = render(); }
    if (interaction === "wheel") {
      surface.dispatchEvent(Object.assign(new Event("wheel", { cancelable: true }), { ctrlKey: true, deltaY: 10, deltaMode: 0 }));
      tree = render();
    }
    if (interaction === "report") tree = openReport(tree);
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
    expect(compactWindowSize(rendered, 1).height).toBeLessThanOrEqual(268);
  });
  it.each(["free", "top", "bottom"] as const)("reserves a usable measured drawer in %s mode on short monitors", async (dock) => {
    for (const height of [400, 540]) {
      vi.mocked(currentMonitor).mockResolvedValue({ workArea: { size: { width: 960, height } }, scaleFactor: 1 } as Awaited<ReturnType<typeof currentMonitor>>);
      let tree = openSettings();
      settings(tree).onDock(dock); settings(tree).onScale(1.6); render();
      emit("tauri://scale-change", undefined); await Promise.resolve();
      const reserved = Math.min(260, height * 0.55) + 12;
      drawer = { scrollHeight: reserved - 14 };
      tree = render(); observerCallback();
      const expectedScale = screenFitScale(1.6, 1, 960, height - reserved, dock);
      expect(stage(tree).scale).toBe(expectedScale);
      expect(settings(tree).scale).toBe(1.6);
      const compact = compactWindowSize(expectedScale, 1, dock);
      expect(compact.height).toBeLessThanOrEqual(height - reserved);
      expect(vi.mocked(invoke).mock.lastCall?.[1]).toMatchObject({ width: Math.max(408, compact.width), height: compact.height + reserved });
      expect(compact.height + reserved).toBeLessThanOrEqual(height);
      settings(tree).onClose(); drawer = null; render();
      expect(stage(render()).scale).toBe(screenFitScale(1.6, 1, 960, height, dock));
    }
  });
  it.each(["left", "right"] as const)("keeps the drawer beside the pets in %s mode without reserving vertical space", async (dock) => {
    vi.mocked(currentMonitor).mockResolvedValue({ workArea: { size: { width: 960, height: 540 } }, scaleFactor: 1 } as Awaited<ReturnType<typeof currentMonitor>>);
    let tree = openSettings();
    settings(tree).onDock(dock); settings(tree).onScale(1.6); render(); await Promise.resolve();
    drawer = { scrollHeight: 400 };
    tree = render(); observerCallback();
    expect(stage(tree).scale).toBe(1.6);
    const compact = compactWindowSize(1.6, 1, dock);
    expect(vi.mocked(invoke).mock.lastCall?.[1]).toMatchObject({ width: compact.width + 420, height: Math.max(compact.height, 446) });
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
    expect(invoke).toHaveBeenCalledExactlyOnceWith("set_window_size", { width: 408, height: 229 });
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
    expect(invoke).toHaveBeenCalledExactlyOnceWith("set_window_size", { width: 408, height: 229 });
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
  it.each(["ctrlKey", "metaKey"])("resizes presets and %s+wheel immediately, holding shrink until 160ms idle", (modifier) => {
    let tree = openSettings();
    vi.mocked(invoke).mockClear();
    settings(tree).onScale(1.3);
    render();
    expect(invoke).toHaveBeenCalledTimes(1);
    vi.mocked(invoke).mockClear();
    const wheel = (deltaY: number) => surface.dispatchEvent(Object.assign(new Event("wheel", { cancelable: true }), { [modifier]: true, deltaY, deltaMode: 0 }));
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
  it.each(["ctrlKey", "metaKey"])("clamps %s+wheel at 35–160% and prevents the browser default", (modifier) => {
    let tree = openSettings();
    for (const [deltaY, expected] of [[10000, 0.35], [-10000, 1.6]]) {
      const event = Object.assign(new Event("wheel", { cancelable: true }), { [modifier]: true, deltaY, deltaMode: 0 });
      surface.dispatchEvent(event); tree = render();
      expect(event.defaultPrevented).toBe(true);
      expect(settings(tree).scale).toBe(expected);
      expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.scale", String(expected));
    }
  });
  it("leaves ordinary scrolling unchanged", () => {
    openSettings(); vi.mocked(invoke).mockClear();
    const event = Object.assign(new Event("wheel", { cancelable: true }), { ctrlKey: false, metaKey: false, deltaY: 100, deltaMode: 0 });
    surface.dispatchEvent(event);
    const tree = render();
    expect(settings(tree).scale).toBe(1);
    expect(event.defaultPrevented).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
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
    hooks.sessions = [{ ...createCat("active", "codex", "coding").session, updatedAt: Date.now() }];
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
    tree = openSettings();
    if (panel === "report") tree = openReport(tree);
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


describe("eight-desk layouts and activity filters", () => {
  it.each(DOCK_MODES)("keeps pet-column sizing independent of the open settings panel in %s mode", (dock) => {
    for (const count of [1, 4, 8]) {
      hooks.sessions = Array.from({ length: count }, (_, index) => createCat(String(index), "codex", "coding").session);
      let tree = openSettings();
      settings(tree).onDock(dock); tree = render();
      for (const layout of ["single", "multi"] as const) {
        settings(tree).onLayoutRows(layout); tree = render();
        for (const scale of [0.55, 1]) {
          settings(tree).onScale(scale); tree = render();
          const expectedWidth = `${Math.round(deskCanvasSize(dock).width * scale)}px`;
          const expectedColumns = String(deskGridDimensions(count, dock, layout).cols);
          expect(tree.props.className).toContain("panel-open");
          expect(tree.props.style["--canvas-width"]).toBe(expectedWidth);
          expect(tree.props.style["--grid-cols"]).toBe(expectedColumns);
          settings(tree).onClose(); tree = render();
          expect(tree.props.className).not.toContain("panel-open");
          expect(tree.props.style["--canvas-width"]).toBe(expectedWidth);
          expect(tree.props.style["--grid-cols"]).toBe(expectedColumns);
          tree = openSettings();
        }
      }
      settings(tree).onClose(); render();
    }
  });
  it.each(DOCK_MODES)("resizes single and multi-row eight-pet layouts immediately in %s mode", (dock) => {
    hooks.sessions = Array.from({ length: 8 }, (_, index) => createCat(String(index), "codex", "coding").session);
    let tree = openSettings();
    settings(tree).onDock(dock); tree = render();
    const side = dock === "left" || dock === "right";
    const expectedSize = (mode: "single" | "multi") => {
      const compact = compactWindowSize(1, 8, dock, mode);
      return { width: side ? compact.width + 420 : Math.max(compact.width, 408), height: compact.height, ...(dock === "free" ? {} : { dock }) };
    };
    expect(stage(tree).cats).toHaveLength(8);
    expect(settings(tree).maxCats).toBe(8);
    expect(tree.props.className).not.toContain("rows-multi");
    expect(tree.props.style["--grid-cols"]).toBe(side ? "1" : "8");
    vi.mocked(invoke).mockClear();
    settings(tree).onLayoutRows("multi"); tree = render();
    expect(tree.props.className).toContain("rows-multi");
    expect(tree.props.style["--grid-cols"]).toBe(side ? "2" : "4");
    expect(invoke).toHaveBeenCalledWith("set_window_size", expectedSize("multi"));
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.layoutRows", "multi");
    expect(vi.mocked(useInteractiveRegions).mock.lastCall?.[2].slice(-3)).toEqual(["multi", 8, false]);
    settings(tree).onLayoutRows("single"); tree = render();
    expect(tree.props.className).not.toContain("rows-multi");
    expect(invoke).toHaveBeenLastCalledWith("set_window_size", expectedSize("single"));
  });
  it("switches 4/6/8 limits, persists them and updates measured interactive desks", () => {
    hooks.sessions = Array.from({ length: 10 }, (_, index) => ({ ...createCat(String(index), "codex", index === 9 ? "waiting" : "coding").session, updatedAt: index }));
    let tree = openSettings();
    for (const count of [4, 6, 8]) {
      settings(tree).onMaxCats(count); tree = render();
      expect(stage(tree).cats).toHaveLength(count);
      expect(stage(tree).cats.some((cat: any) => cat.session.id === "9")).toBe(true);
      expect(settings(tree).maxCats).toBe(count);
      expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.maxCats", String(count));
      expect(invoke).toHaveBeenCalledWith("set_window_size", compactWindowSize(1, count));
      expect(vi.mocked(useInteractiveRegions).mock.lastCall?.[2].slice(-3)).toEqual(["single", count, false]);
    }
  });
  it("persists active-only filtering and restores idle sessions without losing known agents", () => {
    hooks.sessions = [createCat("idle", "codex", "idle").session, createCat("approval", "claude", "waiting").session, createCat("done", "gemini", "done").session];
    let tree = openSettings();
    settings(tree).onActiveOnly(true); tree = render();
    expect(stage(tree).cats.map((cat: any) => cat.session.id)).toEqual(["approval", "done"]);
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.activeOnly", "true");
    expect(vi.mocked(useInteractiveRegions).mock.lastCall?.[2].slice(-3)).toEqual(["single", 8, true]);
    expect(invoke).toHaveBeenCalledWith("set_window_size", compactWindowSize(1, 2));
    hooks.sessions = [hooks.sessions[0]]; tree = render();
    expect(stage(tree).cats[0].session.id).toBe("bosscat-idle");
    expect(settings(tree).knownAgents.codex).toBeDefined();
    settings(tree).onActiveOnly(false); tree = render();
    expect(stage(tree).cats[0].session.id).toBe("idle");
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.activeOnly", "false");
  });
  it("loads persisted layout, limit and activity preferences together", () => {
    const stored = new Map([["bosscat.maxCats", "6"], ["bosscat.layoutRows", "multi"], ["bosscat.activeOnly", "true"]]);
    vi.stubGlobal("localStorage", { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) });
    hooks.sessions = Array.from({ length: 8 }, (_, i) => createCat(String(i), "codex", i === 0 ? "idle" : "coding").session);
    const tree = openSettings();
    expect(settings(tree)).toMatchObject({ maxCats: 6, layoutRows: "multi", activeOnly: true });
    expect(stage(tree).cats).toHaveLength(6);
    expect(stage(tree).cats.every((cat: any) => cat.session.state !== "idle")).toBe(true);
    expect(tree.props.className).toContain("rows-multi");
    expect(tree.props.style["--grid-cols"]).toBe("3");
    expect(invoke).toHaveBeenCalledWith("set_window_size", compactWindowSize(1, 6, "free", "multi"));
  });
  it("keeps boss report crews capped at four when eight pets are on the desk", () => {
    hooks.sessions = Array.from({ length: 8 }, (_, i) => createCat(String(i), "codex", "coding").session);
    let tree = render();
    tree = openReport();
    expect(tree.props.children[2].props.crew).toHaveLength(4);
  });
});


describe("v0.6 desktop integration", () => {
  const notifications = () => vi.mocked(invoke).mock.calls.filter(([command]) => command === "send_system_notification");
  it("persists opacity and mirror while keeping settings and reports outside the faded shell", () => {
    let tree = openSettings(); settings(tree).onOpacity(0.45); settings(tree).onFlip(); tree = render();
    expect(tree.props.children[0].props.style.opacity).toBe(0.45); expect(stage(tree).flip).toBe(true);
    expect(settings(tree).opacity).toBe(0.45); expect(tree.props.style).not.toHaveProperty("opacity");
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.opacity", "0.45"); expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.flip", "true");
    tree = openReport(tree); expect(tree.props.children[2].props.style).toBeUndefined();
  });
  it("syncs persisted hotkeys and tray status and applies both switch changes", () => {
    vi.stubGlobal("localStorage", { getItem: (key: string) => ["bosscat.globalHotkeys", "bosscat.trayStatus"].includes(key) ? "false" : null, setItem: vi.fn() });
    let tree = openSettings();
    expect(invoke).toHaveBeenCalledWith("set_global_hotkeys", { enabled: false }); expect(invoke).toHaveBeenCalledWith("set_tray_status", { enabled: false });
    settings(tree).onGlobalHotkeys(); settings(tree).onTrayStatus(); tree = render();
    expect(settings(tree).globalHotkeys).toBe(true); expect(settings(tree).trayStatus).toBe(true);
    expect(invoke).toHaveBeenCalledWith("set_global_hotkeys", { enabled: true }); expect(invoke).toHaveBeenCalledWith("set_tray_status", { enabled: true });
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.globalHotkeys", "true"); expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.trayStatus", "true");
  });
  it("only warns the matching online cats once when quota reaches danger and hides disabled HUDs", () => {
    hooks.sessions = [createCat("one", "codex", "coding").session, createCat("two", "codex", "coding").session, createCat("three", "claude", "coding").session];
    hooks.badges = { codex: { provider: "codex", level: "warn", usedPercent: 84, compactText: "84%", todayTokens: 0, estimatedCostUsd: 0 } };
    let tree = openSettings(); expect(Object.values(stage(tree).reactions).some((reaction: any) => reaction.text.includes("quota"))).toBe(false);
    hooks.badges = { codex: { ...hooks.badges.codex, level: "danger", usedPercent: 85, compactText: "85%" } };
    render(); tree = render();
    expect(stage(tree).quotaBadges.codex.level).toBe("danger");
    for (const id of ["one", "two"]) expect(stage(tree).reactions[id].text).toContain("85%");
    expect(stage(tree).reactions.three?.text).not.toContain("85%");
    const warning = stage(tree).reactions.one;
    hooks.badges = { codex: { ...hooks.badges.codex, usedPercent: 86, compactText: "86%" } }; render(); tree = render();
    expect(stage(tree).reactions.one).toBe(warning);
    settings(tree).onQuotaHud(); tree = render(); expect(stage(tree).quotaBadges).toEqual({});
    expect(useQuotaHud).toHaveBeenLastCalledWith(false, hooks.sessions);
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.quotaHud", "false");
  });
  it.each([true, false])("finishes a coffee timer with sound and all-cat reminders, notifications enabled=%s", (enabled) => {
    const enter = vi.spyOn(soundEngine, "enter");
    hooks.sessions = [createCat("one").session, createCat("two", "claude").session];
    let tree = openSettings(); if (!enabled) { settings(tree).onNotificationsEnabled(); tree = render(); }
    settings(tree).pomodoro.start(25); tree = render();
    expect(tree.props.children[0].props.children[2].props).toMatchObject({ className: "pomodoro-pill", "aria-label": "Coffee focus" });
    expect(settings(tree).pomodoro.formatted).toBe("25:00");
    tree.props.children[0].props.children[2].props.onClick(); tree = render();
    expect(settings(tree).pomodoro.paused).toBe(true); vi.advanceTimersByTime(2000); tree = render(); expect(settings(tree).pomodoro.formatted).toBe("25:00");
    settings(tree).pomodoro.togglePause(); tree = render();
    vi.setSystemTime(Date.now() + 25 * 60000); vi.advanceTimersByTime(1000); tree = render();
    expect(settings(tree).pomodoro.running).toBe(false); expect(tree.props.children[0].props.children[2]).toBe(false);
    expect(enter).toHaveBeenCalledWith("done"); for (const id of ["one", "two"]) expect(stage(tree).reactions[id].text).toContain("coffee break");
    expect(notifications()).toHaveLength(enabled ? 1 : 0);
    if (enabled) expect(notifications()[0][1]).toMatchObject({ title: "BossCat · Coffee focus", body: expect.stringContaining("☕") });
  });
  it("skips the first asynchronously loaded snapshot then notifies approval and errors with a 15s cooldown", () => {
    render();
    hooks.sessions = [{ ...createCat("work", "codex", "waiting").session, waitingMessage: "Approve command", project: "BossCat" }];
    let tree = render(); expect(notifications()).toHaveLength(0);
    hooks.sessions = [{ ...hooks.sessions[0], state: "coding" }]; render();
    hooks.sessions = [{ ...hooks.sessions[0], state: "waiting" }]; render();
    expect(notifications()).toHaveLength(1); expect(notifications()[0][1]).toMatchObject({ title: expect.stringContaining("Codex"), body: "Approve command (BossCat)" });
    hooks.sessions = [{ ...hooks.sessions[0], state: "coding" }]; render();
    hooks.sessions = [{ ...hooks.sessions[0], state: "waiting" }]; render(); expect(notifications()).toHaveLength(1);
    vi.advanceTimersByTime(15000);
    hooks.sessions = [{ ...hooks.sessions[0], state: "coding" }]; render();
    hooks.sessions = [{ ...hooks.sessions[0], state: "waiting" }]; render(); expect(notifications()).toHaveLength(2);
    hooks.sessions = [{ ...hooks.sessions[0], state: "error", detail: "Build failed" }]; tree = render();
    expect(notifications()).toHaveLength(3); expect(notifications()[2][1]).toMatchObject({ body: expect.stringContaining("Build failed") });
    tree = openSettings(); settings(tree).onNotificationsEnabled(); tree = render();
    expect(settings(tree).notificationsEnabled).toBe(false); expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.notifications", "false");
    hooks.sessions = [{ ...hooks.sessions[0], state: "done", activeSeconds: 40 }]; render(); expect(notifications()).toHaveLength(3);
  });
  it("only notifies task completion at 30 seconds or longer and suppresses browser IPC", () => {
    hooks.sessions = [createCat("work", "codex", "coding").session]; render();
    hooks.sessions = [{ ...hooks.sessions[0], state: "done", activeSeconds: 29 }]; render(); expect(notifications()).toHaveLength(0);
    hooks.sessions = [{ ...hooks.sessions[0], state: "coding" }]; render();
    hooks.sessions = [{ ...hooks.sessions[0], state: "done", activeSeconds: 30 }]; render(); expect(notifications()).toHaveLength(1);
    vi.mocked(isTauri).mockReturnValue(false); hooks.sessions = [{ ...hooks.sessions[0], state: "error" }]; render(); expect(notifications()).toHaveLength(1);
  });
  it("silently absorbs failed system notifications", async () => {
    vi.mocked(invoke).mockImplementation(async (command) => { if (command === "send_system_notification") throw Error("denied"); return command === "get_detected_agents" ? [] : false; });
    hooks.sessions = [createCat("work", "codex", "coding").session]; render();
    hooks.sessions = [{ ...hooks.sessions[0], state: "waiting" }]; let tree = render(); await Promise.resolve(); tree = render();
    expect(notifications()).toHaveLength(1); expect(tree.props.children[3]).toBe("");
  });
});


describe("v0.7 companion controls", () => {
  function expectNoQuickMenu(tree: ReturnType<typeof App>) {
    expect(stage(tree)).not.toHaveProperty("onQuickMenu");
    expect(tree.props.children[0].props.children.some((node: any) => node?.props?.className === "quick-menu")).toBe(false);
  }
  it("opens settings directly for each right-clicked pet and switches targets without closing", () => {
    hooks.sessions = [createCat("first", "claude").session, createCat("second", "codex").session];
    let tree = render();
    stage(tree).onOpenSettings("second"); tree = render();
    expect(settings(tree).activeId).toBe("second"); expect(stage(tree).activeId).toBe("second");
    expect(stage(tree).settingsOpen).toBe(true); expectNoQuickMenu(tree);
    stage(tree).onOpenSettings("second"); tree = render();
    expect(settings(tree).activeId).toBe("second");
    stage(tree).onOpenSettings("first"); tree = render();
    expect(settings(tree).activeId).toBe("first"); expectNoQuickMenu(tree);
    tree = openReport(tree); stage(tree).onOpenSettings("second"); tree = render();
    expect(settings(tree).activeId).toBe("second"); expect(tree.props.children[2]).toBe(false);
  });
  it("toggles settings on a background right-click and closes an open report", () => {
    let tree = render(); const event = { preventDefault: vi.fn() };
    tree.props.children[0].props.onContextMenu(event); tree = render();
    expect(event.preventDefault).toHaveBeenCalledOnce(); expect(settings(tree)).toBeDefined(); expectNoQuickMenu(tree);
    tree.props.children[0].props.onContextMenu(event); tree = render(); expect(tree.props.children[1]).toBe(false);
    tree = openReport(); tree.props.children[0].props.onContextMenu(event); tree = render();
    expect(settings(tree)).toBeDefined(); expect(tree.props.children[2]).toBe(false);
  });
  it("keeps the gear enabled across fade changes and suspends fade-through for every open panel", () => {
    let tree = openSettings(); settings(tree).onHoverFade(true); tree = render();
    expect(invoke).toHaveBeenCalledWith("set_hover_fade", { enabled: false });
    expect(tree.props.children[0].props.className).not.toContain("hover-fade-enabled");
    settings(tree).onClose(); tree = render();
    expect(vi.mocked(invoke).mock.calls.filter(([command]) => command === "set_hover_fade").at(-1)).toEqual(["set_hover_fade", { enabled: true }]);
    expect(tree.props.children[0].props.className).toContain("hover-fade-enabled");
    expect(tree.props.children[0].props.className).not.toContain("is-hover-faded");
    emit("hover-fade-changed", true); tree = render();
    expect(tree.props.children[0].props.className).toContain("is-hover-faded");
    expect(vi.mocked(useInteractiveRegions).mock.lastCall?.[3]).toBe(true);
    emit("hover-fade-changed", false); tree = render();
    expect(tree.props.children[0].props.className).toContain("hover-fade-enabled");
    expect(tree.props.children[0].props.className).not.toContain("is-hover-faded");
    emit("hover-fade-changed", true); tree = render(); stage(tree).onOpenSettings("bosscat-idle"); tree = render();
    expect(tree.props.children[0].props.className).not.toMatch(/hover-fade-enabled|is-hover-faded/);
    expect(vi.mocked(invoke).mock.calls.filter(([command]) => command === "set_hover_fade").at(-1)).toEqual(["set_hover_fade", { enabled: false }]);
    emit("hover-fade-changed", true); tree = render(); expect(tree.props.children[0].props.className).not.toContain("is-hover-faded");
    settings(tree).onOpenReport(); tree = render();
    expect(tree.props.children[0].props.className).not.toMatch(/hover-fade-enabled|is-hover-faded/);
    tree.props.children[2].props.onClose(); tree = render();
    expect(tree.props.children[0].props.className).toContain("hover-fade-enabled");
    expect(vi.mocked(invoke).mock.calls.filter(([command]) => command === "set_hover_fade").at(-1)).toEqual(["set_hover_fade", { enabled: true }]);
    stage(tree).onOpenSettings("bosscat-idle"); tree = render(); settings(tree).onHoverFade(false); tree = render();
    settings(tree).onClose(); tree = render();
    expect(tree.props.children[0].props.className).not.toMatch(/hover-fade-enabled|is-hover-faded/);
  });
  it("omits chat presence by default, syncs opt-in and retains explicit chat hooks", () => {
    hooks.sessions = [{ ...createCat("chatgpt-presence", "chatgpt").session, source: "presence" }, { ...createCat("chat-hook", "doubao", "coding").session, source: "hook" }];
    let tree = openSettings(); expect(stage(tree).cats.map((cat: any) => cat.session.id)).toEqual(["chat-hook"]);
    expect(invoke).toHaveBeenCalledWith("set_include_chat_apps", { enabled: false });
    settings(tree).onIncludeChatApps(true); tree = render();
    expect(stage(tree).cats).toHaveLength(2); expect(invoke).toHaveBeenCalledWith("set_include_chat_apps", { enabled: true });
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.includeChatApps", "true");
  });
  it("loads 30-day milestones once with the quota HUD disabled and updates local night time", async () => {
    vi.setSystemTime(new Date(2026, 11, 12, 21, 59));
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "bosscat.quotaHud" ? "false" : null, setItem: vi.fn() });
    vi.mocked(invoke).mockImplementation(async (command, args: any) => command === "get_token_usage" ? { totalTokens: args.range === "30d" ? 50_000_000 : 10, estimatedCostUsd: 0 } : undefined);
    render(); await Promise.resolve(); let tree = openSettings();
    expect(stage(tree).decor).toEqual({ nightShift: false, sprout: true, dualMonitor: true, goldKeyboard: true, luckyCat: true });
    vi.advanceTimersByTime(60_000); tree = render(); expect(stage(tree).decor.nightShift).toBe(true);
    expect(vi.mocked(invoke).mock.calls.filter(([command, args]: any) => command === "get_token_usage" && args.range === "30d")).toHaveLength(1);
    settings(tree).onDeskDecor(false); tree = render(); expect(Object.values(stage(tree).decor)).toEqual([false, false, false, false, false]);
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.deskDecor", "false");
  });
  it("uses both current session token field names and activity milestones", () => {
    hooks.sessions = [{ ...createCat("legacy").session, tokensTotal: 9_999 }, { ...createCat("new", "claude").session, totalTokens: 1, toolCalls: 5, activeSeconds: 1800 }];
    const tree = render(); expect(stage(tree).decor).toMatchObject({ sprout: true, dualMonitor: true, goldKeyboard: false, luckyCat: false });
  });
  it("speaks only on crew transitions and applies a 20-second theater cooldown", () => {
    hooks.sessions = [createCat("a", "claude", "coding").session, createCat("b", "codex", "coding").session].map((session) => ({ ...session, updatedAt: Date.now() }));
    render(); render(); hooks.sessions = [{ ...hooks.sessions[0], state: "done" }, hooks.sessions[1]]; render(); let tree = render();
    expect(stage(tree).reactions.a.text).toMatch(/Codex/);
    hooks.sessions = [{ ...hooks.sessions[0], state: "idle" }, { ...hooks.sessions[1], state: "error" }]; render(); tree = render();
    expect(stage(tree).reactions.a.text).not.toContain("blew up again");
    vi.advanceTimersByTime(20_000); render();
    hooks.sessions = [hooks.sessions[0], { ...hooks.sessions[1], state: "coding" }]; render();
    hooks.sessions = [hooks.sessions[0], { ...hooks.sessions[1], state: "error" }]; render(); tree = render();
    expect(stage(tree).reactions.a.text).toContain("LMAO, Codex blew up again!");
  });
  it("warns each spend level once, choosing the highest crossed threshold and respecting banter preference", () => {
    hooks.report = { estimatedCostUsd: 4.99 }; let tree = openSettings(); expect(stage(tree).reactions["bosscat-idle"]).toBeUndefined();
    hooks.report = { estimatedCostUsd: 16 }; render(); tree = render(); expect(stage(tree).reactions["bosscat-idle"].text).toContain("$15");
    const reaction = stage(tree).reactions["bosscat-idle"];
    hooks.report = { estimatedCostUsd: 16.5 }; render(); tree = render(); expect(stage(tree).reactions["bosscat-idle"]).toBe(reaction);
    settings(tree).onBanter(); render(); hooks.report = { estimatedCostUsd: 51 }; render(); tree = render(); expect(stage(tree).reactions["bosscat-idle"]).toBeUndefined();
    settings(tree).onBanter(); render(); tree = render(); expect(stage(tree).reactions["bosscat-idle"].text).toContain("$50");
    hooks.report = { estimatedCostUsd: 5 }; render(); tree = render(); expect(stage(tree).reactions["bosscat-idle"].text).toContain("$50");
  });
});


describe("native menu preference sync", () => {
  const release = { currentVersion: "0.7.1", latestVersion: "0.7.2", hasUpdate: true, releaseUrl: "https://github.com/test/bosscat/releases/tag/v0.7.2", buildId: "test" };
  const syncs = () => vi.mocked(invoke).mock.calls.filter(([command]) => command === "sync_tray_menu");
  const prefs = () => (syncs().at(-1)![1] as any).prefs;
  const subscriptions = () => vi.mocked(listen).mock.calls.filter(([event]) => event === "tray-action");
  async function settled() { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); return render(); }
  beforeEach(() => {
    vi.mocked(invoke).mockImplementation(async (command) => {
      if (command === "get_detected_agents") return [];
      if (command === "check_app_update") return release;
      return false;
    });
    vi.spyOn(soundEngine, "setEnabled").mockResolvedValue(undefined);
  });

  it("sends the complete initial snapshot and syncs each setting change without resubscribing", async () => {
    let tree = openSettings();
    expect(prefs()).toEqual({ hoverFade: false, ghostMode: false, activeOnly: false, mergeSameAgent: false, alwaysOnTop: true, sound: false, pomodoroRunning: false, language: "en" });
    for (const [handler, key] of [["onHoverFade", "hoverFade"], ["onActiveOnly", "activeOnly"], ["onMergeSameAgent", "mergeSameAgent"]]) {
      const count = syncs().length;
      settings(tree)[handler](true); tree = render();
      expect(prefs()[key]).toBe(true); expect(syncs()).toHaveLength(count + 1);
    }
    settings(tree).onPin(); tree = await settled(); expect(prefs().alwaysOnTop).toBe(false);
    settings(tree).onSound(); tree = await settled(); expect(prefs().sound).toBe(true);
    settings(tree).pomodoro.start(45); tree = render(); expect(prefs().pomodoroRunning).toBe(true);
    settings(tree).pomodoro.reset(); tree = render(); expect(prefs().pomodoroRunning).toBe(false);
    settings(tree).onLanguage(); tree = render(); expect(prefs().language).toBe("zh-CN");
    emit("ghost-mode-changed", true); tree = render(); expect(prefs().ghostMode).toBe(true);
    emit("ghost-mode-changed", false); render(); expect(prefs().ghostMode).toBe(false);
    expect(subscriptions()).toHaveLength(1);
  });

  it.each([
    ["toggle-hover-fade", "hoverFade", "bosscat.hoverFade"],
    ["toggle-active-only", "activeOnly", "bosscat.activeOnly"],
    ["toggle-merge-same-agent", "mergeSameAgent", "bosscat.mergeSameAgent"],
  ])("applies %s twice and syncs and persists both states", (action, key, storageKey) => {
    let tree = openSettings();
    emit("tray-action", action); tree = render(); expect(settings(tree)[key]).toBe(true); expect(prefs()[key]).toBe(true);
    expect(localStorage.setItem).toHaveBeenCalledWith(storageKey, "true");
    emit("tray-action", action); tree = render(); expect(settings(tree)[key]).toBe(false); expect(prefs()[key]).toBe(false);
    expect(localStorage.setItem).toHaveBeenCalledWith(storageKey, "false");
    expect(subscriptions()).toHaveLength(1);
  });

  it("toggles always-on-top from the latest state and invokes the window action", async () => {
    let tree = openSettings();
    emit("tray-action", "toggle-always-on-top"); tree = await settled();
    expect(invoke).toHaveBeenCalledWith("set_always_on_top", { enabled: false });
    expect(settings(tree).pinned).toBe(false); expect(prefs().alwaysOnTop).toBe(false);
    emit("tray-action", "toggle-always-on-top"); tree = await settled();
    expect(invoke).toHaveBeenLastCalledWith("sync_tray_menu", { prefs: expect.objectContaining({ alwaysOnTop: true }) });
    expect(invoke).toHaveBeenCalledWith("set_always_on_top", { enabled: true }); expect(settings(tree).pinned).toBe(true);
    expect(subscriptions()).toHaveLength(1);
  });

  it("toggles sound through the sound engine and syncs the actual result", async () => {
    let tree = openSettings();
    emit("tray-action", "toggle-sound"); tree = await settled();
    expect(soundEngine.setEnabled).toHaveBeenLastCalledWith(true); expect(settings(tree).sound).toBe(true); expect(prefs().sound).toBe(true);
    emit("tray-action", "toggle-sound"); tree = await settled();
    expect(soundEngine.setEnabled).toHaveBeenLastCalledWith(false); expect(settings(tree).sound).toBe(false); expect(prefs().sound).toBe(false);
    expect(subscriptions()).toHaveLength(1);
  });

  it("starts 25-minute focus and resets an active or paused timer using the same subscription", () => {
    let tree = openSettings(); emit("tray-action", "toggle-pomodoro"); tree = render();
    expect(settings(tree).pomodoro).toMatchObject({ running: true, paused: false, minutes: 25, formatted: "25:00" });
    expect(prefs().pomodoroRunning).toBe(true);
    emit("tray-action", "toggle-pomodoro"); tree = render();
    expect(settings(tree).pomodoro.running).toBe(false); expect(prefs().pomodoroRunning).toBe(false);
    settings(tree).pomodoro.start(45); tree = render(); settings(tree).pomodoro.togglePause(); tree = render();
    expect(settings(tree).pomodoro.paused).toBe(true);
    emit("tray-action", "toggle-pomodoro"); tree = render();
    expect(settings(tree).pomodoro).toMatchObject({ running: false, paused: false });
    emit("tray-action", "toggle-pomodoro"); tree = render();
    expect(settings(tree).pomodoro).toMatchObject({ running: true, minutes: 25, formatted: "25:00" });
    expect(subscriptions()).toHaveLength(1);
  });

  it("reconciles a native reset without re-snapping or resetting the native position twice", async () => {
    let tree = openSettings(); settings(tree).onDock("right"); tree = render();
    settings(tree).onLanguage(); tree = render();
    expect(settings(tree).dock).toBe("right");
    vi.mocked(invoke).mockClear();
    emit("tray-action", "reset-position"); tree = render();
    expect(settings(tree).dock).toBe("free"); expect(tree.props.className).toContain("dock-free");
    expect(localStorage.setItem).toHaveBeenCalledWith("bosscat.dock", "free");
    expect(tree.props.children[3].props.children).toBe("已回到工位。");
    expect(vi.mocked(invoke).mock.calls.some(([command]) => command === "reset_window_position" || command === "snap_window_to_edge")).toBe(false);
    moveWindow(); vi.advanceTimersByTime(180); await Promise.resolve();
    expect(invoke).not.toHaveBeenCalledWith("detect_dock_edge");
    expect(subscriptions()).toHaveLength(1);
  });

  it("opens settings from a report and checks for updates even when auto-check is disabled", async () => {
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "bosscat.autoCheckUpdate" ? "false" : null, setItem: vi.fn() });
    let tree = openReport(); expect(tree.props.children[2]).toBeTruthy();
    expect(invoke).not.toHaveBeenCalledWith("check_app_update");
    emit("tray-action", "check-update"); tree = render();
    expect(tree.props.children[2]).toBe(false); expect(settings(tree).checkingUpdate).toBe(true);
    tree = await settled(); expect(settings(tree).availableUpdate).toEqual(release); expect(settings(tree).checkingUpdate).toBe(false);
    expect(vi.mocked(invoke).mock.calls.filter(([command]) => command === "check_app_update")).toHaveLength(1);
    expect(subscriptions()).toHaveLength(1);
  });

  it("keeps failed sound and pin actions from changing menu preferences", async () => {
    let tree = openSettings();
    vi.mocked(invoke).mockImplementation(async (command) => { if (command === "set_always_on_top") throw Error("pin denied"); return false; });
    vi.mocked(soundEngine.setEnabled).mockRejectedValue(Error("sound denied"));
    emit("tray-action", "toggle-always-on-top"); tree = await settled();
    expect(settings(tree).pinned).toBe(true); expect(prefs().alwaysOnTop).toBe(true); expect(settings(tree).windowBusy).toBe(false);
    emit("tray-action", "toggle-sound"); tree = await settled();
    expect(settings(tree).sound).toBe(false); expect(prefs().sound).toBe(false);
    expect(tree.props.children[3].props.children).toContain("sound denied");
  });

  it("ignores unknown native actions and silently absorbs unsupported menu sync", async () => {
    vi.mocked(invoke).mockImplementation(async (command) => { if (command === "sync_tray_menu") throw Error("unsupported"); return command === "get_detected_agents" ? [] : false; });
    let tree = openSettings(); tree = await settled();
    const count = syncs().length;
    emit("tray-action", "unknown-action"); tree = render();
    expect(syncs()).toHaveLength(count); expect(settings(tree).activeOnly).toBe(false); expect(tree.props.children[3]).toBe("");
  });

  it("cleans a delayed native subscription once and ignores events after unmount", async () => {
    const unlisten = vi.fn();
    let finish = (_cleanup: () => void) => {};
    vi.mocked(listen).mockImplementation((event) => event === "tray-action" ? new Promise((resolve) => { finish = resolve; }) : Promise.resolve(() => {}));
    render(); const callback = subscriptions()[0][1];
    hooks.slots.forEach((slot) => slot?.cleanup?.()); hooks.slots = [];
    finish(unlisten); await Promise.resolve(); await Promise.resolve();
    expect(unlisten).toHaveBeenCalledOnce();
    const count = hooks.slots.length;
    callback({ payload: "toggle-hover-fade" } as never);
    expect(hooks.slots).toHaveLength(count);
    vi.mocked(listen).mockResolvedValue(() => {});
  });

  it("reports native subscription errors without unhandled rejections", async () => {
    vi.mocked(listen).mockImplementation((event) => event === "tray-action" ? Promise.reject(Error("listen denied")) : Promise.resolve(() => {}));
    render(); const tree = await settled();
    expect(tree.props.children[3].props.children).toContain("listen denied");
    vi.mocked(listen).mockResolvedValue(() => {});
  });
});


describe("desk customization, meeting discretion and monitor memory", () => {
  let stored: Map<string, string>;
  let meeting = false;
  async function settled() { for (let i = 0; i < 6; i++) await Promise.resolve(); return render(); }
  beforeEach(() => {
    stored = new Map<string, string>(); meeting = false;
    vi.stubGlobal("localStorage", { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value), removeItem: (key: string) => stored.delete(key) });
    vi.mocked(invoke).mockImplementation(async (command, args: any) => {
      if (command === "get_meeting_active") return meeting;
      if (command === "get_detected_agents") return [];
      if (command === "get_token_usage") return sampleTokenUsage(args.range);
      return false;
    });
  });
  it("restores and persists desk themes, switch profiles and immediately selected ambience", async () => {
    stored.set("bosscat.deskTheme", "retro-cream"); stored.set("bosscat.soundProfile", "clicky"); stored.set("bosscat.ambientMode", "purr");
    const profile = vi.spyOn(soundEngine, "setProfile"), ambient = vi.spyOn(soundEngine, "setAmbient").mockResolvedValue(undefined);
    let tree = openSettings();
    expect(stage(tree).deskTheme).toBe("retro-cream"); expect(profile).toHaveBeenCalledWith("clicky"); expect(ambient).toHaveBeenCalledWith("purr");
    settings(tree).onDeskTheme("sakura-desk"); settings(tree).onSoundProfile("meow"); settings(tree).onAmbientMode("rain"); tree = render();
    expect(stage(tree).deskTheme).toBe("sakura-desk"); expect(profile).toHaveBeenLastCalledWith("meow"); expect(ambient).toHaveBeenLastCalledWith("rain");
    expect(stored.get("bosscat.deskTheme")).toBe("sakura-desk"); expect(stored.get("bosscat.soundProfile")).toBe("meow"); expect(stored.get("bosscat.ambientMode")).toBe("rain");
    settings(tree).onAmbientMode("off"); render(); expect(ambient).toHaveBeenLastCalledWith("off");
    expect(settings(tree).pomodoro.running).toBe(false);
    await settled();
  });
  it("reports audio resume rejection without losing the settings", async () => {
    vi.spyOn(soundEngine, "setAmbient").mockImplementation(async (mode) => { if (mode === "rain") throw Error("resume denied"); });
    let tree = openSettings(); settings(tree).onAmbientMode("rain"); render(); tree = await settled();
    expect(settings(tree).ambientMode).toBe("rain"); expect(tree.props.children[3].props.children).toContain("resume denied");
  });
  it("polls meetings every five seconds, mutes, dims closed panels and restores when the meeting ends", async () => {
    const mute = vi.spyOn(soundEngine, "setDndMuted");
    render(); let tree = await settled();
    expect(invoke).toHaveBeenCalledWith("get_meeting_active"); expect(mute).toHaveBeenLastCalledWith(false);
    meeting = true; vi.advanceTimersByTime(5000); tree = await settled();
    expect(mute).toHaveBeenLastCalledWith(true); expect(tree.props.children[0].props.style.opacity).toBe(0.35);
    expect(tree.props.children[0].props.className).toContain("is-meeting-dnd"); expect(stage(tree).reactions).toEqual({});
    tree = openSettings(); expect(tree.props.children[0].props.style.opacity).toBe(1);
    settings(tree).onClose(); render(); meeting = false; vi.advanceTimersByTime(5000); tree = await settled();
    expect(mute).toHaveBeenLastCalledWith(false); expect(tree.props.children[0].props.style.opacity).toBe(1);
    expect(tree.props.children[0].props.className).not.toContain("is-meeting-dnd");
    expect(vi.mocked(invoke).mock.calls.filter(([command]) => command === "get_meeting_active")).toHaveLength(3);
  });
  it("disables meeting polling, ignores late replies and immediately unmutes", async () => {
    let finish!: (active: boolean) => void;
    vi.mocked(invoke).mockImplementation((command) => command === "get_meeting_active" ? new Promise((resolve) => { finish = resolve; }) as any : Promise.resolve(command === "get_detected_agents" ? [] : false));
    const mute = vi.spyOn(soundEngine, "setDndMuted");
    let tree = openSettings(); settings(tree).onAutoDnd(false); tree = render();
    finish(true); tree = await settled();
    expect(mute).toHaveBeenLastCalledWith(false); expect(stored.get("bosscat.autoDnd")).toBe("false");
    expect(tree.props.children[0].props.style.opacity).toBe(1);
    const count = vi.mocked(invoke).mock.calls.filter(([command]) => command === "get_meeting_active").length;
    vi.advanceTimersByTime(15000); await settled();
    expect(vi.mocked(invoke).mock.calls.filter(([command]) => command === "get_meeting_active")).toHaveLength(count);
  });
  it("suppresses notifications and banter during meetings without replaying old state transitions", async () => {
    meeting = true; hooks.sessions = [createCat("busy", "codex", "coding").session];
    render(); await settled();
    hooks.sessions = [{ ...hooks.sessions[0], state: "waiting" }]; render(); vi.advanceTimersByTime(24000);
    let tree = await settled(); expect(stage(tree).reactions).toEqual({});
    expect(vi.mocked(invoke).mock.calls.filter(([command]) => command === "send_system_notification")).toHaveLength(0);
    meeting = false; vi.advanceTimersByTime(5000); tree = await settled(); render();
    expect(vi.mocked(invoke).mock.calls.filter(([command]) => command === "send_system_notification")).toHaveLength(0);
    hooks.sessions = [{ ...hooks.sessions[0], state: "error" }]; render();
    expect(invoke).toHaveBeenCalledWith("send_system_notification", expect.objectContaining({ body: expect.stringContaining("Error") }));
  });
  it("keeps meetings guarded in browser previews and cleans the timer on unmount", async () => {
    vi.mocked(isTauri).mockReturnValue(false); render(); await settled();
    expect(invoke).not.toHaveBeenCalled();
    hooks.slots.forEach((slot) => slot?.cleanup?.()); hooks.slots = []; hooks.pending = [];
    vi.mocked(isTauri).mockReturnValue(true); render(); await settled();
    hooks.slots.forEach((slot) => slot?.cleanup?.()); hooks.slots = []; hooks.pending = [];
    const count = vi.mocked(invoke).mock.calls.length; vi.advanceTimersByTime(15000); await Promise.resolve();
    expect(invoke).toHaveBeenCalledTimes(count);
  });
  function monitor(name: string, width = 2560) {
    return { name, size: { width, height: 1440 }, position: { x: 0, y: 0 }, workArea: { position: { x: 0, y: 0 }, size: { width, height: 1440 } }, scaleFactor: 1 } as NonNullable<Awaited<ReturnType<typeof currentMonitor>>>;
  }
  it("restores destination scale and dock only after changing monitors and remembers both displays", async () => {
    const first = monitor("Internal"), second = monitor("External", 3840);
    saveMonitorLayout(getMonitorKey(second), { scale: 0.75, dock: "left" });
    vi.mocked(currentMonitor).mockResolvedValue(first);
    let tree = openSettings(); tree = await settled();
    settings(tree).onScale(1.3); settings(tree).onDock("bottom"); tree = render();
    expect(readMonitorLayout(getMonitorKey(first))).toEqual({ scale: 1.3, dock: "bottom" });
    vi.mocked(currentMonitor).mockResolvedValue(second); emit("tauri://scale-change", null); tree = await settled(); render();
    expect(settings(tree).scale).toBe(0.75); expect(settings(tree).dock).toBe("left");
    expect(readMonitorLayout(getMonitorKey(second))).toEqual({ scale: 0.75, dock: "left" });
    settings(tree).onScale(0.55); tree = render();
    vi.mocked(currentMonitor).mockResolvedValue(first); emit("tauri://scale-change", null); tree = await settled();
    expect(settings(tree).scale).toBe(1.3); expect(settings(tree).dock).toBe("bottom");
    expect(readMonitorLayout(getMonitorKey(second))).toEqual({ scale: 0.55, dock: "left" });
  });
  it("does not restore stale monitor preferences on first discovery or overwrite them with pre-restore state", async () => {
    const first = monitor("Internal"), second = monitor("External");
    saveMonitorLayout(getMonitorKey(first), { scale: 0.5, dock: "top" }); saveMonitorLayout(getMonitorKey(second), { scale: 0.9, dock: "right" });
    vi.mocked(currentMonitor).mockResolvedValue(first);
    let tree = openSettings(); tree = await settled();
    expect(settings(tree).scale).toBe(1); expect(settings(tree).dock).toBe("free");
    vi.mocked(currentMonitor).mockResolvedValue(second); emit("tauri://scale-change", null); await settled(); tree = render();
    expect(readMonitorLayout(getMonitorKey(second))).toEqual({ scale: 0.9, dock: "right" });
    expect(settings(tree).scale).toBe(0.9); expect(settings(tree).dock).toBe("right");
  });
  it("discards outdated monitor responses", async () => {
    const first = monitor("Internal"), second = monitor("External");
    vi.mocked(currentMonitor).mockResolvedValue(first); openSettings(); await settled();
    saveMonitorLayout(getMonitorKey(second), { scale: 0.7, dock: "right" });
    let finish!: (value: any) => void;
    vi.mocked(currentMonitor).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; })); emit("tauri://scale-change", null);
    vi.mocked(currentMonitor).mockResolvedValue(second); emit("tauri://scale-change", null); await settled();
    finish(first); const tree = await settled(); expect(settings(tree).scale).toBe(0.7); expect(settings(tree).dock).toBe("right");
  });
  it("prioritizes an already stalled session warning over initial periodic banter", () => {
    hooks.sessions = [{ ...createCat("busy", "codex", "coding").session, updatedAt: Date.now() - 180000 }];
    render(); const tree = render();
    expect(stage(tree).reactions.busy.text).toBe("No output for 3m—might be stuck?");
  });
  it("updates stalled sessions on a lightweight tick and warns once per episode", async () => {
    const now = Date.now(); hooks.sessions = [{ ...createCat("busy", "codex", "coding").session, updatedAt: now - 179000 }];
    let tree = render(); await settled();
    expect(stage(tree).reactions.busy?.text).not.toBe("No output for 3m—might be stuck?");
    vi.advanceTimersByTime(15000); tree = render(); tree = render();
    expect(stage(tree).nowMs).toBe(now + 15000); expect(stage(tree).reactions.busy.text).toBe("No output for 3m—might be stuck?");
    vi.advanceTimersByTime(15000); render(); tree = render(); expect(stage(tree).reactions.busy?.text).not.toBe("No output for 3m—might be stuck?");
    hooks.sessions = [{ ...hooks.sessions[0], updatedAt: Date.now() }]; render();
    vi.advanceTimersByTime(180000); render(); tree = render();
    expect(stage(tree).reactions.busy.text).toBe("No output for 3m—might be stuck?");
  });
  it("dismisses stall banter when disabled while retaining explicit pet reactions", () => {
    hooks.sessions = [{ ...createCat("busy", "codex", "coding").session, updatedAt: Date.now() - 180000 }];
    let tree = openSettings(); tree = render(); expect(stage(tree).reactions.busy.text).toContain("might be stuck");
    settings(tree).onBanter(); render(); tree = render(); expect(stage(tree).reactions).toEqual({});
    stage(tree).onPet(hooks.sessions[0]); tree = render(); expect(stage(tree).reactions.busy.pet).toBe(true);
  });
  it("remembers budgets across settings and the report, even when banter and quota HUD are disabled", async () => {
    stored.set("bosscat.banter", "false"); stored.set("bosscat.quotaHud", "false"); hooks.sessions = [createCat("busy", "codex", "coding").session];
    let tree = openSettings(); settings(tree).onDailyBudget(5); render(); tree = await settled();
    expect(stored.get("bosscat.dailyBudgetUsd")).toBe("5"); expect(stage(tree).overBudgetId).toBe("busy");
    tree = openReport(tree); expect(tree.props.children[2].props.dailyBudgetUsd).toBe(5);
    tree.props.children[2].props.onDailyBudget(25); tree = render(); expect(stored.get("bosscat.dailyBudgetUsd")).toBe("25"); expect(stage(tree).overBudgetId).toBeUndefined();
  });
  it("focuses the native urgent session from settings", async () => {
    const tree = openSettings(); settings(tree).onFocusUrgent(); await settled(); expect(invoke).toHaveBeenCalledWith("focus_urgent_session");
  });
});

describe("one-click native updates", () => {
  const release = { currentVersion: "0.7.0", latestVersion: "0.8.0", hasUpdate: true, releaseUrl: "https://example.com/release", buildId: "old", canAutoInstall: true };
  async function settled() { for (let i = 0; i < 6; i++) await Promise.resolve(); return render(); }
  const badge = (tree: ReturnType<typeof App>) => tree.props.children[0].props.children.find((node: any) => node?.props?.className?.startsWith("desktop-update-button"));
  function backend(install: () => Promise<any>, canAutoInstall = true) {
    vi.mocked(invoke).mockImplementation(async (command) => {
      if (command === "check_app_update") return { ...release, canAutoInstall };
      if (command === "install_app_update") return install();
      return command === "get_detected_agents" ? [] : false;
    });
  }
  it.each(["desktop", "settings"])("installs from %s, locks duplicate clicks, and displays every progress stage", async (entry) => {
    let finish!: (value: string) => void; const install = vi.fn(() => new Promise<string>((resolve) => { finish = resolve; })); backend(install);
    render(); let tree = await settled();
    if (entry === "desktop") badge(tree).props.onClick(); else { tree = openSettings(); settings(tree).onOpenUpdate(); }
    tree = render(); expect(badge(tree).props.disabled).toBe(true); expect(badge(tree).props.children).toBe("Downloading…");
    if (!tree.props.children[1]) tree = openSettings(); settings(tree).onOpenUpdate(); expect(install).toHaveBeenCalledOnce(); expect(settings(tree).installingUpdate).toBe(true);
    for (const [stageName, label] of [["downloading", "Downloading…"], ["verifying", "Verifying SHA-256…"], ["installing", "Installing…"], ["restarting", "Restarting…"]]) {
      emit("update-progress", { stage: stageName, message: "backend message" }); tree = render();
      expect(settings(tree).updateProgress.stage).toBe(stageName); expect(badge(tree).props.children).toBe(label); expect(tree.props.children[3].props.children).toBe(label);
    }
    finish("restarting"); tree = await settled(); expect(settings(tree).installingUpdate).toBe(false); expect(badge(tree).props.disabled).toBe(false);
    expect(vi.mocked(invoke).mock.calls.filter(([command]) => command === "open_update_url")).toHaveLength(0);
  });
  it("reports install failures, releases the guard, and retains an explicit release-page fallback", async () => {
    backend(async () => { throw Error("checksum mismatch"); }); render(); await settled();
    let tree = openSettings(); settings(tree).onOpenUpdate(); tree = await settled();
    expect(tree.props.children[3].props.children).toContain("checksum mismatch"); expect(tree.props.children[3].props.children).toContain("open the release page");
    expect(settings(tree).installingUpdate).toBe(false); expect(settings(tree).updateProgress).toBeNull();
    settings(tree).onReleasePage(); await settled(); expect(invoke).toHaveBeenCalledWith("open_update_url", { url: release.releaseUrl });
  });
  it("uses browser release fallback when automatic installation is unavailable and ignores idle progress", async () => {
    const install = vi.fn(); backend(install, false); render(); let tree = await settled();
    emit("update-progress", { stage: "installing", message: "stale" }); tree = render(); expect(badge(tree).props.children).toBe("↑ v0.8.0");
    badge(tree).props.onClick(); await settled(); expect(install).not.toHaveBeenCalled(); expect(invoke).toHaveBeenCalledWith("open_update_url", { url: release.releaseUrl });
  });
});
