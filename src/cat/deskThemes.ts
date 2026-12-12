import type { AgentState } from "../types/agent";

export const DESK_THEME_IDS = ["cyber-neon", "mac-minimal", "retro-cream", "sakura-desk"] as const;
export type DeskThemeId = (typeof DESK_THEME_IDS)[number];

/** All materials belong to the workstation; character fur and provider colors stay independent. */
export interface DeskThemePalette {
  readonly id: DeskThemeId;
  readonly name: string;
  readonly useSkinDesk: boolean;
  readonly desk: { surface: string; bevel: string; edge: string; highlight: string; trim: string; leg: string; legShade: string; foot: string; grain?: string };
  readonly mat: { fill: string; edge: string; stitch: string };
  readonly keyboard: {
    case: string; rim: string; plate: string; keyFace: string; keyShade: string; keyHighlight: string; legend: string;
    esc: string; enter: string; space: string; secondary: string; active: string; pudding: string;
    underglow: readonly [string, string, string];
  };
  readonly laptop: { shell: string; face: string; rim: string; hinge: string; base: string; emblem: string };
  readonly mouse: { shell: string; shade: string; rim: string; wheel: string; light: string };
  readonly mug: { body: string; shade: string; rim: string; coffee: string; latte: string; detail: string; steam: string };
}

