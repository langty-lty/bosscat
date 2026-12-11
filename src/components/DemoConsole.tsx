import type { AgentSession, CatSkinId, CharacterId, HookConnectionInfo } from "../types/agent";
import { AGENT_STATES, CHARACTER_IDS, PROVIDERS } from "../types/agent";
import type { DemoCat, PresetId } from "../demo/scenarios";
import { presets, REEL_DURATION } from "../demo/scenarios";
import { SKIN_IDS } from "../cat/skins";

import { localizeDetail, translations, type Language } from "../i18n";

interface Props {
  language: Language;
  mode: "live" | "demo"; hookInfo?: HookConnectionInfo; liveError: string; onNotify: (message: string) => void;
  cats: DemoCat[]; activeId: string; reel: boolean; progress: number; cue: string; sound: boolean;
  onSelect: (id: string) => void; onPreset: (id: PresetId) => void; onReel: () => void;
  onUpdate: (patch: Partial<AgentSession>) => void; onSkin: (skin: CatSkinId) => void;
  onCharacter: (character: CharacterId) => void;
  onAdd: () => void; onRemove: () => void; onSound: () => void; onClose: () => void;
}

export function DemoConsole(props: Props) {
  const t = translations[props.language];
  const active = props.cats.find((cat) => cat.session.id === props.activeId) || props.cats[0];
  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); props.onNotify(`${t.copied}: ${label}`); }
    catch { props.onNotify(t.clipboardUnavailable); }
  }
  return <aside className="demo-console" aria-label={t.directorTitle}>
    <header className="console-header">
      <div><h1>{t.console} <span>{props.mode === "live" ? t.live : t.sandbox}</span></h1><p>{props.mode === "live" ? (localizeDetail(active.session.detail, props.language) || t.monitoring) : t.subtitle}</p></div>
      <button className="icon-button" onClick={props.onClose} aria-label={t.closeConsole}>×</button>
    </header>
    <details className="connect-panel">
      <summary>{t.connect} <span>{props.hookInfo?.running ? `${t.local} · :${props.hookInfo.port}` : props.hookInfo ? t.watcherOnly : t.desktopRequired}</span></summary>
      <p>{t.privacy}</p>
      {props.liveError && <p role="status">{props.liveError}</p>}
      {props.hookInfo?.running ? <>
        <code>{props.hookInfo.eventUrl}</code>
        <div className="connect-actions">
          <button onClick={() => void copy(props.hookInfo!.claudeHookSnippet, t.copyClaude)}>{t.copyClaude}</button>
          <button onClick={() => void copy(props.hookInfo!.powershellTestCommand, t.copyPowerShell)}>{t.copyPowerShell}</button>
          <button onClick={() => void copy(props.hookInfo!.curlTestCommand, t.copyCurl)}>{t.copyCurl}</button>
        </div>
        <p>{t.hookHelp}</p>
        <details><summary>{t.viewCommands}</summary><pre>{props.hookInfo.claudeHookSnippet}{"\n\n"}{props.hookInfo.powershellTestCommand}{"\n\n"}{props.hookInfo.curlTestCommand}</pre></details>
      </> : <p>{props.hookInfo ? t.serverUnavailable : t.openDesktop}</p>}
    </details>
    <div className="preset-grid">
      {presets.map((preset) => <button key={preset.id} onClick={() => props.onPreset(preset.id)} title={t.presetHints[preset.id]}>{t.presets[preset.id]}</button>)}
      <button className="reel-button" aria-pressed={props.reel} onClick={props.onReel}>{props.reel ? t.stopReel : t.startReel}</button>
    </div>
    <div className="reel-track" role="progressbar" aria-label={t.reel} aria-valuemin={0} aria-valuemax={18} aria-valuenow={Math.floor(props.progress / 1000)}><div style={{ width: `${props.progress / REEL_DURATION * 100}%` }} /></div>
    <div className="reel-caption"><span>{props.reel ? props.cue : t.setScene}</span><span>{props.reel ? `${(props.progress / 1000).toFixed(1)} / 18s` : t.localDemo}</span></div>
    <div className="manual-controls">
      <label>{t.deskMate}<select value={active.session.id} onChange={(e) => props.onSelect(e.target.value)}>{props.cats.map(({ session }, index) => <option value={session.id} key={session.id}>{index + 1}. {session.name}</option>)}</select></label>
      <label>{t.costume}<select value={active.session.provider} onChange={(e) => props.onUpdate({ provider: e.target.value as AgentSession["provider"], name: e.target.value === "t3" ? "T3" : e.target.value[0].toUpperCase() + e.target.value.slice(1) })}>{PROVIDERS.map((provider) => <option key={provider} value={provider}>{provider} · {t.accessories[provider]}</option>)}</select></label>
      <label>{t.character}<select value={active.character} title={t.characterHints[active.character]} onChange={(e) => props.onCharacter(e.target.value as CharacterId)}>{CHARACTER_IDS.map((id) => <option key={id} value={id}>{t.characters[id]}</option>)}</select></label>
      <label>{t.palette}<select value={active.skin} onChange={(e) => props.onSkin(e.target.value as CatSkinId)}>{SKIN_IDS.map((id) => <option key={id} value={id}>{t.palettes[active.character][id]}</option>)}</select></label>
    </div>
    <div className="state-controls" role="group" aria-label={t.agentState}>{AGENT_STATES.map((state) => <button aria-pressed={active.session.state === state} key={state} onClick={() => props.onUpdate({ state })}>{t.states[state]}</button>)}</div>
    <label className="intensity-label" htmlFor="paw-power">{t.intensity} <output>{Math.round(active.session.intensity * 100)}%</output><input id="paw-power" type="range" min="0" max="100" value={Math.round(active.session.intensity * 100)} onChange={(e) => props.onUpdate({ intensity: Number(e.target.value) / 100 })} /></label>
    <footer className="console-footer">
      <div className="crew-buttons"><button disabled={props.cats.length >= 4} onClick={props.onAdd}>{t.add}</button><button disabled={props.cats.length <= 1} onClick={props.onRemove}>{t.remove}</button><span>{props.cats.length}/4 {t.desks}</span></div>
      <button aria-pressed={props.sound} onClick={props.onSound}>{props.sound ? t.soundOn : t.soundOff}</button>
    </footer>
  </aside>;
}
