import * as catModule from "./drawCat";
import * as decorModule from "./deskDecor";
import * as deskThemes from "./deskThemes";
import * as dockedModule from "./drawDocked";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect, type PointerEvent } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { CatDeskCanvas } from "./CatDeskCanvas";
import { createCat } from "../demo/scenarios";
import { DOCK_MODES } from "../types/agent";
import { dockAlertRect } from "./drawDocked";

const canvasRef = vi.hoisted(() => ({ current: null as unknown }));
const renderRefs = vi.hoisted(() => ({ values: [] as { current: unknown }[], index: 0 }));
vi.mock("react", () => ({ useEffect: vi.fn(), useRef: (value: unknown) => {
  if (value === null) return canvasRef;
  const index = renderRefs.index++;
  return renderRefs.values[index] ??= { current: value };
} }));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: vi.fn() }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: vi.fn() }));
beforeEach(() => { vi.stubGlobal("window", new EventTarget()); renderRefs.values = []; renderRefs.index = 0; });
afterEach(() => { vi.restoreAllMocks(); vi.resetAllMocks(); vi.unstubAllGlobals(); canvasRef.current = null; });

function pointerDown({ button = 0, interactive = false, clientX = 100, clientY = 200, pointerId = 1 } = {}) {
  return { button, clientX, clientY, pointerId, target: { closest: () => interactive ? {} : null } } as unknown as PointerEvent<HTMLDivElement>;
}
function dispatchPointer(type: string, clientX = 100, clientY = 200, pointerId = 1) {
  window.dispatchEvent(Object.assign(new Event(type), { clientX, clientY, pointerId }));
}

