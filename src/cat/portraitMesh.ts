import { clampIntensity, isCustomCharacterId, type AgentState, type BuiltInCharacterId, type CharacterId, type ModelStyleId } from "../types/agent";
import { characterHandRig, keyTravel } from "./characterHands";

export { keyTravel };

export interface ArmLimbMotion {
  dx: number;
  dy: number;
  shoulderDy: number;
  strike: number;
  travelX: number;
}

export interface PortraitRig {
  headDx: number;
  headDy: number;
  headTilt: number;
  torsoDx: number;
  torsoDy: number;
  leftArm: ArmLimbMotion;
  rightArm: ArmLimbMotion;
}

export function armStrokePhase(t: number, intensity: number): number {
  return t * (10 + clampIntensity(intensity) * 9);
}

function arm(dx: number, dy: number, shoulderDy: number, strike = 0, travelX = 0): ArmLimbMotion {
  return { dx, dy, shoulderDy, strike, travelX };
}

export function isBouncyArmlessCharacter(character: CharacterId): boolean {
  return character === "nai-dan" || character === "nai-dou" || character === "nai-cha" || character === "nai-wa";
}

// Half-width from the portrait center to the painted arm at the desk edge.
const PAINTED_SPANS: Partial<Record<BuiltInCharacterId, Record<ModelStyleId, number>>> = {
  "overtime-cat": { "gacha-chibi": 45, "live2d-cel": 48, "figurine-3d": 50, "hd-pixel": 53 },
  "lobster": { "gacha-chibi": 54, "live2d-cel": 55, "figurine-3d": 51, "hd-pixel": 56 },
  "milk-dragon": { "gacha-chibi": 53, "live2d-cel": 54, "figurine-3d": 49, "hd-pixel": 53 },
  "doubao": { "gacha-chibi": 53, "live2d-cel": 54, "figurine-3d": 53, "hd-pixel": 51 },
  "cyber-cat": { "gacha-chibi": 43, "live2d-cel": 47, "figurine-3d": 43, "hd-pixel": 47 },
  "whale": { "gacha-chibi": 40, "live2d-cel": 42, "figurine-3d": 35, "hd-pixel": 40 },
  "gpt-girl": { "gacha-chibi": 33, "live2d-cel": 35, "figurine-3d": 48, "hd-pixel": 38 },
  "claude-girl": { "gacha-chibi": 41, "live2d-cel": 41, "figurine-3d": 47, "hd-pixel": 42 },
  "gemini-girl": { "gacha-chibi": 41, "live2d-cel": 41, "figurine-3d": 47, "hd-pixel": 41 },
  "grok-girl": { "gacha-chibi": 36, "live2d-cel": 41, "figurine-3d": 44, "hd-pixel": 41 },
  "glm-girl": { "gacha-chibi": 38, "live2d-cel": 36, "figurine-3d": 46, "hd-pixel": 38 },
  "qwen-girl": { "gacha-chibi": 43, "live2d-cel": 44, "figurine-3d": 45, "hd-pixel": 42 },
  "kimi-girl": { "gacha-chibi": 35, "live2d-cel": 35, "figurine-3d": 40, "hd-pixel": 35 },
  "ernie-girl": { "gacha-chibi": 41, "live2d-cel": 40, "figurine-3d": 46, "hd-pixel": 41 },
};

export function paintedArmSpan(character: CharacterId, style: ModelStyleId = "gacha-chibi"): number {
  return isCustomCharacterId(character) ? 0 : PAINTED_SPANS[character]?.[style] ?? 0;
}

function hasRaisedArm(character: CharacterId, style: ModelStyleId) {
  return character === "overtime-cat" && style === "gacha-chibi";
}

export function inwardArmTuck(character: CharacterId, style: ModelStyleId = "gacha-chibi", side: -1 | 1 = -1): number {
  const span = paintedArmSpan(character, style);
  if (!span || (side === 1 && hasRaisedArm(character, style))) return 0;
  return Math.max(0, span - characterHandRig(character, style).halfSpan);
}

