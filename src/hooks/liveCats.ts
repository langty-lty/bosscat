import { SKIN_IDS } from "../cat/skins";
import { createCat, type DemoCat } from "../demo/scenarios";
import { type AgentSession, type CharacterId } from "../types/agent";
import { defaultCharacterForProvider, getAgentKey, isAgentHidden, type KnownAgentRegistry } from "../preferences";
import { translations, type Language } from "../i18n";

export function liveCats(sessions: AgentSession[], port?: number, language: Language = "en", character: CharacterId = "overtime-cat", knownAgents: KnownAgentRegistry = {}, overrides: Record<string, CharacterId> = {}): DemoCat[] {
  const t = translations[language];
  const visible = sessions.filter((session) => !isAgentHidden(knownAgents, getAgentKey(session))).slice(0, 4);
  if (!visible.length) {
    const cat = createCat("bosscat-idle", "custom");
    cat.character = overrides[cat.session.id] ?? character;
    cat.session.name = t.idleName;
    cat.session.project = undefined;
    cat.session.detail = sessions.length ? t.hiddenIdleDetail.replace("{count}", String(new Set(sessions.map(getAgentKey)).size)) : port ? `${t.listening} :${port}` : t.watcherReady;
    return [cat];
  }
  const identities = visible.map((session) => session.id).sort();
  return visible.map((session) => {
    const index = identities.indexOf(session.id);
    const key = getAgentKey(session);
    const agent = Object.hasOwn(knownAgents, key) ? knownAgents[key] : undefined;
    return { session, skin: agent?.skin ?? SKIN_IDS[index % SKIN_IDS.length], character: overrides[session.id] ?? agent?.character ?? defaultCharacterForProvider(key) };
  });
}
