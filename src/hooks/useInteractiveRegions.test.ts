import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { collectInteractiveRegions, computeTightCanvasRect, useInteractiveRegions, type InteractiveRegion } from "./useInteractiveRegions";
import type { DockMode } from "../types/agent";

const lastSent = vi.hoisted(() => ({ current: null as string | null }));
vi.mock("react", () => ({ useEffect: vi.fn(), useRef: () => lastSent }));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: vi.fn(() => true), invoke: vi.fn().mockResolvedValue(undefined) }));

function element(selector: string, rect: InteractiveRegion) {
  return Object.assign(new EventTarget(), {
    rect, hovered: false, focused: false,
    getBoundingClientRect() { return this.rect; },
    matches(selectors: string) {
      if (selectors === ":hover") return this.hovered;
      if (selectors === ":focus-within") return this.focused;
      return selectors.split(/,\s*/).includes(selector);
    },
  });
}
function fixture(...elements: ReturnType<typeof element>[]) {
  const shell = element(".desk-shell", { x: 0, y: 0, width: 300, height: 300 });
  const root = {
    querySelectorAll: (selector: string) => elements.filter((item) => item.matches(selector)),
    querySelector: (selector: string) => selector === ".desk-shell" ? shell : elements.find((item) => item.matches(selector)) ?? null,
  } as unknown as HTMLElement;
  return { root, shell };
}

const canvasRect = { x: 10, y: 20, width: 200, height: 100 };
describe("tight canvas regions", () => {
  it.each<[DockMode, InteractiveRegion]>([
    ["right", { x: 54, y: 28, width: 156, height: 84 }],
    ["left", { x: 10, y: 28, width: 156, height: 84 }],
    ["top", { x: 38, y: 20, width: 144, height: 88 }],
    ["bottom", { x: 26, y: 34, width: 168, height: 86 }],
    ["free", { x: 26, y: 34, width: 168, height: 86 }],
  ])("leaves the transparent margins outside the %s character", (dock, expected) => {
    expect(computeTightCanvasRect(canvasRect, dock)).toEqual(expected);
  });
});

describe("interactive region collection", () => {
  it("excludes the hidden toolbar and its transparent approach area", () => {
    const { root } = fixture(element(".cat-canvas-wrap", canvasRect), element(".mini-toolbar", { x: 70, y: 0, width: 60, height: 15 }));
    expect(collectInteractiveRegions(root, "free", false)).toEqual([{ x: 26, y: 34, width: 168, height: 86 }]);
  });
  it.each([false, true])("includes each cat, padded pills and alerts, full panels and toasts with toolbar visible=%s", (toolbarVisible) => {
    const { root } = fixture(
      element(".cat-canvas-wrap", canvasRect),
      element(".cat-canvas-wrap", { ...canvasRect, x: 210 }),
      element(".session-pill", { x: 30, y: 110, width: 90, height: 20 }),
      element(".alert-hit", { x: 140, y: 0, width: 60, height: 25 }),
      element(".settings-panel", { x: 410, y: 10, width: 336, height: 200 }),
      element(".boss-report", { x: 410, y: 220, width: 820, height: 300 }),
      element(".toast", { x: 20, y: 530, width: 150, height: 30 }),
      element(".mini-toolbar", { x: 70, y: 0, width: 60, height: 15 }),
    );
    const regions = collectInteractiveRegions(root, "free", toolbarVisible);
    expect(regions).toEqual(expect.arrayContaining([
      { x: 26, y: 34, width: 168, height: 86 },
      { x: 226, y: 34, width: 168, height: 86 },
      { x: 28, y: 108, width: 94, height: 24 },
      { x: 138, y: -2, width: 64, height: 29 },
      { x: 410, y: 10, width: 336, height: 200 },
      { x: 410, y: 220, width: 820, height: 300 },
      { x: 20, y: 530, width: 150, height: 30 },
    ]));
    expect(regions.some((rect) => rect.x === 70 && rect.y === 0 && rect.width === 60 && rect.height === 15)).toBe(toolbarVisible);
  });
  it("keeps a narrow continuous path from the first character to the visible toolbar", () => {
    const { root } = fixture(element(".cat-canvas-wrap", canvasRect), element(".mini-toolbar", { x: 70, y: 0, width: 60, height: 15 }));
    const regions = collectInteractiveRegions(root, "free", true);
    const contains = (x: number, y: number) => regions.some((rect) => x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height);
    for (let y = 1; y <= 34; y++) expect(contains(100, y)).toBe(true);
    expect(contains(30, 25)).toBe(false);
  });
  it("filters zero-sized elements before padding and rounds all coordinates to pixels", () => {
    const { root } = fixture(
      element(".cat-canvas-wrap", { x: 1, y: 2, width: 0, height: 20 }),
      element(".session-pill", { x: 2, y: 3, width: 10, height: 0 }),
      element(".alert-hit", { x: 10.4, y: 20.6, width: 30.4, height: 40.6 }),
      element(".settings-panel", { x: 50.4, y: 60.6, width: 70.4, height: 80.6 }),
      element(".toast", { x: 1, y: 2, width: 0.1, height: 0.1 }),
      element(".mini-toolbar", { x: 0, y: 0, width: 0, height: 0 }),
    );
    expect(collectInteractiveRegions(root, "free", true)).toEqual([
      { x: 8, y: 19, width: 34, height: 45 },
      { x: 50, y: 61, width: 70, height: 81 },
    ]);
  });
});

