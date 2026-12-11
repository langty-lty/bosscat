import { CAT_HEIGHT, CAT_WIDTH } from "./cat/drawCat";
import { SKIN_IDS } from "./cat/skins";
import { CHARACTER_IDS, PROVIDERS, type AgentProvider, type CatSkinId, type CharacterId } from "./types/agent";

export type ProviderCharacters = Record<AgentProvider, CharacterId>;
export const DEFAULT_PROVIDER_CHARACTERS: ProviderCharacters = {
  codex: "milk-dragon", t3: "whale", gemini: "gemini-girl", claude: "lobster", cursor: "overtime-cat", custom: "doubao",
};

export function clampScale(value: number) {
  return Number.isFinite(value) ? Math.min(1.6, Math.max(0.5, value)) : 1;
}

export function getInitialScale() {
  try { const saved = localStorage.getItem("bosscat.scale"); return saved?.trim() ? clampScale(Number(saved)) : 1; }
  catch { return 1; }
}

export function persistScale(scale: number) {
  try { localStorage.setItem("bosscat.scale", String(clampScale(scale))); } catch { /* Keep resizing in this session. */ }
}

export function getInitialProviderCharacters(): ProviderCharacters {
  const result = { ...DEFAULT_PROVIDER_CHARACTERS };
  try {
    const saved = JSON.parse(localStorage.getItem("bosscat.providerCharacters") ?? "null");
    for (const provider of PROVIDERS) {
      if (CHARACTER_IDS.includes(saved?.[provider])) result[provider] = saved[provider];
    }
  } catch { /* Invalid or unavailable storage uses the defaults. */ }
  return result;
}

export function persistProviderCharacters(characters: ProviderCharacters) {
  try { localStorage.setItem("bosscat.providerCharacters", JSON.stringify(characters)); } catch { /* Keep casting in this session. */ }
}

export function getInitialPalette(): CatSkinId {
  try { const saved = localStorage.getItem("bosscat.palette") as CatSkinId; if (SKIN_IDS.includes(saved)) return saved; } catch { /* Storage may be disabled. */ }
  return "tuxedo";
}

export function persistPalette(skin: CatSkinId) {
  try { localStorage.setItem("bosscat.palette", skin); } catch { /* Keep the current palette. */ }
}

export function compactWindowSize(scale: number, count: number) {
  const size = clampScale(scale);
  // The scaled pill adds 22px with a -12px overlap; shell/app add 44px.
  return { width: Math.round(CAT_WIDTH * size) * Math.max(1, Math.min(4, count)) + 40 + 12, height: Math.ceil(Math.round(CAT_HEIGHT * size) + 10 * size) + 44 + 40 };
}

export function screenFitScale(scale: number, count: number, workAreaWidth: number) {
  if (compactWindowSize(scale, count).width <= workAreaWidth) return clampScale(scale);
  const deskWidth = Math.floor((workAreaWidth - 40 - 12) / Math.max(1, Math.min(4, count)));
  return Math.min(clampScale(scale), Math.max(1, deskWidth) / CAT_WIDTH);
}
