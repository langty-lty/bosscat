# BossCat

An animated AI desk crew built with Tauri v2, React 19, TypeScript, Vite 7, and Tailwind CSS 4.

## Development

Install Node.js, Rust stable, and the [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/), then open a fresh terminal:

```powershell
npm install
npm run tauri dev
```

Hover over the transparent `pet` window to reveal its drag handle, Director console, fur cycler, sound, always-on-top, and reset-position controls. Right-click the tray icon for show/hide, Director, reset position, or quit. `npm run dev` also runs the sandbox in a regular browser; desktop-only controls display a friendly notice.

## Phase 1: the desk crew

- High-DPI Canvas 2D cats in seven states: idle, thinking, coding, tool, waiting, error, and done. Each desk has articulated paws, RGB keys, laptop light, coffee steam, and bounded particles. Animation uses `requestAnimationFrame`, pauses rendering in hidden documents, and reduces motion when requested by the OS.
- One to four cats, four fur palettes, and six provider costumes. Click a name pill to select the cat for manual controls and the toolbar fur cycler.
- Director offers five showcase presets, manual state/provider/fur/intensity controls, and an 18-second looping reel. Manual edits stop choreography; closing Director keeps the reel running for recording.
- Procedural Web Audio starts muted. Click the sound control to enable soft typing, approval chimes, error thuds, and completion notes.
- The window measures its content when the crew or console changes, limits its size to the available screen, and allows scrolling on smaller screens.

The shared Phase 2/3 contract is `src/types/agent.ts`. `src/demo/scenarios.ts` currently supplies synthetic sessions; replace that source with the local watcher in Phase 2. `CatStage`/`CatDeskCanvas` accept `onFocusSession(session)`; the application currently shows a toast, ready to connect to OS window focus via `windowHint`. No real AI providers, credentials, or network calls are involved in the demo.

## Verification

```powershell
npm test
npm run build
cd src-tauri
cargo check --locked
cargo test --locked --lib
cargo build --locked
```

Phase 1 checks cover intensity bounds, preset isolation and identities, every reel boundary and wraparound, all skins/costumes, and particle lifetime/budget. Browser automation additionally exercises controls, a complete reel loop, DPR 2 canvases, and the Tauri bridge with a mock; native window interaction and sound quality still need desktop acceptance.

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
