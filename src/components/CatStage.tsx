import type { AgentSession } from "../types/agent";
import type { DemoCat } from "../demo/scenarios";
import { CatDeskCanvas } from "../cat/CatDeskCanvas";
import { providerThemes } from "../cat/skins";
import { translations, type Language } from "../i18n";

interface Props { cats: DemoCat[]; activeId: string; language: Language; live: boolean; onSelect: (id: string) => void; onFocusSession: (session: AgentSession) => void }

export function CatStage({ cats, activeId, language, live, onSelect, onFocusSession }: Props) {
  const t = translations[language];
  return <section className="cat-stage" aria-label={t.crew}>
    {cats.map(({ session, skin, character }) => <article className="cat-desk" key={session.id}>
      <CatDeskCanvas session={session} skin={skin} character={character} language={language} onFocusSession={onFocusSession} />
      <button className="session-pill" aria-pressed={session.id === activeId} onClick={() => { onSelect(session.id); if (live && session.id !== "bosscat-idle") onFocusSession(session); }} title={`${live ? t.focus : t.select}: ${session.name}`}>
        <span className={`status-dot state-${session.state}`} style={{ background: providerThemes[session.provider].color }} />
        <strong>{session.name}</strong><span className="project-name">{session.project}</span><span className="state-label">{t.states[session.state]}</span>
      </button>
    </article>)}
  </section>;
}
