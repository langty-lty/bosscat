import { useEffect, useRef } from "react";
import { translations, type Language } from "../i18n";

interface Props {
  language: Language;
  activeOnly: boolean;
  hoverFade: boolean;
  pomodoroRunning: boolean;
  pomodoroFormatted: string;
  canHideTarget: boolean;
  onNextCharacter: () => void;
  onActiveOnly: () => void;
  onHoverFade: () => void;
  onPomodoro: () => void;
  onHide: () => void;
  onSettings: () => void;
  onClose: () => void;
}

export function QuickContextMenu(props: Props) {
  const t = translations[props.language];
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    menu.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); props.onClose(); }
    };
    const outside = (event: PointerEvent) => {
      if (event.button === 2) return; // Let desk contextmenu toggle the same capsule closed.
      if (!(event.target instanceof Node) || !menu.current?.contains(event.target)) props.onClose();
    };
    document.addEventListener("keydown", keydown);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", keydown);
      document.removeEventListener("pointerdown", outside);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [props.onClose]);
  return <div ref={menu} className="quick-menu" role="toolbar" aria-label={t.quickActions} onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }} onPointerDown={(event) => event.stopPropagation()}>
    <button type="button" title={t.nextCharacter} onClick={props.onNextCharacter}>🎲 {t.nextCharacter}</button>
    <button type="button" title={t.activeOnlyTitle} aria-pressed={props.activeOnly} onClick={props.onActiveOnly}>⚡ {t.quickActiveOnly}</button>
    <button type="button" title={t.hoverFadeTitle} aria-pressed={props.hoverFade} onClick={props.onHoverFade}>👻 {t.hoverFadeShort}</button>
    <button type="button" title={t.pomodoro} aria-pressed={props.pomodoroRunning} onClick={props.onPomodoro}>☕ {props.pomodoroRunning ? props.pomodoroFormatted : "25m"}</button>
    {props.canHideTarget && <button type="button" title={t.hideAITitle} onClick={() => { props.onHide(); props.onClose(); }}>🙈 {t.hideAI}</button>}
    <button type="button" onClick={() => { props.onClose(); props.onSettings(); }}>⚙ {t.moreSettings}</button>
  </div>;
}
