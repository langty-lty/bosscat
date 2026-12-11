import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AGENT_STATES, CHARACTER_IDS, DOCK_MODES } from "../types/agent";
import { createCat } from "../demo/scenarios";
import { deskCanvasSize } from "../preferences";
import { getCharacterSkin } from "./characters";
import { dockAlertRect, drawDocked } from "./drawDocked";
import { SKIN_IDS } from "./skins";

beforeEach(() => vi.stubGlobal("Path2D", class { constructor(path: string) { expect(path).not.toMatch(/NaN|undefined|Infinity/); } }));
afterEach(() => vi.unstubAllGlobals());

describe("all-character edge poses", () => {
  it.each(CHARACTER_IDS)("renders all dock modes, states and palettes for %s", (character) => {
    for (const dock of DOCK_MODES) for (const state of AGENT_STATES) for (const skin of SKIN_IDS) {
      const calls = new Map<string, ReturnType<typeof vi.fn>>();
      const ctx = new Proxy({}, { get: (_, key) => {
        if (key === "createLinearGradient" || key === "createRadialGradient") return () => ({ addColorStop: vi.fn() });
        const name = String(key); if (!calls.has(name)) calls.set(name, vi.fn()); return calls.get(name);
      } }) as CanvasRenderingContext2D;
      const { session } = createCat("edge", "codex", state, 1, character);
      drawDocked(ctx, dock, session, getCharacterSkin(character, skin), 2.4, { particles: [], lastSpawn: 0, state, enteredAt: 0 }, false, "zh-CN", character);
      expect(calls.get("save")?.mock.calls.length).toBe(calls.get("restore")?.mock.calls.length);
      if (state === "waiting") expect(calls.get("fillText")?.mock.calls.some(([text]) => text === "老板，等你拍板！")).toBe(true);
      for (const call of calls.values()) for (const args of call.mock.calls) for (const value of args) if (typeof value === "number") expect(Number.isFinite(value)).toBe(true);
    }
  });
  it.each(DOCK_MODES)("keeps the %s alert inside its canvas", (dock) => {
    const size = deskCanvasSize(dock); const alert = dockAlertRect(dock);
    expect(alert.x).toBeGreaterThanOrEqual(0); expect(alert.y).toBeGreaterThanOrEqual(0);
    expect(alert.x + alert.width).toBeLessThanOrEqual(size.width);
    expect(alert.y + alert.height).toBeLessThanOrEqual(size.height);
  });
});
