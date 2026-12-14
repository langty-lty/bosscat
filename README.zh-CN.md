<p align="center"><img src="docs/assets/banner.svg" alt="BossCat — 你负责喝咖啡，AI 猫负责敲代码" width="100%" /></p>

<p align="center">
  <a href="https://github.com/langty-lty/bosscat/stargazers"><img src="https://img.shields.io/github/stars/langty-lty/bosscat?style=flat-square&amp;logo=github&amp;color=f59e0b" alt="GitHub Stars" /></a>
  <a href="https://github.com/langty-lty/bosscat/releases/latest"><img src="https://img.shields.io/github/v/release/langty-lty/bosscat?style=flat-square&amp;logo=github&amp;color=85f1ca" alt="最新版本" /></a>
  <a href="https://langty-lty.github.io/bosscat/"><img src="https://img.shields.io/badge/Website-bosscat-63ddff?style=flat-square" alt="官方宣传页" /></a>
  <img src="https://img.shields.io/badge/Tauri-v2-24c8db?style=flat-square" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-stable-dea584?style=flat-square" alt="Rust stable" />
  <img src="https://img.shields.io/badge/React-19-61dafb?style=flat-square" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square" alt="TypeScript strict" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-ffc875?style=flat-square" alt="GPL-3.0 License" /></a>
  <img src="https://img.shields.io/badge/100%25-Local-85f1ca?style=flat-square" alt="100% 本地" />
  <img src="https://img.shields.io/badge/QQ-673102075-12b7f5?style=flat-square" alt="作者 QQ 673102075" />
</p>
<p align="center"><a href="README.md">English</a> · <b>简体中文</b> · <a href="https://langty-lty.github.io/bosscat/">官方宣传页</a></p>

<p align="center"><b>KuroCat 是你敲键盘，猫跟着敲。BossCat 是 AI 干活，猫跟着忙。</b></p>

<p align="center">
  BossCat 是一个透明、置顶的本地 AI 桌宠，仅对 Codex、Claude Code、Gemini、Cursor、T3 和自己的工具进行本地兼容性监测与状态可视化。<br />
  不用注册，不要模型密钥，没有云端看板，零云端上传。让看不见的 AI 工作，变成看得见的猫爪。
</p>

<p align="center"><img src="docs/assets/demo-preview.gif" alt="BossCat 桌面实机动态预览" width="100%" /></p>

<p align="center"><b>一键下载 · 无需配置开发环境</b></p>
<p align="center">
  <a href="https://github.com/langty-lty/bosscat/releases/latest"><img src="https://img.shields.io/badge/macOS-Universal_.dmg-111111?style=for-the-badge&logo=apple&logoColor=white" alt="下载 macOS 通用 .dmg：支持 Apple Silicon 与 Intel" /></a>
  <a href="https://github.com/langty-lty/bosscat/releases/latest"><img src="https://img.shields.io/badge/Windows-.exe-0078d4?style=for-the-badge" alt="下载 Windows .exe：NSIS 安装程序" /></a>
  <a href="https://github.com/langty-lty/bosscat/releases/latest"><img src="https://img.shields.io/badge/Linux-.AppImage_%2F_.deb-fcc624?style=for-the-badge&logo=linux&logoColor=black" alt="下载 Linux .AppImage 或 .deb" /></a>
</p>

**macOS 终端一行安装 / 升级**（Apple Silicon + Intel 通用）：

```sh
curl -fsSL https://raw.githubusercontent.com/langty-lty/bosscat/main/scripts/install-macos.sh | bash
```

自动从 GitHub Releases 下载最新 `BossCat_universal.app.tar.gz`，在 GitHub 提供 `digest` 时校验 SHA-256，安装到 `/Applications`（不可写时使用 `~/Applications`），执行 `xattr -cr` 清除隔离属性并启动 BossCat。再次执行即可升级；校验失败不会改动已安装应用。发布产物没有摘要时会明确警告。无需开发环境、Python 或 `jq`。安装器与应用内更新检查会访问 GitHub，AI 活动监听仍只在本机进行。

<details>
<summary>Homebrew Cask：源码仓库安装或公开 tap</summary>

Cask 位于 [packaging/homebrew/bosscat.rb](packaging/homebrew/bosscat.rb)。在源码仓库根目录，支持本地 Cask 的 Homebrew 版本可执行：

```sh
brew install --cask ./packaging/homebrew/bosscat.rb
```

