import type { AgentState } from "../types/agent";
import type { CatSkin } from "./skins";

export function drawCreatureBody(ctx: CanvasRenderingContext2D, whale: boolean, skin: CatSkin, state: AgentState, t: number, headOnly = false) {
  const ink = whale ? "#283455" : "#98671e";
  const midtone = skin.patch ?? skin.fur;
  const typing = state === "coding";
  function shape(d: string, fill: string | CanvasGradient, outline = ink, width = 1.5) {
    const path = new Path2D(d);
    ctx.fillStyle = fill; ctx.fill(path); ctx.strokeStyle = outline; ctx.lineWidth = width; ctx.lineJoin = "round"; ctx.stroke(path);
  }
  function oval(x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
  }
  function curve(d: string, color: string, width = 2) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = "round"; ctx.stroke(new Path2D(d));
  }
  const blink = state === "idle" && Math.sin(t * 0.95) > 0.994;

  if (whale) {
    const hair = ctx.createLinearGradient(0, 50, 0, 193);
    hair.addColorStop(0, skin.fur); hair.addColorStop(0.48, midtone); hair.addColorStop(1, skin.innerEar);
    if (!headOnly) {
    ctx.save(); ctx.translate(210, 170); ctx.rotate(Math.sin(t * 2.5) * 0.12);
    shape("M-24 14 C15 29 36 9 31 -12 C16 -15 13 -28 15 -39 C26 -35 34 -30 36 -23 C42 -32 52 -33 62 -37 C62 -20 49 -10 40 -10 C43 22 12 42 -25 30 Z", skin.fur);
    curve("M-11 26 C14 30 33 11 34 -6", midtone, 2); ctx.restore();
    }
    // Long waves stay behind the face and apron, with separate cyan-tipped locks.
    shape("M99 84 C77 101 90 120 78 139 C65 157 84 166 72 178 C79 183 88 181 93 177 C86 194 105 204 117 189 C129 204 142 191 150 191 C168 204 179 193 184 188 C202 203 223 189 215 178 C228 181 232 172 227 167 C211 158 226 144 214 130 C209 116 218 99 200 82 Z", hair);
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(150, 0); ctx.scale(side, 1);
      curve("M43 103 C65 123 43 140 60 151 C68 158 56 171 62 178 M47 133 C32 150 52 162 42 181", `${skin.innerEar}85`, 2);
      ctx.restore();
    }
    if (!headOnly) {
    shape("M122 143 Q150 134 178 143 L190 188 Q150 204 110 188 Z", skin.shade);
    shape("M130 146 Q150 151 170 146 L177 182 Q150 194 123 182 Z", "#f6f7ff", "#d6def1");
    for (let i = 0; i < 9; i++) oval(125 + i * 6.3, 183 + Math.sin(i / 8 * Math.PI) * 5, 4, 3, "#fff");
    curve("M132 160 L130 178 M168 160 L170 178", "#c6d3ea", 1);
    // Tiny whale embroidery remains visible just above the keyboard.
    shape("M143 174 C139 167 154 166 156 173 Q161 173 160 169 L165 168 Q165 177 156 177 Q145 181 143 174 Z", skin.fur, skin.fur, 0.5);
    oval(147, 172, 0.7, 0.7, "#fff");
    shape("M128 141 L149 148 L139 158 L127 150 Z M172 141 L151 148 L161 158 L173 150 Z", "#fffafa", "#d3dcee");
    shape("M150 151 Q139 143 138 151 L140 158 L149 155 L151 164 L155 163 L153 155 L162 158 L164 151 Q160 144 150 151 Z", skin.shade);

    }
    ctx.save(); ctx.translate(150, 116); ctx.rotate(state === "thinking" ? -0.075 : state === "tool" ? 0.035 : 0); ctx.translate(-150, -116);
    shape("M98 103 C88 78 104 52 132 48 C163 37 193 52 204 79 L202 124 L96 124 Z", hair);
    // Whale-fin ears, feathered inner edges, and sky-blue ribbon pins.
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(150, 0); ctx.scale(side, 1);
      shape("M45 88 Q65 88 84 113 Q62 118 44 106 Z", skin.fur);
      shape("M48 102 Q63 112 78 111 L72 115 L65 113 L60 115 L54 111 L48 111 Z", "#bddbf0", "#bddbf0", 0.5);
      ctx.restore();
    }
    oval(150, 111, 47, 38, skin.muzzle);
    oval(119, 132, 11, 5, "#ff9fb270"); oval(181, 132, 11, 5, "#ff9fb270");
    for (const x of [129, 171]) {
      if (state === "done" || blink) {
        curve(`M${x - 9} 118 Q${x} ${state === "done" ? 101 : 123} ${x + 9} 118`, ink, 2.8);
      } else {
        oval(x, 117, 12, state === "waiting" ? 16 : 14, "#fffaff");
        const iris = ctx.createLinearGradient(0, 103, 0, 132);
        iris.addColorStop(0, "#263b7c"); iris.addColorStop(0.55, "#3c79cb"); iris.addColorStop(1, "#8ce5ff");
        const glance = state === "thinking" ? 2 : 0;
        oval(x + glance, state === "tool" ? 121 : 118, 8.5, 12, iris);
        oval(x + glance, 115 + (state === "tool" ? 3 : 0), 4, 8, "#202e59");
        oval(x - 3, 110, 3.5, 4, "#fff"); oval(x + 4, 122, 1.8, 2, "#fff");
        curve(`M${x - 12} 113 Q${x - 4} 99 ${x + 10} 108 M${x - 10} 108 L${x - 13} 104`, ink, 2.4);
        if (state === "error") oval(x, 130, 8, 2.5, "#b6eaffc0");
        if (typing) {
          curve(`M${x + 7} 119 L${x + 7} 125 M${x + 4} 122 L${x + 10} 122`, "#d8fbff", 1.4);
        }
      }
    }
    if (state === "error") {
      curve("M116 99 L136 105 M164 105 L184 99", ink, 2.5);
      curve("M143 140 Q150 134 157 140", "#b9677d", 1.8);
      oval(116, 136, 9, 4, "#ff9fb270"); oval(184, 136, 9, 4, "#ff9fb270");
    } else if (state === "done" || typing) {
      shape(state === "done" ? "M139 131 Q150 128 161 131 Q160 149 150 149 Q140 147 139 131 Z" : "M143 133 Q150 131 157 133 Q157 144 150 144 Q143 143 143 133 Z", "#a34f72", "#a34f72", 1);
      oval(150, state === "done" ? 144 : 141, state === "done" ? 7 : 4, 2.5, "#ffa4b5");
    } else if (state === "waiting") oval(150, 138, 5, 6, "#9f5e79");
    else curve("M145 138 Q150 141 155 138", "#a7697d", 1.5);
    if (state === "thinking") curve("M117 99 Q125 94 133 98 M166 99 L180 101", ink, 1.5);

    // Layered bangs taper between the eyes; the crescent gloss follows the crown.
    shape("M99 92 C96 64 116 48 145 50 C177 45 199 61 202 88 L193 117 Q181 111 179 86 Q178 99 170 103 L163 97 Q160 109 151 110 Q143 104 138 91 Q136 104 125 107 L119 99 Q115 118 103 124 Q96 112 99 92 Z", hair);
    shape("M109 80 Q148 56 188 81 Q157 67 117 88 Z", "#a5d7ff3b", "#a5d7ff00", 0);
    for (const x of [126, 135, 146, 158, 174]) oval(x, 76 + Math.abs(149 - x) * 0.13, 2.3, 3.3, "#c4e5ff38");
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(150, 0); ctx.scale(side, 1);
      shape("M47 88 C61 106 42 127 52 142 C59 151 45 166 49 173 Q36 171 39 155 C26 143 44 129 36 114 Q37 98 47 88 Z", hair);
      curve("M48 110 C36 131 51 137 45 148 M46 153 Q41 162 46 168", `${skin.innerEar}a0`, 1.7);
      ctx.restore();
    }
    curve("M99 91 C100 35 198 35 201 91", "#263650", 8);
    for (let i = 0; i < 11; i++) {
      const angle = Math.PI + i * Math.PI / 10;
      ctx.save(); ctx.translate(150 + Math.cos(angle) * 50, 92 + Math.sin(angle) * 43); ctx.rotate(angle + Math.PI / 2);
      shape("M-6 4 L-7 -3 Q-8 -10 0 -10 Q8 -10 7 -3 L6 4 Z", "#fffdf6", "#b8c7e0", 1); ctx.restore();
    }
    curve("M101 91 C101 40 199 40 199 91", "#f5f4ff", 2);
    if (state === "error") curve("M118 102 L137 109 M163 109 L182 102", ink, 2.3);
    for (const x of [101, 199]) {
      ctx.save(); ctx.translate(x, 91); ctx.rotate(x < 150 ? -0.2 : 0.2);
      shape("M0 0 Q-15 -13 -13 4 L-11 10 L0 5 L11 10 Q17 -11 11 -8 Z", skin.innerEar, "#406b9d", 1.2);
      oval(0, 2, 3, 4, "#b9e9ff"); ctx.restore();
    }
    const sway = Math.sin(t * 2.8) * 3;
    shape(`M145 48 C147 27 ${121 + sway} 20 ${119 + sway} 41 C124 30 137 32 139 49 Z`, skin.fur);
    if (state === "tool") curve("M125 86 L139 88 M153 87 L169 85", "#85f1ca80", 1.8);
    ctx.restore();
    if (state === "thinking") for (let i = 0; i < 3; i++) {
      const rise = (t * 12 + i * 14) % 43;
      ctx.save(); ctx.globalAlpha = 1 - rise / 55;
      oval(223 + Math.sin(t + i) * 9, 95 - rise, 4 + i * 2, 4 + i * 2, "#9beaff25");
      ctx.strokeStyle = "#b2eeff99"; ctx.lineWidth = 1; ctx.stroke();
      oval(221 + Math.sin(t + i) * 9, 93 - rise, 1.3, 1.3, "#ffffffb0"); ctx.restore();
    }
    if (typing) for (let i = 0; i < 4; i++) {
      const x = 81 + i * 47; const y = 147 + Math.sin(t * 5 + i) * 7;
      curve(`M${x - 3} ${y} L${x + 3} ${y} M${x} ${y - 4} L${x} ${y + 4}`, skin.innerEar, 1.6);
    }
  } else {
    // One continuous dome-to-hips outline: no neck, horns, or dorsal spikes.
    const body = ctx.createRadialGradient(125, 83, 3, 153, 137, 96);
    body.addColorStop(0, skin.fur); body.addColorStop(0.56, midtone); body.addColorStop(1, skin.shade);
    shape(headOnly ? "M150 53 C174 51 184 63 188 85 C190 105 185 126 150 127 C115 126 109 105 111 86 C114 66 125 53 150 53 Z" : "M150 53 C174 51 184 63 188 85 C192 106 205 116 214 140 C227 170 217 196 197 206 C176 217 125 218 102 206 C79 194 73 172 85 142 C95 118 107 106 111 86 C114 66 125 53 150 53 Z", body, `${skin.shade}b0`, 1.2);
    const belly = ctx.createRadialGradient(138, 150, 4, 150, 163, 54);
    belly.addColorStop(0, skin.muzzle); belly.addColorStop(0.7, skin.muzzle); belly.addColorStop(1, "#e5d2b8");
    if (!headOnly) oval(150, 166, 51, 43, belly);
    curve("M119 75 Q123 60 142 60", `${skin.fur}80`, 3);
    for (const x of [127, 173]) {
      oval(x, 85, 12, 15, "#77c97e"); oval(x, 84, 10.5, 13, skin.innerEar);
      if (blink || state === "done") curve(`M${x - 7} 87 Q${x} ${state === "done" ? 76 : 91} ${x + 7} 87`, "#28392c", 2.5);
      else {
        oval(x, 85, 7.6, 10, "#fff9e9");
        oval(x + (state === "thinking" ? 2 : 0), 86 + (state === "tool" ? 2 : 0), 6, state === "waiting" ? 9 : 8, "#17271e");
        oval(x - 1.8, 81.5, 2.4, 3, "#fff"); oval(x + 2, 89, 1, 1.2, "#b1ddba");
      }
      if (typing || state === "error") curve(`M${x - 8} ${x < 150 ? 67 : 72} L${x + 8} ${x < 150 ? 72 : 67}`, "#916121", 2.2);
    }
    if (state === "done") {
      shape("M134 105 Q150 111 166 105 Q164 124 150 124 Q137 123 134 105 Z", "#67432b", "#895721", 1);
      oval(150, 119, 9, 3, "#ec9b88");
    } else if (state === "waiting") oval(150, 109, 5, 6, "#67432b");
    else if (state === "error") curve("M137 109 Q141 104 145 109 T153 109 T163 109", "#76502c", 1.7);
    else curve("M135 107 Q150 112 165 107", "#76502c", 1.6);
    if (typing) for (let i = 0; i < 3; i++) {
      const p = (t * 2 + i / 3) % 1;
      ctx.save(); ctx.globalAlpha = 1 - p;
      oval(216 + p * 13, 126 + p * 17, 2, 3, "#c6f2ff"); ctx.restore();
    }
  }
}

