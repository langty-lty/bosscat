import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { BossReportModal } from "./BossReportModal";
import { CHARACTER_IDS } from "../types/agent";
import { translations } from "../i18n";
import { SAMPLE_BOSS_STATS, SAMPLE_TOKEN_USAGE } from "../report/bossRank";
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
    expect(markup.indexOf("gpt-6.1-sol")).toBeLessThan(markup.indexOf("claude-sonnet-4-5"));
    expect(markup).toContain("DSH / ChatGPT");
    expect(nodes(tree).find((node) => node.props?.id === "report-page-card").props.hidden).toBe(true);
    button(language === "en" ? "Card" : "战报卡片").props.onClick();
    expect(nodes(render()).find((node) => node.props?.id === "report-page-card").props.hidden).toBe(false);
    expect(vi.mocked(renderReportCard).mock.lastCall?.[1].crew?.map((member) => member.character)).toEqual(["whale", "doubao", "lobster", "gpt-girl"]);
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
