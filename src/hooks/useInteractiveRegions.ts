import { useEffect, useRef, type DependencyList, type RefObject } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { DockMode } from "../types/agent";

export interface InteractiveRegion { x: number; y: number; width: number; height: number }

export function computeTightCanvasRect(rect: InteractiveRegion, dock: DockMode): InteractiveRegion {
  switch (dock) {
    case "right": return { x: rect.x + rect.width * 0.22, y: rect.y + rect.height * 0.08, width: rect.width * 0.78, height: rect.height * 0.84 };
    case "left": return { x: rect.x, y: rect.y + rect.height * 0.08, width: rect.width * 0.78, height: rect.height * 0.84 };
    case "top": return { x: rect.x + rect.width * 0.14, y: rect.y, width: rect.width * 0.72, height: rect.height * 0.88 };
    default: return { x: rect.x + rect.width * 0.08, y: rect.y + rect.height * 0.14, width: rect.width * 0.84, height: rect.height * 0.86 };
  }
}

const controls = ".desktop-update-button, .pomodoro-pill, .session-pill, .alert-hit, .settings-panel, .boss-report, .toast";
/** Solid islands remain interactive even when the pet itself is click-through. */
export function collectControlRegions(root: ParentNode, toolbarVisible: boolean): InteractiveRegion[] {
  const selector = ".desktop-update-button, .pomodoro-pill, .alert-hit, .settings-panel, .boss-report, .toast" + (toolbarVisible ? ", .mini-toolbar" : "");
  return Array.from(root.querySelectorAll(selector)).flatMap((element) => {
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return [];
    const padding = element.matches(".mini-toolbar") ? 12 : element.matches(".desktop-update-button") ? 4 : element.matches(".pomodoro-pill, .alert-hit") ? 2 : 0;
    const region = { x: Math.round(rect.x - padding), y: Math.round(rect.y - padding), width: Math.round(rect.width + 2 * padding), height: Math.round(rect.height + 2 * padding) };
    return Object.values(region).every(Number.isFinite) && region.width > 0 && region.height > 0 ? [region] : [];
  });
}

export function collectInteractiveRegions(root: ParentNode, dock: DockMode, toolbarVisible: boolean, skipToolbarBridge = false): InteractiveRegion[] {
  const regions: InteractiveRegion[] = [];
  const add = (rect: InteractiveRegion, padding = 0) => {
    if (rect.width <= 0 || rect.height <= 0) return;
    const rounded = { x: Math.round(rect.x - padding), y: Math.round(rect.y - padding), width: Math.round(rect.width + padding * 2), height: Math.round(rect.height + padding * 2) };
    if (rounded.width > 0 && rounded.height > 0 && Object.values(rounded).every(Number.isFinite)) regions.push(rounded);
  };
  const canvases = Array.from(root.querySelectorAll(".cat-canvas-wrap"), (element) => computeTightCanvasRect(element.getBoundingClientRect(), dock))
    .filter((rect) => rect.width > 0 && rect.height > 0 && Object.values(rect).every(Number.isFinite));
  canvases.forEach((rect) => add(rect));
  root.querySelectorAll(controls).forEach((element) => add(element.getBoundingClientRect(), element.matches(".desktop-update-button") ? 4 : element.matches(".session-pill, .alert-hit") ? 2 : 0));
  const toolbar = toolbarVisible ? root.querySelector(".mini-toolbar")?.getBoundingClientRect() : undefined;
  if (toolbar && toolbar.width > 0 && toolbar.height > 0) {
    add(toolbar, 8);
    // Hover fade uses these regions to fade pets. Only the solid toolbar island
    // should catch its approach; a canvas bridge would keep fading the window.
    if (skipToolbarBridge) return regions;
    const distance = (rect: InteractiveRegion) => Math.hypot(
      Math.max(0, rect.x - toolbar.x - toolbar.width, toolbar.x - rect.x - rect.width),
      Math.max(0, rect.y - toolbar.y - toolbar.height, toolbar.y - rect.y - rect.height),
    );
    const nearestCanvas = canvases.reduce<InteractiveRegion | undefined>((nearest, rect) => !nearest || distance(rect) < distance(nearest) ? rect : nearest, undefined);
    if (nearestCanvas) {
      const canvasRight = nearestCanvas.x + nearestCanvas.width;
      const canvasBottom = nearestCanvas.y + nearestCanvas.height;
      const toolbarRight = toolbar.x + toolbar.width;
      const toolbarBottom = toolbar.y + toolbar.height;
      const separatedX = toolbar.x >= canvasRight || toolbarRight <= nearestCanvas.x;
      const separatedY = toolbar.y >= canvasBottom || toolbarBottom <= nearestCanvas.y;
      let x = Math.min(toolbar.x - 8, nearestCanvas.x);
      let y = Math.min(toolbar.y - 8, nearestCanvas.y);
      let right = Math.max(toolbarRight + 8, canvasRight);
      let bottom = Math.max(toolbarBottom + 8, canvasBottom);
      // Join only the facing edge for a single-axis gap. Keep the full envelope
      // for diagonal approaches; overlap the canvas by 1px to survive rounding.
      if (separatedX && !separatedY) {
        if (toolbar.x >= canvasRight) x = Math.min(toolbar.x - 8, canvasRight - 1);
        else right = Math.max(toolbarRight + 8, nearestCanvas.x + 1);
      } else if (separatedY && !separatedX) {
        if (toolbar.y >= canvasBottom) y = Math.min(toolbar.y - 8, canvasBottom - 1);
        else bottom = Math.max(toolbarBottom + 8, nearestCanvas.y + 1);
      }
      add({ x, y, width: right - x, height: bottom - y });
    }
  }
  return regions;
}

