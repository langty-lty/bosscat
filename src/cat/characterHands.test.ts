import { armStrokePhase, computePortraitRig } from "./portraitMesh";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AGENT_STATES, CHARACTER_IDS, MODEL_STYLE_IDS, type BuiltInCharacterId } from "../types/agent";
import { getCharacterSkin } from "./characters";
import {
  HAND_ARCHETYPES, NO_KEYBOARD_HAND_IDS, characterHandRig, clearHandSpriteCache, deskHandPose, drawCharacterHand, getLoadedHandSprite, getPreparedHandSprite,
  handArchetypeForCharacter, handSpriteUrl, setHandSpriteForTest, visibleHandSides, type HandArchetype,
} from "./characterHands";
import { paletteFilterForSkin } from "./modelSprites";
import { SKIN_IDS } from "./skins";

const expected: Record<BuiltInCharacterId, HandArchetype> = {
  "gpt-girl": "frill-white", "qwen-girl": "frill-white", "ernie-girl": "poet-cream",
  "claude-girl": "poet-cream", "glm-girl": "blazer-dark", "grok-girl": "blazer-dark",
  "gemini-girl": "poet-cream", "kimi-girl": "blazer-dark", whale: "maid-blue",
  "overtime-cat": "cat-ginger", "cyber-cat": "cat-cyber", doubao: "mochi-white", lobster: "lobster-claw",
  "milk-dragon": "dough-yellow", "nai-wa": "dough-yellow", "nai-dan": "dough-yellow",
  "nai-dou": "dough-yellow", "xiao-nai-wa": "dough-yellow", "nai-mao": "dough-yellow",
  "nai-gou": "dough-yellow", "nai-cha": "dough-yellow", "sigma-nai": "dough-yellow",
};

afterEach(() => { clearHandSpriteCache(); vi.unstubAllGlobals(); });

