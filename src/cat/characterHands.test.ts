import { armStrokePhase, computePortraitRig } from "./portraitMesh";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AGENT_STATES, CHARACTER_IDS, MODEL_STYLE_IDS, type BuiltInCharacterId } from "../types/agent";
import { getCharacterSkin } from "./characters";
import {
  HAND_ARCHETYPES, clearHandSpriteCache, deskHandPose, drawCharacterHand, getLoadedHandSprite,
  handArchetypeForCharacter, handSpriteUrl, setHandSpriteForTest, visibleHandSides, type HandArchetype,
} from "./characterHands";
import { paletteFilterForSkin } from "./modelSprites";
import { SKIN_IDS } from "./skins";

const expected: Record<BuiltInCharacterId, HandArchetype> = {
  "gpt-girl": "frill-white", "qwen-girl": "frill-white", "ernie-girl": "frill-white",
  "claude-girl": "poet-cream", "glm-girl": "blazer-dark", "grok-girl": "blazer-dark",
  "gemini-girl": "blazer-dark", "kimi-girl": "blazer-dark", whale: "maid-blue",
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
      const sides = ["sigma-nai", "xiao-nai-wa"].includes(character) ? [] :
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
        expect(ctx.imageSmoothingQuality).toBe("high");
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
      if (onMouse) expect(p).toMatchObject({ x: 199.8, y: 188.5, angle: -0.72 });
      else {
        expect(p.y).toBeGreaterThan(181);
        expect(p.y).toBeLessThan(199.5);
      }
    }
  });

  it.each([false, true])("mirrors resting wrists below the sleeves (round=%s)", round => {
    const angle = round ? 0.16 : 0.22;
    const rest = (side: -1 | 1) => deskHandPose(side, "idle", 0, 0, 0, 0, 201, 0, round);
    expect(rest(-1)).toMatchObject({ x: 120, y: 190.8, angle: -angle });
    expect(rest(1)).toMatchObject({ x: 172, y: 190.8, angle });
  });

  it("alternates strikes and draws a faint ghost above the sharp hand", () => {
    const poses = ([-1, 1] as const).map(side => deskHandPose(side, "coding", 0, Math.PI / 2, 1, 0, 201));
    expect(poses[0]).toMatchObject({ x: 120, y: expect.closeTo(194.4), squash: 0.06, trail: true });
    expect(poses[1]).toMatchObject({ x: 175.4, y: expect.closeTo(186.6), squash: 0, trail: true });
    const ctx = recordingContext();
    const image = { complete: true, naturalWidth: 192 } as HTMLImageElement;
    setHandSpriteForTest(handSpriteUrl("live2d-cel", "glm-girl"), image);
    drawCharacterHand(ctx, "glm-girl", getCharacterSkin("glm-girl", "tuxedo"), "live2d-cel", "#fff", -1, poses[0]);
    expect(ctx.scale).toHaveBeenCalledWith(1.06, 0.94);
    expect(ctx.alphas).toEqual([0.22, 1]);
    expect(ctx.drawImage.mock.calls).toEqual([-3.5, 0].map(dy => [image, -27 * 0.52, -27 * 0.9 + dy, 27, 27]));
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

it.each([false, true])("follows both sleeves through key travel and wrist rotation (round=%s)", round => {
  for (const t of [0.1, 0.25, 0.4]) {
    const rig = computePortraitRig("coding", t, 1, 0, false);
    for (const side of [-1, 1] as const) {
      const limb = side === -1 ? rig.leftArm : rig.rightArm;
      const pose = deskHandPose(side, "coding", t, armStrokePhase(t, 1), 1, 0, 201, rig.torsoDx, round);
      const home = side === -1 ? 120 : 172;
      expect(pose.x).toBeCloseTo(home + rig.torsoDx * 0.35 + limb.travelX);
      expect(pose.y).toBeCloseTo(190.5 + limb.strike * 3.9);
      const base = round ? side * 0.16 : side * 0.22;
      expect(pose.angle).toBeCloseTo(base - side * limb.strike * (round ? 0.06 : 0.11));
    }
  }
});
