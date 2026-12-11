<p align="center"><img src="docs/assets/banner.svg" alt="BossCat — 你负责喝咖啡，AI 猫负责敲代码" width="100%" /></p>

<p align="center">
  <img src="https://img.shields.io/badge/Tauri-v2-24c8db?style=flat-square" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-stable-dea584?style=flat-square" alt="Rust stable" />
  <img src="https://img.shields.io/badge/React-19-61dafb?style=flat-square" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square" alt="TypeScript strict" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-ffc875?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/100%25-Local-85f1ca?style=flat-square" alt="100% 本地" />
</p>
<p align="center"><a href="README.md">English</a> · <b>简体中文</b></p>

**KuroCat 是你敲键盘，猫跟着敲。BossCat 是 AI 干活，猫跟着忙。**

你已经当老板了。猫咪战队负责思考、敲代码、跑工具、举旗求审批，任务结束还会举杯庆祝。你负责喝咖啡。

BossCat 是一个透明、置顶的 AI 桌宠，陪你使用 Codex、Claude Code、Gemini、Cursor、T3 和自己的工具。不用注册，不要模型密钥，没有云端看板。让看不见的 AI 工作，变成看得见的猫爪。

## 认识你的猫咪战队

![BossCat 14 角色全家福](docs/assets/characters-showcase.png)

打开 **设置 → 形象与配色**，在两个紧凑分类中选择：**萌宠 / 梗（5）** — 加班猫、小龙虾、奶龙、豆包、赛博猫；**AI 娘图鉴（9）** — 鲸鱼娘（DeepSeek）、GPT 娘、Claude 娘、Gemini 娘、Grok 娘、GLM 娘、Qwen 娘、Kimi 娘、文心娘。14 个角色均支持七种状态动画、四套配色、高清缩放与老板战报。自动分配：Codex 默认奶龙、Claude 默认小龙虾、DSH/T3 默认鲸鱼娘、Gemini 默认 Gemini 娘、Cursor/WorkBuddy 默认加班猫。**已识别的 AI** 自动列出本机发现或曾经出现的工具，支持在线标记、分组角色选择、配色、忘记离线工具和手动添加 AI。每个 AI 的角色与配色都会保留在本机，下次识别自动恢复；陌生工具也有稳定的默认形象。

| 猫咪状态 | 桌面上正在发生什么 |
| --- | --- |
| `idle` 空闲 | 猫咪打盹，咖啡冒烟，键盘歇会儿 |
| `thinking` 思考 | 托腮琢磨，头顶冒出灵感点 |
| `coding` 编码 | 猫爪飞舞，RGB 闪烁，偶尔忙到冒烟 |
| `tool` 工具 | 终端扫描，显示当前工具名称 |
| `waiting` 等待 | 举旗求助：该老板出手了 |
| `error` 错误 | 冒烟、叉叉眼，以及熟悉的崩溃感 |
| `done` 完成 | 举起双爪和咖啡，这一轮搞定 |

- **多角色协作。** 同时最多四个会话，急事优先。14 个角色可自由混搭并排，每个角色都有四种毛色或配色；经典赛博猫保留六套平台装扮。[五分钟添加你的皮肤。](docs/SKINS.md)
- **零配置本地监听。** Codex、Claude Code 日志提供状态与计数元数据。T3、Gemini/Antigravity、DSH、WorkBuddy、Cursor、OpenCode、Windsurf、Trae、Kiro、Kimi、Qwen 按近期会话或日志写入显示**估算活动**，每个工具只显示一个活动角色。任意工具也可用 Hook 发送精确状态。
- **一键回到工作窗口。** 点击真实会话的名字或等待气泡，恢复并聚焦对应的 **Windows** 窗口。同名终端/标签页可能无法区分；macOS/Linux 暂未实现原生聚焦。
- **每日老板战报。** 生成 1200 × 630 中英双语 PNG，展示所选角色与配色、老板等级、时长、工具、Token、提醒和平台占比。真实数据、明确标注的样例都能看。
- **全自动陪伴。** 一个正在工作的 AI 对应一个角色，最多四个；没有会话时，一只安静的默认角色等你开工。狂敲、举旗、报错、撒花自动跟随 AI。18 秒录屏预览收在 **设置 → 高级** 和托盘中，停止后立即回到自动模式。
- **自由调节尺寸。** 左键拖动角色或桌面移动，右键打开紧凑设置。用 **Ctrl + 滚轮** 或尺寸滑块在 **50%–160%** 间高清缩放，另有小 75% / 中 100% / 大 130% 快捷档。尺寸会记住，关闭面板或收工清理后窗口自动缩回。
- **隐私留在本机。** 监听、统计、PNG 全部本地处理。无遥测、无账号、无 API Key、不上传。晒不晒战报，由你决定。

![BossCat 四边磁吸停靠](docs/assets/docking-modes.png)

