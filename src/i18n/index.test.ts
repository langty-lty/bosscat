import { afterEach, describe, expect, it, vi } from "vitest";
import { AGENT_STATES, CHARACTER_IDS, MODEL_STYLE_IDS, PROVIDERS } from "../types/agent";
import { SKIN_IDS } from "../cat/skins";
import { detectLanguage, getInitialLanguage, localizeDetail, persistLanguage, translations } from ".";

afterEach(() => vi.unstubAllGlobals());

describe("app language", () => {
  it.each(["zh-CN", "en"] as const)("uses original character names and local compatibility wording in %s", (language) => {
    const t = translations[language];
    expect(Object.values(t.characters)).toEqual(language === "zh-CN"
      ? ["加班猫", "小龙虾", "豆奶", "赛博猫", "鲸鱼娘", "银龙娘", "学者娘", "星猫娘", "哥特娘", "墨狼娘", "青云娘", "月光娘", "竹墨娘"]
      : ["Overtime Cat", "Coding Lobster", "Soy Milk", "Cyber Cat", "Whale Maid", "Silver Dragon", "Scholar Girl", "Starcat Girl", "Gothic Girl", "Ink Wolf", "Cloud Hanfu", "Moonlight Girl", "Bamboo Ink"]);
    expect(t.characterGroups).toEqual(language === "zh-CN" ? { mascots: "萌宠 / 梗", girls: "萌娘图鉴" } : { mascots: "Mascots & memes", girls: "Chibi Collection" });
    expect(t.characterHints.doubao).toContain(language === "zh-CN" ? "白色豆奶" : "white soy-milk");
    expect(t.characterHints.doubao).toContain(language === "zh-CN" ? "嫩芽与吸管" : "sprout, a straw");
    expect(t.trademarkDisclaimer).toBe(language === "zh-CN"
      ? "免责声明：BossCat 仅做本地兼容性监测与状态可视化。界面提及的第三方 AI 工具名称（如 Codex、Claude Code、Gemini、Cursor 等）及其商标均归各自权利人所有，与本项目无任何官方关联。全部内置角色均为原创形象。"
      : "Disclaimer: BossCat performs local compatibility monitoring only. Third-party AI tool names mentioned (such as Codex, Claude Code, Gemini, Cursor) are trademarks of their respective owners with no official affiliation or endorsement. All built-in characters are original.");
  });
  it.each(["en", "zh-CN"] as const)("labels GitHub support and its successful opening in %s", (language) => {
    const t = translations[language];
    expect(t.starOnGithub).toBe(language === "zh-CN" ? "觉得好用？去 GitHub 点个 Star" : "Enjoying BossCat? Star on GitHub");
    expect(t.starOpened).toBe(language === "zh-CN" ? "感谢支持！已打开 BossCat GitHub 仓库 ⭐" : "Thanks for your support! Opened BossCat on GitHub ⭐");
  });
  it.each(["en", "zh-CN"] as const)("formats update prompts and release links in %s", (language) => {
    const t = translations[language];
    expect(t.updated.replace("{version}", "0.6.1").replace("{sha}", "b7e513b")).toBe(language === "zh-CN" ? "✨ 已更新至最新版 v0.6.1 (b7e513b)" : "✨ Updated to v0.6.1 (b7e513b)");
    for (const template of [t.updateAvailable, t.alreadyLatest, t.desktopUpdateTitle, t.desktopUpdatedTitle]) {
      const message = template.replace("{version}", "0.7.0");
      expect(message).toContain("v0.7.0"); expect(message).not.toMatch(/\{.+\}/);
    }
  });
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
      expect(Object.keys(text.modelStyles)).toEqual([...MODEL_STYLE_IDS]);
      expect(Object.keys(text.states)).toEqual(AGENT_STATES);
      expect(Object.keys(text.skins)).toEqual(SKIN_IDS);
      expect(Object.keys(text.accessories)).toEqual(PROVIDERS);
      expect(Object.keys(text.characters)).toEqual(CHARACTER_IDS);
      expect(Object.keys(text.characterHints)).toEqual(CHARACTER_IDS);
      expect(Object.keys(text.characterGroups)).toEqual(["mascots", "girls"]);
      for (const id of CHARACTER_IDS) expect(Object.keys(text.palettes[id])).toEqual(SKIN_IDS);
    }
    expect(translations["zh-CN"].waiting).toBe("老板，等你拍板！");
    expect(translations.en.waiting).toBe("Needs your approval!");
  });

  it("translates built-in metadata and preserves custom messages", () => {
    expect(localizeDetail("Local Codex activity", "zh-CN")).toBe("本地 Codex 活动");
    expect(localizeDetail("my project message", "zh-CN")).toBe("my project message");
    expect(localizeDetail("Local Codex activity", "en")).toBe("Local Codex activity");
  });
  it.each(["zh-CN", "en"] as const)("explains session merging and slot appearance controls in %s", (language) => {
    const t = translations[language];
    expect(t.mergeSameAgent).toBe(language === "zh-CN" ? "同类只显示 1 只" : "One pet per AI");
    expect(t.mergeSameAgentTitle).toContain(language === "zh-CN" ? "待审批" : "busiest");
    expect(t.addAgentSlot.replace("{name}", "Codex 2")).toContain("Codex 2");
    expect(t.removeAgentSlot.replace("{name}", "Codex 2")).toContain("Codex 2");
    expect(t.addAgentSlotButton.startsWith("+")).toBe(true);
  });
});


