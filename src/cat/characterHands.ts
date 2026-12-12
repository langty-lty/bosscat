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
    case "idle": return { x: left ? 114 : 146, y: (left ? 198 : 198.5) + Math.sin(t * 2) * 0.7 };
    case "coding": return {
      x: left ? 114 + Math.sin(t * 7) * 4.2 : 146 + Math.sin(t * 9) * 1.2,
      strike, y: (left ? 196.5 : 197) + strike * (2.8 + intensity * 2.5),
      trail: strike < -0.25 || Math.abs(strike) > 0.35,
    };
    case "tool": return left ? { x: 114, y: 197.5 + strike * 1.4 } : { x: mouseX, y: 204.5 };
    case "thinking": return left ? { x: 114, y: 198.5 } : { x: 146, y: 197.5 - Math.abs(Math.sin(t * 3.6)) * 3.5 };
    case "waiting": return left ? { x: 114, y: 198 - Math.abs(Math.sin(t * 6)) * 2.2 } : { x: 217, y: 191.5 + Math.sin(t * 9) * 2 };
    case "error": return { x: left ? 102 : 146, y: 198 - side * Math.sin(t * 30) * 2 };
    // Petting adds a second bounce to the head only.
    case "done": return { x: left ? 114 : 146, y: 193.5 + Math.max(-13, bounce) * 0.38 };
  }
}

