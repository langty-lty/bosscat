import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Minimal hook host for this node-only suite: preserve hook slots, effect
// dependencies and cleanup across explicit renders, without a DOM dependency.
const host = vi.hoisted(() => ({
  slots: [] as any[], cursor: 0, pending: [] as (() => void)[], cleanups: new Map<number, () => void>(), updates: 0,
}));
vi.mock("react", () => ({
  useState: (initial: any) => {
    const index = host.cursor++;
    if (!(index in host.slots)) host.slots[index] = typeof initial === "function" ? initial() : initial;
    return [host.slots[index], (next: any) => { host.updates++; host.slots[index] = typeof next === "function" ? next(host.slots[index]) : next; }];
  },
  useRef: (initial: any) => {
    const index = host.cursor++;
    return host.slots[index] ??= { current: initial };
  },
  useEffect: (effect: () => void | (() => void), deps: unknown[]) => {
    const index = host.cursor++;
    const previous = host.slots[index] as unknown[] | undefined;
    if (!previous || deps.some((dep, i) => !Object.is(dep, previous[i]))) {
      host.slots[index] = deps;
      host.pending.push(() => {
        host.cleanups.get(index)?.(); host.cleanups.delete(index);
        const cleanup = effect();
        if (cleanup) host.cleanups.set(index, cleanup);
      });
    }
  },
}));
function unmount() { for (const cleanup of host.cleanups.values()) cleanup(); host.cleanups.clear(); }
beforeEach(() => {
  host.slots = []; host.cursor = 0; host.pending = []; host.updates = 0;
  vi.useFakeTimers(); vi.setSystemTime(1_000_000);
});
afterEach(() => { unmount(); vi.useRealTimers(); vi.clearAllMocks(); });
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { TokenUsageReport } from "../types/agent";
import { buildProviderQuotaBadges, formatResetCountdown, useQuotaHud } from "./useQuotaHud";
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: vi.fn(() => true) }));

function report(extra: Partial<TokenUsageReport> = {}): TokenUsageReport {
  return { range: "today", totalTokens: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, cacheWriteTokens: 0,
    reasoningTokens: 0, cacheHitRate: 0, requestCount: 0, estimatedCostUsd: 0, models: [], providers: [], quotas: [], ...extra };
}
function render(enabled = true, trigger?: unknown) {
  host.cursor = 0;
  const result = useQuotaHud(enabled, trigger);
  host.pending.splice(0).forEach((effect) => effect());
  return result;
}
beforeEach(() => { vi.mocked(isTauri).mockReturnValue(true); vi.mocked(invoke).mockResolvedValue(report()); });

describe("quota formatting", () => {
  it.each([[25 * 60_000, "25m"], [72 * 60_000, "1h12m"], [52 * 60 * 60_000, "2d4h"], [1, "1m"], [60 * 60_000, "1h0m"], [24 * 60 * 60_000, "1d0h"]])("formats reset delta %s", (delta, expected) => {
    expect(formatResetCountdown(1_000_000 + Number(delta), 1_000_000)).toBe(expected);
  });
  it.each([undefined, NaN, Infinity, -Infinity, 0, 999_999, 1_000_000])("ignores invalid or expired reset %s", (value) => {
    expect(formatResetCountdown(value, 1_000_000)).toBeUndefined();
  });
  it.each([[-5, 0, "normal"], [69, 69, "normal"], [70, 70, "warn"], [84, 84, "warn"], [85, 85, "danger"], [120, 100, "danger"], [84.6, 85, "danger"]])("clamps and classifies quota %s", (raw, percent, level) => {
    const badges = buildProviderQuotaBadges(report({ quotas: [{ provider: "codex", usedPercent: Number(raw) }] }));
    expect(badges.codex).toMatchObject({ usedPercent: percent, level, compactText: `${percent}%`, todayTokens: 0, estimatedCostUsd: 0 });
  });
  it("selects the busiest window with its corresponding reset and merges daily usage", () => {
    const badges = buildProviderQuotaBadges(report({ providers: [{ provider: "codex", requests: 1, totalTokens: 142000, estimatedCostUsd: 1.85 }], quotas: [
      { provider: "codex", usedPercent: 25, resetsAt: Date.now() + 25 * 60_000 },
      { provider: "codex", usedPercent: 82.1, resetsAt: Date.now() + 72 * 60_000 },
      { provider: "claude", usedPercent: 12 },
    ] }));
    expect(badges.codex).toMatchObject({ compactText: "82% · 1h12m", todayTokens: 142000, estimatedCostUsd: 1.85 });
    expect(badges.claude.compactText).toBe("12%");
  });
  it.each(["seconds", "milliseconds"])("accepts real backend quota reset timestamps in %s", (unit) => {
    const nowMs = Date.UTC(2026, 11, 12);
    const resetMs = nowMs + 72 * 60_000;
    const badges = buildProviderQuotaBadges(report({ quotas: [{ provider: "codex", usedPercent: 82, resetsAt: unit === "seconds" ? resetMs / 1000 : resetMs }] }), nowMs);
    expect(badges.codex).toMatchObject({ compactText: "82% · 1h12m", resetsIn: "1h12m" });
  });
  it.each([[142000, 1.85, "$1.85"], [12, 12.34, "$12.3"], [1, 0.01, "$0.01"], [142000, 0.009, "142k"], [1200000, 0, "1.2M"], [1200, 0, "1.2k"], [999999, 0, "1M"], [12, 0, "12"]])("formats daily usage %s tokens at $%s", (tokens, cost, expected) => {
    const badges = buildProviderQuotaBadges(report({ providers: [{ provider: "local", requests: 1, totalTokens: Number(tokens), estimatedCostUsd: Number(cost) }] }));
    expect(badges.local).toMatchObject({ compactText: expected, level: "normal", usedPercent: undefined });
  });
  it("ignores empty usage and invalid quota percentages", () => {
    expect(buildProviderQuotaBadges(null)).toEqual({});
    expect(buildProviderQuotaBadges(undefined)).toEqual({});
    expect(buildProviderQuotaBadges(report({ providers: [{ provider: "empty", requests: 0, totalTokens: 0, estimatedCostUsd: 1 }], quotas: [{ provider: "bad", usedPercent: NaN }] }))).toEqual({});
  });
  it("supports arbitrary provider keys without prototype mutation", () => {
    const badges = buildProviderQuotaBadges(report({ quotas: [{ provider: "__proto__", usedPercent: 1 }] }));
    expect(Object.hasOwn(badges, "__proto__")).toBe(true);
    expect(Object.getPrototypeOf(badges)).toBe(Object.prototype);
  });
});

