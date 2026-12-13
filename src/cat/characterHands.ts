import { keyTravel } from "./portraitMesh";
import { isCustomCharacterId, isMilkFamilyCharacter, type AgentState, type BuiltInCharacterId, type CharacterId, type ModelStyleId } from "../types/agent";
import { isAnimeGirl } from "./animeGirls";
import { paletteFilterForSkin } from "./modelSprites";
import type { CatSkin } from "./skins";

export const HAND_ARCHETYPES = [
  "frill-white", "poet-cream", "blazer-dark", "maid-blue", "cat-ginger",
  "cat-cyber", "dough-yellow", "mochi-white", "lobster-claw",
] as const;
export type HandArchetype = typeof HAND_ARCHETYPES[number];

export function handArchetypeForCharacter(character: BuiltInCharacterId): HandArchetype {
  if (isMilkFamilyCharacter(character)) return "dough-yellow";
  switch (character) {
    case "gpt-girl": case "qwen-girl": case "ernie-girl": return "frill-white";
    case "claude-girl": return "poet-cream";
    case "glm-girl": case "grok-girl": case "gemini-girl": case "kimi-girl": return "blazer-dark";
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

export function setHandSpriteForTest(url: string, image: HTMLImageElement | null): void {
  if (image) { loaded.add(image); images.set(url, image); }
  else images.delete(url);
}

export function clearHandSpriteCache(): void {
  images.clear();
  loaded = new WeakSet();
}

type Side = -1 | 1;
export const NO_KEYBOARD_HAND_IDS = ["sigma-nai", "xiao-nai-wa", "nai-dan", "nai-dou", "nai-cha", "nai-wa"] as const;

export function visibleHandSides(character: CharacterId, style: ModelStyleId): readonly Side[] {
  if (isCustomCharacterId(character) || (NO_KEYBOARD_HAND_IDS as readonly string[]).includes(character)) return [];
  return character === "overtime-cat" && style === "gacha-chibi" ? [-1] : [-1, 1];
}

export function hasRoundPaws(character: CharacterId) {
  return character === "nai-mao" || character === "nai-gou";
}

export interface CharacterHandRig {
  halfSpan: number;
  baseAngle: number;
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
  snapScale: number;
  mouseAngle: number;
  mouseOffsetX: number;
  mouseOffsetY: number;
}

const defaultRig: CharacterHandRig = {
  halfSpan: 26, baseAngle: 0.22, width: 27, height: 27, anchorX: 0.52, anchorY: 0.9,
  snapScale: 1, mouseAngle: -0.72, mouseOffsetX: -1.2, mouseOffsetY: -0.5,
};

// The tip stays on the key while the rotated cuff meets the painted outer arm.
export function characterHandRig(character: CharacterId, style: ModelStyleId = "gacha-chibi"): CharacterHandRig {
  switch (character) {
    case "lobster":
      return { halfSpan: 34, baseAngle: 0.64, width: 33, height: 33, anchorX: 0.5, anchorY: 0.9,
        snapScale: 1.35, mouseAngle: -0.10, mouseOffsetX: -0.5, mouseOffsetY: 0.5 };
    case "milk-dragon":
      return { ...defaultRig, halfSpan: 34, baseAngle: 0.52, width: 26, height: 26, anchorX: 0.5,
        anchorY: 0.89, mouseAngle: -0.22, mouseOffsetX: -0.8, mouseOffsetY: 0 };
    case "doubao":
      return { ...defaultRig, halfSpan: 34, baseAngle: 0.54, width: 26, height: 26, anchorX: 0.5,
        anchorY: 0.89, mouseAngle: -0.22, mouseOffsetX: -0.8, mouseOffsetY: 0 };
    case "overtime-cat":
      return { ...defaultRig, halfSpan: 30, baseAngle: 0.34, anchorX: 0.5, snapScale: 1.05,
        mouseAngle: -0.54, mouseOffsetX: -1.1, mouseOffsetY: 0 };
    case "cyber-cat":
      return { ...defaultRig, halfSpan: 29, baseAngle: 0.32, anchorX: 0.5, snapScale: 1.05,
        mouseAngle: -0.56, mouseOffsetX: -1.1, mouseOffsetY: 0 };
    case "qwen-girl":
      return { ...defaultRig, halfSpan: 28, baseAngle: 0.30, mouseAngle: -0.66 };
    case "nai-mao": case "nai-gou": {
      const wide3d = style === "figurine-3d" || style === "hd-pixel";
      return { ...defaultRig, halfSpan: wide3d ? 29 : 23, baseAngle: 0.14, width: 21, height: 16.5,
        anchorX: 0.5, anchorY: 0.86, snapScale: 0.9, mouseAngle: -0.58 };
    }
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
  const home = { x, y: 190.8, angle, squash: 0, overLaptop: false, trail: false };
  switch (state) {
    case "idle": return { ...home, y: 190.8 + Math.sin(t * 2) * 0.6 };
    case "coding": return {
      x: Math.max(106, Math.min(186, x + keyTravel(t, left))), y: 190.5 + strike * (2.1 + intensity * 1.8),
      angle: angle - side * strike * 0.11 * rig.snapScale, squash: Math.max(0, strike) * 0.06 * rig.snapScale,
      overLaptop: false, trail: Math.abs(strike) > 0.48,
    };
    case "tool": return left
      ? { ...home, y: 190.8 + strike * 1.4, angle: angle - side * strike * 0.05 }
      : { ...home, x: mouseX + rig.mouseOffsetX, y: 189 + rig.mouseOffsetY, angle: rig.mouseAngle };
    case "thinking": return left ? home
      : { ...home, y: 190.5 - Math.abs(Math.sin(t * 3.6)) * 3.2 };
    case "waiting": {
      const pump = -side * Math.sin(t * 6);
      return { ...home, y: 190.2 + pump * 2.2, angle: angle - side * pump * 0.09 };
    }
    case "error": return { ...home, x: 146 + side * (rig.halfSpan + 4) + sway, y: 191.5 - side * Math.sin(t * 28) * 1.6, angle: angle * 0.78, squash: 0.04 };
    case "done": {
      const cheer = Math.abs(left ? Math.sin(t * 9) : Math.cos(t * 9));
      return { ...home, y: 189.5 + Math.max(-13, bounce) * 0.24 - cheer * 2.2, angle: angle + side * cheer * 0.08 };
    }
  }
}

type Pose = { x: number; y: number; angle?: number; squash?: number; trail?: boolean };
export function drawCharacterHand(ctx: CanvasRenderingContext2D, character: CharacterId, skin: CatSkin,
  style: ModelStyleId, _accent: string, side: Side, pose: Pose, compact = false) {
  if (isCustomCharacterId(character)) return;
  const image = getLoadedHandSprite(style, character);
  const filter = paletteFilterForSkin(character, skin);
  ctx.save();
  if (filter !== "none") ctx.filter = filter;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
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
    if (pose.trail) {
      ctx.globalAlpha = 0.22;
      ctx.drawImage(image, x, y - 3.5, w, h);
    }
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
