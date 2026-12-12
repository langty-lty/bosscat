import { isCustomCharacterId, isMilkFamilyCharacter, type AgentState, type CharacterId, type ModelStyleId } from "../types/agent";
import { isAnimeGirl } from "./animeGirls";
import { paletteFilterForSkin } from "./modelSprites";
import type { CatSkin } from "./skins";

type Side = -1 | 1;
export function visibleHandSides(character: CharacterId, style: ModelStyleId): readonly Side[] {
  if (isCustomCharacterId(character) || character === "sigma-nai" || character === "xiao-nai-wa") return [];
  return character === "overtime-cat" && style === "gacha-chibi" ? [-1] : [-1, 1];
}

export function deskHandPose(side: Side, state: AgentState, t: number, phase: number, intensity: number, bounce: number, mouseX: number) {
  const left = side === -1;
  const strike = Math.sin(phase + (left ? 0 : Math.PI));
  switch (state) {
    case "idle": return { x: left ? 110 : 139, y: (left ? 198 : 198.5) + Math.sin(t * 2) * 0.7 };
    case "coding": return {
      x: left ? 109 + Math.sin(t * 7) * 4.2 : 139 + Math.cos(t * 9) * 4.2,
      y: 196.5 + strike * (2.8 + intensity * 2.5),
      trail: strike < -0.25 || Math.abs(strike) > 0.35,
    };
    case "tool": return left ? { x: 109, y: 197.5 + strike * 1.4 } : { x: mouseX, y: 204.5 };
    case "thinking": return left ? { x: 110, y: 198.5 } : { x: 138, y: 197.5 - Math.abs(Math.sin(t * 3.6)) * 3.5 };
    case "waiting": return left ? { x: 110, y: 198 - Math.abs(Math.sin(t * 6)) * 2.2 } : { x: 217, y: 191.5 + Math.sin(t * 9) * 2 };
    case "error": return { x: left ? 98 : 141, y: 198 - side * Math.sin(t * 30) * 2 };
    // Petting adds a second bounce to the head only.
    case "done": return { x: left ? 109 : 139, y: 193.5 + Math.max(-13, bounce) * 0.38 };
  }
}

