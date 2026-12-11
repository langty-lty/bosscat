import type { AgentSession, CatSkinId, HookConnectionInfo } from "../types/agent";
import { AGENT_STATES, PROVIDERS } from "../types/agent";
import type { DemoCat, PresetId } from "../demo/scenarios";
import { presets, REEL_DURATION } from "../demo/scenarios";
import { providerThemes, skins, SKIN_IDS } from "../cat/skins";

interface Props {
  mode: "live" | "demo"; hookInfo?: HookConnectionInfo; liveError: string; onNotify: (message: string) => void;
  cats: DemoCat[]; activeId: string; reel: boolean; progress: number; cue: string; sound: boolean;
  onSelect: (id: string) => void; onPreset: (id: PresetId) => void; onReel: () => void;
  onUpdate: (patch: Partial<AgentSession>) => void; onSkin: (skin: CatSkinId) => void;
  onAdd: () => void; onRemove: () => void; onSound: () => void; onClose: () => void;
}

export function DemoConsole(props: Props) {
  const active = props.cats.find((cat) => cat.session.id === props.activeId) || props.cats[0];
  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); props.onNotify(`${label} copied.`); }
    catch { props.onNotify("Clipboard is unavailable. Select and copy the text below."); }
  }
  return <aside className="demo-console" aria-label="Director demo sandbox">
    <header className="console-header">
      <div><h1>Director’s desk <span>{props.mode === "live" ? "Live" : "Sandbox"}</span></h1><p>{props.mode === "live" ? (active.session.detail || "Monitoring local AI sessions.") : "A tiny studio for your next big ship."}</p></div>
      <button className="icon-button" onClick={props.onClose} aria-label="Close Director console">×</button>
    </header>
    <details className="connect-panel">
      <summary>Connect / Hooks <span>{props.hookInfo?.running ? `Local · :${props.hookInfo.port}` : props.hookInfo ? "Watcher only" : "Desktop app required"}</span></summary>
      <p>Metadata stays on this computer. Codex and Claude logs are detected automatically. T3 / Gemini activity is estimated.</p>
      {props.liveError && <p role="status">{props.liveError}</p>}
      {props.hookInfo?.running ? <>
        <code>{props.hookInfo.eventUrl}</code>
        <div className="connect-actions">
          <button onClick={() => void copy(props.hookInfo!.claudeHookSnippet, "Claude hook JSON")}>Copy Claude Hook JSON</button>
          <button onClick={() => void copy(props.hookInfo!.powershellTestCommand, "PowerShell test")}>Copy PowerShell Test</button>
          <button onClick={() => void copy(props.hookInfo!.curlTestCommand, "curl test")}>Copy curl Test</button>
        </div>
        <p>Merge hooks into ~/.claude/settings.json. Test commands create a local test cat. Custom events should contain only short status labels.</p>
        <details><summary>View commands / config</summary><pre>{props.hookInfo.claudeHookSnippet}{"\n\n"}{props.hookInfo.powershellTestCommand}{"\n\n"}{props.hookInfo.curlTestCommand}</pre></details>
      </> : <p>{props.hookInfo ? "Hook server unavailable; local log monitoring remains enabled." : "Open BossCat desktop to connect local agents."}</p>}
    </details>
    <div className="preset-grid">
      {presets.map((preset) => <button key={preset.id} onClick={() => props.onPreset(preset.id)} title={preset.hint}>{preset.name}</button>)}
      <button className="reel-button" aria-pressed={props.reel} onClick={props.onReel}>{props.reel ? "■ Stop reel" : "▶ Auto-Play 18s Reel"}</button>
    </div>
    <div className="reel-track" role="progressbar" aria-label="18 second reel" aria-valuemin={0} aria-valuemax={18} aria-valuenow={Math.floor(props.progress / 1000)}><div style={{ width: `${props.progress / REEL_DURATION * 100}%` }} /></div>
    <div className="reel-caption"><span>{props.reel ? props.cue : "Set the scene. Make it yours."}</span><span>{props.reel ? `${(props.progress / 1000).toFixed(1)} / 18s` : "Local demo · No AI calls"}</span></div>
    <div className="manual-controls">
      <label>Desk mate<select value={active.session.id} onChange={(e) => props.onSelect(e.target.value)}>{props.cats.map(({ session }, index) => <option value={session.id} key={session.id}>{index + 1}. {session.name}</option>)}</select></label>
      <label>Costume<select value={active.session.provider} onChange={(e) => props.onUpdate({ provider: e.target.value as AgentSession["provider"], name: e.target.value === "t3" ? "T3" : e.target.value[0].toUpperCase() + e.target.value.slice(1) })}>{PROVIDERS.map((provider) => <option key={provider} value={provider}>{provider} · {providerThemes[provider].accessory}</option>)}</select></label>
      <label>Fur<select value={active.skin} onChange={(e) => props.onSkin(e.target.value as CatSkinId)}>{SKIN_IDS.map((id) => <option key={id} value={id}>{skins[id].name}</option>)}</select></label>
    </div>
    <div className="state-controls" role="group" aria-label="Agent state">{AGENT_STATES.map((state) => <button aria-pressed={active.session.state === state} key={state} onClick={() => props.onUpdate({ state })}>{state}</button>)}</div>
    <label className="intensity-label" htmlFor="paw-power">Paw power <output>{Math.round(active.session.intensity * 100)}%</output><input id="paw-power" type="range" min="0" max="100" value={Math.round(active.session.intensity * 100)} onChange={(e) => props.onUpdate({ intensity: Number(e.target.value) / 100 })} /></label>
    <footer className="console-footer">
      <div className="crew-buttons"><button disabled={props.cats.length >= 4} onClick={props.onAdd}>+ Cat</button><button disabled={props.cats.length <= 1} onClick={props.onRemove}>− Cat</button><span>{props.cats.length}/4 desks</span></div>
      <button aria-pressed={props.sound} onClick={props.onSound}>{props.sound ? "♫ Sound on" : "♪ Sound off"}</button>
    </footer>
  </aside>;
}
