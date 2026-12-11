import { useEffect, useRef, useState } from "react";
import { SKIN_IDS } from "../cat/skins";
import { getCharacterSkin } from "../cat/characters";
import { MASCOT_CHARACTER_IDS, AI_GIRL_CHARACTER_IDS, PROVIDERS, type CatSkinId, type CharacterId, type HookConnectionInfo } from "../types/agent";
import { translations, type Language } from "../i18n";
import type { ProviderCharacters } from "../preferences";
import type { DemoCat } from "../demo/scenarios";

interface Props {
  cats?: DemoCat[]; activeId?: string; onSelect?: (id: string) => void;
  language: Language; scale: number; character: CharacterId; skin: CatSkinId; providerCharacters: ProviderCharacters;
  sound: boolean; pinned: boolean; windowBusy: boolean; reel: boolean; hookInfo?: HookConnectionInfo; liveError: string;
  onScale: (scale: number) => void; onCharacter: (character: CharacterId) => void; onSkin: (skin: CatSkinId) => void;
  onScaleDragStart: () => void; onScaleDragEnd: () => void;
  onProviderCharacters: (characters: ProviderCharacters) => void; onSound: () => void; onPin: () => void;
  onLanguage: () => void; onReset: () => void; onReel: () => void; onClose: () => void; onNotify: (message: string) => void;
}

