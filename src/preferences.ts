import { providerHash, SKIN_IDS } from "./cat/skins";
import { MODEL_STYLE_IDS, type ModelStyleId, DOCK_MODES, type DockMode, getProviderName, normalizeProvider, type AgentSession, type AgentSlotAppearance, type CatSkinId, type CharacterId, type DetectedAgent, type KnownAgent } from "./types/agent";
import { isAvailableCharacter, isCustomCharacterId } from "./cat/customCharacters";
import { isDeskThemeId, type DeskThemeId } from "./cat/deskThemes";
import { SOUND_PROFILES, AMBIENT_MODES, type SoundProfile, type AmbientMode } from "./audio/soundEngine";

function readChoice<T extends string>(key: string, valid: (value: unknown) => value is T, fallback: T): T {
  try { const value = localStorage.getItem(key); return valid(value) ? value : fallback; } catch { return fallback; }
}
function persistValue(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Keep the preference for this session. */ }
}
export function isModelStyleId(value: unknown): value is ModelStyleId {
  return typeof value === "string" && MODEL_STYLE_IDS.includes(value as ModelStyleId);
}
export const getInitialModelStyle = (): ModelStyleId => readChoice("bosscat.modelStyle", isModelStyleId, "gacha-chibi");
export const persistModelStyle = (value: ModelStyleId): void => persistValue("bosscat.modelStyle", isModelStyleId(value) ? value : "gacha-chibi");

export const getInitialDeskTheme = (): DeskThemeId => readChoice("bosscat.deskTheme", isDeskThemeId, "cyber-neon");
export const persistDeskTheme = (value: DeskThemeId) => persistValue("bosscat.deskTheme", isDeskThemeId(value) ? value : "cyber-neon");
export const getInitialSoundProfile = (): SoundProfile => readChoice("bosscat.soundProfile", (v): v is SoundProfile => SOUND_PROFILES.includes(v as SoundProfile), "thocky");
export const persistSoundProfile = (value: SoundProfile) => persistValue("bosscat.soundProfile", SOUND_PROFILES.includes(value) ? value : "thocky");
export const getInitialAmbientMode = (): AmbientMode => readChoice("bosscat.ambientMode", (v): v is AmbientMode => AMBIENT_MODES.includes(v as AmbientMode), "off");
export const persistAmbientMode = (value: AmbientMode) => persistValue("bosscat.ambientMode", AMBIENT_MODES.includes(value) ? value : "off");
export const getInitialAutoDnd = () => readBooleanPreference("bosscat.autoDnd", true);
export const persistAutoDnd = (value: boolean) => persistBooleanPreference("bosscat.autoDnd", value);
export const DAILY_BUDGET_OPTIONS = [0, 5, 10, 25, 50] as const;
export const clampDailyBudget = (value: number): number => Number.isFinite(value) ? Math.max(0, Math.min(1000, value)) : 0;
export function getInitialDailyBudget(): number {
  try { return clampDailyBudget(Number(localStorage.getItem("bosscat.dailyBudgetUsd"))); } catch { return 0; }
}
export const persistDailyBudget = (value: number) => persistValue("bosscat.dailyBudgetUsd", String(clampDailyBudget(value)));

