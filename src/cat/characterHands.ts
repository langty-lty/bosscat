import { isCustomCharacterId, isMilkFamilyCharacter, type AgentState, type BuiltInCharacterId, type CharacterId, type ModelStyleId } from "../types/agent";
import { isAnimeGirl } from "./animeGirls";
import { paletteFilterForSkin, prepareSprite } from "./modelSprites";
import type { CatSkin } from "./skins";

export const HAND_ARCHETYPES = [
  "frill-white", "poet-cream", "blazer-dark", "maid-blue", "cat-ginger",
  "cat-cyber", "dough-yellow", "mochi-white", "lobster-claw",
] as const;
export type HandArchetype = typeof HAND_ARCHETYPES[number];

export function handArchetypeForCharacter(character: BuiltInCharacterId): HandArchetype {
  if (isMilkFamilyCharacter(character)) return "dough-yellow";
  switch (character) {
    case "gpt-girl": case "qwen-girl": return "frill-white";
    case "claude-girl": case "ernie-girl": case "gemini-girl": return "poet-cream";
    case "glm-girl": case "grok-girl": case "kimi-girl": return "blazer-dark";
    case "whale": return "maid-blue";
    case "overtime-cat": return "cat-ginger";
    case "cyber-cat": return "cat-cyber";
    case "doubao": return "mochi-white";
    case "lobster": return "lobster-claw";
    case "milk-dragon": return "dough-yellow";
  }
}

const images = new Map<string, HTMLImageElement>();
// Publish both hands together after load. Pending and failed images stay unavailable.
let loaded = new WeakSet<HTMLImageElement>();

export function handSpriteUrl(style: ModelStyleId, character: BuiltInCharacterId): string {
  return `/models/hands/${style}/${handArchetypeForCharacter(character)}.png`;
}

export function getLoadedHandSprite(style: ModelStyleId, character: BuiltInCharacterId): HTMLImageElement | null {
  const url = handSpriteUrl(style, character);
  let image = images.get(url);
  if (!image && typeof Image === "function") {
    const pending = new Image();
    images.set(url, pending);
    pending.onload = () => { loaded.add(pending); };
    pending.onerror = () => { loaded.delete(pending); };
    pending.src = url;
    image = pending;
  }
  return image && loaded.has(image) && image.complete && image.naturalWidth > 0 ? image : null;
}

export function getPreparedHandSprite(style: ModelStyleId, character: BuiltInCharacterId, targetSize = 64) {
  const image = getLoadedHandSprite(style, character);
  return image && prepareSprite(image, targetSize, targetSize);
}

export function setHandSpriteForTest(url: string, image: HTMLImageElement | null): void {
  if (image) { loaded.add(image); images.set(url, image); }
  else images.delete(url);
}

export function clearHandSpriteCache(): void {
  images.clear();
  loaded = new WeakSet();
}

type Side = -1 | 1;
export const NO_KEYBOARD_HAND_IDS = ["sigma-nai", "xiao-nai-wa", "nai-dan", "nai-dou", "nai-cha", "nai-wa", "nai-mao", "nai-gou"] as const;

export function visibleHandSides(character: CharacterId, style: ModelStyleId): readonly Side[] {
  if (isCustomCharacterId(character) || (NO_KEYBOARD_HAND_IDS as readonly string[]).includes(character)) return [];
  return character === "overtime-cat" && style === "gacha-chibi" ? [-1] : [-1, 1];
}

export function keyTravel(t: number, left: boolean): number {
  return (left ? Math.sin(t * 4.6) : Math.cos(t * 5.3)) * 3.4;
}

export interface CharacterHandRig {
  halfSpan: number;
  baseAngle: number;
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
  snapScale: number;
  homeY: number;
  mouseAngle: number;
  mouseOffsetX: number;
  mouseOffsetY: number;
}

const defaultRig: CharacterHandRig = {
  halfSpan: 27, baseAngle: 0.18, width: 26, height: 26, anchorX: 0.52, anchorY: 0.88,
  snapScale: 1, homeY: 193, mouseAngle: -0.36, mouseOffsetX: -0.9, mouseOffsetY: 2,
};

