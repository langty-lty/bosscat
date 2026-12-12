import { describe, expect, it } from "vitest";
import { AGENT_STATES, CHARACTER_IDS, MODEL_STYLE_IDS, type BuiltInCharacterId, type ModelStyleId } from "../types/agent";
import { getCharacterSkin } from "./characters";
import { deskHandPose, drawCharacterHand, visibleHandSides } from "./characterHands";
import { paletteFilterForSkin } from "./modelSprites";
import { SKIN_IDS } from "./skins";

function record() {
  const colors = new Set<string>(), strokes: [string, number][] = [], blocks: number[][] = [];
  const gradients: string[] = [], ys: number[] = [];
  const events: string[] = [], clips: string[] = [], rectangles: number[][] = [], stops: [number, string][] = [];
  const starts: number[][] = [], curves: number[][] = [], scales: number[][] = [], rotations: number[] = [];
  let start: number[] = [];
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get(target, key) {
      if (key === "scale") return (...args: number[]) => scales.push(args);
      if (key === "rotate") return (angle: number) => rotations.push(angle);
      if (key === "fill") return () => { events.push(String(target.fillStyle)); colors.add(String(target.fillStyle)); };
      if (key === "rect") return (...args: number[]) => rectangles.push(args);
      if (key === "clip") return (rule: string) => clips.push(rule);
      if (key === "moveTo") return (x: number, y: number) => { start = [x, y]; ys.push(y); };
      if (key === "stroke") return () => {
        starts.push(start); events.push(String(target.strokeStyle)); strokes.push([String(target.strokeStyle), target.lineWidth]);
      };
      if (key === "fillRect") return (...args: number[]) => {
        blocks.push(args); ys.push(args[1]); colors.add(String(target.fillStyle));
      };
      if (key === "ellipse") return (_: number, y: number, _rx: number, ry: number) => ys.push(y - ry);
      if (key === "createLinearGradient" || key === "createRadialGradient") return () => {
        gradients.push(key);
        let endColor = "";
        return {
          addColorStop(at: number, color: string) { stops.push([at, color]); endColor = color; },
          toString() { return endColor; },
        };
      };
      if (key === "lineTo" || key === "quadraticCurveTo" || key === "bezierCurveTo")
        return (...args: number[]) => { curves.push(args); ys.push(...args.filter((_, i) => i % 2)); };
      return Reflect.get(target, key) ?? (() => {});
    },
  });
  return { ctx, colors, strokes, blocks, gradients, ys, events, clips, rectangles, stops, starts, curves, scales, rotations };
}

function render(character: BuiltInCharacterId, style: ModelStyleId) {
  const frame = record();
  drawCharacterHand(frame.ctx, character, getCharacterSkin(character, "tuxedo"), style, "#00ceff", -1, { x: 110, y: 198 });
  return frame;
}

