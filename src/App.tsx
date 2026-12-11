import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { currentMonitor, getCurrentWindow } from "@tauri-apps/api/window";
import { soundEngine } from "./audio/soundEngine";
import { getInitialCharacter, persistCharacter } from "./cat/characters";
import { pickBanterLine, pickPetLine, type CatReaction } from "./cat/banter";
import { clampIntensity } from "./types/agent";
import { CatStage } from "./components/CatStage";
import { SettingsPanel } from "./components/SettingsPanel";
import { BossReportModal } from "./components/BossReportModal";
import { getReelFrame, REEL_DURATION, type DemoCat } from "./demo/scenarios";
import type { AgentSession, CatSkinId, CharacterId, DockMode, DetectedAgent } from "./types/agent";
import { useLiveSessions } from "./hooks/useLiveSessions";
import { useInteractiveRegions } from "./hooks/useInteractiveRegions";
import { liveCats } from "./hooks/liveCats";
import { getInitialLanguage, persistLanguage, translations } from "./i18n";
import { clampScale, compactWindowSize, deskCanvasSize, getInitialDock, persistDock, getInitialPalette, getInitialKnownAgents, getInitialScale, persistPalette, persistKnownAgents, persistScale, screenFitScale, getAgentKey, isAgentHidden, mergeKnownAgents, sessionAgent, setAgentHidden } from "./preferences";
import { getInitialBanterEnabled, persistBanterEnabled, getInitialFollowKeyboard, persistFollowKeyboard } from "./preferences";