describe("painted forearms", () => {
  it("resolves all 88 character/style pairs to the 36 shipped sprites", async () => {
    const moduleName = "node:fs";
    const fs: { existsSync(path: string): boolean } = await import(moduleName);
    const urls = new Set<string>();
    expect(CHARACTER_IDS).toHaveLength(22);
    expect(new Set(HAND_ARCHETYPES)).toEqual(new Set(Object.values(expected)));
    for (const style of MODEL_STYLE_IDS) for (const character of CHARACTER_IDS) {
      expect(handArchetypeForCharacter(character)).toBe(expected[character]);
      const url = handSpriteUrl(style, character);
      expect(url).toBe(`/models/hands/${style}/${expected[character]}.png`);
      expect(fs.existsSync(`public${url}`), url).toBe(true);
      urls.add(url);
    }
    expect(urls.size).toBe(36);
  });

  it("shares pending and failed requests by URL until cleared", () => {
    const requests: HTMLImageElement[] = [];
    vi.stubGlobal("Image", class {
      complete = false;
      naturalWidth = 192;
      constructor() { requests.push(this as unknown as HTMLImageElement); }
    });
    const load = () => getLoadedHandSprite("hd-pixel", "glm-girl");
    expect(load()).toBeNull();
    expect(getLoadedHandSprite("hd-pixel", "kimi-girl")).toBeNull();
    expect(requests).toHaveLength(1);
    expect(requests[0].src).toBe("/models/hands/hd-pixel/blazer-dark.png");
    Object.assign(requests[0], { complete: true });
    expect(load()).toBeNull();
    requests[0].onload?.(new Event("load"));
    expect(load()).toBe(requests[0]);
    requests[0].onerror?.("failed");
    expect(load()).toBeNull();
    expect(requests).toHaveLength(1);
    clearHandSpriteCache();
    expect(load()).toBeNull();
    expect(requests).toHaveLength(2);
  });

  it.each(MODEL_STYLE_IDS)("preserves existing limbs and applies each %s portrait palette", style => {
    expect(visibleHandSides("custom:avatar", style)).toEqual([]);
    for (const character of CHARACTER_IDS) {
      const sides = NO_KEYBOARD_HAND_IDS.some(id => id === character) ? [] :
        character === "overtime-cat" && style === "gacha-chibi" ? [-1] : [-1, 1];
      expect(visibleHandSides(character, style)).toEqual(sides);
      const image = { complete: true, naturalWidth: 192 } as HTMLImageElement;
      setHandSpriteForTest(handSpriteUrl(style, character), image);
      for (const id of SKIN_IDS) for (const side of [-1, 1] as const) {
        const skin = getCharacterSkin(character, id);
        const ctx = recordingContext();
        drawCharacterHand(ctx, character, skin, style, "#fff", side, { x: 114, y: 193 });
        expect(ctx.filter).toBe(paletteFilterForSkin(character, skin));
        expect(ctx.imageSmoothingEnabled).toBe(true);
        expect(ctx.imageSmoothingQuality).toBe("medium");
        expect(ctx.drawImage.mock.calls[0][0]).toBe(image);
        expect(ctx.scale.mock.calls).toEqual(side === 1 ? [[-1, 1]] : []);
        expect(ctx.restore).toHaveBeenCalledOnce();
      }
    }
  });

  it.each(AGENT_STATES)("tracks the torso except for the fixed mouse target during %s", state => {
    for (const side of [-1, 1] as const) for (const phase of [0, Math.PI / 2, Math.PI, 1.5 * Math.PI]) {
      const pose = (dx: number) => deskHandPose(side, state, phase / 9, phase, 1, -19, 201, dx);
      const p = pose(0);
      const onMouse = side === 1 && state === "tool";
      expect(p.overLaptop).toBe(false);
      expect(pose(4).x - p.x).toBeCloseTo(onMouse ? 0 : 1.4);
      if (onMouse) expect(p).toMatchObject({ x: 200.1, y: 192, angle: -0.36 });
      else {
        expect(p.y).toBeGreaterThan(181);
        expect(p.y).toBeLessThan(199.5);
      }
    }
  });

  it("uses only the painted limbs for all eight Milk Family portraits", () => {
    expect(NO_KEYBOARD_HAND_IDS).toEqual(["sigma-nai", "xiao-nai-wa", "nai-dan", "nai-dou", "nai-cha", "nai-wa", "nai-mao", "nai-gou"]);
  });

  it.each(MODEL_STYLE_IDS)("aligns mirrored %s cuffs to the outer arms", style => {
    const spans = { lobster: 35, "milk-dragon": 33, doubao: 33, "overtime-cat": 32, "cyber-cat": 30,
      "qwen-girl": 28, "kimi-girl": 25, whale: 27 };
    for (const character of Object.keys(spans) as (keyof typeof spans)[]) {
      const [left, right] = ([-1, 1] as const).map(side => deskHandPose(side, "idle", 0, 0, 0, 0, 201, 0, character, style));
      expect(left.x + right.x).toBe(292);
      expect(left.x).toBe(146 - spans[character]);
      expect(left.angle).toBe(-right.angle);
    }
  });

  it("caps both lobster arms, snaps on the keys and swings to the mouse", () => {
    const rig = characterHandRig("lobster");
    expect(rig).toMatchObject({ width: 31, height: 31, baseAngle: 0.34 });
    for (const side of [-1, 1] as const) {
      const rest = deskHandPose(side, "idle", 0, 0, 0, 0, 201, 0, "lobster");
      expect(rest).toMatchObject({ x: 146 + side * 35, y: 194.4 });
      for (let i = 0; i < 100; i++) {
        const t = i / 20;
        const pose = deskHandPose(side, "coding", t, t * 19, 1, 0, 201, Math.sin(t) * 4, "lobster");
        expect(pose.x).toBeGreaterThanOrEqual(107);
        expect(pose.x).toBeLessThanOrEqual(185);
      }
    }
    expect(deskHandPose(1, "tool", 0, 0, 1, 0, 201, 0, "lobster")).toMatchObject({ x: 200.4, y: 192.8, angle: -0.22 });
  });

  it("alternates strikes and draws each hand once at full opacity", () => {
    const poses = ([-1, 1] as const).map(side => deskHandPose(side, "coding", 0, Math.PI / 2, 1, 0, 201));
    expect(poses[0]).toMatchObject({ x: 119, y: expect.closeTo(195.9), squash: 0.06 });
    expect(poses[1]).toMatchObject({ x: 176.4, y: expect.closeTo(189.7), squash: 0 });
    const ctx = recordingContext();
    const image = { complete: true, naturalWidth: 192 } as HTMLImageElement;
    setHandSpriteForTest(handSpriteUrl("live2d-cel", "glm-girl"), image);
    drawCharacterHand(ctx, "glm-girl", getCharacterSkin("glm-girl", "tuxedo"), "live2d-cel", "#fff", -1, poses[0]);
    expect(ctx.scale).toHaveBeenCalledWith(1.06, 0.94);
    expect(ctx.alphas).toEqual([1]);
    expect(ctx.drawImage.mock.calls).toEqual([[image, -26 * 0.52, -26 * 0.88, 26, 26]]);
  });

  it("balances the fallback when images are unavailable", () => {
    vi.stubGlobal("Image", undefined);
    const ctx = recordingContext();
    drawCharacterHand(ctx, "lobster", getCharacterSkin("lobster", "tuxedo"), "hd-pixel", "#fff", 1, { x: 160, y: 193 });
    expect(ctx.ellipse).toHaveBeenCalledWith(0, -3, 6, 3.8, 0, 0, Math.PI * 2);
    expect(ctx.save).toHaveBeenCalledOnce();
    expect(ctx.restore).toHaveBeenCalledOnce();
  });
});

