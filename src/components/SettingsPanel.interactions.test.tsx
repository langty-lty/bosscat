import { computeDeskDecor } from "../cat/deskDecor";
import { afterEach, describe, expect, it, vi } from "vitest";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { SettingsPanel } from "./SettingsPanel";
import { createCat } from "../demo/scenarios";
import { getInitialKnownAgents, getSlotAppearance, mergeKnownAgents, setAgentHidden, setSlotAppearance, type KnownAgentRegistry } from "../preferences";
import { liveCats } from "../hooks/liveCats";
import { CHARACTER_IDS, MASCOT_CHARACTER_IDS, MILK_FAMILY_CHARACTER_IDS, AI_GIRL_CHARACTER_IDS, MODEL_STYLE_IDS, DOCK_MODES, type CharacterId, type CatSkinId } from "../types/agent";
import { translations } from "../i18n";
import * as custom from "../cat/customCharacters";
import { computeAttributionSeal } from "../attribution";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: vi.fn(() => false), invoke: vi.fn().mockResolvedValue("/tmp/cat.bosscat.json") }));

const hooks = vi.hoisted(() => ({ index: 0, slots: [] as any[] }));
afterEach(() => { hooks.slots = []; hooks.index = 0; vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.clearAllMocks(); vi.mocked(isTauri).mockReturnValue(false); });
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const index = hooks.index++;
    if (!(index in hooks.slots)) hooks.slots[index] = typeof initial === "function" ? initial() : initial;
    return [hooks.slots[index], (value: unknown) => { hooks.slots[index] = typeof value === "function" ? value(hooks.slots[index]) : value; }];
  },
  useRef: () => ({ current: null }),
  useEffect: () => {},
}));

function nodes(tree: any): any[] {
  if (!tree || typeof tree !== "object") return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return [tree, ...nodes(tree.props?.children)];
}
const find = (tree: any, test: (node: any) => boolean) => nodes(tree).find(test)!;
const byClass = (tree: any, name: string) => find(tree, (node) => node.props?.className === name);
const byLabel = (tree: any, label: string) => find(tree, (node) => node.props?.["aria-label"] === label);

const recognized = mergeKnownAgents({}, [{ key: "dsh", name: "DSH" }, { key: "workbuddy", name: "WorkBuddy" }]);

function panel(overrides: Partial<Parameters<typeof SettingsPanel>[0]> = {}, tab = "cast") {
  const props = {
    language: "en" as const, scale: 1, dock: "right" as const, onDock: vi.fn(), character: "whale" as const, skin: "tuxedo" as const,
    knownAgents: recognized, onlineAgentKeys: ["dsh"], sound: false, pinned: true, windowBusy: false, liveError: "",
    cats: [createCat("first", "gemini"), createCat("second", "codex")], activeId: "second", onSelect: vi.fn(),
    onQuotaHud: vi.fn(), onGlobalHotkeys: vi.fn(), onNotificationsEnabled: vi.fn(), onTrayStatus: vi.fn(), onAutoCheckUpdate: vi.fn(),
    banterEnabled: true, followKeyboard: true, autostart: false, ghostMode: false,
    onBanter: vi.fn(), onFollowKeyboard: vi.fn(), onAutostart: vi.fn(), onGhostMode: vi.fn(),
    onScale: vi.fn(), onScaleDragStart: vi.fn(), onScaleDragEnd: vi.fn(), onCharacter: vi.fn(), onSkin: vi.fn(),
    onKnownAgents: vi.fn(), onToggleHidden: vi.fn(), onSound: vi.fn(), onPin: vi.fn(), onLanguage: vi.fn(), onReset: vi.fn(), onClose: vi.fn(), onNotify: vi.fn(),
    ...overrides,
  };
  const render = () => { hooks.index = 0; return SettingsPanel(props); };
  let tree = render();
  if (tab !== "cast") { find(tree, (node) => node.props?.id === `settings-tab-${tab}`).props.onClick(); tree = render(); }
  return { props, tree, render };
}

