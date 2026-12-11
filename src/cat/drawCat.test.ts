import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawCat, updateParticles, type CatAnimation } from "./drawCat";
import { getSkin, SKIN_IDS } from "./skins";
import { createCat } from "../demo/scenarios";
import type { Language } from "../i18n";
import { AGENT_STATES, CHARACTER_IDS } from "../types/agent";
import { getCharacterSkin } from "./characters";

beforeEach(() => vi.stubGlobal("Path2D", class { constructor(public path: string) { expect(path).not.toMatch(/NaN|undefined|Infinity/); } }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("canvas speech localization", () => {
  it("spawns one pink/gold heart burst per pet, keeps it across state changes, and expires it", () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
    const { session } = createCat("pet");
    const animation: CatAnimation = { particles: [], state: "idle", enteredAt: 0, lastSpawn: 0 };
    updateParticles(animation, session, 1, 0.016, 2800);
    expect(animation.particles.filter((p) => p.kind === "heart")).toHaveLength(14);
    expect(new Set(animation.particles.filter((p) => p.kind === "heart").map((p) => p.color))).toEqual(new Set(["#ff9dc8", "#ffd780"]));
    updateParticles(animation, session, 1.016, 0.016, 2800);
    expect(animation.particles.filter((p) => p.kind === "heart")).toHaveLength(14);
    session.state = "coding";
    updateParticles(animation, session, 1.032, 0.016, 2800);
    expect(animation.particles.filter((p) => p.kind === "heart")).toHaveLength(14);
    clock.mockReturnValue(2801);
    updateParticles(animation, session, 3, 2, 2800);
    expect(animation.particles.some((p) => p.kind === "heart")).toBe(false);
    clock.mockRestore();
  });
  it.each(CHARACTER_IDS)("renders every state of %s with balanced context saves", (character) => {
    for (const state of AGENT_STATES) for (const skin of SKIN_IDS) {
      const calls = new Map<string, ReturnType<typeof vi.fn>>();
      const context = new Proxy({}, { get: (_, key) => {
        if (key === "createLinearGradient" || key === "createRadialGradient") return () => ({ addColorStop: vi.fn() });
        const name = String(key); if (!calls.has(name)) calls.set(name, vi.fn()); return calls.get(name);
      } }) as CanvasRenderingContext2D;
      const { session } = createCat("state", "codex", state, 0.95, character);
      drawCat(context, session, getCharacterSkin(character, skin), 2.4, { particles: [], state, enteredAt: 0, lastSpawn: 0 }, false, "zh-CN", character);
      expect(calls.get("save")?.mock.calls.length).toBe(calls.get("restore")?.mock.calls.length);
      if (state === "waiting") expect(calls.get("fillText")?.mock.calls.some(([value]) => value === "老板，等你拍板！")).toBe(true);
    }
  });
  it.each([["zh-CN", undefined, "老板，等你拍板！"], ["en", undefined, "Needs your approval!"], ["zh-CN", "Your input is needed", "老板，等你拍板！"], ["zh-CN", "Custom approval text", "Custom approval text"]] as const)("paints %s waiting copy", (language, message, expected) => {
    const fillText = vi.fn();
    const context = new Proxy({}, { get: (_, key) => key === "fillText" ? fillText : key === "createRadialGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn() }) as CanvasRenderingContext2D;
    const { session } = createCat("waiting", "codex", "waiting");
    session.waitingMessage = message;
    drawCat(context, session, getSkin("tuxedo"), 0, { particles: [], state: "waiting", enteredAt: 0, lastSpawn: 0 }, true, language as Language);
    expect(fillText.mock.calls.some(([text]) => text === expected)).toBe(true);
  });
});
