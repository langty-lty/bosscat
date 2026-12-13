import type { DeskDecorState } from "./deskDecor";
import { useEffect, useRef } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { translations, waitingText, type Language } from "../i18n";
import type { AgentSession, CatSkinId, CharacterId, DockMode, ModelStyleId } from "../types/agent";
import { soundEngine } from "../audio/soundEngine";
import { getCharacterSkin } from "./characters";
import { updateParticles, type CatAnimation } from "./drawCat";
import { deskCanvasSize } from "../preferences";
import { drawDocked, drawCustomCharacterDocked, dockAlertRect } from "./drawDocked";
import { characterName, characterPalettes, isCustomCharacterId } from "./customCharacters";
import type { DeskThemeId } from "./deskThemes";

interface Props { modelStyle?: ModelStyleId; decor?: DeskDecorState; deskTheme?: DeskThemeId; stalled?: boolean; session: AgentSession; skin: CatSkinId; character: CharacterId; language: Language; scale?: number; dock?: DockMode; pettedUntil?: number; banterText?: string; flip?: boolean; onPet?: (session: AgentSession) => void; onDragStart?: () => void; onDragEnd?: () => void; onFocusSession: (session: AgentSession) => void }

export function clearDomSelection() {
  try { window.getSelection?.()?.removeAllRanges?.(); }
  catch { /* Selection access can be unavailable while WebKit changes focus. */ }
}

export function CatDeskCanvas({ modelStyle = "gacha-chibi", decor, deskTheme = "cyber-neon", stalled = false, session, skin, character, language, scale = 1, dock = "free", pettedUntil = 0, banterText, flip = false, onPet, onDragStart, onDragEnd, onFocusSession }: Props) {
  const t = translations[language];
  const { width: canvasWidth, height: canvasHeight } = deskCanvasSize(dock);
  const alert = dockAlertRect(dock);
  const canvas = useRef<HTMLCanvasElement>(null);
  const cancelPendingDrag = useRef<(() => void) | undefined>(undefined);
  const current = useRef({ session, skin, character, language, scale, dock, pettedUntil, banterText, flip, decor, deskTheme, stalled, modelStyle });
  current.current = { session, skin, character, language, scale, dock, pettedUntil, banterText, flip, decor, deskTheme, stalled, modelStyle };

  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext("2d", { alpha: true });
    if (!element || !ctx) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const animation: CatAnimation = { particles: [], lastSpawn: -1, state: "idle", enteredAt: performance.now() / 1000 };
    let frame = 0;
    let previous = performance.now();
    let lastPaint = 0;
    const paint = (now: number) => {
      frame = requestAnimationFrame(paint);
      if (document.hidden) { previous = now; return; }
      const calm = current.current.session.state === "idle" && !(current.current.pettedUntil > Date.now())
        && !animation.particles.some(p => p.kind === "heart" || p.kind === "confetti");
      const minInterval = media.matches ? 120 : calm ? 40 : 15.5;
      if (lastPaint > 0 && now - lastPaint < minInterval) return;
      lastPaint = now;
      const dt = Math.min((now - previous) / 1000, 0.05); previous = now;
      const { session: active, skin: fur } = current.current;
      const dpr = window.devicePixelRatio || 1;
      const scale = current.current.scale;
      const canvasSize = deskCanvasSize(current.current.dock);
      const width = Math.round(Math.round(canvasSize.width * scale) * dpr); const height = Math.round(Math.round(canvasSize.height * scale) * dpr);
      if (element.width !== width || element.height !== height) { element.width = width; element.height = height; }
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0); ctx.clearRect(0, 0, width / (dpr * scale), height / (dpr * scale));
      updateParticles(animation, active, now / 1000, dt, current.current.pettedUntil);
      const draw = isCustomCharacterId(current.current.character) ? drawCustomCharacterDocked : drawDocked;
      draw(ctx, current.current.dock, active, getCharacterSkin(current.current.character, fur), now / 1000, animation, media.matches, current.current.language, current.current.character, current.current.pettedUntil, current.current.banterText, current.current.flip, current.current.decor, current.current.deskTheme, current.current.stalled, current.current.modelStyle);
      if (active.state === "coding") soundEngine.tick(now, active.intensity);
    };
    frame = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => () => cancelPendingDrag.current?.(), []);

  return (
    <div className="cat-canvas-wrap" style={{ width: Math.round(canvasWidth * scale), height: Math.round(canvasHeight * scale) }} onPointerDown={(event) => {
      if (event.button !== 0 || (event.target as Element).closest(".alert-hit, .session-pill")) return;
      clearDomSelection();
      if (!isTauri()) return;
      cancelPendingDrag.current?.();
      const { clientX: startX, clientY: startY, pointerId } = event;
      const cleanup = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", finish);
        window.removeEventListener("pointercancel", finish);
        cancelPendingDrag.current = undefined;
      };
      const finish = (endEvent: PointerEvent) => { if (endEvent.pointerId === pointerId) cleanup(); };
      const move = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== pointerId || Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 5) return;
        cleanup();
        clearDomSelection();
        onDragStart?.();
        void getCurrentWindow().startDragging().then(onDragEnd).catch(console.error);
      };
      cancelPendingDrag.current = cleanup;
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", finish);
      window.addEventListener("pointercancel", finish);
    }} onDoubleClick={(event) => {
      if ((event.target as Element).closest(".alert-hit, .session-pill")) return;
      clearDomSelection();
      onPet?.(session);
    }}>
      <canvas ref={canvas} className="cat-canvas" style={{ width: Math.round(canvasWidth * scale), height: Math.round(canvasHeight * scale) }} width={Math.round(canvasWidth * scale)} height={Math.round(canvasHeight * scale)} role="img" aria-label={`${session.name}, ${characterName(character, language)}, ${t.states[session.state]}, ${characterPalettes(character, language)[skin]} ${t.canvas}`} />
      {session.state === "waiting" && <button className="alert-hit" data-alert-label={waitingText(session.waitingMessage, language)} aria-label={`${waitingText(session.waitingMessage, language)} ${t.focus}: ${session.name}`} style={{ left: alert.x * scale, top: alert.y * scale, width: alert.width * scale, height: alert.height * scale }} onClick={() => onFocusSession(session)} />}
    </div>
  );
}
