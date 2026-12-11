import { describe, expect, it } from "vitest";
import { createCat, getPreset, getReelFrame, presets, REEL_DURATION, reelCues } from "./scenarios";
import { AGENT_STATES, CHARACTER_IDS, clampIntensity, PROVIDERS } from "../types/agent";
import { getSkin, providerThemes, SKIN_IDS, skins } from "../cat/skins";
import { updateParticles, type CatAnimation } from "../cat/drawCat";

describe("scenario contract", () => {
  it.each([[-2, 0], [0, 0], [0.52, 0.52], [1, 1], [10, 1], [NaN, 0], [Infinity, 0], [-Infinity, 0]])("clamps intensity %s to %s", (input, output) => {
    expect(clampIntensity(input)).toBe(output);
    expect(createCat("test", "codex", "coding", input).session.intensity).toBe(output);
  });

  it("provides isolated, valid presets with unique crew identities", () => {
    for (const preset of presets) {
      const cats = getPreset(preset.id);
      expect(cats.length).toBeGreaterThanOrEqual(1);
      expect(cats.length).toBeLessThanOrEqual(4);
      expect(new Set(cats.map((cat) => cat.session.id)).size).toBe(cats.length);
      for (const { session } of cats) expect(AGENT_STATES).toContain(session.state);
    }
    expect(getPreset("crew").map((cat) => [cat.session.provider, cat.session.state])).toEqual([["codex", "coding"], ["claude", "tool"], ["gemini", "thinking"]]);
    const first = getPreset("frenzy"); first[0].session.state = "error";
    expect(getPreset("frenzy")[0].session.state).toBe("coding");
  });

  it("changes cues at exact boundaries and loops at 18 seconds", () => {
    for (let index = 0; index < reelCues.length; index++) {
      const cue = reelCues[index];
      expect(getReelFrame(cue.at).cue).toEqual(cue);
      if (index) expect(getReelFrame(cue.at - 1).cue).toEqual(reelCues[index - 1]);
      expect(getReelFrame(cue.at + REEL_DURATION * 3).cue).toEqual(cue);
    }
    expect(getReelFrame(REEL_DURATION).position).toBe(0);
    expect(getReelFrame(-1).cue.state).toBe("done");
    expect(getReelFrame(NaN).cue.state).toBe("idle");
    expect(getReelFrame(6500).cats).toHaveLength(4);
    expect(getReelFrame(9500).cats).toHaveLength(1);
    expect(new Set(reelCues.flatMap((cue) => getReelFrame(cue.at).cats.map((cat) => cat.session.state)))).toEqual(new Set(AGENT_STATES));
  });
  it("mixes mascots and AI girls in the all-star preset and reel", () => {
    expect(createCat("default").character).toBe("cyber-cat");
    const crew = getPreset("all-star");
    expect(crew.map((cat) => [cat.character, cat.session.provider, cat.session.state])).toEqual([
      ["overtime-cat", "codex", "coding"], ["lobster", "claude", "coding"], ["whale", "t3", "tool"], ["gemini-girl", "gemini", "done"],
    ]);
    expect(crew[0].session.intensity).toBe(0.95);
    expect(getReelFrame(6500).cats).toEqual(crew);
    crew[0].character = "whale";
    expect(getPreset("all-star")[0].character).toBe("overtime-cat");
    const reelCast = new Set(reelCues.flatMap((cue) => getReelFrame(cue.at).cats.map((cat) => cat.character)));
    for (const character of ["overtime-cat", "lobster", "whale", "milk-dragon", "doubao", "gemini-girl", "gpt-girl", "claude-girl", "kimi-girl"] as const) expect(reelCast.has(character)).toBe(true);
    expect([...reelCast].every((id) => CHARACTER_IDS.includes(id))).toBe(true);
  });
  it("localizes reel captions and leaves waiting copy to the canvas locale", () => {
    expect(getReelFrame(9500, "zh-CN").cue.label).toBe("老板，搭把手");
    expect(getReelFrame(9500, "en").cue.label).toBe("A little human help");
    expect(getReelFrame(9500, "zh-CN").cats[0].session.waitingMessage).toBeUndefined();
  });
});

describe("skins and costumes", () => {
  it("resolves all four skins and safely falls back for unknown keys", () => {
    expect(SKIN_IDS).toHaveLength(4);
    for (const id of SKIN_IDS) expect(getSkin(id)).toBe(skins[id]);
    for (const id of ["unknown", "__proto__", "toString"]) expect(getSkin(id)).toBe(skins.tuxedo);
    for (const provider of PROVIDERS) expect(providerThemes[provider].color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(new Set(Object.values(providerThemes).map((theme) => theme.accessory)).size).toBe(Object.keys(providerThemes).length);
  });
});

describe("particle lifecycle", () => {
  it("caps particles, clears old state effects, bursts once on done, and expires them", () => {
    const animation: CatAnimation = { state: "idle", enteredAt: 0, lastSpawn: 0, particles: [] };
    const session = createCat("test", "codex", "coding", 1).session;
    for (let frame = 0; frame < 3600; frame++) updateParticles(animation, session, frame / 60, 1 / 60);
    expect(animation.particles.length).toBeLessThanOrEqual(65);
    session.state = "done"; updateParticles(animation, session, 60, 0);
    expect(animation.particles).toHaveLength(42);
    updateParticles(animation, session, 60.01, 0);
    expect(animation.particles).toHaveLength(42);
    updateParticles(animation, session, 63, 3);
    expect(animation.particles).toHaveLength(0);
    session.state = "error"; updateParticles(animation, session, 64, 0);
    expect(animation.particles.some((particle) => particle.kind === "smoke")).toBe(true);
  });
});
