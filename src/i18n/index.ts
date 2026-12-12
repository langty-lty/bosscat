export type Language = "zh-CN" | "en";

const zh = {
  hoverFade: "悬停穿透", hoverFadeShort: "悬停穿透", hoverFadeTitle: "鼠标悬停时淡出宠物并穿透，设置与提醒始终可点",
  includeChatApps: "显示聊天客户端", includeChatAppsTitle: "让 ChatGPT、豆包等聊天客户端的待机窗口也上桌",
  deskDecor: "工位氛围与摆件", decorMilestones: "本地使用里程碑", decorUnlocked: "已解锁", decorLocked: "未解锁",
  decorRequirements: { sprout: "绿植 · 1 万 tokens 或 5 次工具调用", dualMonitor: "副屏 · 100 万 tokens 或活跃 30 分钟", goldKeyboard: "金色键帽 · 1000 万 tokens", luckyCat: "招财猫 · 5000 万 tokens", nightShift: "夜班灯 · 本地时间 22:00–05:59" },
  autoConfigureClaude: "⚡ 一键配置 Claude", autoConfigureCodex: "⚡ 一键配置 Codex", hookConfigured: "Hooks 已配置", hookConfigureFailed: "配置失败", hookConfiguring: "正在配置…",
  quickActions: "快捷操作", nextCharacter: "换角色", quickActiveOnly: "仅干活", moreSettings: "设置…",

  starOnGithub: "觉得好用？去 GitHub 点个 Star", starOpened: "感谢支持！已打开 BossCat GitHub 仓库 ⭐",
  checkUpdate: "检查更新", update: "更新", checkingUpdate: "正在检查更新…",
  autoCheckUpdate: "自动检查更新", autoCheckUpdateTitle: "启动时检查 GitHub 新版本",
  updated: "✨ 已更新至最新版 v{version} ({sha})", updateAvailable: "发现新版本 v{version}",
  alreadyLatest: "✓ 当前已是最新版本 v{version}", updateFailed: "检查更新失败", openUpdateFailed: "打开更新页失败",
  desktopUpdateTitle: "发现新版本 v{version}，点击前往更新", desktopUpdatedTitle: "已更新至 v{version} · 点击查看或关闭提示",
  opacity: "不透明度", flip: "水平镜像", pomodoro: "咖啡专注", pomodoroToggleTitle: "点击暂停 / 继续咖啡专注",
  pause: "暂停", resume: "继续", pomodoroReset: "重置", coffeeBreak: "♡ ☕ 专注结束，喝杯咖啡休息一下！",
  quotaHud: "额度条", quotaHudTitle: "桌面铭牌显示实时额度进度与花费", quotaWarning: "☕ 额度已用 {percent}%，留意限流，休息一下吧！",
  globalHotkeys: "全局热键", globalHotkeysTitle: "⌥/Alt+Shift+G 切换鼠标穿透 · ⌥/Alt+Shift+B 显示/隐藏",
  notifications: "系统通知", notificationsTitle: "AI 待审批、报错或 30 秒以上任务完成时发送系统提醒",
  trayStatus: "菜单栏战况", trayStatusTitle: "在菜单栏 / 托盘实时显示运行中 ⚡ 与待审批 ✋ 数量",
  settings: "设置", waitingForAI: "等待 AI 开工",
  settingsTabs: { cast: "形象", layout: "布局", ais: "AI", prefs: "设置" },
  layoutRows: "排列", rowModes: { single: "单排", multi: "多排" }, maxCats: "最多显示",
  activeOnly: "仅显示干活中", activeOnlyTitle: "隐藏后台空闲待命的 AI，只在思考、编码、待审批或报错时上桌",
  copyCodexNotify: "复制 Codex Notify",
  sound: "音效", banter: "吐槽气泡", followKeyboard: "跟随键盘", autostart: "开机自启", ghostMode: "鼠标穿透",
  banterTitle: "偶尔冒出角色吐槽；双击摸摸头", followKeyboardTitle: "AI 空闲时，跟着你的键盘一起敲；不记录输入内容",
  autostartTitle: "登录系统时启动 BossCat", ghostModeTitle: "鼠标可穿过宠物；从系统托盘 / 菜单栏图标恢复",
  ghostModeOn: "已开启鼠标穿透 · 从系统托盘 / 菜单栏图标可恢复",
  hideAI: "隐藏", restoreAI: "恢复", hiddenAI: "已隐藏", hideAITitle: "隐藏此 AI", restoreAITitle: "恢复显示此 AI",
  hiddenCount: "{count} 已隐藏", hiddenIdleDetail: "已隐藏 {count} 个 AI · 在设置中恢复",
  agentHidden: "已隐藏 {name}，可在设置中恢复", agentRestored: "已恢复显示 {name}",
  mergeSameAgent: "同类只显示 1 只", mergeSameAgentTitle: "同一 AI 开多个对话时，只显示最忙碌/待审批的那 1 只；关闭后可分别设置 1 号、2 号形象",
  addAgentSlotButton: "+ 号位", addAgentSlot: "添加 {name} 号位", removeAgentSlot: "重置 {name} 的自定义形象与配色",
  director: "导演台", report: "战报", live: "实况", demo: "演示", fur: "毛色", pin: "置顶", reset: "重置位置",
  controls: "BossCat 控制栏", drag: "拖动 BossCat", directorTitle: "导演台 / 演示沙盒", reportTitle: "每日老板战报",
  switchMode: "切换实况 / 演示", cycleFur: "切换当前猫咪毛色", mute: "关闭音效", unmute: "开启音效", pinTitle: "窗口置顶", language: "Switch to English",
  states: { idle: "摸鱼中", thinking: "思考中", coding: "狂敲代码", tool: "跑工具", waiting: "等你拍板", error: "报错红温", done: "收工啦" },
  skins: { tuxedo: "奶牛猫", calico: "三花猫", "cyber-void": "赛博黑猫", sakura: "樱花猫" },
  cast: "角色", character: "角色形象", cycleCharacter: "切换当前角色", palette: "毛色 / 配色",
  characterGroups: { mascots: "萌宠 / 梗", girls: "AI 娘图鉴" },
  characters: { "overtime-cat": "加班猫", "lobster": "小龙虾", "milk-dragon": "奶龙", "doubao": "豆包", "cyber-cat": "赛博猫", "whale": "鲸鱼娘", "gpt-girl": "GPT 娘", "claude-girl": "Claude 娘", "gemini-girl": "Gemini 娘", "grok-girl": "Grok 娘", "glm-girl": "GLM 娘", "qwen-girl": "Qwen 娘", "kimi-girl": "Kimi 娘", "ernie-girl": "文心娘" },
  characterHints: { "overtime-cat": "头带一扎，咖啡续命的深夜开发搭子。", "lobster": "珊瑚红小龙虾，用大钳子咔哒狂敲键盘。", "milk-dragon": "圆头梨形身材、薄荷绿眼圈，用深色小手啪嗒敲键盘。", "doubao": "奶黄梨形身体、棕色偏分波波头与亮晶晶的圆眼睛。", "cyber-cat": "经典赛博猫，爪下生风。", "whale": "深蓝卷发与蕾丝发箍，陪你敲代码的鲸鱼女仆。", "gpt-girl": "银白长卷发、龙角与羽翼，珍珠蓝眼睛的白裙少女。", "claude-girl": "赤陶卷发、棕色蝴蝶结与维多利亚学者裙。", "gemini-girl": "紫色猫耳、星星发夹与发光猫尾。", "grok-girl": "金色双马尾、恶魔翼与小王冠，黑红哥特裙。", "glm-girl": "黑色直长发、狼耳与白尖绒尾，黑白学者制服。", "qwen-girl": "蓝靛长发与侧发髻，云纹交领汉服和折扇。", "kimi-girl": "银紫月光卷发、新月发饰与深蓝星空裙。", "ernie-girl": "蓝墨长发、竹叶簪与水墨交领汉服。" },
  palettes: {
    "cyber-cat": { tuxedo: "奶牛猫", calico: "三花猫", "cyber-void": "赛博黑猫", sakura: "樱花猫" },
    "overtime-cat": { tuxedo: "奶牛猫", calico: "三花猫", "cyber-void": "赛博黑猫", sakura: "樱花猫" },
    whale: { tuxedo: "经典深海蓝", calico: "落日珊瑚蓝", "cyber-void": "午夜紫青", sakura: "樱花浅蓝" },
    "milk-dragon": { tuxedo: "经典奶黄", calico: "蜜桃杏黄", "cyber-void": "霓虹柠檬金", sakura: "草莓奶油" },
    "lobster": { "tuxedo": "经典珊瑚红", "calico": "暖杏赤陶", "cyber-void": "霓虹莓紫", "sakura": "樱花珊瑚" },
    "doubao": { "tuxedo": "经典豆包黄", "calico": "蜜桃杏黄", "cyber-void": "霓虹柠檬金", "sakura": "草莓奶油" },
    "gpt-girl": { "tuxedo": "经典形象", "calico": "暖暮配色", "cyber-void": "午夜配色", "sakura": "樱花配色" },
    "claude-girl": { "tuxedo": "经典形象", "calico": "暖暮配色", "cyber-void": "午夜配色", "sakura": "樱花配色" },
    "gemini-girl": { "tuxedo": "经典形象", "calico": "暖暮配色", "cyber-void": "午夜配色", "sakura": "樱花配色" },
    "grok-girl": { "tuxedo": "经典形象", "calico": "暖暮配色", "cyber-void": "午夜配色", "sakura": "樱花配色" },
    "glm-girl": { "tuxedo": "经典形象", "calico": "暖暮配色", "cyber-void": "午夜配色", "sakura": "樱花配色" },
    "qwen-girl": { "tuxedo": "经典形象", "calico": "暖暮配色", "cyber-void": "午夜配色", "sakura": "樱花配色" },
    "kimi-girl": { "tuxedo": "经典形象", "calico": "暖暮配色", "cyber-void": "午夜配色", "sakura": "樱花配色" },
    "ernie-girl": { "tuxedo": "经典形象", "calico": "暖暮配色", "cyber-void": "午夜配色", "sakura": "樱花配色" },
  },
  accessories: { codex: "蓝帽", claude: "橙围巾", gemini: "紫护目镜", cursor: "工牌", custom: "监听耳机" },
  waiting: "老板，等你拍板！", idleName: "BossCat · 等待 AI 开工", listening: "已就绪 · 监听", watcherReady: "本地监听已就绪",
  crew: "你的 AI 猫咪班组", focus: "聚焦窗口", select: "选择猫咪", canvas: "在开发工位上的猫咪",
  console: "导演控制台", sandbox: "沙盒", monitoring: "正在盯紧本地 AI 工位。", subtitle: "小小导演台，拍出下一次大交付。", closeConsole: "关闭导演控制台",
  connect: "连接与 Hooks", local: "本地", watcherOnly: "仅日志监听", desktopRequired: "需要桌面版",
  privacy: "元数据只留在本机。自动识别 Codex、Claude Code 与 Gemini 日志（含 Antigravity 与 T3 托管会话）。",
  copyClaude: "复制 Claude Hook JSON", copyPowerShell: "复制 PowerShell 测试", copyCurl: "复制 curl 测试", copied: "已复制", clipboardUnavailable: "剪贴板暂不可用，请在下方选中文本后复制。",
  hookHelp: "将 hooks 合并到 ~/.claude/settings.json。测试命令会创建本地测试猫；自定义事件只需提供简短状态标签。", viewCommands: "查看命令 / 配置",
  serverUnavailable: "Hook 服务暂不可用，本地日志监听仍在运行。", openDesktop: "打开 BossCat 桌面版，即可连接本地 AI。",
  deskMate: "当前猫咪", costume: "工种配饰", catFur: "猫咪毛色", agentState: "猫咪状态", intensity: "打字火力", add: "+ 加猫", remove: "− 减猫", desks: "工位", soundOn: "♫ 音效开", soundOff: "♪ 音效关",
  trayFailed: "托盘监听失败", resizeFailed: "窗口调整失败", focusDesktop: "聚焦窗口需要打开桌面版。", focusLive: "切到实况并选择 AI 猫，即可聚焦它的窗口。", focused: "已聚焦", focusFailed: "聚焦失败", soundFailed: "音效暂不可用", controlsDesktop: "窗口控制需要打开桌面版。", backAtDesk: "已回到工位。", windowFailed: "窗口操作失败",
  reportLanguage: "战报语言", canvasUnavailable: "无法使用 Canvas 2D。", previewNotReady: "预览还没准备好。", exportFailed: "PNG 导出失败。", failedChip: "✕ 报错了",
  usageProvider: "AI 来源", usageAllProviders: "全部",
  usageSourceNote: "精确统计来自 Codex、Claude Code 与 Gemini（含 Antigravity 与 T3 托管会话）本地日志；DSH / ChatGPT 桌面端仅统计活跃时长。",
};