let observerCallbacks: (() => void)[];
const observe = vi.fn();
const disconnect = vi.fn();
const cleanups: (() => void)[] = [];
function mount(root: HTMLElement, dock: DockMode = "free", deps: unknown[] = []) {
  useInteractiveRegions({ current: root }, dock, deps);
  const cleanup = vi.mocked(useEffect).mock.calls.at(-1)![0]();
  if (typeof cleanup === "function") cleanups.push(cleanup);
}
beforeEach(() => {
  lastSent.current = null;
  observerCallbacks = [];
  vi.mocked(isTauri).mockReturnValue(true);
  vi.mocked(invoke).mockResolvedValue(undefined);
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { observerCallbacks.push(callback); }
    observe = observe;
    disconnect = disconnect;
  });
});
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("interactive region reporting", () => {
  it("never sends desktop IPC in a browser preview", () => {
    const { root } = fixture(element(".cat-canvas-wrap", canvasRect));
    vi.mocked(isTauri).mockReturnValue(false);
    mount(root);
    expect(invoke).not.toHaveBeenCalled();
    expect(observerCallbacks).toHaveLength(0);
  });
  it("deduplicates observer, window resize and unchanged dependency measurements", () => {
    const canvas = element(".cat-canvas-wrap", canvasRect);
    const { root } = fixture(canvas);
    mount(root);
    expect(invoke).toHaveBeenCalledExactlyOnceWith("set_interactive_regions", { regions: [{ x: 26, y: 34, width: 168, height: 86 }] });
    expect(observe).toHaveBeenCalledWith(root);
    expect(observe).toHaveBeenCalledWith(canvas);
    observerCallbacks[0](); observerCallbacks[0]();
    window.dispatchEvent(new Event("resize"));
    cleanups.pop()!();
    mount(root, "free", [true]);
    expect(invoke).toHaveBeenCalledOnce();
    canvas.rect = { ...canvasRect, x: 20 };
    observerCallbacks.at(-1)!();
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(vi.mocked(invoke).mock.lastCall).toEqual(["set_interactive_regions", { regions: [{ x: 36, y: 34, width: 168, height: 86 }] }]);
  });
  it("activates the toolbar on enter, retains it across layout changes and releases it on leave", () => {
    const toolbar = element(".mini-toolbar", { x: 70, y: 0, width: 60, height: 15 });
    const { root, shell } = fixture(element(".cat-canvas-wrap", canvasRect), toolbar);
    mount(root);
    shell.hovered = true;
    shell.dispatchEvent(new Event("mouseenter"));
    expect(vi.mocked(invoke).mock.lastCall?.[1]).toEqual({ regions: collectInteractiveRegions(root, "free", true) });
    cleanups.pop()!();
    mount(root, "free", [true]);
    expect(invoke).toHaveBeenCalledTimes(2);
    shell.hovered = false;
    shell.dispatchEvent(new Event("mouseleave"));
    expect(invoke).toHaveBeenCalledTimes(3);
    expect(vi.mocked(invoke).mock.lastCall?.[1]).toEqual({ regions: collectInteractiveRegions(root, "free", false) });
  });
  it("keeps a keyboard-focused toolbar interactive and measures its final transition position", () => {
    const toolbar = element(".mini-toolbar", { x: 70, y: 0, width: 60, height: 15 });
    const { root, shell } = fixture(element(".cat-canvas-wrap", canvasRect), toolbar);
    mount(root);
    toolbar.focused = true;
    shell.dispatchEvent(new Event("focusin"));
    expect(invoke).toHaveBeenCalledTimes(2);
    toolbar.rect = { ...toolbar.rect, y: 3 };
    toolbar.dispatchEvent(new Event("transitionend"));
    expect(invoke).toHaveBeenCalledTimes(3);
    toolbar.focused = false;
    shell.dispatchEvent(new Event("focusout"));
    expect(vi.mocked(invoke).mock.lastCall?.[1]).toEqual({ regions: collectInteractiveRegions(root, "free", false) });
  });
  it("disconnects observers and removes resize, hover and transition listeners", () => {
    const toolbar = element(".mini-toolbar", { x: 70, y: 0, width: 60, height: 15 });
    const { root, shell } = fixture(element(".cat-canvas-wrap", canvasRect), toolbar);
    mount(root);
    cleanups.pop()!();
    expect(disconnect).toHaveBeenCalledOnce();
    window.dispatchEvent(new Event("resize"));
    shell.dispatchEvent(new Event("mouseenter"));
    toolbar.dispatchEvent(new Event("transitionend"));
    observerCallbacks[0]();
    expect(invoke).toHaveBeenCalledOnce();
  });
  it("allows a later measurement to retry failed IPC without an unhandled rejection", async () => {
    const { root } = fixture(element(".cat-canvas-wrap", canvasRect));
    vi.mocked(invoke).mockRejectedValueOnce(new Error("unavailable"));
    mount(root);
    await Promise.resolve();
    observerCallbacks[0]();
    await Promise.resolve();
    expect(invoke).toHaveBeenCalledTimes(2);
    observerCallbacks[0]();
    expect(invoke).toHaveBeenCalledTimes(2);
  });
});