export interface MonitorLayout { scale: number; dock: DockMode }
export function getMonitorKey(monitor: { name?: string | null; size: { width: number; height: number }; scaleFactor: number }): string {
  return `${monitor.name?.trim() || "display"}:${monitor.size.width}x${monitor.size.height}@${monitor.scaleFactor}`;
}
function monitorLayouts(): Record<string, MonitorLayout> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem("bosscat.monitorLayouts") ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).flatMap(([key, value]) => {
      if (!key.trim() || !value || typeof value !== "object") return [];
      const layout = value as MonitorLayout;
      return Number.isFinite(layout.scale) && DOCK_MODES.includes(layout.dock) ? [[key, { scale: clampScale(layout.scale), dock: layout.dock }]] : [];
    }).slice(-8));
  } catch { return {}; }
}
export function readMonitorLayout(key: string): MonitorLayout | undefined {
  const layouts = monitorLayouts();
  return Object.hasOwn(layouts, key) ? layouts[key] : undefined;
}
export function saveMonitorLayout(key: string, layout: MonitorLayout): void {
  if (!key.trim() || !Number.isFinite(layout.scale) || !DOCK_MODES.includes(layout.dock)) return;
  const layouts = monitorLayouts();
  delete layouts[key];
  persistValue("bosscat.monitorLayouts", JSON.stringify(Object.fromEntries([...Object.entries(layouts), [key, { scale: clampScale(layout.scale), dock: layout.dock }]].slice(-8))));
}

export type KnownAgentRegistry = Record<string, KnownAgent>;
export const MAX_DESK_CATS = 8;
export const MAX_CATS_OPTIONS = [4, 6, 8] as const;
export type MaxCats = typeof MAX_CATS_OPTIONS[number];
export const LAYOUT_ROW_MODES = ["single", "multi"] as const;
export type LayoutRows = typeof LAYOUT_ROW_MODES[number];

export function getInitialMaxCats(): MaxCats {
  try {
    const saved = Number(localStorage.getItem("bosscat.maxCats"));
    if (MAX_CATS_OPTIONS.includes(saved as MaxCats)) return saved as MaxCats;
  } catch { /* Storage may be disabled. */ }
  return 8;
}

export function persistMaxCats(maxCats: MaxCats) {
  try { localStorage.setItem("bosscat.maxCats", String(maxCats)); } catch { /* Keep this preference for the session. */ }
}

export function getInitialLayoutRows(): LayoutRows {
  try { return localStorage.getItem("bosscat.layoutRows") === "multi" ? "multi" : "single"; } catch { return "single"; }
}

export function persistLayoutRows(mode: LayoutRows) {
  try { localStorage.setItem("bosscat.layoutRows", mode); } catch { /* Keep this preference for the session. */ }
}

export function getInitialActiveOnly(): boolean {
  try { return localStorage.getItem("bosscat.activeOnly") === "true"; } catch { return false; }
}

export function persistActiveOnly(enabled: boolean) {
  try { localStorage.setItem("bosscat.activeOnly", String(enabled)); } catch { /* Keep this preference for the session. */ }
}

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

export function getSlotAppearance(registry: KnownAgentRegistry, key: string, slot = 1): AgentSlotAppearance {
  const agent = Object.hasOwn(registry, key) ? registry[key] : undefined;
  const appearance = slot >= 2 ? agent?.slots?.[String(slot)] : undefined;
  return { character: appearance?.character ?? agent?.character ?? defaultCharacterForProvider(key), skin: appearance?.skin ?? agent?.skin };
}

export function setSlotAppearance(registry: KnownAgentRegistry, agentInfo: DetectedAgent & { lastSeen?: number }, slot: number, patch: Partial<AgentSlotAppearance>): KnownAgentRegistry {
  const next = mergeKnownAgents(registry, [agentInfo]);
  const key = normalizeProvider(agentInfo.key);
  const agent = next[key];
  if (slot <= 1) next[key] = { ...agent, ...patch };
  else if (Number.isInteger(slot) && slot <= MAX_DESK_CATS) next[key] = { ...agent, slots: { ...agent.slots, [String(slot)]: { character: agent.character, ...agent.slots?.[String(slot)], ...patch } } };
  return next;
}

export function removeSlotAppearance(registry: KnownAgentRegistry, key: string, slot: number): KnownAgentRegistry {
  if (!Number.isInteger(slot) || slot < 2 || slot > MAX_DESK_CATS || !Object.hasOwn(registry, key) || !Object.hasOwn(registry[key].slots ?? {}, String(slot))) return registry;
  const slots = { ...registry[key].slots };
  delete slots[String(slot)];
  const agent: KnownAgent = { ...registry[key], slots };
  if (!Object.keys(slots).length) delete agent.slots;
  return { ...registry, [key]: agent };
}

