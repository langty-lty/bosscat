# Help the cats ship

Small, focused pull requests are welcome: a palette, state, local adapter, accessibility fix, or reproducible bug. For a larger change, open an issue describing the problem and a small solution first.

Install Node.js 22+ (24 recommended), Rust stable, and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). Run `npm ci`, then `npm run tauri dev`; use `npm run dev` for browser Demo. Windows GNU users need an ASCII `CARGO_TARGET_DIR`; see the [README](README.md#windows-gnu-toolchain).

Before a pull request:

```sh
npm test
npm run build
cd src-tauri
cargo fmt --check
cargo test --locked --lib
```

From the repository root, check the Codex notify adapter for your platform: `bash scripts/codex-notify.test.sh` on macOS/Linux (requires Python 3), or `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/codex-notify.test.ps1` on Windows. These checks exercise local HTTP delivery, port overrides, and metadata-only forwarding without real conversation content.

Follow nearby code. Test changed calculations, parsing, and trust-boundary validation. UI changes need a screenshot, keyboard/narrow-window/reduced-motion checks. Update both READMEs for behavior changes. Never commit credentials, build output, real transcripts, or personal paths.

Keep local demo videos and installer artifacts out of Git (`*.mp4`, `*.dmg`, and the other installer patterns are ignored). Ignoring an artifact does not delete your local copy.

Bug reports should include OS/tool versions, expected/actual behavior, and a synthetic event or redacted fixture. Don't attach raw AI logs. For security issues, use private repository reporting when enabled rather than posting sensitive details publicly.

| Area | Start here |
| --- | --- |
| Cat art/palettes | `src/cat/` · [skin guide](docs/SKINS.md) |
| Demo choreography | `src/demo/scenarios.ts` |
| Report calculations/art/controls | `src/report/`, `src/components/BossReportModal.tsx` |
| Local adapters | `src-tauri/src/server.rs`, `watcher.rs` |
| Codex notify adapters/checks | `scripts/codex-notify.{ps1,sh}`, `scripts/codex-notify.test.{ps1,sh}` |
| Session priority/daily counters | `src-tauri/src/state.rs` |
| Layout/session filters/slot appearance | `src/preferences.ts`, `src/hooks/liveCats.ts`, `src/components/SettingsPanel.tsx` |
| Custom PNG characters | `src/cat/customCharacters.ts` |
| Historical token/cache/cost analytics | `src-tauri/src/usage.rs`, `src/components/BossReportModal.tsx` |
| Validated PNG export | `src-tauri/src/report.rs` |

Keep monitoring local, retain metadata only, make estimates explicit. No cloud dependency, telemetry, or model API is needed. Contributions use [GNU GPL-3.0](LICENSE) (`GPL-3.0-only`), including the original author attribution and trademark terms in [NOTICE](NOTICE). Redistributed derivatives must stay open-source under GPL-3.0 and retain the original author credit: **langty-lty · QQ: 673102075**. Clearly identify modified versions; GPL-compliant commercial distribution is allowed.

If BossCat makes your day, give [the repository a ⭐ Star](https://github.com/langty-lty/bosscat), or use **Star on GitHub** in Settings. Author QQ: **673102075**.

For releases, keep these five manifests at the same BossCat version (currently **0.6.2**):

- `package.json`: top-level `version`.
- `package-lock.json`: top-level `version` and `packages[""].version`; preserve third-party lock records.
- `src-tauri/Cargo.toml`: `[package].version`.
- `src-tauri/Cargo.lock`: only the `name = "bosscat"` package's `version`; preserve third-party lock records so `--locked` works.
- `src-tauri/tauri.conf.json`: top-level `version`.

Run all checks and `npm run tauri build -- --no-bundle -- --locked`, then push a matching `v*` tag (for example, `v0.6.2`). Tauri CLI embeds the production frontend; plain Cargo builds do not enable that feature by default. The workflow creates a draft for maintainer review. Configure signing certificates as GitHub secrets for signed distributions; never commit certificates.
