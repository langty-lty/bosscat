import type { AgentState } from "../types/agent";
import type { CatSkin } from "./skins";
import { canvasShapes } from "./canvasShapes";

export function drawLobster(ctx: CanvasRenderingContext2D, skin: CatSkin, state: AgentState, t: number, headOnly = false) {
  const { shape, oval, curve, gradient } = canvasShapes(ctx, "#9e2f1e");
  const red = gradient(state === "error" ? "#ff634d" : skin.fur, state === "error" ? "#d92d25" : skin.patch ?? "#e85a3c");
  if (!headOnly) {
  ctx.save(); ctx.translate(200, 162); ctx.rotate(Math.sin(t * 2.5) * 0.1);
  shape("M-13 31 C29 39 47 7 32 -18 L17 -22 C26 5 14 16 -10 13 Z", red);
  shape("M17 -19 Q4 -30 11 -43 Q23 -44 29 -32 Q24 -51 39 -51 Q51 -44 42 -29 Q56 -42 63 -30 Q61 -15 34 -11 Z", red);
  curve("M5 24 L12 37 M18 18 L29 28 M25 8 L40 14 M28 -3 L43 -1", "#9e2f1e90", 2); ctx.restore();
  oval(150, 160, 45, 43, red);
  for (let i = 0; i < 3; i++) curve(`M122 ${154 + i * 13} Q150 ${165 + i * 13} 179 ${154 + i * 13}`, "#9e2f1e70", 2);
  }
  oval(150, 106, 57, 43, red);
  oval(132, 85, 23, 10, "#ffdfbf35");
  for (const side of [-1, 1]) {
    ctx.save(); ctx.translate(150, 0); ctx.scale(side, 1);
    curve(`M18 71 C14 41 ${52 + Math.sin(t * 3) * 6} 43 58 59 C62 73 46 77 46 64`, skin.shade, 3);
    curve("M30 84 L35 68", skin.shade, 7);
    oval(35, 68, 12, 14, "#fff3df");
    if (state === "done" || (state === "idle" && Math.sin(t * 0.95) > 0.994)) curve("M28 70 Q35 60 42 70", "#281e21", 2.5);
    else if (state === "error") curve("M29 63 L41 74 M41 63 L29 74", "#281e21", 2.5);
    else { oval(state === "thinking" ? 33 : 35, state === "tool" ? 71 : 68, 8, state === "waiting" ? 12 : 10, "#231f27"); oval(32, 64, 3, 3.5, "#fff"); }
    oval(42, 112, 9, 4, "#ffb38f85"); ctx.restore();
  }
  if (state === "waiting") oval(150, 123, 5, 7, "#7b2d29");
  else if (state === "error") curve("M137 128 Q150 116 163 128", "#6c2525", 2.5);
  else curve("M136 120 Q150 135 164 120", "#7b2d29", 2.5);
  if (state === "error") for (let i = 0; i < 3; i++) {
    const rise = (t * 23 + i * 13) % 39;
    oval(134 + i * 17 + Math.sin(t + i) * 5, 63 - rise, 7 + rise / 5, 9, `rgba(30,24,29,${(1 - rise / 40) * 0.65})`);
  }
}

export function drawLobsterClaw(ctx: CanvasRenderingContext2D, skin: CatSkin, side: number, x: number, y: number, bounce: number, state: AgentState, t: number) {
  const { shape, oval, curve, gradient } = canvasShapes(ctx, "#9e2f1e");
  curve(`M${150 + side * 38} ${143 + bounce} Q${150 + side * 70} 161 ${x} ${y}`, skin.shade, 15);
  curve(`M${150 + side * 38} ${141 + bounce} Q${150 + side * 69} 158 ${x} ${y}`, skin.fur, 10);
  ctx.save(); ctx.translate(x, y); ctx.rotate(side * -0.3);
  const gap = state === "coding" ? 3 + (Math.sin(t * 38 + side) + 1) * 5 : 5 + Math.sin(t * 3) * 2;
  shape(`M0 14 C-25 14 -27 -7 -15 -22 Q-10 -29 -4 -30 L-3 -${gap} Q0 2 4 -${gap} L8 -30 Q25 -18 23 -1 C22 11 12 18 0 14 Z`, gradient(skin.fur, skin.patch ?? "#e85a3c", -30, 20));
  oval(-12, -5, 5, 9, "#ffd8bf65"); curve("M-6 10 Q1 15 12 8", "#9e2f1e85", 1.3); ctx.restore();
}
