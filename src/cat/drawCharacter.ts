import type { AgentState, CharacterId } from "../types/agent";
import type { Language } from "../i18n";
import type { CatSkin } from "./skins";
import { drawCreatureBody } from "./drawCreature";
import { drawLobster } from "./drawLobster";
import { drawDoubao } from "./drawDoubao";
import { drawAnimeGirl } from "./drawAnimeGirl";
import { isAnimeGirl } from "./animeGirls";
import { drawCustomCharacterBody, isCustomCharacterId } from "./customCharacters";

// All effects have fixed, small loop bounds; no offscreen images or per-frame asset loads.
export function drawCharacterBody(ctx: CanvasRenderingContext2D, character: CharacterId, skin: CatSkin, state: AgentState, t: number, bounce: number, language: Language, headOnly = false) {
  if (isCustomCharacterId(character)) { drawCustomCharacterBody(ctx, character, state, t, bounce, headOnly); return; }
  const ink = "#19283e";
  const typing = state === "coding";
  function oval(x: number, y: number, rx: number, ry: number, fill: string, outline = false) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
    if (outline) { ctx.lineWidth = 2.2; ctx.strokeStyle = ink; ctx.stroke(); }
  }
  function stroke(points: number[][], color: string, width = 2) {
    ctx.beginPath(); points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
  }
  function label(value: string, x: number, y: number, color: string, size: number) {
    ctx.font = `700 ${size}px "Segoe UI", "Microsoft YaHei", sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = color; ctx.fillText(value, x, y);
  }
  function drop(x: number, y: number, size: number, color: string) {
    ctx.beginPath(); ctx.moveTo(x, y - size * 2); ctx.bezierCurveTo(x - size * 2, y, x - size, y + size, x, y + size);
    ctx.bezierCurveTo(x + size, y + size, x + size * 2, y, x, y - size * 2); ctx.fillStyle = color; ctx.fill();
  }

  ctx.save(); ctx.translate(0, bounce);
  if (character === "overtime-cat") {
    // Cloth tails attach behind the head, clear of the face and the keyboard.
    for (let i = 0; i < 2; i++) {
      ctx.beginPath(); ctx.moveTo(202, 82 + i * 4);
      ctx.bezierCurveTo(224, 74 + Math.sin(t * (typing ? 23 : 4) + i) * 12, 226, 106, 247, 78 + Math.sin(t * (typing ? 27 : 3) + i) * 13);
      ctx.strokeStyle = i ? "#b8cadb" : "#fff6e9"; ctx.lineWidth = 7 - i; ctx.lineCap = "round"; ctx.stroke();
    }
    oval(124, 119, 12, 5, "#786789"); oval(177, 119, 12, 5, "#786789");
    if (state === "idle") {
      stroke([[115, 105], [132, 107]], skin.fur, 8); stroke([[168, 105], [185, 107]], skin.fur, 8);
    }
    if (typing) for (const x of [124, 177]) {
      oval(x, 108, 6, 7, "#b4f9ff"); oval(x + 1, 110, 2.5, 5, ink); oval(x - 2, 104, 1.5, 1.5, "#fff");
      stroke([[x - 8, 96], [x + 7, 99]], ink, 2.5);
    }
    ctx.save(); ctx.rotate(-0.025); ctx.beginPath(); ctx.roundRect(95, 78, 111, 16, 5); ctx.fillStyle = "#fff8ee"; ctx.fill();
    stroke([[100, 90], [201, 90]], "#ccd6e2", 1); label(language === "zh-CN" ? "冲" : "OT", 151, 86, "#e75762", 13); ctx.restore();
    ctx.save(); ctx.translate(150, 138); ctx.rotate(0.2);
    ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(5, 0); ctx.lineTo(9, 24); ctx.lineTo(0, 30); ctx.lineTo(-7, 23); ctx.closePath();
    ctx.fillStyle = "#f36e7c"; ctx.fill(); stroke([[-4, 4], [4, 4]], "#ad3c54", 2); ctx.restore();
    if (typing) for (let i = 0; i < 3; i++) {
      const progress = (t * 2 + i / 3) % 1;
      drop(206 + i * 9, 105 + progress * 34, 2.5, `rgba(132,225,255,${1 - progress})`);
    }
    if (state === "error") {
      const rise = (t * 17) % 40;
      ctx.save(); ctx.globalAlpha = 0.8 - rise / 70; ctx.translate(Math.sin(t * 2) * 8, -rise);
      ctx.beginPath(); ctx.moveTo(137, 65); ctx.bezierCurveTo(119, 34, 170, 29, 163, 54);
      ctx.bezierCurveTo(157, 72, 165, 74, 155, 69); ctx.lineTo(149, 76); ctx.lineTo(145, 67); ctx.closePath();
      ctx.fillStyle = "#c4efffc7"; ctx.fill(); label(language === "zh-CN" ? "魂" : "…", 146, 52, "#547798", 12); ctx.restore();
    }
    ctx.restore(); return;
  }

  if (character === "lobster") drawLobster(ctx, skin, state, t, headOnly);
  else if (character === "doubao") drawDoubao(ctx, skin, state, t, headOnly);
  else if (isAnimeGirl(character)) drawAnimeGirl(ctx, character, skin, state, t, headOnly);
  else drawCreatureBody(ctx, character === "whale", skin, state, t, headOnly);
  ctx.restore();
}

export function drawOvertimeDesk(ctx: CanvasRenderingContext2D, t: number) {
  // Warm light is laid over the desk, below the lamp and stacked cups.
  const light = ctx.createLinearGradient(64, 148, 126, 207);
  light.addColorStop(0, "#ffc96f55"); light.addColorStop(1, "#ffc96f00");
  ctx.beginPath(); ctx.moveTo(64, 148); ctx.lineTo(183, 207); ctx.lineTo(65, 210); ctx.closePath(); ctx.fillStyle = light; ctx.fill();
  ctx.lineCap = "round"; ctx.lineWidth = 4; ctx.strokeStyle = "#b89e79";
  ctx.beginPath(); ctx.moveTo(49, 194); ctx.lineTo(46, 164); ctx.lineTo(61, 146); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(49, 196, 16, 4, 0, 0, Math.PI * 2); ctx.fillStyle = "#daa55f"; ctx.fill();
  ctx.beginPath(); ctx.moveTo(53, 139); ctx.quadraticCurveTo(75, 134, 78, 152); ctx.lineTo(53, 151); ctx.closePath(); ctx.fillStyle = "#ffd38a"; ctx.fill();
  ctx.beginPath(); ctx.ellipse(65, 151, 12, 3, 0, 0, Math.PI * 2); ctx.fillStyle = "#fff0ba"; ctx.fill();
  for (let i = 0; i < 3; i++) {
    const x = 237 + (i % 2 ? 2 : -1); const y = 192 - i * 16;
    ctx.beginPath(); ctx.ellipse(x + 10, y - 5, 6, 5, 0, 0, Math.PI * 2); ctx.strokeStyle = "#ded7df"; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.roundRect(x - 10, y - 13, 21, 17, 4); ctx.fillStyle = i % 2 ? "#ffd2b4" : "#f3eadf"; ctx.fill();
    ctx.beginPath(); ctx.ellipse(x, y - 13, 10, 3, 0, 0, Math.PI * 2); ctx.fillStyle = "#715458"; ctx.fill();
    ctx.fillStyle = "#cc8790"; ctx.fillRect(x - 3, y - 6, 6, 2);
  }
  for (let i = 0; i < 3; i++) {
    const rise = (t * 14 + i * 9) % 28;
    ctx.save(); ctx.globalAlpha = (1 - rise / 28) * 0.6;
    ctx.beginPath(); ctx.moveTo(234 + i * 3, 144 - rise); ctx.bezierCurveTo(244, 140 - rise, 228, 134 - rise, 238 + Math.sin(t + i) * 5, 128 - rise);
    ctx.strokeStyle = "#fff3e5"; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
  }
}
