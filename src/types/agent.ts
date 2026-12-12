export type DockMode = "free" | "bottom" | "top" | "left" | "right";
export interface TrayMenuPreferences {
  hoverFade: boolean;
  ghostMode: boolean;
  activeOnly: boolean;
  mergeSameAgent: boolean;
  alwaysOnTop: boolean;
  sound: boolean;
  pomodoroRunning: boolean;
  language: "zh-CN" | "en";
}

export interface AppVersionInfo {
  currentVersion: string;
  gitSha: string;
  buildUnix: number;
  buildId: string;
  repoUrl: string;
  authorName?: string;
  authorQq?: string;
  starUrl?: string;
  license?: string;
  attributionSeal?: string;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseUrl: string;
  buildId: string;
  assetName?: string | null;
  assetUrl?: string | null;
  assetSha256?: string | null;
  canAutoInstall?: boolean;
}

export interface UpdateProgressEvent {
  stage: "downloading" | "verifying" | "installing" | "restarting";
  message: string;
}

export const DOCK_MODES: DockMode[] = ["free", "bottom", "top", "left", "right"];
export type AgentProvider = string;
export type AgentState = "idle" | "thinking" | "coding" | "tool" | "waiting" | "error" | "done";
export const MODEL_STYLE_IDS = ["gacha-chibi", "live2d-cel", "figurine-3d", "hd-pixel"] as const;
export type ModelStyleId = typeof MODEL_STYLE_IDS[number];
export type CatSkinId = "tuxedo" | "calico" | "cyber-void" | "sakura";
export const MASCOT_CHARACTER_IDS = ["overtime-cat", "lobster", "milk-dragon", "doubao", "cyber-cat"] as const;
export const MILK_FAMILY_CHARACTER_IDS = ["nai-wa", "nai-dan", "nai-dou", "xiao-nai-wa", "nai-mao", "nai-gou", "nai-cha", "sigma-nai"] as const;
export const AI_GIRL_CHARACTER_IDS = ["whale", "gpt-girl", "claude-girl", "gemini-girl", "grok-girl", "glm-girl", "qwen-girl", "kimi-girl", "ernie-girl"] as const;
export type BuiltInCharacterId = typeof MASCOT_CHARACTER_IDS[number] | typeof MILK_FAMILY_CHARACTER_IDS[number] | typeof AI_GIRL_CHARACTER_IDS[number];
export type CharacterId = BuiltInCharacterId | `custom:${string}`;
export const CHARACTER_IDS: BuiltInCharacterId[] = [...MASCOT_CHARACTER_IDS, ...AI_GIRL_CHARACTER_IDS, ...MILK_FAMILY_CHARACTER_IDS];
export function isMilkFamilyCharacter(id: string): id is typeof MILK_FAMILY_CHARACTER_IDS[number] {
  return MILK_FAMILY_CHARACTER_IDS.some((character) => character === id);
}
export function isCustomCharacterId(id: unknown): id is `custom:${string}` {
  return typeof id === "string" && id.startsWith("custom:") && id.length > 7;
}

export type UsageRange = "today" | "7d" | "30d";
export interface ModelUsageEntry {
  model: string; provider: string; requests: number;
  inputTokens: number; outputTokens: number; cachedTokens: number;
  cacheWriteTokens: number; reasoningTokens: number; totalTokens: number;
  estimatedCostUsd: number; priced: boolean;
}
export interface ProviderUsageEntry {
  provider: string; requests: number; totalTokens: number; estimatedCostUsd: number;
}
export interface QuotaSnapshot {
  provider: string; planType?: string; usedPercent: number; windowMinutes?: number; resetsAt?: number;
}
export interface TokenUsageReport {
  range: UsageRange; totalTokens: number; inputTokens: number; outputTokens: number;
  cachedTokens: number; cacheWriteTokens: number; reasoningTokens: number;
  cacheHitRate: number; requestCount: number; estimatedCostUsd: number;
  models: ModelUsageEntry[]; providers: ProviderUsageEntry[]; quotas: QuotaSnapshot[];
  daily?: DailyUsageBucket[];
}

export interface DailyUsageBucket {
  date: string; totalTokens: number; inputTokens: number; outputTokens: number;
  cachedTokens: number; requests: number; estimatedCostUsd: number;
}

export interface AgentSlotAppearance { character: CharacterId; skin?: CatSkinId }
export interface KnownAgent { key: string; name: string; character: CharacterId; skin?: CatSkinId; slots?: Record<string, AgentSlotAppearance>; hidden?: boolean; lastSeen: number }
export interface DetectedAgent { key: string; name: string }

export const KNOWN_PROVIDERS: Record<string, string> = {
  codex: "Codex", chatgpt: "ChatGPT", claude: "Claude Code", gemini: "Gemini", cursor: "Cursor",
  dsh: "DSH", deepseek: "DeepSeek", workbuddy: "WorkBuddy", opencode: "OpenCode", windsurf: "Windsurf",
  trae: "Trae", kiro: "Kiro", kimi: "Kimi", qwen: "Qwen", glm: "GLM", grok: "Grok", ernie: "ERNIE", doubao: "Doubao", custom: "Custom",
};
export function normalizeProvider(provider: string) {
  return provider.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32) || "custom";
}
export function getProviderName(provider: string) {
  return Object.hasOwn(KNOWN_PROVIDERS, provider) ? KNOWN_PROVIDERS[provider] : provider.charAt(0).toUpperCase() + provider.slice(1);
}

export interface AgentSession {
  id: string;
  provider: AgentProvider;
  name: string;
  project?: string;
  state: AgentState;
  intensity: number;
  detail?: string;
  toolName?: string;
  waitingMessage?: string;
  windowHint?: string;
  source?: string;
  totalTokens?: number;
  tokensTotal: number;
  linesChanged: number;
  toolCalls: number;
  activeSeconds: number;
  updatedAt: number;
}

export const AGENT_STATES: AgentState[] = ["idle", "thinking", "coding", "tool", "waiting", "error", "done"];
export const PROVIDERS: AgentProvider[] = ["codex", "claude", "gemini", "cursor", "custom"];

export interface DailyBossStats {
  date: string;
  totalActiveSeconds: number;
  totalTokens: number;
  totalLinesChanged: number;
  totalToolCalls: number;
  errorCount: number;
  waitingCount: number;
  providerSeconds: Record<string, number>;
}

export interface HookConnectionInfo {
  port: number;
  running: boolean;
  eventUrl: string;
  claudeHookUrl: string;
  codexHookUrl: string;
  codexNotifySnippet?: string;
  claudeHookSnippet: string;
  powershellTestCommand: string;
  curlTestCommand: string;
}

export function clampIntensity(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

export interface HookInstallResult {
  targetPath: string;
  backupPath?: string | null;
  scriptPath?: string | null;
  port: number;
}