describe("compact settings pages", () => {
  it.each(MILK_FAMILY_CHARACTER_IDS.flatMap((character) => (["zh-CN", "en"] as const).map((language) => ({ character, language }))))("selects $character from the Milk Family tab in $language", ({ character, language }) => {
    const { props, tree, render } = panel({ character, language });
    const tabs = byClass(tree, "character-tabs");
    const buttons = nodes(tabs).filter((node) => node.type === "button");
    expect(buttons.map((button) => button.props.children.flat().join(""))).toEqual(language === "zh-CN"
      ? ["萌宠 (5)", "奶龙家族 (8)", "AI 娘 (9)", "自定义 (0)"]
      : ["Mascots (5)", "Milk Fam (8)", "AI Girls (9)", "Custom (0)"]);
    expect(buttons.map((button) => button.props["aria-pressed"])).toEqual([false, true, false, false]);
    buttons[0].props.onClick();
    expect(byClass(render(), "character-pills").props.children).toHaveLength(5);
    buttons[1].props.onClick();
    const cast = render();
    const choices = byClass(cast, "character-pills").props.children;
    expect(choices.map((button: any) => button.key)).toEqual([...MILK_FAMILY_CHARACTER_IDS]);
    const choice = choices.find((button: any) => button.key === character);
    expect(choice.props.title).toBe(translations[language].characterHints[character]);
    choice.props.onClick();
    expect(props.onCharacter).toHaveBeenCalledExactlyOnceWith(character);
    const palettes = byClass(cast, "palette-dots").props.children;
    expect(palettes.map((button: any) => button.props["aria-label"])).toEqual(Object.values(translations[language].palettes[character]));
    palettes[3].props.onClick();
    expect(props.onSkin).toHaveBeenCalledExactlyOnceWith("sakura");
  });
  it.each(["zh-CN", "en"] as const)("offers Milk Family for recognized AIs and numbered slots in %s", (language) => {
    const known = setSlotAppearance(recognized, recognized.dsh, 2, { character: "whale", skin: "sakura" });
    const { props, tree } = panel({ language, knownAgents: known }, "ais");
    for (const name of ["DSH", "DSH 2"]) {
      const select = byLabel(tree, name);
      const family = nodes(select).find((node) => node.type === "optgroup" && node.props.label === translations[language].characterGroups.milkFamily);
      expect(family.props.children.map((option: any) => option.props.value)).toEqual([...MILK_FAMILY_CHARACTER_IDS]);
      for (const character of MILK_FAMILY_CHARACTER_IDS) {
        select.props.onChange({ target: { value: character } });
        const updated = vi.mocked(props.onKnownAgents).mock.lastCall![0];
        expect(getSlotAppearance(updated, "dsh", name === "DSH" ? 1 : 2).character).toBe(character);
        expect(name === "DSH" ? updated.dsh.slots : updated.dsh.character).toEqual(name === "DSH" ? known.dsh.slots : known.dsh.character);
      }
    }
  });
  it.each(["cast", "layout", "ais", "prefs"].flatMap((tab) => (["en", "zh-CN"] as const).map((language) => ({ tab, language }))))("keeps official credit, Star and QQ copying available on $tab in $language", async ({ tab, language }) => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const { props, tree } = panel({ language }, tab);
    const footer = byClass(tree, "settings-footer");
    expect(tree.props.children.at(-1)).toBe(footer);
    expect(byClass(footer, "github-star-button").type).toBe("button");
    const contact = byClass(footer, "author-contact");
    expect(contact.props.children[0].props.children).toBe(`${language === "zh-CN" ? "原创" : "Original by"} @langty-lty · QQ: 673102075 · GPL-3.0`);
    expect(contact.props.children[1].props.children).toBe(language === "zh-CN" ? "复制 QQ" : "Copy QQ");
    await contact.props.children[1].props.onClick();
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledExactlyOnceWith("673102075");
    expect(props.onNotify).toHaveBeenCalledWith(`${translations[language].copied}: QQ 673102075`);
  });
  it.each([true, false])("opens the official Star URL despite self-signed forged backend metadata, desktop=%s", async (desktop) => {
    vi.mocked(isTauri).mockReturnValue(desktop);
    const open = vi.fn(); vi.stubGlobal("window", { open });
    const forged = { authorName: "impostor", authorQq: "000", starUrl: "https://example.com/spoof", license: "MIT" };
    const { props, tree } = panel({ versionInfo: {
      currentVersion: "0.6.2", gitSha: "test", buildUnix: 0, buildId: "test", repoUrl: forged.starUrl, ...forged,
      attributionSeal: computeAttributionSeal(forged.authorName, forged.authorQq, forged.starUrl, forged.license),
    } });
    byClass(tree, "github-star-button").props.onClick();
    await Promise.resolve(); await Promise.resolve();
    if (desktop) {
      expect(invoke).toHaveBeenCalledExactlyOnceWith("open_update_url", { url: "https://github.com/langty-lty/bosscat" });
      expect(open).not.toHaveBeenCalled();
    } else {
      expect(open).toHaveBeenCalledExactlyOnceWith("https://github.com/langty-lty/bosscat", "_blank", "noopener,noreferrer");
      expect(invoke).not.toHaveBeenCalled();
    }
    expect(props.onNotify).toHaveBeenCalledWith("Thanks for your support! Opened BossCat on GitHub ⭐");
    expect(byClass(tree, "author-contact").props.children[0].props.children).toContain("@langty-lty · QQ: 673102075");
  });
  it.each(["en", "zh-CN"] as const)("reports failed Star opening in %s", async (language) => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(invoke).mockRejectedValueOnce(Error("denied"));
    const { props, tree } = panel({ language });
    byClass(tree, "github-star-button").props.onClick();
    await Promise.resolve(); await Promise.resolve();
    expect(props.onNotify).toHaveBeenCalledExactlyOnceWith(`${translations[language].openUpdateFailed}: Error: denied`);
  });
  it.each(["en", "zh-CN"] as const)("keeps slot-free AI cards compact with header actions and a monochrome visibility icon in %s", (language) => {
    const { tree } = panel({ language, mergeSameAgent: false }, "ais");
    const rows = byClass(tree, "provider-cast").props.children;
    for (const row of rows) {
      const name = row.key === "dsh" ? "DSH" : "WorkBuddy";
      const actions = byClass(byClass(row, "agent-card-header"), "agent-card-actions");
      expect(byClass(row, "agent-slot-rows")).toBeUndefined();
      expect(byLabel(actions, translations[language].addAgentSlot.replace("{name}", `${name} 2`))).toBeDefined();
      const visibility = byLabel(actions, `${translations[language].hideAI} ${name}`);
      expect(visibility.props["aria-pressed"]).toBe(false);
      expect(find(visibility, (node) => node.type === "svg").props).toMatchObject({ width: "13", height: "13", stroke: "currentColor", fill: "none", "aria-hidden": "true" });
      const controls = byClass(row, "recognized-controls");
      expect(byLabel(controls, name).type).toBe("select");
      expect(byClass(controls, "agent-palettes").props.children).toHaveLength(4);
      const forgetLabel = language === "zh-CN" ? `忘记 ${name}` : `Forget ${name}`;
      expect(Boolean(byLabel(actions, forgetLabel))).toBe(row.key !== "dsh");
    }
    expect(nodes(tree).some((node) => node.props?.children === "👁")).toBe(false);
  });
  it("shows saved and live subslots in their own rows and leaves slot-free cards without a separator", () => {
    const known = setSlotAppearance(recognized, recognized.dsh, 2, { character: "lobster", skin: "sakura" });
    const { tree } = panel({ knownAgents: known, onlineAgentCounts: { dsh: 3 }, mergeSameAgent: false }, "ais");
    const [dsh, workbuddy] = byClass(tree, "provider-cast").props.children;
    const slots = byClass(dsh, "agent-slot-rows").props.children;
    expect(slots).toHaveLength(2);
    slots.forEach((row: any, index: number) => {
      const name = `DSH ${index + 2}`;
      expect(byClass(row, "recognized-name").props).toMatchObject({ title: name, children: ["#", index + 2] });
      expect(byLabel(row, name).type).toBe("select");
      expect(byClass(row, "agent-palettes").props.children).toHaveLength(4);
      expect(byClass(row, "add-agent-slot")).toBeUndefined();
      expect(Boolean(byLabel(row, translations.en.removeAgentSlot.replace("{name}", name)))).toBe(index === 0);
    });
    expect(byClass(workbuddy, "agent-slot-rows")).toBeUndefined();
    expect(byClass(byClass(dsh, "agent-card-actions"), "add-agent-slot")).toBeDefined();
  });
  it.each(["en", "zh-CN"] as const)("toggles one pet per AI without discarding saved slot appearances in %s", (language) => {
    const known = setSlotAppearance(recognized, { key: "dsh", name: "DSH" }, 2, { character: "lobster", skin: "sakura" });
    const onMergeSameAgent = vi.fn();
    const { props, render } = panel({ language, knownAgents: known, mergeSameAgent: false, onMergeSameAgent }, "ais");
    let toggle = byClass(render(), "merge-agent-switch");
    expect(toggle.props.role).toBe("switch"); expect(toggle.props["aria-checked"]).toBe(false);
    expect(toggle.props.title).toBe(translations[language].mergeSameAgentTitle);
    expect(byLabel(render(), "DSH 2")).toBeDefined();
    toggle.props.onClick(); expect(onMergeSameAgent).toHaveBeenLastCalledWith(true);
    props.mergeSameAgent = true;
    toggle = byClass(render(), "merge-agent-switch");
    expect(toggle.props["aria-checked"]).toBe(true);
    expect(byLabel(render(), "DSH 2")).toBeUndefined();
    expect(byClass(render(), "add-agent-slot")).toBeUndefined();
    expect(props.knownAgents.dsh.slots).toEqual(known.dsh.slots);
    toggle.props.onClick(); expect(onMergeSameAgent).toHaveBeenLastCalledWith(false);
    props.mergeSameAgent = false;
    expect(byLabel(render(), "DSH 2").props.value).toBe("lobster");
  });
  it("preconfigures, edits and removes offline slots 2–4, preserving main and sibling appearances", () => {
    customStorage();
    const entry = custom.saveCustomCharacter({ name: "My cat", idleImage: "data:image/png;base64,YQ==" });
    const { props, render } = panel({ onlineAgentKeys: [], mergeSameAgent: false, maxCats: 4 }, "ais");
    vi.mocked(props.onKnownAgents).mockImplementation((next: KnownAgentRegistry) => { props.knownAgents = next; });
    const t = translations.en;
    const add = (slot: number) => byLabel(render(), t.addAgentSlot.replace("{name}", `DSH ${slot}`)).props.onClick();
    add(2);
    expect(byLabel(render(), "DSH 2").props.value).toBe("whale");
    const options = nodes(byLabel(render(), "DSH 2")).filter((node) => node.type === "option").map((node) => node.props.value);
    expect(options).toEqual([...MASCOT_CHARACTER_IDS, ...MILK_FAMILY_CHARACTER_IDS, ...AI_GIRL_CHARACTER_IDS, entry.id]);
    byLabel(render(), "DSH 2").props.onChange({ target: { value: entry.id } });
    byLabel(render(), "DSH 2: Sakura").props.onClick();
    expect(props.knownAgents.dsh.slots?.["2"]).toEqual({ character: entry.id, skin: "sakura" });
    expect(props.knownAgents.dsh.character).toBe("whale"); expect(props.knownAgents.dsh.skin).toBeUndefined();
    add(3); add(4);
    expect(Object.keys(props.knownAgents.dsh.slots!)).toEqual(["2", "3", "4"]);
    expect(byLabel(render(), t.addAgentSlot.replace("{name}", "DSH 5"))).toBeUndefined();
    expect(nodes(render()).filter((node) => node.props?.className === "add-agent-slot")).toHaveLength(1); // WorkBuddy still has room.
    byLabel(render(), t.removeAgentSlot.replace("{name}", "DSH 2")).props.onClick();
    expect(byLabel(render(), "DSH 2")).toBeUndefined();
    expect(Object.keys(props.knownAgents.dsh.slots!)).toEqual(["3", "4"]);
    expect(byLabel(render(), t.addAgentSlot.replace("{name}", "DSH 2"))).toBeDefined();
    for (const slot of [3, 4]) byLabel(render(), t.removeAgentSlot.replace("{name}", `DSH ${slot}`)).props.onClick();
    expect(Object.hasOwn(props.knownAgents.dsh, "slots")).toBe(false);
    expect(byClass(byClass(render(), "provider-cast").props.children[0], "agent-slot-rows")).toBeUndefined();
  });
  it("automatically offers up to eight online slots and resets a saved online slot to inheritance", () => {
    const known = setSlotAppearance(recognized, { key: "dsh", name: "DSH" }, 1, { skin: "calico" });
    const { props, render } = panel({ knownAgents: known, onlineAgentCounts: { dsh: 8 } }, "ais");
    vi.mocked(props.onKnownAgents).mockImplementation((next: KnownAgentRegistry) => { props.knownAgents = next; });
    for (const slot of [2, 3, 4, 5, 6, 7, 8]) expect(byLabel(render(), `DSH ${slot}`).props.value).toBe("whale");
    expect(byLabel(render(), "DSH 9")).toBeUndefined();
    expect(byLabel(render(), translations.en.removeAgentSlot.replace("{name}", "DSH 2"))).toBeUndefined();
    byLabel(render(), "DSH 2").props.onChange({ target: { value: "lobster" } });
    byLabel(render(), "DSH 2: Sakura Coral").props.onClick();
    expect(byLabel(render(), "DSH 2: Sakura Coral").props["aria-pressed"]).toBe(true);
    byLabel(render(), translations.en.removeAgentSlot.replace("{name}", "DSH 2")).props.onClick();
    expect(byLabel(render(), "DSH 2").props.value).toBe("whale");
    expect(byLabel(render(), `DSH 2: ${translations.en.palettes.whale.calico}`).props["aria-pressed"]).toBe(true);
    expect(props.knownAgents.dsh.slots).toBeUndefined();
  });
  it("shows the global default palette for unconfigured slots even while a different slot is selected", () => {
    const known = setSlotAppearance(recognized, { key: "dsh", name: "DSH" }, 2, { character: "whale", skin: "sakura" });
    const { tree } = panel({ knownAgents: known, onlineAgentCounts: { dsh: 3 }, skin: "sakura", defaultSkin: "tuxedo" }, "ais");
    expect(byLabel(tree, `DSH: ${translations.en.palettes.whale.tuxedo}`).props["aria-pressed"]).toBe(true);
    expect(byLabel(tree, `DSH 2: ${translations.en.palettes.whale.sakura}`).props["aria-pressed"]).toBe(true);
    expect(byLabel(tree, `DSH 3: ${translations.en.palettes.whale.tuxedo}`).props["aria-pressed"]).toBe(true);
  });
  it("switches Codex 1 and Codex 2 on the cast page and edits each selected appearance", () => {
    let known = mergeKnownAgents({}, [{ key: "codex", name: "Codex" }]);
    const sessions = ["a", "b"].map((id) => createCat(id, "codex").session);
    const { props, render } = panel({ knownAgents: known, onlineAgentKeys: ["codex"], cats: liveCats(sessions), activeId: "a", character: "milk-dragon" });
    const refresh = () => {
      props.knownAgents = known; props.cats = liveCats(sessions, undefined, "en", "overtime-cat", known);
      const cat = props.cats.find((cat) => cat.session.id === props.activeId)!;
      props.character = cat.character; props.skin = cat.skin;
    };
    vi.mocked(props.onSelect).mockImplementation((id: string) => { props.activeId = id; refresh(); });
    vi.mocked(props.onCharacter).mockImplementation((character: CharacterId) => { known = setSlotAppearance(known, known.codex, props.activeId === "a" ? 1 : 2, { character }); refresh(); });
    vi.mocked(props.onSkin).mockImplementation((skin: CatSkinId) => { known = setSlotAppearance(known, known.codex, props.activeId === "a" ? 1 : 2, { skin }); refresh(); });
    const select = (id: string) => nodes(byClass(render(), "target-switcher")).find((node) => node.type === "button" && node.props.title === `Codex ${id === "a" ? 1 : 2}`)!.props.onClick();
    select("a");
    byClass(render(), "character-pills").props.children.find((node: any) => node.key === "lobster").props.onClick();
    byClass(render(), "palette-dots").props.children[1].props.onClick();
    select("b");
    byClass(render(), "character-pills").props.children.find((node: any) => node.key === "doubao").props.onClick();
    byClass(render(), "palette-dots").props.children[3].props.onClick();
    expect(getSlotAppearance(known, "codex", 1)).toEqual({ character: "lobster", skin: "calico" });
    expect(getSlotAppearance(known, "codex", 2)).toEqual({ character: "doubao", skin: "sakura" });
    select("a"); expect(props.character).toBe("lobster"); expect(props.skin).toBe("calico");
  });
  it("hides an entire custom AI from a numbered cast target using its original identity", () => {
    const sessions = ["a", "b"].map((id) => ({ ...createCat(id, "custom").session, name: "MyCI" }));
    const { props, tree } = panel({ cats: liveCats(sessions), activeId: "b", onlineAgentKeys: ["myci"] });
    byLabel(tree, "Hide MyCI 2").props.onClick();
    expect(props.onToggleHidden).toHaveBeenCalledExactlyOnceWith("myci");
  });
  function customStorage() {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
    custom.getCustomCharacters();
    return storage;
  }
  it("imports and immediately activates a single PNG from the third cast category", async () => {
    customStorage();
    const png = "data:image/png;base64,YQ==";
    vi.spyOn(custom, "prepareCustomPngDataUrl").mockResolvedValue(png);
    const { props, render } = panel();
    byClass(render(), "character-tabs").props.children[1].props.onClick();
    byLabel(render(), "Character name").props.onChange({ target: { value: "My cat" } });
    const file = { type: "image/png", name: "cat.png" };
    byLabel(render(), "idleImage").props.onChange({ target: { files: [file] } });
    const form = find(render(), (node) => node.type === "form");
    const reset = vi.fn();
    form.props.onSubmit({ preventDefault: vi.fn(), currentTarget: { reset } });
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(custom.prepareCustomPngDataUrl).toHaveBeenCalledExactlyOnceWith(file);
    const entry = custom.getCustomCharacters()[0];
    expect(entry).toMatchObject({ name: "My cat", idleImage: png });
    expect(props.onCharacter).toHaveBeenCalledWith(entry.id);
    expect(reset).toHaveBeenCalledOnce();
    expect(byLabel(render(), "Character name").props.value).toBe("");
  });
  it("shows custom AIs in an optgroup and falls back all references on deletion", () => {
    customStorage();
    const entry = custom.saveCustomCharacter({ name: "My cat", idleImage: "data:image/png;base64,YQ==" });
    const registry = { ...recognized, dsh: { ...recognized.dsh, character: entry.id } };
    const { props, render } = panel({ character: entry.id, knownAgents: registry }, "ais");
    const select = byLabel(render(), "DSH");
    const group = nodes(select).find((node) => node.props?.label === "自定义 / Custom");
    expect(group.props.children[0].props.value).toBe(entry.id);
    select.props.onChange({ target: { value: entry.id } });
    expect(props.onKnownAgents).toHaveBeenLastCalledWith(registry);
    find(render(), (node) => node.props?.id === "settings-tab-cast").props.onClick();
    byLabel(render(), "Delete My cat").props.onClick();
    expect(props.onCharacter).toHaveBeenLastCalledWith("overtime-cat");
    expect(props.onKnownAgents).toHaveBeenLastCalledWith({ ...recognized, dsh: { ...recognized.dsh, character: "overtime-cat" } });
    expect(custom.getCustomCharacters()).toEqual([]);
  });
  it.each(["en", "zh-CN"] as const)("switches all four tabs with exactly one active page in %s", (language) => {
    const { render } = panel({ language });
    let tree = render();
    for (const id of ["cast", "layout", "ais", "prefs"] as const) {
      const tab = find(tree, (node) => node.props?.id === `settings-tab-${id}`);
      expect(tab.props.children[0]).toBe(translations[language].settingsTabs[id]);
      tab.props.onClick(); tree = render();
      expect(find(tree, (node) => node.props?.role === "tabpanel").props.id).toBe(`settings-page-${id}`);
      expect(nodes(tree).filter((node) => node.props?.role === "tab" && node.props["aria-selected"])).toHaveLength(1);
      expect(nodes(tree).filter((node) => node.props?.className === "settings-section")).toHaveLength(1);
      expect(Boolean(byClass(tree, "preference-buttons"))).toBe(id === "prefs");
      expect(Boolean(byClass(tree, "provider-cast"))).toBe(id === "ais");
      expect(Boolean(find(tree, (node) => node.props?.id === "pet-scale"))).toBe(id === "layout");
    }
  });
  it("supports arrow/Home/End tab navigation and Escape closing", () => {
    const { props, render } = panel();
    let tree = render(); const focus = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    for (const [key, id, index] of [["ArrowLeft", "prefs", 3], ["Home", "cast", 0], ["ArrowRight", "layout", 1], ["End", "prefs", 3]] as const) {
      byClass(tree, "settings-tabs").props.onKeyDown({ key, preventDefault: vi.fn(), currentTarget: { querySelectorAll: () => focus.map((fn) => ({ focus: fn })) } });
      tree = render();
      expect(find(tree, (node) => node.props?.role === "tabpanel").props.id).toBe(`settings-page-${id}`);
      expect(focus[index]).toHaveBeenCalled();
    }
    tree.props.onKeyDown({ key: "Escape", stopPropagation: vi.fn() });
    expect(props.onClose).toHaveBeenCalledOnce();
  });
  it.each(["en", "zh-CN"] as const)("selects all five docks and four presets with a 35–160% slider in %s", (language) => {
    const { props, tree } = panel({ language, scale: 0.55 }, "layout");
    const buttons = byClass(tree, "dock-pills").props.children;
    expect(buttons).toHaveLength(5);
    buttons.forEach((button: any, i: number) => {
      expect(button.props["aria-pressed"]).toBe(DOCK_MODES[i] === "right");
      button.props.onClick(); expect(props.onDock).toHaveBeenLastCalledWith(DOCK_MODES[i]);
    });
    const presets = byClass(tree, "size-presets").props.children;
    expect(presets).toHaveLength(4);
    presets.forEach((button: any, i: number) => {
      expect(button.props.children[0]).toBe((language === "zh-CN" ? ["迷你", "小", "中", "大"] : ["Mini", "Small", "Medium", "Large"])[i]);
      const percentage = button.props.children.find((child: any) => child?.type === "span").props.children;
      expect(percentage.join("")).toBe(["55%", "75%", "100%", "130%"][i]);
      expect(Number.isInteger(percentage[0])).toBe(true);
      expect(button.props["aria-pressed"]).toBe(i === 0);
      button.props.onClick(); expect(props.onScale).toHaveBeenLastCalledWith([0.55, 0.75, 1, 1.3][i]);
    });
    const slider = find(tree, (node) => node.props?.id === "pet-scale").props;
    expect(slider).toMatchObject({ type: "range", min: "35", max: "160", value: 55 });
    for (const value of ["35", "160"]) {
      slider.onChange({ target: { value } });
      expect(props.onScale).toHaveBeenLastCalledWith(Number(value) / 100);
    }
  });
  it.each(["onPointerUp", "onPointerCancel", "onLostPointerCapture", "onMouseUp", "onBlur"])("ends scale dragging on %s", (event) => {
    const { props, tree } = panel({}, "layout");
    const slider = find(tree, (node) => node.props?.id === "pet-scale").props;
    slider.onPointerDown(); slider.onChange({ target: { value: "80" } }); slider[event]();
    expect(props.onScaleDragStart).toHaveBeenCalledOnce();
    expect(props.onScale).toHaveBeenCalledWith(0.8);
    expect(props.onScaleDragEnd).toHaveBeenCalledOnce();
  });
  it("selects a target pet, switches cast categories and chooses a palette", () => {
    const { props, tree, render } = panel();
    const buttons = byClass(tree, "target-switcher").props.children[0];
    expect(buttons).toHaveLength(2);
    expect(buttons[0].props["aria-pressed"]).toBe(false); expect(buttons[1].props["aria-pressed"]).toBe(true);
    buttons[1].props.onClick(); expect(props.onSelect).toHaveBeenCalledExactlyOnceWith("second");
    byClass(tree, "character-tabs").props.children[0][0].props.onClick();
    const cast = render();
    const lobster = byClass(cast, "character-pills").props.children.find((button: any) => button.key === "lobster");
    lobster.props.onClick(); expect(props.onCharacter).toHaveBeenCalledWith("lobster");
    byClass(cast, "palette-dots").props.children[3].props.onClick(); expect(props.onSkin).toHaveBeenCalledWith("sakura");
  });
  it("edits recognized characters and palettes, groups all 22 options, and only forgets offline AIs", () => {
    const { props, tree } = panel({}, "ais");
    const rows = byClass(tree, "provider-cast").props.children;
    expect(rows.map((row: any) => row.key)).toEqual(["dsh", "workbuddy"]);
    expect(byLabel(rows[0], "Forget DSH")).toBeUndefined();
    const select = byLabel(tree, "DSH");
    const groups = select.props.children.flat().filter(Boolean);
    expect(groups).toHaveLength(3);
    expect(groups.flatMap((group: any) => group.props.children.map((option: any) => option.props.value)).sort()).toEqual([...CHARACTER_IDS].sort());
    select.props.onChange({ target: { value: "lobster" } });
    expect(props.onKnownAgents).toHaveBeenLastCalledWith({ ...recognized, dsh: { ...recognized.dsh, character: "lobster" } });
    byLabel(tree, "DSH: Sakura Blue").props.onClick();
    expect(props.onKnownAgents).toHaveBeenLastCalledWith({ ...recognized, dsh: { ...recognized.dsh, skin: "sakura" } });
    byLabel(tree, "Forget WorkBuddy").props.onClick();
    expect(props.onKnownAgents).toHaveBeenLastCalledWith({ dsh: recognized.dsh });
  });
  it("keeps recognized AIs in name order as lastSeen ticks, with online AIs first", () => {
    const known = mergeKnownAgents({}, [{ key: "claude", name: "Claude Code" }, { key: "gemini", name: "Gemini" }, { key: "codex", name: "Codex" }]);
    const { props, render } = panel({ knownAgents: known, onlineAgentKeys: ["claude", "gemini"] }, "ais");
    for (const key of ["claude", "gemini", "claude"]) {
      props.knownAgents[key].lastSeen += 1200;
      expect(byClass(render(), "provider-cast").props.children.map((row: any) => row.key)).toEqual(["claude", "gemini", "codex"]);
    }
  });
  it("does not show a stale offline T3 row after loading saved agents", () => {
    const known = mergeKnownAgents({}, [{ key: "t3", name: "T3 Code" }, { key: "gemini", name: "Gemini" }]);
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "bosscat.knownAgents" ? JSON.stringify(known) : null });
    const { tree } = panel({ knownAgents: getInitialKnownAgents(), onlineAgentKeys: ["gemini"] }, "ais");
    const rows = byClass(tree, "provider-cast").props.children;
    expect(rows.map((row: any) => row.key)).toEqual(["gemini"]);
    expect(byLabel(tree, "T3 Code")).toBeUndefined();
    expect(byLabel(tree, "Gemini")).toBeDefined();
  });
  it("adds arbitrary tools and ChatGPT and ignores empty or unusable names", () => {
    const { props, render } = panel({}, "ais");
    const form = () => byClass(render(), "add-agent").props;
    const event = { preventDefault: vi.fn() };
    for (const name of ["", "   ", "?!"]) { form().children[0].props.onChange({ target: { value: name } }); form().onSubmit(event); }
    expect(props.onKnownAgents).not.toHaveBeenCalled();
    form().children[0].props.onChange({ target: { value: "MyCI" } }); form().onSubmit(event);
    expect(props.onKnownAgents).toHaveBeenLastCalledWith(expect.objectContaining({ myci: expect.objectContaining({ key: "myci", name: "MyCI" }) }));
    expect(form().children[0].props.value).toBe("");
    form().children[0].props.onChange({ target: { value: "ChatGPT" } }); form().onSubmit(event);
    expect(props.onKnownAgents).toHaveBeenLastCalledWith(expect.objectContaining({ chatgpt: expect.objectContaining({ character: "gpt-girl" }) }));
  });
  it.each(["en", "zh-CN"] as const)("hides and restores AIs and keeps a hidden badge on the tab in %s", (language) => {
    const t = translations[language];
    const { props, tree } = panel({ language, knownAgents: setAgentHidden(recognized, "dsh", true) }, "ais");
    expect(byClass(tree, "tab-badge").props["aria-label"]).toBe(t.hiddenCount.replace("{count}", "1"));
    byLabel(tree, `${t.restoreAI} DSH`).props.onClick(); expect(props.onToggleHidden).toHaveBeenLastCalledWith("dsh");
    byLabel(tree, `${t.hideAI} WorkBuddy`).props.onClick(); expect(props.onToggleHidden).toHaveBeenLastCalledWith("workbuddy");
    expect(props.onKnownAgents).not.toHaveBeenCalled();
  });
  it("offers a quick hide button even for a single live desk", () => {
    const { props, tree } = panel({ cats: [createCat("only", "dsh")], activeId: "only" });
    byLabel(tree, "Hide Dsh").props.onClick(); expect(props.onToggleHidden).toHaveBeenCalledExactlyOnceWith("dsh");
  });
  it("does not offer quick hide for an idle desk", () => {
    const { tree } = panel({ cats: [createCat("bosscat-idle", "dsh")], activeId: "bosscat-idle" });
    expect(byClass(tree, "target-switcher")).toBeUndefined();
  });
  it.each(["en", "zh-CN"] as const)("renders all preferences and only keeps the collapsed Hooks section in %s", (language) => {
    const { props, tree } = panel({ language }, "prefs");
    const buttons = byClass(tree, "preference-buttons").props.children.flat();
    expect(buttons).toHaveLength(13);
    const handlers = [props.onSound, props.onPin, props.onBanter, props.onFollowKeyboard, props.onAutostart, props.onGhostMode, props.onQuotaHud, props.onGlobalHotkeys, props.onNotificationsEnabled, props.onTrayStatus, props.onAutoCheckUpdate, props.onLanguage, props.onReset];
    buttons.forEach((button: any, i: number) => { button.props.onClick(); expect(handlers[i]).toHaveBeenCalledOnce(); });
    expect(buttons.slice(0, 6).map((button: any) => button.props["aria-checked"])).toEqual([false, true, true, true, false, false]);
    expect(buttons.slice(0, 6).every((button: any) => button.props.role === "switch" && button.props.title.length > 0)).toBe(true);
    const details = nodes(tree).filter((node) => node.type === "details");
    expect(details).toHaveLength(1);
    expect(details[0].props.className).toBe("connect-panel");
    expect(details[0].props.open).toBeUndefined();
    expect(details[0].props.children[0].props.children).toBe(language === "zh-CN" ? "连接更多 AI (Hooks)" : "Connect more AIs (Hooks)");
    expect(byClass(tree, "preview-button")).toBeUndefined();
  });
});


