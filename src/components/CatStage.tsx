import type { AgentSession, DockMode } from "../types/agent";
import type { DemoCat } from "../demo/scenarios";
import { CatDeskCanvas } from "../cat/CatDeskCanvas";
import { getProviderTheme } from "../cat/skins";
import { translations, type Language } from "../i18n";
import { deskCanvasSize } from "../preferences";
import type { CatReaction } from "../cat/banter";

interface Props { cats: DemoCat[]; activeId: string; language: Language; live: boolean; scale?: number; dock?: DockMode; idleDetail?: string; settingsOpen?: boolean; reactions?: Record<string, CatReaction>; onPet?: (session: AgentSession) => void; onDragEnd?: () => void; onOpenSettings?: (id: string) => void; onSelect: (id: string) => void; onFocusSession: (session: AgentSession) => void }

export function CatStage({ cats, activeId, language, live, scale = 1, dock = "free", idleDetail, settingsOpen, reactions = {}, onPet, onDragEnd, onOpenSettings, onSelect, onFocusSession }: Props) {
  const t = translations[language];
  const size = deskCanvasSize(dock);
  return <section className="cat-stage" aria-label={t.crew}>
    {cats.map(({ session, skin, character }) => <article className={`cat-desk${settingsOpen && session.id === activeId ? " settings-target" : ""}`} key={session.id} style={{ width: Math.round(size.width * scale), flexBasis: dock === "left" || dock === "right" ? "auto" : Math.round(size.width * scale) }} onContextMenu={onOpenSettings ? (event) => { event.preventDefault(); event.stopPropagation(); onOpenSettings(session.id); } : undefined}>
      <CatDeskCanvas session={session} skin={skin} character={character} language={language} scale={scale} dock={dock} pettedUntil={reactions[session.id]?.pettedUntil} banterText={reactions[session.id]?.until > Date.now() ? reactions[session.id].text : undefined} onPet={onPet} onDragEnd={onDragEnd} onFocusSession={onFocusSession} />
      <button className="session-pill" style={{ maxWidth: (size.width - 22) * scale, fontSize: 11 * scale, lineHeight: `${12 * scale}px`, borderWidth: scale, padding: `${4 * scale}px ${10 * scale}px`, marginTop: -12 * scale, gap: 5 * scale }} aria-pressed={session.id === activeId} onClick={() => { onSelect(session.id); if (live && session.id !== "bosscat-idle") onFocusSession(session); }} title={`${live ? t.focus : t.select}: ${session.name}`}>
        <span className={`status-dot state-${session.state}`} style={{ background: getProviderTheme(session.provider).color }} />
        <strong>{session.id === "bosscat-idle" ? "BossCat" : session.name}</strong><span aria-hidden="true">·</span><span className="state-label" title={session.id === "bosscat-idle" ? idleDetail : undefined}>{session.id === "bosscat-idle" ? idleDetail ?? t.waitingForAI : t.states[session.state]}</span>
      </button>
    </article>)}
  </section>;
}
