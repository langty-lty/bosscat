import { CHARACTER_IDS, type CharacterId, type CatSkinId } from "../types/agent";
import { getSkin, SKIN_IDS, type CatSkin } from "./skins";

export function getInitialCharacter(): CharacterId {
  try {
    const saved = localStorage.getItem("bosscat.character");
    if (CHARACTER_IDS.includes(saved as CharacterId)) return saved as CharacterId;
  } catch { /* Storage may be disabled. */ }
  return "cyber-cat";
}

export function persistCharacter(character: CharacterId) {
  try { localStorage.setItem("bosscat.character", character); } catch { /* Keep switching in this session. */ }
}

const whalePalettes = [["#3b8cff", "#2566c9"], ["#75dcca", "#3ba9a3"], ["#a18af5", "#6d54b6"], ["#ffb0b8", "#d97c99"]];
const dragonPalettes = [["#ffe066", "#f2bd38"], ["#bfe5a1", "#80b86f"], ["#ffd3da", "#e69aa9"], ["#7773c7", "#494780"]];

export function getCharacterSkin(character: CharacterId, id: CatSkinId): CatSkin {
  const skin = getSkin(id);
  if (character !== "whale" && character !== "milk-dragon") return skin;
  const [fur, shade] = (character === "whale" ? whalePalettes : dragonPalettes)[Math.max(0, SKIN_IDS.indexOf(id))];
  return { ...skin, fur, shade, muzzle: character === "whale" ? "#eaf7ff" : "#fff8dc", innerEar: "#ff9fb2", patch: undefined };
}
