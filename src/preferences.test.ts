import { getInitialModelStyle, persistModelStyle, isModelStyleId, getInitialDeskTheme, persistDeskTheme, getInitialSoundProfile, persistSoundProfile, getInitialAmbientMode, persistAmbientMode, getInitialAutoDnd, persistAutoDnd, DAILY_BUDGET_OPTIONS, clampDailyBudget, getInitialDailyBudget, persistDailyBudget, getMonitorKey, readMonitorLayout, saveMonitorLayout } from "./preferences";
import { DESK_THEME_IDS } from "./cat/deskThemes";
import { SOUND_PROFILES, AMBIENT_MODES } from "./audio/soundEngine";
import { getInitialHoverFade, persistHoverFade, getInitialIncludeChatApps, persistIncludeChatApps, getInitialDeskDecor, persistDeskDecor } from "./preferences";
import { clampOpacity, getInitialOpacity, persistOpacity, getInitialFlip, persistFlip, getInitialQuotaHud, persistQuotaHud, getInitialGlobalHotkeys, persistGlobalHotkeys, getInitialNotificationsEnabled, persistNotificationsEnabled, getInitialTrayStatus, persistTrayStatus } from "./preferences";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clampScale, compactWindowSize, deskCanvasSize, getInitialDock, persistDock, getInitialPalette, getInitialKnownAgents, getInitialScale, persistPalette, persistKnownAgents, persistScale, screenFitScale, defaultCharacterForProvider, getAgentKey, isAgentHidden, mergeKnownAgents, sessionAgent, setAgentHidden } from "./preferences";
import { CHARACTER_IDS, MODEL_STYLE_IDS, type ModelStyleId, DOCK_MODES, normalizeProvider } from "./types/agent";
import { getInitialBanterEnabled, persistBanterEnabled, getInitialFollowKeyboard, persistFollowKeyboard } from "./preferences";
import { getInitialMergeSameAgent, persistMergeSameAgent, getSlotAppearance, setSlotAppearance, removeSlotAppearance } from "./preferences";
import { MAX_DESK_CATS, MAX_CATS_OPTIONS, LAYOUT_ROW_MODES, deskGridDimensions, getInitialMaxCats, persistMaxCats, getInitialLayoutRows, persistLayoutRows, getInitialActiveOnly, persistActiveOnly } from "./preferences";
import { saveCustomCharacter } from "./cat/customCharacters";
import { getLastSeenBuildId, persistLastSeenBuildId, getInitialAutoCheckUpdate, persistAutoCheckUpdate } from "./preferences";

afterEach(() => vi.unstubAllGlobals());

function storage() {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) });
  return values;
}

