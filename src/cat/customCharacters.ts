import { CHARACTER_IDS, isCustomCharacterId, type AgentSession, type AgentState, type BuiltInCharacterId, type CharacterId, type DockMode, type ModelStyleId } from "../types/agent";
import { translations, type Language } from "../i18n";
import { drawCat, type CatAnimation } from "./drawCat";
import { drawDocked } from "./drawDocked";
import type { CatSkin } from "./skins";
import type { KnownAgentRegistry } from "../preferences";

export { isCustomCharacterId } from "../types/agent";
export interface CustomCharacter {
  id: `custom:${string}`; name: string; idleImage: string; codingImage?: string;
  codingAltImage?: string; alertImage?: string; createdAt: number;
}
export interface CustomCharacterPack {
  format: "bosscat-character-v1";
  name: string;
  idleImage: string;
  codingImage?: string;
  codingAltImage?: string;
  alertImage?: string;
}

export function createCharacterPack(entry: CustomCharacter): CustomCharacterPack {
  const { name, idleImage, codingImage, codingAltImage, alertImage } = entry;
  return { format: "bosscat-character-v1", name, idleImage,
    ...(codingImage === undefined ? {} : { codingImage }),
    ...(codingAltImage === undefined ? {} : { codingAltImage }),
    ...(alertImage === undefined ? {} : { alertImage }) };
}

export function serializeCharacterPack(entry: CustomCharacter): string {
  return JSON.stringify(createCharacterPack(entry), null, 2);
}

export function characterPackFilename(name: string): string {
  const slug = name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  return `bosscat-skin-${slug || "custom"}-${Date.now().toString(36)}.bosscat.json`;
}

async function importPackImage(value: unknown): Promise<string> {
  if (typeof value !== "string" || !/^data:image\/png;base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error("仅支持 PNG data URL / Only PNG data URLs are allowed");
  }
  const binary = atob(value.slice("data:image/png;base64,".length));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  // A MIME label alone is not evidence that the payload is PNG. Check IHDR
  // before the browser decoder and redraw to remove any embedded metadata.
  if (bytes.length < 33 || ![137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82].every((byte, index) => bytes[index] === byte)) {
    throw new Error("PNG 文件无效 / Invalid PNG payload");
  }
  const header = new DataView(bytes.buffer);
  const width = header.getUint32(16), height = header.getUint32(20);
  if (!width || !height || width > 16384 || height > 16384 || width * height > 40_000_000) {
    throw new Error("PNG 尺寸无效或过大 / Invalid or oversized PNG dimensions");
  }
  return prepareCustomPngDataUrl(new File([bytes], "character.png", { type: "image/png" }));
}

export async function importCharacterPackJson(rawJson: string): Promise<CustomCharacter> {
  if (rawJson.length > 3 * 1024 * 1024) throw new Error("皮肤包不得超过 3 MB / Character pack exceeds 3 MB");
  let pack: unknown;
  try { pack = JSON.parse(rawJson); } catch { throw new Error("皮肤包 JSON 无效 / Invalid character pack JSON"); }
  if (!pack || typeof pack !== "object" || Array.isArray(pack)) throw new Error("皮肤包无效 / Invalid character pack");
  const input = pack as Record<string, unknown>;
  if (input.format !== "bosscat-character-v1" || typeof input.name !== "string" || !input.name.trim() || input.name.trim().length > 40) {
    throw new Error("皮肤包格式或名称无效 / Invalid character pack format or name");
  }
  if (getCustomCharacters().length >= MAX_CUSTOM_CHARACTERS) throw new Error("最多导入 8 个角色 / Maximum 8 characters");
  const idleImage = await importPackImage(input.idleImage);
  const optional: Pick<CustomCharacterPack, "codingImage" | "codingAltImage" | "alertImage"> = {};
  for (const key of ["codingImage", "codingAltImage", "alertImage"] as const) {
    if (Object.hasOwn(input, key)) optional[key] = await importPackImage(input[key]);
  }
  // saveCustomCharacter rechecks capacity after asynchronous decoding.
  return saveCustomCharacter({ name: input.name, idleImage, ...optional });
}
const STORAGE_KEY = "bosscat.customCharacters";
export const MAX_CUSTOM_CHARACTERS = 8;
let characters: CustomCharacter[] = [];
const images = new Map<string, HTMLImageElement>();
const isPng = (value: unknown): value is string => typeof value === "string" && /^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(value) && value.length <= 400000;