type Pose = { x: number; y: number; trail?: boolean; strike?: number };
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
  const bell = character === "gpt-girl" || character === "whale" || character === "qwen-girl" || character === "gemini-girl";
  const frill = !compact && (bell || character === "claude-girl");
  const fabricInk = character === "gpt-girl" ? "#6a5f86" : character === "claude-girl" ? "#7a533c"
    : character === "qwen-girl" ? "#3a5f94" : character === "ernie-girl" ? "#486485" : "#1c2338";
  const ink = human ? "#845a66" : cel ? "#1c2336" : claw ? "#9e2f1e" : dragon ? "#9c6b1c" : bun ? "#bda68e" : milk ? "#6b5322" : "#262338";
  const paw = human ? skin.muzzle : bun ? "#fff6ea" : ginger ? "#fff8f0" : skin.fur;
  const sleeve = human ? skin.shade : cyber ? "#1c273d" : ginger ? "#f2a34f" : paw;
  const sleeved = human || cyber;
  const trim = character === "whale" ? "#fffaf3" : cyber ? accent : skin.innerEar;
  const { x, y } = pose;
  const left = side === -1;
  const elbowX = compact ? x + side * 2 : left ? 107.5 : x > 210 ? 203 : 162;
  const elbowY = compact ? y - 12 : left ? 178 : 180;
  const rx = compact ? (human ? 9.5 : milk ? 11.5 : 12) : sleeved ? 5.3 : claw ? 7 : milk ? 6.6 : 6.8;
  const ry = compact ? (human ? 7 : milk ? 8 : 9) : sleeved ? 3.7 : claw ? 4.8 : 4.6;
  const feather = !compact && left;
  ctx.save();
  ctx.filter = paletteFilterForSkin(character, skin);
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  if (style === "hd-pixel") {
    const snap = (v: number) => Math.round(v / 2) * 2;
    const px = snap(x), py = snap(y);
    const block = (a: number, b: number, w: number, h: number, color: string) => {
      // Keep whole two-pixel cells outside the laptop, including at odd edges.
      const lip = b + h > 186;
      const near = lip ? 152 : 154, far = lip ? 220 : 218;
      if (!compact && !left && b < 189 && b + h > 147.5 && a + w > near && a < far) {
        if (a < near) w = near - a;
        else if (a + w > far) { w = a + w - far; a = far; }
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
        const bare = compact && bell && row > start + 4;
        const half = bare || (compact && sleeved && progress > 0.6) ? 4 : 6;
        const edge = sleeved && !bare ? fabricInk : ink;
        block(center - half, row, half * 2, 2, feather && row === start ? sleeve : edge);
        const band = sleeved && (row === end || (compact && bell && row === start + 4));
        block(center - half + 2, row, half * 2 - 4, 2, band ? trim : bare ? paw : sleeve);
      }
    };
    if (!sleeved) arm();
    if (pose.trail) for (const offset of [4, 8]) {
      const top = Math.max(184, py - offset);
      block(px - 10, top, 4, 2, "#ffffff66"); block(px + 6, top, 4, 2, "#ffffff66");
    }
    const radius = compact ? (human ? 8 : 10) : human ? 6 : 7;
    for (let i = sleeved ? -3 : -2; i <= 3; i++) {
      const half = radius - Math.max(0, Math.abs(i) - 1) * 2;
      block(px - half, py + i * 2, half * 2, 2, ink);
      if (Math.abs(i) < 3) block(px - half + 2, py + i * 2, half * 2 - 4, 2, ginger && i < 0 ? sleeve : paw);
    }
    if (sleeved) arm();
    block(px - 4, py - 2, 4, 2, milk ? skin.muzzle : "#ffefcf");
    if (claw) {
      block(px - 2, py, 2, 6, ink); block(px, py + 4, 2, 4, ink);
    } else if (human) {
      block(px - side * radius - 2, py, 4, 2, ink);
      block(px - side * (radius - 2) - 2, py, 4, 2, paw);
    } else if (toes || dragon) {
      for (const offset of dragon ? [-6, -2, 2] : [-4, 2]) block(px + offset, py + 2, 2, 2, dragon ? "#bd893d" : "#b98b82");
    } else block(px + 2, py + 2, 2, 2, "#bb8154");
    ctx.restore(); return;
  }

  if (!compact && !left) {
    ctx.beginPath();
    ctx.rect(0, 175, 300, 52);
    ctx.rect(155, 147.5, 62, 38.5);
    ctx.rect(153, 186, 66, 2.5);
    ctx.clip("evenodd");
  }
  const oval = (a: number, b: number, w: number, h: number, color: string) => {
    ctx.beginPath(); ctx.ellipse(a, b, w, h, 0, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  };
  const stroke = (color: string, width: number) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
  };
  const cuffY = compact ? y - ry + 0.5 : y - 1.4;
  const cuffHalf = compact ? 4.8 : frill ? 6.8 : 6.2;
  const slope = side * (compact ? 0.28 : 0.1);
  const skinWidth = !compact ? 1 : cel ? 1.2 : vinyl ? 0.65 : 1.05;
  const strike = pose.strike ?? 0;
  const press = Math.max(0, strike);
  const tilt = side * ((human ? 0.14 : 0) + Math.max(0, -strike) * 0.13);
  // Transform only the palm so the elbow stays anchored to the painted sleeve.
  const palmTransform = () => {
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.scale(1 + press * 0.05, 1 - press * 0.05);
    ctx.translate(-x, -y);
  };
  // Open paths fill implicitly across the elbow but never ink that edge.
  const trace = (part: "hand" | "sleeve" | "bare", outline = false) => {
    const arm = part !== "hand";
    const top = outline && feather ? 179.8 : elbowY;
    const join = part === "hand" ? y - ry - 2 : compact ? cuffY - 0.8 : part === "bare" ? y - ry : cuffY;
    const half = part === "sleeve" ? cuffHalf : compact ? (arm ? 5.6 : 4) : rx * 0.88;
    const root = compact ? (sleeved ? 5.25 : 6) : sleeved ? 5.4 : 5.8;
    const angle = part === "sleeve" ? slope * half : 0;
    const bendX = elbowX + (x - elbowX) * 0.46;
    const bendY = ((feather ? 179.8 : elbowY) + join) / 2;
    ctx.beginPath();
    if (arm) {
      ctx.moveTo(elbowX - root, top);
      if (feather && !outline) ctx.lineTo(elbowX - root, 179.8);
      ctx.quadraticCurveTo(bendX - root, bendY, x - half, join - angle);
    } else ctx.moveTo(x - half, join);
    if (part === "sleeve") {
      if (frill) {
        const step = 2 * half / 3;
        for (let i = 0; i < 3; i++) {
          const dx = (i + 1) * step - half;
          ctx.quadraticCurveTo(x + dx - step / 2, join + slope * (dx - step / 2) + 1.8, x + dx, join + slope * dx);
        }
      } else ctx.quadraticCurveTo(x, cuffY + 1.2, x + half, join + angle);
    } else {
      if (part === "bare" && strike) { ctx.save(); palmTransform(); }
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
      if (part === "bare" && strike) ctx.restore();
    }
    if (arm) {
      ctx.quadraticCurveTo(bendX + root, bendY, elbowX + root, feather ? 179.8 : top);
      if (feather && !outline) ctx.lineTo(elbowX + root, top);
    }
  };
  const surface = (part: Parameters<typeof trace>[0]) => {
    const color = part === "hand" ? paw : sleeve;
    const fade = feather && part !== "hand";
    const b = part === "sleeve" ? Math.max(elbowY + 2, cuffY - 4) : y;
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
    if (part === "sleeve") stroke(fabricInk, 1.15);
    else stroke(ink, cel ? 1.45 : vinyl ? 0.7 : 1.2);
    ctx.lineCap = "round";
  };
  if (vinyl) oval(x, y + ry - 0.8, rx + 0.8, 3, "#090e1c45");
  if (sleeved) {
    ctx.save();
    if (!compact) ctx.translate(0, 0.8);
    palmTransform();
    if (human) {
      // Trace from the outer wrist around the knuckles to the inward thumb.
      const u = (n: number) => x + side * rx * n;
      const v = (n: number) => y + ry * n;
      const thumb = compact ? 0.72 : 0.78;
      ctx.beginPath();
      ctx.moveTo(u(0.34), v(-1.32));
      ctx.bezierCurveTo(u(0.42), v(-0.76), u(1), v(-0.8), u(1), y);
      ctx.bezierCurveTo(u(1), v(0.78), u(0.55), v(1), x, v(1));
      ctx.bezierCurveTo(u(-0.42), v(1), u(-0.62), v(0.79), u(-thumb), v(0.54));
      ctx.bezierCurveTo(u(-1.13), v(0.52), u(-1.02), v(-0.32), u(-thumb), v(-0.46));
      ctx.quadraticCurveTo(u(-0.36), v(-0.65), u(-0.34), v(-1.32));
      ctx.fillStyle = paw; ctx.fill();
      const blush = ctx.createLinearGradient(x, y - ry, x, y + ry);
      blush.addColorStop(0, "#ffeae0"); blush.addColorStop(1, "#f6cbc2");
      ctx.fillStyle = blush; ctx.fill();
      stroke(ink, skinWidth);
      if (compact) oval(x - 2.4, y - 1, 1.15, 0.7, "#ffffffcc");
      else oval(x - 1.6, y + 0.25, 0.85, 0.5, "#ffffffcc");
    } else surface("hand");
    ctx.restore();

    const band = (half: number, offset: number, color: string, width: number) => {
      ctx.beginPath(); ctx.moveTo(x - half, cuffY + offset - slope * half);
      ctx.quadraticCurveTo(x, cuffY + offset + 1.6, x + half, cuffY + offset + slope * half);
      stroke(color, width);
    };
    if (compact && bell) {
      const cx = elbowX;
      const cy = elbowY + 2;
      const mid = (cx + x) / 2;
      ctx.beginPath(); ctx.moveTo(cx - 3.6, cy);
      ctx.quadraticCurveTo(mid - 3.6, cy + 3, x - 2.6, cuffY - slope * 2.6);
      ctx.lineTo(x + 2.6, cuffY + slope * 2.6);
      ctx.quadraticCurveTo(mid + 3.6, cy + 3, cx + 3.6, cy);
      ctx.fillStyle = paw; ctx.fill(); stroke(ink, skinWidth);
      band(2.65, 0, trim, 1.25);

      // Scalloped bell hem overlaps the forearm, leaving the shoulder edge open.
      const cap = (top: number) => {
        ctx.beginPath(); ctx.moveTo(elbowX - 5.25, top);
        ctx.quadraticCurveTo(cx - 6, cy, cx - 6.6, cy + 1);
        for (const dx of [-6.6, -2.2, 2.2]) {
          ctx.quadraticCurveTo(cx + dx + 2.2, cy + 4, cx + dx + 4.4, cy + 1);
        }
        ctx.quadraticCurveTo(cx + 6, cy, elbowX + 5.25, top);
      };
      cap(elbowY);
      ctx.fillStyle = sleeve;
      ctx.fill(); cap(elbowY); stroke(fabricInk, 1.15);
      ctx.beginPath(); ctx.moveTo(cx - 5.2, cy);
      ctx.quadraticCurveTo(cx, cy + 2.2, cx + 5.2, cy); stroke(trim, 1.25);
    } else {
      band(cuffHalf - 0.6, compact ? 0.8 : 0.6, "#14182838", 1.5);
      surface("sleeve");
      if (cyber) { ctx.save(); ctx.shadowColor = accent; ctx.shadowBlur = 3; }
      band(cuffHalf - 0.6, -1.8, trim, 1.6);
      if (cyber) ctx.restore();
    }
  } else surface("bare");
  if (claw) {
    ctx.beginPath(); ctx.moveTo(x - side * (rx - 1), y + 0.8);
    ctx.quadraticCurveTo(x - side * (rx - 3.5), y - 1.8, x - side * (rx - 4.2), y + 1.8);
    stroke("#ffd0af", 1.6);
  }
  if (milk || dragon) oval(x - (compact ? 3.5 : 2.5), y - 2, compact ? 3.8 : 2.6, 1.8, skin.muzzle);
  if (cyber) oval(x - (compact ? 2.6 : 1.6), y - (compact ? 1.5 : 0), compact ? 3.2 : 2, 1.4, "#86a2d855");
  if (toes || dragon) {
    for (const dx of dragon ? [-4.2, 0, 4.2] : [-2.6, 2.6]) {
      oval(x + dx, y + ry - 2.1, 0.85, 0.65, dragon ? "#bd893dac" : cyber ? "#8194b9ad" : "#b98b82ad");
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