describe("automatic companion preferences", () => {
  it("remembers the last build and defaults automatic update checks on", () => {
    const values = storage();
    expect(getLastSeenBuildId()).toBeNull();
    expect(getInitialAutoCheckUpdate()).toBe(true);
    persistLastSeenBuildId("0.6.1-b7e513b-1797014500");
    expect(values.get("bosscat.lastSeenBuildId")).toBe("0.6.1-b7e513b-1797014500");
    expect(getLastSeenBuildId()).toBe("0.6.1-b7e513b-1797014500");
    for (const enabled of [false, true]) {
      persistAutoCheckUpdate(enabled);
      expect(values.get("bosscat.autoCheckUpdate")).toBe(String(enabled));
      expect(getInitialAutoCheckUpdate()).toBe(enabled);
    }
    values.set("bosscat.autoCheckUpdate", "invalid");
    expect(getInitialAutoCheckUpdate()).toBe(true);
  });
  it("keeps update preferences usable when storage is blocked", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); } });
    expect(getLastSeenBuildId()).toBeNull();
    expect(getInitialAutoCheckUpdate()).toBe(true);
    expect(() => persistLastSeenBuildId("build-2")).not.toThrow();
    expect(() => persistAutoCheckUpdate(false)).not.toThrow();
  });
  it("defaults session merging off and persists only the exact true value", () => {
    const values = storage();
    expect(getInitialMergeSameAgent()).toBe(false);
    for (const enabled of [true, false, true]) {
      persistMergeSameAgent(enabled);
      expect(values.get("bosscat.mergeSameAgent")).toBe(String(enabled));
      expect(getInitialMergeSameAgent()).toBe(enabled);
    }
    for (const invalid of ["TRUE", "1", " true ", "garbage", ""]) {
      values.set("bosscat.mergeSameAgent", invalid);
      expect(getInitialMergeSameAgent()).toBe(false);
    }
    vi.stubGlobal("localStorage", { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); } });
    expect(getInitialMergeSameAgent()).toBe(false);
    expect(() => persistMergeSameAgent(true)).not.toThrow();
  });
  it("inherits unsaved slot appearances and safely resolves unknown providers", () => {
    const registry = mergeKnownAgents({}, [{ key: "codex", name: "Codex" }]);
    registry.codex = { ...registry.codex, character: "whale", skin: "calico", slots: { "2": { character: "lobster" }, "3": { character: "doubao", skin: "sakura" } } };
    for (const slot of [-1, 0, 1, 4]) expect(getSlotAppearance(registry, "codex", slot)).toEqual({ character: "whale", skin: "calico" });
    expect(getSlotAppearance(registry, "codex")).toEqual({ character: "whale", skin: "calico" });
    expect(getSlotAppearance(registry, "codex", 2)).toEqual({ character: "lobster", skin: "calico" });
    expect(getSlotAppearance(registry, "codex", 3)).toEqual({ character: "doubao", skin: "sakura" });
    for (const key of ["codex", "__proto__", "constructor"]) expect(getSlotAppearance({}, key, 2)).toEqual({ character: defaultCharacterForProvider(key), skin: undefined });
  });
  it("registers, edits and removes slots immutably while discovery preserves every saved slot", () => {
    const info = { key: "Codex", name: "Codex", lastSeen: 10 };
    const first = setSlotAppearance({}, info, 1, { character: "whale", skin: "calico" });
    const second = setSlotAppearance(first, info, 2, { skin: "sakura" });
    expect(first.codex.slots).toBeUndefined();
    expect(second.codex).toMatchObject({ character: "whale", skin: "calico", slots: { "2": { character: "whale", skin: "sakura" } } });
    const edited = setSlotAppearance(second, info, 2, { character: "lobster" });
    expect(edited.codex.slots?.["2"]).toEqual({ character: "lobster", skin: "sakura" });
    expect(second.codex.slots?.["2"].character).toBe("whale");
    const third = setSlotAppearance(edited, info, 3, {});
    const fourth = setSlotAppearance(third, info, 4, { character: "doubao" });
    const merged = mergeKnownAgents(fourth, [{ ...info, name: "Codex 2", lastSeen: 20 }]);
    expect(merged.codex).toMatchObject({ name: "Codex", lastSeen: 20, slots: fourth.codex.slots });
    expect(setSlotAppearance(merged, info, 0, { skin: "tuxedo" }).codex).toMatchObject({ skin: "tuxedo", slots: fourth.codex.slots });
    for (const slot of [1.5, 9, NaN, Infinity]) expect(setSlotAppearance(merged, info, slot, { character: "doubao" })).toEqual(merged);
    let removed = removeSlotAppearance(merged, "codex", 3);
    expect(Object.keys(removed.codex.slots!)).toEqual(["2", "4"]);
    expect(merged.codex.slots?.["3"]).toBeDefined();
    removed = removeSlotAppearance(removeSlotAppearance(removed, "codex", 2), "codex", 4);
    expect(Object.hasOwn(removed.codex, "slots")).toBe(false);
    expect(removed.codex.character).toBe("whale");
    for (const slot of [1, 2, 5, 2.5]) expect(removeSlotAppearance(removed, "codex", slot)).toBe(removed);
    expect(removeSlotAppearance(merged, "missing", 2)).toBe(merged);
  });
  it("round-trips built-in and custom slot appearances and recovers deleted custom characters", () => {
    const values = storage();
    const custom = saveCustomCharacter({ name: "Cat", idleImage: "data:image/png;base64,YQ==" });
    const registry = setSlotAppearance(setSlotAppearance({}, { key: "codex", name: "Codex" }, 2, { character: custom.id, skin: "sakura" }), { key: "codex", name: "Codex" }, 4, { character: "whale", skin: "calico" });
    persistKnownAgents(registry);
    expect(getInitialKnownAgents()).toMatchObject(registry);
    values.delete("bosscat.customCharacters");
    expect(getInitialKnownAgents().codex.slots).toEqual({ "2": { character: "overtime-cat", skin: "sakura" }, "4": { character: "whale", skin: "calico" } });
    persistKnownAgents(registry);
    expect(JSON.parse(values.get("bosscat.knownAgents")!).codex.slots["2"].character).toBe("overtime-cat");
  });
  it("filters invalid slot numbers, shapes, characters and palettes on load and save", () => {
    const values = storage();
    const slots = { "1": { character: "whale" }, "02": { character: "whale" }, "9": { character: "whale" }, "2": { character: "lobster", skin: "invalid" }, "3": { character: "custom:deleted", skin: "calico" }, "4": { character: "bogus", skin: "sakura" } };
    const registry = mergeKnownAgents({}, [{ key: "codex", name: "Codex" }]);
    values.set("bosscat.knownAgents", JSON.stringify({ codex: { ...registry.codex, slots } }));
    const expected = { "2": { character: "lobster" }, "3": { character: "overtime-cat", skin: "calico" } };
    expect(getInitialKnownAgents().codex.slots).toEqual(expected);
    persistKnownAgents({ codex: { ...registry.codex, slots } } as Parameters<typeof persistKnownAgents>[0]);
    expect(JSON.parse(values.get("bosscat.knownAgents")!).codex.slots).toEqual(expected);
    for (const invalid of [null, [], "bad", {}, { "2": null, "3": [], "4": "whale" }, { "2": { skin: "calico" } }]) {
      values.set("bosscat.knownAgents", JSON.stringify({ codex: { ...registry.codex, slots: invalid } }));
      expect(Object.hasOwn(getInitialKnownAgents().codex, "slots")).toBe(false);
    }
    persistKnownAgents({ codex: { ...registry.codex, slots: {} } });
    expect(Object.hasOwn(JSON.parse(values.get("bosscat.knownAgents")!).codex, "slots")).toBe(false);
  });
  it.each([
    ["bosscat.banter", getInitialBanterEnabled, persistBanterEnabled],
    ["bosscat.followKeyboard", getInitialFollowKeyboard, persistFollowKeyboard],
  ] as const)("defaults %s on, persists both values and tolerates blocked storage", (key, read, write) => {
    const values = storage();
    expect(read()).toBe(true);
    for (const enabled of [false, true, false]) { write(enabled); expect(values.get(key)).toBe(String(enabled)); expect(read()).toBe(enabled); }
    values.set(key, "garbage"); expect(read()).toBe(true);
    vi.stubGlobal("localStorage", { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); } });
    expect(read()).toBe(true); expect(() => write(false)).not.toThrow();
  });
  it("casts the recognized ChatGPT app as Silver Dragon", () => {
    expect(defaultCharacterForProvider("ChatGPT")).toBe("gpt-girl");
    expect(mergeKnownAgents({}, [{ key: "chatgpt", name: "ChatGPT" }]).chatgpt.character).toBe("gpt-girl");
  });
  it.each(["codex", "gpt", "openai"])("defaults %s to Silver Dragon", (provider) => {
    expect(defaultCharacterForProvider(provider)).toBe("gpt-girl");
  });
  it.each(["milk-dragon", "nai-wa", "nai-dan", "nai-dou", "xiao-nai-wa", "nai-mao", "nai-gou", "nai-cha", "sigma-nai"])("falls back safely from retired stored character %s", (character) => {
    const values = storage();
    values.set("bosscat.knownAgents", JSON.stringify({ codex: { character, slots: { "2": { character } } } }));
    for (const slot of [1, 2]) expect(getSlotAppearance(getInitialKnownAgents(), "codex", slot).character).toBe("gpt-girl");

    values.delete("bosscat.knownAgents");
    values.set("bosscat.providerCharacters", JSON.stringify({ codex: character }));
    expect(getSlotAppearance(getInitialKnownAgents(), "codex").character).toBe("gpt-girl");

    values.set("bosscat.knownAgents", JSON.stringify({ codex: { character: "whale", slots: { "2": { character, skin: "sakura" } } } }));
    const registry = getInitialKnownAgents();
    expect(getSlotAppearance(registry, "codex", 2).character).toBe("whale");
    persistKnownAgents(registry);
    expect(JSON.stringify(getInitialKnownAgents())).not.toContain(character);

    values.clear();
    values.set("bosscat.agentCharacters", JSON.stringify({ codex: character }));
    values.set("bosscat.agentSlots", JSON.stringify({ codex: { "2": { character } } }));
    expect(getSlotAppearance(getInitialKnownAgents(), "codex", 2).character).toBe("gpt-girl");
  });
  it("persists only supported dock modes and tolerates blocked storage", () => {
    const values = storage();
    expect(DOCK_MODES).toEqual(["free", "bottom", "top", "left", "right"]);
    expect(getInitialDock()).toBe("free");
    for (const mode of DOCK_MODES) { persistDock(mode); expect(values.get("bosscat.dock")).toBe(mode); expect(getInitialDock()).toBe(mode); }
    values.set("bosscat.dock", "invalid"); expect(getInitialDock()).toBe("free");
    vi.stubGlobal("localStorage", { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); } });
    expect(getInitialDock()).toBe("free"); expect(() => persistDock("left")).not.toThrow();
  });
  it("uses rows above/below and columns at the sides, fitting both monitor dimensions", () => {
    for (const dock of DOCK_MODES) {
      const canvas = deskCanvasSize(dock);
      expect(canvas).toEqual(dock === "top" ? { width: 256, height: 156 } : dock === "left" || dock === "right" ? { width: 162, height: 216 } : { width: 300, height: 280 });
      const one = compactWindowSize(1, 1, dock); const four = compactWindowSize(1, 4, dock);
      if (dock === "left" || dock === "right") { expect(four.width).toBe(one.width); expect(four.height - 84).toBe((one.height - 84) * 4); }
      else { expect(four.height).toBe(one.height); expect(four.width - 52).toBe((one.width - 52) * 4); }
      for (const [width, height] of [[320, 300], [960, 540], [1280, 720], [1536, 824], [1920, 1040]]) for (let count = 1; count <= 4; count++) for (const scale of [0.35, 0.5, 0.55, 0.75, 1, 1.3, 1.6]) {
        const fitted = screenFitScale(scale, count, width, height, dock);
        const size = compactWindowSize(fitted, count, dock);
        expect(size.width).toBeLessThanOrEqual(width); expect(size.height).toBeLessThanOrEqual(height);
        expect(fitted).toBeLessThanOrEqual(scale);
        if (compactWindowSize(scale, count, dock).width <= width && compactWindowSize(scale, count, dock).height <= height) expect(fitted).toBe(scale);
      }
    }
  });
  it("clamps scale and restores it from the exact persisted key", () => {
    const values = storage();
    expect(getInitialScale()).toBe(1);
    for (const [input, expected] of [[0.2, 0.35], [0.34, 0.35], [0.35, 0.35], [0.4, 0.4], [0.5, 0.5], [0.75, 0.75], [1.3, 1.3], [4, 1.6], [NaN, 1], [Infinity, 1], [-Infinity, 1]]) {
      expect(clampScale(input)).toBe(expected);
      persistScale(input);
      expect(values.get("bosscat.scale")).toBe(String(expected));
      expect(getInitialScale()).toBe(expected);
    }
    for (const invalid of ["", " ", "oops", "NaN", "Infinity"]) { values.set("bosscat.scale", invalid); expect(getInitialScale()).toBe(1); }
    values.set("bosscat.scale", "9"); expect(getInitialScale()).toBe(1.6);
    values.set("bosscat.scale", "-2"); expect(getInitialScale()).toBe(0.35);
  });
  it("starts empty, discovers any AI and persists its character and palette", () => {
    const values = storage();
    expect(getInitialKnownAgents()).toEqual({});
    let registry = mergeKnownAgents({}, [{ key: "DSH", name: "DSH", lastSeen: 10 }, { key: "WorkBuddy", name: "WorkBuddy" }]);
    expect(registry.dsh.character).toBe("whale");
    expect(registry.workbuddy.character).toBe("overtime-cat");
    registry.dsh = { ...registry.dsh, character: "lobster", skin: "sakura" };
    registry = mergeKnownAgents(registry, [{ key: "dsh", name: "DSH", lastSeen: 50 }]);
    persistKnownAgents(registry);
    expect(getInitialKnownAgents()).toMatchObject(registry);
    expect(registry.dsh).toMatchObject({ character: "lobster", skin: "sakura", lastSeen: 50 });
    delete registry.dsh;
    persistKnownAgents(registry);
    expect(getInitialKnownAgents().dsh).toBeUndefined();
    for (const invalid of ["{", "null", "[]", "9"]) { values.set("bosscat.knownAgents", invalid); expect(getInitialKnownAgents()).toEqual({}); }
    values.set("bosscat.knownAgents", '{"bad":{"character":"__proto__"},"dsh":{"character":"whale","skin":"bad","lastSeen":-5}}');
    expect(getInitialKnownAgents()).toEqual({ dsh: { key: "dsh", name: "DSH", character: "whale", hidden: false, lastSeen: 0 } });
    persistPalette("sakura"); expect(getInitialPalette()).toBe("sakura");
    values.set("bosscat.palette", "bad"); expect(getInitialPalette()).toBe("tuxedo");
  });
  it.each(["t3", "T3", " T3! "])("prunes legacy %s entries without losing other saved preferences", (key) => {
    const values = storage();
    const codex = { key: "codex", name: "My Codex", character: "lobster", skin: "sakura", hidden: true, lastSeen: 50 };
    values.set("bosscat.knownAgents", JSON.stringify({ [key]: { character: "whale", name: "T3 Code", lastSeen: 10 }, codex, myci: { character: "cyber-cat", name: "MyCI" } }));
    values.set("bosscat.providerCharacters", '{"t3":"whale","gemini":"gemini-girl"}');
    const registry = getInitialKnownAgents();
    expect(Object.keys(registry)).toEqual(["codex", "myci"]);
    expect(registry.codex).toEqual(codex);
    persistKnownAgents(registry);
    expect(JSON.parse(values.get("bosscat.knownAgents")!)).toEqual(registry);
    expect(values.has("bosscat.providerCharacters")).toBe(false);
    expect(getInitialKnownAgents()).toEqual(registry);
  });
  it("loads an empty registry when only the legacy T3 agent was saved", () => {
    const values = storage();
    values.set("bosscat.knownAgents", '{"t3":{"character":"whale","name":"T3 Code"}}');
    expect(getInitialKnownAgents()).toEqual({});
  });
  it.each([true, false])("persists hidden=%s without mutating the registry or losing it on discovery", (hidden) => {
    const values = storage();
    const registry = mergeKnownAgents({}, [{ key: "codex", name: "Codex" }, { key: "claude", name: "Claude" }]);
    const next = setAgentHidden(registry, "codex", hidden);
    expect(next).not.toBe(registry);
    expect(registry.codex.hidden).toBeUndefined();
    expect(next.claude).toBe(registry.claude);
    expect(isAgentHidden(next, "codex")).toBe(hidden);
    expect(isAgentHidden(next, "missing")).toBe(false);
    expect(isAgentHidden({}, "__proto__")).toBe(false);
    expect(setAgentHidden(next, "missing", true)).toBe(next);
    expect(setAgentHidden({}, "__proto__", true)).toEqual({});
    const merged = mergeKnownAgents(next, [{ key: "codex", name: "Codex", lastSeen: 50 }]);
    expect(merged.codex).toMatchObject({ hidden, lastSeen: 50 });
    persistKnownAgents(merged);
    expect(JSON.parse(values.get("bosscat.knownAgents")!).codex.hidden).toBe(hidden);
    expect(JSON.parse(values.get("bosscat.knownAgents")!).claude.hidden).toBe(false);
    expect(getInitialKnownAgents().codex.hidden).toBe(hidden);
    persistKnownAgents(setAgentHidden(getInitialKnownAgents(), "codex", !hidden));
    expect(getInitialKnownAgents().codex.hidden).toBe(!hidden);
  });
  it("migrates saved assignments once, without resurrecting forgotten entries", () => {
    const values = storage();
    values.set("bosscat.providerCharacters", '{"codex":"whale","dsh":"lobster","t3":"whale","T3":"lobster","invalid":5}');
    const registry = getInitialKnownAgents();
    expect(Object.keys(registry)).toEqual(["codex", "dsh"]);
    expect(registry.codex.character).toBe("whale");
    persistKnownAgents(registry);
    expect(values.has("bosscat.providerCharacters")).toBe(false);
    persistKnownAgents({});
    expect(getInitialKnownAgents()).toEqual({});
  });
  it("separates custom hook identities and safely assigns deterministic defaults", () => {
    expect(getAgentKey({ provider: "custom", name: "WorkBuddy" })).toBe("workbuddy");
    expect(getAgentKey({ provider: "custom", name: "MyCI" })).toBe("myci");
    expect(normalizeProvider(" A/Custom.Bot! ")).toBe("acustombot");
    expect(normalizeProvider("?!")).toBe("custom");
    expect(normalizeProvider("A".repeat(50))).toHaveLength(32);
    for (const key of ["t3", "custom-bot", "myci", "__proto__", "constructor"]) {
      expect(CHARACTER_IDS).toContain(defaultCharacterForProvider(key));
      expect(defaultCharacterForProvider(key)).toBe(defaultCharacterForProvider(key));
      const registry = mergeKnownAgents({}, [{ key, name: key }]);
      expect(Object.hasOwn(registry, key)).toBe(true);
    }
    expect(sessionAgent({ provider: "custom", name: "MyCI", updatedAt: 10 } as Parameters<typeof sessionAgent>[0])).toEqual({ key: "myci", name: "MyCI", lastSeen: 10 });
  });
  it("works with blocked storage", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); } });
    expect(getInitialScale()).toBe(1);
    expect(getInitialKnownAgents()).toEqual({});
    expect(getInitialPalette()).toBe("tuxedo");
    expect(() => { persistScale(1.2); persistKnownAgents({}); persistPalette("sakura"); }).not.toThrow();
  });
  it("fits the scaled crew and returns to the same compact size", () => {
    expect(compactWindowSize(1, 1)).toEqual({ width: 352, height: 374 });
    expect(compactWindowSize(0.35, 1)).toEqual({ width: 157, height: 186 });
    expect(compactWindowSize(0.35, 4)).toEqual({ width: 472, height: 186 });
    expect(compactWindowSize(0.55, 1)).toEqual({ width: 217, height: 244 });
    expect(compactWindowSize(0.75, 1)).toEqual({ width: 277, height: 302 });
    expect(compactWindowSize(1.6, 4)).toEqual({ width: 1972, height: 548 });
    expect(compactWindowSize(1, 0)).toEqual(compactWindowSize(1, 1));
    expect(compactWindowSize(1, 9)).toEqual(compactWindowSize(1, 8));
  });
  it("leaves room for every desk, pill, shell and app padding at every slider step", () => {
    for (let percent = 35; percent <= 160; percent++) {
      const scale = percent / 100;
      for (let count = 1; count <= 4; count++) {
        const size = compactWindowSize(scale, count);
        expect(size.width).toBeGreaterThanOrEqual(Math.round(300 * scale) * count + 40 + 12);
        const desksAndPills = Math.round(280 * scale) + (12 + 8 + 2 - 12) * scale;
        expect(size.height).toBeGreaterThanOrEqual(desksAndPills + 12 + 14 + 18 + 40);
      }
    }
  });
  it("fits a four-cat row into the monitor without changing an already fitting scale", () => {
    for (const width of [960, 1280, 1536, 1920, 2560]) {
      for (let count = 1; count <= 4; count++) {
        for (let percent = 35; percent <= 160; percent++) {
          const requested = percent / 100;
          const rendered = screenFitScale(requested, count, width);
          expect(compactWindowSize(rendered, count).width).toBeLessThanOrEqual(width);
          expect(rendered).toBeLessThanOrEqual(requested);
          if (compactWindowSize(requested, count).width <= width) expect(rendered).toBe(requested);
        }
      }
    }
    expect(screenFitScale(1.6, 4, 1920)).toBe(467 / 300);
    expect(screenFitScale(1.6, 4, Infinity)).toBe(1.6);
    expect(screenFitScale(0.761, 4, 960)).toBe(227 / 300);
  });
  it("keeps the 35% preference when it fits and can render smaller on a tiny work area", () => {
    expect(screenFitScale(0.2, 4, 1280, 720)).toBe(0.35);
    expect(screenFitScale(0.35, 4, 1280, 720)).toBe(0.35);
    const fitted = screenFitScale(0.35, 4, 320, 140);
    expect(fitted).toBeLessThan(0.35);
    const compact = compactWindowSize(fitted, 4);
    expect(compact.width).toBeLessThanOrEqual(320);
    expect(compact.height).toBeLessThanOrEqual(140);
  });
});


