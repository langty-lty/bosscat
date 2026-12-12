import { DESK_THEME_IDS } from "../cat/deskThemes";
import { computeDeskDecor } from "../cat/deskDecor";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CatStage, isSessionStalled } from "./CatStage";
import { createCat } from "../demo/scenarios";
import { AGENT_STATES, CHARACTER_IDS, MODEL_STYLE_IDS, DOCK_MODES } from "../types/agent";
import { translations } from "../i18n";

describe("live session pills", () => {
  it("forwards drag lifecycle callbacks to every cat canvas", () => {
    const onDragStart = vi.fn(); const onDragEnd = vi.fn();
    const stage = CatStage({ cats: [createCat("first"), createCat("second")], activeId: "first", language: "en", live: true, onDragStart, onDragEnd, onSelect: vi.fn(), onFocusSession: vi.fn() });
    stage.props.children.forEach((desk: any) => expect(desk.props.children[0].props).toMatchObject({ onDragStart, onDragEnd }));
  });
  it("opens settings for the right-clicked second desk and highlights only its target", () => {
    const onOpenSettings = vi.fn();
    const stage = CatStage({ cats: [createCat("first"), createCat("second")], activeId: "second", settingsOpen: true, language: "en", live: true, onOpenSettings, onSelect: vi.fn(), onFocusSession: vi.fn() });
    const event = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
    stage.props.children[1].props.onContextMenu(event);
    expect(onOpenSettings).toHaveBeenCalledExactlyOnceWith("second");
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(event.stopPropagation).toHaveBeenCalledOnce();
    expect(stage.props.children[0].props.className).toBe("cat-desk");
    expect(stage.props.children[1].props.className).toBe("cat-desk settings-target");
  });
  it.each(["zh-CN", "en"] as const)("opens each cat's settings on right-click without selecting or focusing its session in %s", (language) => {
    const onOpenSettings = vi.fn(); const onSelect = vi.fn(); const onFocusSession = vi.fn();
    const cats = [createCat("first"), createCat("second"), createCat("bosscat-idle")];
    const stage = CatStage({ cats, activeId: "first", language, dock: "right", live: true, onOpenSettings, onSelect, onFocusSession });
    stage.props.children.forEach((desk: any, index: number) => {
      const session = cats[index].session;
      const pill = desk.props.children[1];
      expect(pill.props.className).toBe("session-pill");
      expect(pill.props["aria-pressed"]).toBe(index === 0);
      const event = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
      desk.props.onContextMenu(event);
      expect(event.preventDefault).toHaveBeenCalledOnce();
      expect(event.stopPropagation).toHaveBeenCalledOnce();
      expect(onOpenSettings).toHaveBeenNthCalledWith(index + 1, session.id);
    });
    expect(onOpenSettings).toHaveBeenCalledTimes(cats.length);
    expect(onSelect).not.toHaveBeenCalled();
    expect(onFocusSession).not.toHaveBeenCalled();
  });
  it.each(DOCK_MODES)("keeps nameplates free of nearby settings buttons in %s mode", (dock) => {
    const props = { cats: [createCat("demo")], activeId: "demo", language: "en" as const, live: false, onSelect: vi.fn(), onFocusSession: vi.fn() };
    for (const onOpenSettings of [undefined, vi.fn()]) {
      const markup = renderToStaticMarkup(<CatStage {...props} dock={dock} onOpenSettings={onOpenSettings} />);
      expect(markup).not.toContain("desk-settings-hit");
      expect(markup.match(/class="session-pill"/g)).toHaveLength(1);
      const desk = CatStage({ ...props, dock, onOpenSettings }).props.children[0];
      expect(desk.props.children).toHaveLength(2);
      expect(desk.props.onContextMenu === undefined).toBe(onOpenSettings === undefined);
    }
  });
  it.each(CHARACTER_IDS)("passes %s and its palette into the accessible canvas", (character) => {
    const cat = createCat("character", "codex", "coding", 0.9, character);
    const markup = renderToStaticMarkup(<CatStage cats={[cat]} activeId="character" language="en" live={false} onSelect={vi.fn()} onFocusSession={vi.fn()} />);
    expect(markup).toContain(translations.en.characters[character]);
    expect(markup).toContain(translations.en.palettes[character][cat.skin]);
  });
  it.each(AGENT_STATES)("focuses a live cat in state %s", (state) => {
    const cat = createCat("live", "t3", state);
    const onSelect = vi.fn(); const onFocusSession = vi.fn();
    const stage = CatStage({ cats: [cat], activeId: "live", language: "zh-CN", live: true, onSelect, onFocusSession });
    stage.props.children[0].props.children[1].props.onClick();
    expect(onSelect).toHaveBeenCalledWith("live");
    expect(onFocusSession).toHaveBeenCalledWith(cat.session);
  });

  it("selects demo and idle cats without focusing an OS window", () => {
    for (const [id, live] of [["demo", false], ["bosscat-idle", true]] as const) {
      const onFocusSession = vi.fn(); const onSelect = vi.fn();
      const stage = CatStage({ cats: [createCat(id)], activeId: id, language: "en", live, onSelect, onFocusSession });
      stage.props.children[0].props.children[1].props.onClick();
      expect(onSelect).toHaveBeenCalledWith(id);
      expect(onFocusSession).not.toHaveBeenCalled();
    }
  });

  it("renders localized state labels and waiting accessibility text", () => {
    const props = { cats: [createCat("waiting", "codex", "waiting")], activeId: "waiting", live: true, onSelect: vi.fn(), onFocusSession: vi.fn() };
    const zh = renderToStaticMarkup(<CatStage {...props} language="zh-CN" />);
    expect(zh).toContain("等你拍板");
    expect(zh).toContain("老板，等你拍板！");
    expect(zh).toContain("奶牛猫");
    const en = renderToStaticMarkup(<CatStage {...props} language="en" />);
    expect(en).toContain("Needs approval");
    expect(en).toContain("Needs your approval!");
  });
  it("scales canvas, desk, pill, and waiting hit area together", () => {
    const markup = renderToStaticMarkup(<CatStage cats={[createCat("waiting", "codex", "waiting")]} activeId="waiting" language="en" live scale={0.75} onSelect={vi.fn()} onFocusSession={vi.fn()} />);
    expect(markup).toContain("width:225px");
    expect(markup).toContain("height:210px");
    expect(markup).toContain("font-size:8.25px");
    expect(markup).toContain("max-width:208.5px");
    expect(markup).not.toContain("project-name");
  });
  it.each(["zh-CN", "en"] as const)("shows the hidden-AI recovery hint on the resting desk in %s", (language) => {
    const detail = translations[language].hiddenIdleDetail.replace("{count}", "2");
    const markup = renderToStaticMarkup(<CatStage cats={[createCat("bosscat-idle")]} activeId="bosscat-idle" idleDetail={detail} language={language} live onSelect={vi.fn()} onFocusSession={vi.fn()} />);
    expect(markup).toContain(`title="${detail}">${detail}</span>`);
  });
});


