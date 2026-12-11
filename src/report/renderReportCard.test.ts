import { describe, expect, it, vi } from "vitest";
import { drawCat } from "../cat/drawCat";
import { getCharacterSkin } from "../cat/characters";
import { CHARACTER_IDS } from "../types/agent";
import { SAMPLE_BOSS_STATS } from "./bossRank";
import { renderReportCard } from "./renderReportCard";

vi.mock("../cat/drawCat", () => ({ drawCat: vi.fn() }));

describe("report character rendering", () => {
  it.each(CHARACTER_IDS)("exports %s in the selected palette and locale", (character) => {
    const ctx = new Proxy({}, { get: (_, key) => key === "measureText" ? () => ({ width: 100 }) : key === "createRadialGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn() }) as CanvasRenderingContext2D;
    renderReportCard(ctx, { stats: SAMPLE_BOSS_STATS, skin: "sakura", character, language: "zh-CN", sample: true });
    const call = vi.mocked(drawCat).mock.lastCall!;
    expect(call[0]).toBe(ctx);
    expect(call[1].state).toBe("done");
    expect(call[2]).toEqual(getCharacterSkin(character, "sakura"));
    expect(call.slice(5)).toEqual([true, "zh-CN", character]);
  });
  it("keeps the classic character for existing report callers", () => {
    const ctx = new Proxy({}, { get: (_, key) => key === "measureText" ? () => ({ width: 100 }) : key === "createRadialGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn() }) as CanvasRenderingContext2D;
    renderReportCard(ctx, { stats: SAMPLE_BOSS_STATS, skin: "tuxedo", language: "en" });
    expect(vi.mocked(drawCat).mock.lastCall?.[7]).toBe("cyber-cat");
  });
});
