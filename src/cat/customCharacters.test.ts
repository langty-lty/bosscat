import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AGENT_STATES, DOCK_MODES, type AgentSession } from "../types/agent";
import { getInitialCharacter } from "./characters";
import { getInitialKnownAgents } from "../preferences";
import { getSkin } from "./skins";
import { pickPetLine } from "./banter";
import { deleteCustomCharacter, drawCustomCharacterDocked, drawCustomCharacterOnDesk, fallbackCustomReferences, getCustomCharacters, getLoadedCustomImage, isCustomCharacterId, loadCustomCharacterImages, prepareCustomPngDataUrl, saveCustomCharacter } from "./customCharacters";

const png = "data:image/png;base64,YQ==";
let storage: Map<string, string>;
beforeEach(() => {
  storage = new Map();
  vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
  getCustomCharacters();
});
afterEach(() => vi.unstubAllGlobals());

describe("custom character persistence", () => {
  it("saves a trimmed name, restores character assignments and caps imports at eight", () => {
    const entry = saveCustomCharacter({ name: "  My cat  ", idleImage: png });
    expect(entry).toMatchObject({ name: "My cat", createdAt: expect.any(Number) });
    expect(isCustomCharacterId(entry.id)).toBe(true);
    expect(getCustomCharacters()).toEqual([entry]);
    storage.set("bosscat.character", entry.id);
    storage.set("bosscat.knownAgents", JSON.stringify({ codex: { key: "codex", name: "Codex", character: entry.id, lastSeen: 1 } }));
    expect(getInitialCharacter()).toBe(entry.id);
    expect(getInitialKnownAgents().codex.character).toBe(entry.id);
    for (let i = 1; i < 8; i++) saveCustomCharacter({ name: `Cat ${i}`, idleImage: png });
    expect(() => saveCustomCharacter({ name: "Overflow", idleImage: png })).toThrow("8");
    expect(getCustomCharacters()).toHaveLength(8);
  });
  it("deletes a character and safely replaces current, known and legacy references", () => {
    const entry = saveCustomCharacter({ name: "Cat", idleImage: png });
    const registry = { codex: { key: "codex", name: "Codex", character: entry.id, lastSeen: 1, hidden: true } };
    storage.set("bosscat.character", entry.id);
    storage.set("bosscat.knownAgents", JSON.stringify(registry));
    storage.set("bosscat.providerCharacters", JSON.stringify({ claude: entry.id, t3: "whale" }));
    expect(fallbackCustomReferences(registry, entry.id).codex).toMatchObject({ character: "overtime-cat", hidden: true });
    expect(registry.codex.character).toBe(entry.id);
    deleteCustomCharacter(entry.id);
    expect(getCustomCharacters()).toEqual([]);
    expect(getInitialCharacter()).toBe("overtime-cat");
    expect(getInitialKnownAgents().codex).toMatchObject({ character: "overtime-cat", hidden: true });
    expect(JSON.parse(storage.get("bosscat.providerCharacters")!)).toEqual({ claude: "overtime-cat", t3: "whale" });
    storage.set("bosscat.knownAgents", JSON.stringify(registry));
    expect(getInitialKnownAgents().codex.character).toBe("overtime-cat");
  });
  it("replaces deleted custom references in all saved and live slots without losing palettes or other slots", () => {
    const entry = saveCustomCharacter({ name: "Cat", idleImage: png });
    const other = saveCustomCharacter({ name: "Other", idleImage: png });
    const registry = { codex: { key: "codex", name: "Codex", character: entry.id, skin: "calico" as const, lastSeen: 10, hidden: true,
      slots: { "2": { character: entry.id, skin: "sakura" as const }, "3": { character: other.id }, "4": { character: "lobster" as const } } } };
    const next = fallbackCustomReferences(registry, entry.id);
    expect(next.codex).toMatchObject({ character: "overtime-cat", skin: "calico", hidden: true, slots: { "2": { character: "overtime-cat", skin: "sakura" }, "3": { character: other.id }, "4": { character: "lobster" } } });
    expect(registry.codex.slots["2"].character).toBe(entry.id);
    storage.set("bosscat.knownAgents", JSON.stringify(registry));
    deleteCustomCharacter(entry.id);
    expect(JSON.parse(storage.get("bosscat.knownAgents")!)).toEqual(next);
    expect(getInitialKnownAgents().codex.slots).toEqual(next.codex.slots);
    expect(getCustomCharacters()).toEqual([other]);
  });
  it("falls back slot-only custom references while preserving the main character", () => {
    const entry = saveCustomCharacter({ name: "Cat", idleImage: png });
    const registry = { codex: { key: "codex", name: "Codex", character: "whale" as const, lastSeen: 1, slots: { "2": { character: entry.id, skin: "sakura" as const } } } };
    storage.set("bosscat.knownAgents", JSON.stringify(registry));
    deleteCustomCharacter(entry.id);
    expect(getInitialKnownAgents().codex).toMatchObject({ character: "whale", slots: { "2": { character: "overtime-cat", skin: "sakura" } } });
  });
  it.each([null, {}, "custom:", "custom", "whale", 42])("rejects non-custom ID %s", (id) => expect(isCustomCharacterId(id)).toBe(false));
  it("accepts the custom namespace and returns friendly pet banter", () => {
    expect(isCustomCharacterId("custom:123")).toBe(true);
    expect(pickPetLine("custom:123", "en", 0)).toContain("♥");
    expect(pickPetLine("custom:123", "zh-CN", 0)).toContain("摸摸");
  });
  it.each(["null", "{}", "broken", '[{"id":"custom:x","name":"Cat","idleImage":"https://remote"}]'])("ignores corrupt or unsafe stored entries %s", (raw) => {
    storage.set("bosscat.customCharacters", raw);
    expect(getCustomCharacters()).toEqual([]);
  });
  it("validates name and optional image URLs without replacing saved data", () => {
    for (const input of [{ name: " ", idleImage: png }, { name: "Cat", idleImage: "https://remote" }, { name: "Cat", idleImage: png, alertImage: "data:image/svg+xml,evil" }]) expect(() => saveCustomCharacter(input)).toThrow();
    expect(storage.size).toBe(0);
  });
  it("reports storage failures while retaining the last persisted character", () => {
    saveCustomCharacter({ name: "Cat", idleImage: png });
    vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: () => { throw new Error("quota"); } });
    expect(() => saveCustomCharacter({ name: "New", idleImage: png })).toThrow("quota");
    expect(getCustomCharacters()).toHaveLength(1);
    expect(() => deleteCustomCharacter(getCustomCharacters()[0].id)).toThrow("quota");
    expect(getCustomCharacters()).toHaveLength(1);
  });
});

