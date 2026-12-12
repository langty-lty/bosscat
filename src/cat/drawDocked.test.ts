import { computeDeskDecor } from "./deskDecor";
import * as deskThemes from "./deskThemes";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AGENT_STATES, AI_GIRL_CHARACTER_IDS, CHARACTER_IDS, MILK_FAMILY_CHARACTER_IDS, MODEL_STYLE_IDS, DOCK_MODES } from "../types/agent";
import { createCat } from "../demo/scenarios";
import { deskCanvasSize } from "../preferences";
import { getCharacterSkin } from "./characters";
import { dockAlertRect, drawDocked, drawCustomCharacterDocked } from "./drawDocked";
import { clearModelSpriteCache, modelSpriteUrl, setModelSpriteForTest } from "./modelSprites";
import { SKIN_IDS } from "./skins";

const gradientStop = () => {};
function recordingContext() {
  type Matrix = [number, number, number, number, number, number];
  let matrix: Matrix = [1, 0, 0, 1, 0, 0];
  let clipped = false;
  const stack: { matrix: Matrix; clipped: boolean }[] = [];
  let path = { x: 0, y: 0, width: 0, height: 0, matrix, clipped };
  const fills: (typeof path & { color: string })[] = [];
  const strokes: { color: string; width: number }[] = [];
  const palms: { rx: number; y: number; color: string }[] = [];
  let curves: number[][] = [];
  const ellipses: { x: number; y: number; rx: number; ry: number; color: string }[] = [];
  let oval: { x: number; y: number; rx: number; ry: number } | undefined;
  const texts: { value: string; x: number; y: number; maxWidth?: number; matrix: Matrix }[] = [];
  const images: { args: any[]; smoothing: boolean; matrix: Matrix }[] = [];
  const scales: [number, number][] = [];
  const props: Record<string, any> = {};
  const ctx = new Proxy(props, { get: (target, key: string) => {
    if (key in target) return target[key];
    if (key === "save") return () => stack.push({ matrix: [...matrix], clipped });
    if (key === "restore") return () => { const saved = stack.pop()!; matrix = saved.matrix; clipped = saved.clipped; };
    if (key === "translate") return (x: number, y: number) => { matrix = [...matrix.slice(0, 4), matrix[4] + matrix[0] * x + matrix[2] * y, matrix[5] + matrix[1] * x + matrix[3] * y] as Matrix; };
    if (key === "scale") return (x: number, y: number) => { scales.push([x, y]); matrix = [matrix[0] * x, matrix[1] * x, matrix[2] * y, matrix[3] * y, matrix[4], matrix[5]]; };
    if (key === "rotate") return (angle: number) => {
      const [a, b, c, d, e, f] = matrix; const cos = Math.cos(angle); const sin = Math.sin(angle);
      matrix = [a * cos + c * sin, b * cos + d * sin, c * cos - a * sin, d * cos - b * sin, e, f];
    };
    if (key === "beginPath") return () => { oval = undefined; curves = []; };
    if (key === "bezierCurveTo") return (...args: number[]) => curves.push(args);
    if (key === "ellipse") return (x: number, y: number, rx: number, ry: number) => { oval = { x, y, rx, ry }; };
    if (key === "roundRect") return (x: number, y: number, width: number, height: number) => { path = { x, y, width, height, matrix: [...matrix], clipped }; };
    if (key === "fill") return () => {
      if (curves.length === 4 && typeof props.fillStyle === "string") {
        palms.push({ rx: curves[1][4] - curves[0][4], y: curves[0][5], color: props.fillStyle });
      }
      fills.push({ ...path, color: props.fillStyle });
      if (oval) ellipses.push({ ...oval, color: props.fillStyle });
    };
    if (key === "stroke") return () => strokes.push({ color: props.strokeStyle, width: props.lineWidth });
    if (key === "clip") return () => { clipped = true; };
    if (key === "drawImage") return (...args: any[]) => images.push({ args, smoothing: target.imageSmoothingEnabled, matrix: [...matrix] });
    if (key === "fillText") return (value: string, x: number, y: number, maxWidth?: number) => texts.push({ value, x, y, maxWidth, matrix: [...matrix] });
    if (key === "createLinearGradient" || key === "createRadialGradient") return (...args: number[]) => ({ args, addColorStop: gradientStop });
    return () => {};
  } }) as CanvasRenderingContext2D;
  return { ctx, fills, strokes, texts, scales, images, ellipses, palms };
}

