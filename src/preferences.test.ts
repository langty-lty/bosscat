import { afterEach, describe, expect, it, vi } from "vitest";
import { clampScale, compactWindowSize, deskCanvasSize, getInitialDock, persistDock, getInitialPalette, getInitialKnownAgents, getInitialScale, persistPalette, persistKnownAgents, persistScale, screenFitScale, defaultCharacterForProvider, getAgentKey, isAgentHidden, mergeKnownAgents, sessionAgent, setAgentHidden } from "./preferences";
import { CHARACTER_IDS, DOCK_MODES, normalizeProvider } from "./types/agent";
import { getInitialBanterEnabled, persistBanterEnabled, getInitialFollowKeyboard, persistFollowKeyboard } from "./preferences";

afterEach(() => vi.unstubAllGlobals());

function storage() {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) });
  return values;
}

describe("automatic companion preferences", () => {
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
  it("casts the recognized ChatGPT app as GPT Girl", () => {
    expect(defaultCharacterForProvider("ChatGPT")).toBe("gpt-girl");
    expect(mergeKnownAgents({}, [{ key: "chatgpt", name: "ChatGPT" }]).chatgpt.character).toBe("gpt-girl");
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
      for (const [width, height] of [[320, 300], [960, 540], [1280, 720], [1536, 824], [1920, 1040]]) for (let count = 1; count <= 4; count++) for (const scale of [0.5, 0.75, 1, 1.3, 1.6]) {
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
    for (const [input, expected] of [[0.2, 0.5], [0.75, 0.75], [1.3, 1.3], [4, 1.6], [NaN, 1], [Infinity, 1]]) {
      expect(clampScale(input)).toBe(expected);
      persistScale(input);
      expect(values.get("bosscat.scale")).toBe(String(expected));
      expect(getInitialScale()).toBe(expected);
    }
    for (const invalid of ["", " ", "oops", "NaN", "Infinity"]) { values.set("bosscat.scale", invalid); expect(getInitialScale()).toBe(1); }
    values.set("bosscat.scale", "9"); expect(getInitialScale()).toBe(1.6);
    values.set("bosscat.scale", "-2"); expect(getInitialScale()).toBe(0.5);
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
    expect(compactWindowSize(0.75, 1)).toEqual({ width: 277, height: 302 });
    expect(compactWindowSize(1.6, 4)).toEqual({ width: 1972, height: 548 });
    expect(compactWindowSize(1, 0)).toEqual(compactWindowSize(1, 1));
    expect(compactWindowSize(1, 9)).toEqual(compactWindowSize(1, 4));
  });
  it("leaves room for every desk, pill, shell and app padding at every slider step", () => {
    for (let percent = 50; percent <= 160; percent++) {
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
        for (let percent = 50; percent <= 160; percent++) {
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
});
