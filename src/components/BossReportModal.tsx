import { useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { preloadModelSprites } from "../cat/modelSprites";
import { SKIN_IDS } from "../cat/skins";
import { filterTokenUsage, formatCacheHitRate, formatTokens, formatUsd, hasActivity, SAMPLE_BOSS_STATS, sampleTokenUsage, heatmapLevel, usageRangeLabel, type ReportLanguage } from "../report/bossRank";
import { REPORT_HEIGHT, REPORT_WIDTH, renderReportCard, SAMPLE_CREW, type CrewMember } from "../report/renderReportCard";
import { MODEL_STYLE_IDS, type ModelStyleId, MASCOT_CHARACTER_IDS, MILK_FAMILY_CHARACTER_IDS, AI_GIRL_CHARACTER_IDS, getProviderName, type CatSkinId, type CharacterId, type DailyBossStats, type TokenUsageReport, type UsageRange } from "../types/agent";

import { characterName, characterPalettes, getCustomCharacters, loadCustomCharacterImages } from "../cat/customCharacters";
import { DAILY_BUDGET_OPTIONS, defaultCharacterForProvider, getInitialKnownAgents } from "../preferences";
import { translations, type Language } from "../i18n";

interface Props { modelStyle?: ModelStyleId; onModelStyle?: (style: ModelStyleId) => void; dailyBudgetUsd?: number; onDailyBudget?: (budget: number) => void; language: Language; skin: CatSkinId; character: CharacterId; demo: boolean; crew?: CrewMember[]; onSkin: (skin: CatSkinId) => void; onClose: () => void; onNotify: (message: string) => void }

export function BossReportModal({ modelStyle, onModelStyle, dailyBudgetUsd = 0, onDailyBudget, skin, character: activeCharacter, demo, crew: activeCrew, language: appLanguage, onSkin, onClose, onNotify }: Props) {
  const [selectedStyle, setSelectedStyle] = useState<ModelStyleId>(modelStyle ?? "gacha-chibi");
  useEffect(() => setSelectedStyle(modelStyle ?? "gacha-chibi"), [modelStyle]);
  const [selectedSlot, setSelectedSlot] = useState(0);
  const [slotOverrides, setSlotOverrides] = useState<Record<string, { character?: CharacterId; skin?: CatSkinId }>>({});
  const [language, setLanguage] = useState<ReportLanguage>(appLanguage);
  const [source, setSource] = useState<"live" | "sample">(demo ? "sample" : "live");
  const [tab, setTab] = useState<"card" | "usage">("card");
  const [range, setRange] = useState<UsageRange>("today");
  const [provider, setProvider] = useState("all");
  const [liveUsage, setLiveUsage] = useState<TokenUsageReport>();
  const [live30dUsage, setLive30dUsage] = useState<TokenUsageReport>();
  const [historyError, setHistoryError] = useState("");
  const [usageError, setUsageError] = useState("");
  const [customCharacters] = useState(getCustomCharacters);
  const [knownAgents] = useState(getInitialKnownAgents);
  const [liveStats, setLiveStats] = useState<DailyBossStats>();
  const [error, setError] = useState("");
  const [renderError, setRenderError] = useState("");
  const [renderedKey, setRenderedKey] = useState("");
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const panel = useRef<HTMLElement>(null);
  const zh = language === "zh-CN";
  const t = translations[language];
  const today = new Intl.DateTimeFormat("sv-SE").format(new Date());
  const empty: DailyBossStats = { date: today, totalActiveSeconds: 0, totalTokens: 0, totalLinesChanged: 0, totalToolCalls: 0, waitingCount: 0, errorCount: 0, providerSeconds: {} };
  const stats = source === "sample" ? { ...SAMPLE_BOSS_STATS, date: today } : liveStats ?? empty;

  const usage = source === "sample" ? sampleTokenUsage(range) : liveUsage?.range === range ? liveUsage : undefined;
  const selectedProvider = usage?.providers.some((entry) => entry.provider === provider) ? provider : "all";
  const filteredUsage = usage ? filterTokenUsage(usage, selectedProvider) : undefined;
  const history = source === "sample" ? sampleTokenUsage("30d") : liveUsage?.range === "30d" ? liveUsage : live30dUsage;
  const historyDays = history ? filterTokenUsage(history, selectedProvider).daily ?? [] : [];
  const daily = filteredUsage?.daily ?? [];
  const maxTokens = Math.max(1, ...historyDays.map((day) => day.totalTokens));
  const maxCost = Math.max(0.01, dailyBudgetUsd, ...daily.map((day) => day.estimatedCostUsd));
  const activeDays = historyDays.filter((day) => day.totalTokens > 0).length;
  const defaultCrew = Object.keys(stats.providerSeconds).slice(0, 4).map((key) => ({ character: knownAgents[key]?.character ?? defaultCharacterForProvider(key), skin: knownAgents[key]?.skin ?? skin, name: knownAgents[key]?.name }));
  const rawBaseCrew = source === "sample" ? SAMPLE_CREW : activeCrew?.length ? activeCrew : defaultCrew;
  const effectiveBaseCrew = (rawBaseCrew.length ? rawBaseCrew : [{ character: activeCharacter, skin }]).slice(0, 4);
  const activeSlot = Math.min(selectedSlot, Math.max(0, effectiveBaseCrew.length - 1));
  const crew = effectiveBaseCrew.map((member, i) => ({
    ...member,
    ...(source === "live" && i === 0 ? { character: activeCharacter, skin } : {}),
    ...slotOverrides[`${source}:${i}`],
  }));
  const character = crew[0]?.character ?? activeCharacter;
  const selectedMember = crew[activeSlot] ?? { character, skin };
  const renderKey = JSON.stringify({ selectedStyle, stats, language, skin, character, source, usage, range, crew });

  function updateSelectedMember(appearance: { character?: CharacterId; skin?: CatSkinId }) {
    const key = `${source}:${activeSlot}`;
    setSlotOverrides((overrides) => ({ ...overrides, [key]: { ...overrides[key], ...appearance } }));
  }

  useEffect(() => {
    if (!isTauri() || source !== "live") return;
    let disposed = false;
    setLiveUsage(undefined); setUsageError("");
    void invoke<TokenUsageReport>("get_token_usage", { range }).then((next) => {
      if (!disposed) setLiveUsage(next);
    }).catch((error: unknown) => { if (!disposed) setUsageError(String(error)); });
    return () => { disposed = true; };
  }, [range, source]);

  useEffect(() => {
    if (!isTauri() || source !== "live" || tab !== "usage" || range === "30d") return;
    let disposed = false;
    setHistoryError("");
    void invoke<TokenUsageReport>("get_token_usage", { range: "30d" }).then((report) => {
      if (!disposed) setLive30dUsage(report);
    }).catch((error: unknown) => { if (!disposed) { setLive30dUsage(undefined); setHistoryError(String(error)); } });
    return () => { disposed = true; };
  }, [source, tab, range]);

  useEffect(() => {
    if (provider === "all" || (!usage && isTauri() && !usageError)) return;
    if (!usage?.providers.some((entry) => entry.provider === provider)) setProvider("all");
  }, [usage, provider, usageError]);

  useEffect(() => {
    const previousFocus = document.activeElement;
    panel.current?.focus();
    return () => { if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus(); };
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let fetching = false;
    const refresh = async () => {
      if (fetching) return;
      fetching = true;
      try {
        const next = await invoke<DailyBossStats>("get_daily_stats");
        if (!disposed) { setLiveStats(next); setError(""); }
      } catch (e) { if (!disposed) setError(String(e)); }
      finally { fetching = false; }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => { disposed = true; window.clearInterval(timer); };
  }, []);

  useEffect(() => {
    let disposed = false;
    void Promise.all([
      loadCustomCharacterImages([character, ...crew.map((member) => member.character)]),
      preloadModelSprites(selectedStyle, [character, ...crew.map((member) => member.character)]),
    ]).then(() => {
      if (disposed) return;
      try {
        const context = canvas.current?.getContext("2d");
        if (!context) throw new Error(t.canvasUnavailable);
        renderReportCard(context, { modelStyle: selectedStyle, stats, language, skin, character, sample: source === "sample", crew, usage, range });
        setRenderError(""); setRenderedKey(renderKey);
      } catch (e) { setRenderError(String(e)); }
    });
    return () => { disposed = true; };
  }, [renderKey]);

  function pngBlob() {
    return new Promise<Blob>((resolve, reject) => {
      if (!canvas.current) { reject(new Error(t.previewNotReady)); return; }
      canvas.current.toBlob((blob) => blob ? resolve(blob) : reject(new Error(t.exportFailed)), "image/png");
    });
  }

  async function save() {
    setBusy(true);
    try {
      const filename = `BossCat-${stats.date}-${range}-${source}-${language}-${Date.now()}.png`;
      if (isTauri()) {
        const pngBase64 = canvas.current!.toDataURL("image/png").split(",")[1];
        const path = await invoke<string>("save_report_png", { pngBase64, filename });
        onNotify(zh ? `已保存：${path}` : `Saved: ${path}`);
      } else {
        const url = URL.createObjectURL(await pngBlob());
        const link = document.createElement("a"); link.href = url; link.download = filename;
        document.body.append(link); link.click(); link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        onNotify(zh ? "PNG 下载已开始。" : "PNG download started.");
      }
    } catch (e) { onNotify(`${zh ? "保存失败" : "Could not save PNG"}: ${String(e)}`); }
    finally { setBusy(false); }
  }

  async function copy() {
    setBusy(true);
    try {
      if (isTauri()) {
        const pngBase64 = canvas.current!.toDataURL("image/png").split(",")[1];
        await invoke("copy_report_png", { pngBase64 });
      } else {
        if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") throw new Error("unsupported");
        // Keep the click permission alive while the browser encodes the PNG.
        await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob() })]);
      }
      onNotify(t.copiedReportPng);
    } catch {
      onNotify(zh ? "此环境无法复制图片，请点击「保存 PNG」后分享文件。" : "Image clipboard is unavailable or blocked. Use Save PNG and share the file.");
    } finally { setBusy(false); }
  }

  const unavailable = renderedKey !== renderKey || (source === "live" && isTauri() && (!liveStats || !!error || !usage || !!usageError));
  return <section className="boss-report" ref={panel} role="dialog" aria-labelledby="report-title" tabIndex={-1} onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}>
    <header className="report-header">
      <div><h2 id="report-title">{zh ? "今日老板战报" : "Your daily boss report"}</h2><p>{zh ? "喝杯咖啡，晒晒猫咪的战绩。" : "A little proof your paws were busy."}</p></div>
      <button className="icon-button" onClick={onClose} aria-label={zh ? "关闭战报" : "Close report"}>×</button>
    </header>
    <div className="report-navigation">
      <div className="report-toggle report-tabs" role="tablist" aria-label={zh ? "战报视图" : "Report view"} onKeyDown={(event) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === "Home" ? "card" : event.key === "End" ? "usage" : tab === "card" ? "usage" : "card";
        setTab(next); event.currentTarget.querySelector<HTMLButtonElement>(`#report-tab-${next}`)?.focus();
      }}>{(["card", "usage"] as const).map((id) => <button key={id} id={`report-tab-${id}`} role="tab" aria-selected={tab === id} aria-controls={`report-page-${id}`} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}>{id === "card" ? (zh ? "战报卡片" : "Card") : (zh ? "Token 账单" : "Usage")}</button>)}</div>
      <div className="report-toggle" role="group" aria-label={zh ? "统计范围" : "Timeframe"}>{(["today", "7d", "30d"] as const).map((value) => <button key={value} aria-pressed={range === value} onClick={() => setRange(value)}>{usageRangeLabel(value, language)}</button>)}</div>
    </div>
    <div className="report-controls">
      <div className="report-toggle" role="group" aria-label={t.reportLanguage}><button aria-pressed={!zh} onClick={() => setLanguage("en")}>EN</button><button aria-pressed={zh} onClick={() => setLanguage("zh-CN")}>中文</button></div>
      <div className="report-toggle report-source" role="group" aria-label={zh ? "数据来源" : "Data source"}>
        <button aria-pressed={source === "live"} onClick={() => setSource("live")}>{zh ? "今日实况" : "Today's live stats"}</button>
        <button aria-pressed={source === "sample"} onClick={() => setSource("sample")}>{zh ? "样例预览" : "Sample preview"}</button>
      </div>
      {tab === "card" && crew.length > 1 && <div className="report-toggle report-crew-slots" role="group" aria-label={zh ? "选择战报角色" : "Choose report character"}>{crew.map((member, i) => <button key={i} aria-pressed={i === activeSlot} onClick={() => setSelectedSlot(i)}>{`${i + 1}. ${member.name ?? characterName(member.character, language)}`}</button>)}</div>}
      <label className="report-skin">{t.character}<select value={selectedMember.character} onChange={(event) => updateSelectedMember({ character: event.target.value as CharacterId })}>{([[t.characterGroups.mascots, MASCOT_CHARACTER_IDS], [t.characterGroups.milkFamily, MILK_FAMILY_CHARACTER_IDS], [t.characterGroups.girls, AI_GIRL_CHARACTER_IDS]] as const).map(([label, ids]) => <optgroup key={label} label={label}>{ids.map((id) => <option value={id} key={id}>{t.characters[id]}</option>)}</optgroup>)}{customCharacters.length > 0 && <optgroup label="自定义 / Custom">{customCharacters.map((entry) => <option value={entry.id} key={entry.id}>{entry.name}</option>)}</optgroup>}</select></label>
      <label className="report-skin">{t.palette}<select value={selectedMember.skin} onChange={(event) => { const nextSkin = event.target.value as CatSkinId; updateSelectedMember({ skin: nextSkin }); if (activeSlot === 0 && source === "live") onSkin(nextSkin); }}>{SKIN_IDS.map((id) => <option value={id} key={id}>{characterPalettes(selectedMember.character, language)[id]}</option>)}</select></label>
      <label className="report-skin">{t.modelStyle}<select value={selectedStyle} onChange={(event) => { const nextStyle = event.target.value as ModelStyleId; setSelectedStyle(nextStyle); onModelStyle?.(nextStyle); }}>{MODEL_STYLE_IDS.map((id) => <option value={id} key={id}>{t.modelStyles[id]}</option>)}</select></label>
    </div>
    {source === "sample" && <p className="report-notice">{zh ? "样例预览：展示数据，不计入你的真实统计。" : "Sample preview: illustrated activity, separate from your real stats."}</p>}
    {source === "live" && !isTauri() && <p className="report-notice">{zh ? "浏览器没有本地实时统计；试试「样例预览」，或打开桌面版。" : "Live stats need the desktop app. Try Sample preview to see a full card."}</p>}
    {source === "live" && isTauri() && liveStats && !hasActivity(liveStats) && <p className="report-notice">{zh ? "今天还没有活动，试试「样例预览」看看效果。" : "No activity yet today. Try Sample preview for a first look."}</p>}
    {source === "live" && isTauri() && !liveStats && !error && <p className="report-notice" role="status">{zh ? "正在读取今日统计…" : "Loading today's stats…"}</p>}
    {source === "live" && error && <p className="report-notice" role="alert">{zh ? "无法读取统计" : "Could not load stats"}: {error}</p>}
    {source === "live" && usageError && <p className="report-notice" role="alert">{zh ? "无法读取 Token 用量" : "Could not load token usage"}: {usageError}</p>}
    {source === "live" && isTauri() && !usage && !usageError && <p className="report-notice" role="status">{zh ? "正在读取 Token 用量…" : "Loading token usage…"}</p>}
    {range !== "today" && <p className="report-notice">{zh ? "Token 与费用按所选范围统计；活跃时长和工具调用仅为今日。" : "Tokens and cost follow the selected range; active time and tool calls cover today only."}</p>}
    {renderError && <p className="report-notice" role="alert">{renderError}</p>}
    <div id="report-page-card" role="tabpanel" aria-labelledby="report-tab-card" hidden={tab !== "card"}>
    <canvas className="report-preview" ref={canvas} width={REPORT_WIDTH} height={REPORT_HEIGHT} role="img" aria-label={`${zh ? "老板战报" : "Boss report"}: ${stats.date}, ${source === "sample" ? (zh ? "样例预览" : "Sample preview") : (zh ? "今日实况" : "Live stats")}, ${stats.totalToolCalls} ${zh ? "次工具调用" : "tool calls"}`} />
    <footer className="report-footer"><span>{zh ? "1200 × 630 · 本地生成" : "1200 × 630 · Made on your device"}</span><div><button disabled={busy || unavailable || !!renderError} onClick={() => void copy()}>{t.copyReportPng}</button><button className="report-save" disabled={busy || unavailable || !!renderError} onClick={() => void save()}>{zh ? "保存 PNG" : "Save PNG"}</button></div></footer>
    </div>
    {tab === "usage" && <div id="report-page-usage" className="usage-panel" role="tabpanel" aria-labelledby="report-tab-usage">
      <div className="usage-provider-filters" role="group" aria-label={t.usageProvider}>{["all", ...new Set(usage?.providers.map((entry) => entry.provider))].map((value) => <button key={value} aria-pressed={selectedProvider === value} onClick={() => setProvider(value)}>{value === "all" ? t.usageAllProviders : getProviderName(value)}</button>)}</div>
      <div className="usage-kpis">{[
        [zh ? "总 Token" : "Total tokens", formatTokens(filteredUsage?.totalTokens ?? 0, language)],
        [zh ? "输入 / 输出" : "Input / Output", `${formatTokens(filteredUsage?.inputTokens ?? 0, language)} / ${formatTokens(filteredUsage?.outputTokens ?? 0, language)}`],
        [zh ? "缓存命中率" : "Cache hit rate", formatCacheHitRate(filteredUsage?.cacheHitRate ?? 0)],
        [zh ? "估算费用" : "Estimated cost", formatUsd(filteredUsage?.estimatedCostUsd ?? 0)],
      ].map(([label, value]) => <div className="usage-kpi" key={label}><span>{label}</span><strong>{filteredUsage ? value : "—"}</strong></div>)}</div>
      <section className="usage-history" aria-label={t.usageHeatmap}>
        <div className="usage-chart-heading"><h3>{t.usageHeatmap}</h3><span>{zh ? `活跃 ${activeDays} / 30 天` : `Active ${activeDays} / 30 days`}</span></div>
        {historyDays.length ? <><div className="usage-heatmap" role="list" aria-label={t.usageHeatmap}>{historyDays.map((day) => <span role="listitem" className="heatmap-cell" key={day.date} data-level={heatmapLevel(day.totalTokens, maxTokens)} title={`${day.date}: ${formatTokens(day.totalTokens, language)} tok · ${formatUsd(day.estimatedCostUsd)}`} aria-label={`${day.date}: ${formatTokens(day.totalTokens, language)} tok · ${formatUsd(day.estimatedCostUsd)}`} />)}</div>
        <div className="heatmap-legend" aria-hidden="true"><span>{zh ? "少" : "Less"}</span>{[0, 1, 2, 3, 4].map((level) => <i className="heatmap-cell" key={level} data-level={level} />)}<span>{zh ? "多" : "More"}</span></div></> : <p className="report-notice">{t.historyUnavailable}</p>}
        {source === "live" && range !== "30d" && historyError && <p className="report-notice" role="alert">{historyError}</p>}
      </section>
      <section className="usage-history" aria-label={t.usageSpendTrend}>
        <div className="usage-chart-heading"><h3>{t.usageSpendTrend}</h3>{dailyBudgetUsd > 0 && <span className="budget-reference">{t.dailyBudget} {formatUsd(dailyBudgetUsd)}</span>}</div>
        <div className="budget-selector segmented-pills" role="group" aria-label={t.dailyBudget}>{DAILY_BUDGET_OPTIONS.map((budget) => <button type="button" key={budget} aria-pressed={dailyBudgetUsd === budget} onClick={() => onDailyBudget?.(budget)}>{budget ? `$${budget}` : t.budgetOff}</button>)}</div>
        {daily.length ? <><div className="usage-spend-chart" role="list" aria-label={t.usageSpendTrend}>
          {dailyBudgetUsd > 0 && <div className="budget-redline" aria-hidden="true" style={{ bottom: `${dailyBudgetUsd / maxCost * 100}%` }} />}
          {daily.map((day) => <div className="usage-spend-day" role="listitem" key={day.date} title={`${day.date}: ${formatUsd(day.estimatedCostUsd)}`} aria-label={`${day.date}: ${formatUsd(day.estimatedCostUsd)}`}>
            <span className={`usage-spend-bar${dailyBudgetUsd > 0 && day.estimatedCostUsd >= dailyBudgetUsd ? " is-over-budget" : ""}`} style={{ height: `${Math.max(day.estimatedCostUsd > 0 ? 1 : 0, day.estimatedCostUsd / maxCost * 100)}%` }} />
          </div>)}
        </div><div className="spend-chart-axis"><span>{daily[0].date}</span><span>{formatUsd(maxCost)}</span>{daily.length > 1 && <span>{daily.at(-1)!.date}</span>}</div></> : <p className="report-notice">{t.historyUnavailable}</p>}
        {selectedProvider !== "all" && <p className="usage-note">{t.usageProviderEstimate}</p>}
      </section>
      {!!filteredUsage?.quotas.length && <div className="usage-quotas">{filteredUsage.quotas.map((quota, index) => <div className="usage-quota" key={`${quota.provider}-${index}`}>
        <label htmlFor={`usage-quota-${index}`}>{getProviderName(quota.provider)} {quota.planType} · {zh ? "已用" : "Used"} {formatCacheHitRate(quota.usedPercent / 100)}{quota.windowMinutes ? ` · ${quota.windowMinutes} min` : ""}</label>
        <progress id={`usage-quota-${index}`} value={Math.max(0, Math.min(100, quota.usedPercent))} max={100} />
      </div>)}</div>}
      <div className="usage-table-wrap"><table className="usage-table"><caption>{zh ? "按模型排行" : "Usage by model"}</caption><thead><tr>{(zh ? ["模型", "请求数", "Token", "缓存", "估算费用"] : ["Model", "Requests", "Tokens", "Cached", "Est. cost"]).map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>{[...(filteredUsage?.models ?? [])].sort((a, b) => b.totalTokens - a.totalTokens).map((model) => <tr key={`${model.provider}:${model.model}`}><th scope="row">{model.model}<small>{getProviderName(model.provider)}</small></th><td>{formatTokens(model.requests, language)}</td><td>{formatTokens(model.totalTokens, language)}</td><td>{formatTokens(model.cachedTokens, language)}</td><td>{model.priced ? formatUsd(model.estimatedCostUsd) : (zh ? "未定价" : "Unpriced")}</td></tr>)}</tbody></table></div>
      {!filteredUsage?.models.length && <p className="report-notice">{zh ? "所选范围暂无可读取的 Token 记录。" : "No token records available for this range."}</p>}
      <p className="usage-note">{t.usageSourceNote}</p>
    </div>}
  </section>;
}
