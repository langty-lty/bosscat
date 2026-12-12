import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SettingsPanel } from "./SettingsPanel";
import { mergeKnownAgents, setAgentHidden } from "../preferences";
import { CHARACTER_IDS, MASCOT_CHARACTER_IDS, MILK_FAMILY_CHARACTER_IDS, AI_GIRL_CHARACTER_IDS, isMilkFamilyCharacter } from "../types/agent";
import { translations } from "../i18n";
import { getCustomCharacters, saveCustomCharacter } from "../cat/customCharacters";
import { createCat } from "../demo/scenarios";
import { liveCats } from "../hooks/liveCats";

afterEach(() => vi.unstubAllGlobals());

const recognized = mergeKnownAgents({}, [{ key: "dsh", name: "DSH" }, { key: "workbuddy", name: "WorkBuddy" }]);

describe("compact settings", () => {
  it("renders numbered targets without changing desk IDs or the platform-wide hide action", () => {
    const noop = vi.fn();
    const cats = liveCats([createCat("a", "codex").session, createCat("b", "codex").session]);
    const markup = renderToStaticMarkup(<SettingsPanel language="en" scale={1} character="milk-dragon" skin="tuxedo" knownAgents={{}} onlineAgentKeys={["codex"]} cats={cats} activeId="b" sound={false} pinned windowBusy={false} liveError="" onScale={noop} onScaleDragStart={noop} onScaleDragEnd={noop} onCharacter={noop} onSkin={noop} onKnownAgents={noop} onToggleHidden={noop} onSound={noop} onPin={noop} onLanguage={noop} onReset={noop} onClose={noop} onNotify={noop} />);
    expect(markup).toContain('title="Codex 1">1. Codex 1');
    expect(markup).toContain('title="Codex 2">2. Codex 2');
    expect(markup).toContain('aria-label="Hide Codex 2"');
    expect(cats.map((cat) => cat.session.id)).toEqual(["a", "b"]);
  });
  it("shows the fourth custom category and imported characters with a compact uploader", () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
    getCustomCharacters();
    const entry = saveCustomCharacter({ name: "My orange cat", idleImage: "data:image/png;base64,YQ==" });
    const noop = vi.fn();
    const markup = renderToStaticMarkup(<SettingsPanel language="en" scale={1} character={entry.id} skin="tuxedo" knownAgents={recognized} sound={false} pinned windowBusy={false} liveError="" onScale={noop} onScaleDragStart={noop} onScaleDragEnd={noop} onCharacter={noop} onSkin={noop} onKnownAgents={noop} onToggleHidden={noop} onSound={noop} onPin={noop} onLanguage={noop} onReset={noop} onClose={noop} onNotify={noop} />);
    expect(markup).toContain("Custom (1)"); expect(markup).toContain("My orange cat");
    expect(markup).toContain("Import PNG character"); expect(markup).toContain('aria-label="Delete My orange cat"');
    expect(markup.match(/type="file"/g)).toHaveLength(5);
    expect(markup).toContain('aria-label="Export My orange cat"');
    expect(markup).toContain('aria-label="Import skin pack"');
    expect(markup).toContain("Save &amp; activate");
    expect(markup).not.toContain("undefined");
  });
  it.each(CHARACTER_IDS)("opens the category containing %s and groups all provider options", (character) => {
    const noop = vi.fn();
    const markup = renderToStaticMarkup(<SettingsPanel language="en" scale={1} character={character} skin="tuxedo" knownAgents={recognized} sound={false} pinned windowBusy={false} liveError="" onScale={noop} onScaleDragStart={noop} onScaleDragEnd={noop} onCharacter={noop} onSkin={noop} onKnownAgents={noop} onToggleHidden={noop} onSound={noop} onPin={noop} onLanguage={noop} onReset={noop} onClose={noop} onNotify={noop} />);
    const choices = markup.split('id="character-choices"')[1].split('</div>')[0];
    const ids = MASCOT_CHARACTER_IDS.some((id) => id === character) ? MASCOT_CHARACTER_IDS : isMilkFamilyCharacter(character) ? MILK_FAMILY_CHARACTER_IDS : AI_GIRL_CHARACTER_IDS;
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
    const markup = renderToStaticMarkup(<SettingsPanel language={language} scale={0.75} character="whale" skin="tuxedo" knownAgents={recognized} sound={false} pinned windowBusy={false} liveError="" onScale={noop} onScaleDragStart={noop} onScaleDragEnd={noop} onCharacter={noop} onSkin={noop} onKnownAgents={noop} onToggleHidden={noop} onSound={noop} onPin={noop} onLanguage={noop} onReset={noop} onClose={noop} onNotify={noop} />);
    expect(markup).toContain('role="tabpanel"');
    const [styleTitle, characterTitle] = language === "zh-CN" ? ["建模画风", "角色形象"] : ["Modeling style", "Character"];
    expect(markup).toContain(`class="setting-choice-card cast-card model-style-card"><span class="cast-card-title">${styleTitle}</span>`);
    expect(markup).toContain(`class="cast-card character-picker-card"><span class="cast-card-title">${characterTitle}</span>`);
    expect(markup).not.toContain("pet-scale");
    expect(markup.match(/class="palette-dot"/g)).toHaveLength(4);
    expect(markup.match(/<details/g)).toBeNull();
    expect(markup).not.toContain(" open");
    expect(markup).not.toContain("manual-controls");
    expect(markup).not.toContain("paw-power");
    expect(markup).not.toContain('role="switch"');
    expect(markup).toContain('<footer class="settings-footer">');
    expect(markup).toContain('class="github-star-button"');
    expect(markup).toContain(language === "zh-CN" ? "觉得好用？去 GitHub 点个 Star" : "Enjoying BossCat? Star on GitHub");
    expect(markup).toContain(language === "zh-CN" ? "原创 @langty-lty · QQ: 673102075 · GPL-3.0" : "Original by @langty-lty · QQ: 673102075 · GPL-3.0");
  });
  it.each(["zh-CN", "en"] as const)("labels hide and restore controls and counts hidden online AIs in %s", (language) => {
    const noop = vi.fn();
    const t = translations[language];
    const markup = renderToStaticMarkup(<SettingsPanel language={language} scale={1} character="whale" skin="tuxedo" knownAgents={setAgentHidden(recognized, "dsh", true)} onlineAgentKeys={["dsh"]} sound={false} pinned windowBusy={false} liveError="" onScale={noop} onScaleDragStart={noop} onScaleDragEnd={noop} onCharacter={noop} onSkin={noop} onKnownAgents={noop} onToggleHidden={noop} onSound={noop} onPin={noop} onLanguage={noop} onReset={noop} onClose={noop} onNotify={noop} />);
    expect(markup).toContain(t.hiddenCount.replace("{count}", "1"));
    expect(markup).toContain('class="tab-badge"');
    expect(markup).not.toContain('class="recognized-agent');
  });
});
