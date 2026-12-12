import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { BossReportModal } from "./BossReportModal";
import { CHARACTER_IDS } from "../types/agent";
import { translations } from "../i18n";
import { filterTokenUsage, SAMPLE_BOSS_STATS, SAMPLE_TOKEN_USAGE, sampleTokenUsage } from "../report/bossRank";
import { renderReportCard } from "../report/renderReportCard";

const hooks = vi.hoisted(() => ({ active: false, index: 0, slots: [] as any[], pending: [] as (() => void)[] }));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: vi.fn(() => false), invoke: vi.fn() }));
vi.mock("../report/renderReportCard", async (original) => ({ ...await original<typeof import("../report/renderReportCard")>(), renderReportCard: vi.fn() }));
vi.mock("react", async (original) => {
  const actual = await original<typeof import("react")>();
  return { ...actual,
    useState: (initial: any) => {
      if (!hooks.active) return actual.useState(initial);
      const index = hooks.index++;
      if (!(index in hooks.slots)) hooks.slots[index] = typeof initial === "function" ? initial() : initial;
      return [hooks.slots[index], (value: any) => { hooks.slots[index] = typeof value === "function" ? value(hooks.slots[index]) : value; }];
    },
    useRef: (initial: any) => {
      if (!hooks.active) return actual.useRef(initial);
      const index = hooks.index++;
      return hooks.slots[index] ??= { current: { focus: vi.fn(), getContext: () => ({}), toDataURL: vi.fn(() => "data:image/png;base64,cG5n"), toBlob: (callback: (blob: Blob) => void) => callback(new Blob(["png"], { type: "image/png" })) } };
    },
    useEffect: (effect: () => any, deps?: unknown[]) => {
      if (!hooks.active) return actual.useEffect(effect, deps);
      const index = hooks.index++;
      const previous = hooks.slots[index];
      if (previous && deps?.every((value, i) => Object.is(value, previous.deps?.[i]))) return;
      const slot = { deps, cleanup: previous?.cleanup };
      hooks.slots[index] = slot;
      hooks.pending.push(() => { slot.cleanup?.(); slot.cleanup = effect(); });
    },
  };
});
beforeEach(() => {
  vi.mocked(isTauri).mockReturnValue(false);
  vi.mocked(invoke).mockImplementation(async (command, args: any) => (command === "get_daily_stats" ? SAMPLE_BOSS_STATS : { ...SAMPLE_TOKEN_USAGE, range: args.range }) as any);
});
afterEach(() => {
  hooks.slots.forEach((slot) => slot?.cleanup?.());
  hooks.slots = []; hooks.pending = []; hooks.index = 0; hooks.active = false;
  vi.clearAllMocks(); vi.unstubAllGlobals();
});

function nodes(tree: any): any[] {
  if (!tree || typeof tree !== "object") return [];
  return Array.isArray(tree) ? tree.flatMap(nodes) : [tree, ...nodes(tree.props?.children)];
}
function report(overrides: Partial<Parameters<typeof BossReportModal>[0]> = {}) {
  vi.stubGlobal("document", { activeElement: null });
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("window", { setInterval: vi.fn(() => 1), clearInterval: vi.fn() });
  const props = { language: "en" as const, skin: "tuxedo" as const, character: "whale" as const, demo: false, onSkin: vi.fn(), onClose: vi.fn(), onNotify: vi.fn(), ...overrides };
  const render = () => {
    hooks.index = 0; hooks.active = true;
    let tree;
    try { tree = BossReportModal(props); } finally { hooks.active = false; }
    const effects = hooks.pending.splice(0); effects.forEach((run) => run());
    return tree;
  };
  const button = (value: string) => nodes(render()).find((node) => node.type === "button" && node.props.children === value)!;
  const flush = async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
    render();
    for (let i = 0; i < 8; i++) await Promise.resolve();
    return render();
  };
  return { props, render, button, flush };
}

describe("report character picker", () => {
  it.each(["zh-CN", "en"] as const)("groups all 14 characters in %s", (language) => {
    const markup = renderToStaticMarkup(<BossReportModal language={language} skin="sakura" character="qwen-girl" demo onSkin={vi.fn()} onClose={vi.fn()} onNotify={vi.fn()} />);
    const picker = markup.match(/<select[\s\S]*?<\/select>/)![0];
    expect(picker.match(/<optgroup/g)).toHaveLength(2);
    expect(picker.match(/<option/g)).toHaveLength(14);
    for (const id of CHARACTER_IDS) expect(picker).toContain(translations[language].characters[id]);
    expect(picker).toContain('value="qwen-girl" selected=""');
  });
});

