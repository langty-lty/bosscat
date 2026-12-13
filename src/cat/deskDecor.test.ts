import { describe, expect, it, vi } from "vitest";
import { computeDeskDecor, drawDeskOrnaments, drawSideDeskOrnaments, isNightShiftHour } from "./deskDecor";

const empty = { nightShift: false, sprout: false, dualMonitor: false, goldKeyboard: false, luckyCat: false };
describe("local desk milestones", () => {
  it.each(Array.from({ length: 24 }, (_, hour) => hour))("recognizes local night hour %s", (hour) => {
    expect(isNightShiftHour(hour)).toBe(hour >= 22 || hour < 6);
  });
  it.each([-1, 24, NaN, Infinity])("rejects invalid clock hour %s", (hour) => expect(isNightShiftHour(hour)).toBe(false));
  it("starts without ornaments in daylight and follows the local clock by default", () => {
    expect(computeDeskDecor({ hour: 12 })).toEqual(empty);
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 12, 23, 30));
    expect(computeDeskDecor({}).nightShift).toBe(true); vi.useRealTimers();
  });
  it.each([[9999, false, false, false, false], [10_000, true, false, false, false], [999_999, true, false, false, false], [1_000_000, true, true, false, false], [10_000_000, true, true, true, false], [50_000_000, true, true, true, true]] as const)("unlocks from %s locally counted tokens", (totalTokens, sprout, dualMonitor, goldKeyboard, luckyCat) => {
    expect(computeDeskDecor({ hour: 12, totalTokens })).toEqual({ nightShift: false, sprout, dualMonitor, goldKeyboard, luckyCat });
  });
  it("also unlocks from tool calls and active time, without requiring billing", () => {
    expect(computeDeskDecor({ hour: 12, toolCalls: 4, activeSeconds: 1799 })).toEqual(empty);
    expect(computeDeskDecor({ hour: 12, toolCalls: 5, activeSeconds: 1800 })).toEqual({ ...empty, sprout: true, dualMonitor: true });
  });
  it("disables all art and treats invalid counters as zero", () => {
    expect(computeDeskDecor({ enabled: false, hour: 23, totalTokens: 99_000_000, toolCalls: 100, activeSeconds: 3600 })).toEqual(empty);
    for (const value of [NaN, Infinity, -10]) expect(computeDeskDecor({ hour: 12, totalTokens: value, toolCalls: value, activeSeconds: value })).toEqual(empty);
  });
});

