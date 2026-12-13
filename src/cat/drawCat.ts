import { armStrokePhase, computePortraitRig, drawArticulatedPortraitMesh, getBakedIdlePortrait, inwardArmTuck, keyTravel } from "./portraitMesh";
import { deskHandPose, drawCharacterHand, characterHandRig, visibleHandSides } from "./characterHands";
import { drawDeskOrnaments, type DeskDecorState } from "./deskDecor";
import { translations, waitingText, type Language } from "../i18n";
import type { AgentSession, CharacterId, ModelStyleId } from "../types/agent";
import { clampIntensity } from "../types/agent";
import type { CatSkin } from "./skins";
import { getProviderTheme } from "./skins";
import { drawCustomCharacterBody, isCustomCharacterId } from "./customCharacters";
import { getLoadedModelSprite, getPreparedModelSprite, paletteFilterForSkin } from "./modelSprites";
import { drawLaptopEmblem, drawMechanicalKeyboard, getDeskTheme, type DeskThemeId } from "./deskThemes";

export function portraitAnchorY(character: CharacterId): number {
  switch (character) {
    case "milk-dragon": return 214;
    case "nai-cha": return 211;
    case "qwen-girl": return 209;
    case "doubao": return 207;
    default: return 204;
  }
}

export const CAT_WIDTH = 300;
export const CAT_HEIGHT = 280;
export const ALERT_RECT = { x: 28, y: 4, width: 244, height: 36 };
export interface Particle { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; size: number; color: string; text?: string; kind: "chip" | "smoke" | "spark" | "confetti" | "heart" }
export interface CatAnimation { particles: Particle[]; lastSpawn: number; state: AgentSession["state"]; enteredAt: number; lastPet?: number }

export function updateParticles(animation: CatAnimation, session: AgentSession, now: number, dt: number, pettedUntil = 0) {
  const changed = animation.state !== session.state;
  if (changed) { animation.state = session.state; animation.enteredAt = now; animation.lastSpawn = -1; animation.particles = animation.particles.filter((p) => p.kind === "heart"); }
  const state = session.state;
  const intensity = clampIntensity(session.intensity);
  const palette = ["#63ddff", "#ff9dc8", "#ffd780", "#ad99ff", "#85f1ca"];
  const spawn = (kind: Particle["kind"], text?: string) => {
    if (animation.particles.length >= 65) return;
    if (kind === "chip" && animation.particles.filter((p) => p.kind === "chip").length >= 2) return;
    const life = kind === "confetti" ? 2.3 : kind === "chip" ? 2 : 1.1;
    animation.particles.push({ kind, text, x: kind === "confetti" ? 150 : kind === "chip" ? 174 + Math.random() * 52 : 112 + Math.random() * 72,
      y: kind === "confetti" ? 90 : kind === "chip" ? (state === "idle" ? 84 : 142) : 188,
      vx: (Math.random() - 0.5) * (kind === "confetti" ? 160 : 35),
      vy: kind === "confetti" ? -70 - Math.random() * 70 : -24 - Math.random() * 38,
      life, maxLife: life, size: kind === "smoke" ? 10 + Math.random() * 10 : 2 + Math.random() * 3,
      color: state === "error" ? "#6e718c" : palette[Math.floor(Math.random() * palette.length)] });
  };
  if (changed && state === "done") for (let i = 0; i < 42; i++) spawn("confetti");
  if (pettedUntil > Date.now() && pettedUntil !== animation.lastPet) {
    animation.lastPet = pettedUntil;
    for (let i = 0; i < 14; i++) {
      if (animation.particles.length >= 65) animation.particles.shift();
      animation.particles.push({ kind: "heart", x: 115 + Math.random() * 70, y: 100 + Math.random() * 20,
        vx: (Math.random() - 0.5) * 35, vy: -30 - Math.random() * 15, life: 1.8, maxLife: 1.8,
        size: 10 + Math.random() * 5, color: i % 3 ? "#ff9dc8" : "#ffd780" });
    }
  }
  const interval = state === "coding" ? 0.12 - intensity * 0.065 : state === "error" ? 0.1 : 1.5;
  if (now - animation.lastSpawn >= interval) {
    animation.lastSpawn = now;
    if (state === "coding") {
      spawn("spark");
      if (Math.random() < 0.22) spawn("chip", ["+64 tok", "lib.rs", "git diff", "+128 tok"][Math.floor(Math.random() * 4)]);
      if (intensity > 0.65 && Math.random() < 0.4) spawn("smoke");
    }
    if (state === "error") { spawn("smoke"); if (Math.random() < 0.2) spawn("chip", "✕ Failed"); }
    if (state === "idle") spawn("chip", "Zzz");
    if (state === "waiting") spawn("chip", "!");
  }
  for (let i = animation.particles.length - 1; i >= 0; i--) {
    const p = animation.particles[i];
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.kind === "confetti") p.vy += 90 * dt;
    if (p.life <= 0) animation.particles.splice(i, 1);
  }
}

