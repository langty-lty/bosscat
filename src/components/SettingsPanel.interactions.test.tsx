import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsPanel } from "./SettingsPanel";
import { createCat } from "../demo/scenarios";
import { getInitialKnownAgents, mergeKnownAgents, setAgentHidden } from "../preferences";
import { CHARACTER_IDS, DOCK_MODES } from "../types/agent";
import { translations } from "../i18n";
import * as custom from "../cat/customCharacters";

const hooks = vi.hoisted(() => ({ index: 0, slots: [] as any[] }));
afterEach(() => { hooks.slots = []; hooks.index = 0; vi.unstubAllGlobals(); vi.restoreAllMocks(); });
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const index = hooks.index++;
    if (!(index in hooks.slots)) hooks.slots[index] = typeof initial === "function" ? initial() : initial;
    return [hooks.slots[index], (value: unknown) => { hooks.slots[index] = typeof value === "function" ? value(hooks.slots[index]) : value; }];
  },
  useRef: () => ({ current: null }),
  useEffect: () => {},
}));

function nodes(tree: any): any[] {
  if (!tree || typeof tree !== "object") return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return [tree, ...nodes(tree.props?.children)];
}
const find = (tree: any, test: (node: any) => boolean) => nodes(tree).find(test)!;
const byClass = (tree: any, name: string) => find(tree, (node) => node.props?.className === name);
const byLabel = (tree: any, label: string) => find(tree, (node) => node.props?.["aria-label"] === label);

const recognized = mergeKnownAgents({}, [{ key: "dsh", name: "DSH" }, { key: "workbuddy", name: "WorkBuddy" }]);

function panel(overrides: Partial<Parameters<typeof SettingsPanel>[0]> = {}, tab = "cast") {
  const props = {
    language: "en" as const, scale: 1, dock: "right" as const, onDock: vi.fn(), character: "whale" as const, skin: "tuxedo" as const,
    knownAgents: recognized, onlineAgentKeys: ["dsh"], sound: false, pinned: true, windowBusy: false, liveError: "",
    cats: [createCat("first", "gemini"), createCat("second", "codex")], activeId: "second", onSelect: vi.fn(),
    banterEnabled: true, followKeyboard: true, autostart: false, ghostMode: false,
    onBanter: vi.fn(), onFollowKeyboard: vi.fn(), onAutostart: vi.fn(), onGhostMode: vi.fn(),
    onScale: vi.fn(), onScaleDragStart: vi.fn(), onScaleDragEnd: vi.fn(), onCharacter: vi.fn(), onSkin: vi.fn(),
    onKnownAgents: vi.fn(), onToggleHidden: vi.fn(), onSound: vi.fn(), onPin: vi.fn(), onLanguage: vi.fn(), onReset: vi.fn(), onClose: vi.fn(), onNotify: vi.fn(),
    ...overrides,
  };
  const render = () => { hooks.index = 0; return SettingsPanel(props); };
  let tree = render();
  if (tab !== "cast") { find(tree, (node) => node.props?.id === `settings-tab-${tab}`).props.onClick(); tree = render(); }
  return { props, tree, render };
}

