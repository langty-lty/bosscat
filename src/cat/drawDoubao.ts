import type { AgentState } from "../types/agent";
import type { CatSkin } from "./skins";
import { canvasShapes } from "./canvasShapes";

export function drawDoubao(ctx: CanvasRenderingContext2D, skin: CatSkin, state: AgentState, t: number, headOnly = false) {
  const { shape, oval, curve, gradient } = canvasShapes(ctx, "#98671e");
  const body = ctx.createRadialGradient(125, 83, 3, 153, 137, 96);
  body.addColorStop(0, skin.fur); body.addColorStop(0.56, skin.patch ?? skin.fur); body.addColorStop(1, "#f0ad22");
  if (!headOnly) {
  shape("M150 53 C174 51 184 63 188 85 C192 106 205 116 214 140 C227 170 217 196 197 206 C176 217 125 218 102 206 C79 194 73 172 85 142 C95 118 107 106 111 86 C114 66 125 53 150 53 Z", body, `${skin.shade}b0`, 1.2);
  const belly = ctx.createRadialGradient(138, 150, 4, 150, 163, 54);
  belly.addColorStop(0, "#f4e7d4"); belly.addColorStop(0.75, skin.muzzle); belly.addColorStop(1, "#e5d2b8");
  oval(150, 166, 51, 43, belly);
  }
  // A continuous cheek-length bob and a separate side sweep frame the round face.
  const hair = gradient("#4a3222", "#382418", 50, 114);
  shape("M106 94 C103 65 119 45 149 46 C177 43 197 62 196 87 L202 113 Q194 123 181 115 L178 81 Q151 67 126 83 L120 116 Q107 120 99 111 Z", hair, "#382418");
  oval(150, 91, 34, 29, body);
  for (const x of [132, 168]) {
    curve(`M${x - 7} 76 Q${x} ${state === "error" ? 82 : 71} ${x + 7} 76`, "#51301e", 2);
    if (state === "done" || (state === "idle" && Math.sin(t * 0.95) > 0.994)) curve(`M${x - 6} 90 Q${x} ${state === "done" ? 80 : 94} ${x + 6} 90`, "#382418", 2.5);
    else {
      oval(x + (state === "thinking" ? 2 : 0), state === "tool" ? 90 : 87, 6.7, state === "waiting" ? 9 : 8, gradient("#271911", "#694630", 78, 99));
      oval(x - 2, 84, 2.2, 2.8, "#fffef5"); oval(x + 2, 91, 1, 1, "#eecda0");
    }
  }
  oval(122, 99, 7, 3.5, "#ee8e7680"); oval(178, 99, 7, 3.5, "#ee8e7680");
  if (state === "waiting") oval(150, 105, 4, 5, "#76502c");
  else if (state === "error") curve("M140 109 Q150 101 160 109", "#76502c", 2);
  else curve("M139 103 Q150 113 161 103", "#76502c", 1.8);
  shape("M108 83 C105 57 126 45 152 47 C174 44 191 59 192 78 Q175 64 167 64 C150 65 140 82 119 84 L116 102 L109 111 Z", hair, "#382418");
  curve("M117 71 Q133 50 157 53 M162 56 Q180 58 185 69", "#79533c80", 2.5);
}