describe("crisp ornament drawing", () => {
  function recording() {
    const calls: { method: string; args: any[] }[] = [];
    const colors: string[] = [];
    const ctx = new Proxy({}, {
      get: (_, method: string) => (...args: any[]) => { calls.push({ method, args }); return method === "createRadialGradient" ? { addColorStop: vi.fn() } : undefined; },
      set: (_, key, value) => { if (key === "fillStyle" && typeof value === "string") colors.push(value); return true; },
    }) as CanvasRenderingContext2D;
    return { ctx, calls, colors };
  }
  it.each(["left", "right"] as const)("keeps upright %s ornaments inside the upper shelf", (dock) => {
    const decor = computeDeskDecor({ hour: 23, totalTokens: 50_000_000 });
    const minX = dock === "left" ? 34 : 54;
    const check = (x: number, y: number) => {
      expect(x).toBeGreaterThanOrEqual(minX); expect(x).toBeLessThanOrEqual(minX + 74);
      expect(y).toBeGreaterThanOrEqual(4); expect(y).toBeLessThanOrEqual(34);
    };
    for (const time of [NaN, 0, Math.PI / 5.2, 3 * Math.PI / 5.2]) {
      const { ctx, calls, colors } = recording();
      drawSideDeskOrnaments(ctx, decor, time, "#63ddff", dock);
      expect(colors).toEqual(expect.arrayContaining(["#1e293dcc", "#ffe5a5", "#20364c", "#63ddff", "#f4d58a", "#83d6a0"]));
      let depth = 0;
      for (const { method, args } of calls) {
        expect(args.every(Number.isFinite)).toBe(true);
        const [x, y, w, h] = args;
        switch (method) {
          case "save": depth++; break;
          case "restore": expect(--depth).toBeGreaterThanOrEqual(0); break;
          case "fillRect": case "roundRect": check(x, y); check(x + w, y + h); break;
          case "ellipse": {
            const r = Math.max(w, h);
            check(x - r, y - r); check(x + r, y + r); break;
          }
          case "moveTo": case "lineTo": case "bezierCurveTo":
            for (let i = 0; i < args.length; i += 2) check(args[i], args[i + 1]);
            break;
          case "beginPath": case "fill": case "createRadialGradient": break;
          default: throw new Error(`Unexpected side ornament operation: ${method}`);
        }
      }
      expect(depth).toBe(0);
      expect(calls.some(({ method }) => method === "fillText")).toBe(false);
    }
    const night = recording();
    drawSideDeskOrnaments(night.ctx, { ...empty, nightShift: true }, 0, "#63ddff", dock);
    expect(night.colors).not.toContain("#1e293dcc");
  });
  it("places the lucky cat and pot on the back-right shelf", () => {
    const { ctx, calls } = recording();
    drawDeskOrnaments(ctx, { ...empty, luckyCat: true, sprout: true }, 0, "#63ddff");
    const ovals = calls.filter(call => call.method === "ellipse").map(call => call.args.slice(0, 4));
    expect(ovals).toEqual(expect.arrayContaining([[230, 190, 8.5, 1.8], [230, 183, 6.5, 6.5], [248, 192, 9, 1.8]]));
    expect(calls).toContainEqual({ method: "translate", args: [248, 180] });
  });
  it("balances canvas state and draws all unlocked vector ornaments without glyphs", () => {
    const { ctx, calls, colors } = recording();
    drawDeskOrnaments(ctx, computeDeskDecor({ hour: 23, totalTokens: 50_000_000 }), 2.5, "#63ddff");
    expect(calls.filter((x) => x.method === "save")).toHaveLength(calls.filter((x) => x.method === "restore").length);
    expect(calls.some((x) => x.method === "fillText")).toBe(false);
    expect(colors).toEqual(expect.arrayContaining(["#e8be6b", "#83d6a0", "#20364c", "#f4d58a"]));
    for (const { args } of calls) for (const arg of args) if (typeof arg === "number") expect(Number.isFinite(arg)).toBe(true);
    for (const { args: [x, y, width, height] } of calls.filter((x) => x.method === "roundRect")) {
      expect(x).toBeGreaterThanOrEqual(-17); expect(x + width).toBeLessThanOrEqual(280);
      expect(y).toBeGreaterThanOrEqual(-12); expect(y + height).toBeLessThanOrEqual(280);
    }
  });
  it("keeps warm glow and crescent but skips a second lamp stand for overtime cat", () => {
    const decor = computeDeskDecor({ hour: 23 });
    const normal = recording(), overtime = recording();
    drawDeskOrnaments(normal.ctx, decor, 0, "#63ddff");
    drawDeskOrnaments(overtime.ctx, decor, 0, "#63ddff", false);
    expect(normal.calls.some((x) => x.method === "lineTo" && x.args[0] === 42)).toBe(true);
    expect(overtime.calls.some((x) => x.method === "lineTo" && x.args[0] === 42)).toBe(false);
    expect(overtime.calls.some((x) => x.method === "createRadialGradient")).toBe(true);
    expect(overtime.calls.some((x) => x.method === "bezierCurveTo")).toBe(true);
  });
  it("draws nothing when disabled and safely freezes invalid animation clocks", () => {
    const frame = recording(); drawDeskOrnaments(frame.ctx, empty, 0, "#63ddff");
    expect(frame.calls.map((x) => x.method)).toEqual(["save", "restore"]);
    const invalid = recording(); drawDeskOrnaments(invalid.ctx, computeDeskDecor({ hour: 23, totalTokens: 50_000_000 }), NaN, "#63ddff");
    for (const { args } of invalid.calls) for (const arg of args) if (typeof arg === "number") expect(Number.isFinite(arg)).toBe(true);
  });
});
