import { drawDeskOrnaments, type DeskDecorState } from "./deskDecor";
import { translations, waitingText, type Language } from "../i18n";
import type { AgentSession, CharacterId } from "../types/agent";
import { clampIntensity } from "../types/agent";
import type { CatSkin } from "./skins";
import { getProviderTheme } from "./skins";
import { drawCharacterBody, drawOvertimeDesk } from "./drawCharacter";
import { drawCreatureHand } from "./drawCreature";
import { drawLobsterClaw } from "./drawLobster";
import { drawGirlDesk } from "./drawAnimeGirl";
import { isAnimeGirl } from "./animeGirls";
import { isCustomCharacterId } from "./customCharacters";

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

export function drawCat(ctx: CanvasRenderingContext2D, session: AgentSession, skin: CatSkin, time: number, animation: CatAnimation, reducedMotion: boolean, language: Language = "en", character: CharacterId = "cyber-cat", headOnly = false, pettedUntil = 0, banterText?: string, flip = false, decor?: DeskDecorState) {
  const original = ctx;
  if (flip) { ctx.save(); ctx.translate(CAT_WIDTH, 0); ctx.scale(-1, 1); ctx = uprightCanvasText(ctx); }
  const state = session.state;
  const t = reducedMotion ? 0 : time;
  const age = time - animation.enteredAt;
  const intensity = clampIntensity(session.intensity);
  const accent = getProviderTheme(session.provider).color;
  const ink = "#151d31";
  const typing = state === "coding";
  const creature = character !== "cyber-cat" && character !== "overtime-cat";
  const anime = isAnimeGirl(character);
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
  if (!headOnly) {
  glow(150, 230, 139, 40, "#080c204f");
  glow(150, 160, 118, 108, danger ? `rgba(255,85,110,${0.12 + Math.sin(t * 6) * 0.045})` : `${accent}18`);
  // Tail and chair sit behind the silhouette.
  if (!creature) {
  ctx.save(); ctx.translate(192, 168 + bounce); ctx.rotate(Math.sin(t * 2.4) * 0.13);
  ctx.beginPath(); ctx.moveTo(0, 21); ctx.bezierCurveTo(72, 27, 64, -38, 43, -29);
  ctx.strokeStyle = skin.shade; ctx.lineWidth = 17; ctx.lineCap = "round"; ctx.stroke();
  ctx.strokeStyle = skin.fur; ctx.lineWidth = 11; ctx.stroke(); ctx.restore();
  }
  rect(106, 127, 87, 81, 26, "#151a30", "#41485c");

  }

  // Cat body, ears, cheeks and muzzle are layered for a plush silhouette.
  if (!creature) {
  ctx.save(); ctx.translate(0, bounce + (state === "tool" ? 5 : 0));
  if (!headOnly) { ellipse(150, 159, 42, 48, skin.shade, ink); ellipse(150, 165, 28, 34, skin.muzzle); }
  const twitch = Math.sin(t * 1.7) > 0.94 ? Math.sin(t * 28) * 3 : 0;
  shape([[99, 91], [97 - twitch, 43], [133, 66]], skin.fur, ink);
  shape([[169, 66], [202 + twitch, 42], [202, 97]], skin.fur, ink);
  shape([[104, 76], [103, 54], [122, 69]], skin.innerEar);
  shape([[179, 69], [196, 54], [195, 80]], skin.innerEar);
  ellipse(150, 108, 61, 49, skin.fur, ink);
  shape([[92, 111], [84, 115], [94, 121], [90, 130], [106, 128]], skin.fur);
  shape([[207, 111], [216, 115], [207, 121], [211, 130], [195, 128]], skin.fur);
  if (skin.patch) { ellipse(114, 92, 18, 22, skin.patch); ellipse(184, 73, 10, 6, skin.patch); }
  shape([[147, 66], [142, 82], [150, 77], [158, 83], [155, 66]], skin.shade);
  ellipse(150, 129, 32, 20, skin.muzzle);
  ellipse(119, 126, 10, 4, `${skin.innerEar}8c`); ellipse(182, 126, 10, 4, `${skin.innerEar}8c`);
  const blink = Math.sin(t * 0.95) > 0.994;
  if (petted) {
    for (const x of [124, 177]) { ctx.beginPath(); ctx.moveTo(x - 7, 111); ctx.quadraticCurveTo(x, 97, x + 7, 111); ctx.strokeStyle = ink; ctx.lineWidth = 3; ctx.stroke(); }
  } else if (state === "error") {
    for (const x of [124, 177]) { line([[x - 6, 102], [x + 6, 114]], "#ff8496", 3); line([[x + 6, 102], [x - 6, 114]], "#ff8496", 3); }
  } else if (state === "done") {
    for (const x of [124, 177]) { line([[x - 7, 111], [x, 103], [x + 7, 111]], ink, 3); text("✦", x + 10, 95, "#ffd780", 12); }
  } else if (blink) {
    for (const x of [124, 177]) { ctx.beginPath(); ctx.ellipse(x, 108, 7, 4, 0, 0, Math.PI); ctx.strokeStyle = skin.muzzle; ctx.lineWidth = 3; ctx.stroke(); }
  } else {
    for (const x of [124, 177]) {
      ellipse(x, 108, state === "waiting" ? 9 : 7, state === "idle" ? 6 : state === "thinking" ? 9 : 11, "#f2f5ff");
      ellipse(x + (state === "thinking" ? 2 : 0), state === "idle" ? 109 : 110, 4, state === "idle" ? 4 : 7, ink);
      ellipse(x - 1, 105, 2, 2, "#ffffff");
    }
  }
  shape([[146, 123], [155, 123], [150, 127]], skin.innerEar);
  if (state === "waiting") ellipse(150, 135, 4, 5, ink);
  else { line([[150, 128], [146, 134], [141, 131]], ink, 1.6); line([[150, 128], [154, 134], [159, 131]], ink, 1.6); }
  for (const direction of [-1, 1]) {
    line([[150 + direction * 34, 125], [150 + direction * 58, 120]], `${skin.muzzle}b0`, 1.4);
    line([[150 + direction * 35, 131], [150 + direction * 60, 134]], `${skin.muzzle}b0`, 1.4);
  }
  glow(150, 155, 55, 27, `${accent}20`);

  // Each provider has a recognizable costume, independent of fur.
  if (character === "cyber-cat") switch (session.provider) {
    case "codex":
      ctx.save(); ctx.translate(150, 72); ctx.rotate(-0.1);
      ctx.beginPath(); ctx.ellipse(0, 0, 39, 19, 0, Math.PI, Math.PI * 2); ctx.fillStyle = "#267bbb"; ctx.fill();
      rect(-41, -2, 85, 8, 4, accent); text("⌘", 0, -9, "#e4f8ff", 14); ctx.restore(); break;
    case "claude":
      ctx.save(); ctx.translate(150, 150); ctx.rotate(-0.08);
      rect(-37, -5, 74, 12, 6, accent); shape([[15, 3], [34, 4], [39, 30], [19, 25]], "#d97b59");
      line([[23, 10], [33, 11]], "#f8c8a8", 2); ctx.restore(); break;
    case "gemini":
      ctx.save(); if (petted) ctx.translate(0, -23);
      rect(110, 96, 81, 22, 9, "#282843", accent);
      line([[119, 111], [133, 100]], "#65e5ff", 3); line([[159, 112], [176, 99]], "#bd9aff", 3); ctx.restore(); break;
    case "cursor":
      line([[123, 147], [147, 183], [177, 147]], accent, 4); rect(137, 172, 24, 29, 4, "#e0fff3");
      text("⌁", 149, 181, "#246c61", 16); rect(141, 190, 16, 3, 1, "#67b69f"); break;
    case "t3":
      shape([[117, 73], [112, 48], [132, 60], [150, 41], [167, 60], [188, 48], [183, 73]], accent, "#b68b45");
      for (const x of [130, 150, 170]) ellipse(x, 66, 3, 4, x === 150 ? "#ff8ca9" : "#fff4ce"); break;
    case "custom":
      ctx.beginPath(); ctx.ellipse(150, 96, 54, 43, 0, Math.PI, Math.PI * 2); ctx.strokeStyle = accent; ctx.lineWidth = 7; ctx.stroke();
      rect(91, 91, 15, 31, 7, ink, accent); rect(195, 91, 15, 31, 7, ink, accent); break;
  }
  if (typing && !petted && session.provider !== "gemini" && character === "cyber-cat") {
    ctx.save(); ctx.translate(0, -Math.max(0, 1 - age * 5) * 33);
    rect(111, 99, 32, 19, 6, "#141c32", accent); rect(157, 99, 32, 19, 6, "#141c32", accent);
    line([[143, 103], [157, 103]], ink, 4); line([[116, 111], [128, 102]], "#d0f3ff", 2); line([[162, 111], [174, 102]], "#d0f3ff", 2); ctx.restore();
  }
  ctx.restore();
  }
  if (character !== "cyber-cat") drawCharacterBody(ctx, character, skin, petted ? "done" : state, t, bounce, language, headOnly);
  if (petted) {
    const cheekY = character === "milk-dragon" || character === "doubao" || character === "lobster" ? 102 : creature ? 132 : 126;
    ellipse(119, cheekY + bounce, 10, 4, "#ff8eb69c"); ellipse(181, cheekY + bounce, 10, 4, "#ff8eb69c");
  }

  if (headOnly) { ctx.restore(); if (flip) ctx.restore(); return; }

  // Desk perspective and RGB keyboard.
  line([[53, 211], [48, 256]], "#1a2137", 9); line([[244, 211], [250, 256]], "#1a2137", 9);
  shape([[50, 180], [249, 180], [273, 216], [28, 216]], skin.desk, "#56617a");
  shape([[28, 216], [273, 216], [271, 227], [31, 227]], "#161d31", "#3a4561");
  line([[35, 222], [265, 222]], `${accent}a0`, 2);
  rect(88, 186, 125, 23, 5, "#101727", decor?.goldKeyboard ? "#e8be6b" : "#4c5873");
  for (let row = 0; row < 3; row++) for (let key = 0; key < 13; key++) {
    const active = typing && Math.sin(phase - key * 0.7 - row) > 0.55;
    rect(94 + key * 8.5, 190 + row * 5.3 + (active ? 1 : 0), 6.5, 3.6, 1, active ? "#e9fcff" : decor?.goldKeyboard ? (key % 3 === 0 ? "#ffe4a0" : "#cda65f") : [accent, "#ba9dff", "#ff9dc8"][row] + "99");
  }
  if (typing) {
    ctx.save(); ctx.globalAlpha = 0.45 * intensity;
    ctx.strokeStyle = accent; ctx.lineWidth = 1.2; ctx.beginPath();
    ctx.ellipse(151, 198, 15 + ((t * 50) % 55), 3 + ((t * 13) % 12), 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }

  // Paws have independently phased strikes and translucent smear trails.
  for (const side of [-1, 1]) {
    const strike = typing ? Math.sin(phase + (side === 1 ? Math.PI : 0)) : 0;
    let x = 150 + side * 39;
    let y = typing ? 182 + strike * (8 + intensity * 8) : 180 + bounce;
    if (state === "thinking" && side === 1) { x = 166; y = 139 + bounce; }
    if (state === "error") { x = 150 + side * 55; y = 100 + Math.abs(Math.sin(t * 10)) * 8; }
    if (state === "done") { x = 150 + side * 65; y = 115 + bounce; }
    if (state === "waiting" && side === 1) { x = 214; y = 118 + Math.sin(t * 9) * 8; }
    if (!creature) line([[150 + side * 31, 155 + bounce], [x, y]], skin.shade, 17);
    if (typing) for (let i = 3; i > 0; i--) ellipse(x, y - i * 7, 13, 8, `${skin.muzzle}${i === 3 ? "15" : i === 2 ? "30" : "55"}`);
    if (character === "lobster") drawLobsterClaw(ctx, skin, side, x, y, bounce, state, t);
    else if (creature && !isCustomCharacterId(character)) drawCreatureHand(ctx, character === "whale" || anime, skin, side, x, y, bounce);
    else if (!creature) {
      ctx.save(); ctx.translate(x, y);
      ellipse(0, 0, 14, 10, skin.fur, ink);
      ellipse(0, 3, 8, 4, skin.muzzle); ctx.restore();
    }
    if (state === "waiting" && side === 1) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 9) * 0.15);
      line([[0, 4], [0, -46]], "#ffe4e9", 3);
      shape([[1, -47], [35, -42], [29, -31], [35, -20], [1, -25]], "#ff657e"); text("!", 17, -34, "#fff6f8", 16); ctx.restore();
    }
  }

  // Laptop lid, glowing provider emblem, and terminal inspection pass.
  ctx.save(); ctx.translate(creature ? 196 : 161, creature ? 194 : 182); ctx.rotate(0.045);
  rect(-30, -35, 76, 44, 6, "#111b2e", "#53617b");
  rect(-26, -31, 68, 35, 3, "#1d2c46");
  glow(8, -14, 38, 24, `${accent}35`);
  text("{·}", 8, -14, accent, 21);
  if (state === "tool") {
    rect(-25, -29 + ((t * 19) % 31), 66, 2, 1, "#8af2d5");
    for (let i = 0; i < 3; i++) rect(-20, -24 + i * 8, 12 + i * 5, 2, 1, "#85f1ca77");
  }
  line([[-35, 10], [52, 10]], "#79839d", 3); ctx.restore();

  // Coffee always steams; a victory cup follows the raised left paw.
  const cupX = state === "done" ? 85 : 66;
  const cupY = state === "done" ? 116 + bounce : 187;
  ellipse(cupX + 12, cupY + 5, 6, 7, skin.desk, "#d3d3e4");
  rect(cupX - 9, cupY - 6, 20, 22, 5, "#e5e7f5");
  ellipse(cupX + 1, cupY - 5, 9, 3, "#725557"); text("♥", cupX + 1, cupY + 6, "#ca7f9f", 10);
  for (let i = 0; i < 3; i++) {
    const rise = (t * 12 + i * 8) % 27;
    ctx.save(); ctx.globalAlpha = (1 - rise / 27) * 0.45;
    ctx.beginPath(); ctx.moveTo(cupX - 4 + i * 5, cupY - 9 - rise);
    ctx.bezierCurveTo(cupX + 5, cupY - 16 - rise, cupX - 6, cupY - 20 - rise, cupX + Math.sin(t + i) * 5, cupY - 26 - rise);
    ctx.strokeStyle = "#eef3ff"; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
  }

  if (character === "overtime-cat") drawOvertimeDesk(ctx, t);
  if (anime) drawGirlDesk(ctx, character, skin);
  if (decor) drawDeskOrnaments(ctx, decor, t, accent, character !== "overtime-cat");

  if (state === "thinking" && character !== "whale") {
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