describe("eight-desk layout preferences", () => {
  it("defaults to eight desks, a single row and all sessions", () => {
    storage();
    expect(MAX_DESK_CATS).toBe(8);
    expect(MAX_CATS_OPTIONS).toEqual([4, 6, 8]);
    expect(LAYOUT_ROW_MODES).toEqual(["single", "multi"]);
    expect(getInitialMaxCats()).toBe(8);
    expect(getInitialLayoutRows()).toBe("single");
    expect(getInitialActiveOnly()).toBe(false);
  });
  it.each(MAX_CATS_OPTIONS)("round-trips the %i-desk limit", (count) => {
    const values = storage();
    persistMaxCats(count);
    expect(values.get("bosscat.maxCats")).toBe(String(count));
    expect(getInitialMaxCats()).toBe(count);
  });
  it("rejects invalid preferences and tolerates blocked storage", () => {
    const values = storage();
    for (const invalid of ["", "0", "3", "5", "9", "NaN", "Infinity", "bad"]) {
      values.set("bosscat.maxCats", invalid);
      expect(getInitialMaxCats()).toBe(8);
    }
    for (const invalid of ["MULTI", " multi ", "bad"]) {
      values.set("bosscat.layoutRows", invalid);
      expect(getInitialLayoutRows()).toBe("single");
    }
    for (const invalid of ["TRUE", "1", " true ", "bad"]) {
      values.set("bosscat.activeOnly", invalid);
      expect(getInitialActiveOnly()).toBe(false);
    }
    vi.stubGlobal("localStorage", { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); } });
    expect([getInitialMaxCats(), getInitialLayoutRows(), getInitialActiveOnly()]).toEqual([8, "single", false]);
    expect(() => { persistMaxCats(6); persistLayoutRows("multi"); persistActiveOnly(true); }).not.toThrow();
  });
  it("persists both row modes and active-only values", () => {
    const values = storage();
    for (const mode of LAYOUT_ROW_MODES) {
      persistLayoutRows(mode);
      expect(values.get("bosscat.layoutRows")).toBe(mode);
      expect(getInitialLayoutRows()).toBe(mode);
    }
    for (const enabled of [true, false]) {
      persistActiveOnly(enabled);
      expect(values.get("bosscat.activeOnly")).toBe(String(enabled));
      expect(getInitialActiveOnly()).toBe(enabled);
    }
  });
  it.each([2, 3, 4, 5, 6, 7, 8])("saves, loads and removes slot %i without losing the main appearance", (slot) => {
    storage();
    const agent = { key: "codex", name: "Codex" };
    const registry = setSlotAppearance(setSlotAppearance({}, agent, 1, { character: "lobster", skin: "calico" }), agent, slot, { character: "whale", skin: "sakura" });
    persistKnownAgents(registry);
    expect(getInitialKnownAgents()).toMatchObject(registry);
    expect(getSlotAppearance(getInitialKnownAgents(), "codex", slot)).toEqual({ character: "whale", skin: "sakura" });
    const removed = removeSlotAppearance(getInitialKnownAgents(), "codex", slot);
    expect(removed.codex.slots).toBeUndefined();
    expect(removed.codex).toMatchObject({ character: "lobster", skin: "calico" });
    persistKnownAgents(removed);
    expect(getSlotAppearance(getInitialKnownAgents(), "codex", slot)).toEqual({ character: "lobster", skin: "calico" });
  });
  it.each(DOCK_MODES.flatMap((dock) => LAYOUT_ROW_MODES.map((layout) => [dock, layout] as const)))("sizes and fits 1–8 desks at %s with %s rows", (dock, layout) => {
    const side = dock === "left" || dock === "right";
    const canvas = deskCanvasSize(dock);
    for (let count = 1; count <= 8; count++) {
      const folded = layout === "multi" && count >= 3;
      const cols = side ? folded ? 2 : 1 : folded ? Math.ceil(count / 2) : count;
      const rows = side ? folded ? Math.ceil(count / 2) : count : folded ? 2 : 1;
      expect(deskGridDimensions(count, dock, layout)).toEqual({ cols, rows });
      for (const scale of [0.35, 0.55, 0.75, 1, 1.3, 1.6]) {
        expect(compactWindowSize(scale, count, dock, layout)).toEqual({ width: Math.round(canvas.width * scale) * cols + 52, height: Math.ceil(Math.round(canvas.height * scale) + 10 * scale) * rows + 84 });
        for (const [width, height] of [[320, 140], [960, 540], [1280, 720], [1920, 1040]]) {
          const fitted = screenFitScale(scale, count, width, height, dock, layout);
          const compact = compactWindowSize(fitted, count, dock, layout);
          expect(compact.width).toBeLessThanOrEqual(width);
          expect(compact.height).toBeLessThanOrEqual(height);
          expect(fitted).toBeLessThanOrEqual(scale);
          const requested = compactWindowSize(scale, count, dock, layout);
          if (requested.width <= width && requested.height <= height) expect(fitted).toBe(scale);
        }
      }
    }
    expect(deskGridDimensions(0, dock, layout)).toEqual(deskGridDimensions(1, dock, layout));
    expect(deskGridDimensions(9, dock, layout)).toEqual(deskGridDimensions(8, dock, layout));
  });
});


