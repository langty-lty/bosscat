import { normalizeProvider, type AgentProvider, type CatSkinId } from "../types/agent";

export interface CatSkin {
  name: string;
  fur: string;
  shade: string;
  muzzle: string;
  innerEar: string;
  desk: string;
  patch?: string;
}

export const skins: Record<CatSkinId, CatSkin> = {
  tuxedo: { name: "Tuxedo", fur: "#354058", shade: "#242b41", muzzle: "#f0f2f9", innerEar: "#e6a4b8", desk: "#222d48" },
  calico: { name: "Calico", fur: "#f5dfc5", shade: "#dca670", muzzle: "#fff5e6", innerEar: "#e69b9a", desk: "#3a3044", patch: "#b96d43" },
  "cyber-void": { name: "Cyber void", fur: "#28243f", shade: "#17172c", muzzle: "#ada9df", innerEar: "#a77fff", desk: "#23203e", patch: "#484064" },
  sakura: { name: "Sakura", fur: "#f4cadc", shade: "#cc91b8", muzzle: "#fff0f5", innerEar: "#db81ae", desk: "#3d304e" },
};

export const SKIN_IDS = Object.keys(skins) as CatSkinId[];
// Creature palettes reuse fur/patch/innerEar for crown or body, midtone, and accent.
export const whalePalettes: Record<CatSkinId, Omit<CatSkin, "name" | "desk">> = {
  tuxedo: { fur: "#2f4785", patch: "#466eb8", shade: "#242d4c", muzzle: "#ffe9df", innerEar: "#6ec4e8" },
  calico: { fur: "#594268", patch: "#a36b8e", shade: "#303451", muzzle: "#ffeadf", innerEar: "#f3a594" },
  "cyber-void": { fur: "#342654", patch: "#6861b0", shade: "#211c3b", muzzle: "#f4e5ef", innerEar: "#70d3eb" },
  sakura: { fur: "#889cc9", patch: "#b7b6df", shade: "#56678f", muzzle: "#fff0e9", innerEar: "#f4c4df" },
};
export const dragonPalettes: Record<CatSkinId, Omit<CatSkin, "name" | "desk">> = {
  tuxedo: { fur: "#ffd84d", patch: "#f5b623", shade: "#df9414", muzzle: "#f3e6d3", innerEar: "#8ed68c" },
  calico: { fur: "#ffe09c", patch: "#f7b75f", shade: "#dc8c42", muzzle: "#fff0d9", innerEar: "#88cc94" },
  "cyber-void": { fur: "#f5ef65", patch: "#e5c736", shade: "#ba8d29", muzzle: "#e6ddf5", innerEar: "#77dca5" },
  sakura: { fur: "#ffe0d1", patch: "#f6b8b3", shade: "#d78d9f", muzzle: "#fff0df", innerEar: "#8ed6b0" },
};
export const providerThemes: Record<AgentProvider, { color: string; accessory: string }> = {
  codex: { color: "#63c9ff", accessory: "Cyber cap" },
  chatgpt: { color: "#72dfbf", accessory: "Pearl wing pin" },
  claude: { color: "#ef9a76", accessory: "Terracotta scarf" },
  gemini: { color: "#bd9aff", accessory: "Prism visor" },
  cursor: { color: "#85f1ca", accessory: "Developer badge" },
  t3: { color: "#ffd780", accessory: "Boss crown" },
  dsh: { color: "#63a4ff", accessory: "Whale pin" },
  workbuddy: { color: "#ffb763", accessory: "Buddy badge" },
  opencode: { color: "#70e4ed", accessory: "Open visor" },
  windsurf: { color: "#60eab5", accessory: "Wave scarf" },
  kimi: { color: "#a7afff", accessory: "Moon pin" },
  qwen: { color: "#ca8bff", accessory: "Cloud badge" },
  trae: { color: "#8effa8", accessory: "Leaf pin" },
  kiro: { color: "#e1a0ff", accessory: "Ghost badge" },
  custom: { color: "#fb8fcf", accessory: "Studio headphones" },
};

export function providerHash(provider: string) {
  return Array.from(normalizeProvider(provider)).reduce((hash, char) => (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0, 0);
}

export function getProviderTheme(provider: string): { color: string; accessory: string } {
  const key = normalizeProvider(provider);
  if (Object.hasOwn(providerThemes, key)) return providerThemes[key];
  const colors = ["#63c9ff", "#fb8fcf", "#85f1ca", "#ffd780", "#bd9aff", "#ff947e"];
  return { color: colors[providerHash(key) % colors.length], accessory: "Neon badge" };
}

export function getSkin(id: string): CatSkin {
  return Object.hasOwn(skins, id) ? skins[id as CatSkinId] : skins.tuxedo;
}
