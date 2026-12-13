import { describe, expect, it } from "vitest";
import { AGENT_STATES } from "../types/agent";
import { DESK_THEME_IDS, drawLaptopEmblem, drawMechanicalKeyboard, getDeskTheme, isDeskThemeId } from "./deskThemes";

type Command = { name: string; args: unknown[] };
type Paint = { path: Command[]; color: unknown; alpha: number; width: number; blur: number };
function recordingContext() {
  const props: Record<string, unknown> = { globalAlpha: 1, shadowBlur: 0, fillStyle: "#000", strokeStyle: "#000", lineWidth: 1 };
  const stack: Record<string, unknown>[] = [];
  const commands: Command[] = [], fills: Paint[] = [], strokes: Paint[] = [], gradients: { offset: number; color: string }[][] = [];
  let path: Command[] = [];
  const ctx = new Proxy(props, { get(target, name: string) {
    if (name in target) return target[name];
    return (...args: unknown[]) => {
      commands.push({ name, args });
      if (name === "save") stack.push({ ...props });
      else if (name === "restore") {
        const saved = stack.pop(); if (!saved) throw new Error("Unbalanced canvas state");
        for (const key of Object.keys(props)) delete props[key]; Object.assign(props, saved);
      } else if (name === "createRadialGradient" || name === "createLinearGradient") {
        const stops: { offset: number; color: string }[] = []; gradients.push(stops);
        return { addColorStop: (offset: number, color: string) => stops.push({ offset, color }) };
      } else if (name === "beginPath") path = [];
      else if (["roundRect", "moveTo", "lineTo", "bezierCurveTo", "quadraticCurveTo", "closePath", "ellipse"].includes(name)) path.push({ name, args });
      else if (name === "fill" || name === "stroke" || name === "fillRect") {
        const paint = { path: name === "fillRect" ? [{ name, args }] : [...path], color: props[name === "stroke" ? "strokeStyle" : "fillStyle"], alpha: props.globalAlpha as number, width: props.lineWidth as number, blur: props.shadowBlur as number };
        (name === "stroke" ? strokes : fills).push(paint);
      }
    };
  } }) as unknown as CanvasRenderingContext2D;
  return { ctx, props, stack, commands, fills, strokes, gradients };
}

function rect(paint: Paint) { return paint.path.find((command) => command.name === "roundRect")?.args as number[] | undefined; }
function caps(frame: ReturnType<typeof recordingContext>, theme = getDeskTheme()) {
  return frame.fills.filter((paint) => [theme.keyboard.keyFace, theme.keyboard.active].includes(paint.color as string) && rect(paint)?.[3] === 3.8);
}

describe("workstation theme contracts", () => {
  it("exports the stable four theme IDs with a safe default for untrusted preferences", () => {
    expect(DESK_THEME_IDS).toEqual(["cyber-neon", "mac-minimal", "retro-cream", "sakura-desk"]);
    for (const invalid of [undefined, null, {}, 0, "", "__proto__", "constructor", "CYBER-NEON", "future-theme"]) {
      expect(isDeskThemeId(invalid)).toBe(false);
      if (typeof invalid === "string" || invalid === undefined) expect(getDeskTheme(invalid)).toBe(getDeskTheme("cyber-neon"));
    }
  });
  it.each(DESK_THEME_IDS)("provides complete, valid and distinct %s materials", (id) => {
    const theme = getDeskTheme(id);
    expect(isDeskThemeId(id)).toBe(true); expect(theme.id).toBe(id); expect(theme.name.length).toBeGreaterThan(3);
    expect(theme.useSkinDesk).toBe(id === "cyber-neon");
    for (const part of [theme.desk, theme.mat, theme.keyboard, theme.laptop, theme.mouse, theme.mug]) {
      for (const value of Object.values(part).flat()) expect(value).toMatch(/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i);
    }
    expect(theme.keyboard.esc).not.toBe(theme.keyboard.keyFace);
    expect(theme.keyboard.space).not.toBe(theme.keyboard.keyFace);
    expect(theme.keyboard.enter).not.toBe(theme.keyboard.keyFace);
    expect(theme.keyboard.underglow).toHaveLength(3);
    expect(theme.laptop.face).not.toBe(theme.laptop.rim);
  });
  it("keeps each desk, mat, keyboard case and mouse visually distinct", () => {
    for (const material of [(id: string) => getDeskTheme(id).desk.surface, (id: string) => getDeskTheme(id).mat.fill, (id: string) => getDeskTheme(id).keyboard.case, (id: string) => getDeskTheme(id).mouse.shell]) {
      expect(new Set(DESK_THEME_IDS.map(material)).size).toBe(4);
    }
  });
});