describe("v0.6 desktop preferences", () => {
  it("defaults opacity to full and clamps both saved values and writes", () => {
    const values = storage();
    expect(getInitialOpacity()).toBe(1);
    for (const [value, expected] of [[0, 0.3], [0.7, 0.7], [2, 1], [NaN, 1], [Infinity, 1]]) {
      expect(clampOpacity(value)).toBe(expected);
      persistOpacity(value); expect(values.get("bosscat.opacity")).toBe(String(expected)); expect(getInitialOpacity()).toBe(expected);
    }
    for (const invalid of ["", " ", "oops"]) { values.set("bosscat.opacity", invalid); expect(getInitialOpacity()).toBe(1); }
    values.set("bosscat.opacity", "0.1"); expect(getInitialOpacity()).toBe(0.3);
    vi.stubGlobal("localStorage", { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); } });
    expect(getInitialOpacity()).toBe(1); expect(() => persistOpacity(0.5)).not.toThrow();
  });
  it.each([
    ["flip", getInitialFlip, persistFlip, false],
    ["hoverFade", getInitialHoverFade, persistHoverFade, false],
    ["includeChatApps", getInitialIncludeChatApps, persistIncludeChatApps, false],
    ["deskDecor", getInitialDeskDecor, persistDeskDecor, true],
    ["quotaHud", getInitialQuotaHud, persistQuotaHud, true],
    ["globalHotkeys", getInitialGlobalHotkeys, persistGlobalHotkeys, true],
    ["notifications", getInitialNotificationsEnabled, persistNotificationsEnabled, true],
    ["trayStatus", getInitialTrayStatus, persistTrayStatus, true],
  ] as const)("round-trips %s and tolerates corrupt or blocked storage", (key, read, write, fallback) => {
    const values = storage(); expect(read()).toBe(fallback);
    for (const enabled of [true, false]) { write(enabled); expect(values.get(`bosscat.${key}`)).toBe(String(enabled)); expect(read()).toBe(enabled); }
    for (const invalid of ["", "TRUE", "0", "invalid"]) { values.set(`bosscat.${key}`, invalid); expect(read()).toBe(fallback); }
    vi.stubGlobal("localStorage", { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); } });
    expect(read()).toBe(fallback); expect(() => write(!fallback)).not.toThrow();
  });
});


