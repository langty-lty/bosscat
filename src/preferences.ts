import { providerHash, SKIN_IDS } from "./cat/skins";
import { DOCK_MODES, type DockMode, getProviderName, normalizeProvider, type AgentSession, type CatSkinId, type CharacterId, type DetectedAgent, type KnownAgent } from "./types/agent";
import { isAvailableCharacter, isCustomCharacterId } from "./cat/customCharacters";

export type KnownAgentRegistry = Record<string, KnownAgent>;

export function defaultCharacterForProvider(provider: string): CharacterId {
  const defaults: Record<string, CharacterId> = {
    dsh: "whale", deepseek: "whale", claude: "lobster", codex: "milk-dragon", gpt: "milk-dragon", openai: "milk-dragon", chatgpt: "gpt-girl",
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

export function isAgentHidden(registry: KnownAgentRegistry, key: string): boolean {
  return Object.hasOwn(registry, key) && registry[key].hidden === true;
}

export function setAgentHidden(registry: KnownAgentRegistry, key: string, hidden: boolean): KnownAgentRegistry {
  return Object.hasOwn(registry, key) ? { ...registry, [key]: { ...registry[key], hidden } } : registry;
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
      const key = normalizeProvider(rawKey);
      // T3 is an orchestrator, so discard its old auto-discovered entry from either storage format.
      if (key === "t3") continue;
      const entry = value as KnownAgent;
      let character = current === null ? value as CharacterId : entry?.character;
      if (!isAvailableCharacter(character)) {
        if (!isCustomCharacterId(character)) continue;
        character = "overtime-cat";
      }
      result = mergeKnownAgents(result, [{ key, name: typeof entry?.name === "string" ? entry.name : getProviderName(key), lastSeen: entry?.lastSeen }]);
      result[key].character = character;
      result[key].hidden = Boolean(entry?.hidden);
      if (SKIN_IDS.includes(entry?.skin as CatSkinId)) result[key].skin = entry.skin;
    }
    return result;
  } catch { return {}; }
}

export function persistKnownAgents(registry: KnownAgentRegistry) {
  try {
    localStorage.setItem("bosscat.knownAgents", JSON.stringify(Object.fromEntries(Object.entries(registry).map(([key, entry]) => [key, { ...entry, hidden: Boolean(entry.hidden) }]))));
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

export function getInitialDock(): DockMode {
  try { const saved = localStorage.getItem("bosscat.dock") as DockMode; if (DOCK_MODES.includes(saved)) return saved; } catch { /* Storage may be disabled. */ }
  return "free";
}

export function persistDock(dock: DockMode) {
  try { localStorage.setItem("bosscat.dock", dock); } catch { /* Keep docking in this session. */ }
}

export function getInitialBanterEnabled() {
  try { return localStorage.getItem("bosscat.banter") !== "false"; } catch { return true; }
}

export function persistBanterEnabled(enabled: boolean) {
  try { localStorage.setItem("bosscat.banter", String(enabled)); } catch { /* Keep banter in this session. */ }
}

export function getInitialFollowKeyboard() {
  try { return localStorage.getItem("bosscat.followKeyboard") !== "false"; } catch { return true; }
}

export function persistFollowKeyboard(enabled: boolean) {
  try { localStorage.setItem("bosscat.followKeyboard", String(enabled)); } catch { /* Keep following in this session. */ }
}

export function deskCanvasSize(dock: DockMode) {
  if (dock === "top") return { width: 256, height: 156 };
  if (dock === "left" || dock === "right") return { width: 162, height: 216 };
  return { width: 300, height: 280 };
}

export function compactWindowSize(scale: number, count: number, dock: DockMode = "free") {
  // The fitted scale may be below the slider minimum on small monitors.
  const size = Number.isFinite(scale) ? Math.min(1.6, Math.max(0, scale)) : 1;
  const canvas = deskCanvasSize(dock);
  const desks = Math.max(1, Math.min(4, count));
  const width = Math.round(canvas.width * size);
  const height = Math.ceil(Math.round(canvas.height * size) + 10 * size);
  const side = dock === "left" || dock === "right";
  return { width: width * (side ? 1 : desks) + 52, height: height * (side ? desks : 1) + 84 };
}

export function screenFitScale(scale: number, count: number, workAreaWidth: number, workAreaHeight = Infinity, dock: DockMode = "free") {
  const requested = clampScale(scale);
  const fits = (size: number) => { const compact = compactWindowSize(size, count, dock); return compact.width <= workAreaWidth && compact.height <= workAreaHeight; };
  if (fits(requested)) return requested;
  const canvas = deskCanvasSize(dock);
  const desks = Math.max(1, Math.min(4, count));
  const side = dock === "left" || dock === "right";
  const widthFit = Math.floor((workAreaWidth - 52) / (side ? 1 : desks)) / canvas.width;
  let fitted = Math.max(0, Math.min(requested, widthFit));
  if (fits(fitted)) return fitted;
  let low = 0;
  for (let i = 0; i < 32; i++) {
    const middle = (low + fitted) / 2;
    if (fits(middle)) low = middle; else fitted = middle;
  }
  return low;
}