describe("quota HUD polling", () => {
  it.each(["disabled", "browser"])("does no IPC or scheduling when %s", (mode) => {
    vi.mocked(isTauri).mockReturnValue(mode !== "browser");
    expect(render(mode !== "disabled")).toEqual({ badges: {}, report: null });
    expect(invoke).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("fetches today immediately, then polls every 45 seconds", async () => {
    const snapshot = report({ quotas: [{ provider: "codex", usedPercent: 82, resetsAt: Date.now() + 72 * 60_000 }] });
    vi.mocked(invoke).mockResolvedValue(snapshot);
    render(); await vi.advanceTimersByTimeAsync(0);
    expect(invoke).toHaveBeenCalledExactlyOnceWith("get_token_usage", { range: "today" });
    expect(render()).toMatchObject({ report: snapshot, badges: { codex: { compactText: "82% · 1h12m" } } });
    await vi.advanceTimersByTimeAsync(44_999); expect(invoke).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1); expect(invoke).toHaveBeenCalledTimes(2);
  });
  it("coalesces refresh triggers at the 15-second throttle boundary", async () => {
    render(true, 0); await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(1000); render(true, 1); render(true, 2);
    await vi.advanceTimersByTimeAsync(13_999); expect(invoke).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1); expect(invoke).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(15_000); render(true, 3);
    expect(invoke).toHaveBeenCalledTimes(3);
  });
  it("silently keeps the last successful snapshot after a polling failure", async () => {
    const snapshot = report({ quotas: [{ provider: "codex", usedPercent: 70 }] });
    vi.mocked(invoke).mockResolvedValueOnce(snapshot).mockRejectedValue(new Error("offline"));
    render(); await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(45_000);
    expect(render().report).toBe(snapshot);
    expect(render().badges.codex.usedPercent).toBe(70);
  });
  it("clears polling and trailing refreshes when disabled and can re-enable", async () => {
    render(true, 0); await vi.advanceTimersByTimeAsync(0);
    render(true, 1); expect(vi.getTimerCount()).toBe(2);
    expect(render(false)).toEqual({ badges: {}, report: null });
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(45_000); expect(invoke).toHaveBeenCalledOnce();
    render(); expect(invoke).toHaveBeenCalledTimes(2);
  });
  it("does not overlap in-flight requests or publish after unmount", async () => {
    let resolve!: (next: TokenUsageReport) => void;
    vi.mocked(invoke).mockReturnValue(new Promise<TokenUsageReport>((done) => { resolve = done; }));
    render(); await vi.advanceTimersByTimeAsync(90_000);
    expect(invoke).toHaveBeenCalledOnce();
    render(true, 1); unmount(); const updates = host.updates;
    resolve(report()); await vi.advanceTimersByTimeAsync(0);
    expect(host.updates).toBe(updates);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("removes pending triggers and polling on unmount", async () => {
    render(true, 0); await vi.advanceTimersByTimeAsync(0); render(true, 1);
    unmount(); expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(90_000); expect(invoke).toHaveBeenCalledOnce();
  });
});
