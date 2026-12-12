import * as deskDecor from "./deskDecor";
import * as deskThemes from "./deskThemes";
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
  const rects: { x: number; y: number; width: number; height: number; color: string; matrix: Matrix }[] = [];
  let rectangle: { x: number; y: number; width: number; height: number } | undefined;
  const ctx = new Proxy({} as Record<string, any>, {
    get(target, key: string) {
      if (key in target) return target[key];
      if (key === "save") return () => stack.push([...matrix]);
      if (key === "restore") return () => { matrix = stack.pop()!; };
      if (key === "translate") return (x: number, y: number) => { const [a, b, c, d, e, f] = matrix; matrix = [a, b, c, d, e + a * x + c * y, f + b * x + d * y]; };
      if (key === "scale") return (x: number, y: number) => { transforms.push([x, y]); matrix = [matrix[0] * x, matrix[1] * x, matrix[2] * y, matrix[3] * y, matrix[4], matrix[5]]; };
      if (key === "rotate") return (angle: number) => { const [a, b, c, d, e, f] = matrix; const cos = Math.cos(angle), sin = Math.sin(angle); matrix = [a * cos + c * sin, b * cos + d * sin, c * cos - a * sin, d * cos - b * sin, e, f]; };
      if (key === "fillText") return (value: string, x: number, y: number) => texts.push({ value, x, y, matrix: [...matrix] });
      if (key === "beginPath") return () => { rectangle = undefined; };
      if (key === "roundRect") return (x: number, y: number, width: number, height: number) => { rectangle = { x, y, width, height }; };
      if (key === "fill") return () => { geometry.push([...matrix]); if (rectangle) rects.push({ ...rectangle, color: target.fillStyle, matrix: [...matrix] }); };
      if (key === "createRadialGradient" || key === "createLinearGradient") return () => ({ addColorStop() {} });
      return () => {};
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts, geometry, transforms, stack, rects };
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

describe("crafted workstation integration", () => {
  it.each(deskThemes.DESK_THEME_IDS)("renders %s with every character and state, retaining a gold keyboard and vector provider mark", (deskTheme) => {
    const keyboard = vi.spyOn(deskThemes, "drawMechanicalKeyboard");
    const emblem = vi.spyOn(deskThemes, "drawLaptopEmblem");
    const theme = deskThemes.getDeskTheme(deskTheme);
    const decor = deskDecor.computeDeskDecor({ hour: 23, totalTokens: 50_000_000 });
    for (const character of [...CHARACTER_IDS, "custom:theme"] as const) for (const state of AGENT_STATES) {
      const { session } = createCat("theme", "claude", state, 0.8, character);
      const frame = flipContext();
      drawCat(frame.ctx, session, getCharacterSkin(character, "sakura"), 2.4, { particles: [], state, enteredAt: 0, lastSpawn: 0 }, false, "en", character, false, 0, undefined, true, decor, deskTheme, true);
      expect(keyboard).toHaveBeenLastCalledWith(expect.anything(), theme, state, 2.4, { gold: true, intensity: 0.8 });
      expect(emblem).toHaveBeenLastCalledWith(expect.anything(), "claude", state, 2.4, deskTheme === "cyber-neon" ? expect.any(String) : theme.laptop.emblem, true);
      expect(frame.rects.some((rect) => rect.color === theme.laptop.face)).toBe(true);
      expect(frame.rects.some((rect) => rect.color === theme.mouse.shell)).toBe(true);
      expect(frame.rects.some((rect) => rect.color === theme.mug.body)).toBe(true);
      expect(frame.texts.some((text) => text.value === "{·}")).toBe(false);
      expect(frame.stack).toHaveLength(0);
    }
  });
  it("defaults legacy callers to cyber-neon, freezes new animations with reduced motion and omits accessories in head-only poses", () => {
    const keyboard = vi.spyOn(deskThemes, "drawMechanicalKeyboard"), emblem = vi.spyOn(deskThemes, "drawLaptopEmblem");
    const { session } = createCat("legacy", "codex", "coding");
    const animation: CatAnimation = { particles: [], state: "coding", enteredAt: 0, lastSpawn: 0 };
    drawCat(flipContext().ctx, session, getSkin("tuxedo"), 9, animation, true);
    expect(keyboard).toHaveBeenLastCalledWith(expect.anything(), deskThemes.getDeskTheme(), "coding", 0, expect.anything());
    expect(emblem).toHaveBeenLastCalledWith(expect.anything(), "codex", "coding", 0, expect.any(String), false);
    keyboard.mockClear(); emblem.mockClear();
    const head = flipContext();
    drawCat(head.ctx, session, getSkin("tuxedo"), 9, animation, true, "en", "cyber-cat", true, 0, undefined, true, undefined, "sakura-desk", true);
    expect(keyboard).not.toHaveBeenCalled(); expect(emblem).not.toHaveBeenCalled(); expect(head.stack).toHaveLength(0);
  });
  it.each(["cyber-cat", "overtime-cat", "claude-girl", "qwen-girl", "ernie-girl", "custom:theme"] as const)("keeps the %s mouse clear of the keyboard, laptop, mug and ornaments through its full nudge", (character) => {
    const theme = deskThemes.getDeskTheme("retro-cream");
    const decor = deskDecor.computeDeskDecor({ hour: 23, totalTokens: 50_000_000 });
    const disjoint = (a: { x: number; y: number; width: number; height: number }, b: typeof a) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
    for (const state of ["coding", "tool", "done"] as const) for (const time of [0, Math.PI / 42, Math.PI / 14]) {
      const { session } = createCat("layout", "codex", state, 1, character);
      const frame = flipContext();
      drawCat(frame.ctx, session, getCharacterSkin(character, "tuxedo"), time, { particles: [], state, enteredAt: 0, lastSpawn: 0 }, false, "en", character, false, 0, undefined, false, decor, theme.id);
      const mouse = frame.rects.find((rect) => rect.color === theme.mouse.shell)!;
      const housing = frame.rects.find((rect) => rect.color === theme.keyboard.case)!;
      expect(disjoint(mouse, housing)).toBe(true);
      // Include the full outer silhouette and +/-1.5px travel, rather than just its top face.
      const footprint = { x: 212, y: 202.5, width: 13, height: 13 };
      const obstacles = [
        { x: 137, y: 147, width: 72, height: 41 }, // laptop and base lip
        { x: 30, y: 139, width: 48, height: 61 }, // lamp, including the overtime lamp
        { x: 40, y: 148, width: 37, height: 40 }, // dual monitor
        { x: 223, y: 179, width: 20, height: 23.5 }, // lucky cat (rounded corners checked below)
        { x: 242, y: 175, width: 22, height: 32 }, // sprout
        { x: 226, y: 144, width: 28, height: 53 }, // overtime cups
        { x: 227, y: 185, width: 27, height: 18 }, // Claude book
        { x: 219, y: 169, width: 38, height: 33 }, // Qwen fan
        { x: 219, y: 183, width: 37, height: 19 }, // ERNIE scroll
      ];
      for (const obstacle of obstacles.filter((_, i) => i !== 3)) expect(disjoint(footprint, obstacle)).toBe(true);
      // Lucky cat's only shape below y=201 is its 9x2 elliptical base centered on (232,201).
      const baseLeftAtMouseTop = 232 - 9 * Math.sqrt(1 - ((footprint.y - 201) / 2) ** 2);
      expect(footprint.x + footprint.width).toBeLessThan(baseLeftAtMouseTop);
      const mug = frame.rects.find((rect) => rect.color === theme.mug.body)!;
      const [a, , , d, tx, ty] = mug.matrix;
      expect(disjoint(footprint, { x: mug.x * a + tx, y: mug.y * d + ty, width: mug.width * a + 12, height: mug.height * d })).toBe(true);
      expect(mouse.x + mouse.width).toBeLessThan(225); expect(mouse.y + mouse.height).toBeLessThan(216);
    }
  });
});
