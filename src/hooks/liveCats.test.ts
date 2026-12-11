import { describe, expect, it } from "vitest";
import { createCat } from "../demo/scenarios";
import { liveCats } from "./liveCats";
import { defaultCharacterForProvider, mergeKnownAgents, setAgentHidden } from "../preferences";
import { PROVIDERS } from "../types/agent";

const registry = mergeKnownAgents({}, PROVIDERS.map((key) => ({ key, name: key })));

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
    const changed = liveCats(sessions, undefined, "en", "milk-dragon", registry, overrides);
    expect(changed.find((cat) => cat.session.id === "a")?.character).toBe("whale");
    expect(changed.filter((cat) => cat.session.id !== "a")).toEqual(cats.filter((cat) => cat.session.id !== "a"));
    expect(liveCats([], undefined, "en", "whale")[0].character).toBe("whale");
    expect(liveCats([], undefined, "en", "whale", registry, { "bosscat-idle": "milk-dragon" })[0].character).toBe("milk-dragon");
  });
  it.each(PROVIDERS)("automatically casts %s and respects provider preferences", (provider) => {
    const session = createCat("real", provider, "coding").session;
    expect(liveCats([session])[0].character).toBe(defaultCharacterForProvider(provider));
    expect(liveCats([session], undefined, "en", "overtime-cat", { ...registry, [provider]: { ...registry[provider], character: "whale" } })[0].character).toBe("whale");
  });
  it("never displays more than four real sessions", () => {
    expect(liveCats(Array.from({ length: 7 }, (_, i) => createCat(String(i)).session))).toHaveLength(4);
  });
  it("filters hidden providers before taking four desks so the fifth session fills the slot", () => {
    const sessions = ["codex", "claude", "gemini", "cursor", "chatgpt"].map((provider) => createCat(provider, provider).session);
    const known = setAgentHidden(registry, "codex", true);
    const cats = liveCats(sessions, undefined, "en", "overtime-cat", known);
    expect(cats.map((cat) => cat.session)).toEqual(sessions.slice(1));
    expect(liveCats(sessions, undefined, "en", "overtime-cat", setAgentHidden(known, "codex", false)).map((cat) => cat.session)).toEqual(sessions.slice(0, 4));
  });
  it.each(["zh-CN", "en"] as const)("keeps one resting cat and explains all hidden AIs in %s", (language) => {
    const known = setAgentHidden(setAgentHidden(registry, "codex", true), "claude", true);
    const sessions = [createCat("one", "codex").session, createCat("two", "claude").session, createCat("three", "codex").session];
    const cats = liveCats(sessions, 19284, language, "whale", known);
    expect(cats).toHaveLength(1);
    expect(cats[0]).toMatchObject({ character: "whale", session: { id: "bosscat-idle", state: "idle", detail: language === "zh-CN" ? "已隐藏 2 个 AI · 在设置中恢复" : "2 hidden · restore in Settings" } });
    expect(liveCats([], 19284, language, "whale", known)[0].session.detail).toContain(":19284");
  });
  it("hides all sessions of a custom AI without hiding a different custom tool", () => {
    const known = setAgentHidden(mergeKnownAgents({}, [{ key: "myci", name: "MyCI" }]), "myci", true);
    const hidden = { ...createCat("custom-one", "custom").session, name: "MyCI" };
    const visible = { ...hidden, id: "custom-two", name: "OtherBot" };
    expect(liveCats([hidden, { ...hidden, id: "custom-three" }, visible], undefined, "en", "overtime-cat", known).map((cat) => cat.session)).toEqual([visible]);
  });
  it("restores characters and palettes for any provider and separate custom tools", () => {
    const known = mergeKnownAgents({}, [{ key: "dsh", name: "DSH" }, { key: "workbuddy", name: "WorkBuddy" }, { key: "myci", name: "MyCI" }]);
    known.dsh = { ...known.dsh, character: "lobster", skin: "sakura" };
    known.myci = { ...known.myci, character: "whale", skin: "calico" };
    const dsh = createCat("next-day-session", "dsh").session;
    const workbuddy = { ...createCat("hook", "custom").session, name: "WorkBuddy" };
    const myci = { ...workbuddy, id: "myci-hook", name: "MyCI" };
    const cats = liveCats([dsh, workbuddy, myci], undefined, "en", "cyber-cat", known);
    expect(cats.map(({ character }) => character)).toEqual(["lobster", "overtime-cat", "whale"]);
    expect(cats.map(({ skin }) => skin)).toEqual(["sakura", "tuxedo", "calico"]);
    expect(liveCats([createCat("unknown", "custom-bot").session])[0].character).toBe(defaultCharacterForProvider("custom-bot"));
  });
});
