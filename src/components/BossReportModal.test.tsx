import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { BossReportModal } from "./BossReportModal";
import { CHARACTER_IDS } from "../types/agent";
import { translations } from "../i18n";
import { filterTokenUsage, SAMPLE_BOSS_STATS, SAMPLE_TOKEN_USAGE } from "../report/bossRank";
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
      return hooks.slots[index] ??= { current: { focus: vi.fn(), getContext: () => ({}) } };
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
  return { render, button, flush };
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
      ? "Exact tokens come from local Codex, Claude Code, T3 Code & Antigravity (Gemini) logs; encrypted desktop apps like DSH/ChatGPT track active time only."
      : "精确统计来自 Codex、Claude Code、T3 Code 与 Antigravity (Gemini) 本地日志；DSH / ChatGPT 桌面端仅统计活跃时长。");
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
    expect(pills.map((pill) => pill.props.children)).toEqual([language === "en" ? "All" : "全部", "Codex", "T3 Code", "Gemini", "Claude Code"]);
    expect(pills.map((pill) => pill.props["aria-pressed"])).toEqual([true, false, false, false, false]);
  });
  it.each([
    ["Codex", ["1,000,000", "900,000 / 100,000", "80%", "$2.88"], "gpt-6.1-sol", true],
    ["T3 Code", ["230,000", "200,000 / 30,000", "50%", "$0.96"], "gemini-4-neon-high", false],
    ["Gemini", ["140,000", "120,000 / 20,000", "60%", "$0.58"], "gemini-4-neon-high", false],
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
    expect(nodes(nodes(combined).find((node) => node.type === "tbody")).filter((node) => node.type === "tr")).toHaveLength(4);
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
    render(); button("Usage").props.onClick(); await flush(); button("T3 Code").props.onClick();
    button("7d").props.onClick(); render(); await flush();
    resolveRange({ ...SAMPLE_TOKEN_USAGE, range: "7d" }); await flush();
    expect(button("T3 Code").props["aria-pressed"]).toBe(true);
    button("Today").props.onClick(); render(); await flush();
    button("7d").props.onClick(); render(); await flush();
    resolveRange({ ...filterTokenUsage(SAMPLE_TOKEN_USAGE, "codex"), range: "7d" });
    const tree = await flush();
    expect(button("All").props["aria-pressed"]).toBe(true);
    expect(renderToStaticMarkup(tree)).toContain("1,000,000");
    expect(nodes(tree).some((node) => node.type === "button" && node.props.children === "T3 Code")).toBe(false);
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