const THEMES: Record<DeskThemeId, DeskThemePalette> = {
  "cyber-neon": {
    id: "cyber-neon", name: "赛博霓虹电竞", useSkinDesk: true,
    desk: { surface: "#222d48", bevel: "#39445f", edge: "#161d31", highlight: "#66738e", trim: "#63ddff", leg: "#263149", legShade: "#141d30", foot: "#4b5a72" },
    mat: { fill: "#161f32", edge: "#34435d", stitch: "#60718b" },
    keyboard: { case: "#172036", rim: "#3b4b75", plate: "#0c1426", keyFace: "#66799c", keyShade: "#28364e", keyHighlight: "#a0b3d0", legend: "#e1ecfa", esc: "#ff827f", enter: "#a49aff", space: "#65dcd5", secondary: "#8e9abd", active: "#effaff", pudding: "#647ba4", underglow: ["#63ddff", "#ad99ff", "#ff9dc8"] },
    laptop: { shell: "#354158", face: "#1d2a42", rim: "#8e9bb2", hinge: "#0c1322", base: "#8492ac", emblem: "#63ddff" },
    mouse: { shell: "#36435f", shade: "#172036", rim: "#7786a4", wheel: "#111b2c", light: "#63ddff" },
    mug: { body: "#c9d5e2", shade: "#8192a9", rim: "#f1f5fa", coffee: "#55382e", latte: "#f7dbab", detail: "#617693", steam: "#eef3ff" },
  },
  "mac-minimal": {
    id: "mac-minimal", name: "Mac 银黑极简", useSkinDesk: false,
    desk: { surface: "#343941", bevel: "#525861", edge: "#252931", highlight: "#969da5", trim: "#c6d7e2", leg: "#424952", legShade: "#262c33", foot: "#727b85" },
    mat: { fill: "#252b31", edge: "#454d56", stitch: "#646b72" },
    keyboard: { case: "#b7bfc8", rim: "#edf2f6", plate: "#79828c", keyFace: "#3c454f", keyShade: "#20272e", keyHighlight: "#87929d", legend: "#ecf2f6", esc: "#606d78", enter: "#707f8b", space: "#596976", secondary: "#53606b", active: "#e7f6ff", pudding: "#8796a3", underglow: ["#c5d9e5", "#eff6fa", "#b8cbd7"] },
    laptop: { shell: "#adb6c1", face: "#8794a4", rim: "#f3f7fa", hinge: "#363e48", base: "#d7dee5", emblem: "#f5fbff" },
    mouse: { shell: "#e0e6eb", shade: "#8a98a5", rim: "#ffffff", wheel: "#abb9c4", light: "#d6f2ff" },
    mug: { body: "#30363e", shade: "#171e26", rim: "#77838f", coffee: "#493128", latte: "#f6ddba", detail: "#9babb8", steam: "#d9e4ee" },
  },
  "retro-cream": {
    id: "retro-cream", name: "复古奶油 HHKB", useSkinDesk: false,
    desk: { surface: "#866043", bevel: "#bf9169", edge: "#563c2e", highlight: "#dbb58b", trim: "#d1aa72", leg: "#624936", legShade: "#3f3028", foot: "#b29168", grain: "#4d302329" },
    mat: { fill: "#314b43", edge: "#20372f", stitch: "#9da18a" },
    keyboard: { case: "#d9cbb0", rim: "#fff0d2", plate: "#867d69", keyFace: "#f0e4c9", keyShade: "#b1a083", keyHighlight: "#fff9e9", legend: "#625849", esc: "#ca8068", enter: "#91a77e", space: "#9eb58b", secondary: "#c5c1a1", active: "#fffae8", pudding: "#dfceaa", underglow: ["#e8b777", "#d0c68e", "#f1cd9c"] },
    laptop: { shell: "#c1ae90", face: "#ab987e", rim: "#f2dec0", hinge: "#594c3e", base: "#e2ceb0", emblem: "#fff0d1" },
    mouse: { shell: "#eee0bf", shade: "#b5a186", rim: "#fff4dc", wheel: "#8e9a77", light: "#e5bd7f" },
    mug: { body: "#d3b899", shade: "#a27f65", rim: "#f7e3c3", coffee: "#684333", latte: "#ffe5b6", detail: "#817c5b", steam: "#fff0da" },
  },
  "sakura-desk": {
    id: "sakura-desk", name: "樱花甜酷桌搭", useSkinDesk: false,
    desk: { surface: "#d4b8ca", bevel: "#f0dce8", edge: "#a67d9b", highlight: "#fff0f7", trim: "#ffb8d9", leg: "#ad8ea8", legShade: "#795f7e", foot: "#edd4e5" },
    mat: { fill: "#79596f", edge: "#5f465d", stitch: "#d4a0ba" },
    keyboard: { case: "#f4e9f0", rim: "#fffaff", plate: "#b798b5", keyFace: "#f4d9e8", keyShade: "#bc94b4", keyHighlight: "#fff6fc", legend: "#7b587a", esc: "#ee9dbf", enter: "#b7a2e2", space: "#efa7cd", secondary: "#cfb8eb", active: "#fff8ff", pudding: "#e7c7ee", underglow: ["#ff9bc9", "#e6b2ff", "#ffbddc"] },
    laptop: { shell: "#c9adbf", face: "#b58fa9", rim: "#ffe7f5", hinge: "#725a73", base: "#eed5e4", emblem: "#fff0fc" },
    mouse: { shell: "#f8deed", shade: "#c394b5", rim: "#fff4fd", wheel: "#bca4d9", light: "#ffa6d2" },
    mug: { body: "#efd2df", shade: "#ba8caa", rim: "#fff3f5", coffee: "#ac6d6d", latte: "#fff1d8", detail: "#d781a4", steam: "#fff2fa" },
  },
};

export function isDeskThemeId(value: unknown): value is DeskThemeId {
  return typeof value === "string" && (DESK_THEME_IDS as readonly string[]).includes(value);
}

export function getDeskTheme(id?: string): DeskThemePalette {
  return THEMES[isDeskThemeId(id) ? id : "cyber-neon"];
}

function round(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number, fill: string) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, radius); ctx.fillStyle = fill; ctx.fill();
}

