import type { AgentState } from "../types/agent";
import type { CatSkin } from "./skins";
import { animeGirls, type AnimeGirlId } from "./animeGirls";
import { canvasShapes } from "./canvasShapes";

export function drawAnimeGirl(ctx: CanvasRenderingContext2D, character: AnimeGirlId, skin: CatSkin, state: AgentState, t: number, headOnly = false) {
  const ink = "#28304b";
  const { shape, oval, curve, gradient, star } = canvasShapes(ctx, ink);
  const girl = animeGirls[character];
  const hair = gradient(skin.fur, skin.patch ?? skin.fur);
  const silk = gradient(skin.shade, skin.innerEar, 144, 208);
  const guofeng = character === "qwen-girl" || character === "ernie-girl";
  const straight = character === "glm-girl";
  const twin = character === "grok-girl";

  // Back props stay inside the same 300 × 280 footprint as the original maid.
  if (!headOnly && character === "gpt-girl") {
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(150, 141); ctx.scale(side, 1); ctx.rotate(Math.sin(t * 2) * 0.04);
      shape("M35 16 Q63 -2 84 -48 Q92 -14 73 6 L91 -9 Q91 19 65 25 L82 24 Q64 45 39 32 Z", "#edf6ff80", "#c3dded90", 1);
      curve("M43 23 Q64 7 80 -27 M54 21 L74 4", "#ffffff80", 1); ctx.restore();
    }
    curve("M191 183 C255 217 263 153 233 155 Q217 160 231 173", "#d6e0f1", 17);
    curve("M191 181 C255 215 263 151 233 153", "#f7f9ff", 11);
  }
  if (!headOnly && (character === "gemini-girl" || straight)) {
    ctx.save(); ctx.translate(207, 174); ctx.rotate(Math.sin(t * 2.3) * 0.15);
    if (straight) {
      shape("M-15 20 C24 45 63 14 42 -22 Q37 -34 29 -35 Q35 -9 19 -3 Q32 -7 28 4 Q13 15 -15 6 Z", hair);
      shape("M42 -22 Q37 -34 29 -35 Q35 -9 19 -3 L29 3 Q45 -4 42 -22 Z", "#f6f7ff", "#bfc9dc", 1);
    } else {
      curve("M-10 24 C29 38 52 2 36 -17 Q24 -28 23 -12", skin.innerEar, 15);
      curve("M-10 24 C29 38 52 2 36 -17", skin.fur, 10); star(23, -13, 6, "#fff1cc");
    }
    ctx.restore();
  }

  if (twin) {
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(150, 0); ctx.scale(side, 1); ctx.rotate(Math.sin(t * 3 + side) * 0.025);
      shape("M41 73 Q74 57 74 91 C67 114 83 132 74 152 C90 180 65 201 44 188 Q67 173 54 157 C42 140 62 117 47 105 Z", hair);
      curve("M65 91 C49 119 75 136 61 156 Q75 174 59 183", `${skin.patch}b0`, 2.5); ctx.restore();
    }
  } else {
    shape(straight
      ? "M98 81 Q150 37 202 81 L218 194 Q195 207 179 192 L120 192 Q99 205 83 193 Z"
      : "M99 80 C73 103 91 123 78 142 C65 160 84 168 74 182 Q82 200 104 188 Q117 207 134 191 Q151 204 169 191 Q189 207 205 188 Q228 198 228 179 C209 161 225 147 213 127 Q220 97 199 80 Z", hair);
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(150, 0); ctx.scale(side, 1);
      curve(straight ? "M49 95 L59 186 M37 114 L44 184" : "M49 100 C66 119 43 137 59 151 C71 164 51 178 60 184 M37 134 Q29 152 39 176", `${skin.patch}90`, 1.8);
      ctx.restore();
    }
  }

  if (!headOnly) {
  shape("M123 141 Q150 135 177 141 L193 195 Q150 212 107 195 Z", silk);
  shape(guofeng ? "M124 141 L170 147 L177 193 Q149 204 121 191 Z" : "M131 145 Q150 154 169 145 L178 189 Q150 202 122 189 Z", "#f7f4f0", "#cad2e5", 1);
  if (guofeng) {
    shape("M123 140 L166 158 L155 173 L120 149 Z M177 140 L140 164 L131 153 L171 137 Z", skin.shade, skin.innerEar, 1.4);
    curve("M150 170 L147 191 M153 169 L160 190", skin.innerEar, 2);
    for (const x of [122, 175]) curve(`M${x} 178 q-7 -7 -10 0 q0 6 10 1 q6 -6 11 0`, skin.innerEar, 1.2);
  } else {
    shape("M126 142 L149 151 L138 161 L123 151 Z M174 142 L151 151 L162 161 L177 151 Z", skin.shade, skin.innerEar, 1);
    shape("M150 154 Q132 141 135 158 L145 162 L141 177 L150 171 L157 177 L155 162 L166 157 Q169 142 150 154 Z", skin.innerEar, skin.innerEar, 1);
    for (let i = 0; i < 10; i++) oval(121 + i * 6.5, 190 + Math.sin(i / 9 * Math.PI) * 6, 4, 3, "#fdfbff");
    for (const x of [131, 168]) curve(`M${x} 163 L${x + (x < 150 ? -3 : 3)} 184`, `${skin.innerEar}90`, 1);
    if (character === "claude-girl" || twin) curve("M143 167 L156 173 L143 179 L156 185", character === "claude-girl" ? "#613c2d" : "#dcb270", 1.2);
  }
  if (character === "kimi-girl" || character === "gemini-girl") for (const x of [119, 178]) star(x, 173, 3, "#e9d9ff");

  }
  ctx.save(); ctx.translate(150, 113); ctx.rotate(state === "thinking" ? -0.075 : state === "tool" ? 0.035 : 0); ctx.translate(-150, -113);
  shape("M98 102 C87 73 108 48 136 46 Q185 38 202 77 L205 125 L96 125 Z", hair);
  oval(150, 112, 46, 38, skin.muzzle);
  oval(119, 132, 10, 4, "#f49cb36b"); oval(181, 132, 10, 4, "#f49cb36b");
  for (const x of [129, 171]) {
    if (state === "done" || (state === "idle" && Math.sin(t * 0.95) > 0.994)) {
      curve(`M${x - 9} 119 Q${x} ${state === "done" ? 101 : 125} ${x + 9} 119`, ink, 2.8);
    } else {
      oval(x, 118, 12, state === "waiting" ? 16 : 14, "#fffaff");
      const glance = state === "thinking" ? 2 : 0;
      const y = state === "tool" ? 122 : 118;
      oval(x + glance, y, 8.5, 12, gradient(ink, girl.eye, 104, 131));
      oval(x + glance, y - 3, 4, 8, ink);
      oval(x + glance, y + 7, 5, 2, `${girl.eye}bc`);
      oval(x - 3, 110, 3.5, 4, "#fff"); oval(x + 4, 123, 1.8, 2, "#fff");
      curve(`M${x - 12} 113 Q${x - 4} 100 ${x + 10} 108 M${x - 10} 108 L${x - 13} 104`, ink, 2.4);
      if (state === "coding") star(x + 6, 122, 3.8, "#f6fbff");
      if (state === "error") { oval(x, 131, 8, 2.5, "#bce9ffcc"); oval(x + (x < 150 ? -8 : 8), 136 + Math.sin(t * 6) * 2, 2, 4, "#c5edffb0"); }
    }
  }
  if (state === "error") {
    curve("M116 99 L137 107 M163 107 L184 99", ink, 2.5);
    curve("M142 140 Q150 134 158 140", "#ac647e", 1.8);
  } else if (state === "done" || state === "coding") {
    shape("M141 132 Q150 130 159 132 Q159 146 150 146 Q141 145 141 132 Z", "#a35477", "#a35477", 1);
    oval(150, 142, 5, 2.5, "#ffa7bd");
  } else if (state === "waiting") oval(150, 138, 5, 6, "#9d5e7d");
  else curve("M145 138 Q150 141 155 138", "#a7697d", 1.5);
  if (state === "thinking") curve("M116 100 Q125 95 135 99 M166 100 L180 102", ink, 1.5);

  // Side-swept bangs leave the luminous eyes clear; straight hair has a blunt fringe.
  shape(straight
    ? "M99 91 Q96 49 148 48 Q195 45 201 88 L194 112 L183 99 L177 104 L170 97 L164 103 L158 97 L150 103 L144 97 L137 103 L130 98 L121 105 L116 99 L104 122 Z"
    : "M99 91 C94 63 117 47 146 49 C179 44 200 62 201 89 L193 116 Q180 108 178 86 Q177 100 168 104 L161 97 Q159 109 151 109 Q142 104 138 91 Q135 105 124 107 L119 100 Q115 118 103 123 Z", hair);
  shape("M111 78 Q148 54 188 79 Q155 65 116 86 Z", "#ffffff32", "#ffffff00", 0);
  for (const side of [-1, 1]) {
    ctx.save(); ctx.translate(150, 0); ctx.scale(side, 1);
    shape(straight ? "M47 85 L54 91 L58 184 L45 177 L38 112 Z" : "M47 86 C63 105 43 124 52 140 C61 151 46 164 51 175 Q37 172 39 157 C26 142 44 127 37 113 Q36 96 47 86 Z", hair);
    curve(straight ? "M47 110 L51 174" : "M47 110 C37 131 51 136 45 148 M46 154 Q41 162 46 168", `${skin.patch}b0`, 1.6); ctx.restore();
  }

  switch (character) {
    case "gpt-girl":
      for (const side of [-1, 1]) {
        ctx.save(); ctx.translate(150, 0); ctx.scale(side, 1);
        shape("M32 65 C24 47 43 46 39 26 Q59 40 45 59 L46 68 Z", "#f6f8ff", "#a1b2ce", 1.3);
        curve("M35 59 Q44 52 45 42", "#c9d8e8", 1); star(49, 81, 4, "#eaf5ff"); ctx.restore();
      }
      curve("M119 62 Q150 46 181 62", "#d4dfed", 2); star(150, 55, 5, "#ffffff"); break;
    case "claude-girl":
      shape("M192 71 Q176 54 175 72 L185 81 L178 93 L190 88 L201 94 L196 80 Q211 62 192 71 Z", "#613c2d", "#452b26", 1);
      oval(191, 79, 3, 4, "#d6b788"); break;
    case "gemini-girl": case "glm-girl":
      for (const side of [-1, 1]) {
        ctx.save(); ctx.translate(150, 0); ctx.scale(side, 1);
        shape("M27 62 L52 37 Q63 49 58 79 Z", hair);
        shape("M37 60 L51 47 L54 69 Z", character === "glm-girl" ? "#aba8ba" : "#d9a5ec", ink, 0.5); ctx.restore();
      }
      if (straight) { curve("M116 67 Q150 46 184 67", "#e1e7f0", 2); shape("M174 77 L183 70 L188 79 L180 85 Z", "#fff8ee", "#aaaec4", 1); }
      else { star(104, 83, 9, "#fff0c4"); star(114, 74, 4, "#fdfaff"); } break;
    case "grok-girl":
      for (const side of [-1, 1]) {
        ctx.save(); ctx.translate(150, 0); ctx.scale(side, 1);
        shape("M40 64 Q46 41 69 48 L61 59 L71 68 L57 70 L60 80 Z", "#281e2d");
        curve("M46 62 L61 53 L55 66 L62 70", "#ae3f5b", 2); ctx.restore();
      }
      shape("M131 52 L129 36 L140 43 L150 28 L160 43 L171 36 L169 52 Z", "#d8ae61", "#876533", 1.2);
      oval(150, 45, 3, 4, "#be4e69"); break;
    case "qwen-girl":
      oval(193, 73, 17, 17, hair); curve("M182 67 Q201 58 202 78 M180 75 Q192 61 202 72", `${skin.patch}a0`, 1.4);
      shape("M190 79 Q177 64 177 79 L186 86 L179 103 L190 97 L197 103 L195 85 Q210 69 199 74 Z", "#a8d7ff", "#3868ae", 1);
      oval(191, 83, 3, 3, "#fff1cd"); break;
    case "kimi-girl":
      shape("M190 53 C166 50 166 78 190 77 Q174 69 190 53 Z", "#fff2c6", "#bfabd8", 1);
      star(199, 68, 5, "#fff8e0"); curve("M102 76 Q146 38 181 61", "#eeedff", 2); break;
    case "ernie-girl":
      curve("M171 67 L198 52", "#b6d2d5", 2);
      for (let i = 0; i < 3; i++) shape(`M${178 + i * 7} ${63 - i * 4} q-11 -13 -12 -3 q2 6 12 3 q7 -13 11 -7 q-2 7 -11 7`, "#80b7b6", "#80b7b6", 0.6);
      oval(187, 73, 3, 4, "#e9f3ff"); break;
  }
  ctx.restore();
}

export function drawGirlDesk(ctx: CanvasRenderingContext2D, character: AnimeGirlId, skin: CatSkin) {
  const { shape, curve, oval } = canvasShapes(ctx, "#51617c");
  if (character === "claude-girl") {
    shape("M230 185 L253 190 L249 202 L227 196 Z", "#613c2d", "#b88662", 1);
    curve("M229 194 L250 199 M234 188 L251 192", "#f1d8ad", 1.5);
    oval(240, 193, 1.3, 1.3, "#edc57d");
  } else if (character === "qwen-girl") {
    shape("M234 202 L219 180 Q238 167 256 184 Z", "#f4f8ff", skin.innerEar, 1);
    for (let i = 0; i < 5; i++) curve(`M234 201 L${221 + i * 8} ${180 + Math.abs(i - 2) * 2}`, "#6598d2", 1);
    curve("M222 184 Q239 175 251 186", "#3868ae", 2);
  } else if (character === "ernie-girl") {
    shape("M225 185 L252 191 L249 201 L222 195 Z", "#e5edf5", "#7b9ebc", 1);
    curve("M224 185 L221 195 M253 191 L250 201", "#31588a", 3);
    curve("M229 189 L246 193 M231 192 L244 195", "#4b7bc0", 1);
  }
}
