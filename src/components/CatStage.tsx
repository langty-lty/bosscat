import type { AgentSession } from "../types/agent";
import type { DemoCat } from "../demo/scenarios";
import { CatDeskCanvas } from "../cat/CatDeskCanvas";
import { providerThemes } from "../cat/skins";

interface Props { cats: DemoCat[]; activeId: string; onSelect: (id: string) => void; onFocusSession: (session: AgentSession) => void }

export function CatStage({ cats, activeId, onSelect, onFocusSession }: Props) {
  return <section className="cat-stage" aria-label="Your AI desk crew">
    {cats.map(({ session, skin }) => <article className="cat-desk" key={session.id}>
      <CatDeskCanvas session={session} skin={skin} onFocusSession={onFocusSession} />
      <button className="session-pill" aria-pressed={session.id === activeId} onClick={() => { onSelect(session.id); if (session.state === "waiting") onFocusSession(session); }} title={session.state === "waiting" ? `Focus ${session.name}` : session.detail || `Select ${session.name}`}>
        <span className={`status-dot state-${session.state}`} style={{ background: providerThemes[session.provider].color }} />
        <strong>{session.name}</strong><span className="project-name">{session.project}</span><span className="state-label">{session.state}</span>
      </button>
    </article>)}
  </section>;
}
