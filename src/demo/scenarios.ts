import type { AgentProvider, AgentSession, AgentState, CatSkinId } from "../types/agent";
import { clampIntensity } from "../types/agent";

export interface DemoCat { session: AgentSession; skin: CatSkinId }
export type PresetId = "frenzy" | "crew" | "waiting" | "error" | "done";
export const presets: { id: PresetId; name: string; hint: string }[] = [
  { id: "frenzy", name: "Coding Frenzy", hint: "Tiny paws. Big commits." },
  { id: "crew", name: "3-Cat AI Crew", hint: "Parallel purr-ocessing." },
  { id: "waiting", name: "Waiting Alert", hint: "Your human is required." },
  { id: "error", name: "Error Smoke", hint: "It worked on my desk." },
  { id: "done", name: "Ship It!", hint: "A well-earned coffee." },
];

export function createCat(id: string, provider: AgentProvider = "codex", state: AgentState = "idle", intensity = 0.5): DemoCat {
  return {
    skin: provider === "claude" ? "calico" : provider === "gemini" ? "cyber-void" : "tuxedo",
    session: { id, provider, name: provider === "t3" ? "T3" : provider[0].toUpperCase() + provider.slice(1),
      project: "bosscat", state, intensity: clampIntensity(intensity), toolName: "Bash",
      waitingMessage: "Approve the next move?", tokensTotal: 0, linesChanged: 0,
      toolCalls: 0, activeSeconds: 0, updatedAt: 0 },
  };
}

export function getPreset(id: PresetId): DemoCat[] {
  if (id === "crew") return [createCat("cat-1", "codex", "coding", 0.95), createCat("cat-2", "claude", "tool"), createCat("cat-3", "gemini", "thinking")];
  return [createCat("cat-1", "codex", id === "frenzy" ? "coding" : id, id === "frenzy" ? 0.95 : 0.7)];
}

export const REEL_DURATION = 18_000;
export const reelCues = [
  { at: 0, label: "Meet your desk mate", state: "idle" },
  { at: 1800, label: "A bright idea", state: "thinking" },
  { at: 3800, label: "Into the flow", state: "coding" },
  { at: 6500, label: "Assemble the crew", state: "crew" },
  { at: 9500, label: "A little human help", state: "waiting" },
  { at: 11500, label: "Plot twist", state: "error" },
  { at: 13200, label: "One more fix", state: "coding" },
  { at: 15500, label: "Ship it!", state: "done" },
] as const;

export function getReelFrame(elapsed: number) {
  const position = ((Number.isFinite(elapsed) ? elapsed : 0) % REEL_DURATION + REEL_DURATION) % REEL_DURATION;
  let cue: (typeof reelCues)[number] = reelCues[0];
  for (const item of reelCues) { if (position >= item.at) cue = item; }
  const cats = cue.state === "crew" ? getPreset("crew") : [createCat("cat-1", "codex", cue.state, cue.state === "coding" ? 0.95 : 0.6)];
  return { position, cue, cats };
}