describe("desk, audio and daily budget preferences", () => {
  it("uses safe defaults for absent and invalid preferences", () => {
    const stored = storage();
    for (const invalid of [null, "garbage", "", "__proto__"]) {
      for (const key of ["deskTheme", "soundProfile", "ambientMode", "autoDnd", "dailyBudgetUsd"]) {
        if (invalid === null) stored.delete(`bosscat.${key}`); else stored.set(`bosscat.${key}`, invalid);
      }
      expect(getInitialDeskTheme()).toBe("cyber-neon");
      expect(getInitialSoundProfile()).toBe("thocky"); expect(getInitialAmbientMode()).toBe("off");
      expect(getInitialAutoDnd()).toBe(true); expect(getInitialDailyBudget()).toBe(0);
    }
  });
  it.each(DESK_THEME_IDS)("persists desk theme %s", (theme) => {
    const stored = storage(); persistDeskTheme(theme);
    expect(stored.get("bosscat.deskTheme")).toBe(theme); expect(getInitialDeskTheme()).toBe(theme);
  });
  it.each(SOUND_PROFILES)("persists switch profile %s", (profile) => {
    const stored = storage(); persistSoundProfile(profile);
    expect(stored.get("bosscat.soundProfile")).toBe(profile); expect(getInitialSoundProfile()).toBe(profile);
  });
  it.each(AMBIENT_MODES)("persists ambience %s", (mode) => {
    const stored = storage(); persistAmbientMode(mode);
    expect(stored.get("bosscat.ambientMode")).toBe(mode); expect(getInitialAmbientMode()).toBe(mode);
  });
  it.each([true, false])("persists automatic DND %s", (enabled) => {
    const stored = storage(); persistAutoDnd(enabled);
    expect(stored.get("bosscat.autoDnd")).toBe(String(enabled)); expect(getInitialAutoDnd()).toBe(enabled);
  });
  it.each([[0, 0], [-2, 0], [2.5, 2.5], [1001, 1000], [NaN, 0], [Infinity, 0]])("clamps budget %s to %s", (input, expected) => {
    const stored = storage(); expect(clampDailyBudget(input)).toBe(expected); persistDailyBudget(input);
    expect(stored.get("bosscat.dailyBudgetUsd")).toBe(String(expected)); expect(getInitialDailyBudget()).toBe(expected);
  });
  it("offers the required budgets and tolerates unavailable storage", () => {
    expect(DAILY_BUDGET_OPTIONS).toEqual([0, 5, 10, 25, 50]);
    vi.stubGlobal("localStorage", { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); } });
    expect([getInitialDeskTheme(), getInitialSoundProfile(), getInitialAmbientMode(), getInitialAutoDnd(), getInitialDailyBudget()]).toEqual(["cyber-neon", "thocky", "off", true, 0]);
    expect(() => { persistDeskTheme("sakura-desk"); persistSoundProfile("meow"); persistAmbientMode("rain"); persistAutoDnd(false); persistDailyBudget(50); saveMonitorLayout("main", { scale: 1, dock: "free" }); }).not.toThrow();
    expect(readMonitorLayout("main")).toBeUndefined();
  });
});