describe("report usage controls", () => {
  it("fetches today, 7d and 30d with the exact Tauri IPC contract", async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    const { render, button, flush } = report();
    render(); await flush();
    expect(invoke).toHaveBeenCalledWith("get_token_usage", { range: "today" });
    button("7d").props.onClick(); render(); await flush();
    expect(invoke).toHaveBeenCalledWith("get_token_usage", { range: "7d" });
    button("30d").props.onClick(); render(); await flush();
    expect(invoke).toHaveBeenCalledWith("get_token_usage", { range: "30d" });
    expect(vi.mocked(renderReportCard).mock.lastCall?.[1]).toMatchObject({ range: "30d", usage: { range: "30d", cacheHitRate: 0.71 } });
  });
  it("keeps browser mode free of local IPC and shows honest empty usage", async () => {
    const { render, button, flush } = report();
    render(); button("7d").props.onClick(); render(); button("Usage").props.onClick();
    const markup = renderToStaticMarkup(await flush());
    expect(invoke).not.toHaveBeenCalled();
    expect(markup).toContain("Live stats need the desktop app");
    expect(markup).toContain("No token records");
    expect(markup).not.toContain("$6.42");
  });
  it.each(["en", "zh-CN"] as const)("switches to the compact bill with exact tokens, sorted models and quota in %s", async (language) => {
    const { render, button, flush } = report({ demo: true, language });
    render(); button(language === "en" ? "Usage" : "Token 账单").props.onClick();
    const tree = await flush();
    const markup = renderToStaticMarkup(tree);
    expect(nodes(tree).filter((node) => node.props?.className === "usage-kpi")).toHaveLength(4);
    expect(markup).toContain("1,486,200"); expect(markup).toContain("71%"); expect(markup).toContain("$6.42");
    expect(markup).toContain('value="33" max="100"'); expect(markup).toContain("Codex Pro");
    expect(markup.indexOf("gpt-6.1-sol")).toBeLessThan(markup.indexOf("claude-opus-5-5"));
    expect(nodes(tree).find((node) => node.props?.className === "usage-note").props.children).toBe(language === "en"
      ? "Exact tokens come from local Codex, Claude Code & Gemini logs (including Antigravity and T3-hosted sessions); desktop apps like DSH/ChatGPT track active time only."
      : "精确统计来自 Codex、Claude Code 与 Gemini（含 Antigravity 与 T3 托管会话）本地日志；DSH / ChatGPT 桌面端仅统计活跃时长。");
    expect(nodes(tree).find((node) => node.props?.id === "report-page-card").props.hidden).toBe(true);
    button(language === "en" ? "Card" : "战报卡片").props.onClick();
    expect(nodes(render()).find((node) => node.props?.id === "report-page-card").props.hidden).toBe(false);
    expect(vi.mocked(renderReportCard).mock.lastCall?.[1].crew?.map((member) => member.character)).toEqual(["whale", "doubao", "lobster", "gpt-girl"]);
  });
  it.each(["en", "zh-CN"] as const)("renders accessible provider pills from the sample in %s", async (language) => {
    const { render, button, flush } = report({ demo: true, language });
    render(); button(language === "en" ? "Usage" : "Token 账单").props.onClick();
    const filters = nodes(await flush()).find((node) => node.props?.className === "usage-provider-filters");
    expect(filters.props.role).toBe("group");
    expect(filters.props["aria-label"]).toBe(language === "en" ? "AI provider" : "AI 来源");
    const pills = nodes(filters).filter((node) => node.type === "button");
    expect(pills.map((pill) => pill.props.children)).toEqual([language === "en" ? "All" : "全部", "Codex", "Gemini", "Claude Code"]);
    expect(pills.map((pill) => pill.props["aria-pressed"])).toEqual([true, false, false, false]);
  });
  it.each([
    ["Codex", ["1,000,000", "900,000 / 100,000", "80%", "$2.88"], "gpt-6.1-sol", true],
    ["Gemini", ["370,000", "320,000 / 50,000", "54%", "$1.54"], "gemini-4-neon-high", false],
    ["Claude Code", ["116,200", "100,000 / 16,200", "45%", "$2.00"], "claude-opus-5-5", false],
  ] as const)("filters all KPI tiles, quota and model rows when clicking %s", async (provider, values, model, quota) => {
    const { render, button, flush } = report({ demo: true });
    render(); button("Usage").props.onClick(); await flush(); button(provider).props.onClick();
    const tree = render();
    const kpis = nodes(tree).filter((node) => node.props?.className === "usage-kpi");
    expect(kpis.map((kpi) => nodes(kpi).find((node) => node.type === "strong").props.children)).toEqual(values);
    expect(button(provider).props["aria-pressed"]).toBe(true);
    const rows = nodes(nodes(tree).find((node) => node.type === "tbody")).filter((node) => node.type === "tr");
    expect(rows).toHaveLength(1);
    expect(renderToStaticMarkup(rows[0])).toContain(model);
    expect(renderToStaticMarkup(rows[0])).toContain(`<small>${provider}</small>`);
    expect(nodes(tree).some((node) => node.type === "progress")).toBe(quota);
    button("All").props.onClick();
    const combined = render();
    expect(button("All").props["aria-pressed"]).toBe(true);
    expect(nodes(combined).filter((node) => node.type === "progress")).toHaveLength(1);
    expect(nodes(nodes(combined).find((node) => node.type === "tbody")).filter((node) => node.type === "tr")).toHaveLength(3);
    expect(renderToStaticMarkup(combined)).toContain("1,486,200");
    expect(renderToStaticMarkup(combined)).toContain("$6.42");
  });
  it("keeps a provider through loading and resets to All when the new range omits it", async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    let resolveRange!: (value: unknown) => void;
    vi.mocked(invoke).mockImplementation((command, args: any) => {
      if (command === "get_daily_stats") return Promise.resolve(SAMPLE_BOSS_STATS) as any;
      if (args.range === "7d") return new Promise((resolve) => { resolveRange = resolve; }) as any;
      return Promise.resolve({ ...SAMPLE_TOKEN_USAGE, range: args.range }) as any;
    });
    const { render, button, flush } = report();
    render(); button("Usage").props.onClick(); await flush(); button("Gemini").props.onClick();
    button("7d").props.onClick(); render(); await flush();
    resolveRange({ ...SAMPLE_TOKEN_USAGE, range: "7d" }); await flush();
    expect(button("Gemini").props["aria-pressed"]).toBe(true);
    button("Today").props.onClick(); render(); await flush();
    button("7d").props.onClick(); render(); await flush();
    resolveRange({ ...filterTokenUsage(SAMPLE_TOKEN_USAGE, "codex"), range: "7d" });
    const tree = await flush();
    expect(button("All").props["aria-pressed"]).toBe(true);
    expect(renderToStaticMarkup(tree)).toContain("1,000,000");
    expect(nodes(tree).some((node) => node.type === "button" && node.props.children === "Gemini")).toBe(false);
    button("Today").props.onClick(); render(); await flush();
    expect(button("All").props["aria-pressed"]).toBe(true);
  });
  it("resets a missing provider when switching source and does not restore a stale selection", async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(invoke).mockImplementation(async (command, args: any) => (command === "get_daily_stats" ? SAMPLE_BOSS_STATS : { ...filterTokenUsage(SAMPLE_TOKEN_USAGE, "codex"), range: args.range }) as any);
    const { render, button, flush } = report({ demo: true });
    render(); button("Usage").props.onClick(); await flush(); button("Gemini").props.onClick();
    button("Today's live stats").props.onClick(); render(); await flush();
    expect(button("All").props["aria-pressed"]).toBe(true);
    button("Sample preview").props.onClick(); render(); await flush();
    expect(button("All").props["aria-pressed"]).toBe(true);
    expect(button("Gemini").props["aria-pressed"]).toBe(false);
  });
  it("shows only All for empty live usage and builds pills for unknown providers", async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(invoke).mockImplementation(async (command, args: any) => {
      if (command === "get_daily_stats") return SAMPLE_BOSS_STATS as any;
      const usage = filterTokenUsage(SAMPLE_TOKEN_USAGE, "missing");
      return (args.range === "today" ? usage : { ...usage, range: args.range, providers: [{ provider: "future-ai", requests: 0, totalTokens: 0, estimatedCostUsd: 0 }] }) as any;
    });
    const { render, button, flush } = report();
    render(); button("Usage").props.onClick();
    const tree = await flush();
    const filters = nodes(tree).find((node) => node.props?.className === "usage-provider-filters");
    expect(nodes(filters).filter((node) => node.type === "button").map((node) => node.props.children)).toEqual(["All"]);
    expect(renderToStaticMarkup(tree)).toContain("No token records");
    button("7d").props.onClick(); render(); await flush(); button("Future-ai").props.onClick();
    expect(button("Future-ai").props["aria-pressed"]).toBe(true);
    expect(renderToStaticMarkup(render())).toContain("0%");
  });
  it("discards slow responses after switching timeframe", async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    let resolveOld!: (value: unknown) => void;
    vi.mocked(invoke).mockImplementation((command, args: any) => {
      if (command === "get_daily_stats") return Promise.resolve(SAMPLE_BOSS_STATS) as any;
      if (args.range === "today") return new Promise((resolve) => { resolveOld = resolve; }) as any;
      return Promise.resolve({ ...SAMPLE_TOKEN_USAGE, range: args.range, totalTokens: 99 }) as any;
    });
    const { render, button, flush } = report();
    render(); button("7d").props.onClick(); render(); await flush();
    resolveOld(SAMPLE_TOKEN_USAGE); await flush();
    expect(vi.mocked(renderReportCard).mock.lastCall?.[1].usage).toMatchObject({ range: "7d", totalTokens: 99 });
  });
  it("reports token IPC failures and leaves export disabled", async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(invoke).mockImplementation((command) => command === "get_daily_stats" ? Promise.resolve(SAMPLE_BOSS_STATS) as any : Promise.reject(new Error("logs unavailable")));
    const { render, button, flush } = report();
    render(); const tree = await flush();
    expect(renderToStaticMarkup(tree)).toContain("Could not load token usage");
    expect(button("Save PNG").props.disabled).toBe(true);
  });
  it("applies the character picker to the first member of the sample team", async () => {
    const { render, flush } = report({ demo: true });
    const tree = render();
    nodes(tree).find((node) => node.type === "select").props.onChange({ target: { value: "qwen-girl" } });
    render(); await flush();
    expect(vi.mocked(renderReportCard).mock.lastCall?.[1].crew?.map((member) => member.character)).toEqual(["qwen-girl", "doubao", "lobster", "gpt-girl"]);
  });
});


