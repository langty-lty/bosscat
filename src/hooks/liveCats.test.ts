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
});
