<p align="center"><img src="docs/assets/banner.svg" alt="BossCat — You sip coffee. Your AI cats smash the keyboard." width="100%" /></p>

<p align="center">
  <a href="https://github.com/langty-lty/bosscat/stargazers"><img src="https://img.shields.io/github/stars/langty-lty/bosscat?style=flat-square&amp;logo=github&amp;color=f59e0b" alt="GitHub Stars" /></a>
  <a href="https://github.com/langty-lty/bosscat/releases/latest"><img src="https://img.shields.io/github/v/release/langty-lty/bosscat?style=flat-square&amp;logo=github&amp;color=85f1ca" alt="Latest Release" /></a>
  <a href="https://langty-lty.github.io/bosscat/"><img src="https://img.shields.io/badge/Website-bosscat-63ddff?style=flat-square" alt="Official Website" /></a>
  <img src="https://img.shields.io/badge/Tauri-v2-24c8db?style=flat-square" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-stable-dea584?style=flat-square" alt="Rust stable" />
  <img src="https://img.shields.io/badge/React-19-61dafb?style=flat-square" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square" alt="TypeScript strict" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-ffc875?style=flat-square" alt="GPL-3.0 License" /></a>
  <img src="https://img.shields.io/badge/100%25-Local-85f1ca?style=flat-square" alt="100% Local" />
</p>
<p align="center"><b>English</b> · <a href="README.zh-CN.md">简体中文</a> · <a href="https://langty-lty.github.io/bosscat/">Official Website</a></p>

<p align="center"><b>KuroCat types when you type. BossCat types when your AI agents type.</b></p>

<p align="center">
  BossCat is a transparent, always-on-top desktop companion for local compatibility monitoring and status visualization of Codex, Claude Code, Gemini, Cursor, T3, and your own tools.<br />
  No account. No model keys. No cloud dashboard. No uploads. Just cats that make invisible agent work feel alive.
</p>

<p align="center"><img src="docs/assets/demo-preview.gif" alt="BossCat live desktop preview" width="100%" /></p>

<p align="center"><b>One-click download — no build tools needed</b></p>
<p align="center">
  <a href="https://github.com/langty-lty/bosscat/releases/latest"><img src="https://img.shields.io/badge/macOS-Universal_.dmg-111111?style=for-the-badge&logo=apple&logoColor=white" alt="Download for macOS: Universal .dmg, Apple Silicon & Intel" /></a>
  <a href="https://github.com/langty-lty/bosscat/releases/latest"><img src="https://img.shields.io/badge/Windows-.exe-0078d4?style=for-the-badge" alt="Download for Windows: .exe NSIS installer" /></a>
  <a href="https://github.com/langty-lty/bosscat/releases/latest"><img src="https://img.shields.io/badge/Linux-.AppImage_%2F_.deb-fcc624?style=for-the-badge&logo=linux&logoColor=black" alt="Download for Linux: .AppImage or .deb" /></a>
</p>

**macOS one-line terminal install / upgrade** (Apple Silicon + Intel):

```sh
curl -fsSL https://raw.githubusercontent.com/langty-lty/bosscat/main/scripts/install-macos.sh | bash
```

Downloads the latest `BossCat_universal.app.tar.gz` from GitHub Releases, verifies its SHA-256 when GitHub supplies a `digest`, installs into `/Applications` (or `~/Applications` when needed), clears quarantine with `xattr -cr`, and launches BossCat. Rerun to upgrade; a failed verification leaves the installed app untouched. Releases without a digest produce an explicit warning. No build tools, Python, or `jq` needed. The installer and in-app update checker contact GitHub; AI monitoring stays local.

<details>
<summary>Homebrew Cask — source checkout or published tap</summary>

The Cask is [packaging/homebrew/bosscat.rb](packaging/homebrew/bosscat.rb). From a source checkout, Homebrew versions that allow local Casks accept:

```sh
brew install --cask ./packaging/homebrew/bosscat.rb
```

Current Homebrew requires a tap. Create a local one once, then install:

