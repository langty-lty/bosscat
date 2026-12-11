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

const controls = ".session-pill, .alert-hit, .settings-panel, .boss-report, .toast";
export function collectInteractiveRegions(root: ParentNode, dock: DockMode, toolbarVisible: boolean): InteractiveRegion[] {
  const regions: InteractiveRegion[] = [];
  const add = (rect: InteractiveRegion, padding = 0) => {
    if (rect.width <= 0 || rect.height <= 0) return;
    const rounded = { x: Math.round(rect.x - padding), y: Math.round(rect.y - padding), width: Math.round(rect.width + padding * 2), height: Math.round(rect.height + padding * 2) };
    if (rounded.width > 0 && rounded.height > 0 && Object.values(rounded).every(Number.isFinite)) regions.push(rounded);
  };
  const canvases = Array.from(root.querySelectorAll(".cat-canvas-wrap"), (element) => computeTightCanvasRect(element.getBoundingClientRect(), dock))
    .filter((rect) => rect.width > 0 && rect.height > 0 && Object.values(rect).every(Number.isFinite));
  canvases.forEach((rect) => add(rect));
  root.querySelectorAll(controls).forEach((element) => add(element.getBoundingClientRect(), element.matches(".session-pill, .alert-hit") ? 2 : 0));
  const toolbar = toolbarVisible ? root.querySelector(".mini-toolbar")?.getBoundingClientRect() : undefined;
  if (toolbar && toolbar.width > 0 && toolbar.height > 0) {
    add(toolbar, 8);
    const firstRowY = Math.min(...canvases.map((rect) => rect.y));
    const overlap = (rect: InteractiveRegion) => Math.max(0, Math.min(rect.x + rect.width, toolbar.x + toolbar.width) - Math.max(rect.x, toolbar.x));
    const distance = (rect: InteractiveRegion) => Math.abs(rect.x + rect.width / 2 - toolbar.x - toolbar.width / 2);
    const nearestCanvas = canvases.filter((rect) => rect.y <= firstRowY + 1)
      .sort((a, b) => overlap(b) - overlap(a) || distance(a) - distance(b))[0];
    if (nearestCanvas) {
      // Keep diagonal paths from the nearest first-row cat to every toolbar edge interactive,
      // including when the toolbar and canvas overlap vertically in an edge dock.
      const x = Math.min(toolbar.x - 8, nearestCanvas.x);
      const y = Math.min(toolbar.y - 8, nearestCanvas.y);
      add({ x, y, width: Math.max(toolbar.x + toolbar.width + 8, nearestCanvas.x + nearestCanvas.width) - x, height: Math.max(toolbar.y + toolbar.height + 8, nearestCanvas.y + 1) - y });
    }
  }
  return regions;
}

export function useInteractiveRegions(rootRef: RefObject<HTMLElement | null>, dock: DockMode, deps: DependencyList) {
  const lastSent = useRef<string | null>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!isTauri() || !root) return;
    const shell = root.querySelector(".desk-shell");
    const toolbar = root.querySelector(".mini-toolbar");
    let hovered = shell?.matches(":hover") ?? false;
    let disposed = false;
    let hoverGraceTimer: ReturnType<typeof setTimeout> | undefined;
    const clearHoverGrace = () => {
      if (hoverGraceTimer !== undefined) clearTimeout(hoverGraceTimer);
      hoverGraceTimer = undefined;
    };
    const setHovered = (value: boolean) => {
      hovered = value;
      if (hovered) shell?.setAttribute("data-toolbar-hovered", "true");
      else shell?.removeAttribute("data-toolbar-hovered");
    };
    const measure = () => {
      if (disposed) return;
      const regions = collectInteractiveRegions(root, dock, hovered || toolbar?.matches(":focus-within") === true);
      const signature = JSON.stringify(regions);
      if (signature === lastSent.current) return;
      lastSent.current = signature;
      void invoke("set_interactive_regions", { regions }).catch(() => { if (lastSent.current === signature) lastSent.current = null; });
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
  }, [rootRef, dock, ...deps]);
}