function validatedSlots(value: unknown): KnownAgent["slots"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const slots: Record<string, AgentSlotAppearance> = {};
  for (const [key, entry] of Object.entries(value)) {
    const slot = Number(key);
    if (!Number.isInteger(slot) || slot < 2 || slot > MAX_DESK_CATS || String(slot) !== key || !entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const candidate = entry as AgentSlotAppearance;
    let character = candidate.character;
    if (!isAvailableCharacter(character)) {
      if (!isCustomCharacterId(character)) continue;
      character = "overtime-cat";
    }
    slots[key] = { character, ...(SKIN_IDS.includes(candidate.skin as CatSkinId) ? { skin: candidate.skin } : {}) };
  }
  return Object.keys(slots).length ? slots : undefined;
}

export function getInitialMergeSameAgent(): boolean {
  try { return localStorage.getItem("bosscat.mergeSameAgent") === "true"; } catch { return false; }
}

export function persistMergeSameAgent(enabled: boolean) {
  try { localStorage.setItem("bosscat.mergeSameAgent", String(enabled)); } catch { /* Keep this preference for the session. */ }
}

export function clampScale(value: number) {
  return Number.isFinite(value) ? Math.min(1.6, Math.max(0.35, value)) : 1;
}

export function getInitialScale() {
  try { const saved = localStorage.getItem("bosscat.scale"); return saved?.trim() ? clampScale(Number(saved)) : 1; }
  catch { return 1; }
}

export function persistScale(scale: number) {
  try { localStorage.setItem("bosscat.scale", String(clampScale(scale))); } catch { /* Keep resizing in this session. */ }
}

export function clampOpacity(value: number) {
  return Number.isFinite(value) ? Math.min(1, Math.max(0.3, value)) : 1;
}

export function getInitialOpacity() {
  try { const saved = localStorage.getItem("bosscat.opacity"); return saved?.trim() ? clampOpacity(Number(saved)) : 1; }
  catch { return 1; }
}

export function persistOpacity(value: number) {
  try { localStorage.setItem("bosscat.opacity", String(clampOpacity(value))); } catch { /* Keep this preference for the session. */ }
}

function readBooleanPreference(key: string, fallback: boolean) {
  try {
    const saved = localStorage.getItem(key);
    return saved === "true" ? true : saved === "false" ? false : fallback;
  } catch { return fallback; }
}

function persistBooleanPreference(key: string, enabled: boolean) {
  try { localStorage.setItem(key, String(enabled)); } catch { /* Keep this preference for the session. */ }
}

export const getInitialHoverFade = () => readBooleanPreference("bosscat.hoverFade", false);
export const persistHoverFade = (enabled: boolean) => persistBooleanPreference("bosscat.hoverFade", enabled);
export const getInitialIncludeChatApps = () => readBooleanPreference("bosscat.includeChatApps", false);
export const persistIncludeChatApps = (enabled: boolean) => persistBooleanPreference("bosscat.includeChatApps", enabled);
export const getInitialDeskDecor = () => readBooleanPreference("bosscat.deskDecor", true);
export const persistDeskDecor = (enabled: boolean) => persistBooleanPreference("bosscat.deskDecor", enabled);
export const getInitialFlip = () => readBooleanPreference("bosscat.flip", false);
export const persistFlip = (enabled: boolean) => persistBooleanPreference("bosscat.flip", enabled);
export const getInitialQuotaHud = () => readBooleanPreference("bosscat.quotaHud", true);
export const persistQuotaHud = (enabled: boolean) => persistBooleanPreference("bosscat.quotaHud", enabled);
export const getInitialGlobalHotkeys = () => readBooleanPreference("bosscat.globalHotkeys", true);
export const persistGlobalHotkeys = (enabled: boolean) => persistBooleanPreference("bosscat.globalHotkeys", enabled);
export const getInitialNotificationsEnabled = () => readBooleanPreference("bosscat.notifications", true);
export const persistNotificationsEnabled = (enabled: boolean) => persistBooleanPreference("bosscat.notifications", enabled);
export const getInitialTrayStatus = () => readBooleanPreference("bosscat.trayStatus", true);
export const persistTrayStatus = (enabled: boolean) => persistBooleanPreference("bosscat.trayStatus", enabled);
export const getInitialAutoCheckUpdate = () => readBooleanPreference("bosscat.autoCheckUpdate", true);
export const persistAutoCheckUpdate = (enabled: boolean) => persistBooleanPreference("bosscat.autoCheckUpdate", enabled);

export function getLastSeenBuildId(): string | null {
  try { return localStorage.getItem("bosscat.lastSeenBuildId") || null; }
  catch { return null; }
}

export function persistLastSeenBuildId(buildId: string) {
  try { localStorage.setItem("bosscat.lastSeenBuildId", buildId); }
  catch { /* Version details still work when storage is unavailable. */ }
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
      const slots = validatedSlots(entry?.slots);
      if (slots) result[key].slots = slots;
    }
    return result;
  } catch { return {}; }
}