function recordingContext() {
  const alphas: number[] = [];
  const mock = {
    filter: "none", save: vi.fn(), restore: vi.fn(), translate: vi.fn(), rotate: vi.fn(), scale: vi.fn(),
    beginPath: vi.fn(), ellipse: vi.fn(), fill: vi.fn(), alphas,
    drawImage: vi.fn((..._args: unknown[]) => { alphas.push(ctx.globalAlpha); }),
  };
  const ctx = mock as typeof mock & CanvasRenderingContext2D;
  return ctx;
}

it.each(["gpt-girl", "overtime-cat", "lobster"] as const)("follows %s key travel and wrist rotation", character => {
  const spec = characterHandRig(character);
  for (const t of [0.1, 0.25, 0.4]) {
    const rig = computePortraitRig("coding", t, 1, 0, false, character);
    for (const side of [-1, 1] as const) {
      const limb = side === -1 ? rig.leftArm : rig.rightArm;
      const pose = deskHandPose(side, "coding", t, armStrokePhase(t, 1), 1, 0, 201, rig.torsoDx, character);
      const home = 146 + side * spec.halfSpan;
      expect(pose.x).toBeCloseTo(home + rig.torsoDx * 0.35 + limb.travelX);
      expect(pose.y).toBeCloseTo(spec.homeY - 0.2 + limb.strike * 3.1);
      const base = side * spec.baseAngle;
      expect(pose.angle).toBeCloseTo(base - side * limb.strike * 0.09 * spec.snapScale);
    }
  }
});

it("prepares the shared hand texture once at high quality", () => {
  class Hand { complete = true; naturalWidth = 192; naturalHeight = 192; }
  vi.stubGlobal("HTMLImageElement", Hand);
  const image = new Hand() as HTMLImageElement;
  setHandSpriteForTest(handSpriteUrl("gacha-chibi", "gpt-girl"), image);
  const ctx = { drawImage: vi.fn() };
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => ctx }) });
  const canvas = getPreparedHandSprite("gacha-chibi", "gpt-girl");
  expect(canvas).toMatchObject({ width: 64, height: 64 });
  expect(getPreparedHandSprite("gacha-chibi", "qwen-girl")).toBe(canvas);
  expect(ctx).toMatchObject({ imageSmoothingEnabled: true, imageSmoothingQuality: "high" });
  expect(ctx.drawImage).toHaveBeenCalledExactlyOnceWith(image, 0, 0, 64, 64);
});
