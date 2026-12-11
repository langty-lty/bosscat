import { describe, expect, it } from "vitest";
import { createCat } from "../demo/scenarios";
import { liveCats } from "./liveCats";
import { DEFAULT_PROVIDER_CHARACTERS } from "../preferences";
import { PROVIDERS } from "../types/agent";

describe("live crew", () => {
  it("shows a calm local listener with no sessions", () => {
    const [cat] = liveCats([], 19284);
    expect(cat.session.state).toBe("idle");
    expect(cat.session.detail).toBe("Listening on :19284");
    expect(cat.session.name).toContain("Waiting for AI");
  });
  it("preserves real session metadata and assigns distinct skins", () => {
    const sessions = ["a", "b", "c", "d"].map((id) => createCat(id).session);
    const cats = liveCats(sessions);
    expect(cats.map((cat) => cat.session)).toEqual(sessions);
    expect(new Set(cats.map((cat) => cat.skin)).size).toBe(4);
    expect(liveCats([...sessions].reverse()).reverse()).toEqual(cats);
  });
  it("localizes the idle listener without changing real metadata", () => {
    const [cat] = liveCats([], 19283, "zh-CN");
    expect(cat.session.name).toBe("BossCat · 等待 AI 开工");
    expect(cat.session.detail).toBe("已就绪 · 监听 :19283");
    expect(liveCats([], undefined, "zh-CN")[0].session.detail).toBe("本地监听已就绪");
    const session = createCat("live").session;
    expect(liveCats([session], 19283, "zh-CN")[0].session).toBe(session);
  });
  it("uses provider defaults, stable identities, and per-session overrides", () => {
    const sessions = ["d", "b", "a", "c"].map((id) => createCat(id).session);
    const cats = liveCats(sessions, undefined, "en", "overtime-cat");
    expect(cats.every((cat) => cat.character === "milk-dragon")).toBe(true);
    expect(liveCats([...sessions].reverse(), undefined, "en", "overtime-cat").reverse()).toEqual(cats);
    const overrides = Object.fromEntries(cats.map((cat) => [cat.session.id, cat.character]));
    overrides.a = "whale";
    const changed = liveCats(sessions, undefined, "en", "milk-dragon", DEFAULT_PROVIDER_CHARACTERS, overrides);
    expect(changed.find((cat) => cat.session.id === "a")?.character).toBe("whale");
    expect(changed.filter((cat) => cat.session.id !== "a")).toEqual(cats.filter((cat) => cat.session.id !== "a"));
    expect(liveCats([], undefined, "en", "whale")[0].character).toBe("whale");
    expect(liveCats([], undefined, "en", "whale", DEFAULT_PROVIDER_CHARACTERS, { "bosscat-idle": "milk-dragon" })[0].character).toBe("milk-dragon");
  });
  it.each(PROVIDERS)("automatically casts %s and respects provider preferences", (provider) => {
    const session = createCat("real", provider, "coding").session;
    expect(liveCats([session])[0].character).toBe(DEFAULT_PROVIDER_CHARACTERS[provider]);
    expect(liveCats([session], undefined, "en", "overtime-cat", { ...DEFAULT_PROVIDER_CHARACTERS, [provider]: "whale" })[0].character).toBe("whale");
  });
  it("never displays more than four real sessions", () => {
    expect(liveCats(Array.from({ length: 7 }, (_, i) => createCat(String(i)).session))).toHaveLength(4);
  });
});