当前 Homebrew 要求 Cask 属于 tap，可先创建一次本地 tap 再安装：

```sh
brew tap-new --no-git local/bosscat
mkdir -p "$(brew --repository local/bosscat)/Casks"
cp packaging/homebrew/bosscat.rb "$(brew --repository local/bosscat)/Casks/bosscat.rb"
brew install --cask local/bosscat/bosscat
```

维护者将 `Casks/bosscat.rb` 发布到独立的 `langty-lty/homebrew-bosscat` tap 仓库后，即可使用公开快捷命令：

```sh
brew tap langty-lty/bosscat && brew install --cask bosscat
```

Cask 指向 **v0.9.14**，安装后自动清除隔离属性。发布准备阶段 DMG 校验和暂为 `:no_check`；维护者必须在分发 tap 前填入正式 DMG 的 SHA-256。通过 Cask 升级时，先更新 tap 中的配方，再执行 `brew upgrade --cask bosscat`。

</details>

<details>
<summary>macOS / Windows 首次打开提示（未签名安装包）</summary>

**macOS 首次启动（未签名版本）：** 将 BossCat 拖入“应用程序”，若被 Gatekeeper 拦截，执行：

```sh
xattr -cr /Applications/BossCat.app
```

Windows SmartScreen 提示：点击 **更多信息 → 仍要运行**。

</details>

## 为什么选择 BossCat？

| 核心亮点 | 你能得到什么 |
| --- | --- |
| **多 Agent 实时同屏工位** | 零配置监测 Claude Code、Codex、Cursor、Gemini、T3、Windsurf 等本地活动，部分工具按日志估算；最多 **8 个工位**、**13 位内置原创角色：4 位萌宠 + 9 位原创萌娘**与 **4 套桌宠建模画风**，支持自定义 PNG 皮肤包。 |
| **审批有提醒，代码点得到** | 待审批举旗，可选系统通知；点审批气泡直达对应窗口。Windows/macOS 支持 **60 Hz** 智能区域穿透，另有 **18% 不透明度**悬停穿透与全局快捷键一键隐身。 |
| **每日老板战报与本地 Token 账单** | 导出 **1200 × 630** 中英双语战报 PNG，查看本机**当日 / 7 天 / 30 天**的 Token、缓存命中率与估算花费。 |
| **100% 本地隐私** | 只取本机元数据与回环事件，不保留对话正文、不碰密钥；无账号、无遥测、无上传。 |

## 认识你的猫咪战队

你已经当老板了。猫咪战队负责思考、敲代码、跑工具、举旗求审批，任务结束还会举杯庆祝。你负责喝咖啡。

![BossCat 角色全家福](docs/assets/characters-showcase.png)

打开 **设置 → 形象**，在两个内置分类中选择：**萌宠 / 梗（4）** — 加班猫、小龙虾、豆奶、赛博猫；**萌娘图鉴（9）** — 鲸鱼娘、银龙娘、学者娘、星猫娘、哥特娘、墨狼娘、青云娘、月光娘、竹墨娘。13 个原创角色均支持七种状态动画、四套原色建模画风、高清缩放与老板战报。本地兼容性监测的自动分配：Codex 默认银龙娘、Claude Code 默认小龙虾、DSH/DeepSeek 默认鲸鱼娘、Gemini 默认星猫娘、Cursor/WorkBuddy 默认加班猫。**设置 → AI → 已识别的 AI** 自动列出本机发现或曾经出现的工具，支持在线标记、分组角色选择、隐藏 / 恢复、忘记离线工具和手动添加 AI。每个 AI 的角色选择都会保留在本机，下次识别自动恢复；陌生工具也有稳定的默认形象。

**4 套桌宠建模画风。** 全部 **13 位内置原创角色：4 位萌宠 + 9 位原创萌娘**均提供四套内置画风，共 **52 张 Retina 立绘（13 × 4）**，采用 **576 × 544 正面角色立绘，坐在 BossCat 实时交互矢量工位后方**：

| 建模画风 | 视觉风格 |
| --- | --- |
| **原画立绘（Gacha Chibi）** | 色彩饱满、细节丰富的日系二头身 Q 版插画。 |
| **赛璐璐贴纸（Cel Sticker）** | 清晰利落的 Live2D 风格赛璐璐上色，配白色贴纸描边。 |
| **3D 手办（3D Figurine）** | Pop-Mart / Nendoroid 风格的缎面 PVC 盲盒手办渲染。 |
| **高精像素（HD Pixel）** | 清晰精致的日系动画像素画桌宠精灵。 |