export function drawCreatureHand(ctx: CanvasRenderingContext2D, whale: boolean, skin: CatSkin, side: number, x: number, y: number, bounce: number) {
  const rootX = 150 + side * (whale ? 32 : 49);
  const rootY = (whale ? 156 : 142) + bounce;
  ctx.save();
  const arm = new Path2D(`M${rootX - 10} ${rootY} Q${rootX - 14} ${y + 6} ${x - 8} ${y + 4} Q${x} ${y + 12} ${x + 8} ${y + 4} Q${rootX + 14} ${y - 5} ${rootX + 10} ${rootY} Q${rootX} ${rootY - 16} ${rootX - 10} ${rootY} Z`);
  const color = ctx.createLinearGradient(rootX, rootY, x, y + 10);
  color.addColorStop(0, whale ? skin.shade : skin.fur);
  color.addColorStop(0.6, whale ? skin.fur : skin.patch ?? skin.fur);
  color.addColorStop(1, whale ? skin.shade : "#5c4a3c");
  ctx.fillStyle = color; ctx.fill(arm); ctx.strokeStyle = whale ? "#283455" : `${skin.shade}99`; ctx.lineWidth = 1.2; ctx.stroke(arm);
  ctx.translate(x, y); ctx.rotate(side * -0.18);
  if (whale) {
    ctx.fillStyle = "#fffdf7"; ctx.beginPath(); ctx.roundRect(-13, -10, 26, 11, 4); ctx.fill();
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.ellipse(-10 + i * 5, 0, 3, 3, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = "#c0cee5"; ctx.lineWidth = 1; ctx.stroke(new Path2D("M-9 -7 L-9 -3 M-3 -7 L-3 -3 M3 -7 L3 -3 M9 -7 L9 -3"));
    ctx.fillStyle = skin.muzzle; ctx.beginPath(); ctx.ellipse(0, 6, 9, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#d997a2"; ctx.lineWidth = 0.7; ctx.stroke();
  } else {
    const paw = ctx.createLinearGradient(0, -7, 0, 10); paw.addColorStop(0, "#6c5945"); paw.addColorStop(1, "#3f3229");
    ctx.fillStyle = paw; ctx.beginPath(); ctx.ellipse(0, 2, 11, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#b1a08460"; ctx.lineWidth = 1; ctx.stroke(new Path2D("M-4 3 L-4 7 M3 3 L3 7"));
  }
  ctx.restore();
}
