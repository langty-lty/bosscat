import { afterEach, describe, expect, it, vi } from "vitest";
import { useEffect } from "react";
import { QuickContextMenu } from "./QuickContextMenu";
import { translations } from "../i18n";

const ref = vi.hoisted(() => ({ current: null as any }));
vi.mock("react", () => ({ useEffect: vi.fn(), useRef: () => ref }));
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); ref.current = null; });
function menu(overrides: Partial<Parameters<typeof QuickContextMenu>[0]> = {}) {
  const props = { language: "en" as const, activeOnly: false, hoverFade: false, pomodoroRunning: false, pomodoroFormatted: "24:59", canHideTarget: false,
    onNextCharacter: vi.fn(), onActiveOnly: vi.fn(), onHoverFade: vi.fn(), onPomodoro: vi.fn(), onHide: vi.fn(), onSettings: vi.fn(), onClose: vi.fn(), ...overrides };
  const tree = QuickContextMenu(props);
  const buttons = tree.props.children.filter(Boolean) as any[];
  return { props, tree, buttons };
}
describe("quick action capsule", () => {
  it.each(["en", "zh-CN"] as const)("labels a compact toolbar and forwards one-click actions in %s", (language) => {
    const { tree, props, buttons } = menu({ language });
    expect(tree.props).toMatchObject({ className: "quick-menu", role: "toolbar", "aria-label": translations[language].quickActions });
    expect(buttons).toHaveLength(5);
    buttons[0].props.onClick(); expect(props.onNextCharacter).toHaveBeenCalledOnce();
    buttons[1].props.onClick(); expect(props.onActiveOnly).toHaveBeenCalledOnce();
    buttons[2].props.onClick(); expect(props.onHoverFade).toHaveBeenCalledOnce();
    buttons[3].props.onClick(); expect(props.onPomodoro).toHaveBeenCalledOnce();
    expect(buttons[3].props.children.join("")).toContain("25m");
    buttons[4].props.onClick(); expect(props.onClose).toHaveBeenCalledOnce(); expect(props.onSettings).toHaveBeenCalledOnce();
  });
  it("reflects toggle states and running focus time, and hides only a hideable target", () => {
    const { buttons, props } = menu({ activeOnly: true, hoverFade: true, pomodoroRunning: true, canHideTarget: true });
    expect(buttons.slice(1, 4).map((button) => button.props["aria-pressed"])).toEqual([true, true, true]);
    expect(buttons[3].props.children.join("")).toContain("24:59");
    buttons[4].props.onClick(); expect(props.onHide).toHaveBeenCalledOnce(); expect(props.onClose).toHaveBeenCalledOnce();
  });
  it("dismisses on Escape and outside pointerdown, keeps internal actions, and restores focus", () => {
    class FakeNode {}
    class FakeElement extends FakeNode { isConnected = true; focus = vi.fn(); }
    vi.stubGlobal("Node", FakeNode); vi.stubGlobal("HTMLElement", FakeElement);
    const previous = new FakeElement(); const first = new FakeElement(); const inside = new FakeNode();
    const doc = Object.assign(new EventTarget(), { activeElement: previous });
    vi.stubGlobal("document", doc);
    const { props, tree } = menu();
    ref.current = { querySelector: () => first, contains: (node: unknown) => node === inside };
    const cleanup = vi.mocked(useEffect).mock.lastCall![0]();
    expect(first.focus).toHaveBeenCalledOnce();
    const sendPointer = (target: unknown) => { const event = new Event("pointerdown"); Object.defineProperty(event, "target", { value: target }); doc.dispatchEvent(event); };
    sendPointer(inside); expect(props.onClose).not.toHaveBeenCalled();
    sendPointer(new FakeNode()); expect(props.onClose).toHaveBeenCalledOnce();
    doc.dispatchEvent(Object.assign(new Event("keydown"), { key: "Enter" })); expect(props.onClose).toHaveBeenCalledOnce();
    doc.dispatchEvent(Object.assign(new Event("keydown"), { key: "Escape" })); expect(props.onClose).toHaveBeenCalledTimes(2);
    const event = { preventDefault: vi.fn(), stopPropagation: vi.fn() }; tree.props.onContextMenu(event); tree.props.onPointerDown(event);
    expect(event.preventDefault).toHaveBeenCalledOnce(); expect(event.stopPropagation).toHaveBeenCalledTimes(2);
    if (typeof cleanup === "function") cleanup();
    expect(previous.focus).toHaveBeenCalledOnce(); sendPointer(null); expect(props.onClose).toHaveBeenCalledTimes(2);
  });
});