it.each(["en", "zh-CN"] as const)("labels row modes, desk limits, activity and Codex Notify in %s", (language) => {
  const t = translations[language]; const zh = language === "zh-CN";
  expect(t.layoutRows).toBe(zh ? "排列" : "Rows");
  expect(t.rowModes).toEqual(zh ? { single: "单排", multi: "多排" } : { single: "Single row", multi: "Multi-row" });
  expect(t.maxCats).toBe(zh ? "最多显示" : "Max pets");
  expect(t.activeOnly).toBe(zh ? "仅显示干活中" : "Active only");
  expect(t.activeOnlyTitle).toContain(zh ? "空闲" : "idle");
  expect(t.copyCodexNotify).toBe(zh ? "复制 Codex Notify" : "Copy Codex Notify");
});


it.each(["en", "zh-CN"] as const)("labels desktop appearance, focus and system integration in %s", (language) => {
  const t = translations[language]; const zh = language === "zh-CN";
  expect(t.opacity).toBe(zh ? "不透明度" : "Opacity"); expect(t.flip).toBe(zh ? "水平镜像" : "Flip");
  expect(t.pomodoro).toBe(zh ? "咖啡专注" : "Coffee focus");
  expect(t.globalHotkeysTitle).toContain("Shift+G"); expect(t.globalHotkeysTitle).toContain("Shift+B");
  expect(t.notificationsTitle).toContain("30"); expect(t.trayStatusTitle).toContain("✋");
  expect(t.quotaWarning.replace("{percent}", "85")).toContain("85%"); expect(t.coffeeBreak).toContain("☕");
});


describe("v0.7 bilingual controls", () => {
  it.each(["en", "zh-CN"] as const)("includes every hover fade, hook and decor label in %s", (language) => {
    const t = translations[language];
    for (const key of ["hoverFade", "hoverFadeTitle", "includeChatApps", "includeChatAppsTitle", "deskDecor", "decorMilestones", "decorLocked", "decorUnlocked", "autoConfigureClaude", "autoConfigureCodex", "hookConfigured", "hookConfigureFailed"] as const) {
      expect(t[key].trim()).not.toBe(""); expect(t[key]).not.toMatch(/undefined|NaN/);
    }
    expect(Object.keys(t.decorRequirements)).toEqual(["sprout", "dualMonitor", "goldKeyboard", "luckyCat", "nightShift"]);
    for (const label of Object.values(t.decorRequirements)) expect(label).toMatch(/tokens|22:00/);
    expect(t.decorRequirements.nightShift).toContain("05:59");
    expect(t.includeChatApps).toBe(language === "en" ? "Include chat apps" : "显示聊天客户端");
    expect(t.hoverFadeTitle).toContain(language === "en" ? "settings button stays visible" : "设置按钮持续显示");
  });
});


it.each(["en", "zh-CN"] as const)("covers desk themes, audio, alerts and update progress in %s", (language) => {
  const t = translations[language];
  expect(Object.keys(t.deskThemes)).toEqual(["cyber-neon", "mac-minimal", "retro-cream", "sakura-desk"]);
  expect(Object.keys(t.soundProfiles)).toEqual(["thocky", "clicky", "meow"]);
  expect(Object.keys(t.ambientModes)).toEqual(["off", "purr", "rain"]);
  expect(Object.keys(t.updateStages)).toEqual(["downloading", "verifying", "installing", "restarting"]);
  expect(t.updateStages.verifying).toContain("SHA-256"); expect(t.globalHotkeysTitle).toContain("Shift+N");
  expect(t.stalled).toContain("⏳"); expect(t.overBudget).toContain("💸"); expect(t.copyReportPng).toContain("📋");
});


it("labels all four modeling styles in Chinese and English", () => {
  expect(translations["zh-CN"].modelStyle).toBe("建模画风");
  expect(translations.en.modelStyle).toBe("Model style");
  expect(Object.values(translations["zh-CN"].modelStyles)).toEqual(["原画立绘", "赛璐璐贴纸", "3D 手办", "高精像素"]);
  expect(Object.values(translations.en.modelStyles)).toEqual(["Gacha Chibi", "Cel Sticker", "3D Figurine", "HD Pixel"]);
});
