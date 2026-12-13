import { expect, it, vi } from "vitest";
import { AGENT_STATES, CHARACTER_IDS, MODEL_STYLE_IDS } from "../types/agent";
import { armStrokePhase, buildPortraitMesh, computePortraitRig, drawArticulatedPortraitMesh, portraitMeshProfile, PORTRAIT_MESH_TRIANGLES } from "./portraitMesh";

it("limits typing to 10–19 radians per second", () => {
  expect(armStrokePhase(2, -1)).toBe(20);
  expect(armStrokePhase(2, 0.5)).toBe(29);
  expect(armStrokePhase(2, 2)).toBe(38);
});

it("alternates both sleeves and shoulders while keeping the chest level", () => {
  for (const level of [0, 0.5, 1]) for (const phase of [Math.PI / 2, 3 * Math.PI / 2]) {
    const rig = computePortraitRig("coding", phase / armStrokePhase(1, level), level, 0, false);
    expect(rig.leftArm.dy).toBe(-rig.rightArm.dy);
    expect(Math.abs(rig.leftArm.dy)).toBeGreaterThanOrEqual(4);
    const rows = buildPortraitMesh(190, 179, rig);
    for (const row of rows.slice(3)) {
      expect(row[3].y).toBe(row[4].y);
      expect((row[2].y - row[3].y) * (row[5].y - row[4].y)).toBeLessThan(0);
    }
    for (const [col, limb] of [[2, rig.leftArm], [5, rig.rightArm]] as const) {
      const collar = rows[2][col];
      const tilt = (collar.u - 0.5) * 190 * Math.sin(rig.headTilt) * 0.45;
      expect(collar.y).toBeCloseTo((collar.v - 1) * 179 + tilt + rig.torsoDy * 0.72 + limb.shoulderDy * 0.16, 10);
    }
    expect(rows[4][2].y - rows[4][3].y).toBeCloseTo(rig.leftArm.dy + rig.leftArm.shoulderDy * 0.15);
    expect(rows[4][5].y - rows[4][4].y).toBeCloseTo(rig.rightArm.dy + rig.rightArm.shoulderDy * 0.15);
  }
});

it("bends the right sleeve inward for keys and outward for the mouse", () => {
  for (let i = 0; i <= 100; i++) {
    const t = i / 25;
    const coding = computePortraitRig("coding", t, 1, 0, false);
    const tool = computePortraitRig("tool", t, 1, 0, false);
    const { leftArm, rightArm } = coding;
    const leftBase = leftArm.dx - leftArm.travelX * 0.95 - leftArm.strike * 0.8;
    const rightBase = rightArm.dx - rightArm.travelX * 0.95 + rightArm.strike * 0.8;
    expect(leftBase).toBeCloseTo(6);
    expect(rightBase).toBeCloseTo(-leftBase);
    expect(leftArm.dy).toBe(-rightArm.dy);
    expect(tool.rightArm.dx).toBeGreaterThan(5);
    expect(tool.rightArm.travelX).toBeCloseTo(Math.sin(t * 9.5) * 1.5);
  }
});