export function useInteractiveRegions(rootRef: RefObject<HTMLElement | null>, dock: DockMode, deps: DependencyList, hoverFade = false) {
  const lastSent = useRef<string | null>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!isTauri() || !root) return;
    const shell = root.querySelector(".desk-shell");
    const toolbar = root.querySelector(".mini-toolbar");
    let hovered = !hoverFade && (shell?.matches(":hover") ?? false);
    let disposed = false;
    let hoverGraceTimer: ReturnType<typeof setTimeout> | undefined;
    const clearHoverGrace = () => {
      if (hoverGraceTimer !== undefined) clearTimeout(hoverGraceTimer);
      hoverGraceTimer = undefined;
    };
    const setHovered = (value: boolean) => {
      // Cursor passthrough can swallow mouseleave in WebKit. The enabled mode
      // has a persistent toolbar, so it must never retain the hover attribute.
      hovered = !hoverFade && value;
      if (hovered) shell?.setAttribute("data-toolbar-hovered", "true");
      else shell?.removeAttribute("data-toolbar-hovered");
    };
    const measure = () => {
      if (disposed) return;
      const regions = collectInteractiveRegions(root, dock, hovered || hoverFade || toolbar?.matches(":focus-within") === true, hoverFade);
      const payload = { regions, ...(hoverFade ? { controlRegions: collectControlRegions(root, true) } : {}) };
      const signature = JSON.stringify(payload);
      if (signature === lastSent.current) return;
      lastSent.current = signature;
      void invoke("set_interactive_regions", payload).catch(() => { if (lastSent.current === signature) lastSent.current = null; });
    };
    const enter = () => { clearHoverGrace(); setHovered(true); measure(); };
    const leave = () => {
      clearHoverGrace();
      hoverGraceTimer = setTimeout(() => { hoverGraceTimer = undefined; setHovered(false); measure(); }, 320);
    };
    setHovered(hovered);
    shell?.addEventListener("mouseenter", enter);
    shell?.addEventListener("mouseleave", leave);
    shell?.addEventListener("focusin", measure);
    shell?.addEventListener("focusout", measure);
    toolbar?.addEventListener("transitionend", measure);
    window.addEventListener("resize", measure);
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    root.querySelectorAll(`.cat-canvas-wrap, .mini-toolbar, ${controls}`).forEach((element) => observer.observe(element));
    measure();
    return () => {
      disposed = true;
      clearHoverGrace();
      shell?.removeAttribute("data-toolbar-hovered");
      observer.disconnect();
      window.removeEventListener("resize", measure);
      shell?.removeEventListener("mouseenter", enter);
      shell?.removeEventListener("mouseleave", leave);
      shell?.removeEventListener("focusin", measure);
      shell?.removeEventListener("focusout", measure);
      toolbar?.removeEventListener("transitionend", measure);
    };
  }, [rootRef, dock, hoverFade, ...deps]);
}
