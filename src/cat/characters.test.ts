import { afterEach, describe, expect, it, vi } from "vitest";
import { CHARACTER_IDS, MASCOT_CHARACTER_IDS, AI_GIRL_CHARACTER_IDS, type CatSkinId } from "../types/agent";
import { getCharacterSkin, getInitialCharacter, persistCharacter } from "./characters";
import { getSkin, SKIN_IDS } from "./skins";

afterEach(() => vi.unstubAllGlobals());

describe("character preferences and palettes", () => {
  it("partitions exactly 14 characters into five mascots and nine AI girls", () => {
    expect(MASCOT_CHARACTER_IDS).toEqual(["overtime-cat", "lobster", "milk-dragon", "doubao", "cyber-cat"]);
    expect(AI_GIRL_CHARACTER_IDS).toEqual(["whale", "gpt-girl", "claude-girl", "gemini-girl", "grok-girl", "glm-girl", "qwen-girl", "kimi-girl", "ernie-girl"]);
    expect(CHARACTER_IDS).toEqual([...MASCOT_CHARACTER_IDS, ...AI_GIRL_CHARACTER_IDS]);
    expect(new Set(CHARACTER_IDS).size).toBe(14);
  });
  it("restores each character and safely defaults with absent, invalid or blocked storage", () => {
    let saved: string | null = null;
    vi.stubGlobal("localStorage", { getItem: () => saved, setItem: (key: string, value: string) => { expect(key).toBe("bosscat.character"); saved = value; } });
    for (const id of CHARACTER_IDS) { persistCharacter(id); expect(getInitialCharacter()).toBe(id); }
    for (const invalid of [null, "unknown", "__proto__"]) { saved = invalid; expect(getInitialCharacter()).toBe("overtime-cat"); }
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } });
    expect(getInitialCharacter()).toBe("overtime-cat");
    expect(() => persistCharacter("whale")).not.toThrow();
  });
  it("preserves cat furs and gives each creature four distinct, readable palettes", () => {
    for (const id of SKIN_IDS) {
      expect(getCharacterSkin("cyber-cat", id)).toBe(getSkin(id));
      expect(getCharacterSkin("overtime-cat", id)).toBe(getSkin(id));
    }
    for (const character of CHARACTER_IDS) {
      const palettes = SKIN_IDS.map((id) => getCharacterSkin(character, id));
      expect(new Set(palettes.map((skin) => skin.fur)).size).toBe(4);
      expect(palettes.every((skin) => skin.fur !== skin.muzzle)).toBe(true);
      expect(getCharacterSkin(character, "unknown" as CatSkinId)).toEqual(getCharacterSkin(character, "tuxedo"));
    }
    expect(getCharacterSkin("whale", "tuxedo")).toMatchObject({ fur: "#2f4785", patch: "#466eb8", innerEar: "#6ec4e8", muzzle: "#ffe9df" });
    expect(getCharacterSkin("milk-dragon", "tuxedo")).toMatchObject({ fur: "#ffd84d", patch: "#f5b623", muzzle: "#f3e6d3", innerEar: "#8ed68c" });
  });
});