it.each(AGENT_STATES)("maps every %s triangle to its shared vertices and keeps a rigid face", state => {
  const rig = computePortraitRig(state, 0.35, 0.8, -13, false);
  const rows = buildPortraitMesh(190, 179, rig);
  const collar = rows[1];
  for (const point of collar) {
    expect(point.x).toBeCloseTo(collar[0].x + point.u * (collar[7].x - collar[0].x), 10);
    expect(point.y).toBeCloseTo(collar[0].y + point.u * (collar[7].y - collar[0].y), 10);
  }
  for (const point of rows[5]) expect(204 + point.y).toBeGreaterThan(182);
  const image = { naturalWidth: 576, naturalHeight: 544 } as HTMLImageElement;
  const ctx = {
    save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), closePath: vi.fn(), clip: vi.fn(),
    moveTo: vi.fn(), lineTo: vi.fn(), transform: vi.fn(), drawImage: vi.fn(),
  };
  drawArticulatedPortraitMesh(ctx as unknown as CanvasRenderingContext2D, image, 190, 179, rig);
  expect(PORTRAIT_MESH_TRIANGLES).toBe(58);
  for (const fn of [ctx.clip, ctx.transform, ctx.drawImage, ctx.save, ctx.restore]) expect(fn).toHaveBeenCalledTimes(58);
  for (const [i, matrix] of ctx.transform.mock.calls.entries()) {
    const [a, b, c, d, e, f] = matrix;
    expect(a * d - b * c).toBeGreaterThan(0);
    const row = i < 2 ? 0 : 1 + Math.floor((i - 2) / 14);
    const left = i < 2 ? 0 : Math.floor((i - 2) / 2) % 7;
    const right = i < 2 ? 7 : left + 1;
    const vertices = [rows[row][left], rows[row + 1][right], i % 2 ? rows[row + 1][left] : rows[row][right]];
    const [source, sx, sy, sw, sh, ...destination] = ctx.drawImage.mock.calls[i];
    expect(source).toBe(image);
    expect(destination).toEqual([sx, sy, sw, sh]);
    if (row > 0) expect(sw).toBeLessThan(576);
    expect(sh).toBeLessThan(544);
    expect(sx).toBe(Math.max(0, Math.floor(Math.min(...vertices.map(p => p.u)) * 576) - 2));
    expect(sy).toBe(Math.max(0, Math.floor(Math.min(...vertices.map(p => p.v)) * 544) - 2));
    expect(sx + sw).toBe(Math.min(576, Math.ceil(Math.max(...vertices.map(p => p.u)) * 576) + 2));
    expect(sy + sh).toBe(Math.min(544, Math.ceil(Math.max(...vertices.map(p => p.v)) * 544) + 2));
    for (const { x, y, u, v } of vertices) {
      expect(a * u * 576 + c * v * 544 + e).toBeCloseTo(x, 10);
      expect(b * u * 576 + d * v * 544 + f).toBeCloseTo(y, 10);
    }
    const [x, y] = ctx.moveTo.mock.calls[i];
    expect(Math.hypot(x - vertices[0].x, y - vertices[0].y)).toBeCloseTo(0.55);
  }
  const [first, second] = ctx.transform.mock.calls;
  first.forEach((n, i) => expect(n).toBeCloseTo(second[i], 10));
});

it("clamps both sleeves below the desk at maximum jump and mirrors celebration when petted", () => {
  for (const t of [Math.PI / 18, Math.PI / 9]) {
    const rig = computePortraitRig("done", t, 1, -13, false);
    expect(computePortraitRig("idle", t, 1, -13, true)).toEqual(rig);
    const waist = buildPortraitMesh(190, 179, rig)[5];
    expect(Math.min(...waist.map(point => point.y))).toBe(-10);
    expect(waist[3].y).toBe(0);
    expect(waist[4].y).toBe(0);
  }
});

const roundBodies = ["nai-cha", "nai-dan", "nai-dou", "nai-wa"] as const;

it.each(CHARACTER_IDS)("preserves the full rigid rectangle for %s in every state", character => {
  const chin = character === "xiao-nai-wa" ? 0.45 : character === "sigma-nai" ? 0.57
    : roundBodies.some(id => character === id) ? 0.76
    : character === "nai-mao" || character === "nai-gou" ? 0.74
    : character === "milk-dragon" ? 0.75
    : ["cyber-cat", "lobster", "doubao"].includes(character) ? 0.72 : 0.67;
  expect(portraitMeshProfile(character).vStops[1]).toBe(chin);
  for (const state of AGENT_STATES) for (const time of [0.12, 0.76, 2.4]) {
    const rig = computePortraitRig(state, time, 1, -13, false, character);
    const [top, bottom] = buildPortraitMesh(190, 179, rig, character);
    const a = top[0], b = top[7], c = bottom[7], d = bottom[0];
    expect([a.v, b.v, c.v, d.v]).toEqual([0, 0, chin, chin]);
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(190, 9);
    expect(Math.hypot(c.x - d.x, c.y - d.y)).toBeCloseTo(190, 9);
    expect(Math.hypot(d.x - a.x, d.y - a.y)).toBeCloseTo(chin * 179, 9);
    expect(Math.hypot(c.x - b.x, c.y - b.y)).toBeCloseTo(chin * 179, 9);
    expect((b.x - a.x) * (d.x - a.x) + (b.y - a.y) * (d.y - a.y)).toBeCloseTo(0, 9);
  }
});