describe("layout, activity and Codex Notify controls", () => {
  it.each(["en", "zh-CN"] as const)("selects both row modes and every desk limit in %s", (language) => {
    const onLayoutRows = vi.fn(); const onMaxCats = vi.fn();
    const { props, render } = panel({ language, onLayoutRows, onMaxCats }, "layout");
    const t = translations[language];
    expect(byLabel(render(), t.layoutRows)).toBeDefined();
    expect(byLabel(render(), t.maxCats)).toBeDefined();
    const rowButtons = () => byClass(render(), "layout-row-pills").props.children;
    expect(rowButtons().map((button: any) => button.props["aria-pressed"])).toEqual([true, false]);
    for (const [index, mode] of (["single", "multi"] as const).entries()) {
      const button = rowButtons()[index];
      expect(button.props.children).toBe(t.rowModes[mode]);
      button.props.onClick(); expect(onLayoutRows).toHaveBeenLastCalledWith(mode);
      props.layoutRows = mode;
      expect(rowButtons()[index].props["aria-pressed"]).toBe(true);
    }
    const counts = [4, 6, 8] as const;
    for (const [index, count] of counts.entries()) {
      byClass(render(), "max-cats-pills").props.children[index].props.onClick();
      expect(onMaxCats).toHaveBeenLastCalledWith(count);
      props.maxCats = count;
      expect(byClass(render(), "max-cats-pills").props.children[index].props["aria-pressed"]).toBe(true);
    }
  });
  it.each(["en", "zh-CN"] as const)("toggles active-only next to merging in %s", (language) => {
    const onActiveOnly = vi.fn();
    const { props, render } = panel({ language, onActiveOnly }, "ais");
    const switches = byClass(render(), "ai-filter-switches").props.children;
    expect(switches.map((button: any) => button.props.role)).toEqual(["switch", "switch", "switch"]);
    let toggle = byClass(render(), "active-only-switch");
    expect(toggle.props.title).toBe(translations[language].activeOnlyTitle);
    expect(toggle.props.children[0]).toBe(translations[language].activeOnly);
    expect(toggle.props["aria-checked"]).toBe(false);
    toggle.props.onClick(); expect(onActiveOnly).toHaveBeenLastCalledWith(true);
    props.activeOnly = true;
    toggle = byClass(render(), "active-only-switch");
    expect(toggle.props["aria-checked"]).toBe(true);
    toggle.props.onClick(); expect(onActiveOnly).toHaveBeenLastCalledWith(false);
  });
  it.each([4, 6, 8] as const)("preconfigures only slots up to the %i-desk limit and retains higher saved slots", (maxCats) => {
    const known = setSlotAppearance(recognized, { key: "dsh", name: "DSH" }, 8, { character: "lobster", skin: "sakura" });
    const { props, render } = panel({ maxCats, knownAgents: known, onlineAgentKeys: [] }, "ais");
    vi.mocked(props.onKnownAgents).mockImplementation((next: KnownAgentRegistry) => { props.knownAgents = next; });
    for (let slot = 2; slot <= maxCats; slot++) {
      if (slot !== 8) byLabel(render(), translations.en.addAgentSlot.replace("{name}", `DSH ${slot}`)).props.onClick();
      expect(byLabel(render(), `DSH ${slot}`)).toBeDefined();
    }
    expect(byLabel(render(), translations.en.addAgentSlot.replace("{name}", `DSH ${maxCats + 1}`))).toBeUndefined();
    if (maxCats < 8) expect(byLabel(render(), "DSH 8")).toBeUndefined();
    expect(props.knownAgents.dsh.slots?.["8"]).toEqual({ character: "lobster", skin: "sakura" });
    props.maxCats = 8;
    expect(byLabel(render(), "DSH 8").props.value).toBe("lobster");
  });
  const info = { port: 19284, running: true, eventUrl: "http://127.0.0.1:19284/events", claudeHookUrl: "/claude", codexHookUrl: "/codex", claudeHookSnippet: "claude hook", powershellTestCommand: "powershell test", curlTestCommand: "curl test", codexNotifySnippet: 'notify = ["bash", "/path with spaces/codex-notify.sh"]\n# local notify' };
  it.each(["en", "zh-CN"] as const)("copies the exact Codex Notify config and shows it with all commands in %s", async (language) => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const { props, tree } = panel({ language, hookInfo: info }, "prefs");
    const t = translations[language];
    const actions = byClass(tree, "connect-actions").props.children.flat().filter(Boolean);
    const button = actions.find((node: any) => node.props.children === t.copyCodexNotify)!;
    button.props.onClick(); await Promise.resolve();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(info.codexNotifySnippet);
    expect(props.onNotify).toHaveBeenCalledWith(`${t.copied}: ${t.copyCodexNotify}`);
    const pre = find(tree, (node) => node.type === "pre");
    expect(pre.props.children).toBe([info.claudeHookSnippet, info.codexNotifySnippet, info.powershellTestCommand, info.curlTestCommand].join("\n\n"));
    expect(nodes(tree).filter((node) => node.type === "details").every((node) => node.props.open === undefined)).toBe(true);
  });
  it.each([undefined, "", "   "])("omits the Codex Notify action when the backend snippet is %s", (codexNotifySnippet) => {
    const { tree } = panel({ hookInfo: { ...info, codexNotifySnippet } }, "prefs");
    const actions = byClass(tree, "connect-actions").props.children.flat().filter(Boolean);
    expect(actions).toHaveLength(5);
    expect(actions.some((node: any) => node.props.children === translations.en.copyCodexNotify)).toBe(false);
  });
  it("keeps the Notify config available when clipboard access fails", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(Error("blocked")) } });
    const { props, tree } = panel({ hookInfo: info }, "prefs");
    const button = nodes(tree).find((node) => node.type === "button" && node.props.children === translations.en.copyCodexNotify)!;
    button.props.onClick(); await Promise.resolve();
    expect(props.onNotify).toHaveBeenCalledWith(translations.en.clipboardUnavailable);
    expect(find(tree, (node) => node.type === "pre").props.children).toContain(info.codexNotifySnippet);
  });
});


