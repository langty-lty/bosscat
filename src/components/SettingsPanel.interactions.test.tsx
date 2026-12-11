import { describe, expect, it, vi } from "vitest";
import { SettingsPanel } from "./SettingsPanel";
import { createCat } from "../demo/scenarios";
import { DEFAULT_PROVIDER_CHARACTERS } from "../preferences";

vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => [initial, vi.fn()],
  useRef: () => ({ current: null }),
  useEffect: () => {},
}));

function panel() {
  const noop = vi.fn();
  const props = {
    language: "en" as const, scale: 1, character: "whale" as const, skin: "tuxedo" as const,
    providerCharacters: DEFAULT_PROVIDER_CHARACTERS, sound: false, pinned: true, windowBusy: false, reel: false, liveError: "",
    cats: [createCat("first", "t3"), createCat("second", "codex")], activeId: "second", onSelect: vi.fn(),
    onScale: vi.fn(), onScaleDragStart: vi.fn(), onScaleDragEnd: vi.fn(), onCharacter: noop, onSkin: noop,
    onProviderCharacters: noop, onSound: noop, onPin: noop, onLanguage: noop, onReset: noop, onReel: noop, onClose: noop, onNotify: noop,
  };
  return { props, tree: SettingsPanel(props) };
}

describe("settings interactions", () => {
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
    const buttons = tree.props.children[2].props.children[1].props.children;
    expect(buttons).toHaveLength(2);
    expect(buttons[0].props["aria-pressed"]).toBe(false);
    expect(buttons[1].props["aria-pressed"]).toBe(true);
    buttons[1].props.onClick();
    expect(props.onSelect).toHaveBeenCalledExactlyOnceWith("second");
  });
});
