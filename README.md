<p align="center"><img src="docs/assets/banner.svg" alt="BossCat — You sip coffee. Your AI cats smash the keyboard." width="100%" /></p>

<p align="center">
  <img src="https://img.shields.io/badge/Tauri-v2-24c8db?style=flat-square" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-stable-dea584?style=flat-square" alt="Rust stable" />
  <img src="https://img.shields.io/badge/React-19-61dafb?style=flat-square" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square" alt="TypeScript strict" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-ffc875?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/100%25-Local-85f1ca?style=flat-square" alt="100% Local" />
</p>
<p align="center"><b>English</b> · <a href="README.zh-CN.md">简体中文</a></p>

**KuroCat types when you type. BossCat types when your AI agents type.**

You're the boss now. Your tiny desk crew thinks, types, runs tools, waves for approval, and celebrates a finished turn. You get the coffee.

BossCat is a transparent, always-on-top desktop companion for Codex, Claude Code, Gemini, Cursor, T3, and your own tools. No account. No model keys. No cloud dashboard. Just cats that make invisible agent work feel alive.

## Meet your crew

![All 14 animated BossCat characters at their desks](docs/assets/characters-showcase.png)

Open **Settings → Cast & palette** for two compact categories: **Mascots & memes (5)** — Overtime Cat, Claude Lobster, Milk Dragon, Doubao and Cyber Cat; **AI girl collection (9)** — Whale Maid (DeepSeek), GPT Girl, Claude Girl, Gemini Girl, Grok Girl, GLM Girl, Qwen Girl, Kimi Girl and ERNIE Girl. All 14 support seven animated states, four palettes, crisp scaling and the Boss Report Card. Codex defaults to Milk Dragon, Claude to Lobster, DSH/T3 to Whale Maid, Gemini to Gemini Girl, and Cursor/WorkBuddy to Overtime Cat. **Recognized AIs** lists locally discovered and previously seen tools, with online indicators, grouped character choices, palettes, offline forgetting, and an **Add AI** field. Each AI remembers its character and palette across sessions on this computer; unknown tools receive stable defaults.

| Cat state | What's happening on the desk |
| --- | --- |
| `idle` | A sleepy cat, a warm coffee, a quiet keyboard |
| `thinking` | A pondering paw and floating idea dots |
| `coding` | Flying paws, RGB keys, sparks, occasional smoke |
| `tool` | A terminal scan and the current tool's name |
| `waiting` | A waving flag: your human input is needed |
| `error` | Smoke, crossed eyes, and a very relatable moment |
| `done` | Paws up. Coffee raised. Turn complete. |

- **Multi-character crew.** Up to four visible sessions, prioritized by urgency. Mix any of 14 characters side by side, with four independently selectable palettes each. The classic Cyber Cat also keeps six provider costumes. [Add your own skin in five minutes.](docs/SKINS.md)
- **Zero-config local watchers.** Codex/Claude Code logs provide metadata-based state and counters. T3, Gemini/Antigravity, DSH, WorkBuddy, Cursor, OpenCode, Windsurf, Trae, Kiro, Kimi and Qwen use recent session/log writes as **estimated activity**, one pet per tool. Any tool can also send precise events through hooks.
- **One-click window focus.** Click a live cat's name or waiting bubble to restore its matching **Windows** window. Identical terminal titles/tabs can be ambiguous. macOS/Linux native focus is not implemented yet.
- **Daily Boss Report Card.** A 1200 × 630 PNG in English or Chinese, with your character and palette, boss rank, activity, tools, tokens, alerts, and provider shares. Choose live data or a clearly labeled sample.
- **Automatic companion.** One working AI means one pet, up to four. No sessions means one calm pet waiting for work. Typing, approval flags, errors, and confetti follow AI activity automatically. An optional 18-second recording preview lives under **Settings → Advanced** and in the tray; stopping it immediately returns to automatic mode.
- **Fits your desk.** Left-drag the character/desk to move it. Right-click for compact Settings. **Ctrl + mouse wheel** or the size slider scales pets crisply from **50% to 160%** (quick sizes: 75%, 100%, 130%). Scale is remembered, and the window shrinks when panels close or finished pets leave.
- **Privacy by construction.** Monitoring, stats, and PNG generation happen locally. No telemetry, account, API key, or outbound upload. Sharing a report is your choice.

![BossCat magnetic edge docking](docs/assets/docking-modes.png)

