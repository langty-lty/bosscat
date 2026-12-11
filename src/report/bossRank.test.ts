import { describe, expect, it } from "vitest";
import { BOSS_RANKS, estimatePerks, formatCacheHitRate, formatCount, formatDuration, formatTokens, formatUsd, getBossRank, getProviderShares, hasActivity, SAMPLE_BOSS_STATS, SAMPLE_TOKEN_USAGE, usageRangeLabel } from "./bossRank";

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
    expect(usage.quotas[0]).toMatchObject({ provider: "codex", planType: "Pro", usedPercent: 33 });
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
