import { armStrokePhase, computePortraitRig, inwardArmTuck, paintedArmSpan, portraitMeshProfile, PORTRAIT_MESH_TRIANGLES } from "./portraitMesh";
import { NO_KEYBOARD_HAND_IDS, characterHandRig, clearHandSpriteCache, handSpriteUrl, setHandSpriteForTest } from "./characterHands";
import * as deskDecor from "./deskDecor";
import * as deskThemes from "./deskThemes";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CAT_WIDTH, drawCat, portraitAnchorY, updateParticles, type CatAnimation } from "./drawCat";
import { getSkin, SKIN_IDS } from "./skins";
import { createCat } from "../demo/scenarios";
import type { Language } from "../i18n";
import { AGENT_STATES, CHARACTER_IDS, MODEL_STYLE_IDS, isCustomCharacterId } from "../types/agent";
import { clearModelSpriteCache, modelSpriteUrl, paletteFilterForSkin, setModelSpriteForTest } from "./modelSprites";
import { getCharacterSkin } from "./characters";

beforeEach(() => vi.stubGlobal("Path2D", class { constructor(public path: string) { expect(path).not.toMatch(/NaN|undefined|Infinity/); } }));
afterEach(() => { clearHandSpriteCache(); clearModelSpriteCache(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function flipContext() {
  type Matrix = [number, number, number, number, number, number];
  type Rect = { x: number; y: number; width: number; height: number };
  let matrix: Matrix = [1, 0, 0, 1, 0, 0];
  let clip: Rect | undefined;
  const stack: { matrix: Matrix; props: Record<string, any>; clip?: Rect }[] = [];
  let order = 0;
  const texts: { value: string; x: number; y: number; color: string; font: string; alpha: number; matrix: Matrix }[] = [];
  const geometry: Matrix[] = [];
  const images: { args: any[]; matrix: Matrix; smoothing: boolean; quality: string; filter: string; clip?: Rect; order: number }[] = [];
  const transforms: [number, number][] = [];
  const fills: { color: string; alpha: number; matrix: Matrix; filter: string; clip?: Rect; order: number }[] = [];
  type Oval = { x: number; y: number; rx: number; ry: number };
  const strokes: { points: number[][]; oval?: Oval; color: string; width: number; cap: string; matrix: Matrix; order: number }[] = [];
  const rects: (Rect & (typeof fills)[number])[] = [];
  const ellipses: (Oval & { color: string; matrix: Matrix; order: number })[] = [];
  let rectangle: Rect | undefined;
  let oval: Oval | undefined;
  let points: number[][] = [];
  const ctx = new Proxy({ filter: "none", imageSmoothingEnabled: true, imageSmoothingQuality: "low" } as Record<string, any>, {
    get(target, key: string) {
      if (key in target) return target[key];
      if (key === "save") return () => stack.push({ matrix: [...matrix], props: { ...target }, clip });
      if (key === "restore") return () => {
        const saved = stack.pop()!; matrix = saved.matrix; clip = saved.clip;
        Object.keys(target).forEach((name) => delete target[name]); Object.assign(target, saved.props);
      };
      if (key === "transform") return (a: number, b: number, c: number, d: number, e: number, f: number) => {
        const [A, B, C, D, E, F] = matrix;
        matrix = [A*a+C*b, B*a+D*b, A*c+C*d, B*c+D*d, A*e+C*f+E, B*e+D*f+F];
      };
      if (key === "translate") return (x: number, y: number) => { const [a, b, c, d, e, f] = matrix; matrix = [a, b, c, d, e + a * x + c * y, f + b * x + d * y]; };
      if (key === "scale") return (x: number, y: number) => { transforms.push([x, y]); matrix = [matrix[0] * x, matrix[1] * x, matrix[2] * y, matrix[3] * y, matrix[4], matrix[5]]; };
      if (key === "rotate") return (angle: number) => { const [a, b, c, d, e, f] = matrix; const cos = Math.cos(angle), sin = Math.sin(angle); matrix = [a * cos + c * sin, b * cos + d * sin, c * cos - a * sin, d * cos - b * sin, e, f]; };
      if (key === "drawImage") return (...args: any[]) => { geometry.push([...matrix]); images.push({ args, matrix: [...matrix], smoothing: target.imageSmoothingEnabled, quality: target.imageSmoothingQuality, filter: target.filter, clip, order: order++ }); };
      if (key === "fillText") return (value: string, x: number, y: number) => texts.push({ value, x, y, color: target.fillStyle, font: target.font, alpha: target.globalAlpha ?? 1, matrix: [...matrix] });
      if (key === "beginPath") return () => { rectangle = undefined; oval = undefined; points = []; };
      if (key === "moveTo" || key === "lineTo") return (x: number, y: number) => points.push([x, y]);
      if (key === "stroke") return () => strokes.push({ points: points.map((point) => [...point]), oval, color: target.strokeStyle, width: target.lineWidth, cap: target.lineCap, matrix: [...matrix], order: order++ });
      if (key === "roundRect") return (x: number, y: number, width: number, height: number) => { rectangle = { x, y, width, height }; };
      if (key === "ellipse") return (x: number, y: number, rx: number, ry: number) => { oval = { x, y, rx, ry }; };
      if (key === "clip") return () => { if (rectangle) clip = { ...rectangle }; };
      if (key === "fill") return () => {
        geometry.push([...matrix]);
        const fill = { color: target.fillStyle, alpha: target.globalAlpha ?? 1, matrix: [...matrix] as Matrix, filter: target.filter, clip, order: order++ };
        fills.push(fill);
        if (rectangle) rects.push({ ...rectangle, ...fill });
        if (oval) ellipses.push({ ...oval, color: target.fillStyle, matrix: [...matrix], order: fill.order });
      };
      if (key === "createRadialGradient" || key === "createLinearGradient") return () => ({ addColorStop() {} });
      return () => {};
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts, geometry, transforms, stack, rects, images, fills, ellipses, strokes };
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
    expect(normal.rects.find(rect => rect.x === 104 && rect.y === 124)!.matrix).toEqual([1, 0, 0, 1, 0, 0]);
    const head = flipContext(); drawCat(head.ctx, session, getSkin("tuxedo"), 0, animation, true, "en", "cyber-cat", true, 0, undefined, true);
    expect(head.transforms).toContainEqual([-1, 1]); expect(head.stack).toHaveLength(0);
  });
});

describe("canvas speech localization", () => {
  it.each(["coding", "error", "idle", "waiting"] as const)("caps %s code pills at two above the laptop without suppressing other effects", (state) => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { session } = createCat("particles", "codex", state, 1);
    const animation: CatAnimation = { particles: [], state, enteredAt: 0, lastSpawn: -2 };
    for (let frame = 0; frame < 10; frame++) {
      updateParticles(animation, session, frame * 1.5, 0);
      const chips = animation.particles.filter((particle) => particle.kind === "chip");
      expect(chips.length).toBeLessThanOrEqual(2);
      for (const chip of chips) {
        expect(chip.x).toBeGreaterThanOrEqual(174); expect(chip.x).toBeLessThanOrEqual(226);
        expect(chip.y).toBe(state === "idle" ? 84 : 142);
        if (state === "coding") expect(["+64 tok", "lib.rs", "git diff", "+128 tok"]).toContain(chip.text);
      }
    }
    expect(animation.particles.filter((particle) => particle.kind === "chip")).toHaveLength(2);
    if (state === "coding" || state === "error") {
      const effects = animation.particles.filter((particle) => particle.kind !== "chip");
      expect(effects.length).toBeGreaterThan(2);
      expect(effects.every((particle) => particle.x >= 112 && particle.x <= 184 && particle.y === 188)).toBe(true);
    }
    updateParticles(animation, session, 15, 3);
    updateParticles(animation, session, 16.5, 0);
    expect(animation.particles.filter((particle) => particle.kind === "chip")).toHaveLength(1);
  });
  it("keeps the victory confetti burst centered above the desk", () => {
    const { session } = createCat("confetti", "codex", "done");
    const animation: CatAnimation = { particles: [], state: "coding", enteredAt: 0, lastSpawn: 0 };
    updateParticles(animation, session, 1, 0);
    expect(animation.particles).toHaveLength(42);
    expect(animation.particles.every((particle) => particle.kind === "confetti" && particle.x === 150 && particle.y === 90)).toBe(true);
  });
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
    const context = new Proxy({}, { get: (_, key) => key === "fillText" ? fillText : key === "createRadialGradient" || key === "createLinearGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn() }) as CanvasRenderingContext2D;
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
    expect(spy).toHaveBeenLastCalledWith(expect.anything(), decor, 2, expect.any(String), true);
    expect(frame.stack).toHaveLength(0); expect(frame.transforms).toContainEqual([-1, 1]);
    spy.mockClear();
    drawCat(frame.ctx, cat.session, getSkin("tuxedo"), 2, animation, true, "en", character, true, 0, undefined, true, decor);
    expect(spy).not.toHaveBeenCalled(); expect(frame.stack).toHaveLength(0);
  });
});

describe("crafted workstation integration", () => {
  const combinations = deskThemes.DESK_THEME_IDS.flatMap((deskTheme) => MODEL_STYLE_IDS.flatMap((style) => [...CHARACTER_IDS, "custom:theme" as const].map((character) => ({ deskTheme, style, character }))));
  it.each(combinations)("renders $character / $style with $deskTheme and live peripherals in every state", ({ deskTheme, style, character }) => {
    const keyboard = vi.spyOn(deskThemes, "drawMechanicalKeyboard");
    const emblem = vi.spyOn(deskThemes, "drawLaptopEmblem");
    const ornaments = vi.spyOn(deskDecor, "drawDeskOrnaments");
    const theme = deskThemes.getDeskTheme(deskTheme);
    const decor = deskDecor.computeDeskDecor({ hour: 23, totalTokens: 50_000_000 });
    if (!isCustomCharacterId(character)) setModelSpriteForTest(modelSpriteUrl(style, character), { complete: true, naturalWidth: 576, naturalHeight: 544 } as HTMLImageElement);
    for (const state of AGENT_STATES) {
      const { session } = createCat("theme", "claude", state, 0.8, character);
      const frame = flipContext();
      const skin = getCharacterSkin(character, "sakura");
      drawCat(frame.ctx, session, skin, 2.4, { particles: [], state, enteredAt: 0, lastSpawn: 0 }, false, "en", character, false, 0, undefined, true, decor, deskTheme, true, style);
      expect(keyboard).toHaveBeenLastCalledWith(expect.anything(), theme, state, 2.4, { x: 100, y: 181, width: 92, height: 18.5, gold: true, intensity: 0.8 });
      expect(emblem).toHaveBeenLastCalledWith(expect.anything(), "claude", state, 2.4, deskTheme === "cyber-neon" ? expect.any(String) : theme.laptop.emblem, true);
      expect(ornaments).toHaveBeenLastCalledWith(expect.anything(), decor, 2.4, expect.any(String), true);
      expect(frame.fills.some((fill) => fill.color === (theme.useSkinDesk ? skin.desk : theme.desk.surface))).toBe(true);
      expect(frame.fills.some((fill) => fill.color === theme.mat.fill)).toBe(true);
      const laptop = frame.rects.find((rect) => rect.color === theme.laptop.face)!;
      expect(laptop.matrix.slice(0, 4)).toEqual([-0.96, -0.16, -0.05, 0.98]);
      expect(laptop.matrix[5]).toBe(203.8);
      expect(laptop.matrix[4]).toBeCloseTo(CAT_WIDTH - 228.5 - (state === "error" ? Math.sin(2.4 * 35) * 1.3 : 0));
      expect(frame.rects.some((rect) => rect.color === theme.mouse.shell)).toBe(true);
      expect(frame.rects.some((rect) => rect.color === theme.mug.body)).toBe(true);
      for (const fill of frame.fills.filter((fill) => [theme.laptop.face, theme.mouse.shell, theme.mug.body, theme.mat.fill].includes(fill.color))) {
        expect(fill.filter).toBe("none"); expect(fill.clip).toBeUndefined();
        if (frame.images.length) expect(fill.order).toBeGreaterThan(frame.images[0].order);
      }
      expect(frame.texts.some((text) => text.value === "{·}")).toBe(false);
      expect(frame.stack).toHaveLength(0);
    }
  });
  it.each([false, true])("keeps vector status badges readable on the angled lid with flip=%s", flip => {
    for (const stalled of [false, true]) {
      const { session } = createCat("badge", "codex", "error");
      const frame = flipContext();
      drawCat(frame.ctx, session, getSkin("tuxedo"), 0, { particles: [], state: "error", enteredAt: 0, lastSpawn: 0 },
        false, "en", "cyber-cat", false, 0, undefined, flip, undefined, "retro-cream", stalled);
      const badge = frame.rects.find(r => r.color === "#162034" && r.width === 10 && r.height === 10)!;
      const [a, b, c, d] = badge.matrix;
      expect(a).toBeCloseTo(0.96 * 0.64);
      expect(b).toBeCloseTo((flip ? 0.16 : -0.16) * 0.64);
      expect(a * d - b * c).toBeCloseTo(0.9488 * 0.64 ** 2);
    }
  });
  it("defaults legacy callers to cyber-neon, freezes new animations with reduced motion and omits accessories in head-only poses", () => {
    const keyboard = vi.spyOn(deskThemes, "drawMechanicalKeyboard"), emblem = vi.spyOn(deskThemes, "drawLaptopEmblem");
    const { session } = createCat("legacy", "codex", "coding");
    const animation: CatAnimation = { particles: [], state: "coding", enteredAt: 0, lastSpawn: 0 };
    drawCat(flipContext().ctx, session, getSkin("tuxedo"), 9, animation, true, "en", "custom:theme");
    expect(keyboard).toHaveBeenLastCalledWith(expect.anything(), deskThemes.getDeskTheme(), "coding", 0, expect.anything());
    expect(emblem).toHaveBeenLastCalledWith(expect.anything(), "codex", "coding", 0, expect.any(String), false);
    keyboard.mockClear(); emblem.mockClear();
    const head = flipContext();
    drawCat(head.ctx, session, getSkin("tuxedo"), 9, animation, true, "en", "cyber-cat", true, 0, undefined, true, undefined, "sakura-desk", true);
    expect(keyboard).not.toHaveBeenCalled(); expect(emblem).not.toHaveBeenCalled(); expect(head.stack).toHaveLength(0);
  });
  it.each([...CHARACTER_IDS, "custom:theme" as const])("flashes alternating key impacts for %s directly over the keycaps", (character) => {
    const theme = deskThemes.getDeskTheme("sakura-desk");
    const intensity = 0.8, rate = armStrokePhase(1, intensity);
    for (const state of ["coding", "tool"] as const) for (const [phase, side] of [[Math.PI / 2, -1], [3 * Math.PI / 2, 1]]) {
      const time = phase / rate;
      const { session } = createCat("keystrokes", "codex", state, intensity, character);
      const frame = flipContext();
      drawCat(frame.ctx, session, getCharacterSkin(character, "tuxedo"), time, { particles: [], state, enteredAt: 0, lastSpawn: 0 }, false, "en", character, false, 0, undefined, false, undefined, theme.id);
      const handsFree = NO_KEYBOARD_HAND_IDS.some(id => id === character);
      const aura = frame.strokes.find(stroke => stroke.oval?.y === 189.5 && stroke.width === 1.2);
      if (handsFree && state === "tool") {
        const mouseX = 201 + Math.sin(phase * 0.5) * 1.2;
        expect(aura?.oval).toMatchObject({ x: expect.closeTo(mouseX), rx: expect.closeTo(7.2 + Math.sin(phase) * 0.9) });
        expect(frame.texts).toContainEqual(expect.objectContaining({ value: "✦", x: expect.closeTo(mouseX + Math.cos(time * 7) * 8) }));
      } else expect(aura).toBeUndefined();
      const impacts = frame.strokes.filter((stroke) => stroke.oval && stroke.color === `${theme.laptop.emblem}88`);
      if (state === "tool" && side === 1) { expect(impacts).toHaveLength(0); continue; }
      expect(impacts).toHaveLength(1);
      const impact = impacts[0];
      const span = handsFree ? 24 : characterHandRig(character).halfSpan;
      const x = 146 + side * span + (side === -1 ? Math.sin(time * 4.6) : Math.cos(time * 5.3)) * 3.4;
      expect(impact.oval).toEqual({ x, y: handsFree ? 189.5 : 190, rx: 13, ry: 3.5 });
      expect(impact.matrix).toEqual([1, 0, 0, 1, 0, 0]);
      expect(impact.width).toBe(1);
      const keycaps = frame.rects.filter((rect) => rect.color === theme.keyboard.keyShade);
      expect(keycaps.length).toBeGreaterThan(0);
      expect(impact.order).toBeGreaterThan(Math.max(...keycaps.map((cap) => cap.order)));
      const laptop = frame.rects.find((rect) => rect.color === theme.laptop.face)!;
      const keyboardCase = frame.rects.find(rect => rect.color === theme.keyboard.case)!;
      expect(laptop.order).toBeGreaterThan(keyboardCase.order);
      expect(laptop.order).toBeGreaterThan(Math.max(...keycaps.map(cap => cap.order)));
      if (handsFree) {
        expect(frame.ellipses).toContainEqual(expect.objectContaining({ x, y: 189.5, rx: 2.6 }));
        expect(frame.texts).toContainEqual(expect.objectContaining({ value: "✦", x, y: 181 }));
      } else {
        const spark = frame.ellipses.find((ellipse) => ellipse.rx === 1 && ellipse.ry === 1 && ellipse.color === theme.laptop.emblem)!;
        expect(spark).toMatchObject({ x: x + 1, y: 185 });
        expect(spark.order).toBeGreaterThan(impact.order);
      }
      expect(frame.stack).toHaveLength(0);
    }
    const { session } = createCat("no-keystroke", "codex", "coding", intensity, character);
    const frame = flipContext();
    drawCat(frame.ctx, session, getCharacterSkin(character, "tuxedo"), 0, { particles: [], state: "coding", enteredAt: 0, lastSpawn: 0 }, true, "en", character, false, 0, undefined, false, undefined, theme.id);
    expect(frame.strokes.filter((stroke) => stroke.oval && stroke.color === `${theme.laptop.emblem}88`)).toHaveLength(0);
  });
  it.each([false, true])("keeps coding furniture and peripherals stationary with flip=%s", (flip) => {
    const theme = deskThemes.getDeskTheme("retro-cream");
    const { session } = createCat("steady", "codex", "coding", 1, "overtime-cat");
    const frames = [0.02, 0.12, 0.7].map((time) => {
      const frame = flipContext();
      drawCat(frame.ctx, session, getSkin("tuxedo"), time, { particles: [], state: "coding", enteredAt: 0, lastSpawn: 0 }, false, "en", "overtime-cat", false, 0, undefined, flip, undefined, theme.id);
      const materials = ["#151a30", theme.desk.surface, theme.laptop.face, theme.mouse.shell, theme.mug.body];
      return {
        materials: frame.fills.filter((fill) => materials.includes(fill.color)).map(({ color, matrix }) => ({ color, matrix })),
        mouse: frame.rects.find((rect) => rect.color === theme.mouse.shell),
      };
    });
    for (const frame of frames.slice(1)) {
      expect(frame.materials).toEqual(frames[0].materials);
      expect(frame.mouse).toMatchObject({ x: frames[0].mouse!.x, y: frames[0].mouse!.y, matrix: frames[0].mouse!.matrix });
    }
  });
  it.each(MODEL_STYLE_IDS)("clips every %s wrist at the desk and aligns painted sleeves across all portraits", style => {
    for (const character of CHARACTER_IDS) {
      const hand = { complete: true, naturalWidth: 192 } as HTMLImageElement;
      setModelSpriteForTest(modelSpriteUrl(style, character), { complete: true, naturalWidth: 576, naturalHeight: 544 } as HTMLImageElement);
      setHandSpriteForTest(handSpriteUrl(style, character), hand);
      const handsFree = NO_KEYBOARD_HAND_IDS.some(id => id === character);
      const waving = character === "overtime-cat" && style === "gacha-chibi";
      for (const state of AGENT_STATES) {
        const t = state === "idle" ? 0.5 : 0.35;
        const { session } = createCat("desk-edge", "codex", state, 1, character);
        const frame = flipContext();
        drawCat(frame.ctx, session, getCharacterSkin(character, "tuxedo"), t,
          { particles: [], state, enteredAt: 0, lastSpawn: 0 }, false, "en", character, false, 0, undefined, false, undefined, "cyber-neon", false, style);
        const palms = frame.images.filter(entry => entry.args[0] === hand);
        expect(palms, character).toHaveLength(handsFree ? 0 : waving ? 1 : 2);
        const rig = computePortraitRig(state, t, 1, 0, false, character, style);
        const span = paintedArmSpan(character, style);
        if (waving) expect(inwardArmTuck(character, style, 1)).toBe(0);
        for (const [index, palm] of palms.entries()) {
          expect(palm.clip).toEqual({ x: 30, y: 179.8, width: 240, height: 42 });
          const side = index === 0 ? -1 : 1;
          const limb = side === -1 ? rig.leftArm : rig.rightArm;
          if (state === "idle" || state === "coding") {
            expect(span - inwardArmTuck(character, style, side)).toBe(characterHandRig(character, style).halfSpan);
            expect(Math.abs(146 + side * span + limb.dx - palm.matrix[4])).toBeLessThan(1.5);
          }
          if (state === "tool" && side === 1) {
            expect(span + limb.dx).toBeCloseTo(50 + Math.sin(t * 9.5) * 1.4);
          }
        }
        expect(frame.stack).toHaveLength(0);
      }
    }
  });
  it.each(CHARACTER_IDS)("keeps %s free of chest sticks and renders only the missing hands in every state", (character) => {
    setModelSpriteForTest(modelSpriteUrl("gacha-chibi", character), { complete: true, naturalWidth: 576, naturalHeight: 544 } as HTMLImageElement);
    const hand = { complete: true, naturalWidth: 192 } as HTMLImageElement;
    setHandSpriteForTest(handSpriteUrl("gacha-chibi", character), hand);
    for (const state of AGENT_STATES) {
      const { session } = createCat("painted-arms", "codex", state, 0.8, character);
      const frame = flipContext();
      drawCat(frame.ctx, session, getCharacterSkin(character, "tuxedo"), 0.35, { particles: [], state, enteredAt: 0, lastSpawn: 0 }, false, "en", character);
      expect(frame.images.length).toBeGreaterThan(0);
      expect(frame.strokes.filter((stroke) => stroke.width >= 9 && stroke.points.length === 2 && [121, 171].includes(stroke.points[0][0]))).toHaveLength(0);
      const palms = frame.images.filter(image => image.args[0] === hand);
      const count = NO_KEYBOARD_HAND_IDS.some(id => id === character) ? 0 : character === "overtime-cat" ? 1 : 2;
      expect(new Set(palms.map(image => image.matrix[4])).size).toBe(count);
      if (count && state !== "idle") {
        const rig = computePortraitRig(state, 0.35, 0.8, 0, false);
        const home = 146 - characterHandRig(character).halfSpan - (state === "error" ? 3 : state === "tool" ? 1 : 0);
        const shake = state === "error" ? Math.sin(0.35 * 35) * 1.3 : 0;
        expect(palms[0].matrix[4]).toBeCloseTo(home + rig.leftArm.travelX + rig.torsoDx * 0.35 + shake);
        if (state === "coding") expect(palms[0].matrix[5]).toBeCloseTo(characterHandRig(character).homeY - 0.2 + rig.leftArm.strike * 2.82);
      }
      expect(frame.rects.filter((rect) => rect.width === 18 && rect.height === 7 && rect.color === "#fffaf3")).toHaveLength(0);
      expect(frame.stack).toHaveLength(0);
    }
  });
  it.each([false, true])("plants the waiting pennant behind the laptop with flip=%s", (flip) => {
    const theme = deskThemes.getDeskTheme("retro-cream");
    for (const state of AGENT_STATES) for (const time of [Math.PI / 12, 0.7]) {
      const { session } = createCat("desk-flag", "codex", state, 0.8, "gpt-girl");
      const frame = flipContext();
      drawCat(frame.ctx, session, getCharacterSkin("gpt-girl", "tuxedo"), time, { particles: [], state, enteredAt: 0, lastSpawn: 0 }, false, "en", "gpt-girl", false, 0, undefined, flip, undefined, theme.id);
      const poles = frame.strokes.filter((stroke) => stroke.color === "#ffe4e9");
      const bases = frame.ellipses.filter((ellipse) => ellipse.x === 216 && ellipse.y === 185.5 && ellipse.rx === 3.8 && ellipse.ry === 2);
      expect(poles).toHaveLength(state === "waiting" ? 1 : 0);
      expect(bases).toHaveLength(state === "waiting" ? 1 : 0);
      if (state !== "waiting") continue;
      const [pole] = poles, [base] = bases;
      expect(pole).toMatchObject({ points: [[0, 0], [0, -48]], width: 2.6 });
      expect(pole.matrix[4]).toBe(flip ? CAT_WIDTH - 216 : 216);
      expect(pole.matrix[5]).toBe(185);
      expect(base.color).toBe(theme.laptop.shell);
      expect(base.x - base.rx).toBeGreaterThan(207);
      const laptop = frame.rects.find((rect) => rect.color === theme.laptop.face)!;
      expect(pole.order).toBeLessThan(laptop.order);
      expect(pole.order).toBeGreaterThan(base.order);
      const glyph = frame.texts.find((text) => text.value === "!" && text.color === "#fff6f8")!;
      expect(glyph.font).toContain("15px");
      expect(glyph.matrix[0] * glyph.matrix[3] - glyph.matrix[1] * glyph.matrix[2]).toBeGreaterThan(0);
      expect(frame.stack).toHaveLength(0);
    }
  });
  it.each([false, true])("keeps the coffee mug seated in every state with flip=%s", (flip) => {
    const theme = deskThemes.getDeskTheme("retro-cream");
    for (const state of AGENT_STATES) for (const time of [0, Math.PI / 10.8, Math.PI / 12, 0.7]) {
      const { session } = createCat("grounded-mug", "codex", state);
      const frame = flipContext();
      drawCat(frame.ctx, session, getSkin("tuxedo"), time, { particles: [], state, enteredAt: 0, lastSpawn: 0 }, false, "en", "cyber-cat", false, 0, undefined, flip, undefined, theme.id);
      const mug = frame.rects.find((rect) => rect.color === theme.mug.body)!;
      const chair = frame.rects.find((rect) => rect.x === 104 && rect.y === 124)!;
      // Error shake moves the entire workstation; the cup stays fixed relative to it.
      expect(mug.matrix.slice(0, 4)).toEqual(flip ? [-1, -0, 0, 1] : [1, 0, 0, 1]);
      expect(mug.matrix[4] - chair.matrix[4]).toBeCloseTo(flip ? -58 : 58);
      expect(mug.matrix[5]).toBe(193.5);
      const saucer = frame.ellipses.find((ellipse) => ellipse.x === 0 && ellipse.y === 17.5 && ellipse.rx === 11 && ellipse.ry === 2)!;
      expect(saucer.matrix).toEqual(mug.matrix);
    }
  });
  it.each([...CHARACTER_IDS, "custom:theme" as const])("keeps the %s mouse clear of the keyboard, laptop, mug and ornaments through its full nudge", (character) => {
    const theme = deskThemes.getDeskTheme("retro-cream");
    const decor = deskDecor.computeDeskDecor({ hour: 23, totalTokens: 50_000_000 });
    const disjoint = (a: { x: number; y: number; width: number; height: number }, b: typeof a) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
    for (const state of ["coding", "tool", "done"] as const) for (const time of [0, Math.PI / 19, 3 * Math.PI / 19]) {
      const { session } = createCat("layout", "codex", state, 1, character);
      const frame = flipContext();
      drawCat(frame.ctx, session, getCharacterSkin(character, "tuxedo"), time, { particles: [], state, enteredAt: 0, lastSpawn: 0 }, false, "en", character, false, 0, undefined, false, decor, theme.id);
      const mouse = frame.rects.find((rect) => rect.color === theme.mouse.shell)!;
      const housing = frame.rects.find((rect) => rect.color === theme.keyboard.case)!;
      expect(housing).toMatchObject({ x: 100, y: 181, width: 92, height: 18.5 });
      expect(mouse.x + mouse.width / 2).toBeCloseTo(201 + (state === "tool" ? Math.sin(time * 9.5) * 1.2 : 0));
      expect(mouse).toMatchObject({ y: 184.5, width: 9.2, height: 9.6 });
      const footprint = { x: 195, y: 183, width: 12, height: 12.2 };
      const laptop = { x: 200, y: 189, width: 52.5, height: 30 };
      expect(disjoint(footprint, housing)).toBe(true);
      expect(disjoint(housing, laptop)).toBe(true);
      const deck = frame.strokes.find(stroke => stroke.points[0]?.[0] === 200 && stroke.points[0][1] === 214.5)!;
      expect(deck).toMatchObject({ width: 1, points: [[200, 214.5], [245.5, 206.8], [251.5, 210.5], [205.5, 218.2]] });
      expect(Math.min(...deck.points.map(([, y]) => y))).toBeGreaterThan(footprint.y + footprint.height);
      const lid = frame.rects.find(r => r.color === theme.laptop.shell && r.x === -24)!;
      expect(lid).toMatchObject({ y: -11, width: 48, height: 22, matrix: [0.96, -0.16, 0.05, 0.98, 228.5, 203.8] });
      expect(deck.order).toBeLessThan(lid.order);
      for (const x of [230, 248]) {
        expect(frame.ellipses.find(e => e.x === x && e.ry === 1.8)!.order).toBeLessThan(deck.order);
      }
      // The lowest clearance is at the rightmost mouse edge, along the sloping lid.
      const [xx, xy, yx, yy, originX, originY] = lid.matrix;
      const localX = (footprint.x + footprint.width - originX - yx * lid.y) / xx;
      const lidTop = originY + xy * localX + yy * lid.y;
      expect(lidTop - 0.5).toBeGreaterThan(footprint.y + footprint.height);
      const obstacles = [
        { x: 30, y: 139, width: 48, height: 61 }, // lamp, including the overtime lamp
        { x: 40, y: 148, width: 37, height: 40 }, // dual monitor
        { x: 221, y: 168, width: 20, height: 24 }, // lucky cat
        { x: 212.2, y: 183.5, width: 7.6, height: 4 }, // pennant base
        { x: 237, y: 161, width: 22, height: 33 }, // sprout
        { x: 226, y: 144, width: 28, height: 53 }, // overtime cups
        { x: 227, y: 185, width: 27, height: 18 }, // Claude book
        { x: 219, y: 169, width: 38, height: 33 }, // Qwen fan
        { x: 219, y: 183, width: 37, height: 19 }, // ERNIE scroll
      ];
      for (const obstacle of obstacles) {
        expect(disjoint(housing, obstacle)).toBe(true);
        expect(disjoint(footprint, obstacle)).toBe(true);
      }
      const mug = frame.rects.find((rect) => rect.color === theme.mug.body)!;
      const [a, , , d, tx, ty] = mug.matrix;
      const cup = { x: mug.x * a + tx, y: mug.y * d + ty, width: mug.width * a + 12, height: mug.height * d };
      for (const item of [laptop, footprint, housing]) expect(disjoint(item, cup)).toBe(true);
    }
  });
});


describe("anime action emotes", () => {
  const draw = (state: typeof AGENT_STATES[number], time: number, intensity = 0.8, character: "overtime-cat" | "custom:emote" = "overtime-cat", headOnly = false, language: Language = "en", pettedUntil = 0) => {
    const { session } = createCat("emotes", "codex", state, intensity, character);
    const frame = flipContext();
    drawCat(frame.ctx, session, getSkin("tuxedo"), time, { particles: [], state, enteredAt: 0, lastSpawn: 0 }, false, language, character, headOnly, pettedUntil);
    expect(frame.stack).toHaveLength(0);
    return frame;
  };
  it("flicks two fading sweat drops only while coding above the effort threshold", () => {
    const drops = (frame: ReturnType<typeof draw>) => frame.fills.filter((fill) => fill.color === "#84e1ff");
    const first = drops(draw("coding", 0.1)), later = drops(draw("coding", 0.3));
    expect(first).toHaveLength(2); expect(later).toHaveLength(2);
    expect(first.every((drop) => drop.alpha > 0 && drop.alpha < 1)).toBe(true);
    expect(first.map((drop) => drop.alpha)).not.toEqual(later.map((drop) => drop.alpha));
    expect(drops(draw("coding", 0.1, 0.3))).toHaveLength(0);
    expect(drops(draw("thinking", 0.1))).toHaveLength(0);
  });
  it.each(["en", "zh-CN"] as const)("floats a localized comic soul above errors in %s", (language) => {
    const first = draw("error", 0.1, 0.8, "overtime-cat", false, language);
    const later = draw("error", 0.6, 0.8, "overtime-cat", false, language);
    const soul = (frame: typeof first) => frame.texts.find((text) => text.value === (language === "zh-CN" ? "魂" : "…"))!;
    expect(first.fills.some((fill) => fill.color === "#c4efffc7")).toBe(true);
    expect(soul(first).color).toBe("#4c6f91"); expect(soul(first).font).toContain("11px");
    expect(soul(later).matrix[5]).toBeLessThan(soul(first).matrix[5]);
    expect(soul(later).alpha).toBeLessThan(soul(first).alpha);
  });
  it("twinkles beside the head on completion and pets", () => {
    vi.spyOn(Date, "now").mockReturnValue(1000);
    for (const [state, pettedUntil] of [["done", 0], ["idle", 4000]] as const) {
      const stars = (time: number) => draw(state, time, 0.8, "overtime-cat", false, "en", pettedUntil).texts.filter((text) => text.value === "✦" && text.color === "#ffd780");
      const first = stars(0.1), later = stars(0.3);
      expect(first.map(({ x, y }) => [x, y])).toEqual([[96, 88], [198, 84]]);
      expect(first.map(({ alpha, font }) => [alpha, font])).not.toEqual(later.map(({ alpha, font }) => [alpha, font]));
    }
  });
  it("keeps custom characters and head-only poses clear of built-in action emotes", () => {
    for (const state of ["coding", "error", "done"] as const) for (const [character, headOnly] of [["custom:emote", false], ["overtime-cat", true]] as const) {
      const frame = draw(state, 0.1, 1, character, headOnly);
      expect(frame.fills.some((fill) => ["#84e1ff", "#c4efffc7"].includes(fill.color))).toBe(false);
      expect(frame.texts.some((text) => text.color === "#4c6f91" || text.value === "✦" && text.color === "#ffd780")).toBe(false);
    }
  });
});

describe("four-style Retina portraits", () => {
  const image = { complete: true, naturalWidth: 576, naturalHeight: 544 } as HTMLImageElement;
  it.each([
    { state: "waiting" as const, time: Math.PI / 12, pettedUntil: 0 },
    { state: "done" as const, time: Math.PI / 10.8, pettedUntil: 0 },
    { state: "idle" as const, time: Math.PI / 16, pettedUntil: 4000 },
  ])("keeps every $state waist buried below the desk at maximum upward bounce (pet=$pettedUntil)", ({ state, time, pettedUntil }) => {
    vi.spyOn(Date, "now").mockReturnValue(1000);
    for (const style of MODEL_STYLE_IDS) for (const character of CHARACTER_IDS) {
      setModelSpriteForTest(modelSpriteUrl(style, character), image);
      const { session } = createCat("waist-tuck", "codex", state, 0.8, character);
      const frames = [time, time + 0.1].map((t) => {
        const frame = flipContext();
        drawCat(frame.ctx, session, getCharacterSkin(character, "tuxedo"), t, { particles: [], state, enteredAt: 0, lastSpawn: 0 }, false, "en", character, false, pettedUntil, undefined, false, undefined, "cyber-neon", false, style);
        return frame;
      });
      const anchor = new Map([["milk-dragon", 214], ["nai-cha", 211], ["qwen-girl", 209], ["doubao", 207]]).get(character) ?? 204;
      expect(portraitAnchorY(character)).toBe(anchor);
      for (const { images } of frames) {
        expect(images).toHaveLength(PORTRAIT_MESH_TRIANGLES);
        // Each lower triangle maps the two bottom corners of its cell.
        for (let col = 0; col < 7; col++) {
          const bottom = images[45 + col * 2];
          const [, b, , d, , f] = bottom.matrix;
          for (const u of [0, 0.14, 0.28, 0.43, 0.57, 0.72, 0.86, 1].slice(col, col + 2)) {
            const y = b * u * image.naturalWidth + d * image.naturalHeight + f;
            expect(y).toBeGreaterThan(182);
            if (col === 3) expect(y).toBeCloseTo(anchor);
          }
          expect(bottom.clip).toEqual({ x: 0, y: 0, width: CAT_WIDTH, height: 182 });
        }
      }
      expect(frames[0].images[0].matrix).not.toEqual(frames[1].images[0].matrix);
      expect(frames[0].stack).toHaveLength(0);
    }
  });
  it.each(CHARACTER_IDS)("rotates the rendered %s face around its own chin", character => {
    setModelSpriteForTest(modelSpriteUrl("gacha-chibi", character), image);
    const { session } = createCat("chin", "codex", "coding", 1, character);
    const frame = flipContext();
    const time = 0.7;
    drawCat(frame.ctx, session, getSkin("tuxedo"), time, { particles: [], state: "coding", enteredAt: 0, lastSpawn: 0 }, false, "en", character);
    const rig = computePortraitRig("coding", time, 1, 0, false, character);
    const chin = portraitMeshProfile(character).vStops[1];
    const [a, b, c, d, e, f] = frame.images[0].matrix;
    expect(a * image.naturalWidth / 2 + c * image.naturalHeight * chin + e).toBeCloseTo(146 + rig.headDx, 9);
    expect(b * image.naturalWidth / 2 + d * image.naturalHeight * chin + f).toBeCloseTo(portraitAnchorY(character) + (chin - 1) * 179 + rig.headDy, 9);
  });
  it.each(["coding", "tool", "thinking", "waiting", "error", "done", "pet"] as const)("articulates %s across the full portrait with a rigid head and invertible body triangles", (action) => {
    vi.spyOn(Date, "now").mockReturnValue(1000);
    const state = action === "pet" ? "idle" : action;
    setModelSpriteForTest(modelSpriteUrl("gacha-chibi", "overtime-cat"), image);
    const { session } = createCat("mesh", "codex", state, 0.8, "overtime-cat");
    const draw = (time: number) => {
      const frame = flipContext();
      drawCat(frame.ctx, session, getSkin("tuxedo"), time, { particles: [], state, enteredAt: 0, lastSpawn: 0 }, false, "en", "overtime-cat", false, action === "pet" ? 4000 : 0);
      expect(frame.stack).toHaveLength(0);
      return frame.images;
    };
    const triangles = draw(0.35);
    expect(triangles).toHaveLength(PORTRAIT_MESH_TRIANGLES);
    triangles[0].matrix.forEach((n, i) => expect(n).toBeCloseTo(triangles[1].matrix[i], 10));
    for (const { matrix, args } of triangles) {
      const [a, b, c, d] = matrix;
      expect(args).toHaveLength(9);
      expect(args[0]).toBe(image);
      expect(args.slice(1, 5)).toEqual(args.slice(5));
      expect(matrix.every(Number.isFinite)).toBe(true);
      expect(a * d - b * c).toBeGreaterThan(0);
    }
    if (action === "coding") {
      const sleeveY = (col: number, u: number) => {
        const [, b, , d, , f] = triangles[31 + 2 * col].matrix;
        return b * u * image.naturalWidth + d * portraitMeshProfile("overtime-cat").vStops[4] * image.naturalHeight + f;
      };
      const chest = sleeveY(3, 0.43);
      expect((sleeveY(2, 0.28) - chest) * (sleeveY(5, 0.72) - chest)).toBeLessThan(0);
    }
    const frozen = draw(0);
    expect(frozen).toHaveLength(1); expect(frozen[0].args.slice(1)).toEqual([-95, -179, 190, 179]);
  });
  it.each(MODEL_STYLE_IDS.flatMap((style) => CHARACTER_IDS.map((character) => ({ style, character }))))("renders $style / $character with sharpness, grading, and balanced mirroring", ({ style, character }) => {
    setModelSpriteForTest(modelSpriteUrl(style, character), image);
    for (const palette of SKIN_IDS) for (const state of AGENT_STATES) {
      const skin = getCharacterSkin(character, palette);
      const { session } = createCat("sprite", "codex", state, 0.8, character);
      const frame = flipContext();
      drawCat(frame.ctx, session, skin, 2.4, { particles: [], state, enteredAt: 0, lastSpawn: 0 }, false, "en", character, false, 0, "Hello", true, undefined, "sakura-desk", true, style);
      const staticIdle = state === "idle" && inwardArmTuck(character, style) === 0;
      expect(frame.images).toHaveLength(staticIdle ? 1 : PORTRAIT_MESH_TRIANGLES);
      const drawn = frame.images[0];
      expect(drawn.args[0]).toBe(image);
      if (staticIdle) expect(drawn.args.slice(1)).toEqual([-95, -179, 190, 179]);
      for (const slice of frame.images) {
        expect(slice.clip).toEqual({ x: 0, y: 0, width: CAT_WIDTH, height: 182 });
        expect(slice.smoothing).toBe(true); expect(slice.quality).toBe("medium");
        expect(slice.filter).toBe(paletteFilterForSkin(character, skin));
        const [a, b, c, d] = slice.matrix;
        expect(a * d - b * c).toBeLessThan(0);
      }
      const chair = frame.rects.find((rect) => rect.x === 104 && rect.y === 124)!;
      expect(chair).toMatchObject({ width: 92, height: 82, color: "#151a30" });
      expect(chair.order).toBeLessThan(drawn.order);
      expect(drawn.matrix[0]).toBeLessThan(0);
      if (staticIdle) {
        expect(drawn.matrix.slice(0, 4)).toEqual([-1, -0, 0, 1]);
        expect(drawn.matrix[4]).toBe(154);
        expect(drawn.matrix[5]).toBe(portraitAnchorY(character));
      }
      expect(frame.stack).toHaveLength(0);
      for (const { matrix } of frame.texts) expect(matrix[0] * matrix[3] - matrix[1] * matrix[2]).toBeGreaterThan(0);
    }
  });
  it.each(MODEL_STYLE_IDS)("crops the head and upper collar at 62 percent for %s above the rail", (style) => {
    const { session } = createCat("crop", "codex", "idle");
    setModelSpriteForTest(modelSpriteUrl(style, "cyber-cat"), image);
    const frame = flipContext();
    drawCat(frame.ctx, session, getSkin("sakura"), 0, { particles: [], state: "idle", enteredAt: 0, lastSpawn: 0 }, true, "en", "cyber-cat", true, 0, undefined, true, undefined, "cyber-neon", false, style);
    const [drawn] = frame.images;
    expect(drawn.args.slice(1, 5)).toEqual([0, 0, 576, 337]);
    const [, , , , , x, y, width, height] = drawn.args;
    expect(width).toBeLessThanOrEqual(184); expect(height).toBeLessThanOrEqual(138);
    expect(Math.abs(x + width / 2 - 150)).toBeLessThanOrEqual(0.5); expect(y + height).toBe(154);
    expect([x, y, width, height].every(Number.isInteger)).toBe(true);
    expect(drawn.smoothing).toBe(true); expect(drawn.quality).toBe("high");
    expect(drawn.filter).toBe(paletteFilterForSkin("cyber-cat", getSkin("sakura")));
    expect(drawn.matrix[0]).toBe(-1); expect(drawn.clip).toBeUndefined();
    expect(frame.ctx.filter).toBe("none");
    expect(frame.stack).toHaveLength(0);
  });
  it.each(MODEL_STYLE_IDS)("keeps resting %s portraits crisp and articulates pets at Retina and 160 percent zoom", (style) => {
    vi.spyOn(Date, "now").mockReturnValue(1000);
    setModelSpriteForTest(modelSpriteUrl(style, "overtime-cat"), image);
    const { session } = createCat("idle-retina", "codex", "idle", 0.8, "overtime-cat");
    for (const ratio of [2, 3.2]) for (const pettedUntil of [0, 4000]) for (const time of [0, 0.1, 0.35, 1.1, 2, 20]) {
      const frame = flipContext(); frame.ctx.scale(ratio, ratio);
      drawCat(frame.ctx, session, getSkin("tuxedo"), time, { particles: [], state: "idle", enteredAt: 0, lastSpawn: 0 }, false, "en", "overtime-cat", false, pettedUntil, undefined, false, undefined, "cyber-neon", false, style);
      const [drawn] = frame.images;
      expect(frame.images).toHaveLength(time > 0 ? PORTRAIT_MESH_TRIANGLES : 1);
      if (time > 0) {
        const [a, b, c, d] = drawn.matrix;
        expect(Math.hypot(a, b) * image.naturalWidth).toBeCloseTo(190 * ratio);
        expect(Math.hypot(c, d) * image.naturalHeight).toBeCloseTo(179 * ratio);
      } else {
        expect(drawn.matrix).toEqual([ratio, 0, 0, ratio, 146 * ratio, 204 * ratio]);
        expect(drawn.args.slice(1)).toEqual([-95, -179, 190, 179]);
      }
      expect(drawn.smoothing).toBe(true); expect(drawn.quality).toBe(time > 0 ? "medium" : "high");
      expect(frame.stack).toHaveLength(0);
    }
  });
  it("keeps a subtle glass placeholder and clean head silhouette before loading", () => {
    vi.stubGlobal("Image", undefined);
    const { session } = createCat("fallback", "codex", "idle");
    const animation: CatAnimation = { particles: [], state: "idle", enteredAt: 0, lastSpawn: 0 };
    const frame = flipContext();
    drawCat(frame.ctx, session, getSkin("tuxedo"), 0, animation, true, "en", "cyber-cat", false, 0, undefined, true);
    expect(frame.images).toHaveLength(0);
    const placeholder = frame.rects.find((rect) => rect.x === -62)!;
    expect(placeholder).toMatchObject({ y: -152, width: 124, height: 152, color: "#35405824", clip: { x: 0, y: 0, width: CAT_WIDTH, height: 182 } });
    expect(placeholder.matrix).toEqual([-1, -0, 0, 1, 154, 204]);
    expect(frame.stack).toHaveLength(0);
    const head = flipContext();
    drawCat(head.ctx, session, getSkin("tuxedo"), 0, animation, true, "en", "cyber-cat", true);
    expect(head.rects).toHaveLength(1);
    expect(head.rects[0]).toMatchObject({ x: 96, y: 44, width: 108, height: 102, color: "#35405826" });
    expect(head.stack).toHaveLength(0);
  });
  it("freezes sprite transforms with reduced motion and animates each active state", () => {
    setModelSpriteForTest(modelSpriteUrl("gacha-chibi", "whale"), image);
    for (const state of AGENT_STATES) {
      const { session } = createCat("motion", "codex", state, 0.8, "whale");
      const draw = (time: number, reduced: boolean) => {
        const frame = flipContext();
        drawCat(frame.ctx, session, getCharacterSkin("whale", "tuxedo"), time, { particles: [], state, enteredAt: 0, lastSpawn: 0 }, reduced, "en", "whale");
        return frame;
      };
      const frozen = draw(2, true), laterFrozen = draw(20, true);
      expect(frozen.images).toHaveLength(1);
      expect(frozen.images[0].matrix).toEqual(laterFrozen.images[0].matrix);
      expect(frozen.images[0].args).toEqual(laterFrozen.images[0].args);
      const first = draw(2, false).images[0], later = draw(20, false).images[0];
      if (state === "idle") { expect(first.matrix).toEqual(later.matrix); expect(first.args).toEqual(later.args); }
      else expect(first.matrix).not.toEqual(later.matrix);
    }
    const { session } = createCat("whale-thinking", "codex", "thinking", 0.8, "whale");
    const frame = flipContext();
    drawCat(frame.ctx, session, getCharacterSkin("whale", "tuxedo"), 2, { particles: [], state: "thinking", enteredAt: 0, lastSpawn: 0 }, false, "en", "whale");
    expect(frame.texts.some(({ value }) => value === "⚙")).toBe(true);
  });
});

it.each(AGENT_STATES)("layers painted hands around the foreground laptop during %s", (state) => {
  const { session } = createCat("glm", "codex", state, 1, "glm-girl");
  const frame = flipContext(), theme = deskThemes.getDeskTheme("retro-cream");
  const image = { complete: true, naturalWidth: 192 } as HTMLImageElement;
  setHandSpriteForTest(handSpriteUrl("live2d-cel", "glm-girl"), image);
  drawCat(frame.ctx, session, getCharacterSkin("glm-girl", "tuxedo"), Math.PI / 84,
    { particles: [], state, enteredAt: 0, lastSpawn: 0 }, false, "en", "glm-girl", false, 0, undefined, false, undefined, theme.id, false, "live2d-cel");
  const hands = frame.images.filter(entry => entry.args[0] === image);
  const laptop = frame.rects.find(r => r.color === theme.laptop.face)!;
  const mouse = frame.rects.find(r => r.color === theme.mouse.shell)!;
  const keys = frame.rects.filter(r => r.color === theme.keyboard.keyShade);
  expect(hands).toHaveLength(2);
  if (state === "idle") {
    const [leftHandX, rightHandX] = hands.map(hand => hand.matrix[4]);
    expect([leftHandX, rightHandX]).toEqual([119, 173]);
    expect(leftHandX + rightHandX).toBeCloseTo(292);
    expect(laptop.matrix[4]).toBe(228.5);
  }
  expect(laptop.order).toBeGreaterThan(mouse.order);
  for (const hand of hands) {
    const [a, b, c, d, x] = hand.matrix;
    const right = a * d - b * c < 0;
    expect(right).toBe(x > 146);
    expect(hand.order).toBeGreaterThan(Math.max(...keys.map(key => key.order)));
    expect(hand.order).toBeGreaterThan(mouse.order);
    expect(hand.order).toBeLessThan(laptop.order);
    if (right && state === "tool") {
      expect(x).toBeCloseTo(mouse.x + mouse.width / 2 - 0.9);
      expect(hand.matrix[5]).toBe(192);
    } else {
      const [, left, top, width, height] = hand.args;
      const rightEdge = x + Math.max(a * left, a * (left + width)) + Math.max(c * top, c * (top + height));
      expect(rightEdge).toBeLessThan(200);
    }
  }
  expect(frame.stack).toHaveLength(0);
});

it("bakes tucked idle once and keeps animated and static rendering separate", () => {
  class Portrait { complete = true; naturalWidth = 576; naturalHeight = 544; }
  vi.stubGlobal("HTMLImageElement", Portrait);
  const raw = new Portrait() as HTMLImageElement;
  setModelSpriteForTest(modelSpriteUrl("gacha-chibi", "overtime-cat"), raw);
  const mip = flipContext(), baked = flipContext();
  const createElement = vi.fn().mockReturnValueOnce({ getContext: () => mip.ctx })
    .mockReturnValueOnce({ getContext: () => baked.ctx });
  vi.stubGlobal("document", { createElement });
  const render = (time: number, pettedUntil = 0) => {
    const frame = flipContext();
    drawCat(frame.ctx, createCat("idle").session, getSkin("tuxedo"), time,
      { particles: [], state: "idle", enteredAt: 0, lastSpawn: 0 }, false, "en", "overtime-cat", false, pettedUntil);
    return frame.images;
  };
  const first = render(1);
  expect(first).toHaveLength(1);
  const canvas = first[0].args[0];
  expect(canvas).toMatchObject({ width: 380, height: 358 });
  expect(first[0].args.slice(1)).toEqual([-95, -179, 190, 179]);
  expect(render(2)[0].args[0]).toBe(canvas);
  expect(render(3, Date.now() + 1000)).toHaveLength(PORTRAIT_MESH_TRIANGLES);
  expect(render(0)[0].args[0]).toBe(raw);
  expect(createElement).toHaveBeenCalledTimes(2);
  expect(mip.images).toHaveLength(1);
  expect(baked.images).toHaveLength(PORTRAIT_MESH_TRIANGLES);
  expect(baked.images.every(call => call.matrix.every(Number.isFinite))).toBe(true);
});

it.each(["coding", "tool"] as const)("avoids blurred shadows for %s effects and banter", state => {
  const frame = flipContext();
  const blur = vi.fn();
  Object.defineProperty(frame.ctx, "shadowBlur", { set: blur });
  drawCat(frame.ctx, createCat("effects", "codex", state).session, getSkin("tuxedo"), 1,
    { particles: [], state, enteredAt: 0, lastSpawn: 0 }, false, "en", "nai-mao", false, 0, "Hi");
  expect(blur).not.toHaveBeenCalled();
});
