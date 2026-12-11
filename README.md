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

## Phase 2: local companions

The desktop app starts in **Live**, with up to four real sessions ordered by urgency. Browser development starts in **Demo**. The toolbar badge switches modes; presets, edits and the reel enter Demo automatically. Live monitoring continues in the background. Click a waiting cat's bubble or name card to restore and focus its matching Windows window. Window matching uses the project, window hint and provider title; it cannot distinguish two terminal tabs with identical titles.

No account, API key or cloud service is needed. The watcher polls every 1.2 seconds:

- Codex: `~/.codex/sessions/**/*.jsonl`.
- Claude Code: `~/.claude/projects/**/*.jsonl`.
- T3: recent `.jsonl` / `.log` writes under `~/.t3`.
- Gemini / Antigravity: recent `.jsonl` / `.log` writes and `brain/**/*.md` under `~/.gemini/antigravity`.

Codex and Claude adapters retain only state, tool name, session identity, project basename and counters. The watcher reads at most a 4 KB metadata head and 16 KB changed tail per file, ignoring prompt/code/tool-argument/assistant text. T3/Gemini use file metadata only and show **estimated** activity. Scans are bounded to ten directory levels and 8,192 entries per provider, skip symlinks/cache/build folders, and ignore logs older than ten minutes. Long JSONL records outside the bounded tail can be missed; Hooks provide more precise states.

### Connect / Hooks

Open **Director → Connect / Hooks** to copy Claude hook JSON and test commands using the actual listening port. Merge the JSON into `~/.claude/settings.json`, preserving existing hooks. The snippet uses native [Claude HTTP hooks](https://code.claude.com/docs/en/hooks). It observes permissions and never approves or denies a tool. Claude sends native hook input to the loopback adapter; BossCat discards private content immediately.

The snippet explicitly sets `onFailure: "continue"` so an unavailable listener or oversized native payload cannot interrupt the agent. This failure policy requires Claude Code v2.1.295 or newer.

The server binds only `127.0.0.1:19283`; `BOSSCAT_PORT` overrides it. If occupied, an ephemeral loopback port is shown in Connect. Configure external scripts with that displayed port. Responses are JSON, bodies are limited to 64 KB, reads/writes have two-second timeouts, and browser-origin/cross-host requests are rejected. There is no remote listener, CORS access, outbound upload or request-body logging. Other local processes can read the metadata endpoints and submit events.

| Route | Purpose |
| --- | --- |
| `GET /health` | Listener status and displayed session count |
| `GET /sessions` | Up to four prioritized sessions |
| `GET /stats` | Today's aggregate counters |
| `POST /event` | Custom metadata event |
| `POST /hooks/claude` | Native Claude Code hook JSON |
| `POST /hooks/codex` | Native Codex notify JSON |

Example custom event (PowerShell):

```powershell
Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:19283/event' -ContentType 'application/json' -Body '{"id":"my-build","provider":"custom","state":"waiting","name":"Build","detail":"Review requested","tokensDelta":12,"linesDelta":3,"toolCallDelta":1}'
```

`id`, `provider` and `state` are required. Use the providers/states in `src/types/agent.ts`. Optional `name`, `project`, `detail`, `toolName`, `waitingMessage`, `windowHint`, `intensity` and nonnegative counter deltas are accepted; send short status labels, never secrets, prompts or code. Display labels are stripped of controls and truncated to 96 characters (tool names: 64). The curl button provides a command for POSIX shells; use the PowerShell button on Windows.

For [Codex notify](https://developers.openai.com/codex/config-advanced/#notifications), merge this into the top level of `~/.codex/config.toml`, substituting the absolute checkout path:

```toml
notify = ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "D:/小软件/bosscat/scripts/codex-notify.ps1"]
```

For an alternate port insert `"-Port", "19284"` after the script path. Codex appends its notification JSON as the final argument; the script forwards only type, thread id and cwd, ignores failures and exits without interrupting the agent. Codex notify supplies turn completion; the log watcher supplies ongoing activity. Fresh Hooks override overlapping watcher events for two seconds, then genuinely later log writes can start a new turn. Active states decay to idle after 35 seconds without evidence, done after 25 seconds; sessions disappear after ten minutes. Up to 256 sessions are tracked internally.

### Daily stats and Phase 3

`get_daily_stats` and `GET /stats` expose the shared `DailyBossStats` contract. Only aggregate counters are saved in the app's local data directory as `daily-stats.json`, using throttled atomic replacement and a final shutdown flush. Windows uses the local calendar date; the non-Windows fallback currently uses UTC. Today's snapshot reloads on restart and resets on the next day. Previous days are not archived.

Daily counters start from newly observed activity, with startup log snapshots establishing a baseline rather than recounting history. Active seconds are estimates capped by inactivity decay and summed across concurrent agents. Token totals follow Codex cumulative usage; line changes require explicit custom Hook deltas. Missing/truncated log records cannot provide exact accounting. Phase 3's report card should label these estimates and use this IPC data rather than reading transcripts. PNG export, README promotion assets and installer/release packaging remain Phase 3 work.

## Verification

```powershell
npm test
npm run build
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/codex-notify.test.ps1
cd src-tauri
cargo check --locked
cargo fmt --check
cargo test --locked --lib
cargo build --locked
```

Frontend checks cover the Phase 1 animation/scenario contracts plus the empty Live placeholder, real metadata preservation and distinct skins stable across urgency sorting. Rust tests cover native hook mappings/privacy, synthetic incremental JSONL parsing, partial lines, Hook precedence/new turns, startup counter baselines, decay/priority/persistence, port fallback, bounded HTTP requests, and a synthetic four-provider background watcher with clean shutdown. Native foreground switching, clipboard interaction and sound quality still need desktop acceptance.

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

Phase 2 verification on this machine: `npm test` (14 passing tests), `npm run build`, `cargo fmt --check`, `cargo test --locked --lib` (10 passing tests), `cargo build --locked`, and the PowerShell notify adapter self-check. The library uses the default `rlib` output for this desktop-only foundation; mobile `staticlib`/`cdylib` outputs are omitted to avoid GNU's Windows DLL export-ordinal limit. GNU linking emits a non-fatal `.rsrc merge failure: multiple non-default manifests` warning. Desktop interaction and installer packaging still require runtime acceptance.
