export type AgentProvider = "codex" | "claude" | "gemini" | "cursor" | "t3" | "custom";
export type AgentState = "idle" | "thinking" | "coding" | "tool" | "waiting" | "error" | "done";
export type CatSkinId = "tuxedo" | "calico" | "cyber-void" | "sakura";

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
  tokensTotal: number;
  linesChanged: number;
  toolCalls: number;
  activeSeconds: number;
  updatedAt: number;
}

export const AGENT_STATES: AgentState[] = ["idle", "thinking", "coding", "tool", "waiting", "error", "done"];
export const PROVIDERS: AgentProvider[] = ["codex", "claude", "gemini", "cursor", "t3", "custom"];

export function clampIntensity(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}
