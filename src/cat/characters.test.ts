import { afterEach, describe, expect, it, vi } from "vitest";
import { CHARACTER_IDS } from "../types/agent";
import { getCharacterSkin, getInitialCharacter, persistCharacter } from "./characters";
import { getSkin, SKIN_IDS } from "./skins";

afterEach(() => vi.unstubAllGlobals());

describe("character preferences and palettes", () => {
  it("restores each character and safely defaults with absent, invalid or blocked storage", () => {
    let saved: string | null = null;
    vi.stubGlobal("localStorage", { getItem: () => saved, setItem: (key: string, value: string) => { expect(key).toBe("bosscat.character"); saved = value; } });
    for (const id of CHARACTER_IDS) { persistCharacter(id); expect(getInitialCharacter()).toBe(id); }
    for (const invalid of [null, "unknown", "__proto__"]) { saved = invalid; expect(getInitialCharacter()).toBe("cyber-cat"); }
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } });
    expect(getInitialCharacter()).toBe("cyber-cat");
    expect(() => persistCharacter("whale")).not.toThrow();
  });
  it("preserves cat furs and gives each creature four distinct, readable palettes", () => {
    for (const id of SKIN_IDS) {
      expect(getCharacterSkin("cyber-cat", id)).toBe(getSkin(id));
      expect(getCharacterSkin("overtime-cat", id)).toBe(getSkin(id));
    }
    for (const character of ["whale", "milk-dragon"] as const) {
      const palettes = SKIN_IDS.map((id) => getCharacterSkin(character, id));
      expect(new Set(palettes.map((skin) => skin.fur)).size).toBe(4);
      expect(palettes.every((skin) => skin.fur !== skin.muzzle)).toBe(true);
    }
    expect(getCharacterSkin("whale", "tuxedo").fur).toBe("#3b8cff");
    expect(getCharacterSkin("milk-dragon", "tuxedo").fur).toBe("#ffe066");
  });
});