type Key = readonly [legend: string, units: number, accent?: "esc" | "enter" | "space" | "secondary"];
const FULL_ROWS: readonly (readonly Key[])[] = [
  [["Esc", 1, "esc"], ["1", 1], ["2", 1], ["3", 1], ["4", 1], ["5", 1], ["6", 1], ["7", 1], ["8", 1], ["9", 1], ["0", 1], ["⌫", 1.7, "secondary"]],
  [["Tab", 1.4, "secondary"], ["A", 1], ["S", 1], ["D", 1], ["F", 1], ["G", 1], ["H", 1], ["J", 1], ["K", 1], ["L", 1], ["⏎", 1.7, "enter"]],
  [["Ctrl", 1.2, "secondary"], ["⌥", 1, "secondary"], ["", 5, "space"], ["Fn", 1, "secondary"], ["←", 1], ["↓", 1], ["↑", 1], ["→", 1]],
];
const MINI_ROWS: readonly (readonly Key[])[] = [
  [["Esc", 1, "esc"], ["Q", 1], ["W", 1], ["E", 1], ["R", 1], ["T", 1], ["Y", 1], ["⌫", 1.5, "secondary"]],
  [["Ctrl", 1], ["⌥", 1], ["", 3.8, "space"], ["Fn", 1], ["←", 1], ["↓", 1], ["↑", 1], ["⏎", 1.5, "enter"]],
];
const SIDE_ROWS: readonly (readonly Key[])[] = [FULL_ROWS[0], [
  ["Ctrl", 1], ["⌥", 1], ["A", 1], ["S", 1], ["", 3.8, "space"], ["J", 1], ["K", 1], ["Fn", 1], ["←", 1], ["↓", 1], ["↑", 1], ["⏎", 1.5, "enter"],
]];

interface KeyboardOptions {
  x?: number; y?: number; width?: number; height?: number;
  compact?: "top" | "side"; gold?: boolean; intensity?: number;
}

