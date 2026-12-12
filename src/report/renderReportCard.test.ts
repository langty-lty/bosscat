import { afterEach, describe, expect, it, vi } from "vitest";
import { drawCat } from "../cat/drawCat";
import { clearModelSpriteCache } from "../cat/modelSprites";
import { getCharacterSkin } from "../cat/characters";
import { CHARACTER_IDS, MODEL_STYLE_IDS } from "../types/agent";
import { SAMPLE_BOSS_STATS, SAMPLE_TOKEN_USAGE, usageRangeLabel } from "./bossRank";
import { renderReportCard, SAMPLE_CREW } from "./renderReportCard";
import { getCustomCharacters, saveCustomCharacter } from "../cat/customCharacters";
import { getProviderTheme, SKIN_IDS } from "../cat/skins";

vi.mock("../cat/drawCat", () => ({ drawCat: vi.fn() }));
afterEach(() => { clearModelSpriteCache(); vi.unstubAllGlobals(); });

describe("report character rendering", () => {
  it.each(["en", "zh-CN"] as const)("prints official author and repository attribution without overlapping the disclaimer in %s", (language) => {
    const fillText = vi.fn();
    const ctx = new Proxy({}, { get: (_, key) => key === "fillText" ? fillText : key === "measureText" ? () => ({ width: 100 }) : key === "createRadialGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn() }) as CanvasRenderingContext2D;
    renderReportCard(ctx, { stats: SAMPLE_BOSS_STATS, language, skin: "tuxedo" });
    const watermark = language === "zh-CN" ? "BossCat · 原创 @langty-lty (QQ 673102075) · github.com/langty-lty/bosscat" : "BossCat · Original by @langty-lty · github.com/langty-lty/bosscat";
    expect(fillText).toHaveBeenCalledWith(watermark, 52, 585, 750);
    expect(fillText).toHaveBeenCalledWith(expect.any(String), 823, 585, 325);
  });
  it.each([1, 2, 3, 4])("renders a non-overlapping %i-member crew, including a custom PNG", (count) => {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
    getCustomCharacters();
    const custom = saveCustomCharacter({ name: "Crew Cat", idleImage: "data:image/png;base64,YQ==" });
    const crew = [...SAMPLE_CREW.slice(0, count - 1), { character: custom.id, skin: "sakura" as const }];
    const save = vi.fn(), restore = vi.fn(), translate = vi.fn(), scale = vi.fn();
    const ctx = new Proxy({}, { get: (_, key) => key === "save" ? save : key === "restore" ? restore : key === "translate" ? translate : key === "scale" ? scale : key === "measureText" ? () => ({ width: 100 }) : key === "createRadialGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn() }) as CanvasRenderingContext2D;
    vi.mocked(drawCat).mockClear();
    renderReportCard(ctx, { stats: SAMPLE_BOSS_STATS, language: "en", skin: "tuxedo", crew });
    expect(drawCat).toHaveBeenCalledTimes(count);
    expect(vi.mocked(drawCat).mock.calls.map((call) => call[7])).toEqual(crew.map((member) => member.character));
    expect(save.mock.calls.length).toBe(restore.mock.calls.length);
    const positions = translate.mock.calls;
    expect(positions).toHaveLength(count);
    positions.forEach(([x, y]) => { expect(x).toBeGreaterThanOrEqual(752); expect(x).toBeLessThan(1150); expect(y).toBeGreaterThan(20); });
    expect(new Set(positions.map(([x, y]) => `${x}:${y}`)).size).toBe(count);
    const bounds = positions.map(([x, y], i) => ({ x, y, right: x + 300 * scale.mock.calls[i][0], bottom: y + 280 * scale.mock.calls[i][1] }));
    bounds.forEach((a, i) => {
      expect(a.right).toBeLessThanOrEqual(1148); expect(a.bottom).toBeLessThan(340);
      bounds.slice(i + 1).forEach((b) => expect(a.right <= b.x || b.right <= a.x || a.bottom <= b.y || b.bottom <= a.y).toBe(true));
    });
  });
  it("renders decoded custom PNGs on the actual crew poster and limits portraits to four", async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
    vi.stubGlobal("Image", class { complete = true; naturalWidth = 256; naturalHeight = 256; src = ""; });
    vi.stubGlobal("Path2D", class {});
    const custom = saveCustomCharacter({ name: "Crew Cat", idleImage: "data:image/png;base64,cG9zdGVy" });
    const actual = await vi.importActual<typeof import("../cat/drawCat")>("../cat/drawCat");
    vi.mocked(drawCat).mockImplementation(actual.drawCat);
    const drawImage = vi.fn();
    const ctx = new Proxy({}, { get: (_, key) => key === "drawImage" ? drawImage : key === "measureText" ? () => ({ width: 100 }) : key === "createLinearGradient" || key === "createRadialGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn() }) as CanvasRenderingContext2D;
    renderReportCard(ctx, { stats: SAMPLE_BOSS_STATS, language: "en", skin: "tuxedo", crew: [{ character: custom.id, skin: "tuxedo" }, ...SAMPLE_CREW] });
    expect(drawImage).toHaveBeenCalledTimes(4);
    expect(drawImage.mock.calls.filter(([image]) => image.src === custom.idleImage)).toHaveLength(1);
    vi.mocked(drawCat).mockReset();
    renderReportCard(ctx, { stats: SAMPLE_BOSS_STATS, language: "en", skin: "tuxedo", sample: true });
    expect(drawCat).toHaveBeenCalledTimes(4);
    expect(vi.mocked(drawCat).mock.calls.map((call) => call[7])).toEqual(SAMPLE_CREW.map((member) => member.character));
    vi.mocked(drawCat).mockReset();
  });
  it.each(["today", "7d", "30d"] as const)("prints exact token totals, cache %, USD and the %s timeframe in both locales", (range) => {
    for (const language of ["en", "zh-CN"] as const) {
      const fillText = vi.fn();
      const ctx = new Proxy({}, { get: (_, key) => key === "fillText" ? fillText : key === "measureText" ? () => ({ width: 100 }) : key === "createRadialGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn() }) as CanvasRenderingContext2D;
      renderReportCard(ctx, { stats: SAMPLE_BOSS_STATS, language, skin: "tuxedo", usage: { ...SAMPLE_TOKEN_USAGE, range } });
      const labels = fillText.mock.calls.map((call) => call[0]);
      expect(labels).toContain("1,486,200"); expect(labels).toContain("$6.42");
      expect(labels.some((label) => label.includes("71%"))).toBe(true);
      expect(labels).toContain(`${usageRangeLabel(range, language)} · ${language === "en" ? "Boss Report" : "老板战报"}`);
      if (range !== "today") expect(labels.some((label) => /Today only|仅今日/.test(label))).toBe(true);
    }
  });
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
    expect(call.slice(5, 8)).toEqual([true, "zh-CN", character]);
    expect(call.at(-1)).toBe("gacha-chibi");
  });
  it("keeps the classic character for existing report callers", () => {
    const ctx = new Proxy({}, { get: (_, key) => key === "measureText" ? () => ({ width: 100 }) : key === "createRadialGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn() }) as CanvasRenderingContext2D;
    renderReportCard(ctx, { stats: SAMPLE_BOSS_STATS, skin: "tuxedo", language: "en" });
    expect(vi.mocked(drawCat).mock.lastCall?.[7]).toBe("cyber-cat");
  });
});


it.each(MODEL_STYLE_IDS)("forwards %s to every report crew portrait", (modelStyle) => {
  const ctx = new Proxy({}, { get: (_, key) => key === "measureText" ? () => ({ width: 100 }) : key === "createRadialGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn() }) as CanvasRenderingContext2D;
  vi.mocked(drawCat).mockClear();
  renderReportCard(ctx, { stats: SAMPLE_BOSS_STATS, skin: "tuxedo", language: "en", modelStyle, crew: [{ character: "custom:style", skin: "sakura" }, ...SAMPLE_CREW] });
  expect(drawCat).toHaveBeenCalledTimes(4);
  for (const call of vi.mocked(drawCat).mock.calls) expect(call.at(-1)).toBe(modelStyle);
});