你家橘猫也该有个工位。**设置 → 形象 → 自定义 → 导入 PNG 角色**，最多保存 **8 个自定义 PNG 角色**。上传待机图，以及可选的敲键盘、敲键盘备用、提醒图；四态图片保持比例，自动缩小至 **256 × 256** 范围内。自定义形象可以上桌、分配给不同槽位，也能加入战报合影，图片只存在本机。

| 猫咪状态 | 桌面上正在发生什么 |
| --- | --- |
| `idle` 空闲 | 猫咪打盹，咖啡冒烟，键盘歇会儿 |
| `thinking` 思考 | 托腮琢磨，头顶冒出灵感点 |
| `coding` 编码 | 猫爪飞舞，RGB 闪烁，偶尔忙到冒烟 |
| `tool` 工具 | 终端扫描，显示当前工具名称 |
| `waiting` 等待 | 举旗求助：该老板出手了 |
| `error` 错误 | 冒烟、叉叉眼，以及熟悉的崩溃感 |
| `done` 完成 | 举起双爪和咖啡，这一轮搞定 |

- **最多八只小工位。** 在 **设置 → 布局** 选择最多显示 **4 / 6 / 8** 只，以及 **单排 / 多排**。多排为横向双排网格；贴左 / 贴右时变为双竖列，战队高度约减半。内置角色与自定义形象可自由混搭，另有四套桌面外设主题可选。[五分钟添加你的皮肤。](docs/SKINS.md)
- **最忙的猫先上桌。** **设置 → AI → 同类只显示 1 只** 会合并同一 AI 的并发对话，优先展示待审批，其次报错、编码 / 跑工具、思考中的会话。**仅显示干活中** 自动隐藏后台空闲待命应用，只让思考、编码、跑工具、待审批、报错或刚完成的会话上桌。关闭合并后，同类并发会话稳定编号为 `Codex 1`、`Codex 2`…，**1–8 号槽位**各自记住角色选择，重启也保留。
- **零配置本地监听。** Codex、Claude Code 日志提供状态与计数元数据。T3、Gemini/Antigravity、DSH、WorkBuddy、Cursor、OpenCode、Windsurf、Trae、Kiro、Kimi、Qwen 按近期会话或日志写入显示**估算活动**，每个工具只显示一个活动角色。任意工具也可用 Hook 发送精确状态。
- **Windows / macOS 原生陪伴。** 识别后台、最小化的工作窗口，macOS 也能发现其他空间中的窗口；点击真实会话名字或审批气泡，一键恢复并聚焦。开机自启分别采用 Windows 注册表 / macOS LaunchAgent，macOS 还支持全屏应用上方的辅助浮窗。同名终端 / 标签页可能无法区分；Linux 暂未实现原生聚焦。macOS 的窗口激活或跟随键盘节奏功能可能请求可选的**辅助功能 / 输入监控**权限，可在**系统设置 → 隐私与安全性**中开启；本地日志监听、Hook 和上述全局快捷键不依赖这些权限。
- **每日老板战报 + 本地 Token 分析。** 导出 **1200 × 630** 中英双语 PNG，带多角色战队合影、老板等级、时长、工具、Token、提醒和平台占比；同一个弹窗还能查看本机**当日 / 7 天 / 30 天**的 Token 用量、缓存命中率、模型 / 平台排行与估算费用。真实数据、明确标注的样例都能看。
- **全自动陪伴。** 最多八只角色跟随 AI 活动，可按需合并与过滤；没有可见会话时，一只安静的默认角色等你开工。狂敲、举旗、报错、撒花自动跟随 AI。空闲时还可跟随你的键盘节奏敲击：只统计按键节奏，绝不记录输入内容。
- **自由调节尺寸。** 左键拖动角色或桌面移动，**5 px 防误拖阈值**减少误触。右键任意角色直接打开**设置**，也可点击最外沿的小 **⚙** 按钮。用 **Ctrl / ⌘ + 滚轮** 或尺寸滑块在 **35%–160%** 间高清缩放，快捷档有迷你 55% / 小 75% / 中 100% / 大 130%。尺寸会记住，关闭面板或收工清理后窗口自动缩回。
- **小猫也懂分寸。** Windows 与 macOS 均以约 **60 Hz** 进行区域级智能鼠标穿透检测，空白处点击直达底层窗口；**设置 → 设置 → 鼠标穿透（Ghost Mode）** 则让整个窗口穿透，可从系统托盘 / 菜单栏恢复，或在启用全局快捷键后按 **⌥ + ⇧ + G**（macOS）/ **Alt + Shift + G**（Windows）恢复。双击摸摸头、弹出吐槽气泡，铭牌带**项目目录名徽标**，待审批与报错另有醒目高亮。
- **隐私留在本机。** 监听、统计、PNG 全部本地处理。无遥测、无账号、无 API Key、不上传。晒不晒战报，由你决定。

