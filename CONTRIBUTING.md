# Help the cats ship

Small, focused pull requests are welcome: a palette, state, local adapter, accessibility fix, or reproducible bug. For a larger change, open an issue describing the problem and a small solution first.

Install Node.js 22+ (24 recommended), Rust stable, and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). Run `npm ci`, then `npm run tauri dev`; use `npm run dev` for browser Demo. Windows GNU users need an ASCII `CARGO_TARGET_DIR`; see the [README](README.md#windows-gnu-toolchain).

To try the latest macOS release without a build environment / macOS 无需开发环境，一行安装或升级最新发布版：

```sh
curl -fsSL https://raw.githubusercontent.com/langty-lty/bosscat/main/scripts/install-macos.sh | bash
```

The installer verifies the GitHub asset SHA-256 when available, installs to `/Applications` or `~/Applications`, clears quarantine, and launches the app. A missing digest produces a warning. The [Homebrew Cask](packaging/homebrew/bosscat.rb) targets v0.8.0; see the [English](README.md) / [中文说明](README.zh-CN.md) for local-tap setup and the conditional `brew tap langty-lty/bosscat && brew install --cask bosscat` shortcut. Modern Homebrew requires Casks to belong to a tap; older versions may accept `brew install --cask ./packaging/homebrew/bosscat.rb` directly.

v0.8.0 behavior to preserve and review / 本版本重点验收：

| Area | English / 简体中文 |
| --- | --- |
| Desk art | 3D mechanical keyboard, dynamic AI-emblem laptop, Cyber Neon / Mac Silver & Black / Retro Cream HHKB / Sakura Desk themes, frosted nameplates and dark-glass report. / 3D 机械键盘、动态 AI 徽标笔记本、赛博霓虹 / Mac 银黑 / 复古奶油 HHKB / 樱花桌搭、磨砂名字牌与暗色玻璃战报。 |
| Sound & focus | Mahjong / Crisp Blue Switch / Cat Paw Bubble ASMR; Cat Purr / Late-Night Rain Pomodoro ambience. / 麻将音 / 清脆青轴 / 猫爪气泡轴体音效，猫咪呼噜 / 深夜细雨番茄钟白噪音。 |
| Presence & monitors | Smart Meeting Auto-DND for Zoom / Tencent Meeting / Feishu Meetings / Teams / OBS; per-monitor position and scale memory. / Zoom / 腾讯会议 / 飞书会议 / Teams / OBS 智能会议勿扰，各显示器独立记忆位置与缩放。 |
| Attention | `⌥ / Alt + Shift + N` focuses the most urgent waiting/errored AI; `?` marks a three-minute stall. / 快捷键直达最紧急待审批或报错 AI，停滞三分钟显示问号提醒。 |
| Report & budget | 30-day GitHub-style heatmap, daily estimated-spend trend, daily budget alert and 📋 PNG clipboard copy. / 30 天 GitHub 风格活动热力图、每日估算花费趋势与预算提醒、一键复制战报 PNG。 |
| Updates | In-app one-click SHA-256-verified download, replacement and restart. / 应用内一键下载、SHA-256 校验、替换与重启。 |

Before a pull request:

```sh
npm test
npm run build
bash scripts/install-macos.test.sh
cd src-tauri
cargo fmt --check
cargo test --locked --lib
```

From the repository root, check the Codex notify adapter for your platform: `bash scripts/codex-notify.test.sh` on macOS/Linux (requires Python 3), or `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/codex-notify.test.ps1` on Windows. These checks exercise local HTTP delivery, port overrides, and metadata-only forwarding without real conversation content.

`bash scripts/install-macos.test.sh` uses a real temporary app archive and SHA-256, synthetic release JSON, and stubbed macOS commands. It checks installation/upgrades, checksum and URL rejection, malformed metadata, safe extraction, failure rollback and cleanup, without GitHub access or writes to `/Applications`. The Bash installer itself needs neither Python nor `jq`. For deterministic fixtures, set `BOSSCAT_RELEASE_JSON_FILE`, `BOSSCAT_ARCHIVE_FILE`, `BOSSCAT_INSTALL_DIR` and `BOSSCAT_NO_OPEN=1`; overrides do not disable URL, digest or archive validation. / 安装器自检全程离线，测试覆盖正常安装、恶意输入拒绝、失败回滚与临时文件清理；这些环境变量仅替换输入与目标路径，不跳过安全校验。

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
| macOS installer/Cask | `scripts/install-macos.sh`, `scripts/install-macos.test.sh`, `packaging/homebrew/bosscat.rb` |
| Session priority/daily counters | `src-tauri/src/state.rs` |
| Layout/session filters/slot appearance | `src/preferences.ts`, `src/hooks/liveCats.ts`, `src/components/SettingsPanel.tsx` |
| Custom PNG characters | `src/cat/customCharacters.ts` |
| Historical token/cache/cost analytics | `src-tauri/src/usage.rs`, `src/components/BossReportModal.tsx` |
| Validated PNG export | `src-tauri/src/report.rs` |

Keep monitoring local, retain metadata only, make estimates explicit. No cloud dependency, telemetry, or model API is needed. Contributions use [GNU GPL-3.0](LICENSE) (`GPL-3.0-only`), including the original author attribution and trademark terms in [NOTICE](NOTICE). Redistributed derivatives must stay open-source under GPL-3.0 and retain the original author credit: **langty-lty · QQ: 673102075**. Clearly identify modified versions; GPL-compliant commercial distribution is allowed.

If BossCat makes your day, give [the repository a ⭐ Star](https://github.com/langty-lty/bosscat), or use **Star on GitHub** in Settings. Author QQ: **673102075**.

For releases, keep these five manifests at the same BossCat version (currently **0.8.0**):

- `package.json`: top-level `version`.
- `package-lock.json`: top-level `version` and `packages[""].version`; preserve third-party lock records.
- `src-tauri/Cargo.toml`: `[package].version`.
- `src-tauri/Cargo.lock`: only the `name = "bosscat"` package's `version`; preserve third-party lock records so `--locked` works.
- `src-tauri/tauri.conf.json`: top-level `version`.

Before tagging, run all checks above, `git diff --check`, `cargo metadata --offline --locked --no-deps` from `src-tauri`, and `npm run tauri build -- --no-bundle -- --locked` from the repository root. Tauri CLI embeds the production frontend; plain Cargo builds do not enable that feature by default. Update both READMEs with the release's user-facing behavior and confirm that the download buttons and `docs/assets/demo-preview.gif` are present.

Push a matching `v*` tag (for example, `v0.8.0`) only when the tagged commit is ready to publish. `.github/workflows/release.yml` uses `releaseDraft: false` and `prerelease: false`: GitHub Actions **automatically publishes a public Release**, with no draft review step. The matrix builds Windows NSIS `.exe`, macOS Universal `.dmg`/app for Apple Silicon and Intel, and Linux `.deb`/`.AppImage`. Each successful platform uploads its own assets, so a public release may appear before all installers finish. Confirm all three jobs and download assets before announcing it. To rerun manually, use **Actions → Release → Run workflow** and supply the existing matching tag in `tag`; the workflow checks out that tag and rejects a tag/app-version mismatch.

For macOS distribution, confirm `BossCat_universal.app.tar.gz` and `BossCat_0.8.0_universal.dmg` are attached to the release; compare the archive SHA-256 with its GitHub asset `digest` when present. Keep the Cask version/DMG URL synchronized. The checked-in Cask currently uses `sha256 :no_check` because the v0.8.0 artifact has not been built here: replace it with the actual published DMG checksum before distributing a tap. The public `brew tap langty-lty/bosscat` command resolves a **separate** `langty-lty/homebrew-bosscat` repository, which must publish this formula as `Casks/bosscat.rb`; `packaging/homebrew/` in this source repository is not automatically discoverable by Homebrew. / 发布时核对通用 app 压缩包与 DMG、填入真实 DMG 校验和，并将 Cask 发布到独立 tap 的约定目录；不能把源码仓库内有配方文件当作公开 tap 已可用。

Keep the unsigned first-launch guidance in the bilingual release body and READMEs: on macOS, move BossCat into Applications and run `xattr -cr /Applications/BossCat.app` if Gatekeeper blocks it; on Windows SmartScreen, choose **More info → Run anyway**. Configure signing certificates as GitHub secrets for signed distributions; never commit certificates.