export function computePortraitRig(state: AgentState, t: number, intensity: number, bounce: number, petted: boolean, character: CharacterId = "gpt-girl", style: ModelStyleId = "gacha-chibi"): PortraitRig {
  const lvl = clampIntensity(intensity);
  const tuckL = inwardArmTuck(character, style, -1);
  const tuckR = inwardArmTuck(character, style, 1);
  const p = armStrokePhase(t, lvl);
  const strikeL = Math.sin(p), strikeR = -strikeL;
  if (isBouncyArmlessCharacter(character) && (state === "coding" || state === "tool")) {
    const typing = state === "coding";
    const glide = Math.sin(p * 0.5);
    const headDx = typing ? strikeL * (2.4 + lvl) : 2.4 + glide * 2.2;
    const headDy = -Math.abs(strikeL) * (typing ? 2.6 + lvl * 1.8 : 2);
    return {
      headDx, headDy, headTilt: typing ? strikeL * 0.032 : 0.02 + glide * 0.022,
      torsoDx: headDx * (typing ? 0.65 : 0.6), torsoDy: headDy * (typing ? 0.55 : 0.5),
      leftArm: arm(0, 0, 0), rightArm: arm(0, 0, 0),
    };
  }
  switch (state === "idle" && petted ? "done" : state) {
    case "coding": {
      const travelL = keyTravel(t, true), travelR = keyTravel(t, false);
      const ampY = 4.4 + lvl * 2.4, shrug = 1.8 + lvl * 0.9;
      const sway = Math.sin(t * 2.2), nod = Math.sin(t * 4.4);
      const headDx = sway * 2;
      const headDy = (nod * 0.5 + 0.5) * (1.2 + lvl * 0.8);
      return {
        headDx, headDy, headTilt: sway * 0.014, torsoDx: headDx * 0.55, torsoDy: headDy * 0.55,
        leftArm: arm(tuckL + travelL * 0.95 + strikeL * 0.8, strikeL * ampY, strikeL * shrug, strikeL, travelL),
        rightArm: arm(-tuckR + travelR * 0.95 - strikeR * 0.8, strikeR * ampY, strikeR * shrug, strikeR, travelR),
      };
    }
    case "tool": {
      const glide = Math.sin(p * 0.5);
      const span = paintedArmSpan(character, style);
      const mouseReachDx = span && !hasRaisedArm(character, style) ? 50 - span + glide * 1.4 : 7.6 + glide * 2.2;
      const sway = Math.sin(t * 2.2);
      const headDx = 2 + sway * 1.4, headDy = 1 + Math.abs(sway) * 0.8;
      return {
        headDx, headDy, headTilt: 0.015 + glide * 0.008, torsoDx: headDx * 0.55, torsoDy: headDy * 0.5,
        leftArm: arm(tuckL + 1.2 + strikeL * 0.8, strikeL * 2.4, strikeL * 1.1, strikeL),
        rightArm: arm(mouseReachDx, 1.4 + Math.abs(glide) * 1.6, 0.8 + glide * 0.8, glide, glide * 1.5),
      };
    }
    case "thinking": {
      const wave = Math.sin(t * 1.8), tap = Math.abs(Math.sin(t * 3.6));
      return {
        headDx: wave * 4.5, headDy: Math.abs(wave) * 1.8, headTilt: wave * 0.03,
        torsoDx: wave * 2.2, torsoDy: Math.abs(wave) * 0.9,
        leftArm: arm(tuckL + 2.2 + wave * 1.2, 0.8, wave * 0.8),
        rightArm: arm(-tuckR - 2.6 + wave * 1.2, -2.8 - tap * 3.6, -1.4 - tap * 1.5, -tap),
      };
    }
    case "waiting": {
      const pump = Math.sin(t * 6);
      return {
        headDx: pump * 3.2, headDy: bounce * 0.9, headTilt: pump * 0.018, torsoDx: pump * 1.6, torsoDy: bounce * 0.55,
        leftArm: arm(tuckL + 2.2 - pump * 1.6, bounce * 0.65 + pump * 3.2, bounce * 0.45 + pump * 1.6, pump),
        rightArm: arm(-tuckR - 2.2 - pump * 1.6, bounce * 0.65 - pump * 3.2, bounce * 0.45 - pump * 1.6, -pump),
      };
    }
    case "error": {
      const jit = Math.sin(t * 28), jitR = Math.cos(t * 28);
      return {
        headDx: jit * 2.6, headDy: 2 + Math.abs(Math.sin(t * 14)) * 1.8, headTilt: jit * 0.016,
        torsoDx: jit * 1.5, torsoDy: 1.4,
        leftArm: arm(tuckL - 2.2 + jit * 2.2, 2.2 + jitR * 2, 1.6 + jitR * 1.2, jitR),
        rightArm: arm(-tuckR + 2.2 - jit * 2.2, 2.2 - jitR * 2, 1.6 - jitR * 1.2, -jitR),
      };
    }
    case "done": {
      const sway = Math.sin(t * 4.5), cheer = Math.abs(Math.sin(t * 9)), other = Math.abs(Math.cos(t * 9));
      return {
        headDx: sway * 3.6, headDy: bounce * 0.92, headTilt: sway * 0.024, torsoDx: sway * 1.8, torsoDy: bounce * 0.55,
        leftArm: arm(tuckL - 2 - cheer * 2, bounce * 0.75 - cheer * 3.2, bounce * 0.5 - cheer * 1.6, -cheer),
        rightArm: arm(-tuckR + 2 + other * 2, bounce * 0.75 - other * 3.2, bounce * 0.5 - other * 1.6, -other),
      };
    }
    case "idle":
      return { headDx: 0, headDy: 0, headTilt: 0, torsoDx: 0, torsoDy: 0, leftArm: arm(tuckL, 0, 0), rightArm: arm(-tuckR, 0, 0) };
  }
}

