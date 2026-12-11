import { afterEach, describe, expect, it, vi } from "vitest";
import { drawCat } from "../cat/drawCat";
import { getCharacterSkin } from "../cat/characters";
import { CHARACTER_IDS } from "../types/agent";
import { SAMPLE_BOSS_STATS } from "./bossRank";
import { renderReportCard } from "./renderReportCard";
import { SKIN_IDS } from "../cat/skins";

vi.mock("../cat/drawCat", () => ({ drawCat: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());

describe("report character rendering", () => {
  it("draws every actual character in both report locales and all four palettes", async () => {
    const actual = await vi.importActual<typeof import("../cat/drawCat")>("../cat/drawCat");
    vi.mocked(drawCat).mockImplementation(actual.drawCat);
    vi.stubGlobal("Path2D", class { constructor(path: string) { expect(path).not.toMatch(/NaN|undefined|Infinity/); } });
    const save = vi.fn(), restore = vi.fn();
    const ctx = new Proxy({}, { get: (_, key) => key === "save" ? save : key === "restore" ? restore : key === "measureText" ? () => ({ width: 100 }) : key === "createLinearGradient" || key === "createRadialGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn() }) as CanvasRenderingContext2D;
    for (const character of CHARACTER_IDS) for (const skin of SKIN_IDS) for (const language of ["zh-CN", "en"] as const) {
      renderReportCard(ctx, { stats: SAMPLE_BOSS_STATS, skin, character, language, sample: true });
      expect(save.mock.calls.length).toBe(restore.mock.calls.length);
    }
    vi.mocked(drawCat).mockReset();
  });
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
