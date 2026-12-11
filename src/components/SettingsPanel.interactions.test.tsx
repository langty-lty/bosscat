import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsPanel } from "./SettingsPanel";
import { createCat } from "../demo/scenarios";
import { mergeKnownAgents, setAgentHidden } from "../preferences";
import { DOCK_MODES } from "../types/agent";

const form = vi.hoisted(() => ({ name: "" }));
afterEach(() => { form.name = ""; });
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => initial === "" ? [form.name, (value: string) => { form.name = value; }] : [initial, vi.fn()],
  useRef: () => ({ current: null }),
  useEffect: () => {},
}));

const recognized = mergeKnownAgents({}, [{ key: "dsh", name: "DSH" }, { key: "workbuddy", name: "WorkBuddy" }]);

function panel(overrides: Partial<Parameters<typeof SettingsPanel>[0]> = {}) {
  const noop = vi.fn();
  const props = {
    language: "en" as const, scale: 1, dock: "right" as const, onDock: vi.fn(), character: "whale" as const, skin: "tuxedo" as const,
    knownAgents: recognized, onlineAgentKeys: ["dsh"], sound: false, pinned: true, windowBusy: false, reel: false, liveError: "",
    cats: [createCat("first", "t3"), createCat("second", "codex")], activeId: "second", onSelect: vi.fn(),
    onScale: vi.fn(), onScaleDragStart: vi.fn(), onScaleDragEnd: vi.fn(), onCharacter: noop, onSkin: noop,
    onKnownAgents: noop, onToggleHidden: vi.fn(), onSound: noop, onPin: noop, onLanguage: noop, onReset: noop, onReel: noop, onClose: noop, onNotify: noop,
    ...overrides,
  };
  return { props, tree: SettingsPanel(props) };
}

describe("settings interactions", () => {
  it("selects all five dock positions with one click", () => {
    const { props, tree } = panel();
    const buttons = tree.props.children[1].props.children[3].props.children[1].props.children;
    expect(buttons).toHaveLength(5);
    buttons.forEach((button: any, i: number) => {
      expect(button.props["aria-pressed"]).toBe(DOCK_MODES[i] === "right");
      button.props.onClick(); expect(props.onDock).toHaveBeenLastCalledWith(DOCK_MODES[i]);
    });
  });
  it("edits recognized characters and palettes, and only forgets offline AIs", () => {
    const { props, tree } = panel();
    const rows = tree.props.children[2].props.children[5].props.children[1].props.children;
    expect(rows.map((row: any) => row.key)).toEqual(["dsh", "workbuddy"]);
    expect(rows[0].props.children[1]).toBe(false);
    const controls = rows[0].props.children[0].props.children;
    controls[1].props.children[0].props.onChange({ target: { value: "lobster" } });
    expect(props.onKnownAgents).toHaveBeenLastCalledWith({ ...recognized, dsh: { ...recognized.dsh, character: "lobster" } });
    controls[2].props.children[3].props.onClick();
    expect(props.onKnownAgents).toHaveBeenLastCalledWith({ ...recognized, dsh: { ...recognized.dsh, skin: "sakura" } });
    rows[1].props.children[1].props.onClick();
    expect(props.onKnownAgents).toHaveBeenLastCalledWith({ dsh: recognized.dsh });
  });
  it("keeps recognized AIs in name order as lastSeen ticks, with online AIs first", () => {
    const known = mergeKnownAgents({}, [{ key: "t3", name: "T3 Code" }, { key: "gemini", name: "Gemini" }, { key: "codex", name: "Codex" }]);
    const order = () => panel({ knownAgents: known, onlineAgentKeys: ["t3", "gemini"] }).tree.props.children[2].props.children[5].props.children[1].props.children.map((row: any) => row.key);
    for (const key of ["t3", "gemini", "t3"]) {
      known[key].lastSeen += 1200;
      expect(order()).toEqual(["gemini", "t3", "codex"]);
    }
  });
  it("adds arbitrary tools and ignores empty or unusable names", () => {
    const { props } = panel();
    const addForm = () => SettingsPanel(props).props.children[2].props.children[5].props.children[2].props;
    const event = { preventDefault: vi.fn() };
    for (const name of ["", "   ", "?!"]) {
      addForm().children[0].props.onChange({ target: { value: name } });
      addForm().onSubmit(event);
    }
    expect(props.onKnownAgents).not.toHaveBeenCalled();
    addForm().children[0].props.onChange({ target: { value: "MyCI" } });
    addForm().onSubmit(event);
    expect(props.onKnownAgents).toHaveBeenLastCalledWith(expect.objectContaining({ myci: { key: "myci", name: "MyCI", character: expect.any(String), lastSeen: 0 } }));
    expect(form.name).toBe("");
  });
  it.each(["onPointerUp", "onPointerCancel", "onLostPointerCapture", "onMouseUp", "onBlur"])("ends scale dragging on %s", (event) => {
    const { props, tree } = panel();
    const slider = tree.props.children[1].props.children[2].props;
    slider.onPointerDown();
    slider.onChange({ target: { value: "80" } });
    slider[event]();
    expect(props.onScaleDragStart).toHaveBeenCalledOnce();
    expect(props.onScale).toHaveBeenCalledWith(0.8);
    expect(props.onScaleDragEnd).toHaveBeenCalledOnce();
  });
  it("shows and selects the second desk in the target switcher", () => {
    const { props, tree } = panel();
    const buttons = tree.props.children[2].props.children[1].props.children[0];
    expect(buttons).toHaveLength(2);
    expect(buttons[0].props["aria-pressed"]).toBe(false);
    expect(buttons[1].props["aria-pressed"]).toBe(true);
    buttons[1].props.onClick();
    expect(props.onSelect).toHaveBeenCalledExactlyOnceWith("second");
  });
  it("hides visible AIs and restores hidden ones with one click", () => {
    const { props, tree } = panel({ knownAgents: setAgentHidden(recognized, "dsh", true) });
    const rows = tree.props.children[2].props.children[5].props.children[1].props.children;
    rows.forEach((row: any, i: number) => {
      const button = row.props.children[0].props.children[1].props.children[1];
      expect(button.props["aria-pressed"]).toBe(i === 0);
      expect(button.props["aria-label"]).toBe(i === 0 ? "Restore DSH" : "Hide WorkBuddy");
      button.props.onClick();
      expect(props.onToggleHidden).toHaveBeenLastCalledWith(i === 0 ? "dsh" : "workbuddy");
    });
    expect(props.onKnownAgents).not.toHaveBeenCalled();
  });
  it("offers a quick hide button even for a single live desk", () => {
    const { props, tree } = panel({ cats: [createCat("only", "dsh")], activeId: "only" });
    const button = tree.props.children[2].props.children[1].props.children[1];
    expect(button.props["aria-label"]).toBe("Hide Dsh");
    button.props.onClick();
    expect(props.onToggleHidden).toHaveBeenCalledExactlyOnceWith("dsh");
  });
  it.each([true, false])("does not offer quick hide for a demo or idle desk (demo=%s)", (reel) => {
    const { tree } = panel({ reel, cats: [createCat(reel ? "demo" : "bosscat-idle", "dsh")], activeId: reel ? "demo" : "bosscat-idle" });
    expect(tree.props.children[2].props.children[1]).toBe(false);
  });
});
