import { afterEach, describe, expect, it, vi } from "vitest";
import { drawCat } from "../cat/drawCat";
import { getCharacterSkin } from "../cat/characters";
import { CHARACTER_IDS } from "../types/agent";
import { SAMPLE_BOSS_STATS } from "./bossRank";
import { renderReportCard } from "./renderReportCard";
import { getProviderTheme, SKIN_IDS } from "../cat/skins";

vi.mock("../cat/drawCat", () => ({ drawCat: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());

describe("report character rendering", () => {
  it("renders dynamic provider names and colors without dropping them", () => {
    const fillText = vi.fn();
    const colors: unknown[] = [];
    const ctx = new Proxy({}, {
      get: (_, key) => key === "fillText" ? fillText : key === "measureText" ? () => ({ width: 100 }) : key === "createRadialGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn(),
      set: (_, key, value) => { if (key === "fillStyle") colors.push(value); return true; },
    }) as CanvasRenderingContext2D;
    renderReportCard(ctx, { stats: { ...SAMPLE_BOSS_STATS, providerSeconds: { dsh: 10, workbuddy: 20, "custom-bot": 10 } }, language: "en", skin: "tuxedo" });
    for (const label of ["DSH 25%", "WorkBuddy 50%", "Custom-bot 25%"]) expect(fillText).toHaveBeenCalledWith(label, expect.any(Number), expect.any(Number), expect.any(Number));
    for (const key of ["dsh", "workbuddy", "custom-bot"]) expect(colors).toContain(getProviderTheme(key).color);
  });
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