/** Bounded vector work: three compressed 65% rows, or two rows for the edge poses. */
export function drawMechanicalKeyboard(ctx: CanvasRenderingContext2D, theme: DeskThemePalette | DeskThemeId, state: AgentState, time: number, options: KeyboardOptions = {}): void {
  const palette = typeof theme === "string" ? getDeskTheme(theme) : theme;
  const k = palette.keyboard;
  const { x = 86, y = 189, width = 125, height = 24, compact, gold = false, intensity = 1 } = options;
  const t = Number.isFinite(time) ? time : 0;
  const rows = compact === "side" ? SIDE_ROWS : compact ? MINI_ROWS : FULL_ROWS;
  const typing = state === "coding" || (!!compact && state === "tool");
  const padding = compact ? 6 : 4;
  const gap = compact ? 2 : 1.25;
  const capHeight = compact ? 5.5 : 3.8;
  ctx.save();
  ctx.shadowColor = "#080c2055"; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
  round(ctx, x, y, width, height, 4, k.case);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.strokeStyle = gold ? "#e8be6b" : k.rim; ctx.lineWidth = 1.5; ctx.stroke();
  round(ctx, x + 2, y + 2, width - 4, height - 4, 2.5, k.plate);
  // An inset aluminum chamfer and a soft light spill below the front edge.
  ctx.strokeStyle = gold ? "#fff0bd" : k.keyHighlight; ctx.lineWidth = 0.55;
  ctx.beginPath(); ctx.moveTo(x + 5, y + 1.5); ctx.lineTo(x + width - 5, y + 1.5); ctx.stroke();
  const stripY = y + height - 1.5;
  const segment = (width - 10) / 3;
  ctx.save(); ctx.globalAlpha = palette.id === "mac-minimal" ? 0.22 : 0.48;
  for (let i = 0; i < 3; i++) {
    ctx.shadowColor = k.underglow[i]; ctx.shadowBlur = 4;
    round(ctx, x + 5 + segment * i, stripY, segment + 0.2, 1.2, 0.6, k.underglow[i]);
  }
  ctx.restore();
  for (let row = 0; row < rows.length; row++) {
    const keys = rows[row];
    const units = keys.reduce((sum, key) => sum + key[1], 0);
    const unit = (width - padding * 2 - gap * (keys.length - 1)) / units;
    let keyX = x + padding;
    for (let index = 0; index < keys.length; index++) {
      const [legend, span, accent] = keys[index];
      const keyWidth = unit * span;
      const restingY = y + (compact ? 5 + row * 8 : 4 + row * 6.4);
      const active = typing && Math.sin(t * 35 - index * 0.9 - row * 2) > 0.55;
      const capY = restingY + (active ? 1.3 : 0);
      const face = accent ? k[accent] : row === 1 && palette.id === "sakura-desk" && index % 3 === 0 ? k.secondary : k.keyFace;
      // The bottom stays fixed: pressing the cap reduces its visible 1.6px skirt to 0.3px.
      round(ctx, keyX, restingY + 1.6, keyWidth, capHeight, 1, k.keyShade);
      round(ctx, keyX, capY, keyWidth, capHeight, 1, active ? k.active : k.keyFace);
      if (accent || face !== k.keyFace) round(ctx, keyX + 0.35, capY + 0.15, keyWidth - 0.7, capHeight - 1, 0.7, active ? k.active : face);
      round(ctx, keyX + 0.65, capY + 0.3, keyWidth - 1.3, 0.5, 0.25, active ? "#ffffff" : k.keyHighlight);
      if (palette.id === "sakura-desk") round(ctx, keyX + 0.35, capY + capHeight - 1, keyWidth - 0.7, 0.65, 0.3, k.pudding);
      if (!compact && legend) {
        ctx.font = `500 ${legend.length > 1 ? 2.3 : 2.8}px "Segoe UI", sans-serif`;
        ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = active ? k.case : k.legend;
        ctx.fillText(legend, keyX + keyWidth / 2, capY + capHeight / 2 + 0.3, keyWidth - 1);
      } else if (accent === "space") {
        round(ctx, keyX + keyWidth * 0.22, capY + 1.7, keyWidth * 0.56, 0.5, 0.25, k.keyHighlight);
      }
      if (active && index % 3 === 0) {
        ctx.save(); ctx.globalAlpha = 0.22 * Math.max(0, Math.min(1, intensity));
        ctx.beginPath(); ctx.roundRect(keyX - 0.6, capY - 0.6, keyWidth + 1.2, capHeight + 1.2, 1.4);
        ctx.strokeStyle = accent ? k[accent] : k.underglow[row % 3]; ctx.lineWidth = 0.6; ctx.stroke(); ctx.restore();
      }
      keyX += keyWidth + gap;
    }
  }
  if (gold) {
    round(ctx, x + width - 14, y + height - 2.4, 8, 1.4, 0.5, "#f4d58a");
    ctx.strokeStyle = "#b58a42"; ctx.lineWidth = 0.35;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(x + 7 + i * 2, y + 0.3); ctx.lineTo(x + 8 + i * 2, y + 1); ctx.stroke(); }
  }
  ctx.restore();
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + r * 0.2, y - r * 0.2, x + r, y);
  ctx.quadraticCurveTo(x + r * 0.2, y + r * 0.2, x, y + r);
  ctx.quadraticCurveTo(x - r * 0.2, y + r * 0.2, x - r, y);
  ctx.quadraticCurveTo(x - r * 0.2, y - r * 0.2, x, y - r); ctx.fill();
}