```sh
brew tap-new --no-git local/bosscat
mkdir -p "$(brew --repository local/bosscat)/Casks"
cp packaging/homebrew/bosscat.rb "$(brew --repository local/bosscat)/Casks/bosscat.rb"
brew install --cask local/bosscat/bosscat
```

Once the maintainer publishes `Casks/bosscat.rb` in the separate `langty-lty/homebrew-bosscat` tap repository, the public shortcut is:

```sh
brew tap langty-lty/bosscat && brew install --cask bosscat
```

The Cask targets **v0.9.14** and clears quarantine automatically. Its DMG checksum is currently `:no_check` during release preparation; maintainers must pin the published DMG SHA-256 before distributing the tap. For Cask upgrades, refresh the formula in the tap and run `brew upgrade --cask bosscat`.

</details>

<details>
<summary>First launch on macOS / Windows (unsigned build tip)</summary>

**macOS first launch (unsigned builds):** Move BossCat into Applications, then run this if Gatekeeper blocks opening it:

```sh
xattr -cr /Applications/BossCat.app
```

Windows SmartScreen: **More info → Run anyway**.

</details>

## Why BossCat?

| Your desk, upgraded | What you get |
| --- | --- |
| **A crew for every agent** | Zero-config local activity monitoring for Claude Code, Codex, Cursor, Gemini, T3, Windsurf, and more; some tools use log-based estimates. Up to **8 desks**, **13 built-in original characters (4 mascots + 9 original chibi girls)** with **4 Character Modeling Styles**, and custom PNG skin packs. |
| **Catch approvals; keep code in reach** | Approval flags and optional system notifications; click an approval bubble to focus its window. **60 Hz** smart passthrough on Windows/macOS, **18% opacity** Hover Fade-Through, and a global hide shortcut. |
| **A daily coffee receipt** | Export a **1200 × 630** English or Chinese report PNG. Explore **today / 7 days / 30 days** of local tokens, cache hit rates, and estimated costs. |
| **100% local privacy** | Local metadata and loopback events; no retained conversation text, API keys, accounts, telemetry, or uploads. |

## Meet your crew

You're the boss now. Your tiny desk crew thinks, types, runs tools, waves for approval, and celebrates a finished turn. You get the coffee.

![BossCat character crew at their desks](docs/assets/characters-showcase.png)

Open **Settings → Cast** for two built-in categories: **Mascots & Memes (4)** — Overtime Cat, Coding Lobster, Soy Milk and Cyber Cat; **Chibi Collection (9)** — Whale Maid, Silver Dragon, Scholar Girl, Starcat Girl, Gothic Girl, Ink Wolf, Cloud Hanfu, Moonlight Girl and Bamboo Ink. All 13 original characters support seven animated states, four modeling styles in the original artwork colors, crisp scaling and the Boss Report Card. For local compatibility monitoring, Codex defaults to Silver Dragon, Claude Code to Coding Lobster, DSH/DeepSeek to Whale Maid, Gemini to Starcat Girl, and Cursor/WorkBuddy to Overtime Cat. **Settings → AIs → Recognized AIs** lists locally discovered and previously seen tools, with online indicators, grouped character choices, hiding/restoring tools, offline forgetting, and an **Add AI** field. Each AI remembers its character across sessions on this computer; unknown tools receive stable defaults.

**4 Character Modeling Styles.** All **13 built-in original characters (4 mascots + 9 original chibi girls)** come in four built-in styles, for **52 Retina portraits (13 × 4)** at **576 × 544**, seated front-facing behind BossCat’s live interactive vector workstation:

| Modeling style | Look and feel |
| --- | --- |
| **Gacha Chibi (原画立绘)** | Lush Japanese 2-head-tall chibi illustration. |
| **Cel Sticker (赛璐璐贴纸)** | Crisp Live2D-style cel shading with a white sticker rim. |
| **3D Figurine (3D 手办)** | Pop-Mart / Nendoroid satin PVC blind-box figurine render. |
| **HD Pixel (高精像素)** | Crisp anime pixel-art desktop companion sprites. |

