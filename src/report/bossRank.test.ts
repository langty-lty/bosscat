import { describe, expect, it } from "vitest";
import { SAMPLE_DAILY_USAGE, sampleTokenUsage, heatmapLevel, BOSS_RANKS, estimatePerks, filterTokenUsage, formatCacheHitRate, formatCount, formatDuration, formatTokens, formatUsd, getBossRank, getProviderShares, hasActivity, SAMPLE_BOSS_STATS, SAMPLE_TOKEN_USAGE, usageRangeLabel } from "./bossRank";

const empty = { ...SAMPLE_BOSS_STATS, totalActiveSeconds: 0, totalTokens: 0, totalLinesChanged: 0, totalToolCalls: 0, errorCount: 0, waitingCount: 0, providerSeconds: {} };

describe("daily boss ranks", () => {
  it("formats exact token counts, ratio-based cache rates and USD without compact rounding", () => {
    expect(formatTokens(1486200)).toBe("1,486,200");
    expect(formatTokens(1486200, "zh-CN")).toBe("1,486,200");
    expect(formatCacheHitRate(0.71)).toBe("71%");
    expect(formatCacheHitRate(0.722)).toBe("72%");
    expect(formatCacheHitRate(0)).toBe("0%");
    expect(formatCacheHitRate(2)).toBe("100%");
    expect(formatUsd(6.42)).toBe("$6.42");
    for (const value of [-1, NaN, Infinity]) {
      expect(formatTokens(value)).toBe("0"); expect(formatCacheHitRate(value)).toBe("0%"); expect(formatUsd(value)).toBe("$0.00");
    }
  });
  it.each(["today", "7d", "30d"] as const)("labels %s in both report languages", (range) => {
    const index = ["today", "7d", "30d"].indexOf(range);
    expect(usageRangeLabel(range)).toBe(["Today", "7d", "30d"][index]);
    expect(usageRangeLabel(range, "zh-CN")).toBe(["今日", "7天", "30天"][index]);
  });
  it("keeps the sample model/provider totals, cost, cache ratio and quota consistent", () => {
    const usage = SAMPLE_TOKEN_USAGE;
    expect(usage.inputTokens + usage.outputTokens).toBe(usage.totalTokens);
    expect(usage.models.reduce((sum, model) => sum + model.totalTokens, 0)).toBe(usage.totalTokens);
    expect(usage.models.reduce((sum, model) => sum + model.requests, 0)).toBe(usage.requestCount);
    expect(usage.models.reduce((sum, model) => sum + model.cachedTokens, 0)).toBe(usage.cachedTokens);
    expect(usage.models.reduce((sum, model) => sum + model.estimatedCostUsd, 0)).toBeCloseTo(usage.estimatedCostUsd);
    expect(usage.cachedTokens / usage.inputTokens).toBeCloseTo(usage.cacheHitRate);
    expect(usage.providers.reduce((sum, provider) => sum + provider.totalTokens, 0)).toBe(usage.totalTokens);
    expect(usage.providers.map((entry) => entry.provider)).toEqual(["codex", "gemini", "claude"]);
    expect(usage.models.map((entry) => entry.provider)).toEqual(["codex", "gemini", "claude"]);
    for (const provider of usage.providers) {
      const models = usage.models.filter((model) => model.provider === provider.provider);
      expect(models.reduce((sum, model) => sum + model.requests, 0)).toBe(provider.requests);
      expect(models.reduce((sum, model) => sum + model.totalTokens, 0)).toBe(provider.totalTokens);
      expect(models.reduce((sum, model) => sum + model.estimatedCostUsd, 0)).toBeCloseTo(provider.estimatedCostUsd);
    }
    expect(usage.quotas[0]).toMatchObject({ provider: "codex", planType: "Pro", usedPercent: 33 });
  });
  it("showcases real agents in the sample activity without an orchestration tool", () => {
    expect(Object.keys(SAMPLE_BOSS_STATS.providerSeconds)).toEqual(["codex", "claude", "gemini", "cursor", "dsh", "chatgpt"]);
    expect(Object.values(SAMPLE_BOSS_STATS.providerSeconds).reduce((sum, seconds) => sum + seconds, 0)).toBe(SAMPLE_BOSS_STATS.totalActiveSeconds);
  });
  it("progresses at each activity boundary in both languages", () => {
    BOSS_RANKS.forEach((rank, i) => {
      const stats = { ...empty, totalActiveSeconds: rank.seconds };
      expect(getBossRank(stats)).toEqual({ level: i + 1, title: rank.en });
      expect(getBossRank(stats, "zh-CN").title).toBe(rank["zh-CN"]);
      if (i) expect(getBossRank({ ...stats, totalActiveSeconds: rank.seconds - 1 }).level).toBe(i);
    });
    expect(getBossRank(SAMPLE_BOSS_STATS).level).toBe(5);
  });

  it("formats durations and counts naturally in English and Chinese", () => {
    expect(formatDuration(23040)).toBe("6h 24m");
    expect(formatDuration(23040, "zh-CN")).toBe("6小时 24分");
    expect(formatDuration(90)).toBe("1m");
    expect(formatDuration(30, "zh-CN")).toBe("30秒");
    expect(formatCount(486200)).toBe("486.2K");
    expect(formatCount(486200, "zh-CN")).toBe("48.6万");
    expect(estimatePerks(SAMPLE_BOSS_STATS)).toEqual({ coffeeCups: 19, timeSavedSeconds: 23040 });
  });

  it("rounds provider shares to 100 and preserves dynamic providers", () => {
    expect(getProviderShares(SAMPLE_BOSS_STATS).map((share) => share.percent)).toEqual([42, 30, 12, 8, 6, 2]);
    const thirds = getProviderShares({ ...empty, providerSeconds: { codex: 1, claude: 1, future: 1, cursor: -4, t3: NaN } });
    expect(thirds.reduce((sum, share) => sum + share.percent, 0)).toBe(100);
    expect(thirds.find((share) => share.provider === "future")?.seconds).toBe(1);
    expect(thirds.map((share) => share.percent)).toEqual([34, 33, 33]);
  });

  it("handles zero and malformed numeric stats without inventing activity", () => {
    expect(hasActivity(empty)).toBe(false);
    expect(hasActivity({ ...empty, waitingCount: 1 })).toBe(true);
    expect(getBossRank(empty).level).toBe(1);
    expect(getProviderShares(empty).every((share) => share.percent === 0)).toBe(true);
    for (const value of [-1, NaN, Infinity]) {
      expect(formatDuration(value)).toBe("0s");
      expect(formatCount(value)).toBe("0");
      expect(estimatePerks({ ...empty, totalActiveSeconds: value }).coffeeCups).toBe(0);
    }
  });
  it("keeps DSH and WorkBuddy separate and includes every dynamic key", () => {
    expect(getProviderShares({ ...empty, providerSeconds: { dsh: 10, workbuddy: 20, "custom-bot": 10 } })).toEqual([
      { provider: "dsh", seconds: 10, percent: 25 }, { provider: "workbuddy", seconds: 20, percent: 50 }, { provider: "custom-bot", seconds: 10, percent: 25 },
    ]);
  });
});