describe("sculpted mechanical keyboards", () => {
  it.each(DESK_THEME_IDS)("draws multi-width Esc, Backspace, Tab, Enter, space and arrows in %s", (id) => {
    const frame = recordingContext(); const theme = getDeskTheme(id);
    drawMechanicalKeyboard(frame.ctx, theme, "idle", 0);
    const faces = caps(frame, theme);
    expect(faces).toHaveLength(31);
    const top = faces.slice(0, 12), home = faces.slice(12, 23), bottom = faces.slice(23);
    expect(rect(top.at(-1)!)![2]).toBeGreaterThan(rect(top[1])![2] * 1.6);
    expect(rect(home[0])![2]).toBeGreaterThan(rect(home[1])![2] * 1.3);
    expect(rect(home.at(-1)!)![2]).toBeGreaterThan(rect(home[1])![2] * 1.6);
    expect(rect(bottom[2])![2]).toBeGreaterThan(rect(bottom[4])![2] * 4.5);
    const labels = frame.commands.filter((command) => command.name === "fillText").map((command) => command.args[0]);
    for (const label of ["Esc", "⌫", "Tab", "⏎", "Ctrl", "⌥", "←", "↓", "↑", "→"]) expect(labels).toContain(label);
    for (const color of [theme.keyboard.esc, theme.keyboard.enter, theme.keyboard.space, ...theme.keyboard.underglow]) expect(frame.fills.some((paint) => paint.color === color)).toBe(true);
    for (const face of faces) {
      const [x, y, width, height] = rect(face)!;
      const skirt = frame.fills.find((paint) => paint.color === theme.keyboard.keyShade && rect(paint)?.[0] === x && rect(paint)?.[2] === width)!;
      expect(rect(skirt)![1] + height - (y + height)).toBeCloseTo(1.6);
      expect(x).toBeGreaterThan(86); expect(x + width).toBeLessThan(211);
      expect(y + height + 1.6).toBeLessThan(213);
    }
    expect(frame.stack).toHaveLength(0);
  });
  it.each(DESK_THEME_IDS)("physically depresses only active coding caps by 1.3px in %s", (id) => {
    const theme = getDeskTheme(id), idle = recordingContext(), typing = recordingContext();
    drawMechanicalKeyboard(idle.ctx, theme, "idle", 0.18);
    drawMechanicalKeyboard(typing.ctx, theme, "coding", 0.18);
    const original = caps(idle, theme), pressed = caps(typing, theme);
    expect(pressed).toHaveLength(original.length);
    const active = pressed.filter((paint) => paint.color === theme.keyboard.active);
    expect(active.length).toBeGreaterThan(0); expect(active.length).toBeLessThan(31);
    pressed.forEach((face, i) => {
      const depression = rect(face)![1] - rect(original[i])![1];
      expect(depression).toBeCloseTo(face.color === theme.keyboard.active ? 1.3 : 0);
      const skirt = typing.fills.find((paint) => paint.color === theme.keyboard.keyShade && rect(paint)?.[0] === rect(face)![0] && rect(paint)?.[2] === rect(face)![2])!;
      expect(rect(skirt)![1] - rect(face)![1]).toBeCloseTo(1.6 - depression);
    });
    expect(typing.fills.some((paint) => paint.color === "#ffffff")).toBe(true);
    expect(typing.strokes.some((paint) => paint.width === 0.6 && paint.alpha < 0.3)).toBe(true);
    const next = recordingContext(); drawMechanicalKeyboard(next.ctx, theme, "coding", 0.25);
    expect(caps(next, theme).map((paint) => paint.color)).not.toEqual(pressed.map((paint) => paint.color));
  });
  it.each(DESK_THEME_IDS)("retains a brushed gold luxury rim across %s", (id) => {
    for (const compact of [undefined, "top", "side"] as const) {
      const frame = recordingContext(); drawMechanicalKeyboard(frame.ctx, id, "coding", 1, { compact, gold: true });
      expect(frame.strokes.some((paint) => paint.color === "#e8be6b")).toBe(true);
      expect(frame.fills.some((paint) => paint.color === "#f4d58a")).toBe(true);
      expect(frame.fills.some((paint) => paint.color === getDeskTheme(id).keyboard.esc)).toBe(true);
      expect(frame.stack).toHaveLength(0);
    }
  });
  it.each(["top", "side"] as const)("keeps %s key skirts, accent caps and underglow inside its opaque case", (compact) => {
    const side = compact === "side", x = side ? 48 : 70, y = side ? 72 : 94, width = side ? 160 : 116, height = side ? 22 : 24;
    for (const theme of DESK_THEME_IDS) for (const state of AGENT_STATES) {
      const frame = recordingContext(); const palette = getDeskTheme(theme);
      drawMechanicalKeyboard(frame.ctx, theme, state, 2.4, { x, y, width, height, compact });
      const faces = frame.fills.filter((paint) => [palette.keyboard.keyFace, palette.keyboard.active].includes(paint.color as string) && rect(paint)?.[3] === 5.5);
      expect(faces).toHaveLength(side ? 24 : 16);
      expect(frame.fills.some((paint) => paint.color === palette.keyboard.space && rect(paint)![2] > 20)).toBe(true);
      for (const paint of frame.fills) {
        const r = rect(paint); if (!r) continue;
        if (paint.color === "#080c2044") {
          expect(r).toEqual([x, y + 1.6, width, height, 4]);
          continue;
        }
        if (palette.keyboard.underglow.some(color => paint.color === `${color}44`)) {
          expect(r[1] + r[3]).toBeCloseTo(y + height + 0.4);
          continue;
        }
        expect(r[0]).toBeGreaterThanOrEqual(x); expect(r[1]).toBeGreaterThanOrEqual(y);
        expect(r[0] + r[2]).toBeLessThanOrEqual(x + width + 0.25); expect(r[1] + r[3]).toBeLessThanOrEqual(y + height);
      }
    }
  });
});

