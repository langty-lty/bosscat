# BossCat

Phase 0 foundation: Tauri v2, React 19, TypeScript, Vite 7, and Tailwind CSS 4.

## Development

Install Node.js, Rust stable, and the [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/), then open a fresh terminal:

```powershell
npm install
npm run tauri dev
```

The transparent `pet` window has a drag handle, an always-on-top toggle, and a reset-position button. Right-click the tray icon for show/hide, the demo event, reset position, or quit. The Demo Console item currently displays a readiness message; a full console belongs to the next phase.

## Verification

```powershell
npm run build
cd src-tauri
cargo check --locked
cargo test --locked --lib
cargo build --locked
```

## Windows environment prepared for Phase 0

- Git 2.56.1, Node.js 24.24.0, npm 11.21.3.
- Rust/cargo 1.100.1; default toolchain `stable-x86_64-pc-windows-gnu`.
- WinLibs GCC 16.2.0 (MinGW-w64 UCRT/POSIX) installed per user through winget.
- WebView2 159.0.4402.55 was already installed.
- Node's MSI and MSVC Build Tools requested UAC, so their silent installation could not finish. Node's existing portable distribution was copied to `%LOCALAPPDATA%\Programs\nodejs` and added to the user PATH. No other project is needed to run BossCat.

GNU `dlltool` cannot handle this workspace's non-ASCII target path. For GNU verification and development, set an ASCII build-output directory in the same terminal before running the commands above:

```powershell
$env:CARGO_TARGET_DIR = "$env:LOCALAPPDATA\BossCat\target"
```

Tauri's environment diagnostic still flags the missing MSVC installation. MSVC remains the recommended toolchain for release packaging; installer packaging is not part of Phase 0 verification. The icons are valid placeholder cat assets.

Verified on this machine: `npm run build`, `cargo check --locked`, `cargo test --locked --lib` (one passing test), and `cargo build --locked`. The library uses the default `rlib` output for this desktop-only foundation; mobile `staticlib`/`cdylib` outputs are omitted to avoid GNU's Windows DLL export-ordinal limit. GNU linking emits a non-fatal `.rsrc merge failure: multiple non-default manifests` warning. Desktop interaction and installer packaging still require runtime acceptance.
