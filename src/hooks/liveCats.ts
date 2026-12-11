import { SKIN_IDS } from "../cat/skins";
import { createCat, type DemoCat } from "../demo/scenarios";
import { CHARACTER_IDS, type AgentSession, type CharacterId } from "../types/agent";
import { translations, type Language } from "../i18n";

export function liveCats(sessions: AgentSession[], port?: number, language: Language = "en", character: CharacterId = "cyber-cat", overrides: Record<string, CharacterId> = {}): DemoCat[] {
  const t = translations[language];
  if (!sessions.length) {
    const cat = createCat("bosscat-idle", "custom");
    cat.character = overrides[cat.session.id] ?? character;
    cat.session.name = t.idleName;
    cat.session.project = undefined;
    cat.session.detail = port ? `${t.listening} :${port}` : t.watcherReady;
    return [cat];
  }
  const identities = sessions.map((session) => session.id).sort();
  return sessions.map((session) => {
    const index = identities.indexOf(session.id);
    return { session, skin: SKIN_IDS[index % SKIN_IDS.length], character: overrides[session.id] ?? CHARACTER_IDS[(CHARACTER_IDS.indexOf(character) + index) % CHARACTER_IDS.length] };
  });
}