export function SettingsPanel(props: Props) {
  const t = translations[props.language];
  const zh = props.language === "zh-CN";
  const activeGroup = MASCOT_CHARACTER_IDS.some((id) => id === props.character) ? "mascots" : "girls";
  const [group, setGroup] = useState(activeGroup);
  useEffect(() => setGroup(activeGroup), [activeGroup, props.character]);
  const groups = [["mascots", t.characterGroups.mascots, MASCOT_CHARACTER_IDS], ["girls", t.characterGroups.girls, AI_GIRL_CHARACTER_IDS]] as const;
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    panel.current?.focus();
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); props.onNotify(`${t.copied}: ${label}`); }
    catch { props.onNotify(t.clipboardUnavailable); }
  }
  return <aside className="settings-panel" ref={panel} role="dialog" aria-labelledby="settings-title" tabIndex={-1} onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); props.onClose(); } }}>
    <header className="settings-header"><h2 id="settings-title">{t.settings}</h2><button className="icon-button" onClick={props.onClose} aria-label={zh ? "关闭设置" : "Close settings"}>×</button></header>
    <section className="settings-section">
      <div className="setting-row"><label htmlFor="pet-scale">{zh ? "尺寸" : "Size"}</label><output htmlFor="pet-scale">{Math.round(props.scale * 100)}%</output></div>
      <div className="size-presets">{[[0.75, zh ? "小" : "Small"], [1, zh ? "中" : "Medium"], [1.3, zh ? "大" : "Large"]].map(([scale, label]) => <button key={scale} aria-pressed={Math.abs(props.scale - Number(scale)) < 0.005} onClick={() => props.onScale(Number(scale))}>{label} <span>{Number(scale) * 100}%</span></button>)}</div>
      <input id="pet-scale" className="scale-slider" aria-label={zh ? "尺寸" : "Size"} type="range" min="50" max="160" value={Math.round(props.scale * 100)} onPointerDown={props.onScaleDragStart} onPointerUp={props.onScaleDragEnd} onPointerCancel={props.onScaleDragEnd} onLostPointerCapture={props.onScaleDragEnd} onMouseUp={props.onScaleDragEnd} onBlur={props.onScaleDragEnd} onChange={(event) => props.onScale(Number(event.target.value) / 100)} />
    </section>
    <section className="settings-section">
      <h3>{zh ? "形象与配色" : "Cast & palette"}</h3>
      {props.cats && props.cats.length > 1 && <div className="target-switcher" role="group" aria-label={zh ? "选择桌位" : "Choose desk"}>{props.cats.map(({ session }, index) => <button key={session.id} aria-pressed={session.id === props.activeId} onClick={() => props.onSelect?.(session.id)} title={session.name}>{index + 1}. {session.name}</button>)}</div>}
      <div className="character-tabs" role="group" aria-label={t.cast}>{groups.map(([id, label, ids]) => <button key={id} aria-pressed={group === id} aria-controls="character-choices" onClick={() => setGroup(id)}>{label} ({ids.length})</button>)}</div>
      <div id="character-choices" className="character-pills">{(group === "mascots" ? MASCOT_CHARACTER_IDS : AI_GIRL_CHARACTER_IDS).map((id) => <button key={id} aria-pressed={props.character === id} title={t.characterHints[id]} onClick={() => props.onCharacter(id)}>{t.characters[id]}</button>)}</div>
      <div className="palette-dots" role="group" aria-label={t.palette}>{SKIN_IDS.map((id) => <button className="palette-dot" key={id} aria-label={t.palettes[props.character][id]} title={t.palettes[props.character][id]} aria-pressed={props.skin === id} style={{ background: getCharacterSkin(props.character, id).fur }} onClick={() => props.onSkin(id)} />)}</div>
      <details className="cast-settings"><summary>{zh ? "按 AI 分配角色" : "Per-AI cast"}</summary><div className="provider-cast">{PROVIDERS.map((provider) => <label key={provider}>{provider === "t3" ? "T3" : provider[0].toUpperCase() + provider.slice(1)}<select value={props.providerCharacters[provider]} onChange={(event) => props.onProviderCharacters({ ...props.providerCharacters, [provider]: event.target.value as CharacterId })}>{groups.map(([key, label, ids]) => <optgroup key={key} label={label}>{ids.map((id) => <option key={id} value={id}>{t.characters[id]}</option>)}</optgroup>)}</select></label>)}</div></details>
    </section>
    <section className="settings-section">
      <h3>{zh ? "偏好设置" : "Preferences"}</h3>
      <div className="preference-buttons">
        <button role="switch" aria-checked={props.sound} onClick={props.onSound}>{zh ? "音效" : "Sound"}<span>{props.sound ? "●" : "○"}</span></button>
        <button role="switch" aria-checked={props.pinned} disabled={props.windowBusy} onClick={props.onPin}>{t.pin}<span>{props.pinned ? "●" : "○"}</span></button>
        <button onClick={props.onLanguage} aria-label={t.language}>中 / EN</button>
        <button disabled={props.windowBusy} onClick={props.onReset}>{t.reset}</button>
      </div>
    </section>
    <details className="advanced-settings"><summary>{zh ? "高级 / 录屏预览" : "Advanced / recording preview"}</summary>
      <button className="preview-button" aria-pressed={props.reel} onClick={props.onReel}>{props.reel ? t.stopReel : t.startReel}</button>
      <details className="connect-panel"><summary>{zh ? "连接更多 AI (Hooks)" : "Connect more AI (Hooks)"}</summary><p>{t.privacy}</p>
        {props.liveError && <p role="status">{props.liveError}</p>}
        {props.hookInfo?.running ? <>
          <code>{props.hookInfo.eventUrl}</code>
          <div className="connect-actions">
            <button onClick={() => void copy(props.hookInfo!.claudeHookSnippet, t.copyClaude)}>{t.copyClaude}</button>
            <button onClick={() => void copy(props.hookInfo!.powershellTestCommand, t.copyPowerShell)}>{t.copyPowerShell}</button>
            <button onClick={() => void copy(props.hookInfo!.curlTestCommand, t.copyCurl)}>{t.copyCurl}</button>
          </div><p>{t.hookHelp}</p><details><summary>{t.viewCommands}</summary><pre>{props.hookInfo.claudeHookSnippet}{"\n\n"}{props.hookInfo.powershellTestCommand}{"\n\n"}{props.hookInfo.curlTestCommand}</pre></details>
        </> : <p>{props.hookInfo ? t.serverUnavailable : t.openDesktop}</p>}
      </details>
    </details>
  </aside>;
}