![BossCat 四边磁吸停靠](docs/assets/docking-modes.png)

拖近任意显示器工作区边缘即可自动吸附，也可在 **设置 → 布局 → 停靠位置** 一键选择 **自由 / 贴底 / 贴顶 / 贴左 / 贴右**。13 个内置原创角色均保留七种实时状态：贴任务栏时保留完整工位，贴顶时趴着垂下小手，侧边则旋转探头、抓住屏幕边缘，审批气泡始终正向显示并可点击。左右停靠在单排模式下为单竖列，多排模式下为双竖列，设置和战报始终向屏幕内侧展开；停靠位置保存在本机，选择“自由”即可向内脱离边缘。

## 晒一张今日战报

打开 **战报 → 战报卡片**，选语言、角色和数据来源，点击 **保存 PNG** 或 **复制 PNG**。战报默认跟随当前角色，并带最多四位工位伙伴的合影，支持自定义 PNG。桌面优先存到下载目录，失败时尝试桌面、应用本地数据目录，提示里会显示完整路径。浏览器直接下载。剪贴板不可用时，保存文件再分享。不会自动上传。

**Token 账单**标签读取 Codex、Claude Code、Gemini 的本地日志（含 Antigravity 与 T3 托管会话），按**当日 / 7 天 / 30 天**展示输入 / 输出 Token、缓存 Token、缓存命中率、请求数、平台 / 模型排行及**估算美元费用**；DSH / ChatGPT 等桌面伴侣仅统计活跃时长。费用按内置模型系列价格估算，不是实际账单，未知模型标记为**未定价**。Token 与费用跟随所选范围，活跃时长和工具调用仍只统计今日；下文的每日快照与这套历史用量扫描分别处理。

![中文老板战报样例](docs/assets/report-zh-CN.png)

[查看英文样例。](docs/assets/report-en.png)

累计 AI 活跃时长达到 0 / 30 分钟 / 2 / 4 / 6 小时，解锁：**摸鱼实习生 → 猫咪项目经理 → 首席咖啡官 → 键盘王国大老板 → 终极甩手掌柜**。并行 AI 时长会累加。“估算省时”等于累计活跃时长，咖啡按每 20 分钟一杯趣味换算，均不代表测量过的人工生产力。Token 是观测计数，不是账单；代码行数需要 Hook 显式发送增量。样例卡有醒目标识。

仅当天汇总快照存于应用本地数据目录的 `daily-stats.json`。启动日志只作基线，不重复计入历史。Windows、macOS 和 Linux 均按本地日期统计；用量范围从本地午夜起算，跨夏令时切换也按日历日处理。没有新证据时，活跃状态 35 秒后回到空闲，完成后庆祝 12 秒。还有 AI 工作时，空闲超过 45 秒的角色自动离开；全部空闲超过 90 秒后清理，回到一只默认休息角色。其他过期会话十分钟后移除。

## 版本更新亮点

### v0.9.14 — 52 张 Retina 立绘、Metal 硬件 60 FPS 骨骼动效与 3D 斜置桌搭

- **Metal 硬件加速 60 FPS 渲染管线与更精准的状态收敛。** 贴图首次加载一次预烘焙 2× Retina 高清缓存，实时帧走 Metal 硬件采样、三角形紧致子矩形绘制与待机姿态离屏单次直贴，配合**活跃锁 60 FPS / 静息 25 FPS** 智能调度与原生穿透静止唤醒消减，`WebKit.GPU` 冲刷耗时下降 **98%**；用户主动中断的 Codex 轮次安静回到空闲，不再误报错误。