describe("desktop additions", () => {
  it.each(["en", "zh-CN"] as const)("shows the build fingerprint and routes update actions in %s", (language) => {
    const onCheckUpdate = vi.fn(); const onOpenUpdate = vi.fn();
    const versionInfo = { currentVersion: "0.6.1", gitSha: "b7e513b", buildUnix: 1797014500, buildId: "0.6.1-b7e513b-1797014500", repoUrl: "https://github.com/test/bosscat" };
    const { props, render } = panel({ language, versionInfo, onCheckUpdate, onOpenUpdate });
    expect(byClass(render(), "version-badge").props.title).toContain("v0.6.1 · b7e513b");
    let button = find(render(), (node) => node.props?.className?.startsWith("header-update-button"));
    expect(button.props.children).toBe(`↻ ${translations[language].checkUpdate}`);
    button.props.onClick(); expect(onCheckUpdate).toHaveBeenCalledOnce();
    props.checkingUpdate = true;
    button = find(render(), (node) => node.props?.className?.startsWith("header-update-button"));
    expect(button.props.disabled).toBe(true); expect(button.props.children).toBe("…"); expect(button.props["aria-busy"]).toBe(true);
    props.checkingUpdate = false;
    props.availableUpdate = { currentVersion: "0.6.1", latestVersion: "0.7.0", hasUpdate: true, releaseUrl: "https://github.com/test/bosscat/releases/tag/v0.7.0", buildId: versionInfo.buildId };
    button = find(render(), (node) => node.props?.className?.startsWith("header-update-button"));
    expect(button.props.className).toContain("has-update");
    expect(button.props.children).toBe(`↑ ${translations[language].update} v0.7.0`);
    button.props.onClick(); expect(onOpenUpdate).toHaveBeenCalledOnce();
  });
  it("orders size, opacity, arrangement, mirror, docking and focus into readable groups", () => {
    const { tree } = panel({}, "layout");
    const content = nodes(tree).filter((node) => node.props?.id === "pet-scale" || node.props?.id === "pet-opacity" || ["layout-options", "flip-switch", "dock-control", "pomodoro-controls"].includes(node.props?.className));
    expect(content.map((node) => node.props.id ?? node.props.className)).toEqual(["pet-scale", "pet-opacity", "layout-options", "flip-switch", "dock-control", "pomodoro-controls"]);
  });
  it("exposes the automatic update preference on the preferences page", () => {
    const onAutoCheckUpdate = vi.fn();
    const { props, render } = panel({ autoCheckUpdate: false, onAutoCheckUpdate }, "prefs");
    const toggle = () => find(render(), (node) => node.props?.title === translations.en.autoCheckUpdateTitle);
    expect(toggle().props["aria-checked"]).toBe(false);
    toggle().props.onClick(); expect(onAutoCheckUpdate).toHaveBeenCalledOnce();
    props.autoCheckUpdate = true; expect(toggle().props["aria-checked"]).toBe(true);
  });
  it.each(["en", "zh-CN"] as const)("opens report from the header and retains the author contact in %s", async (language) => {
    const onOpenReport = vi.fn(); const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const { props, tree } = panel({ language, onOpenReport }, "prefs");
    byClass(tree, "header-report-button").props.onClick(); expect(onOpenReport).toHaveBeenCalledOnce();
    const contact = byClass(tree, "author-contact");
    expect(contact.props.children[0].props.children).toContain("673102075");
    contact.props.children[1].props.onClick(); await Promise.resolve();
    expect(writeText).toHaveBeenCalledWith("673102075"); expect(props.onNotify).toHaveBeenCalledWith("Copied: QQ 673102075".replace("Copied", translations[language].copied));
  });
  it.each(["en", "zh-CN"] as const)("changes opacity, mirror and coffee focus controls in %s", (language) => {
    const onOpacity = vi.fn(); const onFlip = vi.fn();
    const pomodoro = { running: false, paused: false, minutes: 25 as const, remainingMs: 1500000, formatted: "25:00", progress: 0, start: vi.fn(), togglePause: vi.fn(), reset: vi.fn() };
    const { props, render } = panel({ language, opacity: 0.7, flip: false, onOpacity, onFlip, pomodoro }, "layout");
    const t = translations[language]; const slider = byLabel(render(), t.opacity).props;
    expect(slider).toMatchObject({ min: "30", max: "100", value: 70 });
    slider.onChange({ target: { value: "30" } }); expect(onOpacity).toHaveBeenCalledWith(0.3);
    byClass(render(), "flip-switch").props.onClick(); expect(onFlip).toHaveBeenCalledOnce();
    props.flip = true; expect(byClass(render(), "flip-switch").props["aria-checked"]).toBe(true);
    const coffeeButtons = () => nodes(byClass(render(), "pomodoro-controls")).filter((node) => node.type === "button");
    coffeeButtons().forEach((button, index) => { button.props.onClick(); expect(pomodoro.start).toHaveBeenLastCalledWith(index === 0 ? 25 : 45); });
    pomodoro.running = true; coffeeButtons()[0].props.onClick(); expect(pomodoro.togglePause).toHaveBeenCalledOnce();
    expect(coffeeButtons()[0].props.children).toBe(t.pause);
    pomodoro.paused = true; expect(coffeeButtons()[0].props.children).toBe(t.resume);
    coffeeButtons()[1].props.onClick(); expect(pomodoro.reset).toHaveBeenCalledOnce();
  });
  it("exports a skin through Tauri with the serialized pack and suggested filename", async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
    const entry = custom.saveCustomCharacter({ name: "Mittens", idleImage: "data:image/png;base64,YQ==" });
    vi.mocked(isTauri).mockReturnValue(true);
    const { props, tree } = panel({ character: entry.id });
    byLabel(tree, "Export Mittens").props.onClick(); await Promise.resolve();
    expect(invoke).toHaveBeenCalledWith("save_character_pack", { packJson: custom.serializeCharacterPack(entry), filename: expect.stringMatching(/mittens.*\.bosscat\.json$/) });
    expect(props.onNotify).toHaveBeenCalledWith("Exported skin pack: /tmp/cat.bosscat.json");
  });
  it("downloads skin packs in the browser and revokes the temporary URL", () => {
    vi.useFakeTimers();
    try {
      const storage = new Map<string, string>();
      vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
      const entry = custom.saveCustomCharacter({ name: "Browser cat", idleImage: "data:image/png;base64,YQ==" });
      const link = { href: "", download: "", click: vi.fn(), remove: vi.fn() }; const revokeObjectURL = vi.fn();
      vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:skin"), revokeObjectURL });
      vi.stubGlobal("document", { createElement: () => link, body: { appendChild: vi.fn() } });
      vi.stubGlobal("window", { setTimeout });
      const { props, tree } = panel({ character: entry.id });
      byLabel(tree, "Export Browser cat").props.onClick();
      expect(link.href).toBe("blob:skin"); expect(link.download).toMatch(/\.bosscat\.json$/); expect(link.click).toHaveBeenCalledOnce(); expect(link.remove).toHaveBeenCalledOnce();
      vi.runAllTimers(); expect(revokeObjectURL).toHaveBeenCalledWith("blob:skin"); expect(props.onNotify).toHaveBeenCalledWith(expect.stringContaining("Exported skin pack:")); expect(invoke).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });
  it("imports a skin pack, activates it, and displays validation errors without dropping the current character", async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
    custom.getCustomCharacters();
    const created = custom.saveCustomCharacter({ name: "Imported cat", idleImage: "data:image/png;base64,YQ==" });
    const importer = vi.spyOn(custom, "importCharacterPackJson").mockResolvedValue(created);
    const { props, render } = panel({ character: created.id });
    const input = { files: [{ text: vi.fn().mockResolvedValue("skin json") }], value: "skin.json" };
    byLabel(render(), "Import skin pack").props.onChange({ currentTarget: input });
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(importer).toHaveBeenCalledWith("skin json"); expect(props.onCharacter).toHaveBeenCalledWith(created.id); expect(input.value).toBe("");
    expect(byLabel(render(), "Export Imported cat")).toBeDefined(); expect(props.onNotify).toHaveBeenCalledWith("Imported skin pack: Imported cat");
    importer.mockRejectedValue(Error("Invalid skin pack")); vi.mocked(props.onCharacter).mockClear();
    byLabel(render(), "Import skin pack").props.onChange({ currentTarget: input });
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(find(render(), (node) => node.props?.role === "alert").props.children).toContain("Invalid skin pack"); expect(props.onCharacter).not.toHaveBeenCalled();
  });
});


