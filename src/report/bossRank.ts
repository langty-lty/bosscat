import { PROVIDERS, type AgentProvider, type DailyBossStats } from "../types/agent";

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
  const seconds = Object.fromEntries(PROVIDERS.map((provider) => [provider, 0])) as Record<AgentProvider, number>;
  for (const [provider, value] of Object.entries(stats.providerSeconds)) {
    seconds[PROVIDERS.includes(provider as AgentProvider) ? provider as AgentProvider : "custom"] += positive(value);
  }
  const total = Object.values(seconds).reduce((sum, value) => sum + value, 0);
  const shares = PROVIDERS.map((provider) => ({ provider, seconds: seconds[provider], percent: total ? Math.floor(seconds[provider] / total * 100) : 0 }));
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
