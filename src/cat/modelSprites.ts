import { CHARACTER_IDS, type BuiltInCharacterId, type CharacterId, type ModelStyleId } from "../types/agent";
import { getCharacterSkin } from "./characters";
import { SKIN_IDS, type CatSkin } from "./skins";

const images = new Map<string, HTMLImageElement>();
let failed = new WeakSet<HTMLImageElement>();

export function modelSpriteUrl(style: ModelStyleId, character: BuiltInCharacterId): string {
  const base = (import.meta.env?.BASE_URL || "/").replace(/\/*$/, "/");
  return `${base}models/${style}/${character}.png`;
}

function getImage(style: ModelStyleId, character: BuiltInCharacterId): HTMLImageElement | undefined {
  const url = modelSpriteUrl(style, character);
  let image = images.get(url);
  if (!image && typeof Image !== "undefined") {
    image = new Image();
    images.set(url, image);
    const pending = image;
    image.onerror = () => { failed.add(pending); };
    image.src = url;
  }
  return image;
}

export function getLoadedModelSprite(style: ModelStyleId, character: BuiltInCharacterId): HTMLImageElement | undefined {
  const image = getImage(style, character);
  return image && !failed.has(image) && image.complete && image.naturalWidth > 0 ? image : undefined;
}

/** Bounded loading lets first paint and report export proceed even when an asset is missing. */
export async function preloadModelSprites(style: ModelStyleId, characters: readonly CharacterId[], timeoutMs = 450): Promise<void> {
  const pending = new Set(characters.filter((id): id is BuiltInCharacterId => CHARACTER_IDS.includes(id as BuiltInCharacterId))
    .map((id) => getImage(style, id)).filter((image): image is HTMLImageElement => !!image && !failed.has(image) && !(image.complete && image.naturalWidth > 0)));
  if (!pending.size) return;
  const delay = typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent) ? Math.min(timeoutMs, 15) : timeoutMs;
  await new Promise<void>((resolve) => {
    const cleanups: (() => void)[] = [];
    const finish = () => {
      clearTimeout(timer);
      cleanups.forEach((cleanup) => cleanup());
      resolve();
    };
    const timer = setTimeout(finish, Math.max(0, delay));
    for (const image of pending) {
      const settle = () => { pending.delete(image); if (!pending.size) finish(); };
      const error = () => { failed.add(image); settle(); };
      image.addEventListener("load", settle, { once: true });
      image.addEventListener("error", error, { once: true });
      cleanups.push(() => { image.removeEventListener("load", settle); image.removeEventListener("error", error); });
      // Account for a cached image completing while listeners were attached.
      if (failed.has(image) || image.complete && image.naturalWidth > 0) settle();
    }
  });
}

export function setModelSpriteForTest(url: string, image: HTMLImageElement | undefined): void {
  if (image) { failed.delete(image); images.set(url, image); }
  else images.delete(url);
}

export function clearModelSpriteCache(): void {
  images.clear();
  failed = new WeakSet();
}

export function paletteFilterForSkin(character: BuiltInCharacterId, skin: CatSkin): string {
  const palette = SKIN_IDS.find((id) => getCharacterSkin(character, id).fur === skin.fur) ?? "tuxedo";
  return {
    tuxedo: "none",
    calico: "sepia(0.16) saturate(1.14) hue-rotate(-10deg)",
    "cyber-void": "saturate(1.16) hue-rotate(18deg)",
    sakura: "sepia(0.12) saturate(1.18) hue-rotate(-24deg) brightness(1.03)",
  }[palette];
}
