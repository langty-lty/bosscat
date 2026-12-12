import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { collectControlRegions, collectInteractiveRegions, computeTightCanvasRect, useInteractiveRegions, type InteractiveRegion } from "./useInteractiveRegions";
import type { DockMode } from "../types/agent";

const lastSent = vi.hoisted(() => ({ current: null as string | null }));
vi.mock("react", () => ({ useEffect: vi.fn(), useRef: () => lastSent }));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: vi.fn(() => true), invoke: vi.fn().mockResolvedValue(undefined) }));

function element(selector: string, rect: InteractiveRegion) {
  const attributes = new Map<string, string>();
  return Object.assign(new EventTarget(), {
    rect, hovered: false, focused: false, expanded: false,
    setAttribute: (name: string, value: string) => attributes.set(name, value),
    getAttribute: (name: string) => attributes.get(name) ?? null,
    removeAttribute: (name: string) => attributes.delete(name),
    getBoundingClientRect() { return this.rect; },
    matches(selectors: string) {
      if (selectors === ":hover") return this.hovered;
      if (selectors === ":focus-within") return this.focused;
      if (selectors === ".is-expanded") return this.expanded;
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
  it.each([false, true])("keeps the desktop update badge clickable with four-pixel padding, toolbar visible=%s", (toolbarVisible) => {
    const { root } = fixture(element(".desktop-update-button", { x: 280, y: 90, width: 70, height: 22 }));
    expect(collectInteractiveRegions(root, "free", toolbarVisible)).toEqual([{ x: 276, y: 86, width: 78, height: 30 }]);
  });
  it("keeps the running coffee timer clickable outside canvas bounds", () => {
    const rect = { x: 310, y: 100, width: 65, height: 22 };
    const { root } = fixture(element(".pomodoro-pill", rect));
    expect(collectInteractiveRegions(root, "free", false)).toEqual([rect]);
  });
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
    expect(regions.some((rect) => rect.x === 62 && rect.y === -8 && rect.width === 76 && rect.height === 31)).toBe(toolbarVisible);
  });
  it("covers the full transition band for diagonal approaches to the padded toolbar", () => {
    const { root } = fixture(element(".cat-canvas-wrap", canvasRect), element(".mini-toolbar", { x: 70, y: 0, width: 60, height: 15 }));
    const regions = collectInteractiveRegions(root, "free", true);
    const contains = (x: number, y: number) => regions.some((rect) => x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height);
    for (let y = 1; y <= 34; y++) expect(contains(100, y)).toBe(true);
    for (let y = 15; y <= 34; y++) {
      expect(contains(26, y)).toBe(true);
      expect(contains(194, y)).toBe(true);
    }
    expect(contains(62, -8)).toBe(true);
    expect(contains(138, 23)).toBe(true);
    expect(contains(20, 25)).toBe(false);
  });
  it("envelops diagonal approaches when the toolbar is separated on both axes", () => {
    const { root } = fixture(element(".cat-canvas-wrap", canvasRect), element(".mini-toolbar", { x: 220, y: 0, width: 60, height: 15 }));
    const regions = collectInteractiveRegions(root, "free", true);
    expect(regions).toContainEqual({ x: 26, y: -8, width: 262, height: 128 });
  });
  it.each([2, 3, 4])("bridges the right toolbar to the rightmost of %s first-row cats", (count) => {
    const { root } = fixture(
      ...Array.from({ length: count }, (_, index) => element(".cat-canvas-wrap", { ...canvasRect, x: 10 + index * 200 })),
      element(".mini-toolbar", { x: count * 200 - 54, y: 0, width: 60, height: 15 }),
    );
    const regions = collectInteractiveRegions(root, "free", true);
    expect(regions.at(-1)).toEqual({ x: 26 + (count - 1) * 200, y: -8, width: 188, height: 43 });
    expect(regions.some((rect) => rect.x <= 194 && rect.x + rect.width > count * 200)).toBe(false);
  });
  it("bridges the left toolbar to the first row in right dock, regardless of DOM order", () => {
    const { root } = fixture(
      element(".cat-canvas-wrap", { ...canvasRect, x: 210, y: 220 }),
      element(".cat-canvas-wrap", { ...canvasRect, x: 210 }),
      element(".cat-canvas-wrap", { ...canvasRect, y: 220 }),
      element(".cat-canvas-wrap", canvasRect),
      element(".mini-toolbar", { x: 4, y: 0, width: 60, height: 15 }),
    );
    expect(collectInteractiveRegions(root, "right", true).at(-1)).toEqual({ x: -4, y: -8, width: 214, height: 37 });
  });
  it("chooses the closest canvas across all rows regardless of DOM order", () => {
    const { root } = fixture(
      element(".cat-canvas-wrap", { ...canvasRect, x: 410, y: 220 }),
      element(".cat-canvas-wrap", canvasRect),
      element(".cat-canvas-wrap", { ...canvasRect, x: 210 }),
      element(".mini-toolbar", { x: 420, y: 230, width: 60, height: 15 }),
    );
    expect(collectInteractiveRegions(root, "free", true).at(-1)).toEqual({ x: 412, y: 222, width: 182, height: 98 });
  });
  it("uses Euclidean edge distance instead of horizontal overlap or center distance", () => {
    const toolbar = element(".mini-toolbar", { x: 150, y: 0, width: 80, height: 15 });
    const { root } = fixture(
      element(".cat-canvas-wrap", { ...canvasRect, x: 160, width: 40, y: 50 }),
      element(".cat-canvas-wrap", { ...canvasRect, width: 500, y: 80 }),
      toolbar,
    );
    // The narrow canvas is vertically closer, though the wider canvas overlaps more.
    expect(collectInteractiveRegions(root, "free", true).at(-1)).toEqual({ x: 142, y: -8, width: 96, height: 73 });
    toolbar.rect = { x: 420, y: 0, width: 60, height: 15 };
    const tied = fixture(
      element(".cat-canvas-wrap", canvasRect),
      element(".cat-canvas-wrap", { ...canvasRect, x: 210 }),
      toolbar,
    );
    expect(collectInteractiveRegions(tied.root, "free", true).at(-1)).toEqual({ x: 226, y: -8, width: 262, height: 128 });
  });
  it.each([
    { x: 810, y: 80, width: 22, height: 22 },
    { x: 809, y: 30, width: 26, height: 72 },
  ])("bridges all horizontal approaches to the right outside toolbar $width×$height", (toolbar) => {
    const { root } = fixture(
      ...[10, 210, 410, 610].map((x) => element(".cat-canvas-wrap", { ...canvasRect, x })),
      element(".mini-toolbar", toolbar),
    );
    const regions = collectInteractiveRegions(root, "free", true);
    for (const y of [34, 77, 120]) {
      for (let step = 0; step <= 20; step++) {
        const progress = step / 20;
        const x = 794 + (toolbar.x - 794) * progress;
        const pathY = y + (toolbar.y + toolbar.height / 2 - y) * progress;
        expect(regions.some((rect) => x >= rect.x && x <= rect.x + rect.width && pathY >= rect.y && pathY <= rect.y + rect.height)).toBe(true);
      }
    }
    // The bridge stays beside the nearest cat instead of spanning the entire lineup.
    expect(regions.at(-1)!.x).toBe(793);
  });
  it.each([
    { x: 28, y: 80, width: 22, height: 22 },
    { x: 27, y: 30, width: 26, height: 72 },
  ])("mirrors the horizontal bridge for the left outside toolbar in right dock ($width×$height)", (toolbar) => {
    const { root } = fixture(
      element(".cat-canvas-wrap", { ...canvasRect, x: 50 }),
      element(".mini-toolbar", toolbar),
    );
    const regions = collectInteractiveRegions(root, "right", true);
    for (const y of [28, 70, 112]) {
      for (let step = 0; step <= 20; step++) {
        const progress = step / 20;
        const x = 94 + (toolbar.x + toolbar.width - 94) * progress;
        const pathY = y + (toolbar.y + toolbar.height / 2 - y) * progress;
        expect(regions.some((rect) => x >= rect.x && x <= rect.x + rect.width && pathY >= rect.y && pathY <= rect.y + rect.height)).toBe(true);
      }
    }
    expect(regions.at(-1)!.x + regions.at(-1)!.width).toBe(95);
  });
  it("bridges a toolbar below the canvas", () => {
    const { root } = fixture(element(".cat-canvas-wrap", canvasRect), element(".mini-toolbar", { x: 80, y: 140, width: 22, height: 22 }));
    const regions = collectInteractiveRegions(root, "free", true);
    expect(regions.at(-1)).toEqual({ x: 26, y: 119, width: 168, height: 51 });
  });
  it.each(["free", "right"] as const)("keeps diagonal paths to the %s corner toolbar interactive with and without vertical overlap", (dock) => {
    const canvas = { ...canvasRect, x: dock === "right" ? 10 : 610 };
    const tight = computeTightCanvasRect(canvas, dock);
    for (const toolbarY of [0, 30]) {
      const toolbar = { x: dock === "right" ? 4 : 746, y: toolbarY, width: 60, height: 15 };
      const { root } = fixture(
        ...[10, 210, 410, 610].map((x) => element(".cat-canvas-wrap", { ...canvasRect, x })),
        element(".mini-toolbar", toolbar),
      );
      const regions = collectInteractiveRegions(root, dock, true);
      for (const startX of [tight.x, tight.x + tight.width / 2, tight.x + tight.width]) {
        for (const targetX of [toolbar.x, toolbar.x + toolbar.width / 2, toolbar.x + toolbar.width]) {
          for (const targetY of [toolbar.y, toolbar.y + toolbar.height / 2, toolbar.y + toolbar.height]) {
            for (let step = 0; step <= 20; step++) {
              const progress = step / 20;
              const x = startX + (targetX - startX) * progress;
              const y = tight.y + (targetY - tight.y) * progress;
              expect(regions.some((rect) => x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height)).toBe(true);
            }
          }
        }
      }
    }
  });
  it("ignores empty canvases when selecting the first row and handles a toolbar without canvases", () => {
    const empty = element(".cat-canvas-wrap", { x: 0, y: 0, width: 0, height: 0 });
    const toolbar = element(".mini-toolbar", { x: 150, y: 0, width: 60, height: 15 });
    const { root } = fixture(empty, element(".cat-canvas-wrap", canvasRect), toolbar);
    expect(collectInteractiveRegions(root, "free", true).at(-1)).toEqual({ x: 26, y: -8, width: 192, height: 43 });
    expect(collectInteractiveRegions(fixture(empty, toolbar).root, "free", true)).toEqual([{ x: 142, y: -8, width: 76, height: 31 }]);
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
function mount(root: HTMLElement, dock: DockMode = "free", deps: unknown[] = [], hoverFade = false) {
  useInteractiveRegions({ current: root }, dock, deps, hoverFade);
  const cleanup = vi.mocked(useEffect).mock.calls.at(-1)![0]();
  if (typeof cleanup === "function") cleanups.push(cleanup);
}
beforeEach(() => {
  vi.useFakeTimers();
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
  vi.useRealTimers();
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
  it("reports and observes each cat's padded nameplate", () => {
    const pill = element(".session-pill", { x: 100, y: 540, width: 80, height: 20 });
    const { root } = fixture(pill);
    mount(root);
    expect(invoke).toHaveBeenCalledExactlyOnceWith("set_interactive_regions", { regions: [{ x: 98, y: 538, width: 84, height: 24 }] });
    expect(observe).toHaveBeenCalledWith(pill);
  });
  it("retains the toolbar through layout changes and the 320ms hover grace period", () => {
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
    expect(shell.getAttribute("data-toolbar-hovered")).toBe("true");
    vi.advanceTimersByTime(319);
    window.dispatchEvent(new Event("resize"));
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(vi.mocked(invoke).mock.lastCall?.[1]).toEqual({ regions: collectInteractiveRegions(root, "free", true) });
    vi.advanceTimersByTime(1);
    expect(invoke).toHaveBeenCalledTimes(3);
    expect(shell.getAttribute("data-toolbar-hovered")).toBeNull();
    expect(vi.mocked(invoke).mock.lastCall?.[1]).toEqual({ regions: collectInteractiveRegions(root, "free", false) });
  });

  it("cancels pending collapse on re-entry and starts a fresh grace period on the next leave", () => {
    const toolbar = element(".mini-toolbar", { x: 70, y: 0, width: 60, height: 15 });
    const { root, shell } = fixture(element(".cat-canvas-wrap", canvasRect), toolbar);
    mount(root);
    shell.dispatchEvent(new Event("mouseenter"));
    shell.dispatchEvent(new Event("mouseleave"));
    vi.advanceTimersByTime(200);
    shell.dispatchEvent(new Event("mouseenter"));
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(320);
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(shell.getAttribute("data-toolbar-hovered")).toBe("true");
    shell.dispatchEvent(new Event("mouseleave"));
    vi.advanceTimersByTime(320);
    expect(invoke).toHaveBeenCalledTimes(3);
    expect(shell.getAttribute("data-toolbar-hovered")).toBeNull();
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
  it("disconnects observers, clears hover timers and removes resize, hover and transition listeners", () => {
    const toolbar = element(".mini-toolbar", { x: 70, y: 0, width: 60, height: 15 });
    const { root, shell } = fixture(element(".cat-canvas-wrap", canvasRect), toolbar);
    mount(root);
    shell.dispatchEvent(new Event("mouseenter"));
    shell.dispatchEvent(new Event("mouseleave"));
    expect(vi.getTimerCount()).toBe(1);
    cleanups.pop()!();
    expect(vi.getTimerCount()).toBe(0);
    expect(shell.getAttribute("data-toolbar-hovered")).toBeNull();
    expect(disconnect).toHaveBeenCalledOnce();
    window.dispatchEvent(new Event("resize"));
    shell.dispatchEvent(new Event("mouseenter"));
    toolbar.dispatchEvent(new Event("transitionend"));
    observerCallbacks[0]();
    vi.advanceTimersByTime(320);
    expect(invoke).toHaveBeenCalledTimes(2);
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


describe("hover fade control islands", () => {
  it("includes only solid controls with their individual padding", () => {
    const rect = { x: 10, y: 20, width: 20, height: 10 };
    const { root } = fixture(...[".cat-canvas-wrap", ".session-pill", ".desktop-update-button", ".pomodoro-pill", ".alert-hit", ".settings-panel", ".boss-report", ".toast", ".mini-toolbar"].map((selector) => element(selector, rect)));
    expect(collectControlRegions(root, false)).toEqual([
      { x: 6, y: 16, width: 28, height: 18 },
      { x: 8, y: 18, width: 24, height: 14 },
      { x: 8, y: 18, width: 24, height: 14 },
      rect, rect, rect,
    ]);
    expect(collectControlRegions(root, true).at(-1)).toEqual({ x: -2, y: 8, width: 44, height: 34 });
  });
  it("ignores empty and nonfinite control rectangles and rounds before sending", () => {
    const { root } = fixture(element(".mini-toolbar", { x: 1, y: 2, width: 0, height: 12 }), element(".toast", { x: NaN, y: 0, width: 20, height: 20 }), element(".pomodoro-pill", { x: 10.4, y: 20.6, width: 30.4, height: 40.6 }));
    expect(collectControlRegions(root, true)).toEqual([{ x: 8, y: 19, width: 34, height: 45 }]);
  });
  it.each(["free", "right", "left", "top", "bottom"] as const)("omits the bridge but retains the padded toolbar in %s hover fade mode", (dock) => {
    const { root } = fixture(element(".cat-canvas-wrap", canvasRect), element(".mini-toolbar", { x: 300, y: 0, width: 22, height: 22 }));
    expect(collectInteractiveRegions(root, dock, true, true)).toEqual([
      computeTightCanvasRect(canvasRect, dock),
      { x: 292, y: -8, width: 38, height: 38 },
    ]);
    expect(collectInteractiveRegions(root, dock, true)).toHaveLength(3);
    expect(collectInteractiveRegions(root, dock, false, true)).toEqual([computeTightCanvasRect(canvasRect, dock)]);
  });
  it("sends an always-interactive gear even when its toolbar is not hovered", () => {
    const toolbar = element(".mini-toolbar", { x: 220, y: 80, width: 22, height: 22 });
    const { root } = fixture(element(".cat-canvas-wrap", canvasRect), toolbar);
    mount(root, "free", [], true);
    expect(invoke).toHaveBeenLastCalledWith("set_interactive_regions", {
      regions: [{ x: 26, y: 34, width: 168, height: 86 }, { x: 212, y: 72, width: 38, height: 38 }],
      controlRegions: [{ x: 208, y: 68, width: 46, height: 46 }],
    });
    toolbar.rect = { ...toolbar.rect, x: 230 };
    observerCallbacks[0]();
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(invoke).toHaveBeenLastCalledWith("set_interactive_regions", expect.objectContaining({ controlRegions: [{ x: 218, y: 68, width: 46, height: 46 }] }));
    observerCallbacks[0](); expect(invoke).toHaveBeenCalledTimes(2);
  });
  it("clears a stuck WebKit hover attribute and never restores its bridge when mouseleave is lost", () => {
    const { root, shell } = fixture(element(".cat-canvas-wrap", canvasRect), element(".mini-toolbar", { x: 300, y: 80, width: 22, height: 22 }));
    mount(root);
    shell.hovered = true;
    shell.dispatchEvent(new Event("mouseenter"));
    expect(shell.getAttribute("data-toolbar-hovered")).toBe("true");
    cleanups.pop()!();
    // WebKit can leave :hover stale as well as swallow the leave event.
    shell.setAttribute("data-toolbar-hovered", "true");
    mount(root, "free", [], true);
    expect(shell.getAttribute("data-toolbar-hovered")).toBeNull();
    const payload = { regions: collectInteractiveRegions(root, "free", true, true), controlRegions: collectControlRegions(root, true) };
    expect(payload.regions).toHaveLength(2);
    expect(invoke).toHaveBeenLastCalledWith("set_interactive_regions", payload);
    const calls = vi.mocked(invoke).mock.calls.length;
    shell.dispatchEvent(new Event("mouseenter"));
    window.dispatchEvent(new Event("resize"));
    expect(shell.getAttribute("data-toolbar-hovered")).toBeNull();
    expect(invoke).toHaveBeenCalledTimes(calls);
    shell.hovered = false;
    shell.dispatchEvent(new Event("mouseleave")); vi.advanceTimersByTime(320);
    expect(invoke).toHaveBeenCalledTimes(calls);
    cleanups.pop()!(); mount(root);
    expect(invoke).toHaveBeenLastCalledWith("set_interactive_regions", { regions: collectInteractiveRegions(root, "free", false) });
    shell.dispatchEvent(new Event("mouseenter"));
    expect(shell.getAttribute("data-toolbar-hovered")).toBe("true");
    expect(invoke).toHaveBeenLastCalledWith("set_interactive_regions", { regions: collectInteractiveRegions(root, "free", true) });
  });
});
