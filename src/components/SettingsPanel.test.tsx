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
    expect(markup.match(/role="tab"/g)).toHaveLength(4);
    expect(markup).toContain('id="settings-tab-cast" role="tab" aria-selected="true"');
    for (const label of ["Cast", "Layout", "AIs", "Prefs"]) expect(markup).toContain(label);
    expect(markup).not.toContain("<select");
    expect(markup).not.toContain("preference-buttons");
  });
  it.each(["zh-CN", "en"] as const)("keeps the default cast page compact in %s", (language) => {
    const noop = vi.fn();
    const markup = renderToStaticMarkup(<SettingsPanel language={language} scale={0.75} character="whale" skin="tuxedo" knownAgents={recognized} sound={false} pinned windowBusy={false} reel={false} liveError="" onScale={noop} onScaleDragStart={noop} onScaleDragEnd={noop} onCharacter={noop} onSkin={noop} onKnownAgents={noop} onToggleHidden={noop} onSound={noop} onPin={noop} onLanguage={noop} onReset={noop} onReel={noop} onClose={noop} onNotify={noop} />);
    expect(markup).toContain('role="tabpanel"');
    expect(markup).not.toContain("pet-scale");
    expect(markup.match(/class="palette-dot"/g)).toHaveLength(4);
    expect(markup.match(/<details/g)).toBeNull();
    expect(markup).not.toContain(" open");
    expect(markup).not.toContain("manual-controls");
    expect(markup).not.toContain("paw-power");
    expect(markup).not.toContain('role="switch"');
  });
  it.each(["zh-CN", "en"] as const)("labels hide and restore controls and counts hidden online AIs in %s", (language) => {
    const noop = vi.fn();
    const t = translations[language];
    const markup = renderToStaticMarkup(<SettingsPanel language={language} scale={1} character="whale" skin="tuxedo" knownAgents={setAgentHidden(recognized, "dsh", true)} onlineAgentKeys={["dsh"]} sound={false} pinned windowBusy={false} reel={false} liveError="" onScale={noop} onScaleDragStart={noop} onScaleDragEnd={noop} onCharacter={noop} onSkin={noop} onKnownAgents={noop} onToggleHidden={noop} onSound={noop} onPin={noop} onLanguage={noop} onReset={noop} onReel={noop} onClose={noop} onNotify={noop} />);
    expect(markup).toContain(t.hiddenCount.replace("{count}", "1"));
    expect(markup).toContain('class="tab-badge"');
    expect(markup).not.toContain('class="recognized-agent');
  });
});
