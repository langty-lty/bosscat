import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { currentMonitor, getCurrentWindow } from "@tauri-apps/api/window";
import { soundEngine } from "./audio/soundEngine";
import { getInitialCharacter, persistCharacter } from "./cat/characters";
import { fallbackCustomReferences } from "./cat/customCharacters";
import { pickBanterLine, pickPetLine, pickCrewTheaterReaction, pickSpendMilestoneLine, type CatReaction } from "./cat/banter";
import { DOCK_MODES, normalizeProvider, clampIntensity } from "./types/agent";
import { clearDomSelection } from "./cat/CatDeskCanvas";
import { CatStage, isSessionStalled } from "./components/CatStage";
import { computeDeskDecor } from "./cat/deskDecor";
import { getInitialHoverFade, persistHoverFade, getInitialIncludeChatApps, persistIncludeChatApps, getInitialDeskDecor, persistDeskDecor } from "./preferences";
import { SettingsPanel } from "./components/SettingsPanel";
import { BossReportModal } from "./components/BossReportModal";
import type { AgentSession, CatSkinId, CharacterId, DockMode, DetectedAgent, AppVersionInfo, UpdateCheckResult, UpdateProgressEvent, TokenUsageReport, TrayMenuPreferences } from "./types/agent";
import { useLiveSessions } from "./hooks/useLiveSessions";
import { useInteractiveRegions } from "./hooks/useInteractiveRegions";
import { usePomodoro } from "./hooks/usePomodoro";
import { useQuotaHud } from "./hooks/useQuotaHud";
import { liveCats } from "./hooks/liveCats";
import { getInitialLanguage, persistLanguage, translations, waitingText } from "./i18n";
import { clampScale, compactWindowSize, deskCanvasSize, getInitialDock, persistDock, getInitialPalette, getInitialKnownAgents, getInitialScale, persistPalette, persistKnownAgents, persistScale, screenFitScale, getAgentKey, isAgentHidden, mergeKnownAgents, sessionAgent, setAgentHidden } from "./preferences";
import { getInitialBanterEnabled, persistBanterEnabled, getInitialFollowKeyboard, persistFollowKeyboard } from "./preferences";
import { getInitialMergeSameAgent, persistMergeSameAgent, getSlotAppearance, setSlotAppearance, deskGridDimensions, getInitialMaxCats, persistMaxCats, getInitialLayoutRows, persistLayoutRows, getInitialActiveOnly, persistActiveOnly } from "./preferences";
import { getLastSeenBuildId, persistLastSeenBuildId, getInitialAutoCheckUpdate, persistAutoCheckUpdate } from "./preferences";

import { clampOpacity, getInitialOpacity, persistOpacity, getInitialFlip, persistFlip, getInitialQuotaHud, persistQuotaHud, getInitialGlobalHotkeys, persistGlobalHotkeys, getInitialNotificationsEnabled, persistNotificationsEnabled, getInitialTrayStatus, persistTrayStatus } from "./preferences";

import { getInitialModelStyle, persistModelStyle, clampDailyBudget, getInitialDeskTheme, persistDeskTheme, getInitialSoundProfile, persistSoundProfile, getInitialAmbientMode, persistAmbientMode, getInitialAutoDnd, persistAutoDnd, getInitialDailyBudget, persistDailyBudget, getMonitorKey, readMonitorLayout, saveMonitorLayout, type MonitorLayout } from "./preferences";