export function getCustomCharacters(): CustomCharacter[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    characters = Array.isArray(saved) ? saved.filter((entry): entry is CustomCharacter =>
      entry && isCustomCharacterId(entry.id) && typeof entry.name === "string" && entry.name.trim().length > 0 && entry.name.length <= 40
      && isPng(entry.idleImage) && [entry.codingImage, entry.codingAltImage, entry.alertImage].every((value) => value === undefined || isPng(value))
      && Number.isFinite(entry.createdAt)).filter((entry, i, all) => all.findIndex((other) => other.id === entry.id) === i).slice(0, MAX_CUSTOM_CHARACTERS) : [];
  } catch { characters = []; }
  return [...characters];
}

export function getCustomCharacter(id: CharacterId) { return characters.find((entry) => entry.id === id); }

export function isAvailableCharacter(id: unknown): id is CharacterId {
  return CHARACTER_IDS.includes(id as BuiltInCharacterId) || (isCustomCharacterId(id) && getCustomCharacters().some((entry) => entry.id === id));
}

export function saveCustomCharacter(input: Omit<CustomCharacter, "id" | "createdAt">): CustomCharacter {
  const saved = getCustomCharacters();
  if (saved.length >= MAX_CUSTOM_CHARACTERS) throw new Error("最多导入 8 个角色 / Maximum 8 characters");
  if (!input.name.trim() || input.name.trim().length > 40 || !isPng(input.idleImage)
    || ![input.codingImage, input.codingAltImage, input.alertImage].every((value) => value === undefined || isPng(value))) throw new Error("角色名称或 PNG 无效 / Invalid character name or PNG");
  const entry: CustomCharacter = { ...input, name: input.name.trim(), id: `custom:${crypto.randomUUID()}`, createdAt: Date.now() };
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...saved, entry]));
  characters = [...saved, entry];
  return entry;
}

export function fallbackCustomReferences(registry: KnownAgentRegistry, id: CharacterId): KnownAgentRegistry {
  return Object.fromEntries(Object.entries(registry).map(([key, agent]) => [key, {
    ...agent,
    character: agent.character === id ? "overtime-cat" : agent.character,
    ...(agent.slots ? { slots: Object.fromEntries(Object.entries(agent.slots).map(([slot, appearance]) => [slot, appearance.character === id ? { ...appearance, character: "overtime-cat" as const } : appearance])) } : {}),
  }]));
}

export function deleteCustomCharacter(id: CharacterId) {
  const saved = getCustomCharacters();
  const removed = saved.find((entry) => entry.id === id);
  const next = saved.filter((entry) => entry.id !== id);
  // Write before changing live state so a full/blocked store cannot silently lose characters.
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  characters = next;
  if (localStorage.getItem("bosscat.character") === id) localStorage.setItem("bosscat.character", "overtime-cat");
  for (const key of ["bosscat.knownAgents", "bosscat.providerCharacters"]) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    try {
      const registry = JSON.parse(raw);
      if (!registry || typeof registry !== "object" || Array.isArray(registry)) continue;
      localStorage.setItem(key, JSON.stringify(Object.fromEntries(Object.entries(registry).map(([key, value]) =>
        [key, value === id ? "overtime-cat" : value && typeof value === "object" ? fallbackCustomReferences({ [key]: value } as KnownAgentRegistry, id)[key] : value]))));
    } catch { /* Invalid legacy preferences are ignored by the preference loader. */ }
  }
  if (removed) for (const url of [removed.idleImage, removed.codingImage, removed.codingAltImage, removed.alertImage]) {
    if (url && !next.some((entry) => [entry.idleImage, entry.codingImage, entry.codingAltImage, entry.alertImage].includes(url))) images.delete(url);
  }
}

