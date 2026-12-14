import { afterEach, describe, expect, it, vi } from "vitest";
import { CHARACTER_IDS, MODEL_STYLE_IDS } from "../types/agent";
import { getCharacterSkin } from "./characters";
import { SKIN_IDS } from "./skins";
import { clearModelSpriteCache, getLoadedModelSprite, getPreparedModelSprite, modelSpriteUrl, paletteFilterForSkin, preloadModelSprites, setModelSpriteForTest } from "./modelSprites";

class SpriteImage extends EventTarget {
  static created: SpriteImage[] = [];
  src = "";
  complete = false;
  naturalWidth = 0;
  naturalHeight = 0;
  onerror?: () => void;
  constructor() { super(); SpriteImage.created.push(this); }
  load() { this.complete = true; this.naturalWidth = 576; this.naturalHeight = 544; this.dispatchEvent(new Event("load")); }
  fail() { this.complete = true; this.onerror?.(); this.dispatchEvent(new Event("error")); }
}

afterEach(() => {
  clearModelSpriteCache(); SpriteImage.created = [];
  vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs();
});

describe("model sprite assets", () => {
  it.each(MODEL_STYLE_IDS)("ships exactly the 13 surviving portraits in %s", async (style) => {
    const moduleName = "node:fs";
    const fs: { readdirSync(path: string): string[] } = await import(moduleName);
    expect(fs.readdirSync(`public/models/${style}`).sort()).toEqual(CHARACTER_IDS.map((id) => `${id}.png`).sort());
  });
  it.each(MODEL_STYLE_IDS.flatMap((style) => CHARACTER_IDS.map((character) => ({ style, character }))))("resolves $style / $character", ({ style, character }) => {
    expect(modelSpriteUrl(style, character)).toBe(`/models/${style}/${character}.png`);
  });
  it.each(MODEL_STYLE_IDS)("preloads all 13 Retina front-facing portraits for %s without replacing their dimensions", async (style) => {
    vi.stubGlobal("Image", SpriteImage);
    const ready = preloadModelSprites(style, [...CHARACTER_IDS, "custom:portrait"]);
    expect(SpriteImage.created).toHaveLength(13);
    SpriteImage.created.forEach((image) => image.load());
    await ready;
    CHARACTER_IDS.forEach((character, index) => {
      const image = getLoadedModelSprite(style, character);
      expect(image).toBe(SpriteImage.created[index]);
      expect(image).toMatchObject({ src: modelSpriteUrl(style, character), naturalWidth: 576, naturalHeight: 544 });
    });
    expect(SpriteImage.created).toHaveLength(13);
  });
  it.each(["/nested", "/nested/", "/nested///", ""])("normalizes the deployment base %s", (base) => {
    vi.stubEnv("BASE_URL", base);
    expect(modelSpriteUrl("hd-pixel", "whale")).toBe(`${base ? "/nested/" : "/"}models/hd-pixel/whale.png`);
  });
  it("lazily caches each style and character and exposes only complete images", () => {
    vi.stubGlobal("Image", SpriteImage);
    expect(getLoadedModelSprite("gacha-chibi", "whale")).toBeUndefined();
    const image = SpriteImage.created[0];
    expect(image.src).toBe("/models/gacha-chibi/whale.png");
    expect(getLoadedModelSprite("gacha-chibi", "whale")).toBeUndefined();
    expect(SpriteImage.created).toHaveLength(1);
    image.load();
    expect(getLoadedModelSprite("gacha-chibi", "whale")).toBe(image);
    getLoadedModelSprite("hd-pixel", "whale"); getLoadedModelSprite("gacha-chibi", "lobster");
    expect(SpriteImage.created).toHaveLength(3);
  });
  it("records failures without throwing or retrying every animation frame", async () => {
    vi.stubGlobal("Image", SpriteImage);
    getLoadedModelSprite("live2d-cel", "doubao");
    SpriteImage.created[0].fail();
    expect(getLoadedModelSprite("live2d-cel", "doubao")).toBeUndefined();
    await preloadModelSprites("live2d-cel", ["doubao"]);
    expect(SpriteImage.created).toHaveLength(1);
  });
  it("supports injection, removal, and clearing cached images", () => {
    vi.stubGlobal("Image", undefined);
    const image = { complete: true, naturalWidth: 10 } as HTMLImageElement;
    const url = modelSpriteUrl("figurine-3d", "overtime-cat");
    setModelSpriteForTest(url, image);
    expect(getLoadedModelSprite("figurine-3d", "overtime-cat")).toBe(image);
    setModelSpriteForTest(url, undefined);
    expect(getLoadedModelSprite("figurine-3d", "overtime-cat")).toBeUndefined();
    setModelSpriteForTest(url, image); clearModelSpriteCache();
    expect(getLoadedModelSprite("figurine-3d", "overtime-cat")).toBeUndefined();
  });
  it("settles mixed successes and errors early, deduplicates and ignores custom characters", async () => {
    vi.useFakeTimers(); vi.stubGlobal("Image", SpriteImage);
    const promise = preloadModelSprites("gacha-chibi", ["whale", "custom:body", "whale", "doubao"]);
    expect(SpriteImage.created).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(1);
    SpriteImage.created[0].load(); SpriteImage.created[1].fail();
    await promise;
    expect(vi.getTimerCount()).toBe(0);
    await preloadModelSprites("gacha-chibi", ["whale", "doubao"]);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("bounds missing assets by the timeout and removes event listeners", async () => {
    vi.useFakeTimers(); vi.stubGlobal("Image", SpriteImage);
    vi.stubGlobal("navigator", { userAgent: "browser" });
    let settled = false;
    const promise = preloadModelSprites("hd-pixel", ["cyber-cat"], 40).then(() => { settled = true; });
    const remove = vi.spyOn(SpriteImage.created[0], "removeEventListener");
    await vi.advanceTimersByTimeAsync(39); expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1); await promise;
    expect(settled).toBe(true); expect(vi.getTimerCount()).toBe(0);
    expect(remove.mock.calls.map(([event]) => event)).toEqual(["load", "error"]);
    SpriteImage.created[0].load();
    expect(getLoadedModelSprite("hd-pixel", "cyber-cat")).toBe(SpriteImage.created[0]);
  });
  it("caps the jsdom fallback at 15ms while honoring a shorter explicit timeout", async () => {
    vi.useFakeTimers(); vi.stubGlobal("Image", SpriteImage);
    vi.stubGlobal("navigator", { userAgent: "Mozilla jsdom/26" });
    const first = preloadModelSprites("hd-pixel", ["cyber-cat"]);
    await vi.advanceTimersByTimeAsync(15); await first;
    const next = preloadModelSprites("hd-pixel", ["cyber-cat"], 3);
    await vi.advanceTimersByTimeAsync(3); await next;
    expect(vi.getTimerCount()).toBe(0);
  });
  it("finishes immediately without browser Image support or built-in characters", async () => {
    vi.useFakeTimers(); vi.stubGlobal("Image", undefined);
    await preloadModelSprites("gacha-chibi", ["whale", "custom:body"]);
    await preloadModelSprites("gacha-chibi", []);
    expect(getLoadedModelSprite("gacha-chibi", "whale")).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("sprite palette grading", () => {
  it.each(CHARACTER_IDS)("preserves original colors for %s with every legacy skin", (character) => {
    SKIN_IDS.forEach((id) => expect(paletteFilterForSkin(character, getCharacterSkin(character, id))).toBe("none"));
    expect(paletteFilterForSkin(character, { ...getCharacterSkin(character, "sakura"), fur: "unknown" })).toBe("none");
  });
});

it("prepares each Retina size once and falls back when canvas is unavailable", () => {
  vi.stubGlobal("HTMLImageElement", SpriteImage);
  const image = new SpriteImage(); image.load();
  setModelSpriteForTest(modelSpriteUrl("gacha-chibi", "cyber-cat"), image as unknown as HTMLImageElement);
  const ctx = { drawImage: vi.fn() };
  const createElement = vi.fn(() => ({ getContext: () => ctx }));
  vi.stubGlobal("document", { createElement });
  const prepare = (w?: number, h?: number) => getPreparedModelSprite("gacha-chibi", "cyber-cat", w, h);
  expect(prepare(600, 600)).toBe(image);
  const canvas = prepare();
  expect(canvas).toMatchObject({ width: 380, height: 358 });
  expect(prepare(380.2, 358.1)).toBe(canvas);
  expect(createElement).toHaveBeenCalledOnce();
  expect(ctx).toMatchObject({ imageSmoothingEnabled: true, imageSmoothingQuality: "high" });
  expect(ctx.drawImage).toHaveBeenCalledExactlyOnceWith(image, 0, 0, 380, 358);
  expect(prepare(368, 276)).not.toBe(canvas);
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => null }) });
  expect(prepare(100, 100)).toBe(image);
});
