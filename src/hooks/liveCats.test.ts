import { describe, expect, it } from "vitest";
import { createCat } from "../demo/scenarios";
import { liveCats } from "./liveCats";
import { defaultCharacterForProvider, mergeKnownAgents, setAgentHidden, setSlotAppearance } from "../preferences";
import { AGENT_STATES, PROVIDERS } from "../types/agent";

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
    expect(cats.map((cat) => cat.session)).toEqual(sessions.map((session, index) => ({ ...session, name: `${session.name} ${index + 1}` })));
    expect(sessions.every((session) => session.name === "Codex")).toBe(true);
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
  it("merges by urgency before the four-AI limit and excludes hidden AIs first", () => {
    const approval = createCat("z", "codex", "waiting").session;
    const sessions = [approval, createCat("a", "codex", "coding").session, createCat("b", "codex", "idle").session,
      ...["claude", "gemini", "cursor", "chatgpt"].map((key, index) => ({ ...createCat(key, key).session, updatedAt: 10 - index }))];
    const cats = liveCats(sessions, undefined, "en", "overtime-cat", {}, {}, { mergeSameAgent: true });
    expect(cats.map((cat) => cat.session)).toEqual([approval, ...sessions.slice(3, 6)]);
    expect(cats[0].agentSlot).toBe(1);
    const known = setAgentHidden(registry, "codex", true);
    expect(liveCats(sessions, undefined, "en", "overtime-cat", known, {}, { mergeSameAgent: true }).map((cat) => cat.session)).toEqual(sessions.slice(3));
  });
  it("keeps stable per-AI slots, metadata, overrides and independent appearances across status reordering", () => {
    const first = { ...createCat("a", "codex", "coding").session, windowHint: "first-window", project: "/project/a" };
    const second = { ...createCat("z", "codex", "waiting").session, windowHint: "second-window", project: "/project/z" };
    const known = setSlotAppearance(setSlotAppearance({}, { key: "codex", name: "Codex" }, 1, { character: "lobster", skin: "calico" }), { key: "codex", name: "Codex" }, 2, { character: "whale", skin: "sakura" });
    const render = (sessions: typeof first[]) => liveCats(sessions, undefined, "en", "overtime-cat", known, {}, { mergeSameAgent: false });
    expect(render([second, first])).toMatchObject([
      { agentSlot: 2, agentKey: "codex", character: "whale", skin: "sakura", session: { ...second, name: "Codex 2" } },
      { agentSlot: 1, agentKey: "codex", character: "lobster", skin: "calico", session: { ...first, name: "Codex 1" } },
    ]);
    expect(render([first, second]).reverse()).toEqual(render([second, first]));
    expect(render([{ ...first, state: "waiting" }, { ...second, state: "idle" }]).map((cat) => [cat.session.id, cat.agentSlot, cat.character, cat.skin])).toEqual([["a", 1, "lobster", "calico"], ["z", 2, "whale", "sakura"]]);
    expect(liveCats([second, first], undefined, "en", "overtime-cat", known, { z: "doubao" })[0]).toMatchObject({ character: "doubao", skin: "sakura", agentSlot: 2 });
    expect(first.name).toBe("Codex"); expect(second.name).toBe("Codex");
  });
  it("numbers each AI separately, limits to visible sessions and preserves single-session identity", () => {
    const sessions = [createCat("b", "codex").session, createCat("d", "claude").session, createCat("a", "codex").session, createCat("c", "claude").session, createCat("0", "codex").session].map((session, index) => ({ ...session, updatedAt: 10 - index }));
    expect(liveCats(sessions).map((cat) => [cat.session.name, cat.agentSlot])).toEqual([["Codex 2", 2], ["Claude 2", 2], ["Codex 1", 1], ["Claude 1", 1]]);
    const [single] = liveCats([sessions[0]]);
    expect(single.session).toBe(sessions[0]); expect(single.agentSlot).toBe(1);
    const named = [{ ...sessions[0], id: "a", name: "Codex 1" }, { ...sessions[0], id: "b", name: "Codex 2" }];
    expect(liveCats(named).map((cat) => cat.session.name)).toEqual(["Codex 1", "Codex 2"]);
  });
  it("retains original custom hook identities when adding display slot names", () => {
    const sessions = ["b", "a"].map((id) => ({ ...createCat(id, "custom").session, name: "MyCI" }));
    const known = setSlotAppearance({}, { key: "myci", name: "MyCI" }, 2, { character: "lobster", skin: "sakura" });
    expect(liveCats(sessions, undefined, "en", "overtime-cat", known).map((cat) => [cat.agentKey, cat.agentSlot, cat.session.name, cat.character])).toEqual([["myci", 2, "MyCI 2", "lobster"], ["myci", 1, "MyCI 1", defaultCharacterForProvider("myci")]]);
    expect(liveCats(sessions, undefined, "en", "overtime-cat", known, {}, { mergeSameAgent: true })[0].session).toBe(sessions[1]);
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
    const sessions = ["codex", "claude", "gemini", "cursor", "chatgpt"].map((provider, index) => ({ ...createCat(provider, provider).session, updatedAt: 10 - index }));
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


describe("urgent session selection", () => {
  it.each(["waiting", "coding"] as const)("chooses a later %s session over the alphabetically first idle session", (state) => {
    const idle = { ...createCat("a", "codex", "idle").session, updatedAt: 1000 };
    const busy = { ...createCat("z", "codex", state).session, updatedAt: 1 };
    for (const sessions of [[idle, busy], [busy, idle]]) {
      expect(liveCats(sessions, undefined, "en", "whale", {}, {}, { mergeSameAgent: true })[0].session).toBe(busy);
    }
  });
  it("ranks approval, errors, work, thinking, done and idle before timestamps", () => {
    const sessions = ["idle", "done", "thinking", "coding", "tool", "error", "waiting"].map((state, index) => ({ ...createCat(String(index), "codex", state as typeof AGENT_STATES[number]).session, updatedAt: index }));
    while (sessions.length) {
      const expected = sessions.at(-1)!;
      expect(liveCats(sessions, undefined, "en", "whale", {}, {}, { mergeSameAgent: true })[0].session).toBe(expected);
      sessions.pop();
    }
  });
  it("uses newest timestamps then stable IDs for equal urgency without mutating the input", () => {
    const a = { ...createCat("a", "codex", "coding").session, updatedAt: 200 };
    const b = { ...createCat("b", "codex", "tool").session, updatedAt: 200 };
    const old = { ...a, id: "0", updatedAt: 100 };
    const sessions = [b, old, a];
    expect(liveCats(sessions, undefined, "en", "whale", {}, {}, { mergeSameAgent: true })[0].session).toBe(a);
    expect(sessions).toEqual([b, old, a]);
  });
  it("filters only idle sessions and keeps completion, approval and errors", () => {
    const sessions = AGENT_STATES.map((state) => createCat(state, state, state).session);
    const cats = liveCats(sessions, undefined, "en", "whale", {}, {}, { activeOnly: true, maxCats: 8 });
    expect(cats.map((cat) => cat.session)).toEqual(sessions.slice(1));
    expect(liveCats(sessions, undefined, "en", "whale", {}, {}, { maxCats: 8 })).toHaveLength(7);
  });
  it.each(["en", "zh-CN"] as const)("falls back to one resting pet without claiming idle AIs are hidden in %s", (language) => {
    const sessions = [createCat("idle", "codex", "idle").session];
    const cats = liveCats(sessions, 19284, language, "whale", {}, {}, { activeOnly: true });
    expect(cats).toHaveLength(1);
    expect(cats[0]).toMatchObject({ character: "whale", session: { id: "bosscat-idle", state: "idle" } });
    expect(cats[0].session.detail).toContain(":19284");
    expect(cats[0].session.detail).not.toContain(language === "en" ? "hidden" : "隐藏");
  });
  it("filters hidden AIs before merging, activity selection and the desk limit", () => {
    const sessions = [createCat("a", "codex", "waiting").session, createCat("b", "codex", "coding").session, createCat("c", "claude", "coding").session, createCat("d", "gemini", "idle").session];
    const known = setAgentHidden(registry, "codex", true);
    expect(liveCats(sessions, undefined, "en", "whale", known, {}, { mergeSameAgent: true, activeOnly: true, maxCats: 1 }).map((cat) => cat.session.id)).toEqual(["c"]);
  });
  it("retains urgent sessions beyond eight desks while preserving their original desk order", () => {
    const idle = Array.from({ length: 8 }, (_, index) => ({ ...createCat(`idle-${index}`, "codex", "idle").session, updatedAt: index }));
    const busy = ["waiting", "error", "coding", "tool", "thinking", "done"].map((state) => createCat(state, state, state as typeof AGENT_STATES[number]).session);
    const sessions = [...idle, ...busy];
    const cats = liveCats(sessions, undefined, "en", "whale", {}, {}, { maxCats: 8 });
    expect(cats.map((cat) => cat.session.id)).toEqual(["idle-6", "idle-7", ...busy.map((session) => session.id)]);
    expect(cats).toHaveLength(8);
    expect(liveCats(sessions, undefined, "en", "whale", {}, {}, { maxCats: 4 }).map((cat) => cat.session.id)).toEqual(["waiting", "error", "coding", "tool"]);
  });
  it.each([[0, 1], [1, 1], [4, 4], [6, 6], [8, 8], [99, 8]])("clamps requested limit %i to %i desks", (requested, expected) => {
    const sessions = Array.from({ length: 10 }, (_, i) => createCat(String(i)).session);
    expect(liveCats(sessions, undefined, "en", "whale", {}, {}, { maxCats: requested })).toHaveLength(expected);
  });
  it("keeps eight numbered appearances stable across input and state changes", () => {
    const sessions = Array.from({ length: 8 }, (_, i) => createCat(String(i), "codex", "coding").session);
    const known = setSlotAppearance({}, { key: "codex", name: "Codex" }, 8, { character: "whale", skin: "sakura" });
    const render = (input: typeof sessions) => liveCats(input, undefined, "en", "whale", known, {}, { maxCats: 8 });
    const cats = render(sessions);
    expect(cats.map((cat) => cat.session.name)).toEqual(Array.from({ length: 8 }, (_, i) => `Codex ${i + 1}`));
    expect(cats[7]).toMatchObject({ agentSlot: 8, character: "whale", skin: "sakura" });
    expect(render([...sessions].reverse()).reverse()).toEqual(cats);
    expect(render(sessions.map((session) => ({ ...session, state: "waiting" }))).map((cat) => [cat.agentSlot, cat.character, cat.skin])).toEqual(cats.map((cat) => [cat.agentSlot, cat.character, cat.skin]));
  });
});


describe("chat client visibility", () => {
  it.each(["chatgpt", "doubao"])("filters only %s window presence, preserving explicit hooks", (provider) => {
    const presence = { ...createCat(`${provider}-presence`, provider).session, source: "presence" };
    const hook = { ...createCat(`${provider}-hook`, provider, "coding").session, source: "hook" };
    const filtered = liveCats([presence, hook], undefined, "en", "overtime-cat", {}, {}, { includeChatApps: false });
    expect(filtered.map((cat) => cat.session.id)).toEqual([hook.id]);
    expect(liveCats([presence, hook])).toHaveLength(2);
    expect(liveCats([presence, hook], undefined, "en", "overtime-cat", {}, {}, { includeChatApps: true })).toHaveLength(2);
    expect(liveCats([presence], undefined, "en", "overtime-cat", {}, {}, { includeChatApps: false })[0].session.id).toBe("bosscat-idle");
  });
  it("normalizes chat providers and preserves coding app presence", () => {
    const chat = { ...createCat("random", "ChatGPT").session, source: "presence" };
    const coding = { ...createCat("claude-presence", "claude").session, source: "presence" };
    expect(liveCats([chat, coding], undefined, "en", "overtime-cat", {}, {}, { includeChatApps: false }).map((cat) => cat.session.id)).toEqual([coding.id]);
  });
});