export function persistKnownAgents(registry: KnownAgentRegistry) {
  try {
    localStorage.setItem("bosscat.knownAgents", JSON.stringify(Object.fromEntries(Object.entries(registry).map(([key, entry]) => {
      const { slots, ...agent } = entry;
      const valid = validatedSlots(slots);
      return [key, { ...agent, hidden: Boolean(entry.hidden), ...(valid ? { slots: valid } : {}) }];
    }))));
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

export function deskGridDimensions(count: number, dock: DockMode = "free", layoutRows: LayoutRows = "single"): { cols: number; rows: number } {
  const desks = Math.max(1, Math.min(MAX_DESK_CATS, count));
  const side = dock === "left" || dock === "right";
  if (layoutRows === "single" || desks <= 2) return side ? { cols: 1, rows: desks } : { cols: desks, rows: 1 };
  return side ? { cols: 2, rows: Math.ceil(desks / 2) } : { cols: Math.ceil(desks / 2), rows: 2 };
}

export function compactWindowSize(scale: number, count: number, dock: DockMode = "free", layoutRows: LayoutRows = "single") {
  // The fitted scale may be below the slider minimum on small monitors.
  const size = Number.isFinite(scale) ? Math.min(1.6, Math.max(0, scale)) : 1;
  const canvas = deskCanvasSize(dock);
  const { cols, rows } = deskGridDimensions(count, dock, layoutRows);
  const width = Math.round(canvas.width * size);
  const height = Math.ceil(Math.round(canvas.height * size) + 10 * size);
  return { width: width * cols + 52, height: height * rows + 84 };
}

export function screenFitScale(scale: number, count: number, workAreaWidth: number, workAreaHeight = Infinity, dock: DockMode = "free", layoutRows: LayoutRows = "single") {
  const requested = clampScale(scale);
  const fits = (size: number) => { const compact = compactWindowSize(size, count, dock, layoutRows); return compact.width <= workAreaWidth && compact.height <= workAreaHeight; };
  if (fits(requested)) return requested;
  const canvas = deskCanvasSize(dock);
  const { cols } = deskGridDimensions(count, dock, layoutRows);
  const widthFit = Math.floor((workAreaWidth - 52) / cols) / canvas.width;
  let fitted = Math.max(0, Math.min(requested, widthFit));
  if (fits(fitted)) return fitted;
  let low = 0;
  for (let i = 0; i < 32; i++) {
    const middle = (low + fitted) / 2;
    if (fits(middle)) low = middle; else fitted = middle;
  }
  return low;
}