describe("direct cat dragging", () => {
  it("clears DOM ranges on pointerdown, before native dragging, and before double-click petting", async () => {
    const removeAllRanges = vi.fn();
    Object.assign(window, { getSelection: () => ({ removeAllRanges }) });
    vi.mocked(isTauri).mockReturnValue(true);
    const onDragStart = vi.fn(() => expect(removeAllRanges).toHaveBeenCalledTimes(2));
    const startDragging = vi.fn(async () => { expect(onDragStart).toHaveBeenCalledOnce(); });
    vi.mocked(getCurrentWindow).mockReturnValue({ startDragging } as unknown as ReturnType<typeof getCurrentWindow>);
    const onPet = vi.fn(() => expect(removeAllRanges).toHaveBeenCalledTimes(3));
    const wrapper = CatDeskCanvas({ ...createCat("selection"), language: "en", onDragStart, onPet, onFocusSession: vi.fn() });
    wrapper.props.onPointerDown(pointerDown());
    expect(removeAllRanges).toHaveBeenCalledOnce();
    dispatchPointer("pointermove", 105, 200);
    expect(startDragging).toHaveBeenCalledOnce();
    wrapper.props.onDoubleClick({ target: { closest: () => null } } as never);
    expect(onPet).toHaveBeenCalledOnce();
    await Promise.resolve();
  });
  it("still pets when WebKit selection access throws", () => {
    Object.assign(window, { getSelection: () => { throw Error("unavailable selection"); } });
    const onPet = vi.fn();
    const wrapper = CatDeskCanvas({ ...createCat("selection"), language: "en", onPet, onFocusSession: vi.fn() });
    expect(() => wrapper.props.onDoubleClick({ target: { closest: () => null } } as never)).not.toThrow();
    expect(onPet).toHaveBeenCalledOnce();
  });
  it("allows small pointer movements and double-click petting without starting a native drag", () => {
    vi.mocked(isTauri).mockReturnValue(true);
    const startDragging = vi.fn().mockResolvedValue(undefined);
    vi.mocked(getCurrentWindow).mockReturnValue({ startDragging } as unknown as ReturnType<typeof getCurrentWindow>);
    const cat = createCat("pet"); const onPet = vi.fn(); const onDragEnd = vi.fn();
    const wrapper = CatDeskCanvas({ ...cat, language: "en", onPet, onDragEnd, onFocusSession: vi.fn() });
    wrapper.props.onPointerDown(pointerDown());
    dispatchPointer("pointermove", 101, 201);
    dispatchPointer("pointermove", 102.9, 204);
    expect(startDragging).not.toHaveBeenCalled();
    expect(onPet).not.toHaveBeenCalled();
    dispatchPointer("pointerup", 102.9, 204);
    wrapper.props.onPointerDown(pointerDown());
    dispatchPointer("pointerup");
    wrapper.props.onDoubleClick({ target: { closest: () => null } } as never);
    expect(onPet).toHaveBeenCalledExactlyOnceWith(cat.session);
    wrapper.props.onDoubleClick({ target: { closest: () => ({}) } } as never);
    expect(onPet).toHaveBeenCalledOnce();
    dispatchPointer("pointermove", 120, 220);
    expect(startDragging).not.toHaveBeenCalled();
    expect(onDragEnd).not.toHaveBeenCalled();
  });
  it.each([[105, 200], [100, 195], [103, 204]])("starts exactly one drag at the 5px threshold (%s, %s)", async (clientX, clientY) => {
    vi.mocked(isTauri).mockReturnValue(true);
    const startDragging = vi.fn().mockResolvedValue(undefined);
    vi.mocked(getCurrentWindow).mockReturnValue({ startDragging } as unknown as ReturnType<typeof getCurrentWindow>);
    const onDragEnd = vi.fn();
    const wrapper = CatDeskCanvas({ ...createCat("drag"), language: "en", onDragEnd, onFocusSession: vi.fn() });
    wrapper.props.onPointerDown(pointerDown());
    expect(startDragging).not.toHaveBeenCalled();
    dispatchPointer("pointermove", clientX, clientY);
    dispatchPointer("pointermove", clientX + 10, clientY + 10);
    expect(startDragging).toHaveBeenCalledOnce();
    await Promise.resolve();
    expect(onDragEnd).toHaveBeenCalledOnce();
  });
  it.each(DOCK_MODES.flatMap((dock) => [false, true].map((flip) => ({ dock, flip }))))("focuses the waiting alert at its scaled $dock position with flip=$flip", ({ dock, flip }) => {
    const cat = createCat("waiting", "codex", "waiting"); const focus = vi.fn(); const scale = 0.75;
    const tree = CatDeskCanvas({ ...cat, dock, flip, scale, language: "en", onFocusSession: focus });
    const hit = tree.props.children[1]; const alert = dockAlertRect(dock);
    expect(hit && hit.props.style).toEqual({ left: alert.x * scale, top: alert.y * scale, width: alert.width * scale, height: alert.height * scale });
    if (hit) hit.props.onClick(); expect(focus).toHaveBeenCalledExactlyOnceWith(cat.session);
  });
  it.each([[true, 0, false, true], [false, 0, false, false], [true, 2, false, false], [true, 0, true, false]])("guards desktop=%s button=%s interactive=%s", (desktop, button, interactive, expected) => {
    const startDragging = vi.fn().mockResolvedValue(undefined);
    vi.mocked(isTauri).mockReturnValue(desktop);
    vi.mocked(getCurrentWindow).mockReturnValue({ startDragging } as unknown as ReturnType<typeof getCurrentWindow>);
    const cat = createCat("drag");
    const wrapper = CatDeskCanvas({ ...cat, language: "zh-CN", onFocusSession: vi.fn() });
    wrapper.props.onPointerDown(pointerDown({ button, interactive }));
    dispatchPointer("pointermove", 105, 200);
    expect(startDragging).toHaveBeenCalledTimes(expected ? 1 : 0);
  });
  it.each(["pointerup", "pointercancel"])("cleans up pending drag listeners on %s", (type) => {
    vi.mocked(isTauri).mockReturnValue(true);
    const startDragging = vi.fn().mockResolvedValue(undefined);
    vi.mocked(getCurrentWindow).mockReturnValue({ startDragging } as unknown as ReturnType<typeof getCurrentWindow>);
    const remove = vi.spyOn(window, "removeEventListener");
    const wrapper = CatDeskCanvas({ ...createCat("drag"), language: "en", onFocusSession: vi.fn() });
    wrapper.props.onPointerDown(pointerDown());
    dispatchPointer(type);
    dispatchPointer("pointermove", 110, 200);
    expect(startDragging).not.toHaveBeenCalled();
    for (const name of ["pointermove", "pointerup", "pointercancel"]) expect(remove).toHaveBeenCalledWith(name, expect.any(Function));
  });
  it("ignores movement and release from a different pointer", () => {
    vi.mocked(isTauri).mockReturnValue(true);
    const startDragging = vi.fn().mockResolvedValue(undefined);
    vi.mocked(getCurrentWindow).mockReturnValue({ startDragging } as unknown as ReturnType<typeof getCurrentWindow>);
    const wrapper = CatDeskCanvas({ ...createCat("drag"), language: "en", onFocusSession: vi.fn() });
    wrapper.props.onPointerDown(pointerDown());
    dispatchPointer("pointermove", 110, 200, 2);
    dispatchPointer("pointerup", 110, 200, 2);
    expect(startDragging).not.toHaveBeenCalled();
    dispatchPointer("pointermove", 105, 200);
    expect(startDragging).toHaveBeenCalledOnce();
  });
  it("replaces an unfinished gesture and removes its listeners on unmount", () => {
    vi.mocked(isTauri).mockReturnValue(true);
    const startDragging = vi.fn().mockResolvedValue(undefined);
    vi.mocked(getCurrentWindow).mockReturnValue({ startDragging } as unknown as ReturnType<typeof getCurrentWindow>);
    const wrapper = CatDeskCanvas({ ...createCat("drag"), language: "en", onFocusSession: vi.fn() });
    const cleanup = vi.mocked(useEffect).mock.calls.at(-1)![0]();
    wrapper.props.onPointerDown(pointerDown());
    wrapper.props.onPointerDown(pointerDown({ clientX: 120, clientY: 220 }));
    dispatchPointer("pointermove", 121, 221);
    expect(startDragging).not.toHaveBeenCalled();
    if (typeof cleanup === "function") cleanup();
    dispatchPointer("pointermove", 130, 220);
    expect(startDragging).not.toHaveBeenCalled();
  });
  it("notifies App as soon as the native drag finishes", async () => {
    let release = () => {};
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(getCurrentWindow).mockReturnValue({ startDragging: () => new Promise<void>((resolve) => { release = resolve; }) } as unknown as ReturnType<typeof getCurrentWindow>);
    const onDragEnd = vi.fn();
    const wrapper = CatDeskCanvas({ ...createCat("drag"), language: "en", onFocusSession: vi.fn(), onDragEnd });
    wrapper.props.onPointerDown(pointerDown());
    dispatchPointer("pointermove", 105, 200);
    expect(onDragEnd).not.toHaveBeenCalled();
    release(); await Promise.resolve();
    expect(onDragEnd).toHaveBeenCalledOnce();
  });
});

