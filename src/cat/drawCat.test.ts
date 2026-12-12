import * as deskDecor from "./deskDecor";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CAT_WIDTH, drawCat, updateParticles, type CatAnimation } from "./drawCat";
import { getSkin, SKIN_IDS } from "./skins";
import { createCat } from "../demo/scenarios";
import type { Language } from "../i18n";
import { AGENT_STATES, CHARACTER_IDS } from "../types/agent";
import { getCharacterSkin } from "./characters";

beforeEach(() => vi.stubGlobal("Path2D", class { constructor(public path: string) { expect(path).not.toMatch(/NaN|undefined|Infinity/); } }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function flipContext() {
  type Matrix = [number, number, number, number, number, number];
  let matrix: Matrix = [1, 0, 0, 1, 0, 0];
  const stack: Matrix[] = [];
  const texts: { value: string; x: number; y: number; matrix: Matrix }[] = [];
  const geometry: Matrix[] = [];
  const transforms: [number, number][] = [];
  const ctx = new Proxy({} as Record<string, any>, {
    get(target, key: string) {
      if (key in target) return target[key];
      if (key === "save") return () => stack.push([...matrix]);
      if (key === "restore") return () => { matrix = stack.pop()!; };
      if (key === "translate") return (x: number, y: number) => { const [a, b, c, d, e, f] = matrix; matrix = [a, b, c, d, e + a * x + c * y, f + b * x + d * y]; };
      if (key === "scale") return (x: number, y: number) => { transforms.push([x, y]); matrix = [matrix[0] * x, matrix[1] * x, matrix[2] * y, matrix[3] * y, matrix[4], matrix[5]]; };
      if (key === "rotate") return (angle: number) => { const [a, b, c, d, e, f] = matrix; const cos = Math.cos(angle), sin = Math.sin(angle); matrix = [a * cos + c * sin, b * cos + d * sin, c * cos - a * sin, d * cos - b * sin, e, f]; };
      if (key === "fillText") return (value: string, x: number, y: number) => texts.push({ value, x, y, matrix: [...matrix] });
      if (key === "fill") return () => geometry.push([...matrix]);
      if (key === "createRadialGradient" || key === "createLinearGradient") return () => ({ addColorStop() {} });
      return () => {};
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts, geometry, transforms, stack };
}

describe("readable horizontal reflection", () => {
  it.each(CHARACTER_IDS)("reflects %s and its desk while leaving all drawn glyphs readable", (character) => {
    for (const state of AGENT_STATES) {
      const { session } = createCat("flip", "codex", state, 0.8, character);
      session.toolName = "Search";
      const frame = flipContext();
      const animation: CatAnimation = { particles: [{ kind: "chip", text: "lib.rs", x: 100, y: 80, vx: 0, vy: 0, life: 1, maxLife: 2, size: 3, color: "#fff" }], state, enteredAt: 0, lastSpawn: 0 };
      drawCat(frame.ctx, session, getCharacterSkin(character, "tuxedo"), 0, animation, true, "en", character, false, 0, "Friendly banter", true);
      expect(frame.transforms).toContainEqual([-1, 1]);
      expect(frame.geometry.some((matrix) => matrix[0] < 0)).toBe(true);
      expect(frame.stack).toHaveLength(0);
      for (const { matrix } of frame.texts) {
        expect(matrix[0]).toBeGreaterThan(0);
        expect(matrix[0] * matrix[3] - matrix[1] * matrix[2]).toBeGreaterThan(0);
      }
      if (state === "tool") expect(frame.texts.some(({ value }) => value === "⌕ Search")).toBe(true);
      const particle = frame.texts.find(({ value }) => value === "lib.rs")!;
      expect(particle.matrix[4]).toBe(CAT_WIDTH - 100);
      expect(particle.matrix[5]).toBe(81);
      const overlay = frame.texts.find(({ value }) => value === (state === "waiting" ? "Needs your approval!" : "Friendly banter"))!;
      expect(overlay.matrix).toEqual([1, 0, 0, 1, 0, 0]);
    }
  });
  it("defaults to the original direction and balances head-only mirror state", () => {
    const { session } = createCat("head", "codex", "idle");
    const animation: CatAnimation = { particles: [], state: "idle", enteredAt: 0, lastSpawn: 0 };
    const normal = flipContext(); drawCat(normal.ctx, session, getSkin("tuxedo"), 0, animation, true);
    expect(normal.transforms).not.toContainEqual([-1, 1]);
    const head = flipContext(); drawCat(head.ctx, session, getSkin("tuxedo"), 0, animation, true, "en", "cyber-cat", true, 0, undefined, true);
    expect(head.transforms).toContainEqual([-1, 1]); expect(head.stack).toHaveLength(0);
  });
});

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


describe("desk ambiance rendering", () => {
  it.each(CHARACTER_IDS)("forwards decor for %s, mirrors art, and leaves head-only poses clean", (character) => {
    const decor = deskDecor.computeDeskDecor({ hour: 23, totalTokens: 50_000_000 });
    const spy = vi.spyOn(deskDecor, "drawDeskOrnaments");
    const cat = createCat("decor", "codex", "coding", 0.6, character);
    const animation: CatAnimation = { particles: [], state: "coding", enteredAt: 0, lastSpawn: 0 };
    const frame = flipContext();
    drawCat(frame.ctx, cat.session, getCharacterSkin(character, "tuxedo"), 2, animation, false, "en", character, false, 0, undefined, true, decor);
    expect(spy).toHaveBeenLastCalledWith(expect.anything(), decor, 2, expect.any(String), character !== "overtime-cat");
    expect(frame.stack).toHaveLength(0); expect(frame.transforms).toContainEqual([-1, 1]);
    spy.mockClear();
    drawCat(frame.ctx, cat.session, getSkin("tuxedo"), 2, animation, true, "en", character, true, 0, undefined, true, decor);
    expect(spy).not.toHaveBeenCalled(); expect(frame.stack).toHaveLength(0);
  });
});
