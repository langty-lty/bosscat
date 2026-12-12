import { DESK_THEME_IDS, type DeskThemeId } from "../cat/deskThemes";
import { SOUND_PROFILES, AMBIENT_MODES, type SoundProfile, type AmbientMode } from "../audio/soundEngine";
import { computeDeskDecor, type DeskDecorState } from "../cat/deskDecor";
import { useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { POMODORO_PRESETS, type usePomodoro } from "../hooks/usePomodoro";
import { SKIN_IDS } from "../cat/skins";
import { getCharacterSkin } from "../cat/characters";
import { MODEL_STYLE_IDS, type ModelStyleId, DOCK_MODES, type DockMode, MASCOT_CHARACTER_IDS, MILK_FAMILY_CHARACTER_IDS, AI_GIRL_CHARACTER_IDS, normalizeProvider, type CatSkinId, type CharacterId, type HookConnectionInfo, type HookInstallResult, type AppVersionInfo, type UpdateCheckResult, type UpdateProgressEvent } from "../types/agent";
import { translations, type Language } from "../i18n";
import { resolveOfficialAttribution } from "../attribution";
import { DAILY_BUDGET_OPTIONS, getAgentKey, getSlotAppearance, LAYOUT_ROW_MODES, MAX_CATS_OPTIONS, MAX_DESK_CATS, mergeKnownAgents, removeSlotAppearance, setSlotAppearance, type KnownAgentRegistry, type LayoutRows, type MaxCats } from "../preferences";
import type { DemoCat } from "../demo/scenarios";
import { characterPackFilename, serializeCharacterPack, importCharacterPackJson, type CustomCharacter, characterPalettes, deleteCustomCharacter, fallbackCustomReferences, getCustomCharacters, isCustomCharacterId, MAX_CUSTOM_CHARACTERS, prepareCustomPngDataUrl, saveCustomCharacter } from "../cat/customCharacters";

interface Props {
  modelStyle?: ModelStyleId; onModelStyle?: (style: ModelStyleId) => void;
  deskTheme?: DeskThemeId; onDeskTheme?: (theme: DeskThemeId) => void;
  soundProfile?: SoundProfile; onSoundProfile?: (profile: SoundProfile) => void;
  ambientMode?: AmbientMode; onAmbientMode?: (mode: AmbientMode) => void;
  autoDnd?: boolean; onAutoDnd?: (enabled: boolean) => void;
  dailyBudgetUsd?: number; onDailyBudget?: (budget: number) => void;
  installingUpdate?: boolean; updateProgress?: UpdateProgressEvent | null;
  onReleasePage?: () => void; onFocusUrgent?: () => void;

  hoverFade?: boolean; onHoverFade?: (enabled: boolean) => void;
  includeChatApps?: boolean; onIncludeChatApps?: (enabled: boolean) => void;
  deskDecor?: boolean; onDeskDecor?: (enabled: boolean) => void; decor?: DeskDecorState;
  versionInfo?: AppVersionInfo | null; availableUpdate?: UpdateCheckResult | null; checkingUpdate?: boolean;
  onCheckUpdate?: () => void; onOpenUpdate?: () => void;
  autoCheckUpdate?: boolean; onAutoCheckUpdate?: () => void;
  onOpenReport?: () => void;
  opacity?: number; onOpacity?: (opacity: number) => void; flip?: boolean; onFlip?: () => void;
  pomodoro?: ReturnType<typeof usePomodoro>;
  quotaHud?: boolean; onQuotaHud?: () => void; globalHotkeys?: boolean; onGlobalHotkeys?: () => void;
  notificationsEnabled?: boolean; onNotificationsEnabled?: () => void; trayStatus?: boolean; onTrayStatus?: () => void;
  cats?: DemoCat[]; activeId?: string; onSelect?: (id: string) => void;
  mergeSameAgent?: boolean; onMergeSameAgent?: (enabled: boolean) => void; onlineAgentCounts?: Record<string, number>;
  activeOnly?: boolean; onActiveOnly?: (enabled: boolean) => void;
  maxCats?: MaxCats; onMaxCats?: (maxCats: MaxCats) => void; layoutRows?: LayoutRows; onLayoutRows?: (mode: LayoutRows) => void;
  language: Language; scale: number; dock?: DockMode; onDock?: (dock: DockMode) => void; character: CharacterId; skin: CatSkinId; defaultSkin?: CatSkinId; knownAgents: KnownAgentRegistry; onlineAgentKeys?: string[];
  sound: boolean; pinned: boolean; windowBusy: boolean; hookInfo?: HookConnectionInfo; liveError: string;
  banterEnabled?: boolean; followKeyboard?: boolean; autostart?: boolean; ghostMode?: boolean;
  onBanter?: () => void; onFollowKeyboard?: () => void; onAutostart?: () => void; onGhostMode?: () => void;
  onScale: (scale: number) => void; onCharacter: (character: CharacterId) => void; onSkin: (skin: CatSkinId) => void;
  onDeleteCustomCharacter?: (id: CharacterId) => void;
  onScaleDragStart: () => void; onScaleDragEnd: () => void;
  onKnownAgents: (agents: KnownAgentRegistry) => void; onToggleHidden: (key: string) => void; onSound: () => void; onPin: () => void;
  onLanguage: () => void; onReset: () => void; onClose: () => void; onNotify: (message: string) => void;
}

export function SettingsPanel(props: Props) {
  const t = translations[props.language];
  const zh = props.language === "zh-CN";
  const attribution = resolveOfficialAttribution(props.versionInfo);
  const installingHook = useRef(false);
  const decor = props.decor ?? computeDeskDecor({ enabled: props.deskDecor });
  const [tab, setTab] = useState<"cast" | "layout" | "ais" | "prefs">("cast");
  const tabs = ["cast", "layout", "ais", "prefs"] as const;
  const activeGroup = isCustomCharacterId(props.character) ? "custom"
    : MASCOT_CHARACTER_IDS.some((id) => id === props.character) ? "mascots"
    : MILK_FAMILY_CHARACTER_IDS.some((id) => id === props.character) ? "milkFamily"
    : "girls";
  const [group, setGroup] = useState(activeGroup);
  useEffect(() => setGroup(activeGroup), [activeGroup, props.character]);
  const groups = [
    ["mascots", t.characterGroups.mascots, MASCOT_CHARACTER_IDS],
    ["milkFamily", t.characterGroups.milkFamily, MILK_FAMILY_CHARACTER_IDS],
    ["girls", t.characterGroups.girls, AI_GIRL_CHARACTER_IDS],
  ] as const;
  const [newAgent, setNewAgent] = useState("");
  const [customCharacters, setCustomCharacters] = useState(getCustomCharacters);
  const [characterName, setCharacterName] = useState("");
  const [uploads, setUploads] = useState<Partial<Record<"idleImage" | "codingImage" | "codingAltImage" | "alertImage", File>>>({});
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [hookInstalling, setHookInstalling] = useState(false);
  const online = new Set([...(props.onlineAgentKeys ?? []), ...Object.keys(props.onlineAgentCounts ?? {}).filter((key) => props.onlineAgentCounts![key] > 0)]);
  const agents = Object.values(props.knownAgents).sort((a, b) => Number(online.has(b.key)) - Number(online.has(a.key)) || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
  const hiddenCount = agents.filter((agent) => agent.hidden).length;
  const slotOptions = Array.from({ length: Math.min(MAX_DESK_CATS, props.maxCats ?? MAX_DESK_CATS) - 1 }, (_, index) => index + 2);
  const active = props.cats?.find((cat) => cat.session.id === props.activeId) ?? props.cats?.[0];
  const activeKey = active ? active.agentKey ?? getAgentKey(active.session) : "";
  const canHideActive = active?.session.id !== "bosscat-idle" && online.has(activeKey);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    panel.current?.focus();
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  async function installHooks(command: "install_claude_hooks" | "install_codex_notify") {
    if (installingHook.current) return;
    if (!isTauri()) { props.onNotify(t.controlsDesktop); return; }
    installingHook.current = true; setHookInstalling(true);
    try { const result = await invoke<HookInstallResult>(command); props.onNotify(`${t.hookConfigured}: ${result.targetPath}`); }
    catch (error) { props.onNotify(`${t.hookConfigureFailed}: ${String(error)}`); }
    finally { installingHook.current = false; setHookInstalling(false); }
  }
  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); props.onNotify(`${t.copied}: ${label}`); }
    catch { props.onNotify(t.clipboardUnavailable); }
  }
  async function starGithub() {
    try {
      if (isTauri()) await invoke("open_update_url", { url: attribution.starUrl });
      else window.open?.(attribution.starUrl, "_blank", "noopener,noreferrer");
      props.onNotify(t.starOpened);
    } catch (error) { props.onNotify(`${t.openUpdateFailed}: ${String(error)}`); }
  }
  async function importCharacter(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (importing || !uploads.idleImage) return;
    setImporting(true); setImportError("");
    try {
      const [idleImage, codingImage, codingAltImage, alertImage] = await Promise.all([uploads.idleImage, uploads.codingImage, uploads.codingAltImage, uploads.alertImage].map((file) => file ? prepareCustomPngDataUrl(file) : undefined));
      const entry = saveCustomCharacter({ name: characterName, idleImage: idleImage!, codingImage, codingAltImage, alertImage });
      setCustomCharacters(getCustomCharacters()); props.onCharacter(entry.id); setCharacterName(""); setUploads({});
      form.reset();
    } catch (error) { setImportError(String(error)); }
    finally { setImporting(false); }
  }
  async function exportCharacter(entry: CustomCharacter) {
    try {
      const packJson = serializeCharacterPack(entry);
      const filename = characterPackFilename(entry.name);
      let savedPath = filename;
      if (isTauri()) savedPath = await invoke<string>("save_character_pack", { packJson, filename });
      else {
        const url = URL.createObjectURL(new Blob([packJson], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url; link.download = filename;
        try { document.body.appendChild(link); link.click(); }
        finally { link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 0); }
      }
      props.onNotify(`${zh ? "已导出皮肤包" : "Exported skin pack"}: ${savedPath}`);
    } catch (error) { props.onNotify(String(error)); }
  }
  async function importPack(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file || importing) return;
    setImporting(true); setImportError("");
    try {
      const created = await importCharacterPackJson(await file.text());
      setCustomCharacters(getCustomCharacters()); props.onCharacter(created.id);
      props.onNotify(`${zh ? "已导入皮肤包" : "Imported skin pack"}: ${created.name}`);
    } catch (error) { setImportError(String(error)); }
    finally { setImporting(false); input.value = ""; }
  }
  function removeCharacter(id: CharacterId) {
    try {
      deleteCustomCharacter(id); setCustomCharacters(getCustomCharacters());
      if (props.onDeleteCustomCharacter) props.onDeleteCustomCharacter(id);
      else {
        props.onKnownAgents(fallbackCustomReferences(props.knownAgents, id));
        if (props.character === id) props.onCharacter("overtime-cat");
      }
    } catch (error) { props.onNotify(String(error)); }
  }
  return <aside className="settings-panel" ref={panel} role="dialog" aria-labelledby="settings-title" tabIndex={-1} onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); props.onClose(); } }}>
    <header className="settings-header">
      <div className="settings-heading"><h2 id="settings-title">{t.settings}</h2>{props.versionInfo && <span className="version-badge" title={`v${props.versionInfo.currentVersion} · ${props.versionInfo.gitSha} · ${props.versionInfo.buildId}`}>v{props.versionInfo.currentVersion}</span>}</div>
      <div className="settings-header-actions">
        {props.onOpenReport && <button type="button" className="header-report-button" onClick={props.onOpenReport} title={t.reportTitle}>{t.report}</button>}
        <button type="button" className={`header-update-button${props.availableUpdate?.hasUpdate ? " has-update" : ""}`} disabled={props.checkingUpdate || props.installingUpdate} aria-busy={Boolean(props.checkingUpdate || props.installingUpdate)} title={props.checkingUpdate ? t.checkingUpdate : undefined} onClick={props.availableUpdate?.hasUpdate ? props.onOpenUpdate : props.onCheckUpdate}>{props.installingUpdate ? t.updateStages[props.updateProgress?.stage ?? "downloading"] : props.checkingUpdate ? "…" : props.availableUpdate?.hasUpdate ? `↑ ${t.update} v${props.availableUpdate.latestVersion}` : `↻ ${t.checkUpdate}`}</button>
        {props.availableUpdate?.canAutoInstall && props.onReleasePage && <button type="button" className="update-release-link" onClick={props.onReleasePage}>{t.updateReleasePage}</button>}
        <button className="icon-button" onClick={props.onClose} aria-label={zh ? "关闭设置" : "Close settings"}>×</button>
      </div>
    </header>
    <div className="settings-tabs" role="tablist" aria-label={t.settings} onKeyDown={(event) => {
      const index = tabs.indexOf(tab);
      const next = event.key === "ArrowRight" ? (index + 1) % 4 : event.key === "ArrowLeft" ? (index + 3) % 4 : event.key === "Home" ? 0 : event.key === "End" ? 3 : -1;
      if (next < 0) return;
      event.preventDefault(); setTab(tabs[next]); event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
    }}>{tabs.map((id) => <button key={id} id={`settings-tab-${id}`} role="tab" aria-selected={tab === id} aria-controls={`settings-page-${id}`} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}>{t.settingsTabs[id]}{id === "ais" && hiddenCount > 0 && <span className="tab-badge" aria-label={t.hiddenCount.replace("{count}", String(hiddenCount))}>{hiddenCount}</span>}</button>)}</div>
    <div id={`settings-page-${tab}`} role="tabpanel" aria-labelledby={`settings-tab-${tab}`}>
    {tab === "cast" && <section className="settings-section">
      {props.cats && (props.cats.length > 1 || canHideActive) && <div className="target-switcher" role="group" aria-label={zh ? "选择桌位" : "Choose desk"}>
        {props.cats.map(({ session }, index) => <button key={session.id} aria-pressed={session.id === props.activeId} onClick={() => props.onSelect?.(session.id)} title={session.name}>{index + 1}. {session.name}</button>)}
        {canHideActive && <button className="hide-active" aria-label={`${t.hideAI} ${active?.session.name}`} aria-pressed={false} title={t.hideAITitle} onClick={() => props.onToggleHidden(activeKey)}>{t.hideAI}</button>}
      </div>}
      <div className="setting-choice-card cast-card model-style-card">
        <span className="cast-card-title">{zh ? t.modelStyle : "Modeling style"}</span>
        <div className="segmented-pills model-style-pills" role="group" aria-label={t.modelStyle}>
          {MODEL_STYLE_IDS.map((id) => <button type="button" key={id} aria-pressed={(props.modelStyle ?? "gacha-chibi") === id} onClick={() => props.onModelStyle?.(id)}>{t.modelStyles[id]}</button>)}
        </div>
      </div>
      <div className="cast-card character-picker-card">
        <span className="cast-card-title">{zh ? "角色形象" : "Character"}</span>
        <div className="character-tabs" role="group" aria-label={t.cast}>{groups.map(([id, , ids]) => <button key={id} aria-pressed={group === id} aria-controls="character-choices" onClick={() => setGroup(id)}>{id === "mascots" ? (zh ? "萌宠" : "Mascots") : id === "milkFamily" ? (zh ? "奶龙家族" : "Milk Fam") : (zh ? "AI 娘" : "AI Girls")} ({ids.length})</button>)}<button aria-pressed={group === "custom"} aria-controls="character-choices" onClick={() => setGroup("custom")}>{zh ? "自定义" : "Custom"} ({customCharacters.length})</button></div>
        <div id="character-choices" className="character-pills">{group === "custom" ? customCharacters.map((entry) => <span className="custom-character-pill" key={entry.id}><button aria-pressed={props.character === entry.id} onClick={() => props.onCharacter(entry.id)}><img src={entry.idleImage} alt="" />{entry.name}</button><button type="button" aria-label={`${zh ? "导出" : "Export"} ${entry.name}`} onClick={() => void exportCharacter(entry)}>↓</button><button aria-label={`${zh ? "删除" : "Delete"} ${entry.name}`} onClick={() => removeCharacter(entry.id)}>×</button></span>) : (groups.find(([id]) => id === group)?.[2] ?? MASCOT_CHARACTER_IDS).map((id) => <button key={id} aria-pressed={props.character === id} title={t.characterHints[id]} onClick={() => props.onCharacter(id)}>{t.characters[id]}</button>)}</div>
        {group === "custom" && <details className="custom-import"><summary>+ {zh ? "导入 PNG 角色" : "Import PNG character"}</summary><form onSubmit={(event) => void importCharacter(event)}>
          <label>{zh ? "角色名称" : "Character name"}<input aria-label={zh ? "角色名称" : "Character name"} required maxLength={40} placeholder={zh ? "我家橘猫 / 卡皮巴拉" : "My orange cat / Capybara"} value={characterName} onChange={(event) => setCharacterName(event.target.value)} /></label>
          {(["idleImage", "codingImage", "codingAltImage", "alertImage"] as const).map((key, i) => <label key={key}>{(zh ? ["待机图 (PNG)", "敲键盘图（可选）", "敲键盘备用图（可选）", "提醒图（可选）"] : ["Idle image (PNG)", "Coding image (optional)", "Alternate coding image (optional)", "Alert image (optional)"])[i]}<input aria-label={key} type="file" accept="image/png,image/webp,image/gif,image/jpeg" required={i === 0} onChange={(event) => { const file = event.target.files?.[0]; setUploads((current) => ({ ...current, [key]: file })); }} /></label>)}
          <p>{zh ? "自动缩小至 256 × 256 PNG · 最多 8 个角色" : "Resized to 256 × 256 PNG · Up to 8 characters"}</p>
          <button type="submit" disabled={importing || customCharacters.length >= MAX_CUSTOM_CHARACTERS}>{importing ? (zh ? "导入中…" : "Importing…") : (zh ? "保存并启用" : "Save & activate")}</button>
        </form></details>}
        {group === "custom" && <><label className="skin-pack-import">{zh ? "导入皮肤包 (.bosscat.json)" : "Import skin pack (.bosscat.json)"}<input type="file" accept=".json,application/json" disabled={importing || customCharacters.length >= MAX_CUSTOM_CHARACTERS} aria-label={zh ? "导入皮肤包" : "Import skin pack"} onChange={(event) => void importPack(event.currentTarget)} /></label>{importError && <p role="alert">{importError}</p>}</>}
        <div className="palette-dots" role="group" aria-label={t.palette}>{SKIN_IDS.map((id) => <button className="palette-dot" key={id} aria-label={characterPalettes(props.character, props.language)[id]} title={characterPalettes(props.character, props.language)[id]} aria-pressed={props.skin === id} style={{ background: getCharacterSkin(props.character, id).fur }} onClick={() => props.onSkin(id)} />)}</div>
      </div>
    </section>}
    {tab === "layout" && <section className="settings-section">
      <div className="setting-row"><label htmlFor="pet-scale">{zh ? "尺寸" : "Size"}</label><output htmlFor="pet-scale">{Math.round(props.scale * 100)}%</output></div>
      <div className="size-presets">{[[0.55, zh ? "迷你" : "Mini"], [0.75, zh ? "小" : "Small"], [1, zh ? "中" : "Medium"], [1.3, zh ? "大" : "Large"]].map(([scale, label]) => <button key={scale} aria-pressed={Math.abs(props.scale - Number(scale)) < 0.005} onClick={() => props.onScale(Number(scale))}>{label} <span>{Math.round(Number(scale) * 100)}%</span></button>)}</div>
      <input id="pet-scale" className="scale-slider" aria-label={zh ? "尺寸" : "Size"} type="range" min="35" max="160" value={Math.round(props.scale * 100)} onPointerDown={props.onScaleDragStart} onPointerUp={props.onScaleDragEnd} onPointerCancel={props.onScaleDragEnd} onLostPointerCapture={props.onScaleDragEnd} onMouseUp={props.onScaleDragEnd} onBlur={props.onScaleDragEnd} onChange={(event) => props.onScale(Number(event.target.value) / 100)} />
      <div className="setting-row"><label htmlFor="pet-opacity">{t.opacity}</label><output htmlFor="pet-opacity">{Math.round((props.opacity ?? 1) * 100)}%</output></div>
      <input id="pet-opacity" className="scale-slider" aria-label={t.opacity} type="range" min="30" max="100" value={Math.round((props.opacity ?? 1) * 100)} onChange={(event) => props.onOpacity?.(Number(event.target.value) / 100)} />
      <div className="layout-options">
        <div><label>{t.layoutRows}</label><div className="layout-row-pills" role="group" aria-label={t.layoutRows}>{LAYOUT_ROW_MODES.map((mode) => <button key={mode} aria-pressed={(props.layoutRows ?? "single") === mode} onClick={() => props.onLayoutRows?.(mode)}>{t.rowModes[mode]}</button>)}</div></div>
        <div><label>{t.maxCats}</label><div className="max-cats-pills" role="group" aria-label={t.maxCats}>{MAX_CATS_OPTIONS.map((count) => <button key={count} aria-pressed={(props.maxCats ?? MAX_DESK_CATS) === count} onClick={() => props.onMaxCats?.(count)}>{count}{zh ? " 只" : ""}</button>)}</div></div>
      </div>
      <button type="button" className="flip-switch" role="switch" aria-checked={props.flip ?? false} onClick={props.onFlip}>{t.flip}<span aria-hidden="true">{props.flip ? "●" : "○"}</span></button>
      <button type="button" className="hover-fade-switch" role="switch" aria-checked={props.hoverFade ?? false} title={t.hoverFadeTitle} onClick={() => props.onHoverFade?.(!props.hoverFade)}>{t.hoverFade}<span aria-hidden="true">{props.hoverFade ? "●" : "○"}</span></button>
      <button type="button" className="desk-decor-switch" role="switch" aria-checked={props.deskDecor ?? true} onClick={() => props.onDeskDecor?.(!(props.deskDecor ?? true))}>{t.deskDecor}<span aria-hidden="true">{props.deskDecor ?? true ? "●" : "○"}</span></button>
      <div className="decor-milestones" role="group" aria-label={t.decorMilestones}>{([["sprout", "🌱"], ["dualMonitor", "🖥️"], ["goldKeyboard", "⌨️"], ["luckyCat", "🐾"], ["nightShift", "🌙"]] as const).map(([key, icon]) => <span key={key} className={decor[key] ? "is-unlocked" : "is-locked"} title={`${decor[key] ? t.decorUnlocked : t.decorLocked}: ${t.decorRequirements[key]}`} aria-label={`${decor[key] ? t.decorUnlocked : t.decorLocked}: ${t.decorRequirements[key]}`}>{icon}</span>)}</div>
      <div className="setting-choice-card"><span>{t.deskTheme}</span><div className="desk-theme-pills" role="group" aria-label={t.deskTheme}>{DESK_THEME_IDS.map((id) => <button type="button" key={id} data-theme={id} aria-pressed={(props.deskTheme ?? "cyber-neon") === id} onClick={() => props.onDeskTheme?.(id)}>{t.deskThemes[id]}</button>)}</div></div>
      <div className="dock-control"><label>{zh ? "停靠位置" : "Dock"}</label><div className="dock-pills" role="group" aria-label={zh ? "停靠位置" : "Dock"}>{DOCK_MODES.map((mode, i) => <button key={mode} aria-pressed={(props.dock ?? "free") === mode} onClick={() => props.onDock?.(mode)}>{(zh ? ["自由", "贴底", "贴顶", "贴左", "贴右"] : ["Free", "Bottom", "Top", "Left", "Right"])[i]}</button>)}</div></div>
      <div className="pomodoro-controls" role="group" aria-label={t.pomodoro}><span>☕ {t.pomodoro}</span><div>{props.pomodoro?.running ? <><output>☕ {props.pomodoro.formatted}</output><button type="button" onClick={props.pomodoro.togglePause}>{props.pomodoro.paused ? t.resume : t.pause}</button><button type="button" onClick={props.pomodoro.reset}>{t.pomodoroReset}</button></> : POMODORO_PRESETS.map((minutes) => <button type="button" key={minutes} onClick={() => props.pomodoro?.start(minutes)}>{minutes}m</button>)}</div></div>
    </section>}
    {tab === "ais" && <section className="settings-section">
      <h3>{zh ? "已识别的 AI" : "Recognized AIs"} ({agents.length})</h3>
      <div className="ai-filter-switches">
        <button className="merge-agent-switch" role="switch" aria-checked={Boolean(props.mergeSameAgent)} title={t.mergeSameAgentTitle} onClick={() => props.onMergeSameAgent?.(!props.mergeSameAgent)}>{t.mergeSameAgent}<span aria-hidden="true">{props.mergeSameAgent ? "●" : "○"}</span></button>
        <button className="active-only-switch" role="switch" aria-checked={Boolean(props.activeOnly)} title={t.activeOnlyTitle} onClick={() => props.onActiveOnly?.(!props.activeOnly)}>{t.activeOnly}<span aria-hidden="true">{props.activeOnly ? "●" : "○"}</span></button>
        <button className="include-chat-switch" role="switch" aria-checked={props.includeChatApps ?? false} title={t.includeChatAppsTitle} onClick={() => props.onIncludeChatApps?.(!props.includeChatApps)}>{t.includeChatApps}<span aria-hidden="true">{props.includeChatApps ? "●" : "○"}</span></button>
      </div>
        <div className="provider-cast">{agents.map((agent) => {
          const slots = slotOptions.filter((slot) => Object.hasOwn(agent.slots ?? {}, String(slot)) || (props.onlineAgentCounts?.[agent.key] ?? 0) >= slot);
          const nextSlot = slotOptions.find((slot) => !Object.hasOwn(agent.slots ?? {}, String(slot)));
          return <div className={`recognized-agent${agent.hidden ? " is-hidden" : ""}`} key={agent.key}>
          <div className="agent-card-header">
            <span className="recognized-name">{online.has(agent.key) && <span className="online-dot" aria-label={zh ? "在线" : "Online"} />}{agent.name}</span>
            <div className="agent-card-actions">
              {!props.mergeSameAgent && nextSlot && <button className="add-agent-slot" aria-label={t.addAgentSlot.replace("{name}", `${agent.name} ${nextSlot}`)} onClick={() => props.onKnownAgents(setSlotAppearance(props.knownAgents, agent, nextSlot, {}))}>{t.addAgentSlotButton}</button>}
              <button className="agent-visibility" aria-pressed={Boolean(agent.hidden)} aria-label={`${agent.hidden ? t.restoreAI : t.hideAI} ${agent.name}`} title={agent.hidden ? t.restoreAITitle : t.hideAITitle} onClick={() => props.onToggleHidden(agent.key)}>{agent.hidden ? t.hiddenAI : <svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M1.5 8s2.3-4.5 6.5-4.5S14.5 8 14.5 8s-2.3 4.5-6.5 4.5S1.5 8 1.5 8Z" /><circle cx="8" cy="8" r="1.8" /></svg>}</button>
              {!online.has(agent.key) && <button className="forget-agent" aria-label={zh ? `忘记 ${agent.name}` : `Forget ${agent.name}`} onClick={() => { const next = { ...props.knownAgents }; delete next[agent.key]; props.onKnownAgents(next); }}>×</button>}
            </div>
          </div>
          <div className="recognized-controls">
            <div className="recognized-appearance"><select aria-label={agent.name} value={agent.character} onChange={(event) => props.onKnownAgents({ ...props.knownAgents, [agent.key]: { ...agent, character: event.target.value as CharacterId } })}>{groups.map(([key, label, ids]) => <optgroup key={key} label={label}>{ids.map((id) => <option key={id} value={id}>{t.characters[id]}</option>)}</optgroup>)}{customCharacters.length > 0 && <optgroup label="自定义 / Custom">{customCharacters.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</optgroup>}</select></div>
            <span className="agent-palettes" role="group" aria-label={`${agent.name} ${t.palette}`}>{SKIN_IDS.map((id) => <button key={id} aria-label={`${agent.name}: ${characterPalettes(agent.character, props.language)[id]}`} aria-pressed={(agent.skin ?? props.defaultSkin ?? props.skin) === id} style={{ background: getCharacterSkin(agent.character, id).fur }} onClick={() => props.onKnownAgents({ ...props.knownAgents, [agent.key]: { ...agent, skin: id } })} />)}</span>
          </div>
          {!props.mergeSameAgent && slots.length > 0 && <div className="agent-slot-rows">
            {slots.map((slot) => {
              const appearance = getSlotAppearance(props.knownAgents, agent.key, slot);
              const name = `${agent.name} ${slot}`;
              const saved = Object.hasOwn(agent.slots ?? {}, String(slot));
              return <div className="agent-slot-row" key={slot}>
                <span className="recognized-name" title={name}>#{slot}</span>
                <div className="recognized-appearance"><select aria-label={name} value={appearance.character} onChange={(event) => props.onKnownAgents(setSlotAppearance(props.knownAgents, agent, slot, { character: event.target.value as CharacterId }))}>{groups.map(([key, label, ids]) => <optgroup key={key} label={label}>{ids.map((id) => <option key={id} value={id}>{t.characters[id]}</option>)}</optgroup>)}{customCharacters.length > 0 && <optgroup label="自定义 / Custom">{customCharacters.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</optgroup>}</select></div>
                <span className="agent-palettes" role="group" aria-label={`${name} ${t.palette}`}>{SKIN_IDS.map((id) => <button key={id} aria-label={`${name}: ${characterPalettes(appearance.character, props.language)[id]}`} aria-pressed={(appearance.skin ?? props.defaultSkin ?? props.skin) === id} style={{ background: getCharacterSkin(appearance.character, id).fur }} onClick={() => props.onKnownAgents(setSlotAppearance(props.knownAgents, agent, slot, { skin: id }))} />)}</span>
                {saved && <button className="remove-agent-slot" aria-label={t.removeAgentSlot.replace("{name}", name)} title={t.removeAgentSlot.replace("{name}", name)} onClick={() => props.onKnownAgents(removeSlotAppearance(props.knownAgents, agent.key, slot))}>×</button>}
              </div>;
            })}
          </div>}
        </div>;
        })}</div>
        <form className="add-agent" onSubmit={(event) => { event.preventDefault(); if (!newAgent.trim() || !/[a-z0-9_-]/i.test(newAgent)) return; props.onKnownAgents(mergeKnownAgents(props.knownAgents, [{ key: normalizeProvider(newAgent), name: newAgent }])); setNewAgent(""); }}>
          <input aria-label={zh ? "添加 AI" : "Add AI"} placeholder="WorkBuddy / DSH" maxLength={96} value={newAgent} onChange={(event) => setNewAgent(event.target.value)} /><button type="submit" aria-label={zh ? "添加 AI" : "Add AI"}>+</button>
        </form>
    </section>}
    {tab === "prefs" && <section className="settings-section">
      <div className="preference-buttons">
        <button role="switch" aria-checked={props.sound} title={props.sound ? t.mute : t.unmute} onClick={props.onSound}>{t.sound}<span aria-hidden="true">{props.sound ? "●" : "○"}</span></button>
        <button role="switch" aria-checked={props.pinned} title={t.pinTitle} disabled={props.windowBusy} onClick={props.onPin}>{t.pin}<span aria-hidden="true">{props.pinned ? "●" : "○"}</span></button>
        <button role="switch" aria-checked={props.banterEnabled ?? true} title={t.banterTitle} onClick={props.onBanter}>{t.banter}<span aria-hidden="true">{props.banterEnabled ?? true ? "●" : "○"}</span></button>
        <button role="switch" aria-checked={props.followKeyboard ?? true} title={t.followKeyboardTitle} onClick={props.onFollowKeyboard}>{t.followKeyboard}<span aria-hidden="true">{props.followKeyboard ?? true ? "●" : "○"}</span></button>
        <button role="switch" aria-checked={props.autostart ?? false} title={t.autostartTitle} disabled={props.windowBusy} onClick={props.onAutostart}>{t.autostart}<span aria-hidden="true">{props.autostart ? "●" : "○"}</span></button>
        <button role="switch" aria-checked={props.ghostMode ?? false} title={t.ghostModeTitle} disabled={props.windowBusy} onClick={props.onGhostMode}>{t.ghostMode}<span aria-hidden="true">{props.ghostMode ? "●" : "○"}</span></button>
        {([
          [t.quotaHud, t.quotaHudTitle, props.quotaHud ?? true, props.onQuotaHud],
          [t.globalHotkeys, t.globalHotkeysTitle, props.globalHotkeys ?? true, props.onGlobalHotkeys],
          [t.notifications, t.notificationsTitle, props.notificationsEnabled ?? true, props.onNotificationsEnabled],
          [t.trayStatus, t.trayStatusTitle, props.trayStatus ?? true, props.onTrayStatus],
          [t.autoCheckUpdate, t.autoCheckUpdateTitle, props.autoCheckUpdate ?? true, props.onAutoCheckUpdate],
        ] as const).map(([label, title, enabled, onClick]) => <button type="button" key={label} role="switch" aria-checked={enabled} title={title} onClick={onClick}>{label}<span aria-hidden="true">{enabled ? "●" : "○"}</span></button>)}
        <button onClick={props.onLanguage} aria-label={t.language}>中 / EN</button>
        <button disabled={props.windowBusy} onClick={props.onReset}>{t.reset}</button>
      </div>
      <div className="audio-preferences setting-choice-card">
        <span>{t.soundProfile}</span><div className="segmented-pills" role="group" aria-label={t.soundProfile}>{SOUND_PROFILES.map((id) => <button type="button" key={id} aria-pressed={(props.soundProfile ?? "thocky") === id} onClick={() => props.onSoundProfile?.(id)}>{t.soundProfiles[id]}</button>)}</div>
        <span>{t.ambientMode}</span><div className="segmented-pills" role="group" aria-label={t.ambientMode}>{AMBIENT_MODES.map((id) => <button type="button" key={id} aria-pressed={(props.ambientMode ?? "off") === id} onClick={() => props.onAmbientMode?.(id)}>{t.ambientModes[id]}</button>)}</div>
      </div>
      <button type="button" className="auto-dnd-switch" role="switch" aria-checked={props.autoDnd ?? true} onClick={() => props.onAutoDnd?.(!(props.autoDnd ?? true))}>{t.autoDnd}<span aria-hidden="true">{props.autoDnd ?? true ? "●" : "○"}</span></button>
      <div className="setting-choice-card"><span>{t.dailyBudget}</span><div className="segmented-pills" role="group" aria-label={t.dailyBudget}>{DAILY_BUDGET_OPTIONS.map((budget) => <button type="button" key={budget} aria-pressed={(props.dailyBudgetUsd ?? 0) === budget} onClick={() => props.onDailyBudget?.(budget)}>{budget ? `$${budget}` : t.budgetOff}</button>)}</div></div>
      {props.onFocusUrgent && <button type="button" className="focus-urgent-button" title="⌥/Alt+Shift+N" onClick={props.onFocusUrgent}>↗ {t.focusUrgent}</button>}
      <details className="connect-panel"><summary>{zh ? "连接更多 AI (Hooks)" : "Connect more AIs (Hooks)"}</summary><p>{t.privacy}</p>
        {props.liveError && <p role="status">{props.liveError}</p>}
        {props.hookInfo?.running ? <>
          <code>{props.hookInfo.eventUrl}</code>
          <div className="connect-actions">
            <button type="button" className="hook-auto-config" title={hookInstalling ? t.hookConfiguring : undefined} disabled={hookInstalling} aria-busy={hookInstalling} onClick={() => void installHooks("install_claude_hooks")}>{t.autoConfigureClaude}</button>
            <button type="button" className="hook-auto-config" title={hookInstalling ? t.hookConfiguring : undefined} disabled={hookInstalling} aria-busy={hookInstalling} onClick={() => void installHooks("install_codex_notify")}>{t.autoConfigureCodex}</button>
            <button onClick={() => void copy(props.hookInfo!.claudeHookSnippet, t.copyClaude)}>{t.copyClaude}</button>
            {props.hookInfo.codexNotifySnippet?.trim() && <button onClick={() => void copy(props.hookInfo!.codexNotifySnippet!, t.copyCodexNotify)}>{t.copyCodexNotify}</button>}
            <button onClick={() => void copy(props.hookInfo!.powershellTestCommand, t.copyPowerShell)}>{t.copyPowerShell}</button>
            <button onClick={() => void copy(props.hookInfo!.curlTestCommand, t.copyCurl)}>{t.copyCurl}</button>
          </div><p>{t.hookHelp}</p><details><summary>{t.viewCommands}</summary><pre>{[props.hookInfo.claudeHookSnippet, props.hookInfo.codexNotifySnippet?.trim() ? props.hookInfo.codexNotifySnippet : undefined, props.hookInfo.powershellTestCommand, props.hookInfo.curlTestCommand].filter(Boolean).join("\n\n")}</pre></details>
        </> : <p>{props.hookInfo ? t.serverUnavailable : t.openDesktop}</p>}
      </details>
    </section>}
    </div>
    <footer className="settings-footer">
      <button type="button" className="github-star-button" onClick={() => void starGithub()}>⭐ {t.starOnGithub}</button>
      <div className="author-contact">
        <span>{`${zh ? "原创" : "Original by"} @${attribution.authorName} · QQ: ${attribution.authorQq} · ${attribution.license.replace(/-only$/, "")}`}</span>
        <button type="button" onClick={() => void copy(attribution.authorQq, `QQ ${attribution.authorQq}`)}>{zh ? "复制 QQ" : "Copy QQ"}</button>
      </div>
    </footer>
  </aside>;
}
