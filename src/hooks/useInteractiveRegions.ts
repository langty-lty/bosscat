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
  const canvases = Array.from(root.querySelectorAll(".cat-canvas-wrap"), (element) => computeTightCanvasRect(element.getBoundingClientRect(), dock));
  canvases.forEach((rect) => add(rect));
  root.querySelectorAll(controls).forEach((element) => add(element.getBoundingClientRect(), element.matches(".session-pill, .alert-hit") ? 2 : 0));
  const toolbar = toolbarVisible ? root.querySelector(".mini-toolbar")?.getBoundingClientRect() : undefined;
  if (toolbar && toolbar.width > 0 && toolbar.height > 0) {
    add(toolbar);
    const first = canvases[0];
    if (first && first.width > 0 && first.height > 0 && first.y > toolbar.y + toolbar.height) {
      // Keep only a toolbar-wide path across the transparent gap while it is visible.
      const x = Math.max(toolbar.x, first.x);
      add({ x, y: toolbar.y + toolbar.height - 1, width: Math.min(toolbar.x + toolbar.width, first.x + first.width) - x, height: first.y - toolbar.y - toolbar.height + 2 });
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
    const measure = () => {
      if (disposed) return;
      const regions = collectInteractiveRegions(root, dock, hovered || toolbar?.matches(":focus-within") === true);
      const signature = JSON.stringify(regions);
      if (signature === lastSent.current) return;
      lastSent.current = signature;
      void invoke("set_interactive_regions", { regions }).catch(() => { if (lastSent.current === signature) lastSent.current = null; });
    };
    const enter = () => { hovered = true; measure(); };
    const leave = () => { hovered = false; measure(); };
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
