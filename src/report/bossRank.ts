import { type DailyBossStats, type TokenUsageReport, type UsageRange } from "../types/agent";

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
  return filtered;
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
  providerSeconds: { codex: 9677, claude: 6912, gemini: 2765, cursor: 1843, t3: 1382, custom: 461 },
};

export const SAMPLE_TOKEN_USAGE: TokenUsageReport = {
  range: "today", totalTokens: 1486200, inputTokens: 1320000, outputTokens: 166200,
  cachedTokens: 937200, cacheWriteTokens: 48000, reasoningTokens: 64000,
  cacheHitRate: 0.71, requestCount: 184, estimatedCostUsd: 6.42,
  models: [
    { model: "gpt-6.1-sol", provider: "codex", requests: 112, inputTokens: 900000, outputTokens: 100000, cachedTokens: 720000, cacheWriteTokens: 0, reasoningTokens: 64000, totalTokens: 1000000, estimatedCostUsd: 2.88, priced: true },
    { model: "gemini-4-neon-high", provider: "t3", requests: 32, inputTokens: 200000, outputTokens: 30000, cachedTokens: 100000, cacheWriteTokens: 0, reasoningTokens: 0, totalTokens: 230000, estimatedCostUsd: 0.96, priced: true },
    { model: "gemini-4-neon-high", provider: "gemini", requests: 22, inputTokens: 120000, outputTokens: 20000, cachedTokens: 72000, cacheWriteTokens: 0, reasoningTokens: 0, totalTokens: 140000, estimatedCostUsd: 0.58, priced: true },
    { model: "claude-opus-5-5", provider: "claude", requests: 18, inputTokens: 100000, outputTokens: 16200, cachedTokens: 45200, cacheWriteTokens: 48000, reasoningTokens: 0, totalTokens: 116200, estimatedCostUsd: 2, priced: true },
  ],
  providers: [
    { provider: "codex", requests: 112, totalTokens: 1000000, estimatedCostUsd: 2.88 },
    { provider: "t3", requests: 32, totalTokens: 230000, estimatedCostUsd: 0.96 },
    { provider: "gemini", requests: 22, totalTokens: 140000, estimatedCostUsd: 0.58 },
    { provider: "claude", requests: 18, totalTokens: 116200, estimatedCostUsd: 2 },
  ],
  quotas: [{ provider: "codex", planType: "Pro", usedPercent: 33, windowMinutes: 300 }],
};
