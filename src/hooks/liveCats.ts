import { SKIN_IDS } from "../cat/skins";
import { createCat, type DemoCat } from "../demo/scenarios";
import type { AgentSession } from "../types/agent";

export function liveCats(sessions: AgentSession[], port?: number): DemoCat[] {
  if (!sessions.length) {
    const cat = createCat("bosscat-idle", "custom");
    cat.session.name = "BossCat · Waiting for AI";
    cat.session.project = undefined;
    cat.session.detail = port ? `Listening on :${port}` : "Local watcher ready";
    return [cat];
  }
  const identities = sessions.map((session) => session.id).sort();
  return sessions.map((session) => ({ session, skin: SKIN_IDS[identities.indexOf(session.id) % SKIN_IDS.length] }));
}
