import type { DeskDecorState } from "../cat/deskDecor";
import type { AgentSession, DockMode, ModelStyleId } from "../types/agent";
import type { DemoCat } from "../demo/scenarios";
import { CatDeskCanvas } from "../cat/CatDeskCanvas";
import { getProviderTheme } from "../cat/skins";
import { translations, type Language } from "../i18n";
import { deskCanvasSize, getAgentKey } from "../preferences";
import { normalizeProvider } from "../types/agent";
import type { ProviderQuotaBadge } from "../hooks/useQuotaHud";
import type { DeskThemeId } from "../cat/deskThemes";
import type { CatReaction } from "../cat/banter";

export function isSessionStalled(session: AgentSession, nowMs = Date.now()): boolean {
  return session.id !== "bosscat-idle" && session.source !== "presence"
    && ["thinking", "tool", "coding"].includes(session.state)
    && Number.isFinite(session.updatedAt) && nowMs - session.updatedAt >= 180_000;
}

interface Props { modelStyle?: ModelStyleId; deskTheme?: DeskThemeId; nowMs?: number; overBudgetId?: string; decor?: DeskDecorState; flip?: boolean; quotaBadges?: Record<string, ProviderQuotaBadge>; cats: DemoCat[]; activeId: string; language: Language; live: boolean; scale?: number; dock?: DockMode; idleDetail?: string; settingsOpen?: boolean; reactions?: Record<string, CatReaction>; onPet?: (session: AgentSession) => void; onDragStart?: () => void; onDragEnd?: () => void; onOpenSettings?: (id: string) => void; onSelect: (id: string) => void; onFocusSession: (session: AgentSession) => void }

export function CatStage({ modelStyle = "gacha-chibi", deskTheme = "cyber-neon", nowMs = Date.now(), overBudgetId, decor, flip, quotaBadges, cats, activeId, language, live, scale = 1, dock = "free", idleDetail, settingsOpen, reactions = {}, onPet, onDragStart, onDragEnd, onOpenSettings, onSelect, onFocusSession }: Props) {
  const t = translations[language];
  const size = deskCanvasSize(dock);
  return <section className="cat-stage" aria-label={t.crew}>
    {cats.map(({ session, skin, character }) => {
      const stalled = isSessionStalled(session, nowMs);
      const badge = session.id !== "bosscat-idle" ? quotaBadges?.[getAgentKey(session)] ?? quotaBadges?.[normalizeProvider(session.provider)] : undefined;
      const project = session.project?.trim();
      const projectBadge = session.id !== "bosscat-idle" && project && project.toLowerCase() !== session.name.trim().toLowerCase() ? project : undefined;
      return <article className={`cat-desk${session.state === "waiting" ? " is-waiting" : session.state === "error" ? " is-error" : ""}${settingsOpen && session.id === activeId ? " settings-target" : ""}`} key={session.id} style={{ width: Math.round(size.width * scale), flexBasis: dock === "left" || dock === "right" ? "auto" : Math.round(size.width * scale) }} onContextMenu={onOpenSettings ? (event) => { event.preventDefault(); event.stopPropagation(); onOpenSettings(session.id); } : undefined}>
      <CatDeskCanvas modelStyle={modelStyle} deskTheme={deskTheme} stalled={stalled} decor={decor} flip={flip} session={session} skin={skin} character={character} language={language} scale={scale} dock={dock} pettedUntil={reactions[session.id]?.pettedUntil} banterText={reactions[session.id]?.until > Date.now() ? reactions[session.id].text : undefined} onPet={onPet} onDragStart={onDragStart} onDragEnd={onDragEnd} onFocusSession={onFocusSession} />
      <button className="session-pill" style={{ maxWidth: (size.width - 22) * scale, fontSize: 11 * scale, lineHeight: `${12 * scale}px`, borderWidth: scale, padding: `${4 * scale}px ${10 * scale}px`, marginTop: -12 * scale, gap: 5 * scale }} aria-pressed={session.id === activeId} onClick={() => { onSelect(session.id); if (live && session.id !== "bosscat-idle") onFocusSession(session); }} title={`${live ? t.focus : t.select}: ${session.name}${projectBadge ? ` · ${projectBadge}` : ""}`}>
        <span className={`status-dot state-${session.state}`} style={{ background: getProviderTheme(session.provider).color }} />
        <strong>{session.id === "bosscat-idle" ? "BossCat" : session.name}</strong>{projectBadge && <span className="project-badge" title={projectBadge}>{projectBadge}</span>}<span aria-hidden="true">·</span><span className="state-label" title={session.id === "bosscat-idle" ? idleDetail : undefined}>{session.id === "bosscat-idle" ? idleDetail ?? t.waitingForAI : t.states[session.state]}</span>
        {stalled && <span className="stall-badge">{t.stalled}</span>}
        {session.id === overBudgetId && session.id !== "bosscat-idle" && <span className="budget-badge">{t.overBudget}</span>}
        {badge && <span className={`quota-badge level-${badge.level}`}>{badge.compactText}</span>}
        {badge?.usedPercent !== undefined && <span className={`quota-bar level-${badge.level}`} aria-hidden="true" style={{ width: `${Math.max(4, Math.min(100, badge.usedPercent))}%` }} />}
      </button>
    </article>;
    })}
  </section>;
}