describe("portrait anatomy", () => {
  it.each(MODEL_STYLE_IDS)("completes exactly two arms for every %s portrait", style => {
    expect(CHARACTER_IDS).toHaveLength(22);
    for (const character of CHARACTER_IDS) {
      const expected = ["sigma-nai", "xiao-nai-wa"].includes(character) ? [] :
        character === "overtime-cat" && style === "gacha-chibi" ? [-1] : [-1, 1];
      expect(visibleHandSides(character, style)).toEqual(expected);
    }
    expect(visibleHandSides("custom:avatar", style)).toEqual([]);
  });

  it.each(AGENT_STATES)("keeps %s hand, sleeve and trail geometry on the desk at motion extremes", state => {
    for (const style of MODEL_STYLE_IDS) for (const side of [-1, 1] as const) {
      for (const phase of [0, Math.PI / 2, Math.PI, 1.5 * Math.PI]) {
        const pose = deskHandPose(side, state, phase / 9, phase, 1, -19, 219);
        const frame = record();
        drawCharacterHand(frame.ctx, "glm-girl", getCharacterSkin("glm-girl", "tuxedo"), style, "#00ceff", side, pose);
        expect(frame.ys.length).toBeGreaterThan(0);
        if (side === -1) {
          expect(Math.min(...frame.ys)).toBe(178);
          expect(frame.starts.every(([, y]) => y >= 179.8)).toBe(true);
        } else {
          if (style === "hd-pixel") {
            expect(frame.blocks.every(([x, y, w]) => y >= 189 || (y >= 186 ? x + w <= 153 || x >= 219 : x + w <= 155 || x >= 217))).toBe(true);
          } else {
            expect(frame.clips[0]).toBe("evenodd");
            expect(frame.rectangles.slice(0, 3)).toEqual([[0, 175, 300, 52], [155, 147.5, 62, 38.5], [153, 186, 66, 2.5]]);
          }
          if (state === "tool" || state === "waiting") expect(pose.x).toBeGreaterThan(215);
          else expect(Math.abs(pose.x - 146)).toBeLessThanOrEqual(4.21);
        }
        expect(pose.x > 210).toBe(side === 1 && (state === "tool" || state === "waiting"));
      }
    }
  });

  it("alternates strikes and preserves both lifted and pressed trails", () => {
    const poses = ([-1, 1] as const).map(side => deskHandPose(side, "coding", 0, Math.PI / 2, 1, 0, 218));
    expect(poses).toEqual([{ x: 114, y: 201.8, trail: true, strike: 1 }, { x: 146, y: 191.7, trail: true, strike: -1 }]);
  });

  it("matches the portrait filter for every swatch", () => {
    for (const id of SKIN_IDS) {
      const skin = getCharacterSkin("glm-girl", id), frame = record();
      drawCharacterHand(frame.ctx, "glm-girl", skin, "live2d-cel", "#00ceff", 1, { x: 146, y: 198.5 });
      expect(frame.ctx.filter).toBe(paletteFilterForSkin("glm-girl", skin));
    }
  });
});

it.each([true, false])("layers inked GLM cuffs over the wrist, compact=%s", compact => {
  const frame = record();
  drawCharacterHand(frame.ctx, "glm-girl", getCharacterSkin("glm-girl", "tuxedo"), "live2d-cel", "#00ceff", -1,
    { x: 110, y: compact ? 103 : 198 }, compact);
  const { events, strokes } = frame;
  const sleeve = "#252837";
  expect(events).toContain("#ffe9df");
  expect(events.indexOf("#14182838")).toBeGreaterThan(events.indexOf("#ffe9df"));
  expect(events.indexOf(sleeve)).toBeGreaterThan(events.indexOf("#14182838"));
  expect(events.indexOf("#e7e9f3")).toBeGreaterThan(events.indexOf(sleeve));
  expect(strokes.filter(([color]) => color === "#ffffff")).toHaveLength(0);
  expect(strokes).toContainEqual(["#1c2338", 1.15]);
  expect(events).toContain("#37214b2c");
  expect(events).toContain("#ffffffcc");
  if (!compact) {
    expect(frame.stops.slice(-3)).toEqual([[0, "#25283700"], [0.825, "#252837"], [1, "#252837"]]);
    expect(frame.starts).toContainEqual([107.5 - 5.4, 179.8]);
  }
});
it.each(["nai-wa", "milk-dragon", "doubao", "overtime-cat", "lobster"] as const)("inks one seamless %s arm without cuff trim", character => {
  const frame = render(character, "live2d-cel");
  const rx = character === "lobster" ? 7 : character === "nai-wa" ? 6.6 : 6.8;
  expect(frame.starts).toContainEqual([107.5 - 5.8, 179.8]);
  const wrist = frame.curves.find(c => c.length === 4)!;
  expect(110 - wrist[2]).toBeCloseTo(rx * 0.88);
  expect(110 - wrist[2]).toBeGreaterThanOrEqual(5.8);
  expect(frame.curves.find(c => c.length === 6)!.slice(-2)).toEqual([110 - rx, 198]);
  expect(frame.strokes.filter(([, width]) => width === 1.45)).toHaveLength(1);
  expect(frame.events).not.toContain("#14182838");
  expect(frame.strokes.every(([, width]) => width < 1.5 || character === "lobster")).toBe(true);
});
it("models both vinyl surfaces over a keycap contact shadow", () => {
  const frame = render("cyber-cat", "figurine-3d");
  expect(frame.gradients).toEqual(["createRadialGradient", "createLinearGradient", "createRadialGradient"]);
  expect(frame.colors.has("#090e1c45")).toBe(true);
  expect(frame.strokes).toContainEqual(["#00ceff", 1.6]);
});
it("snaps pixel clusters including the cuff to a two-pixel grid", () => {
  const frame = render("glm-girl", "hd-pixel");
  expect(frame.blocks.length).toBeGreaterThan(12);
  expect(frame.blocks.flat().every(value => value % 2 === 0)).toBe(true);
  expect(frame.colors.has("#e7e9f3")).toBe(true);
  expect(frame.gradients).toEqual([]); expect(frame.strokes).toEqual([]);
});
it("paints distinct chibi shells, mittens and dough with fine linework", () => {
  const claw = render("lobster", "gacha-chibi");
  expect(claw.colors.has("#ff7a59")).toBe(true);
  expect(claw.strokes).toContainEqual(["#9e2f1e", 1.2]);
  expect(claw.strokes).toContainEqual(["#ffd0af", 1.6]);
  expect(claw.gradients).toEqual(["createLinearGradient", "createLinearGradient"]);
  expect(render("overtime-cat", "gacha-chibi").colors.has("#fff8f0")).toBe(true);
  const dough = render("nai-wa", "gacha-chibi");
  expect(dough.colors.has(getCharacterSkin("nai-wa", "tuxedo").fur)).toBe(true);
  expect(dough.strokes).toContainEqual(["#6b5322", 1.2]);
});

