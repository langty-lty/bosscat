import { expect, it, vi } from "vitest";
import { AGENT_STATES } from "../types/agent";
import { armStrokePhase, buildPortraitMesh, computePortraitRig, drawArticulatedPortraitMesh, PORTRAIT_MESH_TRIANGLES } from "./portraitMesh";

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
    for (const row of rows.slice(2)) {
      expect(row[2].y).toBe(row[3].y);
      expect((row[1].y - row[2].y) * (row[4].y - row[3].y)).toBeLessThan(0);
    }
    expect(rows[4][1].y - rows[4][2].y).toBeCloseTo(rig.leftArm.dy);
    expect(rows[4][4].y - rows[4][3].y).toBeCloseTo(rig.rightArm.dy);
  }
});

it("bends the right sleeve inward for keys and outward for the mouse", () => {
  for (let i = 0; i <= 100; i++) {
    const t = i / 25;
    const coding = computePortraitRig("coding", t, 1, 0, false);
    const tool = computePortraitRig("tool", t, 1, 0, false);
    const { leftArm, rightArm } = coding;
    const leftBase = leftArm.dx - leftArm.travelX * 0.85 - leftArm.strike * 1.6;
    const rightBase = rightArm.dx - rightArm.travelX * 0.85 + rightArm.strike * 1.6;
    expect(leftBase).toBeCloseTo(2.4);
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
    expect(point.x).toBeCloseTo(collar[0].x + point.u * (collar[5].x - collar[0].x), 10);
    expect(point.y).toBeCloseTo(collar[0].y + point.u * (collar[5].y - collar[0].y), 10);
  }
  for (const point of rows[5]) expect(204 + point.y).toBeGreaterThan(182);
  const image = { naturalWidth: 576, naturalHeight: 544 } as HTMLImageElement;
  const ctx = {
    save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), closePath: vi.fn(), clip: vi.fn(),
    moveTo: vi.fn(), lineTo: vi.fn(), transform: vi.fn(), drawImage: vi.fn(),
  };
  drawArticulatedPortraitMesh(ctx as unknown as CanvasRenderingContext2D, image, 190, 179, rig);
  expect(PORTRAIT_MESH_TRIANGLES).toBe(42);
  for (const fn of [ctx.clip, ctx.transform, ctx.drawImage, ctx.save, ctx.restore]) expect(fn).toHaveBeenCalledTimes(42);
  for (const [i, matrix] of ctx.transform.mock.calls.entries()) {
    const [a, b, c, d, e, f] = matrix;
    expect(a * d - b * c).toBeGreaterThan(0);
    const row = i < 2 ? 0 : 1 + Math.floor((i - 2) / 10);
    const left = i < 2 ? 0 : Math.floor((i - 2) / 2) % 5;
    const right = i < 2 ? 5 : left + 1;
    const vertices = [rows[row][left], rows[row + 1][right], i % 2 ? rows[row + 1][left] : rows[row][right]];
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
    expect(waist[2].y).toBe(0);
    expect(waist[3].y).toBe(0);
  }
});
