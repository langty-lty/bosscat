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

Follow nearby code. Test changed calculations, parsing, and trust-boundary validation. UI changes need a screenshot, keyboard/narrow-window/reduced-motion checks. Update both READMEs for behavior changes. Never commit credentials, build output, real transcripts, or personal paths.

Bug reports should include OS/tool versions, expected/actual behavior, and a synthetic event or redacted fixture. Don't attach raw AI logs. For security issues, use private repository reporting when enabled rather than posting sensitive details publicly.

| Area | Start here |
| --- | --- |
| Cat art/palettes | `src/cat/` · [skin guide](docs/SKINS.md) |
| Demo choreography | `src/demo/scenarios.ts` |
| Report calculations/art/controls | `src/report/`, `src/components/BossReportModal.tsx` |
| Local adapters | `src-tauri/src/server.rs`, `watcher.rs` |
| Session priority/daily counters | `src-tauri/src/state.rs` |
| Validated PNG export | `src-tauri/src/report.rs` |

Keep monitoring local, retain metadata only, make estimates explicit. No cloud dependency, telemetry, or model API is needed. Contributions use the [MIT License](LICENSE).

For releases, sync versions in package.json/package-lock.json, Cargo.toml/Cargo.lock, and tauri.conf.json, run all checks and `npm run tauri build -- --no-bundle -- --locked`, then push a matching `v*` tag. Tauri CLI embeds the production frontend; plain Cargo builds do not enable that feature by default. The workflow creates a draft for maintainer review. Configure signing certificates as GitHub secrets for signed distributions; never commit certificates.