describe("per-monitor layout memory", () => {
  it.each([null, undefined, "", "  ", "display"])("builds the same deterministic fallback key for %s", (name) => {
    expect(getMonitorKey({ name, size: { width: 2560, height: 1440 }, scaleFactor: 2 })).toBe("display:2560x1440@2");
  });
  it("distinguishes names, dimensions and pixel density", () => {
    expect(getMonitorKey({ name: "  Studio Display  ", size: { width: 5120, height: 2880 }, scaleFactor: 2 })).toBe("Studio Display:5120x2880@2");
  });
  it("restores independent clamped layouts for all docks and keeps the most recent eight", () => {
    const stored = storage();
    DOCK_MODES.forEach((dock, i) => { saveMonitorLayout(`screen-${i}`, { scale: 10, dock }); expect(readMonitorLayout(`screen-${i}`)).toEqual({ scale: 1.6, dock }); });
    saveMonitorLayout("screen-0", { scale: 0.1, dock: "left" });
    expect(readMonitorLayout("screen-0")).toEqual({ scale: 0.35, dock: "left" });
    for (let i = 5; i < 9; i++) saveMonitorLayout(`screen-${i}`, { scale: 1, dock: "free" });
    expect(Object.keys(JSON.parse(stored.get("bosscat.monitorLayouts")!))).toHaveLength(8);
    expect(readMonitorLayout("screen-1")).toBeUndefined(); expect(readMonitorLayout("screen-0")).toEqual({ scale: 0.35, dock: "left" });
  });
  it.each(["null", "[]", "broken", '"string"', '{"screen":{"scale":"1","dock":"free"}}', '{"screen":{"scale":1,"dock":"invalid"}}'])("rejects malformed stored layouts %s", (value) => {
    const stored = storage(); stored.set("bosscat.monitorLayouts", value);
    expect(readMonitorLayout("screen")).toBeUndefined(); expect(readMonitorLayout("constructor")).toBeUndefined();
    saveMonitorLayout("new", { scale: 1, dock: "free" }); expect(readMonitorLayout("new")).toEqual({ scale: 1, dock: "free" });
  });
  it("ignores invalid writes and handles prototype-like monitor names safely", () => {
    const stored = storage();
    saveMonitorLayout("", { scale: 1, dock: "free" }); saveMonitorLayout("bad", { scale: NaN, dock: "free" }); saveMonitorLayout("bad", { scale: 1, dock: "invalid" as any });
    expect(stored.has("bosscat.monitorLayouts")).toBe(false);
    saveMonitorLayout("__proto__", { scale: 0.8, dock: "top" });
    expect(readMonitorLayout("__proto__")).toEqual({ scale: 0.8, dock: "top" }); expect(readMonitorLayout("constructor")).toBeUndefined();
  });
});


describe("model style preferences", () => {
  it.each(MODEL_STYLE_IDS)("validates, persists, and restores %s", (style) => {
    const values = storage();
    expect(getInitialModelStyle()).toBe("gacha-chibi");
    expect(isModelStyleId(style)).toBe(true);
    persistModelStyle(style);
    expect(values.get("bosscat.modelStyle")).toBe(style);
    expect(getInitialModelStyle()).toBe(style);
  });
  it.each([null, undefined, "", "unknown", 1, {}, ["hd-pixel"]])("rejects invalid style %j and falls back", (invalid) => {
    const values = storage();
    expect(isModelStyleId(invalid)).toBe(false);
    values.set("bosscat.modelStyle", typeof invalid === "string" ? invalid : JSON.stringify(invalid) ?? "undefined");
    expect(getInitialModelStyle()).toBe("gacha-chibi");
    persistModelStyle(invalid as ModelStyleId);
    expect(values.get("bosscat.modelStyle")).toBe("gacha-chibi");
  });
  it("keeps style selection usable when storage is blocked", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); } });
    expect(getInitialModelStyle()).toBe("gacha-chibi");
    expect(() => persistModelStyle("hd-pixel")).not.toThrow();
  });
});
