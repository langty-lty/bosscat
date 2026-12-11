# Add a cat skin or provider costume in 5 minutes

Fur and provider costumes are independent: a Sakura cat can wear a Codex cap. All art uses Canvas 2D, with no sprite downloads.

## A fur palette

1. Add an ID to `CatSkinId` in [`src/types/agent.ts`](../src/types/agent.ts).
2. Add a palette to `skins` in [`src/cat/skins.ts`](../src/cat/skins.ts):

   ```ts
   espresso: {
     name: "Espresso", fur: "#705341", shade: "#43352d",
     muzzle: "#f4dfc1", innerEar: "#d49a93", desk: "#30251e",
     patch: "#a27552", // optional
   },
   ```

3. Update the explicit four-skin count in `src/demo/scenarios.test.ts` when adding a fifth. `SKIN_IDS` automatically populates Director, the fur cycler, Live defaults, and Report.
4. Run `npm test` and `npm run build`. In Director check all seven states, then both report languages. Check eye, paw, muzzle, and desk contrast at normal size.

## A provider costume

For an existing provider, edit its `providerThemes` color/accessory label in `skins.ts`, then its branch in [`src/cat/drawCat.ts`](../src/cat/drawCat.ts). Reuse the local shape/ellipse/line helpers. Keep ears, eyes, and waiting bubbles readable. The report reuses `drawCat` with the T3 boss crown.

A brand-new provider can send its own key through `/event`; no enum or allowlist changes are needed. `getProviderTheme` supplies a deterministic fallback color, the report includes dynamic provider keys, and **Recognized AIs** remembers its character/palette. Add optional display metadata in `KNOWN_PROVIDERS` and a theme in `providerThemes` for a curated appearance. Add a watcher root only when the tool has a known local session/log format, with metadata-only scanning and sensitive-path exclusions. Include a hook or watcher test.

Include a normal-size cat screenshot and EN/ZH report previews in your pull request. Check reduced motion. Use original art; don't import another app's mascot/trademarks. No remote fonts, textures, or new dependencies are needed.
