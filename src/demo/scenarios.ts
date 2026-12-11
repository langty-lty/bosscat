import type { AgentProvider, AgentSession, AgentState, CatSkinId, CharacterId } from "../types/agent";
import { translations, type Language } from "../i18n";
import { clampIntensity } from "../types/agent";

export interface DemoCat { session: AgentSession; skin: CatSkinId; character: CharacterId }
export type PresetId = "frenzy" | "crew" | "all-star" | "waiting" | "error" | "done";
export const presets: { id: PresetId }[] = [
  { id: "frenzy" }, { id: "crew" }, { id: "all-star" }, { id: "waiting" }, { id: "error" }, { id: "done" },
];

export function createCat(id: string, provider: AgentProvider = "codex", state: AgentState = "idle", intensity = 0.5, character: CharacterId = "cyber-cat"): DemoCat {
  return {
    character,
    skin: provider === "claude" ? "calico" : provider === "gemini" ? "cyber-void" : "tuxedo",
    session: { id, provider, name: provider === "t3" ? "T3" : provider[0].toUpperCase() + provider.slice(1),
      project: "bosscat", state, intensity: clampIntensity(intensity), toolName: "Bash",
      tokensTotal: 0, linesChanged: 0,
      toolCalls: 0, activeSeconds: 0, updatedAt: 0 },
  };
}

export function getPreset(id: PresetId): DemoCat[] {
  if (id === "all-star") return [
    createCat("cat-1", "codex", "coding", 0.95, "overtime-cat"),
    { ...createCat("cat-2", "claude", "coding", 0.9, "lobster"), skin: "tuxedo" },
    { ...createCat("cat-3", "t3", "tool", 0.8, "whale"), skin: "tuxedo" },
    { ...createCat("cat-4", "gemini", "done", 0.7, "gemini-girl"), skin: "tuxedo" },
  ];
  if (id === "crew") return [createCat("cat-1", "codex", "coding", 0.95), createCat("cat-2", "claude", "tool"), createCat("cat-3", "gemini", "thinking")];
  return [createCat("cat-1", "codex", id === "frenzy" ? "coding" : id, id === "frenzy" ? 0.95 : 0.7)];
}

export const REEL_DURATION = 18_000;
export const reelCues = [
  { at: 0, label: translations.en.cues[0], state: "idle" },
  { at: 1800, label: translations.en.cues[1], state: "thinking" },
  { at: 3800, label: translations.en.cues[2], state: "coding" },
  { at: 6500, label: translations.en.cues[3], state: "crew" },
  { at: 9500, label: translations.en.cues[4], state: "waiting" },
  { at: 11500, label: translations.en.cues[5], state: "error" },
  { at: 13200, label: translations.en.cues[6], state: "coding" },
  { at: 15500, label: translations.en.cues[7], state: "done" },
] as const;

export function getReelFrame(elapsed: number, language: Language = "en") {
  const position = ((Number.isFinite(elapsed) ? elapsed : 0) % REEL_DURATION + REEL_DURATION) % REEL_DURATION;
  let cue: (typeof reelCues)[number] = reelCues[0];
  for (const item of reelCues) { if (position >= item.at) cue = item; }
  const character = (["overtime-cat", "claude-girl", "lobster", "whale", "doubao", "milk-dragon", "gpt-girl", "kimi-girl"] as const)[reelCues.indexOf(cue)];
  const cats = cue.state === "crew" ? getPreset("all-star") : [{ ...createCat("cat-1", "codex", cue.state, cue.state === "coding" ? 0.95 : 0.6, character), skin: "tuxedo" as const }];
  return { position, cue: { ...cue, label: translations[language].cues[reelCues.indexOf(cue)] }, cats };
}
