import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CatStage } from "./CatStage";
import { createCat } from "../demo/scenarios";
import { AGENT_STATES, CHARACTER_IDS } from "../types/agent";
import { translations } from "../i18n";

describe("live session pills", () => {
  it("forwards the drag-end callback to every cat canvas", () => {
    const onDragEnd = vi.fn();
    const stage = CatStage({ cats: [createCat("first"), createCat("second")], activeId: "first", language: "en", live: true, onDragEnd, onSelect: vi.fn(), onFocusSession: vi.fn() });
    stage.props.children.forEach((desk: any) => expect(desk.props.children[0].props.onDragEnd).toBe(onDragEnd));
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
