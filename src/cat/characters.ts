import { CHARACTER_IDS, type CharacterId, type CatSkinId } from "../types/agent";
import { dragonPalettes, getSkin, whalePalettes, type CatSkin } from "./skins";

export function getInitialCharacter(): CharacterId {
  try {
    const saved = localStorage.getItem("bosscat.character");
    if (CHARACTER_IDS.includes(saved as CharacterId)) return saved as CharacterId;
  } catch { /* Storage may be disabled. */ }
  return "overtime-cat";
}

export function persistCharacter(character: CharacterId) {
  try { localStorage.setItem("bosscat.character", character); } catch { /* Keep switching in this session. */ }
}

export function getCharacterSkin(character: CharacterId, id: CatSkinId): CatSkin {
  const skin = getSkin(id);
  if (character !== "whale" && character !== "milk-dragon") return skin;
  const palettes = character === "whale" ? whalePalettes : dragonPalettes;
  return { ...skin, ...(palettes[id] ?? palettes.tuxedo) };
}