- **13 位原创角色 × 4 套建模画风，共 52 张原色立绘。** 4 位萌宠（加班猫、小龙虾、豆奶、赛博猫）和 9 位原创萌娘均可切换原画立绘、赛璐璐贴纸、3D 手办和高精像素。在设置中分开选画风和角色。形象、已识别的 AI 和老板战报卡片都已移除调色圆点，完整保留原画色彩。
- **58 个三角形驱动手臂，搭配 32 张手绘手掌、爪子和虾钳贴图（8 种手部原型 × 4 套画风）。** 52 组立绘都按画风和角色对齐肩臂与袖口。左右臂交替抬落，桌面边界裁切前景手部，Q 版脸部保持原形。小龙虾会开合双钳。伙伴们还会用中英文互相吐槽。
- **65% 配列机械键盘居中，整块键盘一览无余。** 带 AI 徽标的 3D 笔记本斜放在桌面右前角，屏幕朝向左后方的角色。四套桌面外设主题可选赛博霓虹、Mac 银黑、复古奶油 HHKB 和樱花桌搭。

### v0.8.0 — 桌搭、专注与战报全面升级

- **3D 机械键盘与动态 AI 徽标笔记本。** 四套桌搭主题：**赛博霓虹 / Mac 银黑 / 复古奶油 HHKB / 樱花桌搭**，配上更精致的磨砂名字牌与暗色玻璃质感老板战报弹窗。
- **机械轴体 ASMR 与番茄钟白噪音。** 键盘音效可选 **麻将音 / 清脆青轴 / 猫爪气泡**，专注环境音可选 **猫咪呼噜 / 深夜细雨**；音效按需开启。
- **智能会议自动勿扰与分屏记忆。** 识别 **Zoom / 腾讯会议 / 飞书会议 / Teams / OBS**，自动进入会议勿扰；每台显示器分别记住角色位置与缩放比例。
- **一键直达需要你的 AI。** 全局快捷键 **⌥ / Alt + Shift + N** 跳到最紧急的待审批 / 报错 AI 窗口；AI **停滞三分钟**后显示 **`?`** 提醒，帮助发现可能需要处理的会话。
- **30 天活动与花费一眼可见。** 新增 **GitHub 风格 30 天活动热力图、每日估算花费趋势图、每日花费预算提醒**，战报支持 **📋 一键复制 PNG 到剪贴板**。费用来自本机用量估算，不是实际账单。
- **应用内 SHA-256 校验自动更新。** 一键下载新版本、校验 **SHA-256**、替换应用并重启；macOS 也可使用顶部终端命令完成安装或升级。

### v0.7.1 — 右键直达设置，原生菜单快捷开关

- **右键直达设置，菜单栏快捷开关。** 右键任意角色直接打开**设置**；**macOS 菜单栏 / Windows 系统托盘菜单**提供 **悬停虚化穿透 / 全窗鼠标穿透 / 仅显示干活中 / 同类只显示 1 只 / 始终置顶 / 音效开关 / ☕ 25 分钟咖啡专注**，开关带实时原生勾选状态，并可直接**检查更新…**。
- **立即恢复交互。** 关闭悬停虚化穿透时立即恢复点击；从菜单栏 / 托盘打开设置、战报或检查更新，也会恢复桌宠窗口的交互。

### v0.7.0 — 工位更清爽，猫咪更热闹