Drag near any monitor work-area edge to snap, or choose **Settings → Dock → Free / Bottom / Top / Left / Right**. All 14 characters keep their seven live states: full desks at the taskbar, paws draped from the top, or sideways peeking heads with upright clickable approval alerts. Side crews stack vertically; Settings and Report always open inward. Docking is remembered locally, and **Free** detaches the window from the edge.

## Quick start

Install Node.js 22+ (24 recommended), Rust stable, and your platform's [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). In a checkout:

```sh
npm ci
npm run tauri dev
```

Browser-only UI preview: `npm run dev` (local AI monitoring requires the desktop app).

At rest, only your pets and tiny name/status pills remain. Hover for **⚙ Settings / 📊 Report / 📌 Pin**. Settings contains size, cast, palette, sound, language, pin, and position reset. Sound starts muted. Open **Report → Sample preview** to see a full card before connecting agents.

### Windows GNU toolchain

MSVC is recommended for Windows installers. When using GNU from a checkout with non-ASCII characters in its path, set an ASCII build directory **before Cargo/Tauri commands** in that terminal:

```powershell
$env:CARGO_TARGET_DIR = "$env:LOCALAPPDATA\BossCat\target"
npm.cmd run tauri dev
```

Ensure MinGW's `gcc` and `dlltool` are on `PATH`. Use `npm.cmd` if PowerShell blocks `npm.ps1`. GNU may emit a non-fatal `.rsrc merge failure: multiple non-default manifests` warning; Windows release CI uses MSVC.

## Connect your agents

Start BossCat and use Codex/Claude Code normally. The watcher polls every 1.2 seconds and ignores logs untouched for two minutes at startup. Codex approval/input requests raise a flag. T3/Gemini each use one estimated activity pet, celebrating after a brief pause and resting when quiet. For explicit approval/error/completion events, open **Settings → Advanced → Connect more AI (Hooks)** and copy settings using the **actual listening port**.

Default: `http://127.0.0.1:19283`. Set `BOSSCAT_PORT` before launch to choose another port. When occupied, BossCat picks a free loopback port; update hook settings/scripts from Connect.

### Claude Code

