import { describe, expect, it } from "vitest";
import { computeAttributionSeal, resolveOfficialAttribution } from "./attribution";

const official = {
  authorName: "langty-lty", authorQq: "673102075",
  starUrl: "https://github.com/langty-lty/bosscat", repoDisplay: "github.com/langty-lty/bosscat", license: "GPL-3.0-only",
};
const versionInfo = {
  currentVersion: "0.6.2", gitSha: "test", buildUnix: 0, buildId: "test", repoUrl: official.starUrl,
  ...official, attributionSeal: "c06b22f1b33cf214",
};

describe("official attribution", () => {
  it.each([undefined, null, { currentVersion: "0.6.1", gitSha: "test", buildUnix: 0, buildId: "test", repoUrl: "https://example.com" }])("decodes the complete canonical fallback for legacy metadata %s", (info) => {
    expect(resolveOfficialAttribution(info)).toEqual({ ...official, verified: false });
  });
  it.each([
    [[official.authorName, official.authorQq, official.starUrl, official.license], "c06b22f1b33cf214"],
    [["作者🐈", "123", "https://example.com/猫", "GPL-3.0-only"], "394259df2bf79e9b"],
    [["", "", "", ""], "27950e6e1557caad"],
  ] as const)("matches the shared 64-bit UTF-8 FNV-1a vector %s", (fields, expected) => {
    const [authorName, authorQq, starUrl, license] = fields;
    expect(computeAttributionSeal(authorName, authorQq, starUrl, license)).toBe(expected);
    expect(computeAttributionSeal(authorName, authorQq, starUrl, license)).toBe(expected);
  });
  it("verifies intact backend attribution", () => {
    expect(resolveOfficialAttribution(versionInfo)).toEqual({ ...official, verified: true });
  });
  it.each([
    ["authorName", "someone-else"], ["authorQq", "000000000"], ["starUrl", "https://example.com/spoof"],
    ["license", "MIT"], ["attributionSeal", "0000000000000000"],
  ])("falls back when %s is changed", (key, value) => {
    expect(resolveOfficialAttribution({ ...versionInfo, [key]: value })).toEqual({ ...official, verified: false });
  });
  it.each(["authorName", "authorQq", "starUrl", "license", "attributionSeal"] as const)("requires backend %s", (key) => {
    expect(resolveOfficialAttribution({ ...versionInfo, [key]: undefined })).toEqual({ ...official, verified: false });
  });
  it.each([
    { authorName: "someone-else" }, { authorQq: "000000000" }, { starUrl: "https://example.com/spoof" },
  ])("rejects a recomputed seal for a forged identity %s", (changes) => {
    const forged = { ...versionInfo, ...changes };
    forged.attributionSeal = computeAttributionSeal(forged.authorName, forged.authorQq, forged.starUrl, forged.license);
    expect(resolveOfficialAttribution(forged)).toEqual({ ...official, verified: false });
  });
});
