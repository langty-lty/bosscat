import { useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { QuotaSnapshot, TokenUsageReport } from "../types/agent";

export interface ProviderQuotaBadge {
  provider: string;
  usedPercent?: number;
  level: "normal" | "warn" | "danger";
  resetsIn?: string;
  compactText: string;
  todayTokens: number;
  estimatedCostUsd: number;
}

export function formatResetCountdown(resetsAtMs: number | undefined, nowMs = Date.now()): string | undefined {
  if (resetsAtMs === undefined || !Number.isFinite(resetsAtMs) || !Number.isFinite(nowMs) || resetsAtMs <= nowMs) return undefined;
  const minutes = Math.ceil((resetsAtMs - nowMs) / 60_000);
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h${minutes % 60}m`;
  return `${Math.floor(minutes / 1440)}d${Math.floor(minutes % 1440 / 60)}h`;
}

const nonnegative = (value: number) => Number.isFinite(value) ? Math.max(0, value) : 0;
function compactTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (tokens >= 999_500) return "1M";
  if (tokens >= 1000) return `${(tokens / 1000).toFixed(tokens < 10_000 ? 1 : 0).replace(/\.0$/, "")}k`;
  return `${Math.round(tokens)}`;
}

export function buildProviderQuotaBadges(report: TokenUsageReport | null | undefined, nowMs = Date.now()): Record<string, ProviderQuotaBadge> {
  if (!report) return {};
  const providers = new Map<string, { tokens: number; cost: number; quota?: QuotaSnapshot }>();
  for (const entry of report.providers) {
    const previous = providers.get(entry.provider);
    providers.set(entry.provider, { tokens: (previous?.tokens ?? 0) + nonnegative(entry.totalTokens), cost: (previous?.cost ?? 0) + nonnegative(entry.estimatedCostUsd) });
  }
  for (const quota of report.quotas) {
    if (!Number.isFinite(quota.usedPercent)) continue;
    const entry = providers.get(quota.provider) ?? { tokens: 0, cost: 0 };
    if (!entry.quota || quota.usedPercent > entry.quota.usedPercent) entry.quota = quota;
    providers.set(quota.provider, entry);
  }
  return Object.fromEntries([...providers].flatMap(([provider, { tokens, cost, quota }]) => {
    if (!quota && tokens <= 0) return [];
    const usedPercent = quota ? Math.round(Math.max(0, Math.min(100, quota.usedPercent))) : undefined;
    const reset = quota?.resetsAt;
    // The current Rust/Codex report forwards Unix seconds; also accept callers
    // already using milliseconds. Synthetic clocks near epoch stay in ms.
    const resetMs = reset !== undefined && reset < 1_000_000_000_000 && nowMs >= 1_000_000_000_000 ? reset * 1000 : reset;
    const resetsIn = formatResetCountdown(resetMs, nowMs);
    const badge: ProviderQuotaBadge = {
      provider, usedPercent, resetsIn,
      level: usedPercent === undefined || usedPercent < 70 ? "normal" : usedPercent < 85 ? "warn" : "danger",
      compactText: usedPercent !== undefined ? `${usedPercent}%${resetsIn ? ` · ${resetsIn}` : ""}`
        : cost >= 0.01 ? `$${cost.toFixed(cost >= 10 ? 1 : 2)}` : compactTokens(tokens),
      todayTokens: tokens, estimatedCostUsd: cost,
    };
    return [[provider, badge]];
  }));
}

export function useQuotaHud(enabled: boolean, refreshTrigger?: unknown): { badges: Record<string, ProviderQuotaBadge>; report: TokenUsageReport | null } {
  const [report, setReport] = useState<TokenUsageReport | null>(null);
  const [now, setNow] = useState(Date.now);
  const lastAttempt = useRef(-Infinity);
  const requestRefresh = useRef<(() => void) | undefined>(undefined);
  const active = enabled && isTauri();

  useEffect(() => {
    if (!active) { setReport(null); return; }
    let disposed = false;
    let fetching = false;
    let trailing: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (disposed || fetching) return;
      const wait = 15_000 - (Date.now() - lastAttempt.current);
      if (wait > 0) {
        trailing ??= setTimeout(() => { trailing = undefined; refresh(); }, wait);
        return;
      }
      if (trailing !== undefined) { clearTimeout(trailing); trailing = undefined; }
      lastAttempt.current = Date.now();
      fetching = true;
      void invoke<TokenUsageReport>("get_token_usage", { range: "today" }).then((next) => {
        if (!disposed) { setReport(next); setNow(Date.now()); }
      }).catch(() => { /* Keep the most recent successful snapshot. */ }).finally(() => { fetching = false; });
    };
    requestRefresh.current = refresh;
    const timer = setInterval(() => { setNow(Date.now()); refresh(); }, 45_000);
    return () => {
      disposed = true;
      requestRefresh.current = undefined;
      clearInterval(timer);
      if (trailing !== undefined) clearTimeout(trailing);
    };
  }, [active]);

  useEffect(() => { if (active) requestRefresh.current?.(); }, [active, refreshTrigger]);
  return active ? { badges: buildProviderQuotaBadges(report, now), report } : { badges: {}, report: null };
}
