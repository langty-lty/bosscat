import { afterEach, describe, expect, it, vi } from "vitest";
import { AGENT_STATES, CHARACTER_IDS, PROVIDERS } from "../types/agent";
import { SKIN_IDS } from "../cat/skins";
import { detectLanguage, getInitialLanguage, localizeDetail, persistLanguage, translations } from ".";

afterEach(() => vi.unstubAllGlobals());

describe("app language", () => {
  it.each([[null, "zh-CN", "zh-CN"], [null, "ZH-TW", "zh-CN"], [null, "en-US", "en"], [null, "fr", "en"], ["en", "zh-CN", "en"], ["zh-CN", "en", "zh-CN"], ["invalid", "zh-HK", "zh-CN"]])("resolves saved %s and locale %s", (saved, locale, expected) => {
    expect(detectLanguage(saved, locale!)).toBe(expected);
  });

  it("reads and persists the user's language choice", () => {
    const values = new Map();
    vi.stubGlobal("navigator", { language: "zh-CN" });
    vi.stubGlobal("localStorage", { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
    expect(getInitialLanguage()).toBe("zh-CN");
    persistLanguage("en");
    expect(values.get("bosscat.lang")).toBe("en");
    expect(getInitialLanguage()).toBe("en");
  });

  it("works when storage is unavailable", () => {
    vi.stubGlobal("navigator", { language: "en-US" });
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } });
    expect(getInitialLanguage()).toBe("en");
    expect(() => persistLanguage("zh-CN")).not.toThrow();
  });

  it("covers every visible label in both languages", () => {
    function leaves(value: object, prefix = ""): [string, string][] {
      return Object.entries(value).flatMap(([key, item]) => typeof item === "string" ? [[`${prefix}${key}`, item] as [string, string]] : leaves(item, `${prefix}${key}.`));
    }
    expect(leaves(translations.en).map(([key]) => key)).toEqual(leaves(translations["zh-CN"]).map(([key]) => key));
    for (const text of Object.values(translations)) {
      expect(leaves(text).every(([, value]) => value.trim().length > 0)).toBe(true);
      expect(Object.keys(text.states)).toEqual(AGENT_STATES);
      expect(Object.keys(text.skins)).toEqual(SKIN_IDS);
      expect(Object.keys(text.accessories)).toEqual(PROVIDERS);
      expect(Object.keys(text.characters)).toEqual(CHARACTER_IDS);
      expect(Object.keys(text.characterHints)).toEqual(CHARACTER_IDS);
      expect(Object.keys(text.characterGroups)).toEqual(["mascots", "girls"]);
      for (const id of CHARACTER_IDS) expect(Object.keys(text.palettes[id])).toEqual(SKIN_IDS);
      expect(text.cues).toHaveLength(8);
    }
    expect(translations["zh-CN"].waiting).toBe("老板，等你拍板！");
    expect(translations.en.waiting).toBe("Needs your approval!");
  });

  it("translates built-in metadata and preserves custom messages", () => {
    expect(localizeDetail("Local Codex activity", "zh-CN")).toBe("本地 Codex 活动");
    expect(localizeDetail("my project message", "zh-CN")).toBe("my project message");
    expect(localizeDetail("Local Codex activity", "en")).toBe("Local Codex activity");
  });
});
