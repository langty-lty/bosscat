import type { AgentSession } from "../types/agent";
import type { DemoCat } from "../demo/scenarios";
import { CatDeskCanvas } from "../cat/CatDeskCanvas";
import { getProviderTheme } from "../cat/skins";
import { translations, type Language } from "../i18n";
import { CAT_WIDTH } from "../cat/drawCat";

interface Props { cats: DemoCat[]; activeId: string; language: Language; live: boolean; scale?: number; settingsOpen?: boolean; onOpenSettings?: (id: string) => void; onSelect: (id: string) => void; onFocusSession: (session: AgentSession) => void }

export function CatStage({ cats, activeId, language, live, scale = 1, settingsOpen, onOpenSettings, onSelect, onFocusSession }: Props) {
  const t = translations[language];
  return <section className="cat-stage" aria-label={t.crew}>
    {cats.map(({ session, skin, character }) => <article className={`cat-desk${settingsOpen && session.id === activeId ? " settings-target" : ""}`} key={session.id} style={{ width: Math.round(CAT_WIDTH * scale), flexBasis: Math.round(CAT_WIDTH * scale) }} onContextMenu={onOpenSettings ? (event) => { event.preventDefault(); event.stopPropagation(); onOpenSettings(session.id); } : undefined}>
      <CatDeskCanvas session={session} skin={skin} character={character} language={language} scale={scale} onFocusSession={onFocusSession} />
      <button className="session-pill" style={{ maxWidth: 278 * scale, fontSize: 11 * scale, lineHeight: `${12 * scale}px`, borderWidth: scale, padding: `${4 * scale}px ${10 * scale}px`, marginTop: -12 * scale, gap: 5 * scale }} aria-pressed={session.id === activeId} onClick={() => { onSelect(session.id); if (live && session.id !== "bosscat-idle") onFocusSession(session); }} title={`${live ? t.focus : t.select}: ${session.name}`}>
        <span className={`status-dot state-${session.state}`} style={{ background: getProviderTheme(session.provider).color }} />
        <strong>{session.id === "bosscat-idle" ? "BossCat" : session.name}</strong><span aria-hidden="true">·</span><span className="state-label">{session.id === "bosscat-idle" ? t.waitingForAI : t.states[session.state]}</span>
      </button>
    </article>)}
  </section>;
}