Your own orange cat deserves a desk too. **Settings → Cast → Custom → Import PNG character** stores up to **8 custom PNG characters** locally. Supply an idle image and optional coding, alternate coding, and alert images; imports preserve aspect ratio and shrink to fit **256 × 256**. Custom characters work on the desk, in per-slot assignments, and in report portraits.

| Cat state | What's happening on the desk |
| --- | --- |
| `idle` | A sleepy cat, a warm coffee, a quiet keyboard |
| `thinking` | A pondering paw and floating idea dots |
| `coding` | Flying paws, RGB keys, sparks, occasional smoke |
| `tool` | A terminal scan and the current tool's name |
| `waiting` | A waving flag: your human input is needed |
| `error` | Smoke, crossed eyes, and a very relatable moment |
| `done` | Paws up. Coffee raised. Turn complete. |

- **Up to eight little desks.** In **Settings → Layout**, choose a cap of **4 / 6 / 8** pets and **Single row / Multi-row**. Multi-row makes two horizontal rows; left/right docking turns them into two vertical columns, roughly halving the crew's height. Mix built-in and custom characters and choose from four desk peripheral themes. [Add your own skin in five minutes.](docs/SKINS.md)
- **The busiest paws get the desk.** **Settings → AIs → One pet per AI** merges concurrent conversations from the same AI, showing approval requests first, then errors, coding/tool work, and thinking. **Active only** hides idle standby apps, keeping thinking, coding, tools, approvals, errors, and just-finished turns visible. With merging off, simultaneous conversations get stable numbered slots such as `Codex 1`, `Codex 2`…; slots **1–8** each remember their own character locally.
- **Zero-config local watchers.** Codex/Claude Code logs provide metadata-based state and counters. T3, Gemini/Antigravity, DSH, WorkBuddy, Cursor, OpenCode, Windsurf, Trae, Kiro, Kimi and Qwen use recent session/log writes as **estimated activity**, one pet per tool. Any tool can also send precise events through hooks.
- **Native Windows & macOS companionship.** Discover background and minimized work windows, including other Spaces on macOS; click a live cat's name or approval bubble to bring its matching window forward. Autostart uses the Windows registry or a macOS LaunchAgent, and macOS keeps the pet as an auxiliary window over full-screen apps. Identical terminal titles/tabs can be ambiguous; Linux native focus is not implemented yet. macOS may request optional **Accessibility / Input Monitoring** permissions in **System Settings → Privacy & Security** for window activation or keyboard rhythm; local watchers, hooks, and the global shortcuts above work without them.
- **Daily Boss Report Card + local token analytics.** Export a **1200 × 630** English or Chinese PNG with a multi-character crew portrait, boss rank, activity, tools, tokens, alerts, and provider shares. In the same dialog, explore **today / 7 days / 30 days** of token usage, cache hit rates, model/provider breakdowns, and estimated costs. Choose live data or a clearly labeled sample.
- **Automatic companion.** Up to eight pets follow AI activity, with optional merging and filtering. No visible sessions leaves one calm default pet waiting for work. Typing, approval flags, errors, and confetti happen automatically. Idle pets can follow your keyboard rhythm: only keypress timing is counted, never what you type.
- **Fits your desk.** Left-drag the character/desk to move it, with a **5 px drag threshold** to avoid accidental moves. Right-click any pet to open its **Settings** directly, or click the outer-edge mini **⚙**. **Ctrl / ⌘ + mouse wheel** or the size slider scales pets crisply from **35% to 160%** (Mini 55% / Small 75% / Medium 100% / Large 130%). Scale is remembered, and the window shrinks when panels close or finished pets leave.
- **Tiny paws, smooth manners.** Smart region-based mouse passthrough on Windows and macOS checks at about **60 Hz**, sending clicks in empty areas to the window underneath; **Settings → Prefs → Ghost mode** makes the whole window click-through. Restore interaction from the tray/menu bar or, with global shortcuts enabled, **⌥ + ⇧ + G** (macOS) / **Alt + Shift + G** (Windows). Double-click for head pats and banter bubbles; nameplates show a **project-directory badge** and highlight approvals/errors.
- **Privacy by construction.** Monitoring, stats, and PNG generation happen locally. No telemetry, account, API key, or outbound upload. Sharing a report is your choice.