describe("token usage provider filter", () => {
  it("keeps the complete report for all providers", () => {
    expect(filterTokenUsage(SAMPLE_TOKEN_USAGE, "all")).toBe(SAMPLE_TOKEN_USAGE);
  });
  it.each([
    ["codex", 1000000, 900000, 100000, 720000, 0, 64000, 112, 2.88],
    ["gemini", 370000, 320000, 50000, 172000, 0, 0, 54, 1.54],
    ["claude", 116200, 100000, 16200, 45200, 48000, 0, 18, 2],
  ] as const)("recomputes tokens, cache and cost for %s", (provider, totalTokens, inputTokens, outputTokens, cachedTokens, cacheWriteTokens, reasoningTokens, requestCount, estimatedCostUsd) => {
    const before = structuredClone(SAMPLE_TOKEN_USAGE);
    const usage = filterTokenUsage(SAMPLE_TOKEN_USAGE, provider);
    expect(usage).toMatchObject({ range: "today", totalTokens, inputTokens, outputTokens, cachedTokens, cacheWriteTokens, reasoningTokens, requestCount, estimatedCostUsd });
    expect(usage.cacheHitRate).toBeCloseTo(cachedTokens / inputTokens);
    expect(usage.models).toEqual(SAMPLE_TOKEN_USAGE.models.filter((model) => model.provider === provider));
    expect(usage.providers).toEqual(SAMPLE_TOKEN_USAGE.providers.filter((entry) => entry.provider === provider));
    expect(usage.quotas).toEqual(SAMPLE_TOKEN_USAGE.quotas.filter((quota) => quota.provider === provider));
    expect(SAMPLE_TOKEN_USAGE).toEqual(before);
  });
  it("weights cache hits by input tokens across multiple models and includes unpriced tokens", () => {
    const model = { ...SAMPLE_TOKEN_USAGE.models[0], provider: "future-ai" };
    const usage = filterTokenUsage({ ...SAMPLE_TOKEN_USAGE, range: "7d", models: [model, { ...model, model: "unpriced", inputTokens: 100000, outputTokens: 20000, totalTokens: 120000, cachedTokens: 0, cacheWriteTokens: 10000, reasoningTokens: 1000, requests: 3, estimatedCostUsd: 0, priced: false }] }, "future-ai");
    expect(usage).toMatchObject({ range: "7d", totalTokens: 1120000, inputTokens: 1000000, outputTokens: 120000, cachedTokens: 720000, cacheWriteTokens: 10000, reasoningTokens: 65000, requestCount: 115, estimatedCostUsd: 2.88, cacheHitRate: 0.72 });
    expect(usage.models).toHaveLength(2);
  });
  it("returns empty totals and a finite cache rate for a missing provider", () => {
    expect(filterTokenUsage(SAMPLE_TOKEN_USAGE, "missing")).toMatchObject({ range: "today", totalTokens: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0, requestCount: 0, estimatedCostUsd: 0, cacheHitRate: 0, models: [], providers: [], quotas: [] });
  });
  it("handles an output-only model without dividing by zero", () => {
    const model = { ...SAMPLE_TOKEN_USAGE.models[0], inputTokens: 0, cachedTokens: 0, totalTokens: 100000 };
    const usage = filterTokenUsage({ ...SAMPLE_TOKEN_USAGE, models: [model] }, "codex");
    expect(usage.cacheHitRate).toBe(0);
    expect(usage.totalTokens).toBe(100000);
  });
});