it.each(roundBodies)("excludes all arm motion from the one-piece %s portrait", character => {
  const rig = { ...computePortraitRig("coding", Math.PI / 38, 1, 0, false), headTilt: 0 };
  const rows = buildPortraitMesh(190, 179, rig, character);
  for (const row of rows.slice(2)) for (const point of row) expect(point.y).toBe(row[0].y);
  const { leftArm, rightArm } = computePortraitRig("idle", 0, 0, 0, false);
  expect(rows).toEqual(buildPortraitMesh(190, 179, { ...rig, leftArm, rightArm }, character));
  expect(rows[5].every(point => point.y === 0)).toBe(true);
});

it.each(CHARACTER_IDS.filter(id => !roundBodies.some(round => round === id)))("keeps %s sleeves in phase with alternating hands", character => {
  for (const t of [Math.PI / 38, 3 * Math.PI / 38]) {
    const rig = computePortraitRig("coding", t, 1, 0, false, character);
    const rows = buildPortraitMesh(190, 179, rig, character);
    for (const row of rows.slice(3, 5)) {
      expect((row[2].y - row[3].y) * rig.leftArm.strike).toBeGreaterThan(0);
      expect((row[5].y - row[4].y) * rig.rightArm.strike).toBeGreaterThan(0);
    }
  }
});

it("keeps the reading cadence independent of keystrokes at both arm peaks", () => {
  for (const level of [0.5, 1]) for (let i = 0; i < 20; i++) {
    const t = (i + 0.5) * Math.PI / armStrokePhase(1, level);
    const rig = computePortraitRig("coding", t, level, 0, false);
    expect(rig.headDx).toBeCloseTo(Math.sin(t * 2.2) * 2, 10);
    expect(rig.headTilt).toBeCloseTo(Math.sin(t * 2.2) * 0.014, 10);
    expect(rig.headDy).toBeCloseTo((Math.sin(t * 4.4) + 1) * (0.6 + level * 0.4), 10);
    expect(Math.abs(rig.leftArm.dy)).toBeGreaterThan(4.4);
    expect(Math.abs(rig.rightArm.dy)).toBeGreaterThan(4.4);
  }
});

it.each(["nai-dan", "nai-dou", "nai-cha", "nai-wa"] as const)("rocks %s on alternating beats with a planted waist", character => {
  for (const sign of [1, -1]) {
    const t = (sign === 1 ? 1 : 3) * Math.PI / 38;
    const rig = computePortraitRig("coding", t, 1, 0, false, character);
    expect(rig).toMatchObject({ headDx: sign * 3.4, headDy: -4.4, headTilt: sign * 0.032 });
    const tool = computePortraitRig("tool", t, 1, 0, false, character);
    expect(tool.headDy).toBeCloseTo(-2);
    expect(tool.headDx).toBeCloseTo(2.4 + Math.sin(t * 9.5) * 2.2);
    for (const pose of [rig, tool]) expect(buildPortraitMesh(190, 179, pose, character)[5].every(pt => pt.y === 0)).toBe(true);
  }
});

it("keeps sleeve triangles facing forward through high lifts and deep inward swings", async () => {
  const moduleName = "node:fs";
  const fs: { readFileSync(path: string): { readUInt32BE(offset: number): number } } = await import(moduleName);
  for (const character of CHARACTER_IDS) for (const style of MODEL_STYLE_IDS) {
    const png = fs.readFileSync(`public/models/${style}/${character}.png`);
    const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
    const scale = Math.min(190 / w, 184 / h);
    for (const state of ["coding", "waiting", "done"] as const) {
      let minArea = Infinity;
      for (let frame = 1; frame <= 60; frame++) {
        const t = frame / 30;
        const bounce = state === "done" ? -13 * Math.abs(Math.sin(t * 5.4))
          : state === "waiting" ? -7 * Math.abs(Math.sin(t * 6)) : 0;
        const rig = computePortraitRig(state, t, 1, bounce, false, character, style);
        const rows = buildPortraitMesh(Math.round(w * scale), Math.round(h * scale), rig, character);
        for (let r = 1; r < rows.length - 1; r++) for (let c = 0; c < rows[r].length - 1; c++) {
          const p = rows[r][c], q = rows[r][c + 1], a = rows[r + 1][c], b = rows[r + 1][c + 1];
          minArea = Math.min(minArea,
            (q.x - p.x) * (b.y - p.y) - (q.y - p.y) * (b.x - p.x),
            (b.x - p.x) * (a.y - p.y) - (b.y - p.y) * (a.x - p.x));
        }
      }
      expect(minArea, `${character} / ${style} / ${state}`).toBeGreaterThan(0);
    }
  }
});
