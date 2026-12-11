import type { AI_GIRL_CHARACTER_IDS } from "../types/agent";

export type AnimeGirlId = Exclude<typeof AI_GIRL_CHARACTER_IDS[number], "whale">;

export const animeGirls = {
  "gpt-girl": { hair: ["#f4f6fc", "#e9ddcf", "#b6c3e8", "#f5d7e8"], tip: "#d5def0", dress: "#f5f6ff", trim: "#9daecb", eye: "#86bada" },
  "claude-girl": { hair: ["#d96636", "#bc724c", "#b45968", "#ee9eac"], tip: "#f49f6e", dress: "#f3e3ca", trim: "#613c2d", eye: "#e3aa52" },
  "gemini-girl": { hair: ["#6f55db", "#926fc7", "#484a9e", "#cb9bda"], tip: "#a88cff", dress: "#30234f", trim: "#b998f8", eye: "#b390ff" },
  "grok-girl": { hair: ["#f3cb74", "#e3ac6e", "#c2a4cc", "#f3b9c9"], tip: "#d49a3f", dress: "#271e2d", trim: "#a23050", eye: "#d86d5f" },
  "glm-girl": { hair: ["#1e2130", "#443638", "#25233e", "#64516c"], tip: "#383e54", dress: "#252837", trim: "#e7e9f3", eye: "#a8b8cb" },
  "qwen-girl": { hair: ["#3b64c4", "#547fa5", "#4c4a9c", "#a0a6de"], tip: "#7aa6fa", dress: "#e6f2ff", trim: "#3868ae", eye: "#5e9ce4" },
  "kimi-girl": { hair: ["#c8c0ea", "#cec0d4", "#9d97ce", "#e9bad8"], tip: "#eae6ff", dress: "#282943", trim: "#eeedff", eye: "#b8a9e4" },
  "ernie-girl": { hair: ["#1f3c78", "#496875", "#323168", "#8384b7"], tip: "#4b7bc0", dress: "#e5edf5", trim: "#31588a", eye: "#5884ba" },
} satisfies Record<AnimeGirlId, { hair: string[]; tip: string; dress: string; trim: string; eye: string }>;

export function isAnimeGirl(character: string): character is AnimeGirlId {
  return Object.hasOwn(animeGirls, character);
}
