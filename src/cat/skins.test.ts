import { describe, expect, it } from "vitest";
import { getProviderTheme } from "./skins";

describe("open provider themes", () => {
  it.each(["chatgpt", "dsh", "workbuddy", "opencode", "windsurf", "trae", "kiro", "kimi", "qwen", "custom-bot", "__proto__", "constructor", ""])("always gives %s a stable valid color and accessory", (provider) => {
    const theme = getProviderTheme(provider);
    expect(theme.color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(theme.accessory.length).toBeGreaterThan(0);
    expect(getProviderTheme(provider)).toEqual(theme);
  });
  it("normalizes names before choosing themes", () => {
    expect(getProviderTheme("DSH")).toEqual(getProviderTheme("dsh"));
    expect(getProviderTheme("WorkBuddy")).toEqual(getProviderTheme("workbuddy"));
  });
});
