import type { AppVersionInfo } from "./types/agent";

// Keep the fallback independent of editable UI labels and backend metadata.
function decode(bytes: readonly number[]): string {
  return new TextDecoder().decode(Uint8Array.from(bytes, (byte, i) => byte ^ (0x5a ^ i)));
}

const canonical = {
  authorName: decode([54, 58, 54, 62, 42, 38, 113, 49, 38, 42]),
  authorQq: decode([108, 108, 107, 104, 110, 109, 108, 106, 103]),
  starUrl: decode([50, 47, 44, 41, 45, 101, 115, 114, 53, 58, 36, 57, 35, 53, 122, 54, 37, 38, 103, 37, 47, 33, 43, 57, 59, 110, 44, 53, 63, 104, 38, 42, 9, 8, 27, 24, 10]),
  repoDisplay: decode([61, 50, 44, 49, 43, 61, 114, 62, 61, 62, 127, 61, 55, 57, 51, 33, 51, 102, 36, 61, 55, 96, 46, 34, 49, 48, 35, 32, 50]),
  license: decode([29, 11, 20, 116, 109, 113, 108, 112, 61, 61, 60, 40]),
};

export function computeAttributionSeal(authorName: string, authorQq: string, starUrl: string, license: string): string {
  const payload = `bosscat-origin-v1|${authorName}|${authorQq}|${starUrl}|${license}`;
  const FNV_OFFSET = 0xcbf29ce484222325n;
  const FNV_PRIME = 0x100000001b3n;
  const MASK_64 = 0xffffffffffffffffn;
  let hash = FNV_OFFSET;
  for (const byte of new TextEncoder().encode(payload)) {
    hash = ((hash ^ BigInt(byte)) * FNV_PRIME) & MASK_64;
  }
  return hash.toString(16).padStart(16, "0");
}

export function resolveOfficialAttribution(versionInfo?: AppVersionInfo | null) {
  const { authorName, authorQq, starUrl, license, attributionSeal } = versionInfo ?? {};
  const verified = typeof authorName === "string" && typeof authorQq === "string"
    && typeof starUrl === "string" && typeof license === "string" && license.length > 0
    && typeof attributionSeal === "string"
    && authorName === canonical.authorName && authorQq === canonical.authorQq && starUrl === canonical.starUrl
    && computeAttributionSeal(authorName, authorQq, starUrl, license) === attributionSeal;
  return { ...canonical, verified };
}