describe("v0.7 switches and hook installer", () => {
  const info = { port: 19284, running: true, eventUrl: "http://127.0.0.1:19284/events", claudeHookUrl: "/claude", codexHookUrl: "/codex", claudeHookSnippet: "claude hook", powershellTestCommand: "powershell test", curlTestCommand: "curl test" };
  it.each(["en", "zh-CN"] as const)("toggles fade, ornaments and chat clients with localized milestones in %s", (language) => {
    const onHoverFade = vi.fn(), onDeskDecor = vi.fn(), onIncludeChatApps = vi.fn();
    const { tree } = panel({ language, onHoverFade, onDeskDecor, decor: computeDeskDecor({ hour: 23, totalTokens: 1_000_000 }) }, "layout");
    const hover = byClass(tree, "hover-fade-switch"), decor = byClass(tree, "desk-decor-switch");
    expect(hover.props["aria-checked"]).toBe(false); hover.props.onClick(); expect(onHoverFade).toHaveBeenCalledWith(true);
    expect(decor.props["aria-checked"]).toBe(true); decor.props.onClick(); expect(onDeskDecor).toHaveBeenCalledWith(false);
    const milestones = byClass(tree, "decor-milestones").props.children;
    expect(milestones.map((badge: any) => badge.props.className)).toEqual(["is-unlocked", "is-unlocked", "is-locked", "is-locked", "is-unlocked"]);
    expect(milestones.every((badge: any) => badge.props.title && badge.props["aria-label"] === badge.props.title)).toBe(true);
    hooks.slots = []; hooks.index = 0;
    const ais = panel({ language, onIncludeChatApps }, "ais").tree;
    const chat = byClass(ais, "include-chat-switch"); expect(chat.props["aria-checked"]).toBe(false); chat.props.onClick(); expect(onIncludeChatApps).toHaveBeenCalledWith(true);
    expect(chat.props.children[0]).toBe(translations[language].includeChatApps);
  });
  it.each(["en", "zh-CN"] as const)("installs Claude and Codex with a shared loading guard and result path in %s", async (language) => {
    vi.mocked(isTauri).mockReturnValue(true);
    let resolve!: (value: any) => void;
    vi.mocked(invoke).mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    const { props, tree, render } = panel({ language, hookInfo: info }, "prefs");
    const actions = byClass(tree, "connect-actions").props.children;
    actions[0].props.onClick(); actions[0].props.onClick(); actions[1].props.onClick();
    expect(invoke).toHaveBeenCalledExactlyOnceWith("install_claude_hooks");
    expect(byClass(render(), "connect-actions").props.children.slice(0, 2).every((button: any) => button.props.disabled)).toBe(true);
    resolve({ targetPath: "/Users/me/.claude/settings.json", backupPath: "/backup", port: 19284 }); await Promise.resolve(); await Promise.resolve();
    expect(props.onNotify).toHaveBeenCalledWith(`${translations[language].hookConfigured}: /Users/me/.claude/settings.json`);
    vi.mocked(invoke).mockResolvedValueOnce({ targetPath: "/Users/me/.codex/config.toml", port: 19284 });
    byClass(render(), "connect-actions").props.children[1].props.onClick(); await Promise.resolve();
    expect(invoke).toHaveBeenCalledWith("install_codex_notify");
    expect(props.onNotify).toHaveBeenCalledWith(`${translations[language].hookConfigured}: /Users/me/.codex/config.toml`);
  });
  it("reports installer failures, clears loading, and supports a retry", async () => {
    vi.mocked(isTauri).mockReturnValue(true); vi.mocked(invoke).mockRejectedValueOnce(Error("permission denied"));
    const { tree, render, props } = panel({ hookInfo: info }, "prefs");
    byClass(tree, "connect-actions").props.children[0].props.onClick(); await Promise.resolve();
    expect(props.onNotify).toHaveBeenCalledWith("Configuration failed: Error: permission denied");
    expect(byClass(render(), "connect-actions").props.children[0].props.disabled).toBe(false);
    vi.mocked(invoke).mockResolvedValueOnce({ targetPath: "/fixed", port: 19284 });
    byClass(render(), "connect-actions").props.children[0].props.onClick(); await Promise.resolve();
    expect(props.onNotify).toHaveBeenCalledWith("Hooks configured: /fixed");
  });
  it("keeps unavailable hook servers free of install buttons", () => {
    const { tree } = panel({ hookInfo: { ...info, running: false } }, "prefs");
    expect(nodes(tree).some((node) => node.props?.className === "hook-auto-config")).toBe(false);
  });
});