describe("project nameplates and urgent desks", () => {
  const props = { activeId: "first", language: "en" as const, live: true, onSelect: vi.fn(), onFocusSession: vi.fn(), onOpenSettings: vi.fn() };
  it("renders a trimmed project after the name and includes its full value in both tooltips", () => {
    const cat = createCat("first"); cat.session.project = "  /work/long-project  ";
    const desk = CatStage({ ...props, cats: [cat] }).props.children[0];
    expect(desk.props.children[1].props.className).toBe("session-pill");
    expect(desk.props.children).toHaveLength(2);
    const markup = renderToStaticMarkup(<CatStage {...props} cats={[cat]} />);
    expect(markup).toContain('<strong>Codex</strong><span class="project-badge" title="/work/long-project">/work/long-project</span>');
    expect(markup).toContain('title="Focus window: Codex · /work/long-project"');
  });
  it.each([undefined, "", "   ", "  coDEX  "])("omits blank or duplicate project %s", (project) => {
    const cat = createCat("first"); cat.session.project = project;
    expect(renderToStaticMarkup(<CatStage {...props} cats={[cat]} />)).not.toContain('class="project-badge"');
  });
  it("never labels the resting pet with a project", () => {
    const cat = createCat("bosscat-idle");
    expect(renderToStaticMarkup(<CatStage {...props} cats={[cat]} />)).not.toContain('class="project-badge"');
  });
  it.each(AGENT_STATES)("highlights only waiting and error desks for %s while preserving settings selection", (state) => {
    const cat = createCat("first", "codex", state);
    const desk = CatStage({ ...props, cats: [cat], settingsOpen: true }).props.children[0];
    expect(desk.props.className).toBe(`cat-desk${state === "waiting" || state === "error" ? ` is-${state}` : ""} settings-target`);
  });
});


describe("mirrored canvases and quota HUD", () => {
  const props = { activeId: "first", language: "en" as const, live: true, onSelect: vi.fn(), onFocusSession: vi.fn() };
  it.each([true, false])("forwards flip=%s to all canvases", (flip) => {
    CatStage({ ...props, cats: [createCat("first"), createCat("second")], flip }).props.children.forEach((desk: any) => expect(desk.props.children[0].props.flip).toBe(flip));
  });
  it.each([["normal", 20], ["warn", 75], ["danger", 85]] as const)("renders %s quota text and its progress bar", (level, usedPercent) => {
    const quotaBadges = { codex: { provider: "codex", level, usedPercent, compactText: `${usedPercent}% · 1h`, todayTokens: 10, estimatedCostUsd: 0 } };
    const markup = renderToStaticMarkup(<CatStage {...props} cats={[createCat("first")]} quotaBadges={quotaBadges} />);
    expect(markup).toContain(`class="quota-badge level-${level}">${usedPercent}% · 1h`);
    expect(markup).toContain(`class="quota-bar level-${level}" aria-hidden="true" style="width:${usedPercent}%"`);
  });
  it("shows spending without a progress bar and never adds quotas to the resting pet", () => {
    const quotaBadges = { codex: { provider: "codex", level: "normal" as const, compactText: "$0.12", todayTokens: 100, estimatedCostUsd: 0.12 } };
    const markup = renderToStaticMarkup(<CatStage {...props} cats={[createCat("first")]} quotaBadges={quotaBadges} />);
    expect(markup).toContain("$0.12"); expect(markup).not.toContain('class="quota-bar');
    expect(renderToStaticMarkup(<CatStage {...props} cats={[createCat("bosscat-idle")]} quotaBadges={quotaBadges} />)).not.toContain('class="quota-badge');
  });
  it.each([[0, 4], [120, 100]])("clamps progress %s to %s percent", (usedPercent, width) => {
    const quotaBadges = { codex: { provider: "codex", level: "danger" as const, usedPercent, compactText: "quota", todayTokens: 0, estimatedCostUsd: 0 } };
    expect(renderToStaticMarkup(<CatStage {...props} cats={[createCat("first")]} quotaBadges={quotaBadges} />)).toContain(`style="width:${width}%"`);
  });
});