Merge this minimal example into `~/.claude/settings.json`, preserving existing hooks. Connect supplies all supported events, including waiting/errors. The native [HTTP hook](https://code.claude.com/docs/en/hooks) setting `onFailure: "continue"` (Claude Code v2.1.295+) lets work continue with the companion closed.

```json
{
  "hooks": {
    "PreToolUse": [{ "hooks": [{ "type": "http", "url": "http://127.0.0.1:19283/hooks/claude", "timeout": 2, "onFailure": "continue" }] }],
    "Stop": [{ "hooks": [{ "type": "http", "url": "http://127.0.0.1:19283/hooks/claude", "timeout": 2, "onFailure": "continue" }] }]
  }
}
```

Hooks observe; they never approve/deny tools. Native request bodies may contain private content; the adapter discards it and retains metadata only.

### Codex

On Windows, add this top-level [notify setting](https://developers.openai.com/codex/config-advanced/#notifications) to `~/.codex/config.toml`, replacing the script path with your absolute checkout path:

```toml
notify = ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "C:/src/bosscat/scripts/codex-notify.ps1"]
```

For another port insert `"-Port", "19284"` after the script path. The adapter forwards only type, thread ID, and cwd, ignoring failures. Notify supplies turn completion; the log watcher supplies ongoing activity. The bundled script requires PowerShell; on macOS/Linux use the watcher or a custom sender.

### Cursor, custom agents, build tools

PowerShell:

```powershell
Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:19283/event' -ContentType 'application/json' -Body '{"id":"my-build","provider":"custom","state":"waiting","name":"Build","detail":"Review requested","tokensDelta":12,"linesDelta":3,"toolCallDelta":1}'
```

curl (POSIX shell; on Windows use `curl.exe` with appropriate quoting):

```sh
curl -X POST http://127.0.0.1:19283/event \
  -H 'Content-Type: application/json' \
  -d '{"id":"my-build","provider":"custom","state":"coding","toolName":"Build","toolCallDelta":1}'
```

Required: `id`, `provider`, `state`. Any provider name is accepted and normalized to lowercase `[a-z0-9_-]`, at most 32 characters (empty slugs become `custom`); states match the table. Use distinct provider keys such as `dsh`, `workbuddy` or `my-agent`. A specific `name` also separates tools using `provider: "custom"` in the saved character registry. Optional: `name`, `project`, `detail`, `toolName`, `waitingMessage`, `windowHint`, `intensity` (0–1), and nonnegative `tokensDelta`, `linesDelta`, `toolCallDelta`. Send short labels, never secrets or code.

| Loopback route | Purpose |
| --- | --- |
| `GET /health` | Listener health and displayed session count |
| `GET /sessions` | Up to four prioritized sessions |
| `GET /stats` | Today's aggregate counters |
| `POST /event` | Custom metadata event |
| `POST /hooks/claude` | Native Claude hook |
| `POST /hooks/codex` | Native Codex notify |

## Your daily coffee receipt

Open **Report**, choose a language, character, palette, and data source, then **Save PNG** or **Copy PNG**. The report initially uses your active character. Desktop saves to Downloads, falling back to Desktop/app-local data; the toast gives the full path. Browser mode downloads a file. Clipboard unavailable? Save PNG and share the file. Nothing uploads automatically.

![English sample Boss Report Card](docs/assets/report-en.png)

[See the Chinese sample card.](docs/assets/report-zh-CN.png)

Ranks unlock at 0 / 30 minutes / 2 / 4 / 6 cumulative AI hours: **Coffee Intern → Pawject Manager → Chief Coffee Officer → Keyboard Kingdom Boss → Supreme Paw Overlord**. Active duration sums concurrent agents. “Time saved” is a playful delegation estimate equal to active time; coffee uses one cup per 20 AI minutes. Neither measures human productivity. Tokens are observed counters, not billing; line counts require explicit hook deltas. Sample cards carry a visible sample label.

Only today's aggregate snapshot persists in app-local `daily-stats.json`. Startup logs establish a baseline rather than recounting history. Windows uses the local calendar date; other platforms currently use UTC. Without new evidence, active states become idle after 35 seconds; completion celebrates for 12 seconds. Idle pets leave after 45 seconds beside ongoing work, or after 90 seconds when all are idle, leaving your default resting pet. Other stale sessions expire after ten minutes.

## What stays on your machine

Watchers scan existing local directories only: `~/.codex/sessions`, `~/.claude/projects`, `~/.t3`, `~/.gemini/antigravity`, `~/.dsh/sessions`, `~/.workbuddy`, `~/.cursor`, `~/.opencode`, `~/.local/share/opencode`, `~/.codeium/windsurf`, `~/.trae`, `~/.kiro`, `~/.kimi`, and `~/.qwen`. Windows also checks `%APPDATA%/WorkBuddy`, `%LOCALAPPDATA%/WorkBuddy`, and `%APPDATA%/Cursor/User/workspaceStorage`. Codex/Claude inspect bounded metadata heads/changed tails (4 KB / 16 KB), discard prompts/code/assistant text/tool arguments, and retain identity, state, tool name, project basename, and counters. All other watchers use file metadata only, including compressed DSH `.zstd` sessions. WorkBuddy/Cursor activity is limited to session/log folders or workspace storage. Scans skip names containing `cred`, `auth`, `secret`, or `token`, environment/key/certificate files, symlinks, and cache/build folders, bounded to ten levels and 8,192 entries per provider. Long/truncated records can be missed; use hooks for precise transitions. The local `bosscat.knownAgents` registry preserves character/palette choices and migrates older provider assignments.

The listener binds **only to loopback**, rejects browser-origin/cross-host requests, limits bodies to 64 KB, and uses two-second socket timeouts. Other local processes can query metadata or submit events: it does not authenticate local clients. No request-body logging. PNGs contain aggregate stats, date, skin, and rank, without project names/session content. README badge images are separate from the offline app.

## Build, test, contribute

```sh
npm test
npm run build
cd src-tauri
cargo fmt --check
cargo test --locked --lib
cargo build --release --locked
```

The plain Cargo command checks compilation. For a standalone executable with embedded frontend assets, run `npm run tauri build -- --no-bundle -- --locked` from the repository root. Omit `--no-bundle` to produce platform installers. Tauri CLI enables the production `tauri/custom-protocol` feature automatically; `npm run tauri dev` keeps the live development server.

Windows adapter check: `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/codex-notify.test.ps1`.

CI checks the frontend/Rust library on Windows and Ubuntu. A `v*` tag builds Windows NSIS, macOS universal DMG/app, and Linux DEB/AppImage into a **draft GitHub release**. Sync versions in both npm manifests, Cargo.toml/Cargo.lock, and tauri.conf.json before tagging. Signing/notarization requires maintainer certificates; unsigned downloads may trigger OS warnings.

Bring a palette, costume, adapter, or better cat joke. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and [the skin guide](docs/SKINS.md). [MIT licensed](LICENSE).
