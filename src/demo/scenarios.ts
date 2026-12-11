import type { AgentProvider, AgentSession, AgentState, CatSkinId, CharacterId } from "../types/agent";
import { clampIntensity } from "../types/agent";

export interface DemoCat { session: AgentSession; skin: CatSkinId; character: CharacterId; agentSlot?: number; agentKey?: string }

export function createCat(id: string, provider: AgentProvider = "codex", state: AgentState = "idle", intensity = 0.5, character: CharacterId = "cyber-cat"): DemoCat {
  return {
    character,
    skin: provider === "claude" ? "calico" : provider === "gemini" ? "cyber-void" : "tuxedo",
    session: { id, provider, name: provider[0].toUpperCase() + provider.slice(1),
      project: "bosscat", state, intensity: clampIntensity(intensity), toolName: "Bash",
      tokensTotal: 0, linesChanged: 0,
      toolCalls: 0, activeSeconds: 0, updatedAt: 0 },
  };
}