describe("PNG import", () => {
  it.each(["image/png", "image/webp", "image/gif", "image/jpeg"])("scales %s proportionally into a transparent PNG and revokes its URL", async (type) => {
    const drawImage = vi.fn();
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage }), toDataURL: vi.fn(() => png) };
    vi.stubGlobal("document", { createElement: () => canvas });
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { createObjectURL: () => "blob:import", revokeObjectURL });
    vi.stubGlobal("Image", class { naturalWidth = 1024; naturalHeight = 512; onload?: () => void; set src(_: string) { this.onload?.(); } });
    expect(await prepareCustomPngDataUrl({ type, size: 50 } as File)).toBe(png);
    expect(canvas).toMatchObject({ width: 256, height: 128 });
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 256, 128);
    expect(canvas.toDataURL).toHaveBeenCalledWith("image/png");
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:import");
  });
  it("rejects invalid MIME types and oversized uploads before decoding", async () => {
    await expect(prepareCustomPngDataUrl({ type: "image/svg+xml", size: 100 } as File)).rejects.toThrow();
    await expect(prepareCustomPngDataUrl({ type: "image/png", size: 21 * 1024 * 1024 } as File)).rejects.toThrow("20 MB");
  });
  it("cleans up failed image decodes", async () => {
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { createObjectURL: () => "blob:broken", revokeObjectURL });
    vi.stubGlobal("Image", class { onerror?: () => void; set src(_: string) { this.onerror?.(); } });
    await expect(prepareCustomPngDataUrl({ type: "image/png", size: 1 } as File)).rejects.toThrow("decode");
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:broken");
  });
});