it.each(["gpt-girl", "whale", "qwen-girl", "gemini-girl", "claude-girl", "glm-girl", "grok-girl", "kimi-girl", "ernie-girl", "cyber-cat"] as const)(
  "flares the %s sleeve over a narrower peeking hand", character => {
    const frame = render(character, "live2d-cel");
    const frill = ["gpt-girl", "whale", "qwen-girl", "gemini-girl", "claude-girl"].includes(character);
    const half = frill ? 6.8 : 6.2;
    expect(frame.starts).toContainEqual([107.5 - 5.4, 179.8]);
    const edge = frame.curves.find(c => c.length === 4 && c[2] === 110 - half && c[3] === 198 - 1.4 + half * 0.1)!;
    expect(edge[0]).toBeGreaterThan(107.5 - 5.4);
    expect(2 * (110 - edge[2])).toBeGreaterThanOrEqual(12);
    const palm = frame.curves.find(c => c.length === 6 && c[5] === 198)!;
    expect(110 - palm[4]).toBeCloseTo(5.3);
    if (character !== "cyber-cat") expect(frame.strokes.filter(([ink]) => ink === "#845a66")).toEqual([["#845a66", 1]]);
    if (frill) {
      const index = frame.curves.indexOf(edge);
      const scallops = frame.curves.slice(index + 1, index + 4);
      expect(scallops.every(c => c.length === 4 && c[1] > c[3])).toBe(true);
      expect(scallops[2][2]).toBeCloseTo(110 + half);
    }
    const pixels = render(character, "hd-pixel");
    expect(pixels.blocks).toContainEqual([104, 194, 12, 2]);
  },
);

it.each(["live2d-cel", "gacha-chibi", "figurine-3d"] as const)("mirrors %s thumb buds without finger slits and animates strikes", style => {
  for (const side of [-1, 1] as const) {
    const frame = record(), pose = deskHandPose(side, "coding", 0, Math.PI / 2, 1, 0, 218);
    drawCharacterHand(frame.ctx, "gpt-girl", getCharacterSkin("gpt-girl", "tuxedo"), style, "#00ceff", side, pose);
    expect(pose.x).toBe(side < 0 ? 114 : 146);
    expect(frame.curves.some(c => c.length === 6 && c[4] === pose.x - side * 5.3 * 0.78 && c[5] > pose.y)).toBe(true);
    expect(frame.strokes).toContainEqual(["#845a66", 1]);
    expect(frame.strokes).toContainEqual(["#6a5f86", 1.15]);
    expect(frame.starts.every(([, y]) => y < pose.y)).toBe(true);
    expect(frame.stops).toContainEqual([1, "#f6cbc2"]);
    expect(frame.scales).toContainEqual(side < 0 ? [1.05, 0.95] : [1, 1]);
    expect(frame.rotations[0]).toBeCloseTo(side < 0 ? -0.14 : 0.27);
  }
});
