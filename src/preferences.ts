import { CAT_HEIGHT, CAT_WIDTH } from "./cat/drawCat";
import { providerHash, SKIN_IDS } from "./cat/skins";
import { CHARACTER_IDS, getProviderName, normalizeProvider, type AgentSession, type CatSkinId, type CharacterId, type DetectedAgent, type KnownAgent } from "./types/agent";

export type KnownAgentRegistry = Record<string, KnownAgent>;

export function defaultCharacterForProvider(provider: string): CharacterId {
  const defaults: Record<string, CharacterId> = {
    dsh: "whale", deepseek: "whale", t3: "whale", claude: "lobster", codex: "milk-dragon", gpt: "milk-dragon", openai: "milk-dragon",
    gemini: "gemini-girl", kimi: "kimi-girl", qwen: "qwen-girl", glm: "glm-girl", grok: "grok-girl", ernie: "ernie-girl",
    doubao: "doubao", workbuddy: "overtime-cat", cursor: "overtime-cat",
  };
  const key = normalizeProvider(provider);
  const fallback: CharacterId[] = ["cyber-cat", "overtime-cat", "milk-dragon", "whale", "lobster"];
  return Object.hasOwn(defaults, key) ? defaults[key] : fallback[providerHash(key) % fallback.length];
}

export function getAgentKey(session: Pick<AgentSession, "provider" | "name">) {
  const provider = normalizeProvider(session.provider);
  return provider === "custom" && session.name.trim() ? normalizeProvider(session.name) : provider;
}

export function mergeKnownAgents(registry: KnownAgentRegistry, agents: (DetectedAgent & { lastSeen?: number })[]): KnownAgentRegistry {
  let result = { ...registry };
  for (const agent of agents) {
    const key = normalizeProvider(agent.key);
    const previous = Object.hasOwn(result, key) ? result[key] : undefined;
    const lastSeen = Math.max(previous?.lastSeen ?? 0, Number.isFinite(agent.lastSeen) ? agent.lastSeen! : 0);
    const name = previous?.name ?? (agent.name.trim().slice(0, 96) || getProviderName(key));
    result = { ...result, [key]: { ...previous, key, name, character: previous?.character ?? defaultCharacterForProvider(key), lastSeen } };
  }
  return result;
}

export function sessionAgent(session: AgentSession) {
  const key = getAgentKey(session);
  return { key, name: session.name.trim() || getProviderName(key), lastSeen: session.updatedAt };
}

export function clampScale(value: number) {
  return Number.isFinite(value) ? Math.min(1.6, Math.max(0.5, value)) : 1;
}

export function getInitialScale() {
  try { const saved = localStorage.getItem("bosscat.scale"); return saved?.trim() ? clampScale(Number(saved)) : 1; }
  catch { return 1; }
}

export function persistScale(scale: number) {
  try { localStorage.setItem("bosscat.scale", String(clampScale(scale))); } catch { /* Keep resizing in this session. */ }
}

export function getInitialKnownAgents(): KnownAgentRegistry {
  try {
    const current = localStorage.getItem("bosscat.knownAgents");
    const saved = JSON.parse(current ?? localStorage.getItem("bosscat.providerCharacters") ?? "null");
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
    let result: KnownAgentRegistry = {};
    for (const [rawKey, value] of Object.entries(saved)) {
      const entry = value as KnownAgent;
      const character = current === null ? value as CharacterId : entry?.character;
      if (!CHARACTER_IDS.includes(character)) continue;
      const key = normalizeProvider(rawKey);
      result = mergeKnownAgents(result, [{ key, name: typeof entry?.name === "string" ? entry.name : getProviderName(key), lastSeen: entry?.lastSeen }]);
      result[key].character = character;
      if (SKIN_IDS.includes(entry?.skin as CatSkinId)) result[key].skin = entry.skin;
    }
    return result;
  } catch { return {}; }
}

export function persistKnownAgents(registry: KnownAgentRegistry) {
  try {
    localStorage.setItem("bosscat.knownAgents", JSON.stringify(registry));
    localStorage.removeItem("bosscat.providerCharacters");
  } catch { /* Keep casting in this session when storage is unavailable. */ }
}

export function getInitialPalette(): CatSkinId {
  try { const saved = localStorage.getItem("bosscat.palette") as CatSkinId; if (SKIN_IDS.includes(saved)) return saved; } catch { /* Storage may be disabled. */ }
  return "tuxedo";
}

export function persistPalette(skin: CatSkinId) {
  try { localStorage.setItem("bosscat.palette", skin); } catch { /* Keep the current palette. */ }
}

export function compactWindowSize(scale: number, count: number) {
  const size = clampScale(scale);
  // The scaled pill adds 22px with a -12px overlap; shell/app add 44px.
  return { width: Math.round(CAT_WIDTH * size) * Math.max(1, Math.min(4, count)) + 40 + 12, height: Math.ceil(Math.round(CAT_HEIGHT * size) + 10 * size) + 44 + 40 };
}

export function screenFitScale(scale: number, count: number, workAreaWidth: number) {
  if (compactWindowSize(scale, count).width <= workAreaWidth) return clampScale(scale);
  const deskWidth = Math.floor((workAreaWidth - 40 - 12) / Math.max(1, Math.min(4, count)));
  return Math.min(clampScale(scale), Math.max(1, deskWidth) / CAT_WIDTH);
}