export function characterHandRig(character: CharacterId, _style: ModelStyleId = "gacha-chibi"): CharacterHandRig {
  switch (character) {
    case "lobster":
      return { ...defaultRig, halfSpan: 35, baseAngle: 0.34, width: 31, height: 31, anchorX: 0.5,
        snapScale: 1.3, homeY: 194.4, mouseAngle: -0.22, mouseOffsetX: -0.6, mouseOffsetY: 2.8 };
    case "milk-dragon":
      return { ...defaultRig, halfSpan: 33, baseAngle: 0.24, width: 25, height: 25, anchorX: 0.5,
        mouseAngle: -0.32, mouseOffsetX: -0.8, mouseOffsetY: 2.2 };
    case "doubao":
      return { ...defaultRig, halfSpan: 33, baseAngle: 0.22, width: 24, height: 24, anchorX: 0.5,
        mouseAngle: -0.34, mouseOffsetX: -0.8, mouseOffsetY: 2.2 };
    case "overtime-cat":
      return { ...defaultRig, halfSpan: 32, baseAngle: 0.20, anchorX: 0.5, snapScale: 1.05,
        homeY: 193.2, mouseAngle: -0.35, mouseOffsetX: -0.8, mouseOffsetY: 2.2 };
    case "cyber-cat":
      return { ...defaultRig, halfSpan: 30, baseAngle: 0.20, anchorX: 0.5, snapScale: 1.05,
        homeY: 193.2, mouseAngle: -0.35, mouseOffsetX: -0.8, mouseOffsetY: 2.2 };
    case "qwen-girl":
      return { ...defaultRig, halfSpan: 28, baseAngle: 0.20 };
    case "kimi-girl":
      return { ...defaultRig, halfSpan: 25, baseAngle: 0.16, width: 25, height: 25, mouseAngle: -0.38 };
    default: return defaultRig;
  }
}

export function deskHandPose(side: Side, state: AgentState, t: number, phase: number, intensity: number, bounce: number, mouseX: number, bodySwayX = 0, character: CharacterId = "gpt-girl", style: ModelStyleId = "gacha-chibi") {
  const rig = characterHandRig(character, style);
  const left = side === -1;
  const strike = -side * Math.sin(phase);
  const sway = bodySwayX * 0.35;
  const baseX = 146 + side * rig.halfSpan;
  const x = baseX + sway;
  const angle = side * rig.baseAngle;
  const home = { x, y: rig.homeY, angle, squash: 0, overLaptop: false };
  switch (state) {
    case "idle": return { ...home, y: rig.homeY + Math.sin(t * 2) * 0.5 };
    case "coding": return {
      x: Math.max(107, Math.min(185, x + keyTravel(t, left))), y: Math.min(198.2, rig.homeY - 0.2 + strike * (1.7 + intensity * 1.4)),
      angle: angle - side * strike * 0.09 * rig.snapScale, squash: Math.max(0, strike) * 0.06 * rig.snapScale,
      overLaptop: false,
    };
    case "tool": return left
      ? { ...home, x: baseX - 1 + sway, y: rig.homeY - 0.2 + strike * 1.2, angle: angle - side * strike * 0.05 }
      : { ...home, x: mouseX + rig.mouseOffsetX, y: 190 + rig.mouseOffsetY, angle: rig.mouseAngle };
    case "thinking": return left ? home
      : { ...home, x: baseX - 1 + sway, y: rig.homeY - 0.6 - Math.abs(Math.sin(t * 3.6)) * 2.4, angle: angle + 0.06 };
    case "waiting": {
      const pump = -side * Math.sin(t * 6);
      return { ...home, y: rig.homeY - 0.8 + pump * 1.8, angle: angle - side * pump * 0.08 };
    }
    case "error": return { ...home, x: 146 + side * (rig.halfSpan + 3) + sway, y: rig.homeY + 0.4 - side * Math.sin(t * 28) * 1.4, angle: angle * 0.78, squash: 0.04 };
    case "done": {
      const cheer = Math.abs(left ? Math.sin(t * 9) : Math.cos(t * 9));
      return { ...home, y: rig.homeY - 1.2 + Math.max(-13, bounce) * 0.16 - cheer * 1.6, angle: angle + side * cheer * 0.07 };
    }
  }
}

type Pose = { x: number; y: number; angle?: number; squash?: number };
export function drawCharacterHand(ctx: CanvasRenderingContext2D, character: CharacterId, skin: CatSkin,
  style: ModelStyleId, _accent: string, side: Side, pose: Pose, compact = false, live = true) {
  if (isCustomCharacterId(character)) return;
  const image = live ? getPreparedHandSprite(style, character) : getLoadedHandSprite(style, character);
  const filter = paletteFilterForSkin(character, skin);
  ctx.save();
  if (filter !== "none") ctx.filter = filter;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = live ? "medium" : "high";
  ctx.translate(pose.x, pose.y);
  ctx.rotate(pose.angle ?? side * 0.16);
  if (side === 1) ctx.scale(-1, 1);
  if (pose.squash) ctx.scale(1 + pose.squash, 1 - pose.squash);
  if (image) {
    const human = character === "whale" || isAnimeGirl(character);
    const rig = characterHandRig(character, style);
    const compactSize = character === "lobster" ? 23 : human ? 20 : 21;
    const w = compact ? compactSize : rig.width, h = compact ? compactSize : rig.height;
    const x = -w * (compact ? 0.5 : rig.anchorX), y = -h * (compact ? 0.78 : rig.anchorY);
    ctx.globalAlpha = 1;
    ctx.drawImage(image, x, y, w, h);
  } else {
    ctx.beginPath();
    ctx.ellipse(0, -3, compact ? 7 : 6, compact ? 4.5 : 3.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = `${skin.muzzle}44`;
    ctx.fill();
  }
  ctx.restore();
}