describe("daily charts and report sharing", () => {
  it.each(["en", "zh-CN"] as const)("shows 30 heatmap days, range-specific spend bars and budget selection in %s", async (language) => {
    const onDailyBudget = vi.fn();
    const { render, button, flush } = report({ demo: true, language, dailyBudgetUsd: 5, onDailyBudget });
    render(); button(language === "en" ? "Usage" : "Token 账单").props.onClick();
    let tree = await flush();
    const cells = nodes(nodes(tree).find((node) => node.props?.className === "usage-heatmap")).filter((node) => node.props?.role === "listitem");
    expect(cells).toHaveLength(30); expect(cells.at(-1).props.title).toBe("2026-12-11: 1,486,200 tok · $6.42");
    expect(cells.every((node) => [0, 1, 2, 3, 4].includes(node.props["data-level"]))).toBe(true);
    expect(nodes(tree).filter((node) => node.props?.className?.startsWith("usage-spend-bar"))).toHaveLength(1);
    expect(nodes(tree).some((node) => node.props?.className === "usage-spend-bar is-over-budget")).toBe(true);
    expect(nodes(tree).find((node) => node.props?.className === "budget-redline").props.style.bottom).toMatch(/%$/);
    const selector = nodes(tree).find((node) => node.props?.className === "budget-selector segmented-pills");
    const choices = nodes(selector).filter((node) => node.type === "button");
    expect(choices.map((node) => node.props["aria-pressed"])).toEqual([false, true, false, false, false]);
    choices.forEach((node) => node.props.onClick()); expect(onDailyBudget.mock.calls.map(([value]) => value)).toEqual([0, 5, 10, 25, 50]);
    button(language === "en" ? "7d" : "7天").props.onClick(); tree = await flush();
    expect(nodes(tree).filter((node) => node.props?.className?.startsWith("usage-spend-bar"))).toHaveLength(7);
    button(language === "en" ? "30d" : "30天").props.onClick(); tree = await flush();
    expect(nodes(tree).filter((node) => node.props?.className?.startsWith("usage-spend-bar"))).toHaveLength(30);
    expect(nodes(nodes(tree).find((node) => node.props?.className === "usage-heatmap")).filter((node) => node.props?.role === "listitem")).toHaveLength(30);
  });
  it("rescales both charts with the provider and labels the estimate", async () => {
    const { render, button, flush } = report({ demo: true });
    render(); button("Usage").props.onClick(); await flush(); button("Codex").props.onClick();
    const tree = await flush();
    const cells = nodes(nodes(tree).find((node) => node.props?.className === "usage-heatmap")).filter((node) => node.props?.role === "listitem");
    expect(cells.at(-1).props.title).toBe("2026-12-11: 1,000,000 tok · $2.88");
    expect(nodes(tree).find((node) => node.props?.className === "usage-spend-day").props.title).toContain("$2.88");
    expect(renderToStaticMarkup(tree)).toContain("estimated from its share");
    expect(nodes(tree).some((node) => node.props?.className === "budget-redline")).toBe(false);
  });
  it("fetches 30-day history separately while retaining today's exact KPIs", async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(invoke).mockImplementation(async (command, args: any) => (command === "get_daily_stats" ? SAMPLE_BOSS_STATS : sampleTokenUsage(args.range)) as any);
    const { render, button, flush } = report();
    render(); await flush(); expect(invoke).not.toHaveBeenCalledWith("get_token_usage", { range: "30d" });
    button("Usage").props.onClick(); const tree = await flush();
    expect(invoke).toHaveBeenCalledWith("get_token_usage", { range: "30d" });
    expect(nodes(tree).filter((node) => node.props?.className === "usage-spend-day")).toHaveLength(1);
    expect(nodes(nodes(tree).find((node) => node.props?.className === "usage-heatmap")).filter((node) => node.props?.role === "listitem")).toHaveLength(30);
    expect(renderToStaticMarkup(tree)).toContain("1,486,200");
  });
  it("does not invent history for older backends and reports history failures", async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(invoke).mockImplementation(async (command, args: any) => {
      if (command === "get_daily_stats") return SAMPLE_BOSS_STATS as any;
      if (args.range === "30d") throw Error("history unavailable");
      return { ...SAMPLE_TOKEN_USAGE, daily: undefined } as any;
    });
    const { render, button, flush } = report(); render(); button("Usage").props.onClick();
    const tree = await flush(), markup = renderToStaticMarkup(tree);
    expect(markup).toContain("No daily usage history available"); expect(markup).toContain("history unavailable");
    expect(nodes(tree).some((node) => node.props?.className === "usage-spend-day")).toBe(false);
  });
  it.each(["en", "zh-CN"] as const)("copies native PNG data using the clipboard command in %s", async (language) => {
    vi.mocked(isTauri).mockReturnValue(true);
    const { props, render, button, flush } = report({ demo: true, language }); render(); await flush();
    const copy = button(translations[language].copyReportPng); expect(copy.props.disabled).toBe(false);
    await copy.props.onClick(); await flush();
    expect(invoke).toHaveBeenCalledWith("copy_report_png", { pngBase64: "cG5n" });
    expect(props.onNotify).toHaveBeenCalledWith(translations[language].copiedReportPng);
    expect(button(translations[language].copyReportPng).props.disabled).toBe(false);
  });
  it("copies browser PNGs without native IPC", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { write } });
    vi.stubGlobal("ClipboardItem", class { constructor(public items: unknown) {} });
    const { props, render, button, flush } = report({ demo: true }); render(); await flush();
    await button("📋 Copy PNG").props.onClick(); await flush();
    expect(write).toHaveBeenCalledOnce();
    expect((await write.mock.calls[0][0][0].items["image/png"]).type).toBe("image/png");
    expect(invoke).not.toHaveBeenCalled(); expect(props.onNotify).toHaveBeenCalledWith(translations.en.copiedReportPng);
  });
  it("offers saving after native clipboard failure and releases the busy state", async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    const { props, render, button, flush } = report({ demo: true }); render(); await flush();
    vi.mocked(invoke).mockRejectedValueOnce(Error("clipboard denied"));
    await button("📋 Copy PNG").props.onClick(); await flush();
    expect(props.onNotify).toHaveBeenCalledWith(expect.stringContaining("Use Save PNG"));
    expect(button("Save PNG").props.disabled).toBe(false);
  });
});
