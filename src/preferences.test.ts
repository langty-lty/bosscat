import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PROVIDER_CHARACTERS, clampScale, compactWindowSize, getInitialPalette, getInitialProviderCharacters, getInitialScale, persistPalette, persistProviderCharacters, persistScale, screenFitScale } from "./preferences";
import { CHARACTER_IDS } from "./types/agent";

afterEach(() => vi.unstubAllGlobals());

function storage() {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
  return values;
}

describe("automatic companion preferences", () => {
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
  it("persists provider assignments and validates every stored character", () => {
    const values = storage();
    expect(getInitialProviderCharacters()).toEqual({ codex: "milk-dragon", t3: "whale", gemini: "gemini-girl", claude: "lobster", cursor: "overtime-cat", custom: "doubao" });
    const cast = { ...DEFAULT_PROVIDER_CHARACTERS, codex: "whale" as const };
    persistProviderCharacters(cast);
    expect(getInitialProviderCharacters()).toEqual(cast);
    values.set("bosscat.providerCharacters", '{"codex":"whale","t3":"__proto__","claude":5}');
    expect(getInitialProviderCharacters()).toEqual(cast);
    for (const invalid of ["{", "null", "[]", "9"]) { values.set("bosscat.providerCharacters", invalid); expect(getInitialProviderCharacters()).toEqual(DEFAULT_PROVIDER_CHARACTERS); }
    for (const character of CHARACTER_IDS) {
      const saved = { ...DEFAULT_PROVIDER_CHARACTERS, custom: character };
      persistProviderCharacters(saved); expect(getInitialProviderCharacters()).toEqual(saved);
    }
    persistPalette("sakura"); expect(getInitialPalette()).toBe("sakura");
    values.set("bosscat.palette", "bad"); expect(getInitialPalette()).toBe("tuxedo");
  });
  it("works with blocked storage", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); } });
    expect(getInitialScale()).toBe(1);
    expect(getInitialProviderCharacters()).toEqual(DEFAULT_PROVIDER_CHARACTERS);
    expect(getInitialPalette()).toBe("tuxedo");
    expect(() => { persistScale(1.2); persistProviderCharacters(DEFAULT_PROVIDER_CHARACTERS); persistPalette("sakura"); }).not.toThrow();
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