const en: typeof zh = {
  hoverFade: "Hover fade-through", hoverFadeShort: "Hover fade", hoverFadeTitle: "Fade and click through pets on hover; settings and alerts stay clickable",
  includeChatApps: "Include chat apps", includeChatAppsTitle: "Show standby ChatGPT and Doubao desktop windows on the desk",
  deskDecor: "Desk ambiance & ornaments", decorMilestones: "Local usage milestones", decorUnlocked: "Unlocked", decorLocked: "Locked",
  decorRequirements: { sprout: "Sprout · 10k tokens or 5 tool calls", dualMonitor: "Mini monitor · 1M tokens or 30 active minutes", goldKeyboard: "Gold keycaps · 10M tokens", luckyCat: "Lucky cat · 50M tokens", nightShift: "Night lamp · local time 22:00–05:59" },
  autoConfigureClaude: "⚡ Auto-configure Claude", autoConfigureCodex: "⚡ Auto-configure Codex", hookConfigured: "Hooks configured", hookConfigureFailed: "Configuration failed", hookConfiguring: "Configuring…",
  quickActions: "Quick actions", nextCharacter: "Next character", quickActiveOnly: "Active only", moreSettings: "Settings…",
  starOnGithub: "Enjoying BossCat? Star on GitHub", starOpened: "Thanks for your support! Opened BossCat on GitHub ⭐",
  checkUpdate: "Update", update: "Update", checkingUpdate: "Checking for updates…",
  autoCheckUpdate: "Auto updates", autoCheckUpdateTitle: "Check GitHub for new releases at startup",
  updated: "✨ Updated to v{version} ({sha})", updateAvailable: "New version v{version} available",
  alreadyLatest: "✓ Already up to date v{version}", updateFailed: "Update check failed", openUpdateFailed: "Could not open update page",
  desktopUpdateTitle: "New version v{version} available · click to update", desktopUpdatedTitle: "Updated to v{version} · click to view or dismiss",
  opacity: "Opacity", flip: "Flip", pomodoro: "Coffee focus", pomodoroToggleTitle: "Click to pause / resume coffee focus",
  pause: "Pause", resume: "Resume", pomodoroReset: "Reset", coffeeBreak: "♡ ☕ Focus complete. Time for a coffee break!",
  quotaHud: "Quota HUD", quotaHudTitle: "Show live quota progress and spending on nameplates", quotaWarning: "☕ {percent}% of quota used. Watch for rate limits and take a break!",
  globalHotkeys: "Hotkeys", globalHotkeysTitle: "⌥/Alt+Shift+G toggle click-through · ⌥/Alt+Shift+B show/hide",
  notifications: "Alerts", notificationsTitle: "Notify when AI needs approval, errors, or completes a task lasting 30 seconds or more",
  trayStatus: "Tray status", trayStatusTitle: "Show running ⚡ and approval ✋ counts in the menu bar / tray",
  settings: "Settings", waitingForAI: "Waiting for AI",
  settingsTabs: { cast: "Cast", layout: "Layout", ais: "AIs", prefs: "Prefs" },
  layoutRows: "Rows", rowModes: { single: "Single row", multi: "Multi-row" }, maxCats: "Max pets",
  activeOnly: "Active only", activeOnlyTitle: "Hide idle standby apps and show pets only when thinking, coding, waiting or on error",
  copyCodexNotify: "Copy Codex Notify",
  sound: "Sound", banter: "Banter", followKeyboard: "Follow keys", autostart: "Autostart", ghostMode: "Ghost mode",
  banterTitle: "Occasional character banter; double-click for head pats", followKeyboardTitle: "Idle pets tap along with your keys; typed content is never recorded",
  autostartTitle: "Start BossCat when you sign in", ghostModeTitle: "Click through pets; restore from the tray or menu bar icon",
  ghostModeOn: "Ghost mode on · disable from system tray",
  hideAI: "Hide", restoreAI: "Restore", hiddenAI: "Hidden", hideAITitle: "Hide this AI", restoreAITitle: "Show this AI again",
  hiddenCount: "{count} hidden", hiddenIdleDetail: "{count} hidden · restore in Settings",
  agentHidden: "Hidden {name}. Restore it in Settings.", agentRestored: "{name} is visible again",
  mergeSameAgent: "One pet per AI", mergeSameAgentTitle: "Show only the busiest session per AI; turn off to customize #1, #2 separately",
  addAgentSlotButton: "+ Slot", addAgentSlot: "Add {name} slot", removeAgentSlot: "Reset appearance and palette for {name}",
  director: "Director", report: "Report", live: "Live", demo: "Demo", fur: "Fur", pin: "Pin", reset: "Reset",
  controls: "BossCat controls", drag: "Drag BossCat", directorTitle: "Director / Demo Sandbox", reportTitle: "Daily Boss Report Card",
  switchMode: "Switch Live / Demo", cycleFur: "Cycle selected cat fur", mute: "Mute sound", unmute: "Enable sound", pinTitle: "Always on top", language: "切换到中文",
  states: { idle: "Idle", thinking: "Thinking", coding: "Coding", tool: "Running tools", waiting: "Needs approval", error: "Error", done: "Done" },
  skins: { tuxedo: "Tuxedo", calico: "Calico", "cyber-void": "Cyber Void", sakura: "Sakura" },
  cast: "Cast", character: "Character", cycleCharacter: "Cycle selected character", palette: "Fur / Palette",
  characterGroups: { mascots: "Mascots & memes", girls: "AI girl collection" },
  characters: { "overtime-cat": "Overtime Cat", "lobster": "Claude Lobster", "milk-dragon": "Milk Dragon", "doubao": "Doubao", "cyber-cat": "Cyber Cat", "whale": "Whale Maid", "gpt-girl": "GPT Girl", "claude-girl": "Claude Girl", "gemini-girl": "Gemini Girl", "grok-girl": "Grok Girl", "glm-girl": "GLM Girl", "qwen-girl": "Qwen Girl", "kimi-girl": "Kimi Girl", "ernie-girl": "ERNIE Girl" },
  characterHints: { "overtime-cat": "Headband on. Coffee stacked. Your late-night coding buddy.", "lobster": "Coral-red crayfish with oversized click-clacking keyboard claws.", "milk-dragon": "A plump golden pear with mint-green eyes and tiny dark typing paws.", "doubao": "Butter-yellow pear, brown side-parted bob and glossy round eyes.", "cyber-cat": "The classic cyber cat with flying paws.", "whale": "An ocean-blue chibi maid with wavy hair, fin ears, and a lace headband.", "gpt-girl": "Pearl-silver waves, white dragon horns, wings and a royal lace gown.", "claude-girl": "Terracotta waves, a brown bow and a Victorian scholar dress.", "gemini-girl": "Violet cat ears, star pins and a glowing purple tail.", "grok-girl": "Golden twin-tails, devil wings, a crown and a crimson gothic dress.", "glm-girl": "Straight black hair, wolf ears, white-tipped tail and a scholar uniform.", "qwen-girl": "Azure hair, a side bun, cloud-trim hanfu and a folding fan.", "kimi-girl": "Moonlit lavender waves, a crescent ornament and a starry navy dress.", "ernie-girl": "Ink-blue hair, bamboo pin and a blue-and-white scroll hanfu." },
  palettes: {
    "cyber-cat": { tuxedo: "Tuxedo", calico: "Calico", "cyber-void": "Cyber Void", sakura: "Sakura" },
    "overtime-cat": { tuxedo: "Tuxedo", calico: "Calico", "cyber-void": "Cyber Void", sakura: "Sakura" },
    whale: { tuxedo: "Deep Ocean Navy", calico: "Sunset Coral Navy", "cyber-void": "Midnight Violet Cyan", sakura: "Sakura Blue" },
    "milk-dragon": { tuxedo: "Classic Butter Yellow", calico: "Peach Apricot", "cyber-void": "Neon Lemon Gold", sakura: "Strawberry Cream" },
    "lobster": { "tuxedo": "Classic Coral", "calico": "Warm Terracotta", "cyber-void": "Neon Berry", "sakura": "Sakura Coral" },
    "doubao": { "tuxedo": "Classic Doubao", "calico": "Peach Apricot", "cyber-void": "Neon Lemon Gold", "sakura": "Strawberry Cream" },
    "gpt-girl": { "tuxedo": "Signature", "calico": "Warm Dusk", "cyber-void": "Midnight", "sakura": "Sakura" },
    "claude-girl": { "tuxedo": "Signature", "calico": "Warm Dusk", "cyber-void": "Midnight", "sakura": "Sakura" },
    "gemini-girl": { "tuxedo": "Signature", "calico": "Warm Dusk", "cyber-void": "Midnight", "sakura": "Sakura" },
    "grok-girl": { "tuxedo": "Signature", "calico": "Warm Dusk", "cyber-void": "Midnight", "sakura": "Sakura" },
    "glm-girl": { "tuxedo": "Signature", "calico": "Warm Dusk", "cyber-void": "Midnight", "sakura": "Sakura" },
    "qwen-girl": { "tuxedo": "Signature", "calico": "Warm Dusk", "cyber-void": "Midnight", "sakura": "Sakura" },
    "kimi-girl": { "tuxedo": "Signature", "calico": "Warm Dusk", "cyber-void": "Midnight", "sakura": "Sakura" },
    "ernie-girl": { "tuxedo": "Signature", "calico": "Warm Dusk", "cyber-void": "Midnight", "sakura": "Sakura" },
  },
  accessories: { codex: "Blue cap", claude: "Orange scarf", gemini: "Purple visor", cursor: "Developer badge", custom: "Studio headphones" },
  waiting: "Needs your approval!", idleName: "BossCat · Waiting for AI", listening: "Listening on", watcherReady: "Local watcher ready",
  crew: "Your AI desk crew", focus: "Focus window", select: "Select cat", canvas: "cat at a developer desk",
  console: "Director’s desk", sandbox: "Sandbox", monitoring: "Monitoring local AI sessions.", subtitle: "A tiny studio for your next big ship.", closeConsole: "Close Director console",
  connect: "Connect / Hooks", local: "Local", watcherOnly: "Watcher only", desktopRequired: "Desktop app required",
  privacy: "Metadata stays on this computer. Codex, Claude Code and Gemini logs (including Antigravity and T3-hosted sessions) are detected automatically.",
  copyClaude: "Copy Claude Hook JSON", copyPowerShell: "Copy PowerShell Test", copyCurl: "Copy curl Test", copied: "Copied", clipboardUnavailable: "Clipboard is unavailable. Select and copy the text below.",
  hookHelp: "Merge hooks into ~/.claude/settings.json. Test commands create a local test cat. Custom events should contain only short status labels.", viewCommands: "View commands / config",
  serverUnavailable: "Hook server unavailable; local log monitoring remains enabled.", openDesktop: "Open BossCat desktop to connect local agents.",
  deskMate: "Desk mate", costume: "Costume", catFur: "Cat fur", agentState: "Agent state", intensity: "Paw power", add: "+ Cat", remove: "− Cat", desks: "desks", soundOn: "♫ Sound on", soundOff: "♪ Sound off",
  trayFailed: "Tray listener failed", resizeFailed: "Could not resize the window", focusDesktop: "Window focus is available in the desktop app.", focusLive: "Switch to Live and select an agent to focus its window.", focused: "Focused", focusFailed: "Could not focus window", soundFailed: "Sound is unavailable", controlsDesktop: "Window controls are available in the desktop app.", backAtDesk: "Back at your desk.", windowFailed: "Window action failed",
  reportLanguage: "Report language", canvasUnavailable: "Canvas 2D is unavailable.", previewNotReady: "Preview is not ready.", exportFailed: "PNG export failed.", failedChip: "✕ Failed",
  usageProvider: "AI provider", usageAllProviders: "All",
  usageSourceNote: "Exact tokens come from local Codex, Claude Code & Gemini logs (including Antigravity and T3-hosted sessions); desktop apps like DSH/ChatGPT track active time only.",
};