describe("sharp scaled rendering", () => {
  it.each(DOCK_MODES.flatMap((dock) => (["overtime-cat", "custom:canvas"] as const).map((character) => ({ dock, character }))))("forwards Flip for $character at $dock while keeping side poses inward", ({ dock, character }) => {
    const scale = vi.fn();
    const context = new Proxy({}, { get: (_, key) => key === "scale" ? scale : key === "createLinearGradient" || key === "createRadialGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn() });
    canvasRef.current = { width: 0, height: 0, getContext: () => context };
    let paint: FrameRequestCallback = () => {};
    vi.stubGlobal("window", { devicePixelRatio: 2, matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("document", { hidden: false });
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { paint = callback; return 1; });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    vi.stubGlobal("Path2D", class {});
    CatDeskCanvas({ ...createCat("flip"), character, dock, flip: true, language: "en", onFocusSession: vi.fn() });
    const cleanup = vi.mocked(useEffect).mock.calls[0][0]();
    paint(performance.now() + 16);
    if (dock === "left" || dock === "right") expect(scale).not.toHaveBeenCalledWith(-1, 1);
    else expect(scale).toHaveBeenCalledWith(-1, 1);
    if (typeof cleanup === "function") cleanup();
  });
  it("forwards petting and bubble state to the animation loop", () => {
    const fillText = vi.fn();
    const context = new Proxy({}, { get: (_, key) => key === "fillText" ? fillText : key === "createLinearGradient" || key === "createRadialGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn() });
    canvasRef.current = { width: 0, height: 0, getContext: () => context };
    let paint: FrameRequestCallback = () => {};
    vi.stubGlobal("window", { devicePixelRatio: 1, matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("document", { hidden: false });
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { paint = callback; return 1; });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    vi.stubGlobal("Path2D", class {});
    CatDeskCanvas({ ...createCat("pet"), language: "en", pettedUntil: Date.now() + 1800, banterText: "Happy paws!", onFocusSession: vi.fn() });
    const cleanup = vi.mocked(useEffect).mock.calls[0][0]();
    paint(performance.now() + 16);
    expect(fillText.mock.calls.some(([text]) => text === "♥")).toBe(true);
    expect(fillText.mock.calls.some(([text]) => text === "Happy paws!")).toBe(true);
    if (typeof cleanup === "function") cleanup();
  });
  it.each([0.5, 0.75, 1, 1.3, 1.6])("paints at scale %s using the display DPR", (scale) => {
    const context = { setTransform: vi.fn(), clearRect: vi.fn() };
    const element = { width: 0, height: 0, getContext: () => context };
    canvasRef.current = element;
    let paint: FrameRequestCallback = () => {};
    vi.stubGlobal("window", { devicePixelRatio: 2, matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("document", { hidden: false });
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { paint = callback; return 1; });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const cat = createCat("scaled");
    CatDeskCanvas({ ...cat, language: "en", scale, onFocusSession: vi.fn() });
    // Stop after the transform; drawing itself is covered by drawCat tests.
    context.clearRect.mockImplementation(() => { throw new Error("painted"); });
    const cleanup = vi.mocked(useEffect).mock.calls[0][0]();
    expect(() => paint(performance.now() + 16)).toThrow("painted");
    expect(element.width).toBe(Math.round(300 * scale) * 2);
    expect(element.height).toBe(Math.round(280 * scale) * 2);
    expect(context.setTransform).toHaveBeenCalledWith(2 * scale, 0, 0, 2 * scale, 0, 0);
    if (typeof cleanup === "function") cleanup();
  });
});


describe("animation decor forwarding", () => {
  it.each(DOCK_MODES)("forwards decor and reduced motion in the %s animation loop", (dock) => {
    const context = new Proxy({}, { get: (_, key) => key === "createLinearGradient" || key === "createRadialGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn() });
    canvasRef.current = { width: 0, height: 0, getContext: () => context };
    let paint: FrameRequestCallback = () => {};
    vi.stubGlobal("window", { devicePixelRatio: 2, matchMedia: () => ({ matches: true }) });
    vi.stubGlobal("document", { hidden: false });
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { paint = callback; return 1; });
    vi.stubGlobal("cancelAnimationFrame", vi.fn()); vi.stubGlobal("Path2D", class {});
    const decor = decorModule.computeDeskDecor({ hour: 23, totalTokens: 50_000_000 });
    const draw = vi.spyOn(decorModule, "drawDeskOrnaments");
    const drawSide = vi.spyOn(decorModule, "drawSideDeskOrnaments");
    const tree = CatDeskCanvas({ ...createCat("decor", "codex", "waiting"), language: "en", dock, decor, onFocusSession: vi.fn() });
    const cleanup = vi.mocked(useEffect).mock.calls[0][0]();
    paint(performance.now() + 150);
    if (dock === "left" || dock === "right") {
      expect(drawSide).toHaveBeenCalledWith(expect.anything(), decor, 0, expect.any(String), dock);
    } else {
      expect(draw).toHaveBeenCalledWith(expect.anything(), decor, 0, expect.any(String), ...(dock === "free" || dock === "bottom" ? [true] : []));
    }
    const hit = tree.props.children[1]; expect(hit && hit.props["data-alert-label"]).toBe("Needs your approval!");
    if (typeof cleanup === "function") cleanup(); draw.mockRestore(); drawSide.mockRestore();
  });
});

describe("desk theme and stalled prop forwarding", () => {
  it.each(deskThemes.DESK_THEME_IDS)("passes %s and stalled to built-in and custom animation loops at every dock", (deskTheme) => {
    const draw = vi.spyOn(dockedModule, "drawDocked"), customDraw = vi.spyOn(dockedModule, "drawCustomCharacterDocked");
    const context = new Proxy({}, { get: (_, key) => key === "createLinearGradient" || key === "createRadialGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn() });
    canvasRef.current = { width: 0, height: 0, getContext: () => context };
    let paint: FrameRequestCallback = () => {};
    vi.stubGlobal("window", { devicePixelRatio: 2, matchMedia: () => ({ matches: true }) });
    vi.stubGlobal("document", { hidden: false }); vi.stubGlobal("Path2D", class {});
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { paint = callback; return 1; });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const decor = decorModule.computeDeskDecor({ hour: 23, totalTokens: 50_000_000 });
    for (const dock of DOCK_MODES) for (const character of ["overtime-cat", "custom:theme"] as const) {
      renderRefs.index = 0; renderRefs.values = []; vi.mocked(useEffect).mockClear();
      const cat = createCat("theme", "codex", "waiting", 0.6, character);
      CatDeskCanvas({ ...cat, language: "en", dock, deskTheme, stalled: true, decor, onFocusSession: vi.fn() });
      const cleanup = vi.mocked(useEffect).mock.calls[0][0]();
      paint(performance.now() + 150);
      const renderer = character === "overtime-cat" ? draw : customDraw;
      expect(renderer.mock.lastCall?.slice(-4)).toEqual([decor, deskTheme, true, "gacha-chibi"]);
      if (typeof cleanup === "function") cleanup();
    }
  });
  it("defaults existing callers and reads changed theme/stalled props from the live ref without restarting RAF", () => {
    const draw = vi.spyOn(dockedModule, "drawDocked");
    const context = new Proxy({}, { get: (_, key) => key === "createLinearGradient" || key === "createRadialGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn() });
    canvasRef.current = { width: 0, height: 0, getContext: () => context };
    let paint: FrameRequestCallback = () => {};
    const raf = vi.fn((callback: FrameRequestCallback) => { paint = callback; return 1; });
    vi.stubGlobal("window", { devicePixelRatio: 1, matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("document", { hidden: false }); vi.stubGlobal("Path2D", class {});
    vi.stubGlobal("requestAnimationFrame", raf); vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const props = { ...createCat("live", "claude", "thinking"), language: "en" as const, onFocusSession: vi.fn() };
    CatDeskCanvas(props);
    const cleanup = vi.mocked(useEffect).mock.calls[0][0]();
    paint(performance.now() + 16);
    expect(draw.mock.lastCall?.slice(-3)).toEqual(["cyber-neon", false, "gacha-chibi"]);
    const requests = raf.mock.calls.length;
    renderRefs.index = 0;
    CatDeskCanvas({ ...props, deskTheme: "retro-cream", stalled: true, modelStyle: "hd-pixel" });
    expect(raf).toHaveBeenCalledTimes(requests);
    paint(performance.now() + 32);
    expect(draw.mock.lastCall?.slice(-3)).toEqual(["retro-cream", true, "hd-pixel"]);
    if (typeof cleanup === "function") cleanup();
  });
});

describe("frame pacing", () => {
  it.each([
    { state: "idle", reduced: false, interval: 40, pet: false },
    { state: "coding", reduced: false, interval: 15.5, pet: false },
    { state: "idle", reduced: false, interval: 15.5, pet: true },
    { state: "coding", reduced: true, interval: 120, pet: false },
  ] as const)("paints $state immediately and then after $interval ms (pet=$pet)", ({ state, reduced, interval, pet }) => {
    const draw = vi.spyOn(dockedModule, "drawDocked").mockImplementation(() => {});
    const update = vi.spyOn(catModule, "updateParticles").mockImplementation(() => {});
    const context = { setTransform: vi.fn(), clearRect: vi.fn() };
    canvasRef.current = { getContext: () => context };
    let paint: FrameRequestCallback = () => {};
    vi.stubGlobal("window", { matchMedia: () => ({ matches: reduced }) });
    vi.stubGlobal("document", { hidden: false });
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { paint = callback; return 1; });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    vi.spyOn(performance, "now").mockReturnValue(0);
    CatDeskCanvas({ ...createCat("pace", "codex", state), language: "en", onFocusSession: vi.fn(), pettedUntil: pet ? Date.now() + 1000 : 0 });
    const cleanup = vi.mocked(useEffect).mock.calls[0][0]();
    paint(1);
    expect(draw).toHaveBeenCalledOnce();
    paint(1 + 1000 / 120);
    paint(1 + interval - 0.1);
    expect(draw).toHaveBeenCalledOnce();
    paint(1 + interval);
    expect(draw).toHaveBeenCalledTimes(2);
    expect(update.mock.lastCall?.[3]).toBeCloseTo(Math.min(interval / 1000, 0.05));
    if (typeof cleanup === "function") cleanup();
  });
});