const MESH_U = [0, 0.14, 0.28, 0.43, 0.57, 0.72, 0.86, 1] as const;

export interface PortraitMeshProfile {
  vStops: readonly [number, number, number, number, number, number];
  armScale: number;
}

// The first strip rotates as one piece. Start sleeve motion below each portrait's chin.
export function portraitMeshProfile(character: CharacterId = "gpt-girl"): PortraitMeshProfile {
  switch (character) {
    case "xiao-nai-wa":
      return { vStops: [0, 0.45, 0.51, 0.64, 0.82, 1], armScale: 1 };
    case "sigma-nai":
      return { vStops: [0, 0.57, 0.63, 0.76, 0.90, 1], armScale: 1 };
    case "nai-mao": case "nai-gou":
      return { vStops: [0, 0.74, 0.79, 0.86, 0.93, 1], armScale: 1 };
    case "nai-dan": case "nai-dou": case "nai-cha": case "nai-wa":
      return { vStops: [0, 0.76, 0.82, 0.88, 0.94, 1], armScale: 0 };
    case "milk-dragon":
      return { vStops: [0, 0.75, 0.79, 0.86, 0.93, 1], armScale: 1 };
    case "cyber-cat": case "lobster": case "doubao":
      return { vStops: [0, 0.72, 0.77, 0.84, 0.92, 1], armScale: 1 };
    default:
      return { vStops: [0, 0.67, 0.73, 0.82, 0.91, 1], armScale: 1 };
  }
}

const ARM_L_U = [0.25, 0.88, 1, 0, 0, 0, 0, 0];
const ARM_R_U = [0, 0, 0, 0, 0, 1, 0.88, 0.25];
const TORSO_W = [1, 1, 0.72, 0.36, 0.06, 0];
const SHOULDER_V = [0, 0, 0.16, 0.55, 0.15, 0];
const FOREARM_V = [0, 0, 0, 0.78, 1, 0.94];
const SWING_X_V = [0, 0, 0.14, 0.76, 1, 1];
export const PORTRAIT_MESH_TRIANGLES = 2 + 2 * (MESH_U.length - 1) * (portraitMeshProfile().vStops.length - 2);

interface Vertex { u: number; v: number; x: number; y: number }

export function buildPortraitMesh(drawW: number, drawH: number, rig: PortraitRig, character: CharacterId = "gpt-girl"): Vertex[][] {
  const profile = portraitMeshProfile(character);
  const cos = Math.cos(rig.headTilt), sin = Math.sin(rig.headTilt), pivotY = (profile.vStops[1] - 1) * drawH;
  const { leftArm, rightArm } = rig;
  const maxInwardDx = drawW * 0.128;
  const leftDx = Math.min(leftArm.dx, maxInwardDx), rightDx = Math.max(rightArm.dx, -maxInwardDx);
  const rows = profile.vStops.map((v, r) => {
    const y0 = (v - 1) * drawH;
    const lift = (limb: ArmLimbMotion) => limb.shoulderDy * SHOULDER_V[r] + limb.dy * FOREARM_V[r];
    return MESH_U.map((u, c) => {
      const x0 = (u - 0.5) * drawW;
      if (r <= 1) return {
        u, v, x: rig.headDx + x0 * cos - (y0 - pivotY) * sin,
        y: pivotY + rig.headDy + x0 * sin + (y0 - pivotY) * cos,
      };
      const l = ARM_L_U[c] * profile.armScale, right = ARM_R_U[c] * profile.armScale;
      const x = x0 + rig.torsoDx * TORSO_W[r] + (l * leftDx + right * rightDx) * SWING_X_V[r];
      const collarTilt = r === 2 ? x0 * sin * 0.45 : 0;
      const y = y0 + collarTilt + rig.torsoDy * TORSO_W[r] + l * lift(leftArm) + right * lift(rightArm);
      return { u, v, x, y: r === 5 ? Math.max(-10, Math.min(14, y)) : y };
    });
  });

  // A large inward swing plus a raised elbow can pull the sleeve across
  // the upper-to-chest diagonal. Keep one pixel of clearance on both sides.
  for (const [armCol, chestCol] of [[2, 3], [5, 4]]) {
    for (const r of [3, 4]) {
      const upper = rows[r - 1][armCol], joint = rows[r][armCol], chest = rows[r][chestCol];
      const fraction = (joint.x - upper.x) / (chest.x - upper.x);
      const diagonalY = upper.y + fraction * (chest.y - upper.y);
      joint.y = Math.max(joint.y, diagonalY + 1);
    }
  }
  return rows;
}