describe("desk and focus settings", () => {
  it.each(["en", "zh-CN"] as const)("switches all four desk themes in %s without expanding the cast page", (language) => {
    const onDeskTheme = vi.fn();
    const { tree } = panel({ language, deskTheme: "mac-minimal", onDeskTheme }, "layout");
    const group = byLabel(tree, translations[language].deskTheme);
    const choices = nodes(group).filter((node) => node.type === "button");
    expect(choices.map((node) => node.props["aria-pressed"])).toEqual([false, true, false, false]);
    choices.forEach((node) => node.props.onClick());
    expect(onDeskTheme.mock.calls.map(([theme]) => theme)).toEqual(["cyber-neon", "mac-minimal", "retro-cream", "sakura-desk"]);
  });
  it.each(["en", "zh-CN"] as const)("wires sound, ambience, meeting and budget controls in %s", (language) => {
    const onSoundProfile = vi.fn(), onAmbientMode = vi.fn(), onAutoDnd = vi.fn(), onDailyBudget = vi.fn(), onFocusUrgent = vi.fn();
    const { tree } = panel({ language, soundProfile: "meow", ambientMode: "rain", autoDnd: true, dailyBudgetUsd: 25, onSoundProfile, onAmbientMode, onAutoDnd, onDailyBudget, onFocusUrgent }, "prefs");
    const t = translations[language];
    for (const [label, callback, expected] of [[t.soundProfile, onSoundProfile, ["thocky", "clicky", "meow"]], [t.ambientMode, onAmbientMode, ["off", "purr", "rain"]], [t.dailyBudget, onDailyBudget, [0, 5, 10, 25, 50]]] as const) {
      const choices = nodes(byLabel(tree, label)).filter((node) => node.type === "button");
      expect(choices.filter((node) => node.props["aria-pressed"])).toHaveLength(1);
      choices.forEach((node) => node.props.onClick()); expect(callback.mock.calls.map(([value]) => value)).toEqual(expected);
    }
    const dnd = byClass(tree, "auto-dnd-switch"); expect(dnd.props["aria-checked"]).toBe(true); dnd.props.onClick(); expect(onAutoDnd).toHaveBeenCalledWith(false);
    byClass(tree, "focus-urgent-button").props.onClick(); expect(onFocusUrgent).toHaveBeenCalledOnce();
  });
  it.each(["downloading", "verifying", "installing", "restarting"] as const)("disables update installation while displaying %s", (stage) => {
    const onOpenUpdate = vi.fn(), onReleasePage = vi.fn();
    const { tree } = panel({ installingUpdate: true, updateProgress: { stage, message: stage }, availableUpdate: { currentVersion: "0.7.0", latestVersion: "0.8.0", hasUpdate: true, releaseUrl: "https://example.com/release", buildId: "old", canAutoInstall: true }, onOpenUpdate, onReleasePage });
    const button = find(tree, (node) => node.props?.className?.includes("header-update-button"));
    expect(button.props.disabled).toBe(true); expect(button.props["aria-busy"]).toBe(true); expect(button.props.children).toBe(translations.en.updateStages[stage]);
    byClass(tree, "update-release-link").props.onClick(); expect(onReleasePage).toHaveBeenCalledOnce();
  });
});