export default function App() {
  const [language, setLanguage] = useState(getInitialLanguage);
  const t = translations[language];
  const updateText = useRef(t);
  updateText.current = t;
  const [versionInfo, setVersionInfo] = useState<AppVersionInfo | null>(null);
  const [availableUpdate, setAvailableUpdate] = useState<UpdateCheckResult | null>(null);
  const [justUpdated, setJustUpdated] = useState(false);
  const [autoCheckUpdate, setAutoCheckUpdate] = useState(getInitialAutoCheckUpdate);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const manualUpdatePending = useRef(false);
  const updateRequest = useRef<Promise<UpdateCheckResult> | null>(null);
  const fetchUpdate = useCallback(() => {
    if (updateRequest.current) return updateRequest.current;
    const request = invoke<UpdateCheckResult>("check_app_update");
    updateRequest.current = request;
    const clear = () => { if (updateRequest.current === request) updateRequest.current = null; };
    void request.then(clear, clear);
    return request;
  }, []);
  const [modelStyle, setModelStyle] = useState(getInitialModelStyle);
  const [deskTheme, setDeskTheme] = useState(getInitialDeskTheme);
  const [soundProfile, setSoundProfile] = useState(getInitialSoundProfile);
  const [ambientMode, setAmbientMode] = useState(getInitialAmbientMode);
  const [autoDnd, setAutoDnd] = useState(getInitialAutoDnd);
  const [meetingActive, setMeetingActive] = useState(false);
  const meetingDnd = autoDnd && meetingActive;
  const [dailyBudgetUsd, setDailyBudgetUsd] = useState(getInitialDailyBudget);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const installingUpdateRef = useRef(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgressEvent | null>(null);
  const [nowTick, setNowTick] = useState(Date.now);
  const stalledEpisodes = useRef(new Set<string>());
  const currentMonitorKey = useRef<string | null>(null);
  const restoringMonitor = useRef<MonitorLayout | null>(null);
  const [character, setCharacter] = useState(getInitialCharacter);
  const [skin, setSkin] = useState(getInitialPalette);
  const [scale, setScale] = useState(getInitialScale);
  const [opacity, setOpacity] = useState(getInitialOpacity);
  const [flip, setFlip] = useState(getInitialFlip);
  const [quotaHud, setQuotaHud] = useState(getInitialQuotaHud);
  const [globalHotkeys, setGlobalHotkeys] = useState(getInitialGlobalHotkeys);
  const [notificationsEnabled, setNotificationsEnabled] = useState(getInitialNotificationsEnabled);
  const [trayStatus, setTrayStatus] = useState(getInitialTrayStatus);
  const [dock, setDock] = useState(getInitialDock);
  const currentLayout = useRef({ scale, dock });
  currentLayout.current = { scale, dock };
  useEffect(() => {
    if (!currentMonitorKey.current) return;
    if (restoringMonitor.current && (restoringMonitor.current.scale !== scale || restoringMonitor.current.dock !== dock)) return;
    restoringMonitor.current = null;
    saveMonitorLayout(currentMonitorKey.current, { scale, dock });
  }, [scale, dock]);
  const [banterEnabled, setBanterEnabled] = useState(getInitialBanterEnabled);
  const [followKeyboard, setFollowKeyboard] = useState(getInitialFollowKeyboard);
  const [mergeSameAgent, setMergeSameAgent] = useState(getInitialMergeSameAgent);
  const [maxCats, setMaxCats] = useState(getInitialMaxCats);
  const [layoutRows, setLayoutRows] = useState(getInitialLayoutRows);
  const [hoverFade, setHoverFade] = useState(getInitialHoverFade);
  const [hoverFaded, setHoverFaded] = useState(false);
  const [includeChatApps, setIncludeChatApps] = useState(getInitialIncludeChatApps);
  const [deskDecor, setDeskDecor] = useState(getInitialDeskDecor);
  const [decorHour, setDecorHour] = useState(() => new Date().getHours());
  const [milestoneTokens, setMilestoneTokens] = useState(0);
  const [fallbackTodayCost, setFallbackTodayCost] = useState(0);
  const [activeOnly, setActiveOnly] = useState(getInitialActiveOnly);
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
  const settleRetryTimer = useRef(0);
  const beginUserDrag = useCallback(() => {
    ignoreMoveUntil.current = 0;
    window.clearTimeout(settleRetryTimer.current);
    clearDomSelection();
  }, []);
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
  useEffect(() => persistModelStyle(modelStyle), [modelStyle]);
  useEffect(() => persistDeskTheme(deskTheme), [deskTheme]);
  useEffect(() => persistSoundProfile(soundProfile), [soundProfile]);
  useEffect(() => persistAmbientMode(ambientMode), [ambientMode]);
  useEffect(() => persistAutoDnd(autoDnd), [autoDnd]);
  useEffect(() => persistDailyBudget(dailyBudgetUsd), [dailyBudgetUsd]);
  useEffect(() => persistDock(dock), [dock]);
  useEffect(() => persistBanterEnabled(banterEnabled), [banterEnabled]);
  useEffect(() => persistFollowKeyboard(followKeyboard), [followKeyboard]);
  useEffect(() => persistMergeSameAgent(mergeSameAgent), [mergeSameAgent]);
  useEffect(() => persistMaxCats(maxCats), [maxCats]);
  useEffect(() => persistLayoutRows(layoutRows), [layoutRows]);
  useEffect(() => persistActiveOnly(activeOnly), [activeOnly]);
  useEffect(() => persistHoverFade(hoverFade), [hoverFade]);
  useEffect(() => persistIncludeChatApps(includeChatApps), [includeChatApps]);
  useEffect(() => persistDeskDecor(deskDecor), [deskDecor]);
  useEffect(() => {
    if (isTauri()) void invoke<boolean>("set_include_chat_apps", { enabled: includeChatApps }).catch(() => {});
  }, [includeChatApps]);
  useEffect(() => {
    const timer = window.setInterval(() => setDecorHour(new Date().getHours()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    void invoke<TokenUsageReport>("get_token_usage", { range: "30d" }).then((report) => {
      if (!disposed && Number.isFinite(report?.totalTokens)) setMilestoneTokens(report.totalTokens);
    }).catch(() => {});
    return () => { disposed = true; };
  }, []);
  useEffect(() => persistKnownAgents(knownAgents), [knownAgents]);
  useEffect(() => persistOpacity(opacity), [opacity]);
  useEffect(() => persistFlip(flip), [flip]);
  useEffect(() => persistQuotaHud(quotaHud), [quotaHud]);
  useEffect(() => persistGlobalHotkeys(globalHotkeys), [globalHotkeys]);
  useEffect(() => persistNotificationsEnabled(notificationsEnabled), [notificationsEnabled]);
  useEffect(() => persistTrayStatus(trayStatus), [trayStatus]);
  useEffect(() => persistAutoCheckUpdate(autoCheckUpdate), [autoCheckUpdate]);
  const live = useLiveSessions();
  const quota = useQuotaHud(quotaHud, live.sessions);
  const decor = computeDeskDecor({ enabled: deskDecor, hour: decorHour,
    totalTokens: Math.max(milestoneTokens, quota.report?.totalTokens ?? 0, live.sessions.reduce((sum, session) => sum + (session.totalTokens ?? session.tokensTotal ?? 0), 0)),
    toolCalls: live.sessions.reduce((sum, session) => sum + (session.toolCalls ?? 0), 0),
    activeSeconds: live.sessions.reduce((sum, session) => sum + session.activeSeconds, 0),
  });
  useEffect(() => {
    if ((!banterEnabled && dailyBudgetUsd <= 0) || quotaHud || !isTauri()) return;
    let disposed = false;
    const refresh = () => { void invoke<TokenUsageReport>("get_token_usage", { range: "today" }).then((report) => {
      if (!disposed && Number.isFinite(report?.estimatedCostUsd)) setFallbackTodayCost(report.estimatedCostUsd);
    }).catch(() => {}); };
    refresh();
    const timer = window.setInterval(refresh, 45_000);
    return () => { disposed = true; window.clearInterval(timer); };
  }, [banterEnabled, quotaHud, dailyBudgetUsd]);
  useEffect(() => { setKnownAgents((current) => mergeKnownAgents(current, live.sessions.map(sessionAgent))); }, [live.sessions]);
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    void invoke<DetectedAgent[]>("get_detected_agents").then((agents) => {
      if (!disposed) setKnownAgents((current) => mergeKnownAgents(current, agents));
    }).catch(() => { /* Live discovery still works if installed-tool discovery is unavailable. */ });
    return () => { disposed = true; };
  }, []);
  const cats = liveCats(live.sessions, live.info?.port, language, character, knownAgents, {}, { mergeSameAgent, activeOnly, maxCats, includeChatApps }).map((cat) => {
    const key = cat.agentKey ?? getAgentKey(cat.session);
    const savedSkin = getSlotAppearance(knownAgents, key, cat.agentSlot ?? 1).skin;
    return { ...cat, skin: savedSkin ?? skin };
  });
  const onlineAgentCounts: Record<string, number> = Object.create(null);
  for (const session of live.sessions) {
    const key = getAgentKey(session);
    onlineAgentCounts[key] = (onlineAgentCounts[key] ?? 0) + 1;
  }
  const [activeId, setActiveId] = useState("bosscat-idle");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const effectiveHoverFade = hoverFade && !settingsOpen && !reportOpen;
  useEffect(() => {
    if (!effectiveHoverFade) setHoverFaded(false);
    if (!isTauri()) return;
    let disposed = false;
    void invoke<boolean>("set_hover_fade", { enabled: effectiveHoverFade }).catch(() => {});
    const cleanup = listen<boolean>("hover-fade-changed", (event) => { if (!disposed) setHoverFaded(effectiveHoverFade && Boolean(event.payload)); }).catch(() => {});
    return () => { disposed = true; void cleanup.then((unlisten) => unlisten?.()); };
  }, [effectiveHoverFade]);
  const sideDock = dock === "left" || dock === "right";
  // Leave a usable scrolling drawer when a large pet nearly fills a short monitor.
  const panelSpace = (settingsOpen || reportOpen) && !sideDock ? Math.min(260, workAreaHeight * 0.55) + 12 : 0;
  const renderedScale = screenFitScale(scale, cats.length, workAreaWidth, workAreaHeight - panelSpace, dock, layoutRows);
  const grid = deskGridDimensions(cats.length, dock, layoutRows);
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);
  const [windowBusy, setWindowBusy] = useState(false);
  const [sound, setSound] = useState(false);
  const [toast, setToast] = useState("");
  const app = useRef<HTMLElement>(null);
  const desk = useRef<HTMLDivElement>(null);
  const shellDrag = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const theaterStates = useRef(new Map<string, AgentSession["state"]>());
  const lastTheaterAt = useRef(-Infinity);
  const highestSpendWarned = useRef(0);
  const previousStates = useRef(new Map<string, AgentSession["state"]>());
  const notificationStates = useRef(new Map<string, AgentSession["state"]>());
  const initializedRef = useRef(false);
  const initialSessionsRef = useRef(live.sessions);
  const notificationCooldown = useRef(new Map<string, number>());
  const warnedQuotaProviders = useRef(new Set<string>());
  const pomodoro = usePomodoro(() => {
    const now = Date.now();
    setReactions((current) => ({ ...current, ...Object.fromEntries(cats.map(({ session }) => [session.id, { text: t.coffeeBreak, until: now + 7000, pet: true }])) }));
    soundEngine.enter("done");
    if (notificationsEnabled && !meetingDnd && isTauri()) void invoke("send_system_notification", { title: `BossCat · ${t.pomodoro}`, body: t.coffeeBreak }).catch(() => {});
  });
  useEffect(() => {
    if (!isTauri()) return;
    const prefs: TrayMenuPreferences = { hoverFade, ghostMode, activeOnly, mergeSameAgent, alwaysOnTop, sound, pomodoroRunning: pomodoro.running, language };
    void invoke("sync_tray_menu", { prefs }).catch(() => {});
  }, [hoverFade, ghostMode, activeOnly, mergeSameAgent, alwaysOnTop, sound, pomodoro.running, language]);
  const notify = useCallback((message: string) => setToast(message), []);
  useEffect(() => { soundEngine.setProfile(soundProfile); }, [soundProfile]);
  useEffect(() => {
    let disposed = false;
    void soundEngine.setAmbient(ambientMode).catch((error: unknown) => {
      if (!disposed) notify(`${updateText.current.soundFailed}: ${String(error)}`);
    });
    return () => { disposed = true; };
  }, [ambientMode, notify]);
  useEffect(() => { soundEngine.setDndMuted(meetingDnd); }, [meetingDnd]);
  useEffect(() => () => { void soundEngine.setAmbient("off").catch(() => {}); soundEngine.setDndMuted(false); }, []);
  useEffect(() => {
    if (!isTauri() || !autoDnd) { setMeetingActive(false); return; }
    let disposed = false, pending = false;
    const refresh = async () => {
      if (pending) return;
      pending = true;
      try { const active = await invoke<boolean>("get_meeting_active"); if (!disposed) setMeetingActive(active === true); }
      catch { /* Keep the last known meeting state until the next successful poll. */ }
      finally { pending = false; }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => { disposed = true; window.clearInterval(timer); };
  }, [autoDnd]);
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    const cleanup = listen<UpdateProgressEvent>("update-progress", ({ payload }) => {
      if (disposed || !installingUpdateRef.current || !Object.hasOwn(updateText.current.updateStages, payload.stage)) return;
      setUpdateProgress(payload);
      notify(updateText.current.updateStages[payload.stage]);
    }).catch(() => {});
    return () => { disposed = true; void cleanup.then((unlisten) => unlisten?.()); };
  }, [notify]);
  const hasActiveSessions = live.sessions.some((session) => session.id !== "bosscat-idle" && ["thinking", "coding", "tool"].includes(session.state));
  useEffect(() => {
    if (!hasActiveSessions) return;
    setNowTick(Date.now());
    const timer = window.setInterval(() => setNowTick(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [hasActiveSessions]);
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    void invoke<AppVersionInfo>("get_app_version_info").then((info) => {
      if (disposed || !info?.buildId) return;
      setVersionInfo(info);
      const lastSeen = getLastSeenBuildId();
      if (lastSeen === info.buildId) return;
      persistLastSeenBuildId(info.buildId);
      if (lastSeen !== null) {
        setJustUpdated(true);
        notify(updateText.current.updated.replace("{version}", info.currentVersion).replace("{sha}", info.gitSha));
      }
    }).catch(() => { /* Version lookup must not interrupt the desktop. */ });
    return () => { disposed = true; };
  }, [notify]);

  useEffect(() => {
    if (!isTauri() || !autoCheckUpdate) return;
    let disposed = false;
    void fetchUpdate().then((result) => {
      if (!disposed && result) setAvailableUpdate(result.hasUpdate ? result : null);
    }).catch(() => { /* Only manual checks report network failures. */ });
    return () => { disposed = true; };
  }, [autoCheckUpdate, fetchUpdate]);
  const active = cats.find((cat) => cat.session.id === activeId) || cats[0];
  // Follow keys changes only the canvas input; live sessions and reports stay authoritative.
  const visualCats = followKeyboard && lastUserTyping && Date.now() - lastUserTyping.at < 1400
    ? cats.map((cat) => cat.session.state === "idle" ? { ...cat, session: { ...cat.session, state: "coding" as const, updatedAt: lastUserTyping.at, intensity: lastUserTyping.intensity } } : cat)
    : cats;
  const banterKey = JSON.stringify(cats.map(({ session, character }) => [session.id, session.state, character]));
  const waitingKey = JSON.stringify(cats.map(({ session }) => [session.id, session.state === "waiting"]));
  useInteractiveRegions(app, dock, [cats.length, renderedScale, settingsOpen, reportOpen, pomodoro.running, Boolean(toast), waitingKey, justUpdated, availableUpdate?.latestVersion, hoverFaded, layoutRows, maxCats, activeOnly], hoverFade);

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
        if (!banterEnabled || meetingDnd || isSessionStalled(session, now) || session.state === "waiting" || (reacting?.pet && reacting.until > now) || now - (previous?.at ?? -Infinity) < 8000) continue;
        if (!periodic && (previous?.state === key || !["coding", "error", "done"].includes(session.state))) continue;
        additions[session.id] = { text: pickBanterLine(character, session.state, language, Math.floor(now / 1000)), until: now + 4200 };
        lastBanter.current.set(session.id, { state: key, at: now });
      }
      if (Object.keys(additions).length) setReactions((current) => ({ ...current, ...additions }));
    };
    speak();
    if (!banterEnabled || meetingDnd) return;
    const timer = window.setInterval(() => speak(true), 24000);
    return () => window.clearInterval(timer);
  }, [banterKey, banterEnabled, meetingDnd, language]);

  useEffect(() => {
    const sessions = cats.map((cat) => cat.session);
    const now = Date.now();
    const reaction = pickCrewTheaterReaction(sessions, theaterStates.current, language, Math.floor(now / 1000));
    theaterStates.current = new Map(sessions.map((session) => [session.id, session.state]));
    if (!banterEnabled || meetingDnd || !reaction || now - lastTheaterAt.current < 20_000) return;
    const current = reactionsRef.current[reaction.sessionId];
    if (current?.pet && current.until > now) return;
    lastTheaterAt.current = now;
    setReactions((current) => ({ ...current, [reaction.sessionId]: { text: reaction.text, until: now + 6500 } }));
  }, [banterKey, banterEnabled, meetingDnd, language]);
  const todayCost = quota.report?.estimatedCostUsd ?? fallbackTodayCost;
  useEffect(() => {
    if (!banterEnabled || meetingDnd) return;
    const line = pickSpendMilestoneLine(todayCost, highestSpendWarned.current, language);
    if (!line) return;
    highestSpendWarned.current = line.milestone;
    const target = cats.find((cat) => cat.session.state !== "waiting") ?? cats[0];
    setReactions((current) => ({ ...current, [target.session.id]: { text: line.text, until: Date.now() + 7000 } }));
  }, [todayCost, banterEnabled, meetingDnd, language]);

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
    if (!isTauri()) return;
    void invoke<boolean>("set_global_hotkeys", { enabled: globalHotkeys }).catch((error: unknown) => notify(`${t.windowFailed}: ${String(error)}`));
  }, [globalHotkeys, notify, t]);

  useEffect(() => {
    if (!isTauri()) return;
    void invoke<boolean>("set_tray_status", { enabled: trayStatus }).catch((error: unknown) => notify(`${t.windowFailed}: ${String(error)}`));
  }, [trayStatus, notify, t]);

  useEffect(() => {
    // The hook starts with an empty placeholder; its first fetched array is the baseline.
    const initialSnapshot = !initializedRef.current;
    if (live.sessions.length > 0 || live.sessions !== initialSessionsRef.current) initializedRef.current = true;
    const now = Date.now();
    const next = new Map<string, AgentSession["state"]>();
    for (const key of notificationCooldown.current.keys()) {
      if (now - notificationCooldown.current.get(key)! >= 15000) notificationCooldown.current.delete(key);
    }
    for (const session of live.sessions) {
      next.set(session.id, session.state);
      if (initialSnapshot || meetingDnd || !notificationsEnabled || !isTauri() || session.id === "bosscat-idle" || notificationStates.current.get(session.id) === session.state) continue;
      if (session.state !== "waiting" && session.state !== "error" && !(session.state === "done" && session.activeSeconds >= 30)) continue;
      const key = `${session.id}:${session.state}`;
      if (now - (notificationCooldown.current.get(key) ?? -Infinity) < 15000) continue;
      notificationCooldown.current.set(key, now);
      const body = session.state === "waiting" ? waitingText(session.waitingMessage, language) : session.state === "error" ? `${t.states.error}${session.detail ? `: ${session.detail}` : ""}` : t.states.done;
      void invoke("send_system_notification", { title: `BossCat · ${session.name}`, body: `${body}${session.project ? ` (${session.project})` : ""}` }).catch(() => {});
    }
    notificationStates.current = next;
  }, [live.sessions, notificationsEnabled, meetingDnd, language, t]);

  const quotaKey = JSON.stringify(quota.badges);
  useEffect(() => {
    if (!quotaHud || meetingDnd) return;
    const additions: Record<string, CatReaction> = {};
    const newlyWarned = new Set<string>();
    for (const { session } of cats) {
      if (session.id === "bosscat-idle") continue;
      const key = getAgentKey(session);
      const provider = normalizeProvider(session.provider);
      const badge = quota.badges[key] ?? quota.badges[provider];
      if (badge?.level !== "danger" || warnedQuotaProviders.current.has(badge.provider)) continue;
      additions[session.id] = { text: t.quotaWarning.replace("{percent}", String(badge.usedPercent ?? 85)), until: Date.now() + 7000, pet: true };
      newlyWarned.add(badge.provider);
    }
    newlyWarned.forEach((key) => warnedQuotaProviders.current.add(key));
    if (Object.keys(additions).length) setReactions((current) => ({ ...current, ...additions }));
  }, [quotaKey, quotaHud, meetingDnd, banterKey, t]);

  const stallKey = JSON.stringify(cats.map(({ session }) => [session.id, session.state, session.source, session.updatedAt]));
  useEffect(() => {
    const stalled = cats.filter(({ session }) => isSessionStalled(session, nowTick));
    const ids = new Set(stalled.map(({ session }) => session.id));
    for (const id of stalledEpisodes.current) if (!ids.has(id)) stalledEpisodes.current.delete(id);
    if (!banterEnabled || meetingDnd) return;
    const additions: Record<string, CatReaction> = {};
    for (const { session } of stalled) {
      if (stalledEpisodes.current.has(session.id)) continue;
      stalledEpisodes.current.add(session.id);
      additions[session.id] = { text: t.stallWarning, until: Date.now() + 7000 };
    }
    if (Object.keys(additions).length) setReactions((current) => ({ ...current, ...additions }));
  }, [stallKey, nowTick, banterEnabled, meetingDnd, t]);

  useEffect(() => {
    const element = desk.current;
    let timer = 0;
    const resize = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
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
    let monitorRequest = 0;
    const refreshMonitor = () => {
      const request = ++monitorRequest;
      void currentMonitor().then((monitor) => {
        if (!disposed && request === monitorRequest && monitor) {
          const key = getMonitorKey({ ...monitor, size: monitor.size ?? monitor.workArea.size });
          const previous = currentMonitorKey.current;
          if (previous !== key) {
            if (previous) saveMonitorLayout(previous, currentLayout.current);
            const saved = previous ? readMonitorLayout(key) : undefined;
            currentMonitorKey.current = key;
            if (saved) {
              restoringMonitor.current = saved;
              currentLayout.current = saved;
              setScale(saved.scale); setDock(saved.dock);
            } else saveMonitorLayout(key, currentLayout.current);
          }
          setWorkAreaWidth(monitor.workArea.size.width / monitor.scaleFactor);
          setWorkAreaHeight(monitor.workArea.size.height / monitor.scaleFactor);
        }
      }).catch((error: unknown) => { if (!disposed) notify(`${t.resizeFailed}: ${String(error)}`); });
    };
    refreshMonitor();
    for (const [event, action] of [
      ["open-settings", () => { setReportOpen(false); setSettingsOpen(true); }],
      ["open-boss-report", () => { setSettingsOpen(false); setReportOpen(true); }],
      ["tauri://move", refreshMonitor],
      ["tauri://scale-change", refreshMonitor],
    ] as const) {
      void listen(event, action).then((cleanup) => { if (disposed) cleanup(); else unlisteners.push(cleanup); })
        .catch((error: unknown) => notify(`${t.trayFailed}: ${String(error)}`));
    }
    return () => { disposed = true; unlisteners.forEach((cleanup) => cleanup()); };
  }, [notify, t]);

  const settleDockAfterDrag = useCallback(async (): Promise<void> => {
    if (!isTauri() || reportOpen || scaleDragging || wheelScaling || Date.now() < ignoreMoveUntil.current) return;
    try {
      const edge = await invoke<string>("detect_dock_edge");
      if (Date.now() < ignoreMoveUntil.current) return;
      // WKWebView resolves startDragging before mouse-up. Wait for a real edge.
      window.clearTimeout(settleRetryTimer.current);
      if (!DOCK_MODES.includes(edge as DockMode)) {
        settleRetryTimer.current = window.setTimeout(() => void settleDockAfterDrag(), 120);
        return;
      }
      if (edge !== dock) setDock(edge as DockMode);
      else if (edge !== "free") {
        ignoreMoveUntil.current = Date.now() + 650;
        const size = lastSentSize.current ?? compactWindowSize(renderedScale, cats.length, dock, layoutRows);
        await invoke("snap_window_to_edge", { ...size, dock: edge });
      }
    } catch (error) { notify(`${t.windowFailed}: ${String(error)}`); }
  }, [dock, reportOpen, scaleDragging, wheelScaling, renderedScale, cats.length, layoutRows, notify, t]);

  useEffect(() => () => window.clearTimeout(settleRetryTimer.current), [settleDockAfterDrag]);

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
      const compact = compactWindowSize(renderedScale, cats.length, dock, layoutRows);
      const drawer = app.current?.querySelector<HTMLElement>(".settings-panel, .boss-report");
      const drawerWidth = reportOpen ? 860 : settingsOpen ? 408 : 0;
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
  }, [dock, renderedScale, scaleDragging, wheelScaling, cats.length, layoutRows, settingsOpen, reportOpen, notify, t]);

  function activeAgentInfo() {
    const original = live.sessions.find((session) => session.id === active.session.id);
    if (original) return sessionAgent(original);
    const key = active.agentKey ?? getAgentKey(active.session);
    return { key, name: knownAgents[key]?.name ?? active.session.name, lastSeen: active.session.updatedAt };
  }

  function updateSkin(skin: CatSkinId) {
    if (active.session.id !== "bosscat-idle") {
      setKnownAgents((current) => setSlotAppearance(current, activeAgentInfo(), active.agentSlot ?? 1, { skin }));
    } else setSkin(skin);
  }

  function toggleHidden(key: string) {
    if (!Object.hasOwn(knownAgents, key)) return;
    const hidden = !isAgentHidden(knownAgents, key);
    setKnownAgents((current) => setAgentHidden(current, key, hidden));
    if (hidden && (active.agentKey ?? getAgentKey(active.session)) === key) {
      setActiveId(cats.find((cat) => (cat.agentKey ?? getAgentKey(cat.session)) !== key)?.session.id ?? "bosscat-idle");
    }
    notify((hidden ? t.agentHidden : t.agentRestored).replace("{name}", knownAgents[key].name));
  }

  function updateCharacter(character: CharacterId) {
    setCharacter(character);
    if (active.session.id !== "bosscat-idle") {
      setKnownAgents((current) => setSlotAppearance(current, activeAgentInfo(), active.agentSlot ?? 1, { character }));
    }
  }

  function updateDock(next: DockMode) {
    if (next !== dock) { setDock(next); return; }
    if (!isTauri()) return;
    ignoreMoveUntil.current = Date.now() + 650;
    const size = lastSentSize.current ?? compactWindowSize(renderedScale, cats.length, dock, layoutRows);
    void invoke("snap_window_to_edge", { ...size, dock }).catch((error: unknown) => notify(`${t.windowFailed}: ${String(error)}`));
  }

  async function focusSession(session: AgentSession) {
    if (session.id === "bosscat-idle") return;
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

  async function checkUpdate() {
    if (!isTauri()) { notify(t.controlsDesktop); return; }
    if (manualUpdatePending.current) return;
    manualUpdatePending.current = true;
    setCheckingUpdate(true);
    try {
      const result = await fetchUpdate();
      setAvailableUpdate(result.hasUpdate ? result : null);
      notify((result.hasUpdate ? updateText.current.updateAvailable : updateText.current.alreadyLatest).replace("{version}", result.hasUpdate ? result.latestVersion : result.currentVersion));
    } catch (error) { notify(`${updateText.current.updateFailed}: ${String(error)}`); }
    finally { manualUpdatePending.current = false; setCheckingUpdate(false); }
  }

  async function openUpdate() {
    if (!isTauri()) { notify(t.controlsDesktop); return; }
    try { await invoke<string>("open_update_url", { url: availableUpdate?.releaseUrl }); }
    catch (error) { notify(`${t.openUpdateFailed}: ${String(error)}`); }
  }

  async function installUpdate() {
    if (installingUpdateRef.current) return;
    if (!availableUpdate?.canAutoInstall) { await openUpdate(); return; }
    if (!isTauri()) { notify(t.controlsDesktop); return; }
    installingUpdateRef.current = true;
    setInstallingUpdate(true);
    setUpdateProgress({ stage: "downloading", message: t.updateStages.downloading });
    notify(t.updateStages.downloading);
    try { await invoke<string>("install_app_update"); }
    catch (error) { notify(`${t.installUpdateFailed}: ${String(error)}`); }
    finally { installingUpdateRef.current = false; setInstallingUpdate(false); setUpdateProgress(null); }
  }
  async function focusUrgent() {
    if (!isTauri()) { notify(t.focusDesktop); return; }
    try { await invoke<string>("focus_urgent_session"); }
    catch (error) { notify(`${t.focusFailed}: ${String(error)}`); }
  }

  // Keep one native subscription while each event uses the latest preferences
  // and callbacks, including asynchronous sound/window actions and timer state.
  const trayActionHandler = useRef<(action: string) => void>(() => {});
  trayActionHandler.current = (action) => {
    switch (action) {
      case "toggle-hover-fade": setHoverFade((current) => !current); break;
      case "toggle-active-only": setActiveOnly((current) => !current); break;
      case "toggle-merge-same-agent": setMergeSameAgent((current) => !current); break;
      case "toggle-always-on-top": void windowAction("set_always_on_top"); break;
      case "toggle-sound": void toggleSound(); break;
      case "toggle-pomodoro": if (pomodoro.running) pomodoro.reset(); else pomodoro.start(25); break;
      // The native menu already moved the window; only reconcile frontend state.
      case "reset-position": setDock("free"); lastSentDock.current = "free"; ignoreMoveUntil.current = Date.now() + 650; notify(t.backAtDesk); break;
      case "urgent": case "focus-urgent": void focusUrgent(); break;
      case "check-update": setReportOpen(false); setSettingsOpen(true); void checkUpdate(); break;
    }
  };
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    const cleanup = listen<string>("tray-action", ({ payload }) => { if (!disposed) trayActionHandler.current(payload); })
      .catch((error: unknown) => { if (!disposed) notify(`${updateText.current.trayFailed}: ${String(error)}`); });
    return () => { disposed = true; void cleanup.then((unlisten) => unlisten?.()); };
  }, [notify]);

  return <main ref={app} style={{ "--grid-cols": String(grid.cols), "--canvas-width": `${Math.round(deskCanvasSize(dock).width * renderedScale)}px`, "--compact-height": `${compactWindowSize(renderedScale, cats.length, dock, layoutRows).height}px` } as CSSProperties} className={`boss-app dock-${dock}${layoutRows === "multi" && cats.length >= 3 ? " rows-multi" : ""}${settingsOpen || reportOpen ? " panel-open" : ""}`}>
    <div className={`desk-shell${effectiveHoverFade ? " hover-fade-enabled" : ""}${effectiveHoverFade && hoverFaded ? " is-hover-faded" : ""}${meetingDnd && !settingsOpen && !reportOpen ? " is-meeting-dnd" : ""}`} style={{ opacity: meetingDnd && !settingsOpen && !reportOpen ? Math.min(opacity, 0.35) : opacity }} ref={desk} onContextMenu={(event) => { event.preventDefault(); setReportOpen(false); setSettingsOpen((current) => !current); }} onPointerDown={(event) => {
      if (event.button !== 0 || (event.target as Element).closest(".cat-canvas-wrap, button")) return;
      clearDomSelection();
      if (!isTauri()) return;
      shellDrag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
    }} onPointerMove={(event) => {
      const start = shellDrag.current;
      if (!start || event.pointerId !== start.pointerId || Math.hypot(event.clientX - start.x, event.clientY - start.y) <= 5) return;
      shellDrag.current = null;
      event.currentTarget.releasePointerCapture(event.pointerId);
      if (!(event.buttons & 1)) return;
      beginUserDrag();
      void getCurrentWindow().startDragging().then(settleDockAfterDrag).catch((error: unknown) => notify(`${t.windowFailed}: ${String(error)}`));
    }} onPointerUp={() => { shellDrag.current = null; }} onPointerCancel={() => { shellDrag.current = null; }} onLostPointerCapture={() => { shellDrag.current = null; }}>
      <nav className="mini-toolbar" aria-label={t.controls}>
        <button type="button" className="mini-toolbar-trigger" aria-label={t.settings} aria-pressed={settingsOpen} title={t.settings} onClick={() => { setReportOpen(false); setSettingsOpen((current) => !current); }}>⚙</button>
      </nav>
      <CatStage modelStyle={modelStyle} deskTheme={deskTheme} nowMs={nowTick} overBudgetId={dailyBudgetUsd > 0 && todayCost >= dailyBudgetUsd ? active.session.id : undefined} decor={decor} flip={flip} quotaBadges={quota.badges} language={language} live scale={renderedScale} dock={dock} cats={visualCats} reactions={meetingDnd ? {} : reactions} onPet={petSession} idleDetail={live.sessions.length > 0 ? cats[0].session.detail : undefined} activeId={active.session.id} settingsOpen={settingsOpen} onDragStart={beginUserDrag} onDragEnd={settleDockAfterDrag} onSelect={setActiveId} onOpenSettings={(id) => { setActiveId(id); setReportOpen(false); setSettingsOpen(true); }} onFocusSession={(session) => void focusSession(session)} />
      {pomodoro.running && <button type="button" className="pomodoro-pill" aria-label={t.pomodoro} title={t.pomodoroToggleTitle} onClick={pomodoro.togglePause}>☕ {pomodoro.formatted}{pomodoro.paused ? " ⏸" : ""}</button>}
      {(availableUpdate?.hasUpdate || (justUpdated && versionInfo)) && <button type="button" disabled={installingUpdate} aria-busy={installingUpdate} className={`desktop-update-button ${availableUpdate?.hasUpdate ? "has-update" : "just-updated"}`} title={(availableUpdate?.hasUpdate ? t.desktopUpdateTitle : t.desktopUpdatedTitle).replace("{version}", availableUpdate?.hasUpdate ? availableUpdate.latestVersion : versionInfo!.currentVersion)} onClick={() => {
        if (availableUpdate?.hasUpdate) void installUpdate();
        else { setJustUpdated(false); setReportOpen(false); setSettingsOpen(true); }
      }}>{installingUpdate ? t.updateStages[updateProgress?.stage ?? "downloading"] : availableUpdate?.hasUpdate ? `↑ v${availableUpdate.latestVersion}` : `✨ v${versionInfo!.currentVersion}`}</button>}
    </div>
    {settingsOpen && <SettingsPanel modelStyle={modelStyle} onModelStyle={setModelStyle} deskTheme={deskTheme} onDeskTheme={setDeskTheme} soundProfile={soundProfile} onSoundProfile={setSoundProfile} ambientMode={ambientMode} onAmbientMode={setAmbientMode} autoDnd={autoDnd} onAutoDnd={setAutoDnd} dailyBudgetUsd={dailyBudgetUsd} onDailyBudget={(value) => setDailyBudgetUsd(clampDailyBudget(value))} installingUpdate={installingUpdate} updateProgress={updateProgress} onReleasePage={() => void openUpdate()} onFocusUrgent={() => void focusUrgent()} hoverFade={hoverFade} onHoverFade={setHoverFade} includeChatApps={includeChatApps} onIncludeChatApps={setIncludeChatApps} deskDecor={deskDecor} onDeskDecor={setDeskDecor} decor={decor} opacity={opacity} onOpacity={(value) => setOpacity(clampOpacity(value))} flip={flip} onFlip={() => setFlip((current) => !current)} pomodoro={pomodoro}
      versionInfo={versionInfo} availableUpdate={availableUpdate} checkingUpdate={checkingUpdate} onCheckUpdate={() => void checkUpdate()} onOpenUpdate={() => void installUpdate()} autoCheckUpdate={autoCheckUpdate} onAutoCheckUpdate={() => setAutoCheckUpdate((current) => !current)}
      quotaHud={quotaHud} onQuotaHud={() => setQuotaHud((current) => !current)} globalHotkeys={globalHotkeys} onGlobalHotkeys={() => setGlobalHotkeys((current) => !current)} notificationsEnabled={notificationsEnabled} onNotificationsEnabled={() => setNotificationsEnabled((current) => !current)} trayStatus={trayStatus} onTrayStatus={() => setTrayStatus((current) => !current)}
      onOpenReport={() => { setSettingsOpen(false); setReportOpen(true); }} language={language} scale={scale} dock={dock} onDock={updateDock} character={active.character} skin={active.skin} defaultSkin={skin} knownAgents={knownAgents} cats={cats} activeId={active.session.id} onSelect={setActiveId} sound={sound} pinned={alwaysOnTop} windowBusy={windowBusy} hookInfo={live.info} liveError={live.error}
      onScale={(value) => { setWheelScaling(false); if (scaleDragging) startScaleDrag(); setScale(clampScale(value)); }} onScaleDragStart={startScaleDrag} onScaleDragEnd={endScaleDrag} onCharacter={updateCharacter} onSkin={updateSkin} onKnownAgents={setKnownAgents} onToggleHidden={toggleHidden} onlineAgentKeys={live.sessions.map(getAgentKey)} onlineAgentCounts={onlineAgentCounts} mergeSameAgent={mergeSameAgent} onMergeSameAgent={setMergeSameAgent} maxCats={maxCats} onMaxCats={setMaxCats} layoutRows={layoutRows} onLayoutRows={setLayoutRows} activeOnly={activeOnly} onActiveOnly={setActiveOnly} onDeleteCustomCharacter={(id) => { setCharacter((current) => current === id ? "overtime-cat" : current); setKnownAgents((current) => fallbackCustomReferences(current, id)); }}
      onSound={() => void toggleSound()} onPin={() => void windowAction("set_always_on_top")} onLanguage={() => setLanguage(language === "zh-CN" ? "en" : "zh-CN")} onReset={() => { setModelStyle("gacha-chibi"); void windowAction("reset_window_position"); }}
      banterEnabled={banterEnabled} followKeyboard={followKeyboard} autostart={autostart} ghostMode={ghostMode} onBanter={() => setBanterEnabled(!banterEnabled)} onFollowKeyboard={() => setFollowKeyboard(!followKeyboard)} onAutostart={() => void toggleDesktopPreference("set_autostart", !autostart)} onGhostMode={() => void toggleDesktopPreference("set_ghost_mode", !ghostMode)}
      onClose={() => setSettingsOpen(false)} onNotify={notify} />}
    {reportOpen && <BossReportModal modelStyle={modelStyle} onModelStyle={setModelStyle} dailyBudgetUsd={dailyBudgetUsd} onDailyBudget={(value) => setDailyBudgetUsd(clampDailyBudget(value))} language={language} skin={active.skin} character={active.character} crew={[active, ...cats.filter((cat) => cat.session.id !== active.session.id)].filter((cat) => cat.session.id !== "bosscat-idle").slice(0, 4).map((cat) => ({ character: cat.character, skin: cat.skin, name: cat.session.name }))} demo={false} onSkin={updateSkin} onClose={() => setReportOpen(false)} onNotify={notify} />}
    {toast && <div className="toast" role="status">{toast}</div>}
  </main>;
}
