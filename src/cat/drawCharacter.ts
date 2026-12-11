import type { AgentState, CharacterId } from "../types/agent";
import type { Language } from "../i18n";
import type { CatSkin } from "./skins";

// All effects have fixed, small loop bounds; no offscreen images or per-frame asset loads.
export function drawCharacterBody(ctx: CanvasRenderingContext2D, character: CharacterId, skin: CatSkin, state: AgentState, t: number, bounce: number, language: Language) {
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

  const whale = character === "whale";
  // The whale has a horizontal, forked fluke; the dragon a pointed, spiked tail.
  ctx.save(); ctx.translate(199, 158); ctx.rotate(Math.sin(t * (typing ? 11 : 2.5)) * (typing ? 0.23 : 0.12));
  ctx.beginPath(); ctx.moveTo(-9, 26);
  if (whale) {
    ctx.bezierCurveTo(45, 36, 51, 0, 49, -14); ctx.bezierCurveTo(21, -8, 25, -40, 37, -39);
    ctx.quadraticCurveTo(53, -40, 57, -22); ctx.bezierCurveTo(64, -44, 91, -40, 87, -31);
    ctx.quadraticCurveTo(78, -6, 59, -12); ctx.bezierCurveTo(71, 39, 29, 49, -9, 37);
  } else {
    ctx.bezierCurveTo(30, 27, 48, 19, 58, -15); ctx.bezierCurveTo(80, 26, 49, 51, -8, 41);
  }
  ctx.closePath(); ctx.fillStyle = skin.shade; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.stroke();
  if (!whale) for (let i = 0; i < 3; i++) {
    ctx.save(); ctx.translate(22 + i * 13, 22 - i * 9); ctx.rotate(-0.5);
    oval(0, -5, 5, 8, "#e89d48", true); ctx.restore();
  }
  ctx.restore();

  const bodyGradient = ctx.createLinearGradient(90, 70, 200, 200);
  bodyGradient.addColorStop(0, skin.fur); bodyGradient.addColorStop(1, skin.shade);
  if (whale) {
    ctx.beginPath(); ctx.ellipse(147, 128, 76, 67, 0, 0, Math.PI * 2); ctx.fillStyle = bodyGradient; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 2.2; ctx.stroke();
    oval(148, 159, 55, 36, skin.muzzle);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.ellipse(148, 154 + i * 9, 42 - i * 5, 12, 0, 0.15, Math.PI - 0.15); ctx.strokeStyle = "#a9cadb"; ctx.lineWidth = 1.4; ctx.stroke();
    }
    oval(117, 78, 23, 6, "#ffffff29"); oval(150, 65, 7, 3, skin.shade);
  } else {
    ctx.beginPath(); ctx.moveTo(150, 109); ctx.bezierCurveTo(101, 108, 85, 167, 104, 190);
    ctx.bezierCurveTo(119, 211, 183, 212, 199, 188); ctx.bezierCurveTo(216, 159, 192, 108, 150, 109);
    ctx.fillStyle = bodyGradient; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 2.2; ctx.stroke();
    oval(150, 170, 33, 34, skin.muzzle);
    for (let i = 0; i < 3; i++) stroke([[128, 161 + i * 11], [151, 164 + i * 11], [174, 161 + i * 11]], "#dec797", 1.4);
    // Rounded horns and dorsal nubs, rather than ears or a familiar licensed outline.
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(150 + side * 36, 65); ctx.rotate(side * 0.35);
      oval(0, -13, 10, 17, "#e8a14d", true); oval(-3, -19, 3, 7, "#ffd79c"); ctx.restore();
    }
    for (let i = 0; i < 3; i++) oval(208 - i * 3, 135 + i * 12, 7, 7, "#e8a14d", true);
    ctx.beginPath(); ctx.ellipse(150, 106, 62, 49, 0, 0, Math.PI * 2); ctx.fillStyle = bodyGradient; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 2.2; ctx.stroke();
    oval(132, 72, 19, 5, "#ffffff44");
    oval(150, 126, 31, 22, skin.fur);
    for (const x of [142, 158]) oval(x, 119, 2, 2, skin.shade);
  }
  for (const x of [105, 195]) oval(x, 125, whale ? 12 : 11, 7, "#ff9fb2aa");

  for (const x of [123, 177]) {
    if (state === "error") {
      stroke([[x - 6, 99], [x + 6, 112]], ink, 3); stroke([[x + 6, 99], [x - 6, 112]], ink, 3);
    } else if (state === "done" || (state === "idle" && Math.sin(t) > 0.7)) {
      stroke([[x - 7, 109], [x, 103], [x + 7, 109]], ink, 3);
    } else {
      oval(x, 105, 9, state === "idle" ? 5 : 13, "#fffaf0"); oval(x + (state === "thinking" ? 2 : 0), 107, 6, state === "idle" ? 4 : 9, ink);
      oval(x - 2, 102, 2.8, 3.5, "#fff"); oval(x + 3, 110, 1.5, 1.5, "#b4e9ff");
      if (typing) stroke([[x - 8, 88], [x + 6, 92]], skin.shade, 3);
    }
  }
  if (state === "waiting") oval(150, 133, 5, 6, ink);
  else {
    ctx.beginPath(); ctx.moveTo(131, 128); ctx.quadraticCurveTo(150, 139, 169, 128);
    ctx.quadraticCurveTo(155, 153, 138, 139); ctx.closePath(); ctx.fillStyle = ink; ctx.fill();
    oval(150, 141, 8, 3, "#f393a3");
    if (!whale) { ctx.beginPath(); ctx.moveTo(158, 132); ctx.lineTo(165, 131); ctx.quadraticCurveTo(165, 145, 158, 132); ctx.fillStyle = "#fff"; ctx.fill(); }
  }
  if (whale && (typing || state === "done")) {
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(150, 62); ctx.bezierCurveTo(150 + side * 4, 14, 150 + side * 36, 19, 150 + side * 42, 44 + Math.sin(t * 5) * 4);
      ctx.strokeStyle = "#8deaffbb"; ctx.lineWidth = 4; ctx.lineCap = "round"; ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const p = (t * 1.4 + i / 4) % 1;
        drop(150 + side * (23 + p * 32), 20 + p * p * 50, 2 + p, "#9beaffb0");
      }
    }
  }
  if (whale && state === "thinking") for (let i = 0; i < 4; i++) {
    const rise = (t * 16 + i * 15) % 64;
    ctx.save(); ctx.globalAlpha = 1 - rise / 70;
    oval(150 + Math.sin(t + i) * 17, 58 - rise, 4 + i * 1.5, 4 + i * 1.5, "#9beaff28");
    ctx.strokeStyle = "#b2eeff99"; ctx.lineWidth = 1; ctx.stroke(); oval(148 + Math.sin(t + i) * 17, 56 - rise, 1.5, 1.5, "#fff9"); ctx.restore();
  }
  if (state === "error") for (let i = 0; i < 5; i++) {
    const rise = (t * 28 + i * 8) % 40;
    ctx.save(); ctx.globalAlpha = (1 - rise / 40) * 0.6;
    oval(whale ? 150 + Math.sin(i + t) * 10 : 150 + (i % 2 ? -1 : 1) * (10 + rise / 2), (whale ? 58 : 120) - rise, 5 + rise / 5, 5 + rise / 6, "#41465c"); ctx.restore();
  }
  if (!whale && typing) for (let i = 0; i < 6; i++) {
    const p = (t * 2 + i / 6) % 1; const side = i % 2 ? -1 : 1;
    ctx.save(); ctx.globalAlpha = 1 - p;
    oval(150 + side * (57 + p * 26), 157 - p * 35, 2 + p * 3, 2 + p * 3, i % 3 ? "#ffc269" : "#ff8e60"); ctx.restore();
  }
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