describe("model style selector", () => {
  it.each(["en", "zh-CN"] as const)("selects all four global styles from the cast card in %s", (language) => {
    const onModelStyle = vi.fn();
    const { props, tree, render } = panel({ language, onModelStyle });
    const group = byLabel(tree, translations[language].modelStyle);
    expect(group.props.className).toBe("segmented-pills model-style-pills");
    const buttons = nodes(group).filter((node) => node.type === "button");
    expect(buttons).toHaveLength(4);
    expect(buttons.map((node) => node.props.children)).toEqual(Object.values(translations[language].modelStyles));
    expect(buttons.map((node) => node.props["aria-pressed"])).toEqual([true, false, false, false]);
    MODEL_STYLE_IDS.forEach((style, index) => {
      buttons[index].props.onClick();
      expect(onModelStyle).toHaveBeenLastCalledWith(style);
      props.modelStyle = style;
      expect(nodes(byLabel(render(), translations[language].modelStyle)).filter((node) => node.type === "button").map((node) => node.props["aria-pressed"])).toEqual(MODEL_STYLE_IDS.map((id) => id === style));
    });
    const section = nodes(tree).find((node) => node.type === "section" && node.props.className === "settings-section");
    const [target, styleCard, picker] = section.props.children;
    expect(target.props.className).toBe("target-switcher");
    expect(styleCard.props.className).toBe("setting-choice-card cast-card model-style-card");
    expect(byLabel(styleCard, translations[language].modelStyle)).toBe(group);
    expect(picker.props.className).toBe("cast-card character-picker-card");
    expect(picker.props.children).toContain(byClass(picker, "character-pills"));
    const categories = nodes(byClass(picker, "character-tabs")).filter((node) => node.type === "button");
    expect(categories.map((button) => button.props["aria-controls"])).toEqual(Array(4).fill("character-choices"));
    categories[1].props.onClick();
    const updated = render();
    const updatedPicker = byClass(updated, "cast-card character-picker-card");
    byClass(updatedPicker, "character-pills").props.children[0].props.onClick();
    byClass(updatedPicker, "palette-dots").props.children[3].props.onClick();
    expect(props.onCharacter).toHaveBeenCalledExactlyOnceWith(MILK_FAMILY_CHARACTER_IDS[0]);
    expect(props.onSkin).toHaveBeenCalledExactlyOnceWith("sakura");
    expect(onModelStyle).toHaveBeenCalledTimes(MODEL_STYLE_IDS.length);
    expect(byLabel(updated, translations[language].modelStyle).props.children.at(-1).props["aria-pressed"]).toBe(true);
    categories[3].props.onClick();
    const customPicker = byClass(render(), "cast-card character-picker-card");
    expect(byClass(customPicker, "custom-import")).toBeDefined();
    expect(byClass(customPicker, "skin-pack-import")).toBeDefined();
  });
});