export default function App() {
  const [language, setLanguage] = useState(getInitialLanguage);
  const t = translations[language];
  const [character, setCharacter] = useState(getInitialCharacter);
  const [skin, setSkin] = useState(getInitialPalette);
  const [scale, setScale] = useState(getInitialScale);
  const [dock, setDock] = useState(getInitialDock);
  const [banterEnabled, setBanterEnabled] = useState(getInitialBanterEnabled);
  const [followKeyboard, setFollowKeyboard] = useState(getInitialFollowKeyboard);
  const [lastUserTyping, setLastUserTyping] = useState<{ intensity: number; at: number } | null>(null);
  const [autostart, setAutostart] = useState(false);
  const [ghostMode, setGhostMode] = useState(false);
  const desktopChanges = useRef({ autostart: 0, ghostMode: 0 });
  const [reactions, setReactions] = useState<Record<string, CatReaction>>({});
  const reactionsRef = useRef(reactions);
  reactionsRef.current = reactions;
  const lastBanter = useRef(new Map<string, { state: string; at: number }>());
  const [workAreaHeight, setWorkAreaHeight] = useState(Infinity);
  const ignoreMoveUntil = useRef(0);
  const lastSentDock = useRef<DockMode>("free");
  const [workAreaWidth, setWorkAreaWidth] = useState(Infinity);
  const [scaleDragging, setScaleDragging] = useState(false);
  const scaleDragTimer = useRef(0);
  const endScaleDrag = useCallback(() => { window.clearTimeout(scaleDragTimer.current); setScaleDragging(false); }, []);
  const startScaleDrag = useCallback(() => {
    window.clearTimeout(scaleDragTimer.current);
    setScaleDragging(true);
    scaleDragTimer.current = window.setTimeout(endScaleDrag, 400);
  }, [endScaleDrag]);
  const [wheelScaling, setWheelScaling] = useState(false);
  const lastSentSize = useRef<{ width: number; height: number } | null>(null);
  const [knownAgents, setKnownAgents] = useState(getInitialKnownAgents);
  useEffect(() => { document.documentElement.lang = language; persistLanguage(language); }, [language]);
  useEffect(() => persistCharacter(character), [character]);
  useEffect(() => persistPalette(skin), [skin]);
  useEffect(() => persistScale(scale), [scale]);
  useEffect(() => persistDock(dock), [dock]);
  useEffect(() => persistBanterEnabled(banterEnabled), [banterEnabled]);
  useEffect(() => persistFollowKeyboard(followKeyboard), [followKeyboard]);
  useEffect(() => persistKnownAgents(knownAgents), [knownAgents]);
  const live = useLiveSessions();
  useEffect(() => { setKnownAgents((current) => mergeKnownAgents(current, live.sessions.map(sessionAgent))); }, [live.sessions]);
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    void invoke<DetectedAgent[]>("get_detected_agents").then((agents) => {
      if (!disposed) setKnownAgents((current) => mergeKnownAgents(current, agents));
    }).catch(() => { /* Live discovery still works if installed-tool discovery is unavailable. */ });
    return () => { disposed = true; };
  }, []);
  const [reel, setReel] = useState(false);
  const [demoCats, setDemoCats] = useState<DemoCat[]>([]);
  const cats = reel && demoCats.length ? demoCats : liveCats(live.sessions, live.info?.port, language, character, knownAgents).map((cat) => {
    const key = getAgentKey(cat.session);
    const savedSkin = Object.hasOwn(knownAgents, key) ? knownAgents[key].skin : undefined;
    return { ...cat, skin: savedSkin ?? skin };
  });
  const [activeId, setActiveId] = useState("bosscat-idle");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const sideDock = dock === "left" || dock === "right";
  // Leave a usable scrolling drawer when a large pet nearly fills a short monitor.
  const panelSpace = (settingsOpen || reportOpen) && !sideDock ? Math.min(180, workAreaHeight / 2) + 12 : 0;
  const renderedScale = screenFitScale(scale, cats.length, workAreaWidth, workAreaHeight - panelSpace, dock);
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);
  const [windowBusy, setWindowBusy] = useState(false);
  const [sound, setSound] = useState(false);
  const [toast, setToast] = useState("");
  const app = useRef<HTMLElement>(null);
  const desk = useRef<HTMLDivElement>(null);
  const previousStates = useRef(new Map<string, AgentSession["state"]>());
  const notify = useCallback((message: string) => setToast(message), []);
  const active = cats.find((cat) => cat.session.id === activeId) || cats[0];
  // Follow keys changes only the canvas input; live sessions and reports stay authoritative.
  const visualCats = !reel && followKeyboard && lastUserTyping && Date.now() - lastUserTyping.at < 1400
    ? cats.map((cat) => cat.session.state === "idle" ? { ...cat, session: { ...cat.session, state: "coding" as const, intensity: lastUserTyping.intensity } } : cat)
    : cats;
  const banterKey = JSON.stringify(cats.map(({ session, character }) => [session.id, session.state, character]));
  const waitingKey = JSON.stringify(cats.map(({ session }) => [session.id, session.state === "waiting"]));
  useInteractiveRegions(app, dock, [cats.length, renderedScale, settingsOpen, reportOpen, Boolean(toast), waitingKey]);

  useEffect(() => {
    if (!isTauri()) return;
    void invoke<void>("set_follow_keyboard", { enabled: followKeyboard }).catch((error: unknown) => notify(`${t.windowFailed}: ${String(error)}`));
  }, [followKeyboard, notify, t]);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    const cleanup = listen<{ intensity: number; timestamp: number }>("user-typing-pulse", ({ payload }) => {
      if (!disposed && Number.isFinite(payload.intensity) && Number.isFinite(payload.timestamp)) setLastUserTyping({ intensity: clampIntensity(payload.intensity), at: Date.now() });
    }).catch((error: unknown) => { if (!disposed) notify(`${t.trayFailed}: ${String(error)}`); });
    return () => { disposed = true; void cleanup.then((unlisten) => unlisten?.()); };
  }, [notify, t]);

  useEffect(() => {
    if (!lastUserTyping) return;
    const timer = window.setTimeout(() => setLastUserTyping(null), Math.max(0, lastUserTyping.at + 1400 - Date.now()));
    return () => window.clearTimeout(timer);
  }, [lastUserTyping]);

  const applyGhostMode = useCallback((enabled: boolean) => {
    setGhostMode(enabled);
    if (enabled) { setSettingsOpen(false); setReportOpen(false); notify(t.ghostModeOn); }
  }, [notify, t]);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    const versions = { ...desktopChanges.current };
    const cleanup = listen<boolean>("ghost-mode-changed", ({ payload }) => { if (!disposed) { desktopChanges.current.ghostMode++; applyGhostMode(payload); } })
      .catch((error: unknown) => { if (!disposed) notify(`${t.trayFailed}: ${String(error)}`); });
    void invoke<boolean>("get_autostart").then((enabled) => { if (!disposed && versions.autostart === desktopChanges.current.autostart) setAutostart(enabled === true); })
      .catch((error: unknown) => { if (!disposed) notify(`${t.windowFailed}: ${String(error)}`); });
    void invoke<boolean>("get_ghost_mode").then((enabled) => { if (!disposed && versions.ghostMode === desktopChanges.current.ghostMode) applyGhostMode(enabled === true); })
      .catch((error: unknown) => { if (!disposed) notify(`${t.windowFailed}: ${String(error)}`); });
    return () => { disposed = true; void cleanup.then((unlisten) => unlisten?.()); };
  }, [applyGhostMode, notify, t]);

  useEffect(() => {
    const ids = new Set(cats.map((cat) => cat.session.id));
    for (const id of lastBanter.current.keys()) if (!ids.has(id)) lastBanter.current.delete(id);
    setReactions((current) => Object.fromEntries(Object.entries(current).filter(([id, reaction]) => ids.has(id) && (banterEnabled || reaction.pet))));
    const speak = (periodic = false) => {
      const now = Date.now();
      const additions: Record<string, CatReaction> = {};
      for (const { session, character } of cats) {
        const key = `${character}:${session.state}`;
        const previous = lastBanter.current.get(session.id);
        lastBanter.current.set(session.id, { state: key, at: previous?.at ?? -Infinity });
        const reacting = reactionsRef.current[session.id];
        if (!banterEnabled || session.state === "waiting" || (reacting?.pet && reacting.until > now) || now - (previous?.at ?? -Infinity) < 8000) continue;
        if (!periodic && (previous?.state === key || !["coding", "error", "done"].includes(session.state))) continue;
        additions[session.id] = { text: pickBanterLine(character, session.state, language, Math.floor(now / 1000)), until: now + 4200 };
        lastBanter.current.set(session.id, { state: key, at: now });
      }
      if (Object.keys(additions).length) setReactions((current) => ({ ...current, ...additions }));
    };
    speak();
    if (!banterEnabled) return;
    const timer = window.setInterval(() => speak(true), 24000);
    return () => window.clearInterval(timer);
  }, [banterKey, banterEnabled, language]);

  useEffect(() => {
    const expiry = Math.min(...Object.values(reactions).map((reaction) => reaction.until));
    if (!Number.isFinite(expiry)) return;
    const timer = window.setTimeout(() => setReactions((current) => Object.fromEntries(Object.entries(current).filter(([, reaction]) => reaction.until > Date.now()))), Math.max(0, expiry - Date.now()));
    return () => window.clearTimeout(timer);
  }, [reactions]);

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
    const element = desk.current;
    let timer = 0;
    const resize = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      setWheelScaling(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setWheelScaling(false), 160);
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 280 : 1);
      setScale((current) => clampScale(current - delta * 0.001));
    };
    element?.addEventListener("wheel", resize, { passive: false });
    return () => { element?.removeEventListener("wheel", resize); window.clearTimeout(timer); };
  }, []);

  useEffect(() => {
    const events = ["pointerup", "mouseup", "pointercancel", "blur"];
    events.forEach((event) => window.addEventListener(event, endScaleDrag, true));
    return () => {
      events.forEach((event) => window.removeEventListener(event, endScaleDrag, true));
      window.clearTimeout(scaleDragTimer.current);
    };
  }, [endScaleDrag]);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    const unlisteners: (() => void)[] = [];
    const refreshMonitor = () => {
      void currentMonitor().then((monitor) => {
        if (!disposed && monitor) {
          setWorkAreaWidth(monitor.workArea.size.width / monitor.scaleFactor);
          setWorkAreaHeight(monitor.workArea.size.height / monitor.scaleFactor);
        }
      }).catch((error: unknown) => { if (!disposed) notify(`${t.resizeFailed}: ${String(error)}`); });
    };
    refreshMonitor();
    for (const [event, action] of [
      ["open-settings", () => { setReportOpen(false); setSettingsOpen(true); }],
      ["open-boss-report", () => { setSettingsOpen(false); setReportOpen(true); }],
      ["preview-reel", () => { setSettingsOpen(false); setReportOpen(false); setReel((current) => !current); }],
      ["tauri://move", refreshMonitor],
      ["tauri://scale-change", refreshMonitor],
    ] as const) {
      void listen(event, action).then((cleanup) => { if (disposed) cleanup(); else unlisteners.push(cleanup); })
        .catch((error: unknown) => notify(`${t.trayFailed}: ${String(error)}`));
    }
    return () => { disposed = true; unlisteners.forEach((cleanup) => cleanup()); };
  }, [notify, t]);

  const settleDockAfterDrag = useCallback(async () => {
    if (!isTauri() || reportOpen || scaleDragging || wheelScaling || Date.now() < ignoreMoveUntil.current) return;
    try {
      const edge = await invoke<DockMode>("detect_dock_edge");
      if (Date.now() < ignoreMoveUntil.current) return;
      if (edge !== dock) setDock(edge);
      else if (edge !== "free") {
        ignoreMoveUntil.current = Date.now() + 650;
        const size = lastSentSize.current ?? compactWindowSize(renderedScale, cats.length, dock);
        await invoke("snap_window_to_edge", { ...size, dock: edge });
      }
    } catch (error) { notify(`${t.windowFailed}: ${String(error)}`); }
  }, [dock, reportOpen, scaleDragging, wheelScaling, renderedScale, cats.length, notify, t]);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let timer = 0;
    const cleanup = listen("tauri://move", () => {
      window.clearTimeout(timer);
      if (!disposed) timer = window.setTimeout(() => void settleDockAfterDrag(), 180);
    }).catch((error: unknown) => { if (!disposed) notify(`${t.trayFailed}: ${String(error)}`); return () => {}; });
    return () => { disposed = true; window.clearTimeout(timer); void cleanup.then((unlisten) => unlisten()).catch(() => {}); };
  }, [settleDockAfterDrag, notify, t]);

  useEffect(() => {
    if (!isTauri()) return;
    const resize = () => {
      const compact = compactWindowSize(renderedScale, cats.length, dock);
      const drawer = app.current?.querySelector<HTMLElement>(".settings-panel, .boss-report");
      const drawerWidth = reportOpen ? 860 : settingsOpen ? 360 : 0;
      const side = dock === "left" || dock === "right";
      const drawerHeight = drawer ? drawer.scrollHeight + 2 : 0;
      let width = side ? compact.width + (drawerWidth ? drawerWidth + 12 : 0) : Math.max(compact.width, drawerWidth);
      // Measure full content, not the internally scrolled drawer viewport.
      let height = side ? Math.max(compact.height, drawerHeight + 44) : compact.height + (drawer ? drawerHeight + 12 : 0);
      const previous = lastSentSize.current;
      // Grow immediately, but hold each dimension until the gesture settles.
      if (previous && (scaleDragging || wheelScaling)) {
        width = Math.max(width, previous.width);
        height = Math.max(height, previous.height);
      }
      const dockChanged = lastSentDock.current !== dock;
      if (previous && width === previous.width && height === previous.height && !dockChanged) return;
      const size = { width, height };
      lastSentSize.current = size;
      lastSentDock.current = dock;
      ignoreMoveUntil.current = Date.now() + 650;
      void invoke(dockChanged ? "snap_window_to_edge" : "set_window_size", { width, height, ...(dockChanged || dock !== "free" ? { dock } : {}) })
        .catch((error: unknown) => { if (lastSentSize.current === size) lastSentSize.current = null; notify(`${t.resizeFailed}: ${String(error)}`); });
    };
    const observer = new ResizeObserver(resize);
    app.current?.querySelectorAll(".settings-panel, .boss-report").forEach((element) => observer.observe(element));
    resize();
    return () => observer.disconnect();
  }, [dock, renderedScale, scaleDragging, wheelScaling, cats.length, settingsOpen, reportOpen, notify, t]);

  useEffect(() => {
    if (!reel) return;
    const started = performance.now();
    let lastCue = -1;
    const tick = () => {
      const elapsed = performance.now() - started;
      if (elapsed >= REEL_DURATION) { setReel(false); return; }
      const frame = getReelFrame(elapsed, language);
      if (frame.cue.at !== lastCue) { setDemoCats(frame.cats); lastCue = frame.cue.at; }
    };
    tick();
    const timer = window.setInterval(tick, 50);
    return () => window.clearInterval(timer);
  }, [reel, language]);

  function updateSkin(skin: CatSkinId) {
    if (!reel && active.session.id !== "bosscat-idle") {
      setKnownAgents((current) => {
        const next = mergeKnownAgents(current, [sessionAgent(active.session)]);
        next[getAgentKey(active.session)].skin = skin;
        return next;
      });
    } else setSkin(skin);
  }

  function toggleHidden(key: string) {
    if (!Object.hasOwn(knownAgents, key)) return;
    const hidden = !isAgentHidden(knownAgents, key);
    setKnownAgents((current) => setAgentHidden(current, key, hidden));
    if (!reel && hidden && getAgentKey(active.session) === key) {
      setActiveId(cats.find((cat) => getAgentKey(cat.session) !== key)?.session.id ?? "bosscat-idle");
    }
    notify((hidden ? t.agentHidden : t.agentRestored).replace("{name}", knownAgents[key].name));
  }

  function updateCharacter(character: CharacterId) {
    setCharacter(character);
    if (!reel && active.session.id !== "bosscat-idle") {
      setKnownAgents((current) => {
        const next = mergeKnownAgents(current, [sessionAgent(active.session)]);
        next[getAgentKey(active.session)].character = character;
        return next;
      });
    }
  }

  function updateDock(next: DockMode) {
    if (next !== dock) { setDock(next); return; }
    if (!isTauri()) return;
    ignoreMoveUntil.current = Date.now() + 650;
    const size = lastSentSize.current ?? compactWindowSize(renderedScale, cats.length, dock);
    void invoke("snap_window_to_edge", { ...size, dock }).catch((error: unknown) => notify(`${t.windowFailed}: ${String(error)}`));
  }

  async function focusSession(session: AgentSession) {
    if (reel || session.id === "bosscat-idle") return;
    if (!isTauri()) { notify(t.focusDesktop); return; }
    try { await invoke<string>("focus_session_window", { sessionId: session.id }); }
    catch (error) { notify(`${t.focusFailed}: ${String(error)}`); }
  }

  async function toggleSound() {
    try { await soundEngine.setEnabled(!sound); setSound(!sound); }
    catch (error) { notify(`${t.soundFailed}: ${String(error)}`); }
  }

  function petSession(session: AgentSession) {
    const cat = cats.find((cat) => cat.session.id === session.id);
    if (!cat) return;
    const now = Date.now();
    setReactions((current) => ({ ...current, [session.id]: { text: pickPetLine(cat.character, language, now), until: now + 2600, pettedUntil: now + 1800, pet: true } }));
    lastBanter.current.set(session.id, { state: `${cat.character}:${cat.session.state}`, at: now });
    soundEngine.pet();
  }

  async function toggleDesktopPreference(command: "set_autostart" | "set_ghost_mode", enabled: boolean) {
    if (!isTauri()) { notify(t.controlsDesktop); return; }
    desktopChanges.current[command === "set_autostart" ? "autostart" : "ghostMode"]++;
    setWindowBusy(true);
    try {
      const actual = await invoke<boolean>(command, { enabled });
      if (command === "set_autostart") setAutostart(actual);
      else applyGhostMode(actual);
    } catch (error) { notify(`${t.windowFailed}: ${String(error)}`); }
    finally { setWindowBusy(false); }
  }

  async function windowAction(command: "set_always_on_top" | "reset_window_position") {
    if (!isTauri()) { notify(t.controlsDesktop); return; }
    setWindowBusy(true);
    try {
      await invoke(command, command === "set_always_on_top" ? { enabled: !alwaysOnTop } : undefined);
      if (command === "set_always_on_top") setAlwaysOnTop(!alwaysOnTop);
      else { setDock("free"); lastSentDock.current = "free"; ignoreMoveUntil.current = Date.now() + 650; notify(t.backAtDesk); }
    } catch (error) { notify(`${t.windowFailed}: ${String(error)}`); }
    finally { setWindowBusy(false); }
  }

  return <main ref={app} style={{ "--canvas-width": `${Math.round(deskCanvasSize(dock).width * renderedScale)}px`, "--compact-height": `${compactWindowSize(renderedScale, cats.length, dock).height}px` } as CSSProperties} className={`boss-app dock-${dock}${settingsOpen || reportOpen ? " panel-open" : ""}`}>
    <div className="desk-shell" ref={desk} onContextMenu={(event) => { event.preventDefault(); setReportOpen(false); setSettingsOpen((current) => !current); }} onPointerDown={(event) => {
      if (event.button !== 0 || (event.target as Element).closest(".cat-canvas-wrap, button") || !isTauri()) return;
      void getCurrentWindow().startDragging().then(settleDockAfterDrag).catch((error: unknown) => notify(`${t.windowFailed}: ${String(error)}`));
    }}>
      <nav className="mini-toolbar" aria-label={t.controls}>
        <button aria-label={t.settings} aria-pressed={settingsOpen} onClick={() => { setReportOpen(false); setSettingsOpen(!settingsOpen); }} title={t.settings}>⚙</button>
        <button aria-label={t.report} aria-pressed={reportOpen} onClick={() => { setSettingsOpen(false); setReportOpen(!reportOpen); }} title={t.reportTitle}>📊</button>
      </nav>
      <CatStage language={language} live={!reel} scale={renderedScale} dock={dock} cats={visualCats} reactions={reactions} onPet={petSession} idleDetail={!reel && live.sessions.length > 0 ? cats[0].session.detail : undefined} activeId={active.session.id} settingsOpen={settingsOpen} onDragEnd={settleDockAfterDrag} onSelect={setActiveId} onOpenSettings={(id) => { setActiveId(id); setReportOpen(false); setSettingsOpen(true); }} onFocusSession={(session) => void focusSession(session)} />
    </div>
    {settingsOpen && <SettingsPanel language={language} scale={scale} dock={dock} onDock={updateDock} character={active.character} skin={active.skin} knownAgents={knownAgents} cats={cats} activeId={active.session.id} onSelect={setActiveId} sound={sound} pinned={alwaysOnTop} windowBusy={windowBusy} reel={reel} hookInfo={live.info} liveError={live.error}
      onScale={(value) => { setWheelScaling(false); if (scaleDragging) startScaleDrag(); setScale(clampScale(value)); }} onScaleDragStart={startScaleDrag} onScaleDragEnd={endScaleDrag} onCharacter={updateCharacter} onSkin={updateSkin} onKnownAgents={setKnownAgents} onToggleHidden={toggleHidden} onlineAgentKeys={live.sessions.map(getAgentKey)}
      onSound={() => void toggleSound()} onPin={() => void windowAction("set_always_on_top")} onLanguage={() => setLanguage(language === "zh-CN" ? "en" : "zh-CN")} onReset={() => void windowAction("reset_window_position")}
      banterEnabled={banterEnabled} followKeyboard={followKeyboard} autostart={autostart} ghostMode={ghostMode} onBanter={() => setBanterEnabled(!banterEnabled)} onFollowKeyboard={() => setFollowKeyboard(!followKeyboard)} onAutostart={() => void toggleDesktopPreference("set_autostart", !autostart)} onGhostMode={() => void toggleDesktopPreference("set_ghost_mode", !ghostMode)}
      onReel={() => setReel(!reel)} onClose={() => setSettingsOpen(false)} onNotify={notify} />}
    {reportOpen && <BossReportModal language={language} skin={active.skin} character={active.character} demo={reel} onSkin={updateSkin} onClose={() => setReportOpen(false)} onNotify={notify} />}
    {toast && <div className="toast" role="status">{toast}</div>}
  </main>;
}