export async function prepareCustomPngDataUrl(file: File): Promise<string> {
  if (!["image/png", "image/webp", "image/gif", "image/jpeg"].includes(file.type)) throw new Error("请选择 PNG / WebP / GIF / JPEG 图片");
  if (file.size > 20 * 1024 * 1024) throw new Error("图片不得超过 20 MB / Image exceeds 20 MB");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error("无法读取图片 / Could not decode image")); image.src = url; });
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("图片尺寸无效 / Invalid image dimensions");
    const ratio = Math.min(1, 256 / image.naturalWidth, 256 / image.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio)); canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas unavailable");
    context.imageSmoothingEnabled = true; context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } finally { URL.revokeObjectURL(url); }
}

export function getLoadedCustomImage(dataUrl: string): HTMLImageElement | undefined {
  let image = images.get(dataUrl);
  if (!image && typeof Image !== "undefined") { image = new Image(); image.src = dataUrl; images.set(dataUrl, image); }
  return image?.complete && image.naturalWidth > 0 ? image : undefined;
}

export async function loadCustomCharacterImages(ids: CharacterId[]) {
  await Promise.all(ids.flatMap((id) => {
    const entry = getCustomCharacter(id);
    return entry ? [entry.idleImage, entry.codingImage, entry.codingAltImage, entry.alertImage].filter((url): url is string => !!url) : [];
  }).map(async (url) => {
    getLoadedCustomImage(url);
    const image = images.get(url);
    if (image && !image.complete) await image.decode().catch(() => {});
  }));
}

export function characterName(id: CharacterId, language: Language) {
  return isCustomCharacterId(id) ? getCustomCharacter(id)?.name ?? (language === "zh-CN" ? "自定义角色" : "Custom character") : translations[language].characters[id];
}
export function characterPalettes(id: CharacterId, language: Language) {
  return translations[language].palettes[isCustomCharacterId(id) ? "cyber-cat" : id];
}

export function drawCustomCharacterBody(ctx: CanvasRenderingContext2D, id: CharacterId, state: AgentState, time: number, bounce: number, headOnly = false) {
  const entry = getCustomCharacter(id);
  if (!entry) return;
  const typing = state === "coding" || state === "tool";
  const coding = Math.floor(time * 7) % 2 ? entry.codingAltImage ?? entry.codingImage : entry.codingImage;
  const url = state === "waiting" ? entry.alertImage ?? entry.idleImage : typing ? coding ?? entry.idleImage : entry.idleImage;
  const image = getLoadedCustomImage(url) ?? getLoadedCustomImage(entry.idleImage);
  if (!image) return;
  const ratio = Math.min(174 / image.naturalWidth, (headOnly ? 136 : 150) / image.naturalHeight);
  const width = image.naturalWidth * ratio, height = image.naturalHeight * ratio;
  ctx.save(); ctx.translate(150, (headOnly ? 145 : 184) + bounce - (typing ? Math.abs(Math.sin(time * 18)) * 6 : 0));
  ctx.rotate(typing ? Math.sin(time * 18) * 0.025 : state === "thinking" ? Math.sin(time * 2) * 0.035 : 0);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, -width / 2, -height, width, height); ctx.restore();
}

// Keep desk effects, clickable alert geometry and edge poses shared with built-in characters.
export function drawCustomCharacterOnDesk(ctx: CanvasRenderingContext2D, session: AgentSession, skin: CatSkin, time: number, animation: CatAnimation, reducedMotion: boolean, language: Language, character: CharacterId, pettedUntil = 0, banterText?: string, modelStyle: ModelStyleId = "gacha-chibi") {
  drawCat(ctx, session, skin, time, animation, reducedMotion, language, character, false, pettedUntil, banterText, false, undefined, "cyber-neon", false, modelStyle);
}
export function drawCustomCharacterDocked(ctx: CanvasRenderingContext2D, dock: DockMode, session: AgentSession, skin: CatSkin, time: number, animation: CatAnimation, reducedMotion: boolean, language: Language, character: CharacterId, pettedUntil = 0, banterText?: string, flip = false, modelStyle: ModelStyleId = "gacha-chibi") {
  drawDocked(ctx, dock, session, skin, time, animation, reducedMotion, language, character, pettedUntil, banterText, flip, undefined, "cyber-neon", false, modelStyle);
}
