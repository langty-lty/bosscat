import { drawDeskOrnaments, type DeskDecorState } from "./deskDecor";
import { translations, waitingText, type Language } from "../i18n";
import type { AgentSession, CharacterId, ModelStyleId } from "../types/agent";
import { clampIntensity } from "../types/agent";
import type { CatSkin } from "./skins";
import { getProviderTheme } from "./skins";
import { drawCustomCharacterBody, isCustomCharacterId } from "./customCharacters";
import { getLoadedModelSprite, paletteFilterForSkin } from "./modelSprites";
import { drawLaptopEmblem, drawMechanicalKeyboard, getDeskTheme, type DeskThemeId } from "./deskThemes";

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
    const life = kind === "confetti" ? 2.3 : kind === "chip" ? 2 : 1.1;
    animation.particles.push({ kind, text, x: kind === "confetti" ? 150 : 108 + Math.random() * 75,
      y: kind === "confetti" ? 90 : state === "idle" ? 94 : 192,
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
      if (Math.random() < 0.22) spawn("chip", ["+64 tok", "lib.rs", "CatCanvas.tsx", "+128 tok"][Math.floor(Math.random() * 4)]);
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
  ctx.save(); ctx.shadowColor = "#080c2030"; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2;
  ctx.beginPath(); ctx.roundRect(rect.x, rect.y, rect.width, rect.height, rect.height / 2);
  ctx.fillStyle = "#172036f5"; ctx.fill(); ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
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
  const phase = t * (13 + intensity * 29);
  const petted = pettedUntil > Date.now();
  const bounce = (headOnly ? 0 : state === "done" ? -Math.abs(Math.sin(t * 5.4)) * 13 : state === "waiting" ? -Math.abs(Math.sin(t * 6)) * 7 : Math.sin(t * 2) * (character === "overtime-cat" && state === "idle" ? 4 : 1.5)) - (petted ? 2 + Math.abs(Math.sin(t * 8)) * 4 : 0);
  const shake = headOnly ? 0 : typing ? Math.sin(t * 83) * intensity * 1.1 : state === "error" ? Math.sin(t * 35) * 1.3 : 0;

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
    ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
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
  if (isCustomCharacterId(character)) {
    if (!headOnly) {
      glow(150, 230, 139, 40, "#080c204f");
      glow(150, 160, 118, 108, danger ? `rgba(255,85,110,${0.12 + Math.sin(t * 6) * 0.045})` : `${accent}18`);
      rect(106, 127, 87, 81, 26, "#151a30", "#41485c");
    }
    drawCustomCharacterBody(ctx, character, petted ? "done" : state, t, bounce, headOnly);
    if (petted) {
      ellipse(119, 132 + bounce, 10, 4, "#ff8eb69c"); ellipse(181, 132 + bounce, 10, 4, "#ff8eb69c");
    }
    if (headOnly) { ctx.restore(); if (flip) ctx.restore(); return; }

    // Tapered supports, inset shadows, and replaceable foot caps behind the thick apron.
    shape([[48, 216], [61, 217], [52, 256], [44, 256]], theme.desk.leg);
    shape([[54, 220], [59, 220], [51, 254], [48, 254]], theme.desk.legShade);
    shape([[238, 217], [251, 216], [257, 256], [249, 256]], theme.desk.leg);
    shape([[240, 221], [245, 220], [252, 254], [249, 254]], theme.desk.legShade);
    rect(43.5, 253, 9, 5, 1.5, theme.desk.foot); rect(248.5, 253, 9, 5, 1.5, theme.desk.foot);
    // Rounded perspective corners keep the edge tactile without large blurred shadows.
    ctx.beginPath(); ctx.moveTo(31, 212); ctx.lineTo(271, 212); ctx.lineTo(270, 223);
    ctx.quadraticCurveTo(270, 228, 264, 228); ctx.lineTo(37, 228); ctx.quadraticCurveTo(31, 228, 31, 223); ctx.closePath();
    ctx.fillStyle = theme.desk.edge; ctx.fill();
    ctx.beginPath(); ctx.moveTo(56, 180); ctx.lineTo(243, 180); ctx.quadraticCurveTo(249, 180, 252, 185);
    ctx.lineTo(270, 211); ctx.quadraticCurveTo(274, 217, 267, 217); ctx.lineTo(35, 217);
    ctx.quadraticCurveTo(27, 217, 31, 211); ctx.lineTo(48, 185); ctx.quadraticCurveTo(51, 180, 56, 180); ctx.closePath();
    ctx.fillStyle = deskSurface; ctx.fill(); ctx.strokeStyle = theme.desk.bevel; ctx.lineWidth = 1.5; ctx.stroke();
    line([[55, 181], [244, 181]], theme.desk.highlight, 0.8);
    line([[36, 218], [266, 218]], theme.desk.bevel, 2);
    line([[38, 222], [264, 222]], theme.desk.trim, 1.4);
    line([[42, 225], [260, 225]], theme.desk.legShade, 0.6);
    if (theme.desk.grain) for (let i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(54 - i * 4, 187 + i * 7); ctx.bezierCurveTo(113, 184 + i * 7, 191, 192 + i * 6, 249 + i * 3, 188 + i * 7);
      ctx.strokeStyle = theme.desk.grain; ctx.lineWidth = 0.7; ctx.stroke();
    }
    // Stitched, low contrast deskpad: keyboard, laptop foot, and mouse share its footprint.
    ctx.beginPath(); ctx.moveTo(89, 182.5); ctx.lineTo(218, 182.5); ctx.quadraticCurveTo(223, 182.5, 224, 187);
    ctx.lineTo(232, 210); ctx.quadraticCurveTo(234, 215, 227, 215); ctx.lineTo(79, 215);
    ctx.quadraticCurveTo(74, 215, 76, 210); ctx.lineTo(84, 187); ctx.quadraticCurveTo(85, 182.5, 89, 182.5); ctx.closePath();
    ctx.fillStyle = theme.mat.fill; ctx.fill(); ctx.strokeStyle = theme.mat.edge; ctx.lineWidth = 1; ctx.stroke();
    ctx.save(); ctx.setLineDash([1, 2.3]); ctx.strokeStyle = theme.mat.stitch; ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.moveTo(89, 185); ctx.lineTo(218, 185); ctx.lineTo(229, 212.5); ctx.lineTo(79, 212.5); ctx.closePath(); ctx.stroke(); ctx.restore();
    // Light from the screen grazes the back edge of the pad, below the laptop itself.
    glow(174, 185, 43, 8, `${workstationAccent}22`);
    drawMechanicalKeyboard(ctx, theme, state, t, { gold: decor?.goldKeyboard, intensity });

    // A compact mouse clears the keyboard (x <= 211), charms, stacked cups and girl props.
    const mouseX = 218.5 + (typing || state === "tool" ? Math.sin(phase * 0.5) * 1.5 : 0);
    const mouseY = 208.5;
    ellipse(mouseX, mouseY + 4.5, 5.5, 1.8, "#10182735");
    rect(mouseX - 5, mouseY - 5.5, 10, 12, 4.5, theme.mouse.shade);
    rect(mouseX - 4.8, mouseY - 6, 9.6, 10.5, 4.5, theme.mouse.shell, theme.mouse.rim);
    line([[mouseX, mouseY - 5.2], [mouseX, mouseY - 1.5]], theme.mouse.shade, 0.6);
    rect(mouseX - 0.8, mouseY - 4.2, 1.6, 3, 0.8, theme.mouse.wheel);
    rect(mouseX - 0.45, mouseY - 3.7, 0.9, 1.7, 0.4, theme.mouse.light);
    for (let i = 0; i < 3; i++) line([[mouseX - 3 + i * 2, mouseY + 4.5], [mouseX - 1 + i * 2, mouseY + 4.5]], theme.keyboard.underglow[i], 0.8);

    // Custom portraits keep the typing trails and urgent pennant above the desk.
    for (const side of [-1, 1]) {
      const strike = typing ? Math.sin(phase + (side === 1 ? Math.PI : 0)) : 0;
      let x = 150 + side * 39;
      let y = typing ? 182 + strike * (8 + intensity * 8) : 180 + bounce;
      if (state === "thinking" && side === 1) { x = 166; y = 139 + bounce; }
      if (state === "error") { x = 150 + side * 55; y = 100 + Math.abs(Math.sin(t * 10)) * 8; }
      if (state === "done") { x = 150 + side * 65; y = 115 + bounce; }
      if (state === "waiting" && side === 1) { x = 214; y = 118 + Math.sin(t * 9) * 8; }
      if (typing) for (let i = 3; i > 0; i--) ellipse(x, y - i * 7, 13, 8, `${skin.muzzle}${i === 3 ? "15" : i === 2 ? "30" : "55"}`);
      if (state === "waiting" && side === 1) {
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 9) * 0.15);
        line([[0, 4], [0, -46]], "#ffe4e9", 3);
        shape([[1, -47], [35, -42], [29, -31], [35, -20], [1, -25]], "#ff657e"); text("!", 17, -34, "#fff6f8", 16); ctx.restore();
      }
    }

    // One carefully bounded laptop footprint for every character, clear of right-side props.
    ctx.save(); ctx.translate(173, 167);
    rect(-36, 18.5, 72, 2.5, 1.2, theme.laptop.base);
    rect(-28, 16, 56, 3.4, 1.7, theme.laptop.hinge);
    rect(-34, -20, 68, 38, 5, theme.laptop.shell);
    rect(-32.5, -18.5, 65, 35, 3.8, theme.laptop.face);
    ctx.beginPath(); ctx.roundRect(-33.5, -19.5, 67, 37, 4.5); ctx.strokeStyle = theme.laptop.rim; ctx.lineWidth = 1; ctx.stroke();
    line([[-28, -18], [27, -18]], theme.laptop.rim, 0.45);
    line([[-31, 16.5], [30, 16.5]], theme.laptop.shell, 1);
    line([[-30, 19.2], [29, 19.2]], theme.laptop.rim, 0.6);
    drawLaptopEmblem(ctx, session.provider, state, t, workstationAccent, stalled);
    ctx.restore();

    // Coffee always steams; a victory cup follows the raised left paw.
    const cupX = state === "done" ? 85 : 58;
    const cupY = state === "done" ? 116 + bounce : 193.5;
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

  } else {
    const image = getLoadedModelSprite(modelStyle, character);
    const palette = paletteFilterForSkin(character, skin);
    if (headOnly) {
      ctx.save();
      if (image) {
        ctx.imageSmoothingEnabled = modelStyle !== "hd-pixel";
        if (ctx.imageSmoothingEnabled) ctx.imageSmoothingQuality = "high";
        if (palette !== "none") ctx.filter = palette;
        const cropH = Math.max(1, Math.round(image.naturalHeight * 0.64));
        const scale = Math.min(186 / image.naturalWidth, 138 / cropH);
        const w = image.naturalWidth * scale, h = cropH * scale;
        ctx.drawImage(image, 0, 0, image.naturalWidth, cropH, 150 - w / 2, 152 + bounce - h, w, h);
      } else rect(96, 44 + bounce, 108, 102, 24, `${skin.fur}26`);
      ctx.restore(); ctx.restore(); if (flip) ctx.restore(); return;
    }

    glow(150, 236, 128, 30, "#080c2052");
    glow(150, 152, 118, 108, danger ? `rgba(255,85,110,${0.12 + Math.sin(t * 6) * 0.045})` : `${accent}18`);
    glow(150, 224, 104, 22, `${workstationAccent}26`);
    glow(150, 202, 87, 56, `${skin.fur}18`);
    if (decor?.goldKeyboard) glow(150, 208, 106, 26, "#ffd86b38");
    ctx.save(); ctx.translate(150, 254);
    if (t > 0) {
      if (state === "idle") ctx.scale(1 - Math.sin(t * 2) * 0.009, 1 + Math.sin(t * 2) * 0.014);
      if (state === "thinking") {
        ctx.rotate(Math.sin(t * 1.8) * 0.022);
        ctx.scale(1, 1 + Math.sin(t * 2.2) * 0.01);
      }
      if (typing || state === "tool") {
        const tap = Math.abs(Math.sin(phase));
        ctx.translate(0, -tap * (2.2 + intensity * 2.4));
        ctx.rotate(Math.sin(phase * 0.5) * 0.014);
        ctx.scale(1 - tap * 0.01, 1 + tap * 0.018);
      }
      if (state === "waiting" || state === "done" || petted) {
        ctx.translate(0, bounce);
        ctx.rotate(Math.sin(t * (state === "waiting" ? 6 : 4)) * (petted ? 0.025 : 0.018));
      }
    }
    if (image) {
      const scale = Math.min(248 / image.naturalWidth, 236 / image.naturalHeight);
      const drawW = image.naturalWidth * scale, drawH = image.naturalHeight * scale;
      ctx.imageSmoothingEnabled = modelStyle !== "hd-pixel";
      if (ctx.imageSmoothingEnabled) ctx.imageSmoothingQuality = "high";
      if (palette !== "none") ctx.filter = palette;
      ctx.drawImage(image, -drawW / 2, -drawH, drawW, drawH);
    } else rect(-76, -176, 152, 160, 24, `${skin.fur}22`, `${workstationAccent}55`);
    ctx.restore();

    if (typing || state === "tool") for (let i = 0; i < 3; i++) {
      const pulse = (Math.sin(phase + i * 2) + 1) / 2;
      ctx.save(); ctx.globalAlpha = 0.25 + pulse * 0.65;
      ellipse(134 + i * 17, 206 - pulse * 10, 1.3 + pulse, 0.8 + pulse * 0.7, workstationAccent);
      ctx.restore();
    }
    if (stalled) {
      ctx.save(); ctx.globalAlpha = 0.6 + Math.sin(t * 3) ** 2 * 0.4;
      rect(94, 173, 6, 2.5, 1.2, "#ffc46b"); ctx.restore();
    }
    if (state === "waiting") {
      ctx.save(); ctx.translate(218, 122); ctx.rotate(Math.sin(t * 9) * 0.15);
      line([[0, 4], [0, -46]], "#ffe4e9", 3);
      shape([[1, -47], [35, -42], [29, -31], [35, -20], [1, -25]], "#ff657e");
      text("!", 17, -34, "#fff6f8", 16); ctx.restore();
    }
  }

  if (decor) drawDeskOrnaments(ctx, decor, t, accent, character !== "overtime-cat");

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