- **悬停虚化穿透。** 在 **设置 → 布局** 按需开启：鼠标悬停角色时淡至约 **18% 不透明度**，点击直达底层代码或文字；外沿 **⚙** 按钮和审批提醒仍清晰、可点击。按住 **⌥ / Alt** 可临时恢复实体，拖动或与小猫互动。
- **默认过滤纯聊天客户端 + ⚡ 一键自动配置 Hooks。** ChatGPT、Doubao（豆包）桌面聊天客户端默认不上桌，可在 **设置 → AI → 显示聊天客户端** 开启。**设置 → 设置（Prefs）→ 连接更多 AI** 可自动配置 `~/.claude/settings.json` 与 `~/.codex/config.toml`，自动生成 `.bosscat.bak` 备份，并为 Codex 安装独立的 `~/.bosscat/hooks/codex-notify.*` 辅助脚本。
- **深夜加班台灯 + 工位养成小摆件。** 本地时间 **22:00 后**，工位自动点亮暖色加班灯；本机用量达到里程碑可解锁 **🌱 多肉幼苗、🖥️ 迷你副屏、⌨️ 金色定制键帽、🐾 招财猫摆件**，养成进度完全保留在本机。
- **多角色联动小剧场 & 算力花费吐槽。** 多个 AI 并排工作时，完成或报错会触发点名同事的趣味互动；当日**估算花费**跨过里程碑，还会吐槽老板的钱包。费用只是估算，并非实际账单。
- **公开多平台安装包。** 推送 `v*` 标签后，GitHub Actions 自动构建并公开发布 **macOS 通用 `.dmg`（Apple Silicon + Intel）**、**Windows `.exe`（NSIS）**、**Linux `.AppImage` / `.deb`**，前往 [GitHub Releases](https://github.com/langty-lty/bosscat/releases/latest) 即可下载。

<details>
<summary>v0.6.0 — 咖啡续上，打扰少点</summary>

- **快捷键随时救场。** **⌥ + ⇧ + G**（macOS）/ **Alt + Shift + G**（Windows）切换鼠标穿透（**Ghost Mode**）；**⌥ + ⇧ + B**（macOS）/ **Alt + Shift + B**（Windows）显示 / 隐藏桌宠。跨平台全局快捷键无需辅助功能权限，可在设置中开关，不用再去菜单栏找图标救回小猫。
- **该老板出手才叫你。** 后台 AI 进入 `waiting`（待审批）、`error`（报错），或耗时 **≥30 秒**的长任务进入 `done`（完成）时，发送原生系统提醒通知；可在设置中开关。
- **菜单栏也有实时战况。** macOS 菜单栏图标旁，以及 Windows / macOS 托盘悬停提示中，可选显示 **✋1**（待审批）、**⚠1**（报错）或 **⚡2**（运行中）。全员空闲时自动隐去状态文字，可在设置中开关。
- **额度看得见，限流早准备。** 可在设置中开启桌面实时额度 HUD：角色名字胶囊上显示细细的配额进度条，以及重置剩余倒计时 / 当日估算花费。配额用量达到 **85%** 警戒线时提醒，给老板留点准备时间。
- **半透明陪伴，转身也利落。** **设置 → 布局** 新增 **30%–100% 不透明度**滑块与角色水平镜像翻转（**Flip**）。小猫淡淡地陪着敲代码，转身后气泡与终端文字仍正向可读。
- **老板喝咖啡，猫咪也能串门。** 内置 **25 / 45 分钟**极简咖啡专注番茄钟，到点全员提醒老板休息。自定义 PNG 角色可一键导出 / 导入 **`.bosscat.json` 皮肤包**，严格执行 **3 MB** 上限与纯 PNG 图片校验，方便把自制角色分享给好友和社区。
- **桌面更新提醒，一键检查新版。** 本地重新构建或升级安装后桌面自动亮起 **✨ v版本号** 更新完成提示；检测到 GitHub 新版本时桌面显示 **↑ v新版本** 按钮一键直达发布页，设置标题栏也支持查看构建指纹与 **↻ 检查更新**（可在设置中开关自动检查）。

</details>

## 接入你的 AI

启动 BossCat，照常使用 Codex、Claude Code；监听每 1.2 秒扫描一次，启动时不会唤醒超过两分钟没写入的旧日志。Codex 的审批 / 输入请求会自动举旗。T3/Gemini 各保留一个估算活动角色，短暂停顿庆祝、安静后休息。ChatGPT、Doubao 桌面聊天客户端默认过滤，可在 **设置 → AI → 显示聊天客户端** 开启。需要明确的审批、错误、完成信号时，打开 **设置 → 设置 → 连接更多 AI (Hooks)**，对 Claude Code 或 Codex 使用 **⚡ 一键自动配置**；已有配置自动生成 `.bosscat.bak` 备份，也可继续复制带有**实际监听端口**的手动配置。

默认地址 `http://127.0.0.1:19283`。启动前设置 `BOSSCAT_PORT` 可指定端口；端口占用时自动选择空闲回环端口，请按 Connect 面板更新 Hook 与脚本。

### Claude Code

可在 Connect 面板一键配置 `~/.claude/settings.json`，并自动生成 `.bosscat.bak` 备份。手动接入时，把下列最小示例合并进去，保留已有 Hook。完整的等待、错误等事件配置可从 Connect 复制。[原生 HTTP Hook](https://code.claude.com/docs/en/hooks) 的 `onFailure: "continue"` 需要 Claude Code v2.1.295+，关闭桌宠也不打断工作。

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

在 **设置 → 设置 → 连接更多 AI (Hooks)** 使用 **⚡ 一键自动配置**，即可更新 `~/.codex/config.toml` 并自动生成 `.bosscat.bak` 备份。BossCat 会安装独立的 `~/.bosscat/hooks/codex-notify.*` 脚本，无需下载源码。仍可选择**复制 Codex Notify**或按下列示例手动接入，此时请替换为自己的项目绝对路径，并使用**实际监听端口**。

Windows 用户在 `~/.codex/config.toml` 顶层加入 [notify 设置](https://developers.openai.com/codex/config-advanced/#notifications)，将脚本路径替换成自己的项目绝对路径：

```toml
notify = ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "C:/src/bosscat/scripts/codex-notify.ps1"]
```

端口不同时，在路径后插入 `"-Port", "19284"`。

macOS/Linux 改用 POSIX Shell 适配器，并替换为自己的项目绝对路径：

```toml
notify = ["/bin/sh", "/absolute/path/bosscat/scripts/codex-notify.sh"]
```

端口不同时，在脚本路径后追加 `"--port", "19284"`（或 `"-p", "19284"`）。Shell 适配器需要 `curl`，以及 `python3`（优先）或 `node`。在项目根目录执行本地 HTTP 与隐私自检（自检需要 Python 3）：

```sh
bash scripts/codex-notify.test.sh
```

两个适配器都只转发事件类型、线程 ID、cwd；解析失败、服务未启动和超时均静默忽略，不打断 AI。Notify 提供轮次完成信号，日志监听提供持续活动。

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
| `GET /sessions` | 最多 **16 个按紧急度筛选的候选会话**，供前端过滤 / 合并后显示最多 **8 个工位** |
| `GET /stats` | 今日汇总计数 |
| `POST /event` | 自定义元数据事件 |
| `POST /hooks/claude` | Claude 原生 Hook |
| `POST /hooks/codex` | Codex 原生 Notify |

## 快速开始

安装 Node.js 22+（推荐 24）、Rust stable 和对应平台的 [Tauri 环境](https://v2.tauri.app/start/prerequisites/)，在项目目录执行：

```sh
npm ci
npm run tauri dev
```

只用浏览器预览界面：`npm run dev`（本地 AI 监听需要桌面版）。

平时只显示角色和小小的名字 / 状态条。鼠标移上去在右侧外沿（贴右停靠时自动移至左侧）浮现小巧的 **⚙** 按钮，点一下直接打开 **设置**（设置标题栏和系统托盘菜单均可打开 **战报**），右键任意角色也可直接打开**设置**。常用快捷开关和**检查更新…**位于 **macOS 菜单栏 / Windows 系统托盘菜单**，开关带实时原生勾选状态。四个标签页 **形象 / 布局 / AI / 设置** 分别放角色 / 皮肤包、尺寸 / 停靠 / 网格 / 不透明度 / 镜像 / 咖啡计时 / 悬停穿透、会话筛选 / 聊天客户端开关 / 槽位外观，以及音效 / 语言 / 置顶 / 自启 / 跟随键盘 / 鼠标穿透 / 快捷键 / 通知 / 托盘战况 / 额度 HUD / Hook 接入等偏好。音效默认关闭；还没接入 AI？打开 **战报 → 样例预览**，先看看完整战报。

### Windows GNU 工具链

Windows 安装包建议用 MSVC。GNU 用户的项目路径含中文等非 ASCII 字符时，请在当前终端执行 Cargo/Tauri 命令**之前**设置纯英文编译目录：

```powershell
$env:CARGO_TARGET_DIR = "$env:LOCALAPPDATA\BossCat\target"
npm.cmd run tauri dev
```

确保 MinGW 的 `gcc`、`dlltool` 位于 `PATH`。PowerShell 禁止 `npm.ps1` 时用 `npm.cmd`。GNU 可能出现非致命的 `.rsrc merge failure: multiple non-default manifests` 提示；Windows 发布 CI 使用 MSVC。

## 什么会留在本机

只扫描实际存在的目录：`~/.codex/sessions`、`~/.claude/projects`、`~/.t3`、`~/.gemini/antigravity`、`~/.dsh/sessions`、`~/.dsh/storages/session_projcache/sessions`、`~/.workbuddy`、`~/.cursor`、`~/.opencode`、`~/.local/share/opencode`、`~/.codeium/windsurf`、`~/.trae`、`~/.kiro`、`~/.kimi`、`~/.qwen`。

| 平台 | 额外检查的监听目录 |
| --- | --- |
| Windows | `%APPDATA%/{Cursor,Windsurf,Trae,Kiro}/User/workspaceStorage`、`%APPDATA%/WorkBuddy`、`%LOCALAPPDATA%/WorkBuddy` |
| macOS | `~/Library/Application Support/{Cursor,Windsurf,Trae,Kiro}/User/workspaceStorage`、`~/Library/Application Support/WorkBuddy`、`~/Library/Logs/WorkBuddy` |

Codex/Claude 的活动监听读取有上限的元数据头部 / 变动尾部（4 KB / 16 KB），丢弃提示词、代码、助手正文、工具参数，只保留会话标识、状态、工具名、项目目录名和计数。其他活动监听只看文件元数据，包括 DSH 的 `.zstd` 压缩会话；历史 Token 分析另从支持的本地日志提取白名单内的用量 / 模型元数据，不保留对话正文。WorkBuddy/Cursor 采用会话、日志目录或工作区存储的活动，另支持 WorkBuddy 的 macOS 应用数据和日志根目录。活动扫描跳过名称含 `cred`、`auth`、`secret`、`token` 的路径、环境变量 / 证书 / 私钥文件、符号链接、缓存和构建目录，每个平台最多十层、8,192 项。超长或截断记录可能漏读，精确状态推荐 Hook。各 AI 与编号槽位的角色选择保存在本机 `bosscat.knownAgents` 注册表，并自动迁移旧的平台角色设置；自定义 PNG 保存在本地 `bosscat.customCharacters` 存储中。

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

适配器自检：Windows 使用 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/codex-notify.test.ps1`；macOS/Linux 使用 `bash scripts/codex-notify.test.sh`。安装器自检使用 `bash scripts/install-macos.test.sh`，在临时目录内构造应用与失败样例，全程离线，不访问网络或 `/Applications`。

CI 在 Windows、macOS、Ubuntu 检查前端和 Rust 库，并分别在 Windows 检查 PowerShell 适配器、在 macOS/Linux 检查 Shell 适配器。`v*` 标签触发 Windows NSIS `.exe`、macOS 通用 `.dmg`/app（Apple Silicon + Intel）、Linux `.deb`/`.AppImage` 构建，并**自动公开发布 GitHub Release**（`releaseDraft: false`）。各平台完成后分别上传，请确认三个任务均成功再公告。打标签前同步两个 npm 清单、Cargo.toml/Cargo.lock、tauri.conf.json 的版本；手动运行工作流时也必须指定已有的匹配版本标签。签名与公证需要维护者证书；未签名安装见顶部首次启动提示。

欢迎贡献立绘、桌搭主题、适配器或更好笑的猫梗。从 [CONTRIBUTING.md](CONTRIBUTING.md) 和[皮肤指南](docs/SKINS.md) 开始。

BossCat 采用 [GNU GPL-3.0 协议](LICENSE)（`GPL-3.0-only`），原作者署名与商标条款见 [NOTICE](NOTICE)。再分发的衍生版本必须保持 GPL-3.0 开源，并保留可见原作者署名：**langty-lty · QQ: 673102075**。符合 GPL 的商业分发是允许的；修改版须清楚标明，不能冒充官方版本。

喜欢这群赛博小猫？欢迎给 [BossCat 点一颗 ⭐ Star](https://github.com/langty-lty/bosscat)，也可以点击设置里的 **Star on GitHub** 按钮，让更多猫老板发现它们。

## 商标与免责声明 / Trademark & Compatibility Disclaimer

BossCat 仅进行本地兼容性监测与状态可视化。文中提及的所有第三方 AI 工具、编辑器及产品名称（如 Codex、Claude Code、Gemini、Cursor、Windsurf、ChatGPT、DeepSeek 等）及其商标均归各自权利人所有；这些名称仅用于说明本地兼容性监测对象。BossCat 是独立开源项目，与任何第三方 AI 厂商均无官方关联、赞助或背书关系。所有内置角色均为原创设计。

BossCat performs local compatibility monitoring and status visualization only. All third-party AI tool, editor, and product names mentioned (such as Codex, Claude Code, Gemini, Cursor, Windsurf, ChatGPT, and DeepSeek) and their trademarks belong to their respective owners. These names are used solely to identify local compatibility monitoring. BossCat is an independent open-source project with no official affiliation, sponsorship, or endorsement from any third-party AI vendor. All built-in characters are original designs.

## 联系作者

- **作者 QQ**：`673102075`（问题反馈、体验建议或一起养猫欢迎交流）
