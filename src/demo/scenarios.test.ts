import { describe, expect, it } from "vitest";
import { createCat } from "./scenarios";
import { clampIntensity, PROVIDERS } from "../types/agent";
import { getSkin, providerThemes, SKIN_IDS, skins } from "../cat/skins";
import { updateParticles, type CatAnimation } from "../cat/drawCat";

describe("scenario contract", () => {
  it.each([[-2, 0], [0, 0], [0.52, 0.52], [1, 1], [10, 1], [NaN, 0], [Infinity, 0], [-Infinity, 0]])("clamps intensity %s to %s", (input, output) => {
    expect(clampIntensity(input)).toBe(output);
    expect(createCat("test", "codex", "coding", input).session.intensity).toBe(output);
  });

  it("creates independent cats for live sessions", () => {
    expect(createCat("default").character).toBe("cyber-cat");
    const first = createCat("live"); first.session.state = "error";
    expect(createCat("live").session.state).toBe("idle");
    expect(createCat("waiting", "codex", "waiting").session.waitingMessage).toBeUndefined();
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