/** Draw at the local origin of a lid. Provider marks and status badges are entirely vector. */
export function drawLaptopEmblem(ctx: CanvasRenderingContext2D, provider: string, state: AgentState, time: number, accent: string, stalled = false): void {
  const t = Number.isFinite(time) ? time : 0;
  const color = stalled ? "#ffc46b" : state === "error" ? "#ff637e" : state === "done" ? "#85f1ca" : accent;
  const pulse = state === "thinking" ? 0.5 + Math.sin(t * 2.2) * 0.2 : state === "coding" ? 0.66 + Math.sin(t * 9) ** 8 * 0.3 : state === "error" ? 0.5 + Math.sin(t * 22) ** 2 * 0.4 : 0.65;
  ctx.save(); ctx.lineJoin = "round"; ctx.lineCap = "round";
  ctx.save(); ctx.globalAlpha = stalled ? 0.16 + Math.sin(t * 3) ** 2 * 0.14 : pulse * 0.25;
  const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 17);
  halo.addColorStop(0, color); halo.addColorStop(1, "transparent");
  ctx.fillStyle = halo; ctx.fillRect(-17, -17, 34, 34); ctx.restore();
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 1.5;
  ctx.shadowColor = color; ctx.shadowBlur = 2 + pulse * 4;
  switch (provider.toLowerCase()) {
    case "codex": case "chatgpt":
      for (let i = 0; i < 6; i++) {
        ctx.save(); ctx.rotate(i * Math.PI / 3);
        ctx.beginPath(); ctx.moveTo(0, -7); ctx.bezierCurveTo(4, -11, 10, -6, 7, -2);
        ctx.lineTo(1, 2); ctx.lineTo(-2, 0); ctx.stroke(); ctx.restore();
      }
      star(ctx, 0, 0, 2.6); break;
    case "claude":
      for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4 + 0.15, r = i % 2 ? 8 : 10;
        ctx.beginPath(); ctx.moveTo(Math.cos(angle) * 3, Math.sin(angle) * 3); ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r); ctx.stroke();
      }
      star(ctx, 0, 0, 3); break;
    case "dsh": case "deepseek":
      ctx.beginPath(); ctx.moveTo(-11, -4); ctx.bezierCurveTo(-7, -6, -3, -2, 0, 0);
      ctx.bezierCurveTo(3, -2, 7, -6, 11, -4); ctx.bezierCurveTo(10, 2, 6, 6, 1, 4);
      ctx.lineTo(0, 8); ctx.lineTo(-1, 4); ctx.bezierCurveTo(-6, 6, -10, 2, -11, -4); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-8, 8); ctx.quadraticCurveTo(-4, 6, -1, 9); ctx.stroke(); break;
    case "gemini":
      star(ctx, 0, 0, 10); star(ctx, -12, -7, 3); star(ctx, 11, 8, 2.5); break;
    default:
      ctx.beginPath(); ctx.moveTo(-7, -9); ctx.lineTo(9, 0); ctx.lineTo(2, 3); ctx.lineTo(-1, 10); ctx.closePath(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-7, -9); ctx.lineTo(2, 3); ctx.moveTo(-10, 2); ctx.lineTo(-13, 5); ctx.lineTo(-10, 8); ctx.stroke();
  }
  ctx.shadowBlur = 0;
  if (state === "tool") {
    ctx.save(); ctx.globalAlpha = 0.32;
    round(ctx, -27, -15 + (t * 18) % 28, 57, 1, 0.5, color); ctx.restore();
    for (let i = 0; i < 3; i++) {
      const h = 3 + (Math.sin(t * 7 + i * 1.7) + 1) * 3;
      round(ctx, 16 + i * 3.5, 7 - h, 1.6, h, 0.6, color);
    }
  }
  if (state === "coding") {
    ctx.save(); ctx.globalAlpha = 0.45 + Math.sin(t * 9) ** 2 * 0.55;
    round(ctx, 25, 10, 2, 1.4, 0.7, color); ctx.restore();
  }
  if (stalled || state === "error" || state === "done") {
    // A compact badge in the right corner; never obscure the provider silhouette.
    ctx.save(); ctx.translate(25, -10); ctx.globalAlpha = stalled ? 0.65 + Math.sin(t * 3) ** 2 * 0.35 : 1;
    round(ctx, -5, -5, 10, 10, 3, "#162034"); ctx.strokeStyle = color; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.beginPath();
    if (stalled) {
      ctx.moveTo(-1.6, -1.7); ctx.bezierCurveTo(-1.4, -4, 3, -3.7, 2, -1); ctx.quadraticCurveTo(0, 0, 0, 1);
    } else if (state === "done") {
      ctx.moveTo(-2.6, 0); ctx.lineTo(-0.5, 2); ctx.lineTo(3, -2.5);
    } else { ctx.moveTo(0, -2.7); ctx.lineTo(0, 0.5); }
    ctx.stroke();
    if (stalled || state === "error") round(ctx, -0.55, 2, 1.1, 1.1, 0.55, color);
    ctx.restore();
  }
  ctx.restore();
}
