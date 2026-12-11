import { useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { SKIN_IDS } from "../cat/skins";
import { hasActivity, SAMPLE_BOSS_STATS, type ReportLanguage } from "../report/bossRank";
import { REPORT_HEIGHT, REPORT_WIDTH, renderReportCard } from "../report/renderReportCard";
import { MASCOT_CHARACTER_IDS, AI_GIRL_CHARACTER_IDS, type CatSkinId, type CharacterId, type DailyBossStats } from "../types/agent";

import { translations, type Language } from "../i18n";

interface Props { language: Language; skin: CatSkinId; character: CharacterId; demo: boolean; onSkin: (skin: CatSkinId) => void; onClose: () => void; onNotify: (message: string) => void }

export function BossReportModal({ skin, character: activeCharacter, demo, language: appLanguage, onSkin, onClose, onNotify }: Props) {
  const [character, setCharacter] = useState(activeCharacter);
  useEffect(() => setCharacter(activeCharacter), [activeCharacter]);
  const [language, setLanguage] = useState<ReportLanguage>(appLanguage);
  const [source, setSource] = useState<"live" | "sample">(demo ? "sample" : "live");
  const [liveStats, setLiveStats] = useState<DailyBossStats>();
  const [error, setError] = useState("");
  const [renderError, setRenderError] = useState("");
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const panel = useRef<HTMLElement>(null);
  const zh = language === "zh-CN";
  const t = translations[language];
  const today = new Intl.DateTimeFormat("sv-SE").format(new Date());
  const empty: DailyBossStats = { date: today, totalActiveSeconds: 0, totalTokens: 0, totalLinesChanged: 0, totalToolCalls: 0, waitingCount: 0, errorCount: 0, providerSeconds: {} };
  const stats = source === "sample" ? { ...SAMPLE_BOSS_STATS, date: today } : liveStats ?? empty;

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
    try {
      const context = canvas.current?.getContext("2d");
      if (!context) throw new Error(t.canvasUnavailable);
      renderReportCard(context, { stats, language, skin, character, sample: source === "sample" });
      setRenderError("");
    } catch (e) { setRenderError(String(e)); }
  }, [stats.date, stats.totalActiveSeconds, stats.totalTokens, stats.totalLinesChanged, stats.totalToolCalls, stats.errorCount, stats.waitingCount, stats.providerSeconds, language, skin, character, source]);

  function pngBlob() {
    return new Promise<Blob>((resolve, reject) => {
      if (!canvas.current) { reject(new Error(t.previewNotReady)); return; }
      canvas.current.toBlob((blob) => blob ? resolve(blob) : reject(new Error(t.exportFailed)), "image/png");
    });
  }

  async function save() {
    setBusy(true);
    try {
      const filename = `BossCat-${stats.date}-${source}-${language}-${Date.now()}.png`;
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
      if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") throw new Error("unsupported");
      // Pass the promise immediately so Safari retains the click's clipboard permission.
      await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob() })]);
      onNotify(zh ? "PNG 已复制，可以粘贴分享。" : "PNG copied. Paste it anywhere.");
    } catch {
      onNotify(zh ? "此环境无法复制图片，请点击「保存 PNG」后分享文件。" : "Image clipboard is unavailable or blocked. Use Save PNG and share the file.");
    } finally { setBusy(false); }
  }

  const unavailable = source === "live" && isTauri() && (!liveStats || !!error);
  return <section className="boss-report" ref={panel} role="dialog" aria-labelledby="report-title" tabIndex={-1} onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}>
    <header className="report-header">
      <div><h2 id="report-title">{zh ? "今日老板战报" : "Your daily boss report"}</h2><p>{zh ? "喝杯咖啡，晒晒猫咪的战绩。" : "A little proof your paws were busy."}</p></div>
      <button className="icon-button" onClick={onClose} aria-label={zh ? "关闭战报" : "Close report"}>×</button>
    </header>
    <div className="report-controls">
      <div className="report-toggle" role="group" aria-label={t.reportLanguage}><button aria-pressed={!zh} onClick={() => setLanguage("en")}>EN</button><button aria-pressed={zh} onClick={() => setLanguage("zh-CN")}>中文</button></div>
      <div className="report-toggle report-source" role="group" aria-label={zh ? "数据来源" : "Data source"}>
        <button aria-pressed={source === "live"} onClick={() => setSource("live")}>{zh ? "今日实况" : "Today's live stats"}</button>
        <button aria-pressed={source === "sample"} onClick={() => setSource("sample")}>{zh ? "样例预览" : "Sample preview"}</button>
      </div>
      <label className="report-skin">{t.character}<select value={character} onChange={(event) => setCharacter(event.target.value as CharacterId)}>{([[t.characterGroups.mascots, MASCOT_CHARACTER_IDS], [t.characterGroups.girls, AI_GIRL_CHARACTER_IDS]] as const).map(([label, ids]) => <optgroup key={label} label={label}>{ids.map((id) => <option value={id} key={id}>{t.characters[id]}</option>)}</optgroup>)}</select></label>
      <label className="report-skin">{t.palette}<select value={skin} onChange={(event) => onSkin(event.target.value as CatSkinId)}>{SKIN_IDS.map((id) => <option value={id} key={id}>{t.palettes[character][id]}</option>)}</select></label>
    </div>
    {source === "sample" && <p className="report-notice">{zh ? "样例预览：展示数据，不计入你的真实统计。" : "Sample preview: illustrated activity, separate from your real stats."}</p>}
    {source === "live" && !isTauri() && <p className="report-notice">{zh ? "浏览器没有本地实时统计；试试「样例预览」，或打开桌面版。" : "Live stats need the desktop app. Try Sample preview to see a full card."}</p>}
    {source === "live" && isTauri() && liveStats && !hasActivity(liveStats) && <p className="report-notice">{zh ? "今天还没有活动，试试「样例预览」看看效果。" : "No activity yet today. Try Sample preview for a first look."}</p>}
    {source === "live" && isTauri() && !liveStats && !error && <p className="report-notice" role="status">{zh ? "正在读取今日统计…" : "Loading today's stats…"}</p>}
    {source === "live" && error && <p className="report-notice" role="alert">{zh ? "无法读取统计" : "Could not load stats"}: {error}</p>}
    {renderError && <p className="report-notice" role="alert">{renderError}</p>}
    <canvas className="report-preview" ref={canvas} width={REPORT_WIDTH} height={REPORT_HEIGHT} role="img" aria-label={`${zh ? "老板战报" : "Boss report"}: ${stats.date}, ${source === "sample" ? (zh ? "样例预览" : "Sample preview") : (zh ? "今日实况" : "Live stats")}, ${stats.totalToolCalls} ${zh ? "次工具调用" : "tool calls"}`} />
    <footer className="report-footer"><span>{zh ? "1200 × 630 · 本地生成" : "1200 × 630 · Made on your device"}</span><div><button disabled={busy || unavailable || !!renderError} onClick={() => void copy()}>{zh ? "复制 PNG" : "Copy PNG"}</button><button className="report-save" disabled={busy || unavailable || !!renderError} onClick={() => void save()}>{zh ? "保存 PNG" : "Save PNG"}</button></div></footer>
  </section>;
}