![BossCat magnetic edge docking](docs/assets/docking-modes.png)

Drag near any monitor work-area edge to snap, or choose **Settings → Layout → Dock → Free / Bottom / Top / Left / Right**. All 13 built-in original characters keep their seven live states: full desks at the taskbar, paws draped from the top, or sideways peeking heads with upright clickable approval alerts. Side crews use one vertical column in Single row mode or two in Multi-row mode; Settings and Report always open inward. Docking is remembered locally, and **Free** detaches the window from the edge.

## Your daily coffee receipt

Open **Report → Card**, choose a language, character, and data source, then **Save PNG** or **Copy PNG**. The report initially uses your active character and a crew portrait of up to four desk companions, including custom PNGs. Desktop saves to Downloads, falling back to Desktop/app-local data; the toast gives the full path. Browser mode downloads a file. Clipboard unavailable? Save PNG and share the file. Nothing uploads automatically.

The **Usage** tab reads local Codex, Claude Code, and Gemini logs, including Antigravity and T3-hosted sessions, for **today / 7 days / 30 days**. Inspect input/output tokens, cached tokens, cache hit rate, requests, provider/model breakdowns, and **estimated USD costs**; other desktop companions such as DSH/ChatGPT contribute activity time only. Pricing is a bundled model-family estimate, not an invoice; unknown models are marked **Unpriced**. Tokens and costs follow the selected range, while activity time and tool calls still describe today. The daily snapshot below is separate from this historical usage scan.

![English sample Boss Report Card](docs/assets/report-en.png)

[See the Chinese sample card.](docs/assets/report-zh-CN.png)

Ranks unlock at 0 / 30 minutes / 2 / 4 / 6 cumulative AI hours: **Coffee Intern → Pawject Manager → Chief Coffee Officer → Keyboard Kingdom Boss → Supreme Paw Overlord**. Active duration sums concurrent agents. “Time saved” is a playful delegation estimate equal to active time; coffee uses one cup per 20 AI minutes. Neither measures human productivity. Tokens are observed counters, not billing; line counts require explicit hook deltas. Sample cards carry a visible sample label.

Only today's aggregate snapshot persists in app-local `daily-stats.json`. Startup logs establish a baseline rather than recounting history. Windows, macOS, and Linux use the local calendar date. Usage ranges start at local midnight and follow calendar days across daylight-saving changes. Without new evidence, active states become idle after 35 seconds; completion celebrates for 12 seconds. Idle pets leave after 45 seconds beside ongoing work, or after 90 seconds when all are idle, leaving your default resting pet. Other stale sessions expire after ten minutes.

## What's new

### v0.9.14 — 52 Retina portraits, Metal GPU 60 FPS mesh & 3D angled desk

- **Metal GPU-accelerated 60 FPS pipeline & quieter manners.** Pre-filtered 2× Retina sprite mipmaps, tight per-triangle sub-rect sampling, cached static-idle portraits, smart **60 FPS active / 25 FPS calm-idle** pacing, and stationary-cursor wakeup elision cut `WebKit.GPU` rendering cost by **98%**; user-cancelled Codex turns settle quietly to `idle` instead of triggering error alarms.

