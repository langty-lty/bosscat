import { describe, expect, it } from "vitest";
import { AGENT_STATES, CHARACTER_IDS } from "../types/agent";
import { pickBanterLine, pickPetLine } from "./banter";

describe("character banter", () => {
  it.each(CHARACTER_IDS)("has concise bilingual personality lines for %s", (character) => {
    for (const language of ["zh-CN", "en"] as const) for (const seed of [0, 1, 2, 37, -1, NaN, Infinity]) {
      const limit = language === "zh-CN" ? 14 : 28;
      for (const state of AGENT_STATES.filter((state) => state !== "waiting")) {
        const line = pickBanterLine(character, state, language, seed);
        expect(line.trim()).not.toBe("");
        expect(Array.from(line).length, `${character}/${state}: ${line}`).toBeLessThanOrEqual(limit);
        expect(pickBanterLine(character, state, language, seed)).toBe(line);
      }
      const pet = pickPetLine(character, language, seed);
      expect(pet.trim()).not.toBe("");
      expect(Array.from(pet).length, `${character}/pet: ${pet}`).toBeLessThanOrEqual(limit);
      expect(pickPetLine(character, language, seed)).toBe(pet);
      expect(pickBanterLine(character, "waiting", language, seed)).toBe("");
    }
  });
  it("varies curated choices deterministically with the seed", () => {
    expect(pickBanterLine("overtime-cat", "idle", "zh-CN", 0)).not.toBe(pickBanterLine("overtime-cat", "idle", "zh-CN", 1));
    expect(pickPetLine("overtime-cat", "en", 2)).toBe(pickPetLine("overtime-cat", "en", 0));
  });
});