export const translations = { "zh-CN": zh, en };

export function detectLanguage(saved: string | null, locale: string): Language {
  return saved === "zh-CN" || saved === "en" ? saved : locale.toLowerCase().startsWith("zh") ? "zh-CN" : "en";
}

export function getInitialLanguage(): Language {
  let saved = null;
  try { saved = localStorage.getItem("bosscat.lang"); } catch { /* Storage may be disabled. */ }
  return detectLanguage(saved, navigator.language);
}

export function persistLanguage(language: Language) {
  try { localStorage.setItem("bosscat.lang", language); } catch { /* The current session can still switch. */ }
}

// Translate only built-in metadata; agent-supplied messages and project names stay intact.
export function localizeDetail(detail: string | undefined, language: Language) {
  const builtIn: Record<string, string> = {
    "Local Codex activity": "本地 Codex 活动", "Local Claude activity": "本地 Claude 活动",
    "Recent local log activity (estimated)": "近期本地日志活动（估算）", "Local Codex notification": "本地 Codex 通知",
    "Local Claude hook": "本地 Claude Hook",
    "Input or permission requested": "等待输入或授权", "Tool failed": "工具运行失败", "Turn completed": "本轮已完成",
  };
  return language === "zh-CN" && detail ? builtIn[detail] ?? detail : detail;
}

export function waitingText(message: string | undefined, language: Language) {
  return !message || message === "Your input is needed" ? translations[language].waiting : message;
}