describe("custom character canvas rendering", () => {
  const session: AgentSession = { id: "custom", name: "Custom", provider: "codex", state: "idle", intensity: 0.8, tokensTotal: 0, linesChanged: 0, toolCalls: 0, activeSeconds: 0, updatedAt: 0 };
  beforeEach(() => {
    vi.stubGlobal("Image", class { complete = true; naturalWidth = 256; naturalHeight = 256; src = ""; });
    vi.stubGlobal("Path2D", class {});
  });
  it("caches the image once and does not return incomplete images", () => {
    const first = getLoadedCustomImage("data:image/png;base64,Y2FjaGU=");
    expect(getLoadedCustomImage("data:image/png;base64,Y2FjaGU=")).toBe(first);
    vi.stubGlobal("Image", class { complete = false; naturalWidth = 0; src = ""; });
    expect(getLoadedCustomImage("data:image/png;base64,bG9hZA==")).toBeUndefined();
  });
  it.each(AGENT_STATES)("renders %s on the desk and all five docks using a single uploaded PNG", (state) => {
    const entry = saveCustomCharacter({ name: "Cat", idleImage: png });
    const save = vi.fn(), restore = vi.fn(), drawImage = vi.fn(), fillText = vi.fn();
    const ctx = new Proxy({}, { get: (_, key) => key === "save" ? save : key === "restore" ? restore : key === "drawImage" ? drawImage : key === "fillText" ? fillText : key === "createRadialGradient" || key === "createLinearGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn() }) as CanvasRenderingContext2D;
    const animation = { particles: [{ kind: "heart" as const, x: 150, y: 100, vx: 0, vy: 0, life: 1, maxLife: 1.8, size: 12, color: "#ff9dc8" }], state, enteredAt: 0, lastSpawn: 0 };
    drawCustomCharacterOnDesk(ctx, { ...session, state }, getSkin("tuxedo"), 2, animation, false, "en", entry.id, Date.now() + 1000, "Hello ♥");
    for (const dock of DOCK_MODES) for (const reduced of [false, true]) {
      drawCustomCharacterDocked(ctx, dock, { ...session, state }, getSkin("tuxedo"), 2, animation, reduced, "en", entry.id, Date.now() + 1000, "Hello ♥");
      expect(save.mock.calls.length).toBe(restore.mock.calls.length);
    }
    expect(drawImage).toHaveBeenCalledTimes(11);
    expect(fillText.mock.calls.some((call) => call[0] === "♥")).toBe(true);
    for (const call of drawImage.mock.calls) expect(call.slice(1).every(Number.isFinite)).toBe(true);
  });
  it("switches between coding frames and the alert image, and preloads report images", async () => {
    const entry = saveCustomCharacter({ name: "Cat", idleImage: png, codingImage: "data:image/png;base64,Yg==", codingAltImage: "data:image/png;base64,Yw==", alertImage: "data:image/png;base64,ZA==" });
    await loadCustomCharacterImages([entry.id]);
    const drawImage = vi.fn();
    const ctx = new Proxy({}, { get: (_, key) => key === "drawImage" ? drawImage : key === "createRadialGradient" || key === "createLinearGradient" ? () => ({ addColorStop: vi.fn() }) : vi.fn() }) as CanvasRenderingContext2D;
    for (const [state, time, expected] of [["coding", 0, entry.codingImage], ["coding", 1, entry.codingAltImage], ["waiting", 0, entry.alertImage]] as const) {
      drawCustomCharacterOnDesk(ctx, { ...session, state }, getSkin("tuxedo"), time, { particles: [], state, enteredAt: 0, lastSpawn: 0 }, false, "en", entry.id);
      expect(drawImage.mock.lastCall?.[0].src).toBe(expected);
    }
  });
});
