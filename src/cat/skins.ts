import type { AgentProvider, CatSkinId } from "../types/agent";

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
export const providerThemes: Record<AgentProvider, { color: string; accessory: string }> = {
  codex: { color: "#63c9ff", accessory: "Cyber cap" },
  claude: { color: "#ef9a76", accessory: "Terracotta scarf" },
  gemini: { color: "#bd9aff", accessory: "Prism visor" },
  cursor: { color: "#85f1ca", accessory: "Developer badge" },
  t3: { color: "#ffd780", accessory: "Boss crown" },
  custom: { color: "#fb8fcf", accessory: "Studio headphones" },
};

export function getSkin(id: string): CatSkin {
  return Object.hasOwn(skins, id) ? skins[id as CatSkinId] : skins.tuxedo;
}
