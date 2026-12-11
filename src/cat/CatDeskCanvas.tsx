import { useEffect, useRef } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { translations, waitingText, type Language } from "../i18n";
import type { AgentSession, CatSkinId, CharacterId } from "../types/agent";
import { soundEngine } from "../audio/soundEngine";
import { getCharacterSkin } from "./characters";
import { ALERT_RECT, CAT_HEIGHT, CAT_WIDTH, drawCat, updateParticles, type CatAnimation } from "./drawCat";

interface Props { session: AgentSession; skin: CatSkinId; character: CharacterId; language: Language; scale?: number; onFocusSession: (session: AgentSession) => void }

export function CatDeskCanvas({ session, skin, character, language, scale = 1, onFocusSession }: Props) {
  const t = translations[language];
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef({ session, skin, character, language, scale });
  current.current = { session, skin, character, language, scale };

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
      if (document.hidden || (media.matches && now - lastPaint < 120)) { previous = now; return; }
      lastPaint = now;
      const dt = Math.min((now - previous) / 1000, 0.05); previous = now;
      const { session: active, skin: fur } = current.current;
      const dpr = window.devicePixelRatio || 1;
      const scale = current.current.scale;
      const width = Math.round(Math.round(CAT_WIDTH * scale) * dpr); const height = Math.round(Math.round(CAT_HEIGHT * scale) * dpr);
      if (element.width !== width || element.height !== height) { element.width = width; element.height = height; }
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0); ctx.clearRect(0, 0, width / (dpr * scale), height / (dpr * scale));
      updateParticles(animation, active, now / 1000, dt);
      drawCat(ctx, active, getCharacterSkin(current.current.character, fur), now / 1000, animation, media.matches, current.current.language, current.current.character);
      if (active.state === "coding") soundEngine.tick(now, active.intensity);
    };
    frame = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="cat-canvas-wrap" style={{ width: Math.round(CAT_WIDTH * scale), height: Math.round(CAT_HEIGHT * scale) }} onPointerDown={(event) => {
      if (event.button !== 0 || (event.target as Element).closest(".alert-hit, .session-pill") || !isTauri()) return;
      void getCurrentWindow().startDragging().catch(console.error);
    }}>
      <canvas ref={canvas} className="cat-canvas" style={{ width: Math.round(CAT_WIDTH * scale), height: Math.round(CAT_HEIGHT * scale) }} width={Math.round(CAT_WIDTH * scale)} height={Math.round(CAT_HEIGHT * scale)} role="img" aria-label={`${session.name}, ${t.characters[character]}, ${t.states[session.state]}, ${t.palettes[character][skin]} ${t.canvas}`} />
      {session.state === "waiting" && <button className="alert-hit" aria-label={`${waitingText(session.waitingMessage, language)} ${t.focus}: ${session.name}`} style={{ left: ALERT_RECT.x * scale, top: ALERT_RECT.y * scale, width: ALERT_RECT.width * scale, height: ALERT_RECT.height * scale }} onClick={() => onFocusSession(session)} />}
    </div>
  );
}