describe("direct settings entry", () => {
  it("opens full settings for the clicked desk and forwards its decor", () => {
    const onOpenSettings = vi.fn(), onSelect = vi.fn(), onFocusSession = vi.fn();
    const decor = computeDeskDecor({ totalTokens: 50_000_000, hour: 23 });
    const stage = CatStage({ cats: [createCat("first"), createCat("second")], activeId: "first", language: "en", live: true, onOpenSettings, onSelect, onFocusSession, decor });
    stage.props.children[1].props.onContextMenu({ preventDefault: vi.fn(), stopPropagation: vi.fn() });
    expect(onOpenSettings).toHaveBeenCalledExactlyOnceWith("second"); expect(onSelect).not.toHaveBeenCalled(); expect(onFocusSession).not.toHaveBeenCalled();
    for (const desk of stage.props.children) expect(desk.props.children[0].props.decor).toBe(decor);
  });
});


describe("desk themes and stalled sessions", () => {
  const props = { activeId: "first", language: "en" as const, live: true, onSelect: vi.fn(), onFocusSession: vi.fn() };
  it.each(DESK_THEME_IDS)("forwards %s to every desk", (deskTheme) => {
    const stage = CatStage({ ...props, deskTheme, cats: [createCat("first"), createCat("second")] });
    for (const desk of stage.props.children) expect(desk.props.children[0].props.deskTheme).toBe(deskTheme);
  });
  it.each(AGENT_STATES)("detects silent %s sessions at the exact three-minute threshold", (state) => {
    const session = { ...createCat("first", "codex", state).session, updatedAt: 1000 };
    expect(isSessionStalled(session, 180999)).toBe(false);
    expect(isSessionStalled(session, 181000)).toBe(["coding", "thinking", "tool"].includes(state));
  });
  it("excludes the resting pet, presence, invalid clocks and future events", () => {
    const session = { ...createCat("first", "codex", "coding").session, updatedAt: 1000 };
    expect(isSessionStalled({ ...session, id: "bosscat-idle" }, 181000)).toBe(false);
    expect(isSessionStalled({ ...session, source: "presence" }, 181000)).toBe(false);
    for (const updatedAt of [NaN, Infinity, 999999]) expect(isSessionStalled({ ...session, updatedAt }, 181000)).toBe(false);
  });
  it.each(["en", "zh-CN"] as const)("renders a focusable stalled badge and forwards its canvas state in %s", (language) => {
    const cat = createCat("first", "codex", "tool"); cat.session.updatedAt = 1000;
    const onFocusSession = vi.fn(), onSelect = vi.fn();
    const stage = CatStage({ ...props, language, cats: [cat], nowMs: 181000, onFocusSession, onSelect });
    const [canvas, pill] = stage.props.children[0].props.children;
    expect(canvas.props.stalled).toBe(true); expect(renderToStaticMarkup(pill)).toContain(translations[language].stalled);
    pill.props.onClick(); expect(onFocusSession).toHaveBeenCalledWith(cat.session); expect(onSelect).toHaveBeenCalledWith("first");
    expect(renderToStaticMarkup(CatStage({ ...props, language, cats: [cat], nowMs: 180999 }))).not.toContain('class="stall-badge"');
  });
  it("puts the budget badge on only the selected live desk", () => {
    const stage = CatStage({ ...props, cats: [createCat("first"), createCat("second"), createCat("bosscat-idle")], overBudgetId: "second" });
    expect(renderToStaticMarkup(stage.props.children[0])).not.toContain("Over budget");
    expect(renderToStaticMarkup(stage.props.children[1])).toContain("💸 Over budget");
    expect(renderToStaticMarkup(CatStage({ ...props, cats: [createCat("bosscat-idle")], overBudgetId: "bosscat-idle" }))).not.toContain("Over budget");
  });
});


it.each(MODEL_STYLE_IDS)("forwards the %s model style to every desk", (modelStyle) => {
  const stage = CatStage({ modelStyle, cats: [createCat("builtin"), createCat("custom", "codex", "idle", 0, "custom:style")], activeId: "builtin", language: "en", live: false, onSelect: vi.fn(), onFocusSession: vi.fn() });
  for (const desk of stage.props.children) expect(desk.props.children[0].props.modelStyle).toBe(modelStyle);
});
