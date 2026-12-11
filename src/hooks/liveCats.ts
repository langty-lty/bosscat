import { SKIN_IDS } from "../cat/skins";
import { createCat, type DemoCat } from "../demo/scenarios";
import type { AgentSession } from "../types/agent";
import { translations, type Language } from "../i18n";

export function liveCats(sessions: AgentSession[], port?: number, language: Language = "en"): DemoCat[] {
  const t = translations[language];
  if (!sessions.length) {
    const cat = createCat("bosscat-idle", "custom");
    cat.session.name = t.idleName;
    cat.session.project = undefined;
    cat.session.detail = port ? `${t.listening} :${port}` : t.watcherReady;
    return [cat];
  }
  const identities = sessions.map((session) => session.id).sort();
  return sessions.map((session) => ({ session, skin: SKIN_IDS[identities.indexOf(session.id) % SKIN_IDS.length] }));
}
