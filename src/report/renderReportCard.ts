import { drawCat } from "../cat/drawCat";
import { getProviderTheme } from "../cat/skins";
import { getCharacterSkin } from "../cat/characters";
import { getProviderName, type AgentSession, type CatSkinId, type CharacterId, type DailyBossStats } from "../types/agent";
import { estimatePerks, formatCount, formatDuration, getBossRank, getProviderShares, positive, type ReportLanguage } from "./bossRank";

export const REPORT_WIDTH = 1200;
export const REPORT_HEIGHT = 630;
export interface ReportCardOptions { stats: DailyBossStats; language: ReportLanguage; skin: CatSkinId; character?: CharacterId; sample?: boolean }

// Only draws on the supplied context: no DOM, fonts, network, timers or random state.
export function renderReportCard(ctx: CanvasRenderingContext2D, { stats, language, skin, character = "cyber-cat", sample = false }: ReportCardOptions) {
  const zh = language === "zh-CN";
  const amber = "#ffc875";
  const muted = "#b5aa9c";
  const rank = getBossRank(stats, language);
  const perks = estimatePerks(stats);
  const crew = getProviderShares(stats);
  const count = (value: number) => formatCount(value, language);
  function text(value: string, x: number, y: number, size: number, color = "#faf1e3", weight = 500, maxWidth?: number) {
    ctx.font = `${weight} ${size}px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif`;
    ctx.fillStyle = color; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillText(value, x, y, maxWidth);
  }
  function box(x: number, y: number, w: number, h: number, fill: string, stroke = "#ffffff16", radius = 16) {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, radius); ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke();
  }
  ctx.save();
  ctx.clearRect(0, 0, REPORT_WIDTH, REPORT_HEIGHT);
  ctx.fillStyle = "#14110f"; ctx.fillRect(0, 0, REPORT_WIDTH, REPORT_HEIGHT);
  const glow = ctx.createRadialGradient(1000, 150, 10, 1000, 150, 500);
  glow.addColorStop(0, "#71482166"); glow.addColorStop(1, "#14110f00");
  ctx.fillStyle = glow; ctx.fillRect(0, 0, REPORT_WIDTH, REPORT_HEIGHT);
  ctx.strokeStyle = "#eecda807"; ctx.lineWidth = 1; ctx.beginPath();
  for (let x = 0; x <= REPORT_WIDTH; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, REPORT_HEIGHT); }
  for (let y = 0; y <= REPORT_HEIGHT; y += 40) { ctx.moveTo(0, y); ctx.lineTo(REPORT_WIDTH, y); }
  ctx.stroke();
  box(20, 20, 1160, 590, "#00000000", "#ffd5a424", 22);
  text("BossCat", 52, 67, 25, amber, 750);
  text(zh ? "每日老板战报" : "Daily Boss Report", 173, 66, 16, muted);
  box(916, 42, 232, 36, "#ffffff06", "#ffd5a426", 18);
  text(`${stats.date}   /   ${sample ? (zh ? "样例预览" : "Sample preview") : (zh ? "今日实况" : "Live stats")}`, 932, 66, 13, muted, 500, 204);

  ctx.font = '600 15px "Segoe UI", "Microsoft YaHei", sans-serif';
  const badge = `${zh ? "等级" : "Lv."} ${rank.level}  /  ${rank.title}`;
  box(52, 103, Math.min(690, ctx.measureText(badge).width + 32), 34, "#ffc87512", "#ffc87550", 8);
  text(badge, 68, 126, 15, amber, 600, 658);
  if (zh) {
    text("我负责喝咖啡，", 52, 198, 45, "#faf1e3", 750);
    text("AI 猫负责冒烟敲代码", 52, 256, 45, "#faf1e3", 750);
  } else {
    text("You sipped coffee.", 52, 198, 48, "#faf1e3", 750);
    text("Your AI cats shipped.", 52, 256, 48, "#faf1e3", 750);
  }
  text(zh ? `≈ ${perks.coffeeCups} 杯咖啡 · 估算省时 ${formatDuration(perks.timeSavedSeconds, language)}`
    : `≈ ${perks.coffeeCups} coffees · Est. time saved ${formatDuration(perks.timeSavedSeconds, language)}`, 54, 295, 17, amber);

  const mascot: AgentSession = { id: "report", provider: "t3", name: "BossCat", state: "done", intensity: 0.7,
    tokensTotal: 0, linesChanged: 0, toolCalls: 0, activeSeconds: 0, updatedAt: 0 };
  ctx.save(); ctx.translate(820, 45); ctx.scale(1.12, 1.12);
  drawCat(ctx, mascot, getCharacterSkin(character, skin), 1, { particles: [], lastSpawn: 0, state: "done", enteredAt: 0 }, true, language, character);
  ctx.restore();

  const cards = [
    { title: zh ? "AI 活跃时长" : "AI active time", value: formatDuration(stats.totalActiveSeconds, language), note: zh ? "多猫累计 · 估算" : "Summed across cats · estimated" },
    { title: zh ? "工具调用" : "Tool calls", value: count(stats.totalToolCalls), note: positive(stats.totalLinesChanged) ? (zh ? `+${count(stats.totalLinesChanged)} 行变更` : `+${count(stats.totalLinesChanged)} lines changed`) : (zh ? "让爪子替你忙" : "Paws doing the heavy lifting") },
    { title: zh ? "消耗 Token" : "Tokens burned", value: count(stats.totalTokens), note: zh ? "已观测用量 · 非账单" : "Observed usage · not a bill" },
    { title: zh ? "需要关注" : "Alerts", value: count(positive(stats.waitingCount) + positive(stats.errorCount)), note: zh ? `${count(stats.waitingCount)} 次等待 / ${count(stats.errorCount)} 次错误` : `${count(stats.waitingCount)} waiting / ${count(stats.errorCount)} errors` },
  ];
  cards.forEach((card, i) => {
    const x = 52 + i * 278;
    box(x, 340, 262, 125, "#211c17d9");
    text(card.title, x + 18, 368, 15, muted);
    text(card.value, x + 18, 412, 34, i === 3 ? "#ffb7a0" : "#fff2db", 700, 226);
    text(card.note, x + 18, 443, 12, muted, 500, 226);
  });
  text(zh ? "猫咪战队 · 活跃时长占比" : "Provider crew · share of active time", 52, 494, 14, muted);
  ctx.save(); ctx.beginPath(); ctx.roundRect(52, 507, 1096, 10, 5); ctx.clip();
  ctx.fillStyle = "#ffffff0c"; ctx.fillRect(52, 507, 1096, 10);
  const totalSeconds = crew.reduce((sum, share) => sum + share.seconds, 0);
  let left = 52;
  crew.forEach((share) => {
    const width = totalSeconds ? share.seconds / totalSeconds * 1096 : 0;
    ctx.fillStyle = getProviderTheme(share.provider).color; ctx.fillRect(left, 507, width, 10); left += width;
  });
  ctx.restore();
  crew.forEach((share, i) => {
    const columns = Math.max(1, Math.ceil(crew.length / 2));
    const width = 1096 / columns;
    const x = 52 + (i % columns) * width;
    const y = 539 + Math.floor(i / columns) * 20;
    ctx.beginPath(); ctx.arc(x + 4, y, 4, 0, Math.PI * 2); ctx.fillStyle = getProviderTheme(share.provider).color; ctx.fill();
    const label = getProviderName(share.provider);
    text(`${label} ${share.percent}%`, x + 15, y + 5, 13, muted, 500, width - 20);
  });
  text(zh ? "BossCat · 本地优先的 AI 工位搭子 · 开源" : "BossCat · Local-First AI Desk Companion · Open Source", 52, 585, 13, muted);
  text(zh ? "趣味估算，非人工省时测量" : "Playful estimates, not measured human savings", 823, 585, 11, "#8f8274", 500, 325);
  ctx.restore();
}
