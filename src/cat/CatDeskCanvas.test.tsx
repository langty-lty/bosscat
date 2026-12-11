import { afterEach, describe, expect, it, vi } from "vitest";
import { useEffect, type PointerEvent } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { CatDeskCanvas } from "./CatDeskCanvas";
import { createCat } from "../demo/scenarios";
import { DOCK_MODES } from "../types/agent";
import { dockAlertRect } from "./drawDocked";

const canvasRef = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("react", () => ({ useEffect: vi.fn(), useRef: (value: unknown) => value === null ? canvasRef : { current: value } }));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: vi.fn() }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: vi.fn() }));
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); canvasRef.current = null; });

describe("direct cat dragging", () => {
  it("pets on double-click without delaying dragging or stealing approval interactions", async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    const startDragging = vi.fn().mockResolvedValue(undefined);
    vi.mocked(getCurrentWindow).mockReturnValue({ startDragging } as unknown as ReturnType<typeof getCurrentWindow>);
    const cat = createCat("pet"); const onPet = vi.fn(); const onDragEnd = vi.fn();
    const wrapper = CatDeskCanvas({ ...cat, language: "en", onPet, onDragEnd, onFocusSession: vi.fn() });
    wrapper.props.onPointerDown({ button: 0, target: { closest: () => null } } as unknown as PointerEvent<HTMLDivElement>);
    expect(startDragging).toHaveBeenCalledOnce();
    expect(onPet).not.toHaveBeenCalled();
    wrapper.props.onDoubleClick({ target: { closest: () => null } } as never);
    expect(onPet).toHaveBeenCalledExactlyOnceWith(cat.session);
    wrapper.props.onDoubleClick({ target: { closest: () => ({}) } } as never);
    expect(onPet).toHaveBeenCalledOnce();
    await Promise.resolve(); expect(onDragEnd).toHaveBeenCalledOnce();
  });
  it.each(DOCK_MODES)("focuses the waiting alert at its scaled %s position", (dock) => {
    const cat = createCat("waiting", "codex", "waiting"); const focus = vi.fn(); const scale = 0.75;
    const tree = CatDeskCanvas({ ...cat, dock, scale, language: "en", onFocusSession: focus });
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
    wrapper.props.onPointerDown({ button, target: { closest: () => interactive ? {} : null } } as unknown as PointerEvent<HTMLDivElement>);
    expect(startDragging).toHaveBeenCalledTimes(expected ? 1 : 0);
  });
  it("notifies App as soon as the native drag finishes", async () => {
    let release = () => {};
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(getCurrentWindow).mockReturnValue({ startDragging: () => new Promise<void>((resolve) => { release = resolve; }) } as unknown as ReturnType<typeof getCurrentWindow>);
    const onDragEnd = vi.fn();
    const wrapper = CatDeskCanvas({ ...createCat("drag"), language: "en", onFocusSession: vi.fn(), onDragEnd });
    wrapper.props.onPointerDown({ button: 0, target: { closest: () => null } } as unknown as PointerEvent<HTMLDivElement>);
    expect(onDragEnd).not.toHaveBeenCalled();
    release(); await Promise.resolve();
    expect(onDragEnd).toHaveBeenCalledOnce();
  });
});

describe("sharp scaled rendering", () => {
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