type Pose = { x: number; y: number; trail?: boolean };
export function drawCharacterHand(ctx: CanvasRenderingContext2D, character: CharacterId, skin: CatSkin,
  style: ModelStyleId, accent: string, side: Side, pose: Pose, compact = false) {
  if (isCustomCharacterId(character)) return;
  const human = character === "whale" || isAnimeGirl(character);
  const milk = isMilkFamilyCharacter(character);
  const claw = character === "lobster";
  const dragon = character === "milk-dragon";
  const bun = character === "doubao";
  const ginger = character === "overtime-cat";
  const cyber = character === "cyber-cat";
  const toes = ginger || cyber || character === "nai-mao" || character === "nai-gou";
  const cel = style === "live2d-cel", vinyl = style === "figurine-3d";
  const ink = cel ? "#1c2336" : claw ? "#9e2f1e" : dragon ? "#9c6b1c" : bun ? "#bda68e" : milk ? "#6b5322" : human ? "#493342" : "#262338";
  const paw = human ? skin.muzzle : bun ? "#fff6ea" : ginger ? "#fff8f0" : skin.fur;
  const sleeve = human ? skin.shade : cyber ? "#1c273d" : ginger ? "#f2a34f" : paw;
  const sleeved = human || cyber;
  const trim = character === "whale" ? "#fffaf3" : cyber ? accent : skin.innerEar;
  const { x, y } = pose;
  const left = side === -1;
  const elbowX = compact ? x + side * 2 : left ? 111 : x > 210 ? 203 : 156;
  const elbowY = compact ? y - 12 : left ? 176.5 : 179;
  const rx = compact ? (human ? 9.5 : milk ? 11.5 : 12) : human ? 7.8 : milk ? 9.4 : 9.8;
  const ry = compact ? (human ? 7 : milk ? 8 : 9) : Math.min(human ? 5.2 : 6, y - 183);
  const feather = !compact && left;
  ctx.save();
  ctx.filter = paletteFilterForSkin(character, skin);
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  if (style === "hd-pixel") {
    const snap = (v: number) => Math.round(v / 2) * 2;
    const px = snap(x), py = snap(y);
    const block = (a: number, b: number, w: number, h: number, color: string) => {
      // Keep whole two-pixel cells outside the laptop, including at odd edges.
      if (!compact && !left && b < 191 && a + w > 145 && a < 217) {
        if (a < 144) w = 144 - a;
        else if (a + w > 218) { w = a + w - 218; a = 218; }
        else return;
      }
      ctx.fillStyle = color; ctx.fillRect(a, b, w, h);
    };
    const start = compact ? snap(elbowY) : left ? 178 : 180;
    const end = py - 4;
    const arm = () => {
      for (let row = start; row <= end; row += 2) {
        const progress = (row - start) / (end - start);
        const center = snap(elbowX + (px - elbowX) * progress * (2 - progress));
        block(center - 6, row, 12, 2, feather && row === start ? sleeve : ink);
        block(center - 4, row, 8, 2, sleeved && row === end ? trim : sleeve);
      }
    };
    if (!sleeved) arm();
    if (pose.trail) for (const offset of [4, 8]) {
      const top = Math.max(184, py - offset);
      block(px - 10, top, 4, 2, "#ffffff66"); block(px + 6, top, 4, 2, "#ffffff66");
    }
    const radius = human ? 8 : 10;
    for (let i = sleeved ? -3 : -2; i <= 3; i++) {
      const half = radius - Math.max(0, Math.abs(i) - 1) * 2;
      block(px - half, py + i * 2, half * 2, 2, ink);
      if (Math.abs(i) < 3) block(px - half + 2, py + i * 2, half * 2 - 4, 2, ginger && i < 0 ? sleeve : paw);
    }
    if (sleeved) arm();
    block(px - 4, py - 2, 4, 2, milk ? skin.muzzle : "#ffefcf");
    if (claw) {
      block(px - 2, py, 2, 6, ink); block(px, py + 4, 2, 4, ink);
    } else if (human || toes || dragon) {
      for (const offset of [-4, 2]) block(px + offset, py + 4, 2, 2, ink);
    } else block(px + 2, py + 2, 2, 2, "#bb8154");
    ctx.restore(); return;
  }

  if (!compact && !left) {
    ctx.beginPath();
    ctx.rect(0, 175, 300, 52);
    ctx.rect(147, 150, 68, 38.5);
    ctx.rect(145, 188.5, 72, 2.5);
    ctx.clip("evenodd");
  }
  const oval = (a: number, b: number, w: number, h: number, color: string) => {
    ctx.beginPath(); ctx.ellipse(a, b, w, h, 0, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  };
  const stroke = (color: string, width: number) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
  };
  const cuffY = y - ry + 2.2;
  const wrist = compact ? 6.5 : 5.6;
  // Open paths fill implicitly across the elbow but never ink that edge.
  const trace = (part: "hand" | "sleeve" | "bare", outline = false) => {
    const arm = part !== "hand";
    const top = outline && feather ? 179.8 : elbowY;
    const join = part === "hand" ? y - ry - 2 : cuffY - 0.8;
    const half = part === "hand" ? wrist - 2 : wrist;
    const bendX = elbowX + (x - elbowX) * 0.78;
    const bendY = ((feather ? 179.8 : elbowY) + join) / 2;
    ctx.beginPath();
    if (arm) {
      ctx.moveTo(elbowX - 6, top);
      if (feather && !outline) ctx.lineTo(elbowX - 6, 179.8);
      ctx.quadraticCurveTo(bendX - 6, bendY, x - half, join);
    } else ctx.moveTo(x - half, join);
    if (part === "sleeve") {
      ctx.quadraticCurveTo(x, cuffY + 1.2, x + half, join);
    } else {
      const bottom = y + ry;
      ctx.bezierCurveTo(x - half, y - ry * 0.6, x - rx, y - ry * 0.6, x - rx, y);
      if (claw) {
        ctx.quadraticCurveTo(x - rx, bottom, x - 2.5, bottom);
        ctx.lineTo(x, y); ctx.lineTo(x + 2.5, bottom);
        ctx.quadraticCurveTo(x + rx, bottom, x + rx, y);
      } else {
        ctx.bezierCurveTo(x - rx, y + ry * 0.78, x - rx * 0.6, bottom, x, bottom);
        ctx.bezierCurveTo(x + rx * 0.6, bottom, x + rx, y + ry * 0.78, x + rx, y);
      }
      ctx.bezierCurveTo(x + rx, y - ry * 0.6, x + half, y - ry * 0.6, x + half, join);
    }
    if (arm) {
      ctx.quadraticCurveTo(bendX + 6, bendY, elbowX + 6, feather ? 179.8 : top);
      if (feather && !outline) ctx.lineTo(elbowX + 6, top);
    }
  };
  const surface = (part: Parameters<typeof trace>[0]) => {
    const color = part === "hand" ? paw : sleeve;
    const fade = feather && part !== "hand";
    const b = part === "sleeve" ? cuffY - 4 : y;
    trace(part);
    if (fade) {
      const blend = ctx.createLinearGradient(0, elbowY, 0, 180.5);
      blend.addColorStop(0, color + "00");
      blend.addColorStop(0.825, color);
      blend.addColorStop(1, color);
      ctx.fillStyle = blend;
    } else ctx.fillStyle = color;
    ctx.fill();
    ctx.save(); ctx.clip();
    if (ginger) {
      const tip = ctx.createLinearGradient(x, y - 2, x, y + 1);
      tip.addColorStop(0, paw + "00"); tip.addColorStop(1, paw);
      ctx.fillStyle = tip; ctx.fill();
    }
    if (cel) {
      ctx.fillStyle = "#37214b2c";
      ctx.beginPath(); ctx.moveTo(x - rx, b + 1); ctx.lineTo(x + 1, b + 2);
      ctx.lineTo(x + rx, b - 2); ctx.lineTo(x + rx, b + rx); ctx.lineTo(x - rx, b + rx); ctx.fill();
      oval(x - 2.8, b - 0.8, 1.25, 0.75, "#ffffffcc");
    } else {
      const gradient = vinyl ? ctx.createRadialGradient(x - 2.5, b - 2, 0, x, b, rx)
        : ctx.createLinearGradient(x, b - 8, x, b + 5);
      if (vinyl) {
        gradient.addColorStop(0, "#ffffffda");
        gradient.addColorStop(0.48, "#ffffff00");
        gradient.addColorStop(0.85, "#32153542");
        gradient.addColorStop(1, fade ? "#32153500" : "#32153542");
      } else {
        gradient.addColorStop(0, "#ffe4bf00");
        gradient.addColorStop(0.32, "#ffe4bf55");
        gradient.addColorStop(0.64, "#ffffff00");
        gradient.addColorStop(1, "#32153542");
      }
      ctx.fillStyle = gradient; ctx.fill();
    }
    ctx.restore();
    trace(part, true);
    if (fade) ctx.lineCap = "butt";
    stroke(ink, cel ? 1.45 : vinyl ? 0.7 : 1.2);
    ctx.lineCap = "round";
  };
  if (vinyl) oval(x, y + ry - 0.8, rx + 0.8, 3, "#090e1c45");
  if (sleeved) {
    surface("hand");
    const band = (offset: number, color: string, width: number) => {
      ctx.beginPath(); ctx.moveTo(x - wrist + 1, cuffY + offset - 0.8);
      ctx.quadraticCurveTo(x, cuffY + offset + 1.2, x + wrist - 1, cuffY + offset - 0.8);
      stroke(color, width);
    };
    band(1, "#14182838", 1.5);
    surface("sleeve");
    if (cyber) { ctx.save(); ctx.shadowColor = accent; ctx.shadowBlur = 3; }
    band(-1.6, trim, 1.6);
    if (cyber) ctx.restore();
    if (character === "whale") for (const dx of [-3.5, 0, 3.5]) oval(x + dx, cuffY - 1, 1.8, 1.3, trim);
  } else surface("bare");
  if (human) oval(x, y + 0.8, 5, 1.8, "#fa899445");
  if (human || claw) {
    ctx.beginPath(); ctx.moveTo(x - side * (rx - 1), y + 0.8);
    ctx.quadraticCurveTo(x - side * (rx - 3.5), y - 1.8, x - side * (rx - 4.2), y + 1.8);
    stroke(claw ? "#ffd0af" : "#c98e88", claw ? 1.6 : 0.9);
  }
  if (milk || dragon) oval(x - 3.5, y - 2, 3.8, 1.8, skin.muzzle);
  if (cyber) oval(x - 2.6, y - 1.5, 3.2, 1.4, "#86a2d855");
  if (human || toes || dragon || bun) {
    for (const dx of dragon ? [-4.2, 0, 4.2] : bun ? [1.8] : [-2.6, 2.6]) {
      ctx.beginPath(); ctx.moveTo(x + dx, y + ry - 0.8);
      ctx.quadraticCurveTo(x + dx - 0.8, y + ry - 2.6, x + dx + 0.4, y + ry - 3);
      stroke(human ? "#c98e88" : ink, 1);
    }
  }
  if (pose.trail) for (const distance of [4, 7.5]) {
    const top = Math.max(183, y - distance);
    ctx.beginPath(); ctx.moveTo(x - rx - 1, top + 2);
    ctx.quadraticCurveTo(x, top, x + rx + 1, top + 2);
    stroke(distance === 4 ? "#ffffff65" : "#ffffff38", 1.2);
  }
  ctx.restore();
}