export function drawBanterBubble(ctx: CanvasRenderingContext2D, value: string, rect: { x: number; y: number; width: number; height: number }) {
  ctx.save();
  ctx.beginPath(); ctx.roundRect(rect.x, rect.y + 1.5, rect.width, rect.height, rect.height / 2);
  ctx.fillStyle = "#080c2030"; ctx.fill();
  ctx.beginPath(); ctx.roundRect(rect.x, rect.y, rect.width, rect.height, rect.height / 2);
  ctx.fillStyle = "#172036f5"; ctx.fill();
  ctx.strokeStyle = "#788bb7"; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = "#f4f7ff"; ctx.font = `600 ${rect.width < 160 ? 10 : 11}px "Segoe UI", "Microsoft YaHei", sans-serif`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(value, rect.x + rect.width / 2, rect.y + rect.height / 2, rect.width - 16); ctx.restore();
}

export function drawPetHearts(ctx: CanvasRenderingContext2D, animation: CatAnimation, x = 150, y = 100, scale = 1) {
  ctx.save(); ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const p of animation.particles) if (p.kind === "heart") {
    ctx.globalAlpha = Math.min(1, p.life * 2, (p.maxLife - p.life) * 10);
    ctx.fillStyle = p.color; ctx.font = `${p.size * scale}px "Segoe UI", sans-serif`;
    ctx.fillText("♥", x + (p.x - 150) * scale, y + (p.y - 100) * scale);
  }
  ctx.restore();
}

