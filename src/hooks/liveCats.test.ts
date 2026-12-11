import { describe, expect, it } from "vitest";
import { createCat } from "../demo/scenarios";
import { liveCats } from "./liveCats";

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
  it("uses the saved default, distributes stable characters, and honors per-session overrides", () => {
    const sessions = ["d", "b", "a", "c"].map((id) => createCat(id).session);
    const cats = liveCats(sessions, undefined, "en", "overtime-cat");
    expect(new Set(cats.map((cat) => cat.character)).size).toBe(4);
    expect(cats.find((cat) => cat.session.id === "a")?.character).toBe("overtime-cat");
    expect(liveCats([...sessions].reverse(), undefined, "en", "overtime-cat").reverse()).toEqual(cats);
    const overrides = Object.fromEntries(cats.map((cat) => [cat.session.id, cat.character]));
    overrides.a = "milk-dragon";
    const changed = liveCats(sessions, undefined, "en", "milk-dragon", overrides);
    expect(changed.find((cat) => cat.session.id === "a")?.character).toBe("milk-dragon");
    expect(changed.filter((cat) => cat.session.id !== "a")).toEqual(cats.filter((cat) => cat.session.id !== "a"));
    expect(liveCats([], undefined, "en", "whale")[0].character).toBe("whale");
    expect(liveCats([], undefined, "en", "whale", { "bosscat-idle": "milk-dragon" })[0].character).toBe("milk-dragon");
  });
});
