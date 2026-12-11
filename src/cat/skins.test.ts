import { describe, expect, it } from "vitest";
import { getProviderTheme, providerThemes } from "./skins";
import { getProviderName, KNOWN_PROVIDERS, PROVIDERS } from "../types/agent";

describe("open provider themes", () => {
  it.each(["t3", "chatgpt", "dsh", "workbuddy", "opencode", "windsurf", "trae", "kiro", "kimi", "qwen", "custom-bot", "__proto__", "constructor", ""])("always gives %s a stable valid color and accessory", (provider) => {
    const theme = getProviderTheme(provider);
    expect(theme.color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(theme.accessory.length).toBeGreaterThan(0);
    expect(getProviderTheme(provider)).toEqual(theme);
  });
  it("keeps T3 out of built-in agents while supporting manually posted hooks", () => {
    expect(PROVIDERS).not.toContain("t3");
    expect(Object.hasOwn(KNOWN_PROVIDERS, "t3")).toBe(false);
    expect(Object.hasOwn(providerThemes, "t3")).toBe(false);
    expect(getProviderName("t3")).toBe("T3");
    expect(getProviderTheme("t3").accessory).toBe("Neon badge");
  });
  it("normalizes names before choosing themes", () => {
    expect(getProviderTheme("DSH")).toEqual(getProviderTheme("dsh"));
    expect(getProviderTheme("WorkBuddy")).toEqual(getProviderTheme("workbuddy"));
  });
});
