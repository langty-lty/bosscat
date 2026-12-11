import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SettingsPanel } from "./SettingsPanel";
import { mergeKnownAgents, setAgentHidden } from "../preferences";
import { CHARACTER_IDS, MASCOT_CHARACTER_IDS, AI_GIRL_CHARACTER_IDS } from "../types/agent";
import { translations } from "../i18n";

const recognized = mergeKnownAgents({}, [{ key: "dsh", name: "DSH" }, { key: "workbuddy", name: "WorkBuddy" }]);

describe("compact settings", () => {
  it.each(CHARACTER_IDS)("opens the category containing %s and groups all provider options", (character) => {
    const noop = vi.fn();
    const markup = renderToStaticMarkup(<SettingsPanel language="en" scale={1} character={character} skin="tuxedo" knownAgents={recognized} sound={false} pinned windowBusy={false} reel={false} liveError="" onScale={noop} onScaleDragStart={noop} onScaleDragEnd={noop} onCharacter={noop} onSkin={noop} onKnownAgents={noop} onToggleHidden={noop} onSound={noop} onPin={noop} onLanguage={noop} onReset={noop} onReel={noop} onClose={noop} onNotify={noop} />);
    const choices = markup.split('id="character-choices"')[1].split('</div>')[0];
    const ids = MASCOT_CHARACTER_IDS.some((id) => id === character) ? MASCOT_CHARACTER_IDS : AI_GIRL_CHARACTER_IDS;
    expect(choices.match(/<button/g)).toHaveLength(ids.length);
    for (const id of ids) expect(choices).toContain(translations.en.characters[id]);
    expect(choices).toContain('aria-pressed="true"');
    const selects = markup.match(/<select[\s\S]*?<\/select>/g)!;
    expect(selects).toHaveLength(2);
    expect(markup).toContain("DSH");
    expect(markup).toContain("WorkBuddy");
    expect(markup).not.toContain("T3 Code");
    for (const select of selects) {
      expect(select.match(/<optgroup/g)).toHaveLength(2);
      expect(select.match(/<option/g)).toHaveLength(14);
      for (const id of CHARACTER_IDS) expect(select).toContain(`value="${id}"`);
    }
  });
  it.each(["zh-CN", "en"] as const)("keeps advanced controls collapsed in %s", (language) => {
    const noop = vi.fn();
    const markup = renderToStaticMarkup(<SettingsPanel language={language} scale={0.75} character="whale" skin="tuxedo" knownAgents={recognized} sound={false} pinned windowBusy={false} reel={false} liveError="" onScale={noop} onScaleDragStart={noop} onScaleDragEnd={noop} onCharacter={noop} onSkin={noop} onKnownAgents={noop} onToggleHidden={noop} onSound={noop} onPin={noop} onLanguage={noop} onReset={noop} onReel={noop} onClose={noop} onNotify={noop} />);
    expect(markup).toContain("75%");
    expect(markup).toContain('min="50" max="160"');
    expect(markup.match(/class="palette-dot"/g)).toHaveLength(4);
    expect(markup.match(/<details/g)).toHaveLength(3);
    expect(markup).not.toContain(" open");
    expect(markup).not.toContain("manual-controls");
    expect(markup).not.toContain("paw-power");
    expect(markup).toContain('role="switch" aria-checked="false"');
  });
  it.each(["zh-CN", "en"] as const)("labels hide and restore controls and counts hidden online AIs in %s", (language) => {
    const noop = vi.fn();
    const t = translations[language];
    const markup = renderToStaticMarkup(<SettingsPanel language={language} scale={1} character="whale" skin="tuxedo" knownAgents={setAgentHidden(recognized, "dsh", true)} onlineAgentKeys={["dsh"]} sound={false} pinned windowBusy={false} reel={false} liveError="" onScale={noop} onScaleDragStart={noop} onScaleDragEnd={noop} onCharacter={noop} onSkin={noop} onKnownAgents={noop} onToggleHidden={noop} onSound={noop} onPin={noop} onLanguage={noop} onReset={noop} onReel={noop} onClose={noop} onNotify={noop} />);
    expect(markup).toContain(`aria-pressed="true" aria-label="${t.restoreAI} DSH" title="${t.restoreAITitle}"`);
    expect(markup).toContain(`aria-pressed="false" aria-label="${t.hideAI} WorkBuddy" title="${t.hideAITitle}"`);
    expect(markup).toContain(`>${t.hiddenAI}</button>`);
    expect(markup).toContain(t.hiddenCount.replace("{count}", "1"));
    expect(markup).toContain('class="recognized-agent is-hidden"');
    expect(markup).toContain('class="online-dot"');
  });
});