describe("compact settings pages", () => {
  function customStorage() {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
    custom.getCustomCharacters();
    return storage;
  }
  it("imports and immediately activates a single PNG from the third cast category", async () => {
    customStorage();
    const png = "data:image/png;base64,YQ==";
    vi.spyOn(custom, "prepareCustomPngDataUrl").mockResolvedValue(png);
    const { props, render } = panel();
    byClass(render(), "character-tabs").props.children[1].props.onClick();
    byLabel(render(), "Character name").props.onChange({ target: { value: "My cat" } });
    const file = { type: "image/png", name: "cat.png" };
    byLabel(render(), "idleImage").props.onChange({ target: { files: [file] } });
    const form = find(render(), (node) => node.type === "form");
    const reset = vi.fn();
    form.props.onSubmit({ preventDefault: vi.fn(), currentTarget: { reset } });
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(custom.prepareCustomPngDataUrl).toHaveBeenCalledExactlyOnceWith(file);
    const entry = custom.getCustomCharacters()[0];
    expect(entry).toMatchObject({ name: "My cat", idleImage: png });
    expect(props.onCharacter).toHaveBeenCalledWith(entry.id);
    expect(reset).toHaveBeenCalledOnce();
    expect(byLabel(render(), "Character name").props.value).toBe("");
  });
  it("shows custom AIs in an optgroup and falls back all references on deletion", () => {
    customStorage();
    const entry = custom.saveCustomCharacter({ name: "My cat", idleImage: "data:image/png;base64,YQ==" });
    const registry = { ...recognized, dsh: { ...recognized.dsh, character: entry.id } };
    const { props, render } = panel({ character: entry.id, knownAgents: registry }, "ais");
    const select = byLabel(render(), "DSH");
    const group = nodes(select).find((node) => node.props?.label === "自定义 / Custom");
    expect(group.props.children[0].props.value).toBe(entry.id);
    select.props.onChange({ target: { value: entry.id } });
    expect(props.onKnownAgents).toHaveBeenLastCalledWith(registry);
    find(render(), (node) => node.props?.id === "settings-tab-cast").props.onClick();
    byLabel(render(), "Delete My cat").props.onClick();
    expect(props.onCharacter).toHaveBeenLastCalledWith("overtime-cat");
    expect(props.onKnownAgents).toHaveBeenLastCalledWith({ ...recognized, dsh: { ...recognized.dsh, character: "overtime-cat" } });
    expect(custom.getCustomCharacters()).toEqual([]);
  });
  it.each(["en", "zh-CN"] as const)("switches all four tabs with exactly one active page in %s", (language) => {
    const { render } = panel({ language });
    let tree = render();
    for (const id of ["cast", "layout", "ais", "prefs"] as const) {
      const tab = find(tree, (node) => node.props?.id === `settings-tab-${id}`);
      expect(tab.props.children[0]).toBe(translations[language].settingsTabs[id]);
      tab.props.onClick(); tree = render();
      expect(find(tree, (node) => node.props?.role === "tabpanel").props.id).toBe(`settings-page-${id}`);
      expect(nodes(tree).filter((node) => node.props?.role === "tab" && node.props["aria-selected"])).toHaveLength(1);
      expect(nodes(tree).filter((node) => node.props?.className === "settings-section")).toHaveLength(1);
      expect(Boolean(byClass(tree, "preference-buttons"))).toBe(id === "prefs");
      expect(Boolean(byClass(tree, "provider-cast"))).toBe(id === "ais");
      expect(Boolean(find(tree, (node) => node.props?.id === "pet-scale"))).toBe(id === "layout");
    }
  });
  it("supports arrow/Home/End tab navigation and Escape closing", () => {
    const { props, render } = panel();
    let tree = render(); const focus = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    for (const [key, id, index] of [["ArrowLeft", "prefs", 3], ["Home", "cast", 0], ["ArrowRight", "layout", 1], ["End", "prefs", 3]] as const) {
      byClass(tree, "settings-tabs").props.onKeyDown({ key, preventDefault: vi.fn(), currentTarget: { querySelectorAll: () => focus.map((fn) => ({ focus: fn })) } });
      tree = render();
      expect(find(tree, (node) => node.props?.role === "tabpanel").props.id).toBe(`settings-page-${id}`);
      expect(focus[index]).toHaveBeenCalled();
    }
    tree.props.onKeyDown({ key: "Escape", stopPropagation: vi.fn() });
    expect(props.onClose).toHaveBeenCalledOnce();
  });
  it("selects all five dock positions, presets and slider from Layout", () => {
    const { props, tree } = panel({}, "layout");
    const buttons = byClass(tree, "dock-pills").props.children;
    expect(buttons).toHaveLength(5);
    buttons.forEach((button: any, i: number) => {
      expect(button.props["aria-pressed"]).toBe(DOCK_MODES[i] === "right");
      button.props.onClick(); expect(props.onDock).toHaveBeenLastCalledWith(DOCK_MODES[i]);
    });
    byClass(tree, "size-presets").props.children.forEach((button: any, i: number) => {
      button.props.onClick(); expect(props.onScale).toHaveBeenLastCalledWith([0.75, 1, 1.3][i]);
    });
  });
  it.each(["onPointerUp", "onPointerCancel", "onLostPointerCapture", "onMouseUp", "onBlur"])("ends scale dragging on %s", (event) => {
    const { props, tree } = panel({}, "layout");
    const slider = find(tree, (node) => node.props?.id === "pet-scale").props;
    slider.onPointerDown(); slider.onChange({ target: { value: "80" } }); slider[event]();
    expect(props.onScaleDragStart).toHaveBeenCalledOnce();
    expect(props.onScale).toHaveBeenCalledWith(0.8);
    expect(props.onScaleDragEnd).toHaveBeenCalledOnce();
  });
  it("selects a target pet, switches cast categories and chooses a palette", () => {
    const { props, tree, render } = panel();
    const buttons = byClass(tree, "target-switcher").props.children[0];
    expect(buttons).toHaveLength(2);
    expect(buttons[0].props["aria-pressed"]).toBe(false); expect(buttons[1].props["aria-pressed"]).toBe(true);
    buttons[1].props.onClick(); expect(props.onSelect).toHaveBeenCalledExactlyOnceWith("second");
    byClass(tree, "character-tabs").props.children[0][0].props.onClick();
    const cast = render();
    const lobster = byClass(cast, "character-pills").props.children.find((button: any) => button.key === "lobster");
    lobster.props.onClick(); expect(props.onCharacter).toHaveBeenCalledWith("lobster");
    byClass(cast, "palette-dots").props.children[3].props.onClick(); expect(props.onSkin).toHaveBeenCalledWith("sakura");
  });
  it("edits recognized characters and palettes, groups all 14 options, and only forgets offline AIs", () => {
    const { props, tree } = panel({}, "ais");
    const rows = byClass(tree, "provider-cast").props.children;
    expect(rows.map((row: any) => row.key)).toEqual(["dsh", "workbuddy"]);
    expect(rows[0].props.children[1]).toBe(false);
    const select = byLabel(tree, "DSH");
    const groups = select.props.children.flat().filter(Boolean);
    expect(groups).toHaveLength(2);
    expect(groups.flatMap((group: any) => group.props.children.map((option: any) => option.props.value)).sort()).toEqual([...CHARACTER_IDS].sort());
    select.props.onChange({ target: { value: "lobster" } });
    expect(props.onKnownAgents).toHaveBeenLastCalledWith({ ...recognized, dsh: { ...recognized.dsh, character: "lobster" } });
    byLabel(tree, "DSH: Sakura Blue").props.onClick();
    expect(props.onKnownAgents).toHaveBeenLastCalledWith({ ...recognized, dsh: { ...recognized.dsh, skin: "sakura" } });
    byLabel(tree, "Forget WorkBuddy").props.onClick();
    expect(props.onKnownAgents).toHaveBeenLastCalledWith({ dsh: recognized.dsh });
  });
  it("keeps recognized AIs in name order as lastSeen ticks, with online AIs first", () => {
    const known = mergeKnownAgents({}, [{ key: "claude", name: "Claude Code" }, { key: "gemini", name: "Gemini" }, { key: "codex", name: "Codex" }]);
    const { props, render } = panel({ knownAgents: known, onlineAgentKeys: ["claude", "gemini"] }, "ais");
    for (const key of ["claude", "gemini", "claude"]) {
      props.knownAgents[key].lastSeen += 1200;
      expect(byClass(render(), "provider-cast").props.children.map((row: any) => row.key)).toEqual(["claude", "gemini", "codex"]);
    }
  });
  it("does not show a stale offline T3 row after loading saved agents", () => {
    const known = mergeKnownAgents({}, [{ key: "t3", name: "T3 Code" }, { key: "gemini", name: "Gemini" }]);
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "bosscat.knownAgents" ? JSON.stringify(known) : null });
    const { tree } = panel({ knownAgents: getInitialKnownAgents(), onlineAgentKeys: ["gemini"] }, "ais");
    const rows = byClass(tree, "provider-cast").props.children;
    expect(rows.map((row: any) => row.key)).toEqual(["gemini"]);
    expect(byLabel(tree, "T3 Code")).toBeUndefined();
    expect(byLabel(tree, "Gemini")).toBeDefined();
  });
  it("adds arbitrary tools and ChatGPT and ignores empty or unusable names", () => {
    const { props, render } = panel({}, "ais");
    const form = () => byClass(render(), "add-agent").props;
    const event = { preventDefault: vi.fn() };
    for (const name of ["", "   ", "?!"]) { form().children[0].props.onChange({ target: { value: name } }); form().onSubmit(event); }
    expect(props.onKnownAgents).not.toHaveBeenCalled();
    form().children[0].props.onChange({ target: { value: "MyCI" } }); form().onSubmit(event);
    expect(props.onKnownAgents).toHaveBeenLastCalledWith(expect.objectContaining({ myci: expect.objectContaining({ key: "myci", name: "MyCI" }) }));
    expect(form().children[0].props.value).toBe("");
    form().children[0].props.onChange({ target: { value: "ChatGPT" } }); form().onSubmit(event);
    expect(props.onKnownAgents).toHaveBeenLastCalledWith(expect.objectContaining({ chatgpt: expect.objectContaining({ character: "gpt-girl" }) }));
  });
  it.each(["en", "zh-CN"] as const)("hides and restores AIs and keeps a hidden badge on the tab in %s", (language) => {
    const t = translations[language];
    const { props, tree } = panel({ language, knownAgents: setAgentHidden(recognized, "dsh", true) }, "ais");
    expect(byClass(tree, "tab-badge").props["aria-label"]).toBe(t.hiddenCount.replace("{count}", "1"));
    byLabel(tree, `${t.restoreAI} DSH`).props.onClick(); expect(props.onToggleHidden).toHaveBeenLastCalledWith("dsh");
    byLabel(tree, `${t.hideAI} WorkBuddy`).props.onClick(); expect(props.onToggleHidden).toHaveBeenLastCalledWith("workbuddy");
    expect(props.onKnownAgents).not.toHaveBeenCalled();
  });
  it("offers a quick hide button even for a single live desk", () => {
    const { props, tree } = panel({ cats: [createCat("only", "dsh")], activeId: "only" });
    byLabel(tree, "Hide Dsh").props.onClick(); expect(props.onToggleHidden).toHaveBeenCalledExactlyOnceWith("dsh");
  });
  it("does not offer quick hide for an idle desk", () => {
    const { tree } = panel({ cats: [createCat("bosscat-idle", "dsh")], activeId: "bosscat-idle" });
    expect(byClass(tree, "target-switcher")).toBeUndefined();
  });
  it.each(["en", "zh-CN"] as const)("renders all preferences and only keeps the collapsed Hooks section in %s", (language) => {
    const { props, tree } = panel({ language }, "prefs");
    const buttons = byClass(tree, "preference-buttons").props.children;
    expect(buttons).toHaveLength(8);
    const handlers = [props.onSound, props.onPin, props.onBanter, props.onFollowKeyboard, props.onAutostart, props.onGhostMode, props.onLanguage, props.onReset];
    buttons.forEach((button: any, i: number) => { button.props.onClick(); expect(handlers[i]).toHaveBeenCalledOnce(); });
    expect(buttons.slice(0, 6).map((button: any) => button.props["aria-checked"])).toEqual([false, true, true, true, false, false]);
    expect(buttons.slice(0, 6).every((button: any) => button.props.role === "switch" && button.props.title.length > 0)).toBe(true);
    const details = nodes(tree).filter((node) => node.type === "details");
    expect(details).toHaveLength(1);
    expect(details[0].props.className).toBe("connect-panel");
    expect(details[0].props.open).toBeUndefined();
    expect(details[0].props.children[0].props.children).toBe(language === "zh-CN" ? "连接更多 AI (Hooks)" : "Connect more AIs (Hooks)");
    expect(byClass(tree, "preview-button")).toBeUndefined();
  });
});