function drawTexturedTriangle(ctx: CanvasRenderingContext2D, image: HTMLImageElement | HTMLCanvasElement, p: Vertex, q: Vertex, r: Vertex) {
  // Solve the two source edge vectors for the canvas transform, then align their origin.
  const w = "naturalWidth" in image && image.naturalWidth ? image.naturalWidth : image.width;
  const h = "naturalHeight" in image && image.naturalHeight ? image.naturalHeight : image.height;
  const u1 = (q.u - p.u) * w, v1 = (q.v - p.v) * h;
  const u2 = (r.u - p.u) * w, v2 = (r.v - p.v) * h;
  const det = u1 * v2 - u2 * v1;
  const x1 = q.x - p.x, y1 = q.y - p.y, x2 = r.x - p.x, y2 = r.y - p.y;
  const a = (x1 * v2 - x2 * v1) / det, b = (y1 * v2 - y2 * v1) / det;
  const c = (u1 * x2 - u2 * x1) / det, d = (u1 * y2 - u2 * y1) / det;
  const cx = (p.x + q.x + r.x) / 3, cy = (p.y + q.y + r.y) / 3;
  ctx.save();
  ctx.beginPath();
  for (const point of [p, q, r]) {
    const dx = point.x - cx, dy = point.y - cy;
    const overlap = 0.55 / Math.hypot(dx, dy);
    const x = point.x + dx * overlap, y = point.y + dy * overlap;
    if (point === p) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.clip();
  ctx.transform(a, b, c, d, p.x - a * p.u * w - c * p.v * h, p.y - b * p.u * w - d * p.v * h);
  // Keep the affine origin unchanged and leave a filtering margin around the clip.
  const sx = Math.max(0, Math.floor(Math.min(p.u, q.u, r.u) * w) - 2);
  const sy = Math.max(0, Math.floor(Math.min(p.v, q.v, r.v) * h) - 2);
  const sw = Math.min(w - sx, Math.ceil(Math.max(p.u, q.u, r.u) * w) + 2 - sx);
  const sh = Math.min(h - sy, Math.ceil(Math.max(p.v, q.v, r.v) * h) + 2 - sy);
  ctx.drawImage(image, sx, sy, sw, sh, sx, sy, sw, sh);
  ctx.restore();
}

export function drawArticulatedPortraitMesh(ctx: CanvasRenderingContext2D, image: HTMLImageElement | HTMLCanvasElement, drawW: number, drawH: number, rig: PortraitRig, character: CharacterId = "gpt-girl") {
  const rows = buildPortraitMesh(drawW, drawH, rig, character);
  function quad(row: number, left: number, right: number) {
    const top = rows[row], bottom = rows[row + 1];
    drawTexturedTriangle(ctx, image, top[left], top[right], bottom[right]);
    drawTexturedTriangle(ctx, image, top[left], bottom[right], bottom[left]);
  }
  // The entire face shares one rigid transform. Only the body needs individual columns.
  quad(0, 0, MESH_U.length - 1);
  for (let r = 1; r < rows.length - 1; r++) {
    for (let c = 0; c < MESH_U.length - 1; c++) quad(r, c, c + 1);
  }
}

const idlePortraits = new WeakMap<HTMLImageElement, Map<string, HTMLCanvasElement>>();

export function getBakedIdlePortrait(rawImage: HTMLImageElement, source: HTMLImageElement | HTMLCanvasElement,
  style: ModelStyleId, character: BuiltInCharacterId, drawW: number, drawH: number) {
  if (typeof HTMLImageElement === "undefined" || !(rawImage instanceof HTMLImageElement) || typeof document === "undefined") return;
  const key = `${style}/${character}/${drawW}x${drawH}`;
  const portraits = idlePortraits.get(rawImage) ?? new Map<string, HTMLCanvasElement>();
  const cached = portraits.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = drawW * 2; canvas.height = drawH * 2;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.translate(drawW, drawH * 2);
  ctx.scale(2, 2);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "medium";
  const rig = computePortraitRig("idle", 1, 0, 0, false, character, style);
  drawArticulatedPortraitMesh(ctx, source, drawW, drawH, rig, character);
  portraits.set(key, canvas);
  idlePortraits.set(rawImage, portraits);
  return canvas;
}
