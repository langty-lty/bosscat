import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { soundEngine } from "./audio/soundEngine";
import { SKIN_IDS } from "./cat/skins";
import { getInitialCharacter, persistCharacter } from "./cat/characters";
import { CatStage } from "./components/CatStage";
import { DemoConsole } from "./components/DemoConsole";
import { BossReportModal } from "./components/BossReportModal";
import { createCat, getPreset, getReelFrame, type DemoCat, type PresetId } from "./demo/scenarios";
import { CHARACTER_IDS, clampIntensity, PROVIDERS, type AgentSession, type CatSkinId, type CharacterId } from "./types/agent";
import { useLiveSessions } from "./hooks/useLiveSessions";
import { liveCats } from "./hooks/liveCats";
import { getInitialLanguage, persistLanguage, translations } from "./i18n";

const isTauri = () => "__TAURI_INTERNALS__" in window;

export default function App() {
  const [language, setLanguage] = useState(getInitialLanguage);
  const t = translations[language];
  useEffect(() => { document.documentElement.lang = language; persistLanguage(language); }, [language]);
  const [character, setCharacter] = useState(getInitialCharacter);
  useEffect(() => persistCharacter(character), [character]);
  const [demoCats, setCats] = useState<DemoCat[]>(() => [createCat("cat-1", "codex", "idle", 0.5, character)]);
  const [mode, setMode] = useState<"live" | "demo">(() => isTauri() ? "live" : "demo");
  const live = useLiveSessions();
  const [liveSkins, setLiveSkins] = useState<Record<string, CatSkinId>>({});
  const [liveCharacters, setLiveCharacters] = useState<Record<string, CharacterId>>({});
  const cats = mode === "live" ? liveCats(live.sessions, live.info?.port, language, character, liveCharacters).map((cat) => ({ ...cat, skin: liveSkins[cat.session.id] ?? cat.skin })) : demoCats;
  const [activeId, setActiveId] = useState("cat-1");
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);
  const [windowBusy, setWindowBusy] = useState(false);
  const [sound, setSound] = useState(false);
  const [reel, setReel] = useState(false);
  const [reelInfo, setReelInfo] = useState({ progress: 0, cue: "" });
  const [toast, setToast] = useState("");
  const nextId = useRef(2);
  const app = useRef<HTMLElement>(null);
  const previousStates = useRef(new Map<string, AgentSession["state"]>());
  const notify = useCallback((message: string) => setToast(message), []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const next = new Map<string, AgentSession["state"]>();
    for (const { session } of cats) {
      if (previousStates.current.get(session.id) !== session.state) soundEngine.enter(session.state);
      next.set(session.id, session.state);
    }
    previousStates.current = next;
  }, [cats]);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    const unlisteners: (() => void)[] = [];
    void listen("open-demo-console", () => { setReportOpen(false); setConsoleOpen(true); })
      .then((cleanup) => { if (disposed) cleanup(); else unlisteners.push(cleanup); })
      .catch((error: unknown) => notify(`${t.trayFailed}: ${String(error)}`));
    void listen("open-boss-report", () => { setConsoleOpen(false); setReportOpen(true); })
      .then((cleanup) => { if (disposed) cleanup(); else unlisteners.push(cleanup); })
      .catch((error: unknown) => notify(`${t.trayFailed}: ${String(error)}`));
    return () => { disposed = true; unlisteners.forEach((cleanup) => cleanup()); };
  }, [notify, t]);

  useEffect(() => {
    if (!isTauri()) return;
    let timer = 0;
    const resize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const stage = app.current?.querySelector<HTMLElement>(".desk-shell");
        const drawer = app.current?.querySelector<HTMLElement>(".demo-console, .boss-report");
        const contentHeight = Math.ceil((stage?.offsetHeight ?? 341) + (drawer ? drawer.offsetHeight + 12 : 0) + 32);
        const width = Math.min(Math.max(reportOpen ? 860 : consoleOpen ? 690 : 460, cats.length * 300 + 40), Math.max(320, window.screen.availWidth - 32));
        const height = Math.min(contentHeight, Math.max(360, window.screen.availHeight - 32));
        void invoke("set_window_size", { width, height })
          .catch((error: unknown) => notify(`${t.resizeFailed}: ${String(error)}`));
      }, 80);
    };
    const observer = new ResizeObserver(resize);
    app.current?.querySelectorAll(".desk-shell, .demo-console, .boss-report").forEach((element) => observer.observe(element));
    resize();
    return () => { observer.disconnect(); window.clearTimeout(timer); };
  }, [cats.length, consoleOpen, reportOpen, notify, t]);

  useEffect(() => {
    if (!reel) return;
    const started = performance.now();
    let lastCue = -1;
    const tick = () => {
      const frame = getReelFrame(performance.now() - started, language);
      if (frame.cue.at !== lastCue) { setCats(frame.cats); setActiveId("cat-1"); lastCue = frame.cue.at; }
      setReelInfo({ progress: frame.position, cue: frame.cue.label });
    };
    tick();
    const timer = window.setInterval(tick, 50);
    return () => window.clearInterval(timer);
  }, [reel, language]);

  function updateActive(patch: Partial<AgentSession>) {
    setMode("demo");
    setReel(false);
    setCats(cats.map((cat) => cat.session.id === active.session.id ? { ...cat, session: { ...cat.session, ...patch, intensity: clampIntensity(patch.intensity ?? cat.session.intensity), updatedAt: Date.now() } } : cat));
  }

  function updateSkin(skin: CatSkinId) {
    if (mode === "live") { setLiveSkins((current) => ({ ...current, [active.session.id]: skin })); return; }
    setReel(false);
    setCats(cats.map((cat) => cat.session.id === active.session.id ? { ...cat, skin } : cat));
  }

  function updateCharacter(character: CharacterId) {
    setCharacter(character);
    setReel(false);
    if (mode === "live") {
      // Freeze existing assignments before changing the default for future sessions.
      setLiveCharacters((current) => ({ ...current, ...Object.fromEntries(cats.map((cat) => [cat.session.id, cat.session.id === active.session.id ? character : cat.character])) }));
      return;
    }
    setCats(cats.map((cat) => cat.session.id === active.session.id ? { ...cat, character } : cat));
  }

  function preset(id: PresetId) { setMode("demo"); setReel(false); setCats(getPreset(id)); setActiveId("cat-1"); }

  async function focusSession(session: AgentSession) {
    if (!isTauri()) { notify(t.focusDesktop); return; }
    if (mode !== "live" || session.id === "bosscat-idle") { notify(t.focusLive); return; }
    try { notify(`${t.focused}: ${await invoke<string>("focus_session_window", { sessionId: session.id })}`); }
    catch (error) { notify(`${t.focusFailed}: ${String(error)}`); }
  }

  async function toggleSound() {
    try { await soundEngine.setEnabled(!sound); setSound(!sound); }
    catch (error) { notify(`${t.soundFailed}: ${String(error)}`); }
  }

  async function windowAction(command: "set_always_on_top" | "reset_window_position") {
    if (!isTauri()) { notify(t.controlsDesktop); return; }
    setWindowBusy(true);
    try {
      await invoke(command, command === "set_always_on_top" ? { enabled: !alwaysOnTop } : undefined);
      if (command === "set_always_on_top") setAlwaysOnTop(!alwaysOnTop);
      else notify(t.backAtDesk);
    } catch (error) { notify(`${t.windowFailed}: ${String(error)}`); }
    finally { setWindowBusy(false); }
  }

  const active = cats.find((cat) => cat.session.id === activeId) || cats[0];
  return <main ref={app} className={`boss-app${consoleOpen || reportOpen ? " console-open" : ""}`}>
    <div className="desk-shell">
      <nav className="mini-toolbar" aria-label={t.controls}>
        <span className="drag-grip" data-tauri-drag-region title={t.drag}><span data-tauri-drag-region>⠿</span> BossCat</span>
        <button aria-pressed={consoleOpen} onClick={() => { setReportOpen(false); setConsoleOpen(!consoleOpen); }} title={t.directorTitle}>{t.director}</button>
        <button aria-pressed={reportOpen} onClick={() => { setConsoleOpen(false); setReportOpen(!reportOpen); }} title={t.reportTitle}>{t.report}</button>
        <button className={`mode-badge ${mode}`} aria-pressed={mode === "live"} onClick={() => { setReel(false); setMode(mode === "live" ? "demo" : "live"); }} title={t.switchMode}>{mode === "live" ? <><i />{t.live} {live.sessions.length}</> : t.demo}</button>
        <button onClick={() => updateSkin(SKIN_IDS[(SKIN_IDS.indexOf(active.skin) + 1) % SKIN_IDS.length])} title={t.cycleFur}>{t.fur}</button>
        <button onClick={() => updateCharacter(CHARACTER_IDS[(CHARACTER_IDS.indexOf(active.character) + 1) % CHARACTER_IDS.length])} title={`${t.cycleCharacter}: ${t.characters[active.character]}`}>{t.cast}</button>
        <button aria-label={sound ? t.mute : t.unmute} aria-pressed={sound} onClick={() => void toggleSound()}>{sound ? "♫" : "♪"}</button>
        <button disabled={windowBusy} aria-pressed={alwaysOnTop} onClick={() => void windowAction("set_always_on_top")} title={t.pinTitle}>{t.pin}</button>
        <button disabled={windowBusy} onClick={() => void windowAction("reset_window_position")} title={t.reset}>{t.reset}</button>
        <button onClick={() => setLanguage(language === "zh-CN" ? "en" : "zh-CN")} title={t.language} aria-label={t.language}>中/EN</button>
      </nav>
      <CatStage language={language} live={mode === "live"} cats={cats} activeId={active.session.id} onSelect={setActiveId} onFocusSession={(session) => void focusSession(session)} />
    </div>
    {consoleOpen && <DemoConsole language={language} cats={cats} activeId={active.session.id} mode={mode} hookInfo={live.info} liveError={live.error} onNotify={notify} reel={reel} progress={reelInfo.progress} cue={reelInfo.cue} sound={sound} onSelect={setActiveId} onPreset={preset} onReel={() => { setMode("demo"); setReel(!reel); }} onUpdate={updateActive} onSkin={updateSkin} onCharacter={updateCharacter} onSound={() => void toggleSound()} onClose={() => setConsoleOpen(false)}
      onAdd={() => { setMode("demo"); setReel(false); if (cats.length >= 4) return; const cat = createCat(`added-${nextId.current++}`, PROVIDERS[cats.length], "idle", 0.5, CHARACTER_IDS[(CHARACTER_IDS.indexOf(character) + cats.length) % CHARACTER_IDS.length]); setCats([...cats, cat]); setActiveId(cat.session.id); }}
      onRemove={() => { setMode("demo"); setReel(false); if (cats.length <= 1) return; const remaining = cats.filter((cat) => cat.session.id !== active.session.id); setCats(remaining); setActiveId(remaining[0].session.id); }} />}
    {reportOpen && <BossReportModal language={language} skin={active.skin} character={active.character} demo={mode === "demo"} onSkin={updateSkin} onClose={() => setReportOpen(false)} onNotify={notify} />}
    {toast && <div className="toast" role="status">{toast}</div>}
  </main>;
}
