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
  const starts: number[][] = [];
  let start: number[] = [];
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get(target, key) {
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
        return (...args: number[]) => ys.push(...args.filter((_, i) => i % 2));
      return Reflect.get(target, key) ?? (() => {});
    },
  });
  return { ctx, colors, strokes, blocks, gradients, ys, events, clips, rectangles, stops, starts };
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
          expect(Math.min(...frame.ys)).toBe(style === "hd-pixel" ? 178 : 176.5);
          expect(frame.starts.every(([, y]) => y >= 179.8)).toBe(true);
        } else {
          if (style === "hd-pixel") {
            expect(frame.blocks.every(([x, y, w]) => y >= 191 || x + w <= 145 || x >= 217)).toBe(true);
          } else {
            expect(frame.clips[0]).toBe("evenodd");
            expect(frame.rectangles.slice(0, 3)).toEqual([[0, 175, 300, 52], [147, 150, 68, 38.5], [145, 188.5, 72, 2.5]]);
          }
          if (state === "tool" || state === "waiting") expect(pose.x).toBeGreaterThan(215);
          else expect(Math.abs(pose.x - 139)).toBeLessThanOrEqual(4.21);
        }
        expect(pose.x > 210).toBe(side === 1 && (state === "tool" || state === "waiting"));
      }
    }
  });

  it("alternates strikes and preserves both lifted and pressed trails", () => {
    const poses = ([-1, 1] as const).map(side => deskHandPose(side, "coding", 0, Math.PI / 2, 1, 0, 218));
    expect(poses).toEqual([{ x: 109, y: 201.8, trail: true }, { x: 143.2, y: 191.2, trail: true }]);
  });

  it("matches the portrait filter for every swatch", () => {
    for (const id of SKIN_IDS) {
      const skin = getCharacterSkin("glm-girl", id), frame = record();
      drawCharacterHand(frame.ctx, "glm-girl", skin, "live2d-cel", "#00ceff", 1, { x: 139, y: 198.5 });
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
  expect(strokes).toContainEqual(["#1c2336", 1.45]);
  expect(events).toContain("#37214b2c");
  expect(events).toContain("#ffffffcc");
  if (!compact) {
    expect(frame.stops).toEqual([[0, "#25283700"], [0.825, "#252837"], [1, "#252837"]]);
    expect(frame.starts).toContainEqual([105, 179.8]);
  }
});
it.each(["nai-wa", "milk-dragon", "doubao", "overtime-cat", "lobster"] as const)("inks one seamless %s arm without cuff trim", character => {
  const frame = render(character, "live2d-cel");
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