- **13 original characters × 4 modeling styles, all 52 portraits in their original colors.** The 4 mascots (Overtime Cat, Coding Lobster, Soy Milk / 豆奶, and Cyber Cat) and 9 original chibi girls each come in Gacha Chibi (原画立绘), Cel Sticker (赛璐璐贴纸), 3D Figurine (3D 手办), and HD Pixel (高精像素). Settings now separates Modeling Style and Character into two cards. Cast, Recognized AIs, and the Boss Report Card drop the tint swatches so the artwork keeps its original hues.
- **A 58-triangle Live2D-style arm rig and 32 painted hand, paw, and claw sprites (8 archetypes × 4 styles).** Upper arms and sleeves stay joined as the arms alternate across all 52 portraits. The desk plane clips foreground hands while chibi faces keep their shape. Coding Lobster snaps its pincers. The crew trades sharp roasts in English and Chinese.
- **A fully visible, centered 65% mechanical keyboard.** The 3D laptop with its AI emblem sits at the front-right corner, angled back and left toward the character. Pick from 4 Desk Peripheral Themes — Cyber Neon, Mac Silver & Black, Retro Cream HHKB, and Sakura Desk.

### v0.8.0 — A desk that sounds, focuses and reports better

- **3D desk setups.** A 3D mechanical keyboard and dynamic AI-emblem laptop, with **Cyber Neon / Mac Silver & Black / Retro Cream HHKB / Sakura Desk** themes (**赛博霓虹 / Mac 银黑 / 复古奶油 HHKB / 樱花桌搭**), refined frosted nameplates, and a dark-glass Boss Report dialog.
- **Mechanical switch ASMR + Pomodoro white noise.** Choose **Mahjong / Crisp Blue Switch / Cat Paw Bubble** (**麻将音 / 清脆青轴 / 猫爪气泡**) keyboard sounds and **Cat Purr / Late-Night Rain** (**猫咪呼噜 / 深夜细雨**) focus ambience. Sound remains optional.
- **Meeting manners + monitor memory.** Smart Meeting Auto-DND detects **Zoom / Tencent Meeting / Feishu Meetings / Teams / OBS**; each monitor remembers its own pet position and scale.
- **Jump to the AI that needs you.** **⌥ / Alt + Shift + N** focuses the most urgent waiting/errored AI window. A **`?` stalled warning after three minutes** helps you spot a conversation that may need attention.
- **A clearer daily receipt.** A **30-day GitHub-style activity heatmap**, **daily estimated-spend trend chart**, and **daily spend budget alert**, plus **📋 one-click Copy Report PNG to Clipboard**. Costs remain estimates from local usage, not invoices.
- **Verified in-app auto-update.** One click downloads the new app, checks its **SHA-256**, replaces the installed copy, and restarts BossCat. The terminal installer above offers the same simple install/upgrade flow for macOS.

### v0.7.1 — Direct Settings and native quick toggles

- **Settings in one click, quick toggles in the menu bar.** Right-click any pet to open **Settings** directly. The **macOS Menu Bar / Windows System Tray menu** provides **Hover Fade-Through / Full Ghost Mode / Active AIs Only / One Pet per AI / Always on Top / Sound Effects / ☕ 25m Coffee Focus** with live native checkmarks, plus **Check for Updates…**.
- **Instant interaction restore.** Disabling Hover Fade-Through restores clicks immediately. Opening Settings, Report, or the update checker from the menu bar / tray also restores the pet window for interaction.

### v0.7.0 — A quieter desk, a livelier crew

