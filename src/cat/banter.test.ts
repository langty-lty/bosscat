import { describe, expect, it } from "vitest";
import { AGENT_STATES, CHARACTER_IDS, type AgentState, type CharacterId } from "../types/agent";
import { pickBanterLine, pickPetLine, pickCrewTheaterReaction, pickSpendMilestoneLine, SPEND_MILESTONES_USD } from "./banter";

describe("character banter", () => {
  const characters: CharacterId[] = [...CHARACTER_IDS, "custom:roast", "custom:another"];
  it.each(characters)("has concise bilingual personality lines for %s", (character) => {
    for (const language of ["zh-CN", "en"] as const) for (const seed of [0, 1, 2, 37, -1, NaN, Infinity]) {
      const limit = language === "zh-CN" ? 16 : 30;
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
  it.each(characters)("varies every roast mood in both languages for %s", (character) => {
    for (const language of ["zh-CN", "en"] as const) {
      for (const state of ["idle", "coding", "error", "done"] as const) {
        const choices = new Set([0, 1, 2, 3, 4, 5].map((seed) => pickBanterLine(character, state, language, seed)));
        expect(choices.size, `${character}/${language}/${state}`).toBeGreaterThanOrEqual(2);
        expect(choices.size).toBeLessThanOrEqual(3);
      }
      expect(new Set([0, 1, 2].map((seed) => pickPetLine(character, language, seed))).size).toBeGreaterThanOrEqual(2);
      for (const seed of [0, 1, 2]) for (const state of ["thinking", "tool"] as const) {
        expect(pickBanterLine(character, state, language, seed)).toBe(pickBanterLine(character, "coding", language, seed));
      }
    }
  });
  it("varies curated choices deterministically with the seed", () => {
    expect(pickBanterLine("overtime-cat", "idle", "zh-CN", 0)).not.toBe(pickBanterLine("overtime-cat", "idle", "zh-CN", 1));
    expect(pickPetLine("overtime-cat", "en", 2)).toBe(pickPetLine("overtime-cat", "en", 0));
  });
});


describe("crew theater", () => {
  const finisher = { id: "a", name: "Claude", state: "done" as const };
  it.each(["en", "zh-CN"] as const)("roasts a working peer in %s, truncating names", (language) => {
    const peer = { id: "b", name: "abcdefghijklmnopq", state: "coding" as const };
    const previous = new Map<string, AgentState>([["a", "coding"]]);
    for (const seed of [0, 1, NaN, Infinity, -1]) {
      const reaction = pickCrewTheaterReaction([finisher, peer], previous, language, seed)!;
      expect(reaction.sessionId).toBe("a"); expect(reaction.text).toContain("abcdefghijklmn"); expect(reaction.text).not.toContain(peer.name);
      expect(reaction.text).toMatch(language === "zh-CN" ? /坐牢|慢慢熬/ : /Still stuck|Have fun grinding/);
    }
  });
  it.each(["thinking", "tool", "coding"] as const)("responds to done while peer is %s", (state) => {
    expect(pickCrewTheaterReaction([finisher, { id: "b", name: "Codex", state }], new Map([["a", "coding"]]), "en")?.sessionId).toBe("a");
  });
  it.each(["idle", "done"] as const)("lets a %s teammate react to a new error", (state) => {
    for (const language of ["en", "zh-CN"] as const) {
      const name = "Claude-abcdefghijklmnop";
      const reaction = pickCrewTheaterReaction([{ ...finisher, name, state: "error" }, { id: "b", name: "Codex", state }], new Map([["a", "tool"]]), language)!;
      expect(reaction.sessionId).toBe("b"); expect(reaction.text).toContain("Claude-abcdefg"); expect(reaction.text).not.toContain(name);
      expect(reaction.text).toMatch(language === "zh-CN" ? /笑死.*又炸了/ : /LMAO.*blew up again/);
    }
  });
  it("ignores initial states, repeated states, a lone cat, placeholders and unsuitable peers", () => {
    const worker = { id: "b", name: "Codex", state: "coding" as const };
    expect(pickCrewTheaterReaction([finisher, worker], new Map(), "en")).toBeUndefined();
    expect(pickCrewTheaterReaction([finisher, worker], new Map([["a", "done"]]), "en")).toBeUndefined();
    expect(pickCrewTheaterReaction([finisher], new Map([["a", "coding"]]), "en")).toBeUndefined();
    expect(pickCrewTheaterReaction([finisher, { ...worker, id: "bosscat-idle" }], new Map([["a", "coding"]]), "en")).toBeUndefined();
    expect(pickCrewTheaterReaction([finisher, { ...worker, state: "idle" }], new Map([["a", "coding"]]), "en")).toBeUndefined();
    expect(pickCrewTheaterReaction([{ ...finisher, state: "error" }, worker], new Map([["a", "coding"]]), "en")).toBeUndefined();
  });
});
describe("wallet milestone banter", () => {
  it.each(["en", "zh-CN"] as const)("warns only for the highest newly crossed milestone in %s", (language) => {
    expect(SPEND_MILESTONES_USD).toEqual([5, 15, 30, 50]);
    const roasts = new Set<string>();
    for (const milestone of SPEND_MILESTONES_USD) {
      expect(pickSpendMilestoneLine(milestone - 0.01, milestone - 1, language)).toBeUndefined();
      const result = pickSpendMilestoneLine(milestone, milestone - 1, language)!;
      expect(result.milestone).toBe(milestone); expect(result.text).toContain(`$${milestone}`);
      roasts.add(result.text.replace(`$${milestone}`, "$X"));
      expect(pickSpendMilestoneLine(milestone + 0.01, milestone, language)).toBeUndefined();
    }
    expect(pickSpendMilestoneLine(100, 0, language)?.milestone).toBe(50);
    expect(pickSpendMilestoneLine(30, 5, language)?.milestone).toBe(30);
    expect(roasts.size).toBe(4);
  });
  it.each([-10, 0, 4.99, NaN, Infinity])("does not warn at invalid or low spend %s", (cost) => expect(pickSpendMilestoneLine(cost, 0, "en")).toBeUndefined());
});