describe("vector provider emblems and lid states", () => {
  it("draws distinct font-independent providers, with explicit ChatGPT and DeepSeek aliases", () => {
    const geometry = (provider: string) => {
      const frame = recordingContext(); drawLaptopEmblem(frame.ctx, provider, "idle", 0, "#63ddff");
      expect(frame.commands.some((command) => command.name === "fillText")).toBe(false); expect(frame.stack).toHaveLength(0);
      return JSON.stringify(frame.commands.filter((command) => ["moveTo", "lineTo", "quadraticCurveTo", "bezierCurveTo", "rotate"].includes(command.name)));
    };
    const marks = ["codex", "claude", "dsh", "gemini", "cursor"].map(geometry);
    expect(new Set(marks).size).toBe(5);
    expect(geometry("chatgpt")).toBe(marks[0]); expect(geometry("CODEX")).toBe(marks[0]);
    expect(geometry("deepseek")).toBe(marks[2]); expect(geometry("unknown-provider")).toBe(marks[4]);
  });
  it("breathes smoothly when thinking and pulses a tiny corner LED when coding", () => {
    const a = recordingContext(), b = recordingContext();
    drawLaptopEmblem(a.ctx, "codex", "thinking", 0, "#63ddff");
    drawLaptopEmblem(b.ctx, "codex", "thinking", Math.PI / 4.4, "#63ddff");
    expect(b.fills[0].alpha).toBeGreaterThan(a.fills[0].alpha);
    for (const frame of [a, b]) expect(frame.gradients[0]).toEqual([{ offset: 0, color: "#63ddff" }, { offset: 1, color: "transparent" }]);
    const coding = recordingContext(); drawLaptopEmblem(coding.ctx, "claude", "coding", 0.7, "#d58d67");
    expect(coding.fills.some((paint) => rect(paint)?.slice(0, 4).join() === "25,10,2,1.4")).toBe(true);
  });
  it("animates a tool scanline and three independent terminal bars", () => {
    const a = recordingContext(), b = recordingContext();
    drawLaptopEmblem(a.ctx, "dsh", "tool", 0, "#63ddff"); drawLaptopEmblem(b.ctx, "dsh", "tool", 0.2, "#63ddff");
    const bars = (frame: typeof a) => frame.fills.filter((paint) => rect(paint)?.[2] === 1.6).map((paint) => rect(paint)![3]);
    expect(bars(a)).toHaveLength(3); expect(bars(a)).not.toEqual(bars(b));
    const scan = (frame: typeof a) => rect(frame.fills.find((paint) => rect(paint)?.[0] === -27)!)![1];
    expect(scan(a)).not.toBe(scan(b));
  });
  it("flickers crimson on error, draws a mint vector check on completion and prioritizes an amber stalled question", () => {
    const error = recordingContext(), done = recordingContext(), stalled = recordingContext(), normal = recordingContext();
    drawLaptopEmblem(error.ctx, "gemini", "error", 0, "#63ddff");
    drawLaptopEmblem(done.ctx, "cursor", "done", 0, "#63ddff");
    drawLaptopEmblem(stalled.ctx, "codex", "error", 0, "#63ddff", true);
    drawLaptopEmblem(normal.ctx, "codex", "idle", 0, "#63ddff");
    const hasBadge = (frame: typeof error) => frame.fills.some((paint) => rect(paint)?.slice(0, 4).join() === "-5,-5,10,10");
    expect(hasBadge(normal)).toBe(false);
    for (const frame of [error, done, stalled]) expect(hasBadge(frame)).toBe(true);
    expect(error.strokes.some((paint) => paint.color === "#ff637e" && paint.path.some((command) => command.name === "lineTo" && command.args.join() === "0,0.5"))).toBe(true);
    expect(done.strokes.some((paint) => paint.color === "#85f1ca" && paint.path.some((command) => command.name === "lineTo" && command.args.join() === "3,-2.5"))).toBe(true);
    expect(stalled.strokes.some((paint) => paint.color === "#ffc46b" && paint.path.some((command) => command.name === "quadraticCurveTo" && command.args.join() === "0,0,0,1"))).toBe(true);
    expect(stalled.gradients[0][0].color).toBe("#ffc46b");
  });
  it.each(AGENT_STATES)("keeps finite, balanced vector work and restores canvas styles in %s", (state) => {
    for (const provider of ["codex", "claude", "dsh", "gemini", "cursor"]) for (const stalled of [false, true]) {
      const frame = recordingContext(); const before = { ...frame.props };
      drawLaptopEmblem(frame.ctx, provider, state, 3.1, "#63ddff", stalled);
      expect(frame.props).toEqual(before); expect(frame.stack).toHaveLength(0);
      expect(frame.commands.length).toBeLessThan(160);
      for (const command of frame.commands) for (const value of command.args) if (typeof value === "number") expect(Number.isFinite(value)).toBe(true);
    }
  });
});

it("draws the keyboard and laptop glow without software blur", () => {
  const frame = recordingContext();
  drawMechanicalKeyboard(frame.ctx, "cyber-neon", "coding", 1, { x: 10, y: 20, width: 120, height: 24 });
  drawLaptopEmblem(frame.ctx, "codex", "coding", 1, "#63ddff", false);
  expect([...frame.fills, ...frame.strokes].every(paint => paint.blur === 0)).toBe(true);
});