beforeEach(() => vi.stubGlobal("Path2D", class { constructor(path: string) { expect(path).not.toMatch(/NaN|undefined|Infinity/); } }));
afterEach(() => { clearModelSpriteCache(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("all-character edge poses", () => {
  it.each(AI_GIRL_CHARACTER_IDS.flatMap((character) => (["top", "left", "right"] as const).map((dock) => ({ character, dock }))))("gives $character compact rounded hands without blocky frills when docked $dock", ({ character, dock }) => {
    const { session } = createCat("compact-hands", "codex", "coding", 0.8, character);
    const skin = getCharacterSkin(character, "tuxedo");
    const frame = recordingContext();
    drawDocked(frame.ctx, dock, session, skin, 2.4, { particles: [], state: "coding", enteredAt: 0, lastSpawn: 0 }, false, "en", character);
    const bareForearms = ["gpt-girl", "whale", "qwen-girl", "gemini-girl"].includes(character);
    expect(frame.strokes.filter(s => s.width === 1.05 && s.color === "#845a66")).toHaveLength(bareForearms ? 4 : 2);
    expect(frame.fills.filter((fill) => fill.x === -12 && fill.y === -12 && fill.width === 24 && fill.height === 12 && fill.color === "#fffaf3")).toHaveLength(0);
    expect(frame.ellipses.filter((ellipse) => ellipse.rx === 3 && ellipse.ry === 3 && ellipse.color === "#fffaf3")).toHaveLength(0);
  });
  it.each((["milk-dragon", "doubao"] as const).flatMap((character) => (["top", "left", "right"] as const).map((dock) => ({ character, dock }))))("keeps $character paws in its light character palette when docked $dock", ({ character, dock }) => {
    for (const palette of SKIN_IDS) {
      const { session } = createCat("light-paws", "codex", "coding", 0.8, character);
      const skin = getCharacterSkin(character, palette);
      const frame = recordingContext();
      drawDocked(frame.ctx, dock, session, skin, 2.4, { particles: [], state: "coding", enteredAt: 0, lastSpawn: 0 }, false, "en", character);
      const paws = frame.palms.filter((ellipse) => ellipse.y > 75 && ellipse.rx === 12 && typeof ellipse.color === "string");
      expect(paws).toHaveLength(2);
      expect(paws.map((paw) => paw.color)).toEqual(Array(2).fill(character === "doubao" ? "#fff6ea" : skin.fur));
      expect(paws.every((paw) => paw.color !== "#65503c")).toBe(true);
    }
  });
  it.each(MILK_FAMILY_CHARACTER_IDS.flatMap((character) => (["top", "left", "right"] as const).map((dock) => ({ character, dock }))))("gives $character smooth dough paws without claw lines when docked $dock", ({ character, dock }) => {
    const { ctx, ellipses, palms } = recordingContext();
    const { session } = createCat("dough", "codex", "coding", 0.8, character);
    const skin = getCharacterSkin(character, "tuxedo");
    drawDocked(ctx, dock, session, skin, 2.4, { particles: [], state: "coding", enteredAt: 0, lastSpawn: 0 }, false, "en", character);
    const count = character === "sigma-nai" || character === "xiao-nai-wa" ? 0 : 2;
    expect(palms.filter(e => e.rx === 11.5 && e.color === skin.fur)).toHaveLength(count);
    expect(ellipses.filter(e => e.rx === 3.8 && e.ry === 1.8 && e.color === skin.muzzle)).toHaveLength(count);
  });
  it.each(DOCK_MODES)("mirrors %s only when the pose can keep facing inward", (dock) => {
    const normal = recordingContext(), flipped = recordingContext();
    const { session, character } = createCat("flip", "codex", "tool");
    const animation = { particles: [], lastSpawn: 0, state: session.state, enteredAt: 0 };
    drawDocked(normal.ctx, dock, session, getCharacterSkin(character, "tuxedo"), 2.4, animation, false, "en", character);
    drawDocked(flipped.ctx, dock, session, getCharacterSkin(character, "tuxedo"), 2.4, animation, false, "en", character, 0, undefined, true);
    if (dock === "left" || dock === "right") {
      expect(flipped.fills).toEqual(normal.fills);
      expect(flipped.scales).not.toContainEqual([-1, 1]);
    } else {
      expect(flipped.scales).toContainEqual([-1, 1]);
      const original = normal.fills.find((fill) => fill.width === (dock === "top" ? 116 : 124))!;
      const mirrored = flipped.fills.find((fill) => fill.width === original.width)!;
      expect(mirrored.matrix[0]).toBe(-original.matrix[0]);
      const anchorX = (fill: typeof original) => fill.matrix[0] * fill.x + fill.matrix[2] * fill.y + fill.matrix[4];
      expect(anchorX(mirrored)).toBeCloseTo(deskCanvasSize(dock).width - anchorX(original));
      for (const text of flipped.texts) {
        expect(text.matrix[0]).toBeGreaterThan(0);
        expect(text.matrix[0] * text.matrix[3] - text.matrix[1] * text.matrix[2]).toBeGreaterThan(0);
      }
    }
  });
  it.each(DOCK_MODES)("keeps flipped %s approvals and banter at their original hit rectangles", (dock) => {
    for (const state of ["waiting", "idle"] as const) {
      const { ctx, texts, fills } = recordingContext();
      const { session, character } = createCat("bubble-flip", "codex", state);
      drawDocked(ctx, dock, session, getCharacterSkin(character, "tuxedo"), 0, { particles: [], lastSpawn: 0, state, enteredAt: 0 }, false, "en", character, 0, "Hello boss!", true);
      const text = texts.find((text) => text.value === (state === "waiting" ? "Needs your approval!" : "Hello boss!"))!;
      expect(text.matrix.slice(0, 4)).toEqual([1, 0, 0, 1]);
      if (state === "waiting") {
        const alert = dockAlertRect(dock);
        const x = text.x + text.matrix[4], y = text.y + text.matrix[5];
        expect(x).toBe(alert.x + alert.width / 2);
        expect(y).toBe(alert.y + alert.height / 2);
        const bubble = fills.find((fill) => fill.width === alert.width && fill.height === alert.height)!;
        expect(bubble.x + bubble.matrix[4]).toBe(alert.x);
        expect(bubble.y + bubble.matrix[5]).toBe(alert.y);
      }
    }
  });
  it.each(["top", "left", "right"] as const)("keeps the opaque %s deck and both key rows inside the canvas in every palette", (dock) => {
    for (const skin of SKIN_IDS) for (const state of ["idle", "thinking", "coding", "tool"] as const) {
      const { ctx, fills, strokes } = recordingContext();
      const { session, character } = createCat("keys", "codex", state);
      drawDocked(ctx, dock, session, getCharacterSkin(character, skin), 2.4, { particles: [], lastSpawn: 0, state, enteredAt: 0 }, false, "en", character);
      const decks = fills.filter((fill) => fill.color === "#172036");
      expect(decks).toHaveLength(1);
      const deck = decks[0];
      expect(deck.clipped).toBe(false);
      expect(strokes).toContainEqual({ color: "#3b4b75", width: 1.5 });
      const size = deskCanvasSize(dock);
      for (const x of [deck.x, deck.x + deck.width]) for (const y of [deck.y, deck.y + deck.height]) {
        const [a, b, c, d, e, f] = deck.matrix;
        expect(a * x + c * y + e).toBeGreaterThan(1);
        expect(a * x + c * y + e).toBeLessThan(size.width - 1);
        expect(b * x + d * y + f).toBeGreaterThan(1);
        expect(b * x + d * y + f).toBeLessThan(size.height - 1);
      }
      const caps = fills.filter((fill) => fill.height === 5.5 && ["#effaff", "#66799c"].includes(fill.color));
      expect(caps).toHaveLength(dock === "top" ? 16 : 24);
      for (const cap of caps) {
        expect(cap.x).toBeGreaterThan(deck.x); expect(cap.y).toBeGreaterThan(deck.y);
        expect(cap.x + cap.width).toBeLessThan(deck.x + deck.width);
        expect(cap.y + cap.height).toBeLessThan(deck.y + deck.height);
        expect(cap.clipped).toBe(false);
      }
      expect(caps.some((cap) => cap.color === "#effaff")).toBe(state === "coding" || state === "tool");
    }
  });
  it.each(DOCK_MODES)("keeps %s banter upright, inside the canvas, and out of approvals", (dock) => {
    for (const state of ["idle", "waiting"] as const) {
      const { ctx, texts } = recordingContext();
      const { session, character } = createCat("bubble", "codex", state);
      drawDocked(ctx, dock, session, getCharacterSkin(character, "tuxedo"), 2.4, { particles: [], lastSpawn: 0, state, enteredAt: 0 }, false, "en", character, Date.now() + 1800, "Happy paws!");
      const bubble = texts.find((text) => text.value === "Happy paws!");
      if (state === "waiting") { expect(bubble).toBeUndefined(); continue; }
      expect(bubble).toBeDefined();
      expect(bubble!.matrix.slice(0, 4)).toEqual([1, 0, 0, 1]);
      const size = deskCanvasSize(dock);
      expect(bubble!.x - bubble!.maxWidth! / 2).toBeGreaterThan(0);
      expect(bubble!.x + bubble!.maxWidth! / 2).toBeLessThan(size.width);
      expect(bubble!.y + bubble!.matrix[5] - 11).toBeGreaterThanOrEqual(0);
      expect(bubble!.y + bubble!.matrix[5] + 11).toBeLessThan(size.height);
    }
  });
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


describe("ornaments in every dock", () => {
  it.each(["left", "right"] as const)("separates the %s shelf, face, pennant and alert", (dock) => {
    const image = { complete: true, naturalWidth: 576, naturalHeight: 544 } as HTMLImageElement;
    setModelSpriteForTest(modelSpriteUrl("gacha-chibi", "doubao"), image);
    const decor = computeDeskDecor({ hour: 23, totalTokens: 50_000_000 });
    for (const state of ["idle", "waiting"] as const) {
      const { session } = createCat("side", "codex", state, 0.8, "doubao");
      const frame = recordingContext();
      drawDocked(frame.ctx, dock, session, getCharacterSkin("doubao", "tuxedo"), 0,
        { particles: [], lastSpawn: 0, state, enteredAt: 0 }, false, "en", "doubao", 0, undefined, false, decor);
      const shelf = frame.fills.find(({ color }) => color === "#1e293dcc")!;
      expect(shelf.matrix).toEqual([1, 0, 0, 1, 0, 0]);
      expect(shelf.y + shelf.height).toBeLessThanOrEqual(34);
      const { matrix, args } = frame.images[0];
      const edge = matrix[0] * 150 + matrix[2] * (args[6] + args[8]) + matrix[4];
      const depth = dock === "left" ? 100 - edge : edge - 62;
      expect(depth).toBeCloseTo(154 * 0.66 - 22 - (state === "waiting" ? 5 : 0));
      expect(depth).toBeGreaterThan(72);
      if (state === "waiting") {
        const flag = frame.texts.find(({ value }) => value === "!")!;
        const y = flag.matrix[1] * flag.x + flag.matrix[3] * flag.y + flag.matrix[5];
        expect(y).toBeCloseTo(dock === "left" ? 156 : 158);
        expect(y + 14).toBeLessThan(dockAlertRect(dock).y);
      }
    }
  });
  it.each(DOCK_MODES)("renders golden keyboard and vector ornaments in %s, including custom characters", (dock) => {
    const cat = createCat("decor", "codex", "coding", 0.8, "custom:theme");
    const decor = computeDeskDecor({ hour: 23, totalTokens: 50_000_000 });
    for (const draw of [drawDocked, drawCustomCharacterDocked]) {
      const frame = recordingContext();
      draw(frame.ctx, dock, cat.session, getCharacterSkin(cat.character, "tuxedo"), 3, { particles: [], lastSpawn: 0, state: "coding", enteredAt: 0 }, false, "en", cat.character, 0, undefined, true, decor);
      expect(frame.strokes.some((stroke) => stroke.color === "#e8be6b")).toBe(true);
      expect(frame.fills.some((fill) => fill.color === "#e1a07b")).toBe(true);
      expect(frame.fills.some((fill) => fill.color === "#f4d58a")).toBe(true);
    }
  });
});

describe("themed docked peripherals", () => {
  it.each(deskThemes.DESK_THEME_IDS)("forwards %s through every dock and custom-character renderer", (deskTheme) => {
    const keyboard = vi.spyOn(deskThemes, "drawMechanicalKeyboard");
    const emblem = vi.spyOn(deskThemes, "drawLaptopEmblem");
    const theme = deskThemes.getDeskTheme(deskTheme);
    const decor = computeDeskDecor({ hour: 23, totalTokens: 50_000_000 });
    for (const dock of DOCK_MODES) for (const character of ["custom:theme"] as const) for (const state of ["idle", "coding", "tool"] as const) {
      const cat = createCat("theme", "gemini", state, 0.8, character);
      const frame = recordingContext(); const compact = dock === "top" || dock === "left" || dock === "right";
      drawCustomCharacterDocked(frame.ctx, dock, cat.session, getCharacterSkin(character, "calico"), 2.4, { particles: [], state, enteredAt: 0, lastSpawn: 0 }, false, "en", character, 0, undefined, true, decor, deskTheme, true);
      expect(keyboard).toHaveBeenLastCalledWith(expect.anything(), theme, state, 2.4, expect.objectContaining({ gold: true }));
      expect(frame.fills.some((fill) => fill.color === theme.keyboard.case)).toBe(true);
      expect(frame.fills.some((fill) => fill.color === "#f4d58a")).toBe(true);
      expect(frame.strokes.some((stroke) => stroke.color === "#e8be6b")).toBe(true);
      if (compact) {
        expect(keyboard.mock.lastCall?.[4]?.compact).toBe(dock === "top" ? "top" : "side");
        expect(frame.fills.some((fill) => fill.color === "#ffc46b")).toBe(true);
        const size = deskCanvasSize(dock);
        for (const fill of frame.fills.filter((fill) => fill.color === theme.keyboard.keyShade)) {
          for (const x of [fill.x, fill.x + fill.width]) for (const y of [fill.y, fill.y + fill.height]) {
            const [a, b, c, d, e, f] = fill.matrix;
            expect(a * x + c * y + e).toBeGreaterThan(0); expect(a * x + c * y + e).toBeLessThan(size.width);
            expect(b * x + d * y + f).toBeGreaterThan(0); expect(b * x + d * y + f).toBeLessThan(size.height);
          }
        }
      } else expect(emblem).toHaveBeenLastCalledWith(expect.anything(), "gemini", state, 2.4, expect.any(String), true);
    }
  });
  it.each(DOCK_MODES)("holds all new %s peripheral animations still for reduced motion", (dock) => {
    const cat = createCat("still", "codex", "tool");
    const animation = { particles: [], state: "tool" as const, enteredAt: 0, lastSpawn: 0 };
    const a = recordingContext(), b = recordingContext();
    drawDocked(a.ctx, dock, cat.session, getCharacterSkin(cat.character, "tuxedo"), 2, animation, true, "en", cat.character, 0, undefined, false, undefined, "sakura-desk", true);
    drawDocked(b.ctx, dock, cat.session, getCharacterSkin(cat.character, "tuxedo"), 12, animation, true, "en", cat.character, 0, undefined, false, undefined, "sakura-desk", true);
    expect(a.fills).toEqual(b.fills); expect(a.strokes).toEqual(b.strokes);
  });
});


it.each(MODEL_STYLE_IDS.flatMap((style) => DOCK_MODES.map((dock) => ({ style, dock }))))("forwards $style to the $dock sprite pose while preserving the compact deck", ({ style, dock }) => {
  const image = { complete: true, naturalWidth: 576, naturalHeight: 544 } as HTMLImageElement;
  setModelSpriteForTest(modelSpriteUrl(style, "whale"), image);
  const { session } = createCat("style-dock", "codex", "waiting", 0.8, "whale");
  const frame = recordingContext();
  drawDocked(frame.ctx, dock, session, getCharacterSkin("whale", "sakura"), 2, { particles: [], lastSpawn: 0, state: "waiting", enteredAt: 0 }, false, "en", "whale", 0, undefined, true, undefined, "retro-cream", true, style);
  const compact = ["top", "left", "right"].includes(dock);
  expect(frame.images).toHaveLength(compact ? 1 : 12);
  for (const call of frame.images) {
    expect(call.args[0]).toBe(image);
    expect(call.smoothing).toBe(true);
    expect(call.args.length).toBe(9);
  }
  if (compact) {
    expect(frame.images[0].args.slice(1, 5)).toEqual([0, 0, 576, 337]);
    const [, , , , , , y, width, height] = frame.images[0].args;
    expect(width).toBeLessThanOrEqual(184); expect(height).toBeLessThanOrEqual(138);
    expect(y + height).toBe(154);
    expect(frame.fills.some((fill) => fill.color === deskThemes.getDeskTheme("retro-cream").keyboard.case)).toBe(true);
  }
  expect(frame.fills.some((fill) => fill.color === "#ffc46b")).toBe(true);
  expect(frame.texts.some(({ value }) => value === "Needs your approval!")).toBe(true);
});

it.each(MODEL_STYLE_IDS)("shares %s hand rendering on compact keyboards", (style) => {
  for (const character of ["overtime-cat", "glm-girl", "sigma-nai", "xiao-nai-wa", "custom:portrait"] as const) {
    const frame = recordingContext();
    const { session } = createCat("edge", "codex", "idle", 0, character);
    const blocks = vi.fn();
    frame.ctx.fillRect = blocks;
    drawDocked(frame.ctx, "top", session, getCharacterSkin(character, "tuxedo"), 0,
      { particles: [], state: "idle", enteredAt: 0, lastSpawn: 0 }, false, "en", character, 0, undefined, false, undefined, "retro-cream", false, style);
    const count = character === "glm-girl" ? 2 : character === "overtime-cat" ? (style === "gacha-chibi" ? 1 : 2) : 0;
    if (style === "hd-pixel") expect(blocks.mock.calls.filter(([, y, w, h]) => y === 104 && w === (character === "glm-girl" ? 16 : 20) && h === 2)).toHaveLength(count);
    else if (style === "live2d-cel") {
      expect(frame.strokes.filter(s => s.color === "#ffffff" && s.width === 2.8)).toHaveLength(0);
      expect(frame.strokes.filter(s => s.color === (character === "glm-girl" ? "#845a66" : "#1c2336") && s.width === (character === "glm-girl" ? 1.2 : 1.45))).toHaveLength(count);
    }
    else if (style === "figurine-3d") expect(frame.ellipses.filter(e => e.color === "#090e1c45")).toHaveLength(count);
    else if (character === "glm-girl") expect(frame.strokes.filter(s => s.color === "#845a66" && s.width === 1.05)).toHaveLength(count);
    else expect(frame.palms.filter(e => e.y === 103 && [9.5, 12].includes(e.rx) && typeof e.color === "string")).toHaveLength(count);
  }
});
