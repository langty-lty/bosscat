import { isMilkFamilyCharacter, type CharacterId, type CatSkinId } from "../types/agent";
import { isAvailableCharacter } from "./customCharacters";
import { dragonPalettes, getSkin, SKIN_IDS, whalePalettes, type CatSkin } from "./skins";
import { animeGirls, isAnimeGirl } from "./animeGirls";

const milkFamilyPalettes: Record<CatSkinId, Omit<CatSkin, "name" | "desk">> = {
  tuxedo: { fur: "#f5d76e", patch: "#e8bf48", shade: "#c99b2e", muzzle: "#fff6d6", innerEar: "#d69e4e" },
  calico: { fur: "#f0b95b", patch: "#d99238", shade: "#a86b24", muzzle: "#fff3d1", innerEar: "#b56c2b" },
  "cyber-void": { fur: "#c7b5f2", patch: "#a791e2", shade: "#7c67ba", muzzle: "#f7f2ff", innerEar: "#9d88db" },
  sakura: { fur: "#f7b8ca", patch: "#e894ad", shade: "#bd6a85", muzzle: "#fff2f6", innerEar: "#df85a1" },
};

export function getInitialCharacter(): CharacterId {
  try {
    const saved = localStorage.getItem("bosscat.character");
    if (isAvailableCharacter(saved)) return saved;
  } catch { /* Storage may be disabled. */ }
  return "overtime-cat";
}

export function persistCharacter(character: CharacterId) {
  try { localStorage.setItem("bosscat.character", character); } catch { /* Keep switching in this session. */ }
}

export function getCharacterSkin(character: CharacterId, id: CatSkinId): CatSkin {
  const skin = getSkin(id);
  const variant = Math.max(0, SKIN_IDS.indexOf(id));
  if (isMilkFamilyCharacter(character)) return { ...skin, ...(milkFamilyPalettes[id] ?? milkFamilyPalettes.tuxedo) };
  if (isAnimeGirl(character)) {
    const girl = animeGirls[character];
    return { ...skin, fur: girl.hair[variant], patch: variant ? girl.hair[variant] : girl.tip, shade: girl.dress, muzzle: "#ffe9df", innerEar: girl.trim };
  }
  if (character === "lobster") return { ...skin, fur: ["#ff7a59", "#ed9268", "#c86891", "#f3a6ae"][variant], patch: "#e85a3c", shade: "#9e2f1e", muzzle: "#ffe5cb", innerEar: "#ffc4a6" };
  if (character === "doubao") return { ...skin, ...(dragonPalettes[id] ?? dragonPalettes.tuxedo), innerEar: "#4a3222" };
  if (character !== "whale" && character !== "milk-dragon") return skin;
  const palettes = character === "whale" ? whalePalettes : dragonPalettes;
  return { ...skin, ...(palettes[id] ?? palettes.tuxedo) };
}