拖近任意显示器工作区边缘即可自动吸附，也可在 **设置 → 停靠位置** 一键选择 **自由 / 贴底 / 贴顶 / 贴左 / 贴右**。14 个角色均保留七种实时状态：贴任务栏时保留完整工位，贴顶时趴着垂下小手，侧边则旋转探头、抓住屏幕边缘，审批气泡始终正向显示并可点击。左右停靠自动竖排，设置和战报始终向屏幕内侧展开；停靠位置保存在本机，选择“自由”即可向内脱离边缘。

## 快速开始

安装 Node.js 22+（推荐 24）、Rust stable 和对应平台的 [Tauri 环境](https://v2.tauri.app/start/prerequisites/)，在项目目录执行：

```sh
npm ci
npm run tauri dev
```

只用浏览器预览界面：`npm run dev`（本地 AI 监听需要桌面版）。

平时只显示角色和小小的名字 / 状态条。鼠标移上去仅展开 **⚙ 设置 / 📊 战报 / 📌 置顶**。尺寸、形象、配色、音效、中英切换、置顶和归位都在设置内。音效默认关闭；还没接入 AI？打开 **战报 → 样例预览**，先看看完整战报。

### Windows GNU 工具链

Windows 安装包建议用 MSVC。GNU 用户的项目路径含中文等非 ASCII 字符时，请在当前终端执行 Cargo/Tauri 命令**之前**设置纯英文编译目录：

```powershell
$env:CARGO_TARGET_DIR = "$env:LOCALAPPDATA\BossCat\target"
npm.cmd run tauri dev
```

确保 MinGW 的 `gcc`、`dlltool` 位于 `PATH`。PowerShell 禁止 `npm.ps1` 时用 `npm.cmd`。GNU 可能出现非致命的 `.rsrc merge failure: multiple non-default manifests` 提示；Windows 发布 CI 使用 MSVC。

## 接入你的 AI

启动 BossCat，照常使用 Codex、Claude Code；监听每 1.2 秒扫描一次，启动时不会唤醒超过两分钟没写入的旧日志。Codex 的审批 / 输入请求会自动举旗。T3/Gemini 各保留一个估算活动角色，短暂停顿庆祝、安静后休息。需要明确的审批、错误、完成信号时，打开 **设置 → 高级 → 连接更多 AI (Hooks)**，复制带有**实际监听端口**的配置。

默认地址 `http://127.0.0.1:19283`。启动前设置 `BOSSCAT_PORT` 可指定端口；端口占用时自动选择空闲回环端口，请按 Connect 面板更新 Hook 与脚本。

### Claude Code

把最小示例合并进 `~/.claude/settings.json`，保留已有 Hook。完整的等待、错误等事件配置可从 Connect 复制。[原生 HTTP Hook](https://code.claude.com/docs/en/hooks) 的 `onFailure: "continue"` 需要 Claude Code v2.1.295+，关闭桌宠也不打断工作。

```json
{
  "hooks": {
    "PreToolUse": [{ "hooks": [{ "type": "http", "url": "http://127.0.0.1:19283/hooks/claude", "timeout": 2, "onFailure": "continue" }] }],
    "Stop": [{ "hooks": [{ "type": "http", "url": "http://127.0.0.1:19283/hooks/claude", "timeout": 2, "onFailure": "continue" }] }]
  }
}
```

Hook 只观察状态，不替你批准或拒绝工具。原生请求可能含私密内容，接收适配器会丢弃这些内容，只保留元数据。

### Codex

Windows 用户在 `~/.codex/config.toml` 顶层加入 [notify 设置](https://developers.openai.com/codex/config-advanced/#notifications)，将脚本路径替换成自己的项目绝对路径：

```toml
notify = ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "C:/src/bosscat/scripts/codex-notify.ps1"]
```

端口不同时，在路径后插入 `"-Port", "19284"`。适配器只转发事件类型、线程 ID、cwd，连接失败不打断 AI。Notify 提供轮次完成信号，日志监听提供持续活动。脚本需要 PowerShell；macOS/Linux 可以用监听或自行发送事件。

### Cursor、自定义 Agent、构建工具

PowerShell：

```powershell
Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:19283/event' -ContentType 'application/json' -Body '{"id":"my-build","provider":"custom","state":"waiting","name":"Build","detail":"Review requested","tokensDelta":12,"linesDelta":3,"toolCallDelta":1}'
```

curl（POSIX shell；Windows 使用 `curl.exe` 并按终端处理引号）：

```sh
curl -X POST http://127.0.0.1:19283/event \
  -H 'Content-Type: application/json' \
  -d '{"id":"my-build","provider":"custom","state":"coding","toolName":"Build","toolCallDelta":1}'
```

必填 `id`、`provider`、`state`。平台名不限，自动规范为小写 `[a-z0-9_-]`，最多 32 字符，规范后为空才回退 `custom`；状态见上表。可直接使用 `dsh`、`workbuddy`、`my-agent` 等独立键；使用 `provider: "custom"` 时，具体的 `name` 也会区分角色记忆。可选 `name`、`project`、`detail`、`toolName`、`waitingMessage`、`windowHint`、`intensity`（0–1）及非负增量 `tokensDelta`、`linesDelta`、`toolCallDelta`。请发送简短状态，不要发送密钥或代码。

| 本机回环接口 | 用途 |
| --- | --- |
| `GET /health` | 监听健康状态、显示会话数量 |
| `GET /sessions` | 最多四个按紧急程度排序的会话 |
| `GET /stats` | 今日汇总计数 |
| `POST /event` | 自定义元数据事件 |
| `POST /hooks/claude` | Claude 原生 Hook |
| `POST /hooks/codex` | Codex 原生 Notify |

## 晒一张今日战报

打开 **Report**，选语言、角色、配色、数据来源，点击 **Save PNG** 或 **Copy PNG**。战报默认跟随当前角色，可在面板内另选形象。桌面优先存到下载目录，失败时尝试桌面、应用本地数据目录，提示里会显示完整路径。浏览器直接下载。剪贴板不可用时，保存文件再分享。不会自动上传。

![中文老板战报样例](docs/assets/report-zh-CN.png)

[查看英文样例。](docs/assets/report-en.png)

累计 AI 活跃时长达到 0 / 30 分钟 / 2 / 4 / 6 小时，解锁：**摸鱼实习生 → 猫咪项目经理 → 首席咖啡官 → 键盘王国大老板 → 终极甩手掌柜**。并行 AI 时长会累加。“估算省时”等于累计活跃时长，咖啡按每 20 分钟一杯趣味换算，均不代表测量过的人工生产力。Token 是观测计数，不是账单；代码行数需要 Hook 显式发送增量。样例卡有醒目标识。

仅当天汇总快照存于应用本地数据目录的 `daily-stats.json`。启动日志只作基线，不重复计入历史。Windows 按本地日期，其他平台目前用 UTC。没有新证据时，活跃状态 35 秒后回到空闲，完成后庆祝 12 秒。还有 AI 工作时，空闲超过 45 秒的角色自动离开；全部空闲超过 90 秒后清理，回到一只默认休息角色。其他过期会话十分钟后移除。

## 什么会留在本机

只扫描实际存在的目录：`~/.codex/sessions`、`~/.claude/projects`、`~/.t3`、`~/.gemini/antigravity`、`~/.dsh/sessions`、`~/.workbuddy`、`~/.cursor`、`~/.opencode`、`~/.local/share/opencode`、`~/.codeium/windsurf`、`~/.trae`、`~/.kiro`、`~/.kimi`、`~/.qwen`。Windows 还检查 `%APPDATA%/WorkBuddy`、`%LOCALAPPDATA%/WorkBuddy`、`%APPDATA%/Cursor/User/workspaceStorage`。Codex/Claude 读取有上限的元数据头部/变动尾部（4 KB / 16 KB），丢弃提示词、代码、助手正文、工具参数，只保留会话标识、状态、工具名、项目目录名和计数。其他监听只看文件元数据，包括 DSH 的 `.zstd` 压缩会话；WorkBuddy/Cursor 仅采用会话、日志目录或工作区存储的活动。跳过名称含 `cred`、`auth`、`secret`、`token` 的路径、环境变量/证书/私钥文件、符号链接、缓存和构建目录，每个平台最多十层、8,192 项。超长或截断记录可能漏读，精确状态推荐 Hook。角色与配色保存在本机 `bosscat.knownAgents` 注册表，并自动迁移旧的平台角色设置。

服务**仅绑定本机回环地址**，拒绝浏览器来源和跨主机请求，请求体上限 64 KB，读写超时两秒。不对本机客户端认证：其他本机进程可以查询元数据、发送事件。不记录请求正文。PNG 只含汇总统计、日期、毛色、等级，不含项目名与会话正文。README 徽章图片与离线应用无关。

## 构建、测试、一起养猫

```sh
npm test
npm run build
cd src-tauri
cargo fmt --check
cargo test --locked --lib
cargo build --release --locked
```

普通 Cargo 命令用于检查编译。要生成内嵌前端资源的独立程序，请回到项目根目录执行 `npm run tauri build -- --no-bundle -- --locked`；去掉 `--no-bundle` 可构建平台安装包。Tauri CLI 自动启用生产 `tauri/custom-protocol` feature，`npm run tauri dev` 则保留开发服务器。

Windows 适配器自检：`powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/codex-notify.test.ps1`。

CI 在 Windows、Ubuntu 检查前端和 Rust 库。`v*` 标签触发 Windows NSIS、macOS 通用 DMG/app、Linux DEB/AppImage 构建，上传至 **GitHub Release 草稿**。打标签前同步两个 npm 清单、Cargo.toml/Cargo.lock、tauri.conf.json 的版本。签名与公证需要维护者证书；未签名下载可能触发系统提示。

欢迎贡献毛色、装扮、适配器或更好笑的猫梗。从 [CONTRIBUTING.md](CONTRIBUTING.md) 和[皮肤指南](docs/SKINS.md) 开始。[MIT 协议](LICENSE)。