- **Hover Fade-Through.** Enable it in **Settings → Layout**: hovering over pets fades them to about **18% opacity** and passes clicks through to the code or text underneath. The outer **⚙** and approval alerts stay solid and clickable. Hold **⌥ / Alt** to temporarily restore solid pets for dragging or interaction.
- **Coding-first desks + ⚡ one-click Hook setup.** ChatGPT and Doubao desktop chat apps are hidden by default; enable **Settings → AIs → Include chat apps** to bring them back. **Settings → Prefs → Connect more AIs** can automatically configure `~/.claude/settings.json` and `~/.codex/config.toml`, with automatic `.bosscat.bak` backups and a self-contained `~/.bosscat/hooks/codex-notify.*` helper for Codex.
- **Night-Owl Lamp + local token desk ornaments.** After **22:00 local time**, desks light a warm night-shift lamp. Local usage milestones unlock a **🌱 succulent sprout**, **🖥️ secondary mini monitor**, **⌨️ gold custom keycaps**, and **🐾 lucky cat figurine**; progress stays entirely on this computer.
- **Multi-Cat Crew Theater + spend milestone banter.** With multiple AIs side-by-side, completion and errors prompt playful teammate lines that name their peers. Crossing daily **estimated spend** milestones adds a little wallet-heartache banter; these estimates are not actual bills.
- **Public multi-platform releases.** Pushing a `v*` tag runs GitHub Actions to build and automatically publish **macOS Universal `.dmg` (Apple Silicon & Intel)**, **Windows `.exe` (NSIS)**, and **Linux `.AppImage` / `.deb`** installers on [GitHub Releases](https://github.com/langty-lty/bosscat/releases/latest).

<details>
<summary>v0.6.0 — More coffee, fewer interruptions</summary>

- **Keyboard rescue, anywhere.** Toggle mouse passthrough (**Ghost Mode**) with **⌥ + ⇧ + G** (macOS) / **Alt + Shift + G** (Windows); show/hide BossCat with **⌥ + ⇧ + B** (macOS) / **Alt + Shift + B** (Windows). Global shortcuts need no Accessibility permission and can be disabled in Settings. No more hunting for the tray icon to get your cats back.
- **A paw on your shoulder.** Optional native system notifications tell you when a background AI enters `waiting` (approval needed), hits `error`, or reaches `done` after a task lasting **at least 30 seconds**. Toggle them in Settings.
- **The crew checks in from the tray.** Optional live status shows **✋1** (waiting), **⚠1** (error), or **⚡2** (running) beside the macOS menu bar icon and in Windows/macOS tray tooltips. The status text disappears when everyone is idle; toggle it in Settings.
- **Keep an eye on the coffee budget.** An optional live quota HUD adds a thin progress line to character nameplates, with a reset countdown / estimated daily spend. A warning at **85% quota usage** helps you prepare for rate limits. Toggle the HUD in Settings.
- **A little more ghost, a quick turn around.** **Settings → Layout** now has a **30%–100% opacity** slider and **Flip** for horizontal character mirroring. Keep your companion faint beside the code; speech bubbles and terminal text stay upright and readable.
- **Boss coffee breaks + shareable cats.** Start a **25 / 45-minute** coffee focus timer; the whole crew reminds the boss to rest when time is up. Export/import custom PNG characters as **`.bosscat.json` skin packs**, with a strict **3 MB** limit and PNG-only image validation. Bring your own cat, then share it with a friend.
- **Desktop update prompts, one-click version checks.** Upgrading or rebuilding locally lights up a **✨ vX.Y.Z** desktop badge so you know the new build is live; when a newer GitHub release is found, an **↑ vX.Y.Z** pill appears on the desk, and the Settings header shows your build stamp plus **↻ Check updates** (auto-check can be toggled in Prefs).

</details>

## Connect your agents

Start BossCat and use Codex/Claude Code normally. The watcher polls every 1.2 seconds and ignores logs untouched for two minutes at startup. Codex approval/input requests raise a flag. T3/Gemini each use one estimated activity pet, celebrating after a brief pause and resting when quiet. ChatGPT and Doubao desktop chat apps are excluded unless you enable **Settings → AIs → Include chat apps**. For explicit approval/error/completion events, open **Settings → Prefs → Connect more AIs (Hooks)** and use **⚡ one-click auto-configuration** for Claude Code or Codex. Existing settings receive `.bosscat.bak` backups; manual snippets remain available with the **actual listening port**.

Default: `http://127.0.0.1:19283`. Set `BOSSCAT_PORT` before launch to choose another port. When occupied, BossCat picks a free loopback port; update hook settings/scripts from Connect.

### Claude Code

Use one-click auto-configuration in Connect to update `~/.claude/settings.json` with an automatic `.bosscat.bak` backup. For manual setup, merge this minimal example while preserving existing hooks. Connect supplies all supported events, including waiting/errors. The native [HTTP hook](https://code.claude.com/docs/en/hooks) setting `onFailure: "continue"` (Claude Code v2.1.295+) lets work continue with the companion closed.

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

Open **Settings → Prefs → Connect more AIs (Hooks)** and use **⚡ one-click auto-configuration** to update `~/.codex/config.toml` with an automatic `.bosscat.bak` backup. BossCat installs a self-contained `~/.bosscat/hooks/codex-notify.*` helper, so this setup needs no source checkout. **Copy Codex Notify** and the manual examples below remain available; replace their script-path placeholder with your absolute checkout path and use the **actual listening port**.

On Windows, add this top-level [notify setting](https://developers.openai.com/codex/config-advanced/#notifications) to `~/.codex/config.toml`, replacing the script path with your absolute checkout path:

```toml
notify = ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "C:/src/bosscat/scripts/codex-notify.ps1"]
```

For another port insert `"-Port", "19284"` after the script path.

On macOS/Linux, use the POSIX shell adapter instead, with your absolute checkout path:

```toml
notify = ["/bin/sh", "/absolute/path/bosscat/scripts/codex-notify.sh"]
```

For another port append `"--port", "19284"` (or `"-p", "19284"`) after the script path. The shell adapter requires `curl` and either `python3` (preferred) or `node`. Run its local HTTP/privacy check from the repository root (requires Python 3):

```sh
bash scripts/codex-notify.test.sh
```

Both adapters forward only type, thread ID, and cwd, silently ignoring parse errors, unavailable services, and timeouts. Notify supplies turn completion; the log watcher supplies ongoing activity.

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
| `GET /sessions` | Up to **16 urgency-prioritized candidate sessions** for frontend filtering/merging into at most **8 desks** |
| `GET /stats` | Today's aggregate counters |
| `POST /event` | Custom metadata event |
| `POST /hooks/claude` | Native Claude hook |
| `POST /hooks/codex` | Native Codex notify |

## Quick start

Install Node.js 22+ (24 recommended), Rust stable, and your platform's [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). In a checkout:

```sh
npm ci
npm run tauri dev
```

Browser-only UI preview: `npm run dev` (local AI monitoring requires the desktop app).

At rest, only your pets and tiny name/status pills remain. Hover for the outer-edge mini **⚙** button to open **Settings** directly (**Report** is available from the Settings header or tray menu), or right-click any pet to open **Settings** directly. Common quick toggles and **Check for Updates…** are available from the **macOS Menu Bar / Windows System Tray menu**, with live native checkmarks for toggles. Settings has four tabs: **Cast / Layout / AIs / Prefs** for characters/skin packs, sizing/docking/grid/opacity/flip/coffee focus/Hover Fade-Through, session filters/chat app visibility/slot appearances, and sound/language/pin/autostart/keyboard/ghost/shortcut/notification/tray/HUD/Hook setup controls. Sound starts muted. Open **Report → Sample preview** to see a full card before connecting agents.

### Windows GNU toolchain

MSVC is recommended for Windows installers. When using GNU from a checkout with non-ASCII characters in its path, set an ASCII build directory **before Cargo/Tauri commands** in that terminal:

```powershell
$env:CARGO_TARGET_DIR = "$env:LOCALAPPDATA\BossCat\target"
npm.cmd run tauri dev
```

Ensure MinGW's `gcc` and `dlltool` are on `PATH`. Use `npm.cmd` if PowerShell blocks `npm.ps1`. GNU may emit a non-fatal `.rsrc merge failure: multiple non-default manifests` warning; Windows release CI uses MSVC.

## What stays on your machine

Watchers scan existing local directories only: `~/.codex/sessions`, `~/.claude/projects`, `~/.t3`, `~/.gemini/antigravity`, `~/.dsh/sessions`, `~/.dsh/storages/session_projcache/sessions`, `~/.workbuddy`, `~/.cursor`, `~/.opencode`, `~/.local/share/opencode`, `~/.codeium/windsurf`, `~/.trae`, `~/.kiro`, `~/.kimi`, and `~/.qwen`.

| Platform | Additional watcher directories |
| --- | --- |
| Windows | `%APPDATA%/{Cursor,Windsurf,Trae,Kiro}/User/workspaceStorage`, `%APPDATA%/WorkBuddy`, `%LOCALAPPDATA%/WorkBuddy` |
| macOS | `~/Library/Application Support/{Cursor,Windsurf,Trae,Kiro}/User/workspaceStorage`, `~/Library/Application Support/WorkBuddy`, `~/Library/Logs/WorkBuddy` |

Codex/Claude activity watchers inspect bounded metadata heads/changed tails (4 KB / 16 KB), discard prompts/code/assistant text/tool arguments, and retain identity, state, tool name, project basename, and counters. Other activity watchers use file metadata only, including compressed DSH `.zstd` sessions. Historical token analytics separately extract allowlisted usage/model metadata from supported local logs; they do not retain conversation text. WorkBuddy/Cursor use session/log folders or workspace storage, plus WorkBuddy's macOS application-data/log roots. Activity scans skip names containing `cred`, `auth`, `secret`, or `token`, environment/key/certificate files, symlinks, and cache/build folders, bounded to ten levels and 8,192 entries per provider. Long/truncated records can be missed; use hooks for precise transitions. The local `bosscat.knownAgents` registry preserves per-AI and numbered-slot character choices and migrates older provider assignments; custom PNGs stay in local `bosscat.customCharacters` storage.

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

Adapter checks: Windows uses `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/codex-notify.test.ps1`; macOS/Linux use `bash scripts/codex-notify.test.sh`. Run `bash scripts/install-macos.test.sh` for deterministic, offline installer checks; it uses temporary app fixtures and never touches `/Applications` or the network.

CI checks the frontend/Rust library on Windows, macOS, and Ubuntu, plus the PowerShell adapter on Windows and the shell adapter on macOS/Linux. A `v*` tag builds Windows NSIS `.exe`, macOS Universal `.dmg`/app (Apple Silicon & Intel), and Linux `.deb`/`.AppImage` installers and **automatically publishes a public GitHub Release** (`releaseDraft: false`). Assets appear as each platform finishes; check all three jobs before announcing the release. Sync versions in both npm manifests, Cargo.toml/Cargo.lock, and tauri.conf.json before tagging. Manual workflow runs must specify an existing matching release tag. Signing/notarization requires maintainer certificates; see the first-launch notes above for unsigned downloads.

Bring a portrait, desk theme, adapter, or better cat joke. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and [the skin guide](docs/SKINS.md).

BossCat is licensed under [GNU GPL-3.0](LICENSE) (`GPL-3.0-only`), with original author attribution and trademark terms in [NOTICE](NOTICE). Redistributed derivatives must stay open-source under GPL-3.0 and preserve visible original author attribution: **langty-lty · QQ: 673102075**. Commercial distribution is allowed when it complies with the GPL; modified releases must be clearly identified.

Enjoying your cyber cats? Give [BossCat a ⭐ Star on GitHub](https://github.com/langty-lty/bosscat), or click **Star on GitHub** in Settings. It helps more cat bosses find the crew.

## Trademark & Compatibility Disclaimer / 商标与免责声明

BossCat performs local compatibility monitoring and status visualization only. All third-party AI tool, editor, and product names mentioned (such as Codex, Claude Code, Gemini, Cursor, Windsurf, ChatGPT, and DeepSeek) and their trademarks belong to their respective owners. These names are used solely to identify local compatibility monitoring. BossCat is an independent open-source project with no official affiliation, sponsorship, or endorsement from any third-party AI vendor. All built-in characters are original designs.

BossCat 仅进行本地兼容性监测与状态可视化。文中提及的所有第三方 AI 工具、编辑器及产品名称（如 Codex、Claude Code、Gemini、Cursor、Windsurf、ChatGPT、DeepSeek 等）及其商标均归各自权利人所有；这些名称仅用于说明本地兼容性监测对象。BossCat 是独立开源项目，与任何第三方 AI 厂商均无官方关联、赞助或背书关系。所有内置角色均为原创设计。

## Contact

- **Author QQ**: `673102075` (feedback, ideas, and fellow cat bosses welcome)