/** Keep glyphs readable at their mirrored anchor, including text in character renderers. */
export function uprightCanvasText(ctx: CanvasRenderingContext2D): CanvasRenderingContext2D {
  return new Proxy(ctx, {
    get(target, key) {
      if (key === "fillText" || key === "strokeText") return (value: string, x: number, y: number, maxWidth?: number) => {
        target.save(); target.translate(x, y); target.scale(-1, 1);
        // Swapping alignment preserves the text's occupied area after reflection.
        if (target.textAlign === "left") target.textAlign = "right";
        else if (target.textAlign === "right") target.textAlign = "left";
        target[key](value, 0, 0, maxWidth); target.restore();
      };
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
    set(target, key, value) { return Reflect.set(target, key, value, target); },
  });
}

export function drawCat(ctx: CanvasRenderingContext2D, session: AgentSession, skin: CatSkin, time: number, animation: CatAnimation, reducedMotion: boolean, language: Language = "en", character: CharacterId = "cyber-cat", headOnly = false, pettedUntil = 0, banterText?: string, flip = false, decor?: DeskDecorState, deskTheme: DeskThemeId = "cyber-neon", stalled = false, modelStyle: ModelStyleId = "gacha-chibi") {
  const original = ctx;
  if (flip) { ctx.save(); ctx.translate(CAT_WIDTH, 0); ctx.scale(-1, 1); ctx = uprightCanvasText(ctx); }
  const state = session.state;
  const t = reducedMotion ? 0 : time;
  const intensity = clampIntensity(session.intensity);
  const accent = getProviderTheme(session.provider).color;
  const theme = getDeskTheme(deskTheme);
  const deskSurface = theme.useSkinDesk ? skin.desk : theme.desk.surface;
  const workstationAccent = theme.id === "cyber-neon" ? accent : theme.laptop.emblem;
  const typing = state === "coding";
  const danger = state === "waiting" || state === "error";
  const phase = armStrokePhase(t, intensity);
  const petted = pettedUntil > Date.now();
  const bounce = (headOnly ? 0 : state === "done" ? -Math.abs(Math.sin(t * 5.4)) * 13 : state === "waiting" ? -Math.abs(Math.sin(t * 6)) * 7 : Math.sin(t * 2) * (character === "overtime-cat" && state === "idle" ? 4 : 1.5)) - (petted ? 2 + Math.abs(Math.sin(t * 8)) * 4 : 0);
  const shake = headOnly ? 0 : state === "error" ? Math.sin(t * 35) * 1.3 : 0;

  function ellipse(x: number, y: number, rx: number, ry: number, fill: string, stroke?: string) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
  }
  function line(points: number[][], color: string, width = 2) {
    ctx.beginPath(); points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke();
  }
  function shape(points: number[][], fill: string, stroke?: string) {
    ctx.beginPath(); points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
  }
  function rect(x: number, y: number, w: number, h: number, r: number, fill: string, stroke?: string) {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
  }
  function text(value: string, x: number, y: number, color: string, size = 11, maxWidth?: number) {
    ctx.font = `600 ${size}px "Segoe UI", sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = color; ctx.fillText(value, x, y, maxWidth);
  }
  function glow(x: number, y: number, rx: number, ry: number, color: string) {
    ctx.save(); ctx.translate(x, y); ctx.scale(rx, ry);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, color); gradient.addColorStop(1, "transparent");
    ctx.fillStyle = gradient; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
  }

  ctx.save(); ctx.translate(shake, 0);
  if (!headOnly) {
    glow(150, 230, 139, 40, "#080c204f");
    glow(150, 155, 118, 108, danger ? `rgba(255,85,110,${0.12 + Math.sin(t * 6) * 0.045})` : `${accent}18`);
    rect(104, 124, 92, 82, 26, "#151a30", "#41485c");
  }
  let bodySwayX = 0;
  if (isCustomCharacterId(character)) {
    drawCustomCharacterBody(ctx, character, petted ? "done" : state, t, bounce, headOnly);
    if (petted) {
      ellipse(119, 132 + bounce, 10, 4, "#ff8eb69c"); ellipse(181, 132 + bounce, 10, 4, "#ff8eb69c");
    }
    if (headOnly) { ctx.restore(); if (flip) ctx.restore(); return; }
  } else {
    const raw = getLoadedModelSprite(modelStyle, character);
    const image = raw && t > 0 ? getPreparedModelSprite(modelStyle, character, headOnly ? 368 : 380, headOnly ? 276 : 358) : raw;
    const palette = paletteFilterForSkin(character, skin);
    if (headOnly) {
      ctx.save();
      if (raw && image) {
        // All four styles are Retina masters, including the pixel-cluster portraits.
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = t > 0 ? "medium" : "high";
        if (palette !== "none") ctx.filter = palette;
        const cropH = Math.max(1, Math.round(raw.naturalHeight * 0.62));
        const scale = Math.min(184 / raw.naturalWidth, 138 / cropH);
        const w = raw.naturalWidth * scale, h = cropH * scale;
        const dy = Math.round(bounce * 2) / 2;
        const sourceW = "naturalWidth" in image ? image.naturalWidth : image.width;
        const sourceH = "naturalHeight" in image ? cropH : image.height * cropH / raw.naturalHeight;
        ctx.drawImage(image, 0, 0, sourceW, sourceH, Math.round(150 - w / 2), Math.round(154 + dy - h), Math.round(w), Math.round(h));
      } else rect(96, 44 + bounce, 108, 102, 24, `${skin.fur}26`);
      ctx.restore(); ctx.restore(); if (flip) ctx.restore(); return;
    }

    // Tuck the artwork's waist cut deep behind the desk, clipping any low side tips.
    ctx.save(); ctx.beginPath(); ctx.roundRect(0, 0, CAT_WIDTH, 182, 0); ctx.clip();
    const articulated = image && t > 0 && (state !== "idle" || petted ||
      inwardArmTuck(character, modelStyle, -1) > 0 || inwardArmTuck(character, modelStyle, 1) > 0);
    ctx.translate(146, portraitAnchorY(character));
    if (raw && image) {
      const scale = Math.min(190 / raw.naturalWidth, 184 / raw.naturalHeight);
      const drawW = Math.round(raw.naturalWidth * scale), drawH = Math.round(raw.naturalHeight * scale);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = t > 0 ? "medium" : "high";
      if (palette !== "none") ctx.filter = palette;
      const baked = articulated && state === "idle" && !petted
        ? getBakedIdlePortrait(raw, image, modelStyle, character, drawW, drawH) : undefined;
      if (articulated && !baked) {
        const rig = computePortraitRig(petted ? "done" : state, t, intensity, bounce, petted, character, modelStyle);
        bodySwayX = rig.torsoDx;
        drawArticulatedPortraitMesh(ctx, image, drawW, drawH, rig, character);
      } else ctx.drawImage(baked ?? image, Math.round(-drawW / 2), -drawH, drawW, drawH);
    } else rect(-62, -152, 124, 152, 26, `${skin.fur}24`, `${workstationAccent}55`);
    ctx.restore();
    if (petted) {
      ellipse(118, 124 + bounce, 10, 4, "#ff8eb688"); ellipse(174, 124 + bounce, 10, 4, "#ff8eb688");
    }
  }

  // The same live front-facing workstation seats every character.
  // Tapered supports, inset shadows, and replaceable foot caps behind the thick apron.
  shape([[48, 220], [61, 221], [52, 258], [44, 258]], theme.desk.leg);
  shape([[54, 224], [59, 224], [51, 256], [48, 256]], theme.desk.legShade);
  shape([[238, 221], [251, 220], [257, 258], [249, 258]], theme.desk.leg);
  shape([[240, 225], [245, 224], [252, 256], [249, 256]], theme.desk.legShade);
  rect(43.5, 255, 9, 5, 1.5, theme.desk.foot); rect(248.5, 255, 9, 5, 1.5, theme.desk.foot);
  // Rounded perspective corners keep the edge tactile without large blurred shadows.
  ctx.beginPath(); ctx.moveTo(31, 216); ctx.lineTo(271, 216); ctx.lineTo(270, 227);
  ctx.quadraticCurveTo(270, 232, 264, 232); ctx.lineTo(37, 232); ctx.quadraticCurveTo(31, 232, 31, 227); ctx.closePath();
  ctx.fillStyle = theme.desk.edge; ctx.fill();
  ctx.beginPath(); ctx.moveTo(56, 180); ctx.lineTo(243, 180); ctx.quadraticCurveTo(249, 180, 252, 185);
  ctx.lineTo(270, 215); ctx.quadraticCurveTo(274, 221, 267, 221); ctx.lineTo(35, 221);
  ctx.quadraticCurveTo(27, 221, 31, 215); ctx.lineTo(48, 185); ctx.quadraticCurveTo(51, 180, 56, 180); ctx.closePath();
  ctx.fillStyle = deskSurface; ctx.fill(); ctx.strokeStyle = theme.desk.bevel; ctx.lineWidth = 1.5; ctx.stroke();
  line([[55, 181], [244, 181]], theme.desk.highlight, 0.8);
  line([[36, 222], [266, 222]], theme.desk.bevel, 2);
  line([[38, 226], [264, 226]], theme.desk.trim, 1.4);
  line([[42, 229], [260, 229]], theme.desk.legShade, 0.6);
  if (theme.desk.grain) for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(54 - i * 4, 187 + i * 7); ctx.bezierCurveTo(113, 184 + i * 7, 191, 192 + i * 6, 249 + i * 3, 188 + i * 7);
    ctx.strokeStyle = theme.desk.grain; ctx.lineWidth = 0.7; ctx.stroke();
  }
  // The stitched pad ends behind the laptop deck.
  ctx.beginPath(); ctx.moveTo(98, 181); ctx.lineTo(209, 181); ctx.quadraticCurveTo(213, 181, 213.5, 185);
  ctx.lineTo(216, 200.5); ctx.quadraticCurveTo(216, 204.5, 212, 204.5); ctx.lineTo(95, 204.5);
  ctx.quadraticCurveTo(91, 204.5, 91, 200.5); ctx.lineTo(93.5, 185); ctx.quadraticCurveTo(94, 181, 98, 181); ctx.closePath();
  ctx.fillStyle = theme.mat.fill; ctx.fill(); ctx.strokeStyle = theme.mat.edge; ctx.lineWidth = 1; ctx.stroke();
  ctx.save(); ctx.setLineDash([1, 2.3]); ctx.strokeStyle = theme.mat.stitch; ctx.lineWidth = 0.6;
  ctx.beginPath(); ctx.moveTo(96, 182.8); ctx.lineTo(211, 182.8); ctx.lineTo(214, 202.5); ctx.lineTo(93, 202.5); ctx.closePath(); ctx.stroke(); ctx.restore();
  glow(146, 192, 42, 10, `${workstationAccent}28`);
  drawMechanicalKeyboard(ctx, theme, state, t, {
    x: 100, y: 181, width: 92, height: 18.5, gold: decor?.goldKeyboard, intensity,
  });
  const mouseX = 201 + (state === "tool" ? Math.sin(phase * 0.5) * 1.2 : 0);
  const sides = visibleHandSides(character, modelStyle);
  const handsFree = !isCustomCharacterId(character) && sides.length === 0;
  const hands = sides.map(side => ({
    side, pose: deskHandPose(side, petted ? "done" : state, t, phase, intensity, bounce, mouseX, bodySwayX, character, modelStyle),
  }));
  function drawClippedHands(overLaptop: boolean) {
    if (!hands.some(({ pose }) => pose.overLaptop === overLaptop)) return;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(30, 179.8, 240, 42, 0);
    ctx.clip();
    for (const { side, pose } of hands) {
      if (pose.overLaptop === overLaptop) drawCharacterHand(ctx, character, skin, modelStyle, workstationAccent, side, pose, false, t > 0);
    }
    ctx.restore();
  }
  // Keep impact light on the keys, beneath the fingers.
  const impactSpan = handsFree ? 24 : characterHandRig(character, modelStyle).halfSpan;
  if (typing || state === "tool") for (const side of [-1, 1] as const) {
    if (state === "tool" && side === 1) continue;
    const strike = Math.sin(phase + (side === 1 ? Math.PI : 0));
    if (strike <= (handsFree ? 0.15 : 0.2)) continue;
    const x = 146 + side * impactSpan + keyTravel(t, side === -1);
    ctx.save();
    ctx.beginPath(); ctx.ellipse(x, handsFree ? 189.5 : 190, 9 + strike * 4, 2 + strike * 1.5, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `${workstationAccent}88`; ctx.lineWidth = 1; ctx.stroke();
    if (handsFree) {
      ellipse(x, 189.5, 2.6, 1.5, "#ffffff");
      text("✦", x, 185 - strike * 4, workstationAccent, 7);
    } else ellipse(x + 1, 187 - strike * 2, 1, 1, workstationAccent);
    ctx.restore();
  }

  const mouseY = 190;
  ellipse(mouseX, mouseY + 4.2, 5.2, 1.6, "#10182735");
  rect(mouseX - 4.8, mouseY - 5, 9.6, 10.6, 4.4, theme.mouse.shade);
  rect(mouseX - 4.6, mouseY - 5.5, 9.2, 9.6, 4.3, theme.mouse.shell, theme.mouse.rim);
  line([[mouseX, mouseY - 4.7], [mouseX, mouseY - 1]], theme.mouse.shade, 0.6);
  rect(mouseX - 0.8, mouseY - 3.7, 1.6, 3, 0.8, theme.mouse.wheel);
  rect(mouseX - 0.45, mouseY - 3.2, 0.9, 1.7, 0.4, theme.mouse.light);
  for (let i = 0; i < 3; i++) line([[mouseX - 3 + i * 2, mouseY + 4], [mouseX - 1 + i * 2, mouseY + 4]], theme.keyboard.underglow[i], 0.8);
  if (handsFree && state === "tool") {
    ctx.save();
    ctx.strokeStyle = `${workstationAccent}aa`; ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(mouseX, mouseY - 0.5, 7.2 + Math.sin(phase) * 0.9, 6.4 + Math.cos(phase) * 0.7, 0, 0, Math.PI * 2);
    ctx.stroke();
    text("✦", mouseX + Math.cos(t * 7) * 8, mouseY - 5 + Math.sin(t * 7) * 3, workstationAccent, 7);
    ctx.restore();
  }
  drawClippedHands(false);

  if (decor) drawDeskOrnaments(ctx, decor, t, accent, true);
  if (state === "waiting") {
    ellipse(216, 185.5, 3.8, 2, theme.laptop.shell);
    ctx.save(); ctx.translate(216, 185); ctx.rotate(Math.sin(t * 9) * 0.12);
    line([[0, 0], [0, -48]], "#ffe4e9", 2.6);
    shape([[1, -48], [33, -43], [27, -33], [33, -23], [1, -28]], "#ff657e");
    text("!", 16, -35, "#fff6f8", 15); ctx.restore();
  }

  // The open deck extends back toward the character from the diagonal hinge.
  glow(210, 199, 24, 7, `${workstationAccent}28`);
  ctx.save(); ctx.translate(226, 214.5); ctx.rotate(-0.16);
  ellipse(0, 0, 26, 2.8, "#070b1848"); ctx.restore();
  shape([[200, 214.5], [245.5, 206.8], [251.5, 210.5], [205.5, 218.2]], theme.laptop.base, theme.laptop.rim);
  shape([[203.5, 214.3], [244, 207.6], [247.5, 209.8], [206.5, 216.6]], theme.laptop.hinge);
  line([[200.5, 215.2], [205.5, 218.4]], theme.desk.highlight, 0.8);

  ctx.save(); ctx.translate(228.5, 203.8);
  ctx.transform(0.96, -0.16, 0.05, 0.98, 0, 0);
  rect(-24, -11, 48, 22, 4.5, theme.laptop.shell, theme.laptop.rim);
  rect(-22.5, -9.6, 45, 19.2, 3.6, theme.laptop.face);
  line([[-19.5, -9.6], [19.5, -9.6]], theme.desk.highlight, 0.85);
  rect(-20.5, 9.6, 41, 1.4, 0.7, theme.laptop.hinge);
  // The emblem and its status glyphs are paths, outside uprightCanvasText.
  ctx.save(); ctx.translate(0, -0.4); ctx.scale(flip ? -0.64 : 0.64, 0.64);
  drawLaptopEmblem(ctx, session.provider, state, t, workstationAccent, stalled);
  ctx.restore(); ctx.restore();
  drawClippedHands(true);

  // Coffee always steams from its fixed place on the desktop, including victories.
  const cupX = 58;
  const cupY = 193.5;
  ctx.save(); ctx.translate(cupX, cupY);
  ellipse(0, 17.5, 11, 2, "#10182730");
  ctx.beginPath(); ctx.ellipse(12, 7, 3.8, 4.8, 0, 0, Math.PI * 2);
  ctx.strokeStyle = theme.mug.shade; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(12, 7, 4.5, 5.5, 0, -Math.PI / 2, Math.PI / 2);
  ctx.strokeStyle = theme.mug.rim; ctx.lineWidth = 0.8; ctx.stroke();
  rect(-9, 0, 18, 17, 4.5, theme.mug.shade);
  rect(-8, 0, 14, 15.8, 4, theme.mug.body);
  line([[-6, 4], [-6, 11]], `${theme.mug.rim}99`, 1.2);
  ellipse(0, 16, 7, 1.4, theme.mug.shade);
  ellipse(0, 0, 9, 3, theme.mug.rim);
  ellipse(0, 0, 7.4, 2.1, theme.mug.coffee);
  // A stretched milk heart reads as latte art on the foreshortened espresso surface.
  ctx.beginPath(); ctx.moveTo(0, 1.2); ctx.bezierCurveTo(-7, -0.2, -3, -2.5, 0, -0.4);
  ctx.bezierCurveTo(3, -2.5, 7, -0.2, 0, 1.2); ctx.fillStyle = theme.mug.latte; ctx.fill();
  line([[0, 0.7], [1, 1.7]], theme.mug.latte, 0.5);
  line([[-2, 9], [2, 9]], theme.mug.detail, 1.5);
  for (let i = 0; i < 3; i++) {
    const rise = (t * 12 + i * 8) % 27;
    ctx.save(); ctx.globalAlpha = (1 - rise / 27) * 0.45;
    ctx.beginPath(); ctx.moveTo(-4 + i * 4, -5 - rise);
    ctx.bezierCurveTo(5, -12 - rise, -6, -16 - rise, Math.sin(t + i) * 5, -22 - rise);
    ctx.strokeStyle = theme.mug.steam; ctx.lineWidth = 1.2; ctx.stroke(); ctx.restore();
  }
  ctx.restore();

  if (!isCustomCharacterId(character)) {
    if (typing && intensity > 0.3) for (let i = 0; i < 2; i++) {
      const progress = (t * 2.2 + i * 0.5) % 1;
      const x = 194 + i * 10 + progress * 6, y = 82 + progress * 26;
      ctx.save(); ctx.globalAlpha = 1 - progress;
      ctx.beginPath(); ctx.moveTo(x, y - 6);
      ctx.bezierCurveTo(x - 5, y, x - 4, y + 5, x, y + 5);
      ctx.bezierCurveTo(x + 4, y + 5, x + 5, y, x, y - 6);
      ctx.fillStyle = "#84e1ff"; ctx.fill(); ctx.restore();
    }
    if (state === "error") {
      const rise = (t * 17) % 38;
      ctx.save(); ctx.translate(146 + Math.sin(t * 2) * 7, 62 - rise); ctx.globalAlpha = 1 - rise / 48;
      ctx.beginPath(); ctx.moveTo(-9, 3);
      ctx.bezierCurveTo(-18, -17, 15, -22, 11, -3);
      ctx.bezierCurveTo(9, 4, 3, 7, 6, 15);
      ctx.bezierCurveTo(-2, 11, -6, 9, -9, 3);
      ctx.fillStyle = "#c4efffc7"; ctx.fill();
      text(language === "zh-CN" ? "魂" : "…", 0, -3, "#4c6f91", 11); ctx.restore();
    }
    if (state === "done" || petted) {
      for (const [i, x, y] of [[0, 96, 88], [1, 198, 84]]) {
        const twinkle = (Math.sin(t * 7 + i * Math.PI) + 1) / 2;
        ctx.save(); ctx.globalAlpha = 0.4 + twinkle * 0.6;
        text("✦", x, y, "#ffd780", 12 + twinkle * 6); ctx.restore();
      }
    }
    if (stalled) {
      ctx.save(); ctx.globalAlpha = 0.6 + Math.sin(t * 3) ** 2 * 0.4;
      rect(94, 173, 6, 2.5, 1.2, "#ffc46b"); ctx.restore();
    }
  }

  if (state === "thinking") {
    for (let i = 0; i < 3; i++) ellipse(215 + i * 12, 62 - Math.sin(t * 4 - i) * 4, 3 + i, 3 + i, accent);
    ctx.save(); ctx.translate(86, 55); ctx.rotate(t * 0.7); text("⚙", 0, 0, accent, 22); ctx.restore();
  }
  if (state === "tool") {
    rect(87, 30, 126, 25, 12, "#152d30", `${accent}99`);
    text(`${session.toolName === "Edit" ? "✎" : session.toolName === "Search" ? "⌕" : "$"} ${session.toolName || "Bash"}`, 150, 43, "#b7ffe4", 12, 110);
    ellipse(99, 42, 2 + Math.sin(t * 5), 2 + Math.sin(t * 5), "#85f1ca");
  }
  if (state === "error") { text("!", 222, 55 + Math.sin(t * 8) * 3, "#ff7c92", 29); }
  for (const p of animation.particles) {
    if (p.kind === "heart") continue;
    ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 2, (p.maxLife - p.life) * 8);
    if (p.kind === "smoke") {
      const size = p.size * (1 + (p.maxLife - p.life) * 0.8);
      glow(p.x, p.y, size, size * 0.8, state === "error" ? "#35364bba" : "#d4e0ef60");
    } else if (p.kind === "chip") {
      const label = p.text === "✕ Failed" ? translations[language].failedChip : p.text || ""; const w = Math.min(118, label.length * 6.5 + 15);
      rect(p.x - w / 2, p.y - 9, w, 19, 7, "#19213ce8", `${p.color}70`); text(label, p.x, p.y + 1, p.color, 10);
    } else if (p.kind === "confetti") {
      ctx.translate(p.x, p.y); ctx.rotate(p.life * 5 + p.vx); ctx.fillStyle = p.color; ctx.fillRect(-2, -2, p.size, p.size * 1.7);
    } else { text("✦", p.x, p.y, p.color, p.size * 2); }
    ctx.restore();
  }
  ctx.restore();
  drawPetHearts(ctx, animation);
  if (flip) { ctx.restore(); ctx = original; }
  if (state === "waiting") {
    const { x, y, width, height } = ALERT_RECT;
    rect(x, y, width, height, 13, "#ff748b", "#ffd3db");
    shape([[141, 39], [150, 47], [157, 39]], "#ff748b");
    text(waitingText(session.waitingMessage, language), 150, 22, "#301b2d", 12, 218);
  } else if (banterText) drawBanterBubble(ctx, banterText, { x: 28, y: 4, width: 244, height: 28 });
}
