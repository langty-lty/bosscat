import { drawDeskOrnaments, type DeskDecorState } from "./deskDecor";
import type { AgentSession, CharacterId, DockMode, ModelStyleId } from "../types/agent";
import { isMilkFamilyCharacter } from "../types/agent";
import { waitingText, type Language } from "../i18n";
import type { CatSkin } from "./skins";
import { getProviderTheme } from "./skins";
import { ALERT_RECT, drawCat, drawBanterBubble, drawPetHearts, uprightCanvasText, type CatAnimation } from "./drawCat";
import { canvasShapes } from "./canvasShapes";
import { isAnimeGirl } from "./animeGirls";
import { isCustomCharacterId } from "./customCharacters";
import { drawMechanicalKeyboard, getDeskTheme, type DeskThemeId } from "./deskThemes";

export function dockAlertRect(dock: DockMode) {
  if (dock === "top") return { x: 18, y: 120, width: 220, height: 32 };
  if (dock === "left" || dock === "right") return { x: 8, y: 174, width: 146, height: 32 };
  return dock === "bottom" ? { ...ALERT_RECT, y: ALERT_RECT.y + 22 } : ALERT_RECT;
}

export function drawDocked(ctx: CanvasRenderingContext2D, dock: DockMode, session: AgentSession, skin: CatSkin, time: number, animation: CatAnimation, reducedMotion: boolean, language: Language, character: CharacterId, pettedUntil = 0, banterText?: string, flip = false, decor?: DeskDecorState, deskTheme: DeskThemeId = "cyber-neon", stalled = false, modelStyle: ModelStyleId = "gacha-chibi") {
  if (dock === "free" || dock === "bottom") {
    ctx.save();
    if (dock === "bottom") ctx.translate(0, 22);
    drawCat(ctx, session, skin, time, animation, reducedMotion, language, character, false, pettedUntil, banterText, flip, decor, deskTheme, stalled, modelStyle);
    ctx.restore(); return;
  }
  const t = reducedMotion ? 0 : time;
  const state = session.state;
  const side = dock === "left" || dock === "right";
  const original = ctx;
  // Side poses already face inward. Reflect only the horizontal top pose.
  if (flip && !side) { ctx.save(); ctx.translate(256, 0); ctx.scale(-1, 1); ctx = uprightCanvasText(ctx); }
  const typing = state === "coding" || state === "tool";
  const accent = getProviderTheme(session.provider).color;
  const theme = getDeskTheme(deskTheme);
  const { oval, curve, shape } = canvasShapes(ctx, "#26334d");
  const round = (x: number, y: number, w: number, h: number, color: string, radius = 4) => {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, radius); ctx.fillStyle = color; ctx.fill();
  };
  const label = (value: string, x: number, y: number, color: string, size: number, width?: number) => {
    ctx.fillStyle = color; ctx.font = `600 ${size}px "Segoe UI", "Microsoft YaHei", sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(value, x, y, width);
  };
  ctx.save();
  const inward = (y: number) => side ? 160 - y : y;
  if (dock === "right") { ctx.translate(62, 100); ctx.rotate(-Math.PI / 2); ctx.translate(-128, 0); }
  if (dock === "left") { ctx.translate(100, 100); ctx.rotate(Math.PI / 2); ctx.translate(-128, 0); }
  ctx.save(); ctx.shadowColor = accent; ctx.shadowBlur = 12;
  const railStart = dock === "right" ? 12 : dock === "left" ? 28 : 0;
  round(railStart, side ? 93 : 0, side ? 216 : 256, 7, theme.desk.edge);
  round(railStart, side ? 93 : 5, side ? 216 : 256, 2, theme.id === "cyber-neon" ? accent : theme.desk.trim);
  ctx.restore();

  const peek = side && state === "waiting" ? 9 : state === "coding" ? 3 + Math.sin(t * 13) * 2 : 0;
  ctx.save(); ctx.translate(128, -10 + (side ? -peek : peek)); ctx.scale(0.66, 0.66); ctx.translate(-150, 0);
  // Crop the sprite above the keyboard rail; custom portraits retain their body renderer.
  ctx.beginPath(); ctx.roundRect(60, 12, 200, 145, [18, 18, 35, 35]); ctx.clip();
  ctx.translate(150, 100); ctx.rotate(state === "thinking" ? Math.sin(t * 1.2) * 0.035 : 0); ctx.translate(-150, -100);
  drawCat(ctx, session, skin, t, animation, reducedMotion, language, character, true, pettedUntil, undefined, false, undefined, deskTheme, stalled, modelStyle);
  ctx.restore();

  // The compact keyboard shares the same materials, sculpted keys and luxury rim.
  drawMechanicalKeyboard(ctx, theme, state, t, { x: side ? 48 : 70, y: side ? 72 : 94, width: side ? 160 : 116, height: side ? 22 : 24, compact: side ? "side" : "top", gold: decor?.goldKeyboard });
  if (stalled) {
    // Edge poses have no laptop; show its amber status on the keyboard's corner instead.
    ctx.save(); ctx.globalAlpha = 0.6 + Math.sin(t * 3) ** 2 * 0.4;
    round(side ? 198 : 175, side ? 73 : 95, 3, 1.5, "#ffc46b", 0.7); ctx.restore();
  }
  if (typing) {
    for (let i = 0; i < 5; i++) {
      const travel = (t * 35 + i * 9) % 20;
      label(state === "tool" ? "⌕" : "✦", 83 + i * 22, inward(119 + travel), accent, 7 + i % 3);
    }
  }
  for (const hand of [-1, 1]) {
    if (isCustomCharacterId(character)) continue;
    const tap = typing ? Math.sin(t * 39 + hand * 2) * 3 : Math.sin(t * 2);
    const x = 128 + hand * (side ? 64 : 30);
    const y = (side ? 79 : 98) + tap;
    ctx.save(); ctx.translate(x, y); ctx.rotate(hand * 0.14);
    if (character === "lobster") {
      shape("M0 12 C-18 12 -19 -6 -9 -18 L-3 -20 L-2 -3 L4 -19 Q17 -10 15 2 Q13 13 0 12 Z", skin.fur, "#9e2f1e");
      curve("M-10 1 Q-4 10 6 7", "#ffd0af", 1.5);
    } else if (isMilkFamilyCharacter(character)) {
      oval(0, 5, 11.5, 8, skin.fur);
      ctx.strokeStyle = "#6b5322"; ctx.lineWidth = 1.5; ctx.stroke();
      oval(-3.5, 3, 3.8, 1.8, skin.muzzle);
    } else {
      const human = character === "whale" || isAnimeGirl(character);
      if (human) {
        round(-12, -12, 24, 12, "#fffaf3");
        for (let i = 0; i < 5; i++) oval(-10 + i * 5, 0, 3, 3, "#fffaf3");
      }
      const paw = character === "milk-dragon" || character === "doubao" ? "#65503c" : human ? skin.muzzle : skin.fur;
      oval(0, 5, 12, 9, paw);
      curve("M-4 5 L-4 10 M3 5 L3 10", human ? "#ce9caa" : skin.shade, 1);
      if (!human) oval(0, 8, 5, 2.5, skin.muzzle);
    }
    ctx.restore();
  }
  if (state === "waiting") {
    ctx.save(); ctx.translate(side ? 188 : 195, side ? 30 : 84); ctx.rotate(Math.sin(t * 9) * 0.12);
    curve("M0 0 L0 44", "#ffe4e9", 2.5);
    shape("M1 15 L26 18 L20 28 L25 39 L1 36 Z", "#ff506e"); label("!", 12, 27, "#fff", 14); ctx.restore();
  }
  if (state === "idle") label("Zzz", 187, inward(96 + Math.sin(t) * 3), "#b4c7e6", 13);
  if (state === "thinking") for (let i = 0; i < 3; i++) {
    oval(182 + i * 11, inward(93 + ((t * 9 + i * 4) % 14)), 2 + i, 2 + i, accent + "99");
  }
  if (state === "error") for (let i = 0; i < 6; i++) {
    const drift = (t * 18 + i * 10) % 46;
    oval(95 + i * 12 + Math.sin(t + i) * 4, inward(104 + drift), 5 + drift / 10, 6 + drift / 12, `rgba(78,80,101,${0.65 - drift / 80})`);
  }
  if (state === "done") for (let i = 0; i < 22; i++) {
    const fall = (t * 30 + i * 13) % 60;
    ctx.save(); ctx.translate(50 + i * 7, inward(88 + fall)); ctx.rotate(t * 2 + i);
    round(-1, -2, 3, 5, [accent, "#ff9dc8", "#ffd780", "#85f1ca"][i % 4], 1); ctx.restore();
  }
  ctx.restore();
  if (decor) {
    ctx.save();
    // Compact edge poses retain the whole tiny ornament scene inside their canvas.
    ctx.translate(side ? 0 : 22, side ? 22 : -25); ctx.scale(side ? 0.53 : 0.7, side ? 0.53 : 0.7);
    drawDeskOrnaments(ctx, decor, t, accent);
    ctx.restore();
  }
  drawPetHearts(ctx, animation, side ? 81 : 128, side ? 96 : 55, 0.66);
  if (flip && !side) { ctx.restore(); ctx = original; }
  // Text and its matching DOM hit target stay upright on both side edges.
  if (state === "waiting") {
    const alert = dockAlertRect(dock);
    round(alert.x, alert.y, alert.width, alert.height, "#422439", 10);
    ctx.strokeStyle = "#ff819a"; ctx.lineWidth = 1; ctx.stroke();
    label(waitingText(session.waitingMessage, language), alert.x + alert.width / 2, alert.y + alert.height / 2, "#ffe2ea", side ? 10 : 12, alert.width - 12);
  } else if (banterText) drawBanterBubble(ctx, banterText, side ? { x: 8, y: 182, width: 146, height: 22 } : { x: 18, y: 120, width: 220, height: 22 });
}

// Custom PNG bodies share the same desk renderer and decor forwarding contract.
export const drawCustomCharacterDocked = drawDocked;