describe("daily history and heatmap levels", () => {
  it.each([[0, 100, 0], [-5, 100, 0], [NaN, 100, 0], [Infinity, 100, 0], [1, 0, 0], [1, NaN, 0], [1, 100, 1], [25, 100, 1], [26, 100, 2], [50, 100, 2], [51, 100, 3], [75, 100, 3], [76, 100, 4], [100, 100, 4], [1000, 100, 4]])("maps %s of %s to level %s", (tokens, max, level) => {
    expect(heatmapLevel(tokens, max)).toBe(level);
  });
  it("provides deterministic chronological dates and consistent daily numbers", () => {
    expect(SAMPLE_DAILY_USAGE).toHaveLength(30); expect(SAMPLE_TOKEN_USAGE.daily).toBe(SAMPLE_DAILY_USAGE);
    expect(SAMPLE_DAILY_USAGE.map((day) => day.date)).toEqual([...SAMPLE_DAILY_USAGE.map((day) => day.date)].sort());
    expect(new Set(SAMPLE_DAILY_USAGE.map((day) => day.date)).size).toBe(30);
    for (const day of SAMPLE_DAILY_USAGE) { expect(day.inputTokens + day.outputTokens).toBe(day.totalTokens); expect(day.cachedTokens).toBeLessThanOrEqual(day.inputTokens); expect(day.estimatedCostUsd).toBeGreaterThanOrEqual(0); }
    expect(SAMPLE_DAILY_USAGE.some((day) => day.totalTokens === 0)).toBe(true);
    expect(SAMPLE_DAILY_USAGE.at(-1)).toMatchObject({ totalTokens: SAMPLE_TOKEN_USAGE.totalTokens, estimatedCostUsd: SAMPLE_TOKEN_USAGE.estimatedCostUsd });
  });
  it.each([["today", 1], ["7d", 7], ["30d", 30]] as const)("slices %s history and aggregates its KPIs", (range, length) => {
    const sample = sampleTokenUsage(range);
    expect(sample.daily).toHaveLength(length); expect(sample.daily?.at(-1)).toEqual(SAMPLE_DAILY_USAGE.at(-1));
    expect(sample.totalTokens).toBe(sample.daily!.reduce((sum, day) => sum + day.totalTokens, 0));
    expect(sample.estimatedCostUsd).toBeCloseTo(sample.daily!.reduce((sum, day) => sum + day.estimatedCostUsd, 0));
    expect(sample.models.reduce((sum, model) => sum + model.estimatedCostUsd, 0)).toBeCloseTo(sample.estimatedCostUsd);
    expect(sample.models.reduce((sum, model) => sum + model.requests, 0)).toBe(sample.requestCount);
    expect(sample.models.reduce((sum, model) => sum + model.totalTokens, 0)).toBe(sample.totalTokens);
  });
  it("scales daily fields per provider without changing the source", () => {
    const original = structuredClone(SAMPLE_TOKEN_USAGE);
    const filtered = filterTokenUsage(SAMPLE_TOKEN_USAGE, "codex");
    expect(filtered.daily).toHaveLength(30);
    filtered.daily!.forEach((day, i) => {
      const source = SAMPLE_DAILY_USAGE[i];
      expect(day.date).toBe(source.date);
      expect(day.totalTokens).toBe(Math.round(source.totalTokens * 1000000 / 1486200));
      expect(day.inputTokens).toBe(Math.round(source.inputTokens * 900000 / 1320000));
      expect(day.outputTokens).toBe(Math.round(source.outputTokens * 100000 / 166200));
      expect(day.cachedTokens).toBe(Math.round(source.cachedTokens * 720000 / 937200));
      expect(day.requests).toBe(Math.round(source.requests * 112 / 184));
      expect(day.estimatedCostUsd).toBeCloseTo(source.estimatedCostUsd * 2.88 / 6.42);
    });
    expect(SAMPLE_TOKEN_USAGE).toEqual(original);
  });
  it("supports older reports without daily history and zero denominators", () => {
    const { daily: _daily, ...older } = SAMPLE_TOKEN_USAGE;
    expect(filterTokenUsage(older, "codex").daily).toBeUndefined();
    const empty = filterTokenUsage(SAMPLE_TOKEN_USAGE, "missing");
    expect(empty.daily?.every((day) => day.totalTokens === 0 && day.estimatedCostUsd === 0)).toBe(true);
    expect(filterTokenUsage(empty, "missing").daily?.every((day) => Number.isFinite(day.estimatedCostUsd))).toBe(true);
  });
});
