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
export function visibleHandSides(character: CharacterId, style: ModelStyleId): readonly Side[] {
  if (isCustomCharacterId(character) || character === "sigma-nai" || character === "xiao-nai-wa") return [];
  return character === "overtime-cat" && style === "gacha-chibi" ? [-1] : [-1, 1];
}

export function deskHandPose(side: Side, state: AgentState, t: number, phase: number, intensity: number, bounce: number, mouseX: number, bodySwayX = 0) {
  const left = side === -1;
  const strike = Math.sin(phase + (left ? 0 : Math.PI));
  const sway = bodySwayX * 0.35;
  const home = { x: (left ? 113 : 146) + sway, y: 195, angle: side * 0.16, squash: 0, overLaptop: false, trail: false };
  switch (state) {
    case "idle": return { ...home, y: 195 + Math.sin(t * 2) * 0.6 };
    case "coding": return {
      x: (left ? 113 + Math.sin(t * 7) * 4.5 : 146 + Math.cos(t * 9) * 4.5) + sway,
      y: 194 + strike * (2.4 + intensity * 2.2),
      angle: side * (0.16 - strike * 0.08), squash: Math.max(0, strike) * 0.06,
      overLaptop: false, trail: Math.abs(strike) > 0.45,
    };
    case "tool": return left ? { ...home, x: 112 + sway, y: 194.5 + strike * 1.2 }
      : { ...home, x: mouseX - 1.5, y: 205.5, angle: -0.92, overLaptop: false };
    case "thinking": return left ? home
      : { ...home, x: 145 + sway, y: 194 - Math.abs(Math.sin(t * 3.6)) * 3.2, angle: 0.22 };
    case "waiting": return left ? { ...home, y: 194.5 - Math.abs(Math.sin(t * 6)) * 2 }
      : { ...home, y: 191.5 + Math.sin(t * 9) * 2, angle: 0.2 };
    case "error": return { ...home, x: (left ? 102 : 144) + sway, y: 195 - side * Math.sin(t * 30) * 1.8, angle: side * 0.12, squash: 0.04 };
    case "done": return { ...home, x: (left ? 113 : 146) + sway, y: 192 + Math.max(-13, bounce) * 0.28, angle: side * 0.2 };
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
    const chubbyNub = !compact && (isMilkFamilyCharacter(character) || character === "milk-dragon" || character === "doubao");
    const w = chubbyNub ? 21 : compact ? (human ? 20 : 21) : (human ? 27 : 28);
    const h = chubbyNub ? 15.5 : w;
    // Anchor the painted fingertip at the key, letting the feathered cuff overlap the sleeve.
    const x = -w * (chubbyNub || compact ? 0.5 : 0.52), y = -h * (compact ? 0.78 : chubbyNub ? 0.86 : 0.9);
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
