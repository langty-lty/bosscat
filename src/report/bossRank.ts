import { type DailyBossStats, type DailyUsageBucket, type TokenUsageReport, type UsageRange } from "../types/agent";

export type ReportLanguage = "en" | "zh-CN";
export const positive = (value: number) => Number.isFinite(value) ? Math.max(0, value) : 0;

export const BOSS_RANKS = [
  { seconds: 0, en: "Coffee Intern", "zh-CN": "摸鱼实习生" },
  { seconds: 1800, en: "Pawject Manager", "zh-CN": "猫咪项目经理" },
  { seconds: 7200, en: "Chief Coffee Officer", "zh-CN": "首席咖啡官" },
  { seconds: 14400, en: "Keyboard Kingdom Boss", "zh-CN": "键盘王国大老板" },
  { seconds: 21600, en: "Supreme Paw Overlord", "zh-CN": "终极甩手掌柜" },
] as const;

export function getBossRank(stats: DailyBossStats, language: ReportLanguage = "en") {
  let index = 0;
  BOSS_RANKS.forEach((rank, i) => { if (positive(stats.totalActiveSeconds) >= rank.seconds) index = i; });
  return { level: index + 1, title: BOSS_RANKS[index][language] };
}

export function formatDuration(seconds: number, language: ReportLanguage = "en") {
  const total = Math.floor(positive(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (language === "zh-CN") return hours ? `${hours}小时 ${minutes}分` : minutes ? `${minutes}分` : `${total}秒`;
  return hours ? `${hours}h ${minutes}m` : minutes ? `${minutes}m` : `${total}s`;
}

export function formatCount(value: number, language: ReportLanguage = "en") {
  return new Intl.NumberFormat(language, { notation: "compact", maximumFractionDigits: 1 }).format(positive(value));
}

export function formatTokens(value: number, language: ReportLanguage = "en") {
  return new Intl.NumberFormat(language, { maximumFractionDigits: 0 }).format(positive(value));
}
export function formatUsd(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(positive(value));
}
export function formatCacheHitRate(value: number) {
  return `${Math.round(Math.min(1, positive(value)) * 100)}%`;
}
export function usageRangeLabel(range: UsageRange, language: ReportLanguage = "en") {
  return (language === "zh-CN" ? { today: "今日", "7d": "7天", "30d": "30天" } : { today: "Today", "7d": "7d", "30d": "30d" })[range];
}

export function filterTokenUsage(usage: TokenUsageReport, provider: string): TokenUsageReport {
  if (provider === "all") return usage;
  const filtered: TokenUsageReport = {
    range: usage.range, totalTokens: 0, inputTokens: 0, outputTokens: 0,
    cachedTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0,
    cacheHitRate: 0, requestCount: 0, estimatedCostUsd: 0,
    models: usage.models.filter((model) => model.provider === provider),
    providers: usage.providers.filter((entry) => entry.provider === provider),
    quotas: usage.quotas.filter((quota) => quota.provider === provider),
  };
  for (const model of filtered.models) {
    filtered.totalTokens += model.totalTokens;
    filtered.inputTokens += model.inputTokens;
    filtered.outputTokens += model.outputTokens;
    filtered.cachedTokens += model.cachedTokens;
    filtered.cacheWriteTokens += model.cacheWriteTokens;
    filtered.reasoningTokens += model.reasoningTokens;
    filtered.requestCount += model.requests;
    filtered.estimatedCostUsd += model.estimatedCostUsd;
  }
  filtered.cacheHitRate = filtered.inputTokens ? filtered.cachedTokens / filtered.inputTokens : 0;
  // Logs expose daily totals across providers. Preserve the shape using each
  // provider's share per metric; these daily provider values are estimates.
  const ratio = (part: number, total: number) => total > 0 ? part / total : 0;
  filtered.daily = usage.daily?.map((day) => ({
    date: day.date,
    totalTokens: Math.round(day.totalTokens * ratio(filtered.totalTokens, usage.totalTokens)),
    inputTokens: Math.round(day.inputTokens * ratio(filtered.inputTokens, usage.inputTokens)),
    outputTokens: Math.round(day.outputTokens * ratio(filtered.outputTokens, usage.outputTokens)),
    cachedTokens: Math.round(day.cachedTokens * ratio(filtered.cachedTokens, usage.cachedTokens)),
    requests: Math.round(day.requests * ratio(filtered.requestCount, usage.requestCount)),
    estimatedCostUsd: day.estimatedCostUsd * ratio(filtered.estimatedCostUsd, usage.estimatedCostUsd),
  }));
  return filtered;
}

export function heatmapLevel(tokens: number, maxTokens: number): 0 | 1 | 2 | 3 | 4 {
  if (!Number.isFinite(tokens) || tokens <= 0 || !Number.isFinite(maxTokens) || maxTokens <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil(tokens / maxTokens * 4))) as 1 | 2 | 3 | 4;
}

export function estimatePerks(stats: DailyBossStats) {
  const timeSavedSeconds = Math.floor(positive(stats.totalActiveSeconds));
  // A playful delegation estimate, not measured human time saved; one coffee per 20 AI minutes.
  return { timeSavedSeconds, coffeeCups: Math.floor(timeSavedSeconds / 1200) };
}

export function hasActivity(stats: DailyBossStats) {
  return [stats.totalActiveSeconds, stats.totalTokens, stats.totalToolCalls, stats.totalLinesChanged, stats.waitingCount, stats.errorCount,
    ...Object.values(stats.providerSeconds)].some((value) => positive(value) > 0);
}

export function getProviderShares(stats: DailyBossStats) {
  const entries = Object.entries(stats.providerSeconds).map(([provider, value]) => [provider, positive(value)] as const).filter(([, value]) => value > 0);
  const total = entries.reduce((sum, [, value]) => sum + value, 0);
  const shares = entries.map(([provider, seconds]) => ({ provider, seconds, percent: total ? Math.floor(seconds / total * 100) : 0 }));
  // Largest remainders keep rounded percentages at exactly 100, including small crews.
  if (total) {
    const order = [...shares].sort((a, b) => (b.seconds / total * 100 - b.percent) - (a.seconds / total * 100 - a.percent));
    const remaining = 100 - shares.reduce((sum, share) => sum + share.percent, 0);
    for (let i = 0; i < remaining; i++) order[i].percent++;
  }
  return shares;
}

export const SAMPLE_BOSS_STATS: DailyBossStats = {
  date: "2026-12-11", totalActiveSeconds: 23040, totalTokens: 486200, totalLinesChanged: 2847,
  totalToolCalls: 384, errorCount: 3, waitingCount: 12,
  providerSeconds: { codex: 9677, claude: 6912, gemini: 2765, cursor: 1843, dsh: 1382, chatgpt: 461 },
};

export const SAMPLE_DAILY_USAGE: DailyUsageBucket[] = Array.from({ length: 30 }, (_, i) => {
  const date = new Date(Date.UTC(2026, 10, 12 + i)).toISOString().slice(0, 10);
  const factor = i === 29 ? 1 : i % 7 === 2 ? 0 : (35 + (i * 37 % 130)) / 100;
  const inputTokens = Math.round(1320000 * factor), outputTokens = Math.round(166200 * factor);
  return { date, inputTokens, outputTokens, totalTokens: inputTokens + outputTokens, cachedTokens: Math.round(937200 * factor), requests: Math.round(184 * factor), estimatedCostUsd: Math.round(642 * factor) / 100 };
});

export const SAMPLE_TOKEN_USAGE: TokenUsageReport = {
  range: "today", totalTokens: 1486200, inputTokens: 1320000, outputTokens: 166200,
  cachedTokens: 937200, cacheWriteTokens: 48000, reasoningTokens: 64000,
  cacheHitRate: 0.71, requestCount: 184, estimatedCostUsd: 6.42,
  models: [
    { model: "gpt-6.1-sol", provider: "codex", requests: 112, inputTokens: 900000, outputTokens: 100000, cachedTokens: 720000, cacheWriteTokens: 0, reasoningTokens: 64000, totalTokens: 1000000, estimatedCostUsd: 2.88, priced: true },
    { model: "gemini-4-neon-high", provider: "gemini", requests: 54, inputTokens: 320000, outputTokens: 50000, cachedTokens: 172000, cacheWriteTokens: 0, reasoningTokens: 0, totalTokens: 370000, estimatedCostUsd: 1.54, priced: true },
    { model: "claude-opus-5-5", provider: "claude", requests: 18, inputTokens: 100000, outputTokens: 16200, cachedTokens: 45200, cacheWriteTokens: 48000, reasoningTokens: 0, totalTokens: 116200, estimatedCostUsd: 2, priced: true },
  ],
  providers: [
    { provider: "codex", requests: 112, totalTokens: 1000000, estimatedCostUsd: 2.88 },
    { provider: "gemini", requests: 54, totalTokens: 370000, estimatedCostUsd: 1.54 },
    { provider: "claude", requests: 18, totalTokens: 116200, estimatedCostUsd: 2 },
  ],
  quotas: [{ provider: "codex", planType: "Pro", usedPercent: 33, windowMinutes: 300 }],
  daily: SAMPLE_DAILY_USAGE,
};

export function sampleTokenUsage(range: UsageRange): TokenUsageReport {
  const daily = SAMPLE_DAILY_USAGE.slice(range === "today" ? -1 : range === "7d" ? -7 : -30);
  const sum = (key: keyof Omit<DailyUsageBucket, "date">) => daily.reduce((total, day) => total + day[key], 0);
  const factor = sum("totalTokens") / SAMPLE_TOKEN_USAGE.totalTokens;
  const requestCount = sum("requests");
  const modelRequests = SAMPLE_TOKEN_USAGE.models.map((model) => Math.floor(model.requests * requestCount / SAMPLE_TOKEN_USAGE.requestCount));
  const remainderOrder = SAMPLE_TOKEN_USAGE.models.map((model, i) => ({ i, fraction: model.requests * requestCount / SAMPLE_TOKEN_USAGE.requestCount - modelRequests[i] })).sort((a, b) => b.fraction - a.fraction);
  const remainingRequests = requestCount - modelRequests.reduce((total, count) => total + count, 0);
  for (let i = 0; i < remainingRequests; i++) modelRequests[remainderOrder[i].i]++;
  const models = SAMPLE_TOKEN_USAGE.models.map((model, i) => ({ ...model,
    requests: modelRequests[i], inputTokens: Math.round(model.inputTokens * factor), outputTokens: Math.round(model.outputTokens * factor),
    cachedTokens: Math.round(model.cachedTokens * factor), cacheWriteTokens: Math.round(model.cacheWriteTokens * factor), reasoningTokens: Math.round(model.reasoningTokens * factor),
    totalTokens: Math.round(model.totalTokens * factor), estimatedCostUsd: model.estimatedCostUsd * sum("estimatedCostUsd") / SAMPLE_TOKEN_USAGE.estimatedCostUsd,
  }));
  return { ...SAMPLE_TOKEN_USAGE, range, daily, totalTokens: sum("totalTokens"), inputTokens: sum("inputTokens"), outputTokens: sum("outputTokens"),
    cachedTokens: sum("cachedTokens"), requestCount: sum("requests"), estimatedCostUsd: sum("estimatedCostUsd"),
    cacheWriteTokens: models.reduce((sum, model) => sum + model.cacheWriteTokens, 0), reasoningTokens: models.reduce((sum, model) => sum + model.reasoningTokens, 0),
    models, providers: SAMPLE_TOKEN_USAGE.providers.map((entry) => {
      const own = models.filter((model) => model.provider === entry.provider);
      return { ...entry, requests: own.reduce((sum, model) => sum + model.requests, 0), totalTokens: own.reduce((sum, model) => sum + model.totalTokens, 0), estimatedCostUsd: own.reduce((sum, model) => sum + model.estimatedCostUsd, 0) };
    }),
  };
}
