import { SKIN_IDS } from "../cat/skins";
import { createCat, type DemoCat } from "../demo/scenarios";
import { normalizeProvider, type AgentSession, type AgentState, type CharacterId } from "../types/agent";
import { getAgentKey, getSlotAppearance, isAgentHidden, MAX_DESK_CATS, type KnownAgentRegistry } from "../preferences";
import { translations, type Language } from "../i18n";

function sessionPriority(state: AgentState): number {
  return { waiting: 6, error: 5, coding: 4, tool: 4, thinking: 3, done: 2, idle: 1 }[state];
}

function compareUrgency(a: AgentSession, b: AgentSession): number {
  return sessionPriority(b.state) - sessionPriority(a.state) || b.updatedAt - a.updatedAt || a.id.localeCompare(b.id);
}

export interface LiveCatOptions { mergeSameAgent?: boolean; activeOnly?: boolean; maxCats?: number; includeChatApps?: boolean }

export function liveCats(sessions: AgentSession[], port?: number, language: Language = "en", character: CharacterId = "overtime-cat", knownAgents: KnownAgentRegistry = {}, overrides: Record<string, CharacterId> = {}, options?: LiveCatOptions): DemoCat[] {
  const t = translations[language];
  const unhidden = sessions.filter((session) => !isAgentHidden(knownAgents, getAgentKey(session)));
  let visible = unhidden.filter((session) => (!options?.activeOnly || session.state !== "idle") && !(options?.includeChatApps === false && ["chatgpt", "doubao"].includes(normalizeProvider(session.provider)) && (session.source === "presence" || session.id.endsWith("-presence"))));
  if (options?.mergeSameAgent) {
    const representatives = new Map<string, AgentSession>();
    for (const session of visible) {
      const key = getAgentKey(session);
      const previous = representatives.get(key);
      if (!previous || compareUrgency(session, previous) < 0) representatives.set(key, session);
    }
    visible = visible.filter((session) => representatives.get(getAgentKey(session)) === session);
  }
  const limit = Math.max(1, Math.min(MAX_DESK_CATS, options?.maxCats ?? 4));
  if (visible.length > limit) {
    const selected = new Set([...visible].sort(compareUrgency).slice(0, limit));
    visible = visible.filter((session) => selected.has(session));
  }
  if (!visible.length) {
    const cat = createCat("bosscat-idle", "custom");
    cat.character = overrides[cat.session.id] ?? character;
    cat.session.name = t.idleName;
    cat.session.project = undefined;
    cat.session.detail = sessions.length && !unhidden.length ? t.hiddenIdleDetail.replace("{count}", String(new Set(sessions.map(getAgentKey)).size)) : port ? `${t.listening} :${port}` : t.watcherReady;
    return [cat];
  }
  const identities = visible.map((session) => session.id).sort();
  const groups = new Map<string, string[]>();
  for (const session of visible) {
    const key = getAgentKey(session);
    groups.set(key, [...(groups.get(key) ?? []), session.id].sort());
  }
  return visible.map((session) => {
    const index = identities.indexOf(session.id);
    const key = getAgentKey(session);
    const group = groups.get(key)!;
    const slot = group.indexOf(session.id) + 1;
    const appearance = getSlotAppearance(knownAgents, key, slot);
    const name = group.length > 1 && !session.name.endsWith(` ${slot}`) ? `${session.name} ${slot}` : session.name;
    // Keep the source identity separate: custom hook keys are derived from the unsuffixed name.
    return { session: name === session.name ? session : { ...session, name }, agentSlot: slot, agentKey: key, skin: appearance.skin ?? SKIN_IDS[index % SKIN_IDS.length], character: overrides[session.id] ?? appearance.character };
  });
}
