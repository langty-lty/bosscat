use std::sync::atomic::{AtomicBool, Ordering};

static INCLUDE_CHAT_APPS: AtomicBool = AtomicBool::new(false);

pub fn set_include_chat_apps(enabled: bool) {
    INCLUDE_CHAT_APPS.store(enabled, Ordering::Relaxed);
}

pub fn include_chat_apps() -> bool {
    INCLUDE_CHAT_APPS.load(Ordering::Relaxed)
}

pub fn is_chat_only_provider(provider: &str) -> bool {
    matches!(provider, "chatgpt" | "doubao")
}

// Window-based heuristic: chat clients need a call title; process presence alone
// is deliberately insufficient. Hidden/minimized windows are excluded by each OS scan.
#[cfg(any(windows, target_os = "macos", test))]
pub fn is_meeting_window(owner_or_exe: &str, title: &str) -> bool {
    let owner = owner_or_exe
        .trim()
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or_default()
        .to_lowercase();
    let owner = owner.strip_suffix(".exe").unwrap_or(&owner);
    let title = title.trim().to_lowercase();
    if matches!(owner, "zoom.us" | "zoom")
        && matches!(
            title.as_str(),
            "zoom" | "zoom.us" | "zoom workplace" | "zoom - home" | "home" | "首页" | "设置"
        )
    {
        return false;
    }
    if matches!(
        owner,
        "zoom.us"
            | "zoom"
            | "cpthost"
            | "wemeetapp"
            | "tencentmeeting"
            | "腾讯会议"
            | "feishu meetings"
            | "飞书会议"
            | "lark meetings"
            | "obs"
            | "obs64"
    ) {
        return true;
    }
    // Calendar, launcher and notes windows are not evidence of an active call.
    if matches!(
        title.as_str(),
        "meetings" | "calendar" | "会议" | "会议列表" | "join meeting" | "加入会议"
    ) || ["meeting notes", "meeting minutes", "会议记录", "会议纪要"]
        .iter()
        .any(|cue| title.contains(cue))
    {
        return false;
    }
    let call_title = [
        "meeting",
        "video call",
        "screen sharing",
        "in a call",
        "会议",
        "正在通话",
        "通话中",
        "屏幕共享",
        "正在共享",
    ]
    .iter()
    .any(|cue| title.contains(cue));
    let call_client = matches!(
        owner,
        "microsoft teams"
            | "teams"
            | "ms-teams"
            | "webex"
            | "ciscocollabhost"
            | "feishu"
            | "飞书"
            | "lark"
            | "wechat"
            | "微信"
    );
    let branded_title = [
        "zoom meeting",
        "腾讯会议",
        "飞书会议",
        "feishu meeting",
        "lark meeting",
        "microsoft teams",
        "webex",
    ]
    .iter()
    .any(|brand| title.contains(brand));
    call_title && (call_client || branded_title)
}

pub fn is_meeting_active() -> bool {
    #[cfg(target_os = "macos")]
    {
        macos::meeting_active()
    }
    #[cfg(windows)]
    {
        windows::meeting_active()
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        false
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct OpenAgent {
    pub provider: String,
    pub name: String,
    pub window_hint: String,
}

// Also used by the macOS desktop-classification fallback, including release builds.
pub(crate) fn excluded_executable(exe: &str) -> bool {
    let exe = exe
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    let exe = exe.strip_suffix(".exe").unwrap_or(&exe);
    exe.contains("bosscat")
        || matches!(
            exe,
            "chrome"
                | "msedge"
                | "firefox"
                | "brave"
                | "opera"
                | "vivaldi"
                | "arc"
                | "explorer"
                | "t3"
                | "t3code"
                | "t3-code"
                | "t3 code"
                | "t3 code (beta)"
        )
}

pub fn classify_open_window(exe_stem: &str, title: &str) -> Option<OpenAgent> {
    #[cfg(target_os = "macos")]
    {
        classify_macos_window(exe_stem, title)
    }
    #[cfg(not(target_os = "macos"))]
    {
        classify_desktop_window(exe_stem, title)
    }
}

pub fn classify_open_window_with_options(
    exe_stem: &str,
    title: &str,
    include_chat_apps: bool,
) -> Option<OpenAgent> {
    classify_open_window(exe_stem, title)
        .filter(|agent| include_chat_apps || !is_chat_only_provider(&agent.provider))
}

fn classify_desktop_window(exe_stem: &str, title: &str) -> Option<OpenAgent> {
    let exe = exe_stem
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    let exe = exe.strip_suffix(".exe").unwrap_or(&exe);
    let title = title.trim();
    let lower = title.to_ascii_lowercase();
    if excluded_executable(exe) || lower.contains("bosscat") {
        return None;
    }
    // The executable wins when an editor's document title mentions another AI app.
    let app = match exe {
        "codex" => Some(("codex", "Codex")),
        _ if exe.contains("chatgpt") => Some(("chatgpt", "ChatGPT")),
        _ if exe == "deepseek harness" || exe.contains("deepseek") || exe.contains("dsh") => {
            Some(("dsh", "DSH"))
        }
        _ if exe.contains("workbuddy") => Some(("workbuddy", "WorkBuddy")),
        "claude" => Some(("claude", "Claude Code")),
        "cursor" => Some(("cursor", "Cursor")),
        "windsurf" => Some(("windsurf", "Windsurf")),
        "antigravity" => Some(("gemini", "Gemini")),
        "opencode" => Some(("opencode", "OpenCode")),
        "trae" => Some(("trae", "Trae")),
        "kiro" => Some(("kiro", "Kiro")),
        "kimi" => Some(("kimi", "Kimi")),
        "qwen" => Some(("qwen", "Qwen")),
        "doubao" => Some(("doubao", "Doubao")),
        _ => None,
    }
    .or_else(|| {
        if matches!(
            exe,
            "windowsterminal"
                | "wt"
                | "powershell"
                | "pwsh"
                | "cmd"
                | "conhost"
                | "wezterm"
                | "wezterm-gui"
                | "alacritty"
                | "warp"
                | "kitty"
                | "hyper"
                | "tabby"
                | "mintty"
                | "code"
        ) {
            return if lower.contains("codex") {
                Some(("codex", "Codex"))
            } else if lower.contains("dsh") || lower.contains("deepseek") {
                Some(("dsh", "DSH"))
            } else if lower.contains("claude") {
                Some(("claude", "Claude Code"))
            } else if lower.contains("opencode") {
                Some(("opencode", "OpenCode"))
            } else if lower.contains("kimi") {
                Some(("kimi", "Kimi"))
            } else if lower.contains("qwen") {
                Some(("qwen", "Qwen"))
            } else {
                None
            };
        }
        if lower == "codex" || lower.starts_with("codex ") || lower.ends_with(" codex") {
            Some(("codex", "Codex"))
        } else if lower.contains("dsh") || lower.contains("deepseek") {
            Some(("dsh", "DSH"))
        } else if lower.contains("workbuddy") {
            Some(("workbuddy", "WorkBuddy"))
        } else if matches!(lower.as_str(), "claude" | "claude code") {
            Some(("claude", "Claude Code"))
        } else if lower.contains("cursor") {
            Some(("cursor", "Cursor"))
        } else if lower.contains("windsurf") {
            Some(("windsurf", "Windsurf"))
        } else if lower.contains("antigravity") {
            Some(("gemini", "Gemini"))
        } else if lower == "opencode" {
            Some(("opencode", "OpenCode"))
        } else if lower.contains("trae") {
            Some(("trae", "Trae"))
        } else if lower.contains("kiro") {
            Some(("kiro", "Kiro"))
        } else {
            None
        }
    })?;
    Some(OpenAgent {
        provider: app.0.into(),
        name: app.1.into(),
        window_hint: if title.is_empty() { app.1 } else { title }.into(),
    })
}

// macOS supplies application owner names, while Windows supplies executable names.
// Keep T3's Windows exclusion separate from its macOS application identity.
#[cfg(any(target_os = "macos", test))]
pub(crate) fn excluded_macos_owner(owner_name: &str) -> bool {
    let owner = owner_name.trim().to_ascii_lowercase();
    owner.contains("bosscat")
        || owner.contains("uiviewservice")
        || matches!(
            owner.as_str(),
            "cursoruiviewservice"
                | "safari"
                | "google chrome"
                | "brave browser"
                | "microsoft edge"
                | "finder"
                | "preview"
                | "systemuiserver"
                | "control center"
                | "windowserver"
                | "dock"
        )
}

#[cfg(any(target_os = "macos", test))]
pub(crate) fn is_real_window_bounds(width: f64, height: f64) -> bool {
    width.is_finite() && height.is_finite() && width >= 120.0 && height >= 100.0
}

#[cfg(any(target_os = "macos", test))]
fn classify_macos_window(owner_name: &str, title: &str) -> Option<OpenAgent> {
    let owner = owner_name.trim().to_ascii_lowercase();
    let title = title.trim();
    let lower = title.to_ascii_lowercase();
    if lower.contains("bosscat")
        || excluded_macos_owner(&owner)
        || matches!(
            owner.as_str(),
            "t3" | "t3code" | "t3-code" | "t3 code" | "t3 code (beta)"
        )
    {
        return None;
    }
    let app = if owner == "deepseek harness" {
        Some(("dsh", "DSH"))
    } else if matches!(
        owner.as_str(),
        "terminal"
            | "iterm2"
            | "ghostty"
            | "warp"
            | "kitty"
            | "alacritty"
            | "wezterm"
            | "wezterm-gui"
            | "hyper"
            | "tabby"
            | "code"
            | "visual studio code"
            | "electron"
    ) {
        if lower.contains("codex") {
            Some(("codex", "Codex"))
        } else if lower.contains("dsh") || lower.contains("deepseek") {
            Some(("dsh", "DSH"))
        } else if lower.contains("claude") {
            Some(("claude", "Claude Code"))
        } else if lower.contains("opencode") {
            Some(("opencode", "OpenCode"))
        } else if lower.contains("kimi") {
            Some(("kimi", "Kimi"))
        } else if lower.contains("qwen") {
            Some(("qwen", "Qwen"))
        } else {
            None
        }
    } else {
        return classify_desktop_window(&owner, title);
    }?;
    Some(OpenAgent {
        provider: app.0.into(),
        name: app.1.into(),
        window_hint: if title.is_empty() { app.1 } else { title }.into(),
    })
}

pub fn scan_open_agents() -> Vec<OpenAgent> {
    #[cfg(windows)]
    let agents = windows::scan();
    #[cfg(target_os = "macos")]
    let agents = macos::scan();
    #[cfg(not(any(windows, target_os = "macos")))]
    let agents: Vec<OpenAgent> = Vec::new();
    agents
        .into_iter()
        .filter(|agent| include_chat_apps() || !is_chat_only_provider(&agent.provider))
        .collect()
}

#[cfg(windows)]
mod windows {
    use super::{
        classify_open_window_with_options, excluded_executable, include_chat_apps, OpenAgent,
    };
    use std::{collections::HashMap, ffi::c_void};

    type Handle = *mut c_void;
    #[link(name = "user32")]
    extern "system" {
        fn EnumWindows(
            callback: unsafe extern "system" fn(Handle, isize) -> i32,
            data: isize,
        ) -> i32;
        fn IsWindowVisible(window: Handle) -> i32;
        fn GetWindowTextW(window: Handle, text: *mut u16, max: i32) -> i32;
        fn GetWindowTextLengthW(window: Handle) -> i32;
        fn GetWindowThreadProcessId(window: Handle, process: *mut u32) -> u32;
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn OpenProcess(access: u32, inherit: i32, process: u32) -> Handle;
        fn QueryFullProcessImageNameW(
            process: Handle,
            flags: u32,
            name: *mut u16,
            size: *mut u32,
        ) -> i32;
        fn CloseHandle(handle: Handle) -> i32;
    }

    #[derive(Default)]
    struct Scan {
        agents: Vec<OpenAgent>,
        processes: HashMap<u32, Option<String>>,
    }

    unsafe fn process_exe(process_id: u32) -> Option<String> {
        let process = OpenProcess(0x1000, 0, process_id);
        if process.is_null() {
            return None;
        }
        let mut image = [0u16; 32768];
        let mut size = image.len() as u32;
        let found = QueryFullProcessImageNameW(process, 0, image.as_mut_ptr(), &mut size);
        CloseHandle(process);
        (found != 0).then(|| {
            String::from_utf16_lossy(&image[..size as usize])
                .rsplit('\\')
                .next()
                .unwrap_or_default()
                .to_ascii_lowercase()
        })
    }

    unsafe extern "system" fn visit(window: Handle, data: isize) -> i32 {
        if IsWindowVisible(window) == 0 {
            return 1;
        }
        let length = GetWindowTextLengthW(window);
        if length <= 0 || length > 32768 {
            return 1;
        }
        let mut process_id = 0;
        GetWindowThreadProcessId(window, &mut process_id);
        let scan = &mut *(data as *mut Scan);
        let exe = scan
            .processes
            .entry(process_id)
            .or_insert_with(|| process_exe(process_id));
        // Skip inaccessible processes rather than mistaking a browser title for an AI app.
        let Some(exe) = exe.as_deref().filter(|exe| !excluded_executable(exe)) else {
            return 1;
        };
        let mut text = vec![0u16; length as usize + 1];
        let count = GetWindowTextW(window, text.as_mut_ptr(), text.len() as i32);
        if count <= 0 {
            return 1;
        }
        if let Some(agent) = classify_open_window_with_options(
            exe,
            &String::from_utf16_lossy(&text[..count as usize]),
            include_chat_apps(),
        ) {
            if !scan
                .agents
                .iter()
                .any(|open| open.provider == agent.provider)
            {
                scan.agents.push(agent);
            }
        }
        1
    }

    unsafe extern "system" fn visit_meeting(window: Handle, data: isize) -> i32 {
        if IsWindowVisible(window) == 0 {
            return 1;
        }
        let mut process_id = 0;
        GetWindowThreadProcessId(window, &mut process_id);
        let Some(exe) = process_exe(process_id) else {
            return 1;
        };
        let length = GetWindowTextLengthW(window);
        if !(0..=32768).contains(&length) {
            return 1;
        }
        let mut text = vec![0u16; length as usize + 1];
        let count = GetWindowTextW(window, text.as_mut_ptr(), text.len() as i32).max(0) as usize;
        if super::is_meeting_window(&exe, &String::from_utf16_lossy(&text[..count])) {
            *(data as *mut bool) = true;
            return 0;
        }
        1
    }

    pub fn meeting_active() -> bool {
        let mut active = false;
        unsafe {
            EnumWindows(visit_meeting, &mut active as *mut bool as isize);
        }
        active
    }

    pub fn scan() -> Vec<OpenAgent> {
        let mut scan = Scan::default();
        unsafe {
            EnumWindows(visit, &mut scan as *mut Scan as isize);
        }
        scan.agents
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use super::{
        classify_open_window_with_options, include_chat_apps, is_real_window_bounds, OpenAgent,
    };
    use std::{ffi::c_void, os::raw::c_char, ptr};

    type CfRef = *const c_void;
    const UTF8: u32 = 0x0800_0100;
    const NUMBER_SINT32: isize = 3;
    const NUMBER_FLOAT64: isize = 6;
    // Include windows in other Spaces and windows belonging to hidden/minimized apps.
    const ALL_WITHOUT_DESKTOP: u32 = 16;

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGWindowListCopyWindowInfo(options: u32, relative_to: u32) -> CfRef;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFRelease(value: CfRef);
        fn CFGetTypeID(value: CfRef) -> usize;
        fn CFArrayGetTypeID() -> usize;
        fn CFArrayGetCount(array: CfRef) -> isize;
        fn CFArrayGetValueAtIndex(array: CfRef, index: isize) -> CfRef;
        fn CFDictionaryGetTypeID() -> usize;
        fn CFDictionaryGetValue(dictionary: CfRef, key: CfRef) -> CfRef;
        fn CFNumberGetTypeID() -> usize;
        fn CFNumberGetValue(number: CfRef, kind: isize, value: *mut c_void) -> u8;
        fn CFStringGetTypeID() -> usize;
        fn CFStringCreateWithBytes(
            allocator: CfRef,
            bytes: *const u8,
            count: isize,
            encoding: u32,
            external: u8,
        ) -> CfRef;
        fn CFStringGetLength(string: CfRef) -> isize;
        fn CFStringGetMaximumSizeForEncoding(length: isize, encoding: u32) -> isize;
        fn CFStringGetCString(
            string: CfRef,
            buffer: *mut c_char,
            capacity: isize,
            encoding: u32,
        ) -> u8;
    }

    // Only Create/Copy results enter this guard. Array/dictionary values are borrowed.
    struct OwnedCf(CfRef);

    impl OwnedCf {
        fn new(value: CfRef) -> Option<Self> {
            (!value.is_null()).then(|| Self(value))
        }

        fn key(name: &str) -> Option<Self> {
            let length = isize::try_from(name.len()).ok()?;
            Self::new(unsafe {
                CFStringCreateWithBytes(ptr::null(), name.as_ptr(), length, UTF8, 0)
            })
        }
    }

    impl Drop for OwnedCf {
        fn drop(&mut self) {
            unsafe { CFRelease(self.0) };
        }
    }

    fn number(value: CfRef) -> Option<i32> {
        if value.is_null() || unsafe { CFGetTypeID(value) != CFNumberGetTypeID() } {
            return None;
        }
        let mut result = 0i32;
        let success =
            unsafe { CFNumberGetValue(value, NUMBER_SINT32, (&mut result as *mut i32).cast()) };
        (success != 0).then_some(result)
    }

    fn float(value: CfRef) -> Option<f64> {
        if value.is_null() || unsafe { CFGetTypeID(value) != CFNumberGetTypeID() } {
            return None;
        }
        let mut result = 0.0f64;
        let success =
            unsafe { CFNumberGetValue(value, NUMBER_FLOAT64, (&mut result as *mut f64).cast()) };
        (success != 0).then_some(result)
    }

    fn real_window_bounds(bounds: CfRef, width_key: CfRef, height_key: CfRef) -> bool {
        if bounds.is_null() || unsafe { CFGetTypeID(bounds) != CFDictionaryGetTypeID() } {
            return false;
        }
        let width = float(unsafe { CFDictionaryGetValue(bounds, width_key) });
        let height = float(unsafe { CFDictionaryGetValue(bounds, height_key) });
        match (width, height) {
            (Some(width), Some(height)) => is_real_window_bounds(width, height),
            _ => false,
        }
    }

    fn string(value: CfRef) -> Option<String> {
        if value.is_null() || unsafe { CFGetTypeID(value) != CFStringGetTypeID() } {
            return None;
        }
        let mut small = [0u8; 256];
        let success = unsafe {
            CFStringGetCString(value, small.as_mut_ptr().cast(), small.len() as isize, UTF8)
        };
        if success != 0 {
            let end = small.iter().position(|&byte| byte == 0)?;
            return String::from_utf8(small[..end].to_vec()).ok();
        }
        let maximum = unsafe { CFStringGetMaximumSizeForEncoding(CFStringGetLength(value), UTF8) };
        let capacity = usize::try_from(maximum).ok()?.checked_add(1)?;
        let ffi_capacity = isize::try_from(capacity).ok()?;
        let mut buffer = Vec::new();
        buffer.try_reserve_exact(capacity).ok()?;
        buffer.resize(capacity, 0u8);
        let success =
            unsafe { CFStringGetCString(value, buffer.as_mut_ptr().cast(), ffi_capacity, UTF8) };
        if success == 0 {
            return None;
        }
        let end = buffer.iter().position(|&byte| byte == 0)?;
        buffer.truncate(end);
        String::from_utf8(buffer).ok()
    }

    pub fn meeting_active() -> bool {
        meeting_windows().unwrap_or(false)
    }

    fn meeting_windows() -> Option<bool> {
        // kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements.
        let windows = OwnedCf::new(unsafe { CGWindowListCopyWindowInfo(1 | 16, 0) })?;
        if unsafe { CFGetTypeID(windows.0) != CFArrayGetTypeID() } {
            return None;
        }
        let owner_key = OwnedCf::key("kCGWindowOwnerName")?;
        let title_key = OwnedCf::key("kCGWindowName")?;
        let layer_key = OwnedCf::key("kCGWindowLayer")?;
        let alpha_key = OwnedCf::key("kCGWindowAlpha")?;
        let bounds_key = OwnedCf::key("kCGWindowBounds")?;
        let width_key = OwnedCf::key("Width")?;
        let height_key = OwnedCf::key("Height")?;
        for index in 0..unsafe { CFArrayGetCount(windows.0) } {
            let window = unsafe { CFArrayGetValueAtIndex(windows.0, index) };
            if window.is_null() || unsafe { CFGetTypeID(window) != CFDictionaryGetTypeID() } {
                continue;
            }
            if number(unsafe { CFDictionaryGetValue(window, layer_key.0) }) != Some(0)
                || float(unsafe { CFDictionaryGetValue(window, alpha_key.0) })
                    .is_some_and(|alpha| alpha <= 0.0)
            {
                continue;
            }
            let owner =
                string(unsafe { CFDictionaryGetValue(window, owner_key.0) }).unwrap_or_default();
            let title =
                string(unsafe { CFDictionaryGetValue(window, title_key.0) }).unwrap_or_default();
            let bounds = unsafe { CFDictionaryGetValue(window, bounds_key.0) };
            if bounds.is_null() || unsafe { CFGetTypeID(bounds) != CFDictionaryGetTypeID() } {
                continue;
            }
            let width = float(unsafe { CFDictionaryGetValue(bounds, width_key.0) });
            let height = float(unsafe { CFDictionaryGetValue(bounds, height_key.0) });
            let call_host = matches!(owner.to_lowercase().as_str(), "cpthost" | "wemeetapp");
            let large = matches!((width, height), (Some(w), Some(h)) if w.is_finite() && h.is_finite() && w >= 200.0 && h >= 140.0);
            if (large || call_host) && super::is_meeting_window(&owner, &title) {
                return Some(true);
            }
        }
        Some(false)
    }

    fn collect() -> Option<Vec<OpenAgent>> {
        let windows = OwnedCf::new(unsafe { CGWindowListCopyWindowInfo(ALL_WITHOUT_DESKTOP, 0) })?;
        if unsafe { CFGetTypeID(windows.0) != CFArrayGetTypeID() } {
            return None;
        }
        let layer_key = OwnedCf::key("kCGWindowLayer")?;
        let owner_key = OwnedCf::key("kCGWindowOwnerName")?;
        let title_key = OwnedCf::key("kCGWindowName")?;
        let pid_key = OwnedCf::key("kCGWindowOwnerPID")?;
        let bounds_key = OwnedCf::key("kCGWindowBounds")?;
        let width_key = OwnedCf::key("Width")?;
        let height_key = OwnedCf::key("Height")?;
        let alpha_key = OwnedCf::key("kCGWindowAlpha")?;
        let mut agents: Vec<OpenAgent> = Vec::new();
        for index in 0..unsafe { CFArrayGetCount(windows.0) } {
            let window = unsafe { CFArrayGetValueAtIndex(windows.0, index) };
            if window.is_null() || unsafe { CFGetTypeID(window) != CFDictionaryGetTypeID() } {
                continue;
            }
            let layer = number(unsafe { CFDictionaryGetValue(window, layer_key.0) });
            if layer != Some(0) {
                continue;
            }
            let bounds = unsafe { CFDictionaryGetValue(window, bounds_key.0) };
            if !real_window_bounds(bounds, width_key.0, height_key.0)
                || float(unsafe { CFDictionaryGetValue(window, alpha_key.0) })
                    .is_some_and(|alpha| alpha <= 0.0)
            {
                continue;
            }
            let Some(pid) = number(unsafe { CFDictionaryGetValue(window, pid_key.0) }) else {
                continue;
            };
            if pid <= 0 || pid as u32 == std::process::id() {
                continue;
            }
            let Some(owner) = string(unsafe { CFDictionaryGetValue(window, owner_key.0) }) else {
                continue;
            };
            // Window titles may be absent when Screen Recording permission is unavailable.
            let title =
                string(unsafe { CFDictionaryGetValue(window, title_key.0) }).unwrap_or_default();
            if let Some(agent) =
                classify_open_window_with_options(&owner, &title, include_chat_apps())
            {
                if !agents.iter().any(|open| open.provider == agent.provider) {
                    agents.push(agent);
                }
            }
        }
        Some(agents)
    }

    pub fn scan() -> Vec<OpenAgent> {
        collect().unwrap_or_default()
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        extern "C" {
            fn CFNumberCreate(allocator: CfRef, kind: isize, value: *const c_void) -> CfRef;
            fn CFDictionaryCreate(
                allocator: CfRef,
                keys: *const CfRef,
                values: *const CfRef,
                count: isize,
                key_callbacks: CfRef,
                value_callbacks: CfRef,
            ) -> CfRef;
        }

        #[test]
        fn cf_bounds_parse_float_dimensions_and_reject_missing_or_wrong_values() {
            let width_key = OwnedCf::key("Width").unwrap();
            let height_key = OwnedCf::key("Height").unwrap();
            let keys = [width_key.0, height_key.0];
            for (width, height, expected) in [
                (1280.5f64, 820.25f64, true),
                (120.0, 100.0, true),
                (1496.0, 33.0, false),
                (54.0, 54.0, false),
                (0.0, 0.0, false),
                (f64::NAN, 820.0, false),
            ] {
                let width = OwnedCf::new(unsafe {
                    CFNumberCreate(ptr::null(), NUMBER_FLOAT64, (&width as *const f64).cast())
                })
                .unwrap();
                let height = OwnedCf::new(unsafe {
                    CFNumberCreate(ptr::null(), NUMBER_FLOAT64, (&height as *const f64).cast())
                })
                .unwrap();
                let values = [width.0, height.0];
                // Null callbacks borrow these exact keys/values; all outlive the dictionary.
                let bounds = OwnedCf::new(unsafe {
                    CFDictionaryCreate(
                        ptr::null(),
                        keys.as_ptr(),
                        values.as_ptr(),
                        2,
                        ptr::null(),
                        ptr::null(),
                    )
                })
                .unwrap();
                assert_eq!(
                    real_window_bounds(bounds.0, width_key.0, height_key.0),
                    expected
                );
            }
            let text = OwnedCf::key("1280").unwrap();
            let values = [text.0, text.0];
            for count in [0, 1, 2] {
                let bounds = OwnedCf::new(unsafe {
                    CFDictionaryCreate(
                        ptr::null(),
                        keys.as_ptr(),
                        values.as_ptr(),
                        count,
                        ptr::null(),
                        ptr::null(),
                    )
                })
                .unwrap();
                assert!(!real_window_bounds(bounds.0, width_key.0, height_key.0));
            }
            assert!(!real_window_bounds(ptr::null(), width_key.0, height_key.0));
            assert!(!real_window_bounds(text.0, width_key.0, height_key.0));
            assert_eq!(float(text.0), None);
            assert_eq!(float(ptr::null()), None);
        }

        #[test]
        fn cf_strings_preserve_empty_chinese_and_long_window_titles() {
            for title in [
                String::new(),
                "项目 — Claude Code".into(),
                "猫咪窗口🙂".repeat(200),
            ] {
                let value = OwnedCf::key(&title).unwrap();
                assert_eq!(string(value.0), Some(title));
                assert!(number(value.0).is_none());
            }
        }

        #[test]
        fn cf_guards_and_readers_reject_null_without_releasing_it() {
            assert!(OwnedCf::new(ptr::null()).is_none());
            assert!(string(ptr::null()).is_none());
            assert!(number(ptr::null()).is_none());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn meeting_classifier_detects_hosts_and_call_titles_without_chat_false_positives() {
        for owner in [
            "zoom.us",
            "CptHost",
            "C:\\Apps\\wemeetapp.exe",
            "TencentMeeting",
            "腾讯会议",
            "Feishu Meetings",
            "飞书会议",
            "Lark Meetings",
            "OBS",
            "obs64.exe",
        ] {
            assert!(is_meeting_window(owner, ""), "{owner}");
        }
        for (owner, title) in [
            ("Feishu", "设计评审 — 飞书会议"),
            ("Lark", "Weekly meeting"),
            ("ms-teams.exe", "Daily meeting | Microsoft Teams"),
            ("Microsoft Teams", "Video call"),
            ("Webex", "In a call"),
            ("Google Chrome", "Zoom Meeting"),
        ] {
            assert!(is_meeting_window(owner, title), "{owner}: {title}");
        }
        for owner in [
            "feishu",
            "lark",
            "wechat",
            "Microsoft Teams",
            "teams",
            "ms-teams",
            "Webex",
            "Code",
            "Google Chrome",
            "obsidian",
        ] {
            for title in ["", "Chat", "Home", "会议记录.txt"] {
                assert!(!is_meeting_window(owner, title), "{owner}: {title}");
            }
        }
        assert!(!is_meeting_window("zoom.us", "Zoom Workplace"));
        assert!(!is_meeting_window("zoom.us", "Home"));
    }

    #[test]
    fn chat_app_filter_is_opt_in_without_changing_raw_classification() {
        for (exe, provider) in [("ChatGPT", "chatgpt"), ("doubao", "doubao")] {
            assert!(is_chat_only_provider(provider));
            assert_eq!(classify_open_window(exe, "").unwrap().provider, provider);
            assert!(classify_open_window_with_options(exe, "", false).is_none());
            assert_eq!(
                classify_open_window_with_options(exe, "", true)
                    .unwrap()
                    .provider,
                provider
            );
        }
    }

    #[test]
    fn coding_apps_are_included_with_either_chat_preference() {
        for (exe, provider) in [
            ("Codex", "codex"),
            ("Claude", "claude"),
            ("DeepSeek Harness", "dsh"),
            ("Antigravity", "gemini"),
        ] {
            assert!(!is_chat_only_provider(provider));
            for include in [false, true] {
                assert_eq!(
                    classify_open_window_with_options(exe, "", include)
                        .unwrap()
                        .provider,
                    provider
                );
            }
        }
        assert!(classify_open_window_with_options("chrome", "ChatGPT", true).is_none());
    }

    #[test]
    fn resyncing_filtered_presence_prunes_chat_standby_without_dropping_coding_apps() {
        let path = std::env::temp_dir().join(format!(
            "bosscat-chat-filter-{}-{}.json",
            std::process::id(),
            crate::state::now_ms()
        ));
        let mut hub = crate::state::SessionHub::new(path.clone());
        let agents = |include| {
            ["ChatGPT", "doubao", "Codex"]
                .into_iter()
                .filter_map(|exe| classify_open_window_with_options(exe, "", include))
                .collect()
        };
        hub.sync_presence(agents(true), 1000);
        assert_eq!(hub.list().len(), 3);
        hub.sync_presence(agents(false), 1001);
        let remaining = hub.list();
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, "codex-presence");
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn windows_deepseek_installers_match_executables_without_app_titles() {
        for exe in [
            "DeepSeek Harness.exe",
            r"C:\Program Files\DeepSeek Harness\DeepSeek Harness.exe",
            "deepseek-desktop.exe",
            "AiDSH.exe",
        ] {
            for title in ["My project", "", "Claude Codex notes"] {
                let agent = classify_desktop_window(exe, title).unwrap();
                assert_eq!(agent.provider, "dsh", "{exe}: {title}");
                assert_eq!(agent.name, "DSH");
                assert_eq!(
                    agent.window_hint,
                    if title.is_empty() { "DSH" } else { title }
                );
            }
        }
    }

    #[test]
    fn windows_terminal_and_editor_hosts_classify_ai_session_titles() {
        for exe in [
            "WindowsTerminal.exe",
            "wt.exe",
            "powershell.exe",
            "pwsh.exe",
            "cmd.exe",
            "conhost.exe",
            "wezterm.exe",
            "wezterm-gui.exe",
            "alacritty.exe",
            "warp.exe",
            "kitty.exe",
            "hyper.exe",
            "tabby.exe",
            "mintty.exe",
            "Code.exe",
        ] {
            for (title, provider) in [
                ("my-repo — Codex CLI", "codex"),
                ("Windows PowerShell - codex", "codex"),
                ("my-repo — dsh session", "dsh"),
                ("my-repo — DeepSeek Harness", "dsh"),
                ("my-repo — Claude Code", "claude"),
                ("my-repo — OpenCode session", "opencode"),
                ("my-repo — Kimi Code", "kimi"),
                ("my-repo — Qwen Code", "qwen"),
            ] {
                let agent = classify_desktop_window(exe, title).unwrap();
                assert_eq!(agent.provider, provider, "{exe}: {title}");
                assert_eq!(agent.window_hint, title);
            }
            for title in ["Editor", "my-repo — pwsh", "Windows PowerShell", "", "  "] {
                assert!(
                    classify_desktop_window(exe, title).is_none(),
                    "{exe}: {title}"
                );
            }
        }
    }

    #[test]
    fn identifies_real_windows_desktop_processes() {
        for (exe, title, provider, name) in [
            (
                "Antigravity.exe",
                "前端 - Ai获客助手 - Antigravity",
                "gemini",
                "Gemini",
            ),
            (
                "DeepSeek Harness.exe",
                "获客助手 — DeepSeek Harness",
                "dsh",
                "DSH",
            ),
            ("ChatGPT.exe", "ChatGPT", "chatgpt", "ChatGPT"),
            ("ChatGPT-desktop.exe", "Conversation", "chatgpt", "ChatGPT"),
        ] {
            let agent =
                classify_open_window(exe, title).unwrap_or_else(|| panic!("{exe}: {title}"));
            assert_eq!(agent.provider, provider, "{exe}");
            assert_eq!(agent.name, name, "{exe}");
            assert_eq!(agent.window_hint, title, "{exe}");
        }
    }

    #[test]
    fn identifies_dedicated_apps_by_executable() {
        for (exe, provider, name) in [
            ("codex", "codex", "Codex"),
            ("AiDSH", "dsh", "DSH"),
            ("dsh-desktop", "dsh", "DSH"),
            ("WorkBuddy-desktop", "workbuddy", "WorkBuddy"),
            ("claude", "claude", "Claude Code"),
            ("Cursor", "cursor", "Cursor"),
            ("windsurf", "windsurf", "Windsurf"),
            ("Antigravity", "gemini", "Gemini"),
            ("opencode", "opencode", "OpenCode"),
            ("trae", "trae", "Trae"),
            ("kiro", "kiro", "Kiro"),
            ("kimi", "kimi", "Kimi"),
            ("qwen", "qwen", "Qwen"),
            ("doubao", "doubao", "Doubao"),
        ] {
            let agent = classify_open_window(exe, "My project").unwrap();
            assert_eq!(agent.provider, provider, "{exe}");
            assert_eq!(agent.name, name);
            assert_eq!(agent.window_hint, "My project");
        }
    }

    #[test]
    fn identifies_unambiguous_desktop_titles() {
        for (title, provider) in [
            ("Codex", "codex"),
            ("Codex - Project", "codex"),
            ("Project — Codex", "codex"),
            ("DSH - Project", "dsh"),
            ("DeepSeek", "dsh"),
            ("WorkBuddy", "workbuddy"),
            ("Claude", "claude"),
            ("Claude Code", "claude"),
            ("Project - Cursor", "cursor"),
            ("Windsurf", "windsurf"),
            ("Project - Antigravity", "gemini"),
            ("OpenCode", "opencode"),
            ("Project - Trae", "trae"),
            ("Kiro", "kiro"),
        ] {
            assert_eq!(
                classify_open_window("desktop-host", title)
                    .unwrap()
                    .provider,
                provider,
                "{title}"
            );
        }
    }

    #[test]
    fn orchestrator_windows_do_not_create_agents() {
        for exe in [
            "t3",
            "t3code.exe",
            "t3-code",
            "T3 Code.exe",
            "T3 Code (Beta).exe",
        ] {
            for title in ["T3 Code (Beta)", "My project", "Codex", "Claude"] {
                assert!(classify_open_window(exe, title).is_none(), "{exe}: {title}");
            }
        }
        for title in ["T3 Code", "T3 Code (Beta)", "Project - T3 Code"] {
            assert!(classify_open_window("desktop-host", title).is_none());
        }
    }

    #[test]
    fn excludes_self_browsers_and_explorer_regardless_of_title() {
        for exe in [
            "BossCat.exe",
            "bosscat-dev",
            "explorer.exe",
            "chrome.exe",
            "msedge.exe",
            "firefox",
            "brave",
            "opera",
            "vivaldi",
            "arc",
        ] {
            for title in [
                "Codex",
                "DSH",
                "DeepSeek",
                "Claude",
                "T3 Code",
                "WorkBuddy",
                "ChatGPT",
            ] {
                assert!(classify_open_window(exe, title).is_none(), "{exe}: {title}");
            }
        }
        assert!(classify_open_window("codex", "BossCat — Codex").is_none());
        assert!(classify_open_window(r"C:\Apps\BossCat\bosscat.exe", "Claude").is_none());
    }

    #[test]
    fn executable_identity_beats_document_titles_and_unknown_titles_are_ignored() {
        assert_eq!(
            classify_open_window("cursor", "Codex - project")
                .unwrap()
                .provider,
            "cursor"
        );
        for title in [
            "Editor",
            "Codexify",
            "My Codex notes",
            "Kimi",
            "Qwen",
            "Doubao",
            "",
        ] {
            assert!(classify_open_window("unknown", title).is_none(), "{title}");
        }
        assert_eq!(
            classify_open_window("codex", "").unwrap().window_hint,
            "Codex"
        );
    }

    #[test]
    fn scan_returns_at_most_one_agent_per_provider() {
        let agents = scan_open_agents();
        let providers: std::collections::HashSet<_> =
            agents.iter().map(|agent| &agent.provider).collect();
        assert_eq!(agents.len(), providers.len());
        #[cfg(not(any(windows, target_os = "macos")))]
        assert!(agents.is_empty());
    }

    #[test]
    fn identifies_macos_application_owner_names_even_without_titles() {
        for (owner, provider, name) in [
            ("Claude", "claude", "Claude Code"),
            ("Codex", "codex", "Codex"),
            ("Cursor", "cursor", "Cursor"),
            ("WorkBuddy", "workbuddy", "WorkBuddy"),
            ("Windsurf", "windsurf", "Windsurf"),
            ("Antigravity", "gemini", "Gemini"),
            ("Trae", "trae", "Trae"),
            ("Kiro", "kiro", "Kiro"),
            ("OpenCode", "opencode", "OpenCode"),
            ("DeepSeek Harness", "dsh", "DSH"),
        ] {
            for title in ["", "  ", "我的项目"] {
                let agent = classify_macos_window(owner, title).unwrap();
                assert_eq!(agent.provider, provider, "{owner}: {title}");
                assert_eq!(agent.name, name);
                assert_eq!(
                    agent.window_hint,
                    if title.trim().is_empty() { name } else { title }
                );
            }
        }
    }

    #[test]
    fn classifies_ai_sessions_in_macos_terminal_owner_names() {
        for owner in [
            "Terminal",
            "iTerm2",
            "Ghostty",
            "Warp",
            "kitty",
            "Alacritty",
            "WezTerm",
            "wezterm-gui",
            "Hyper",
            "Tabby",
            "Code",
            "Visual Studio Code",
            "Electron",
        ] {
            for (title, provider) in [
                ("项目 — CLAUDE Code", "claude"),
                ("项目 — Codex CLI", "codex"),
                ("项目 — dsh", "dsh"),
                ("项目 — opencode session", "opencode"),
                ("项目 — kimi code", "kimi"),
                ("项目 — qwen code", "qwen"),
            ] {
                let agent = classify_macos_window(owner, title).unwrap();
                assert_eq!(agent.provider, provider, "{owner}: {title}");
                assert_eq!(agent.window_hint, title);
            }
            for title in ["", "  ", "项目 — zsh", "Editor", "Cursor notes"] {
                assert!(
                    classify_macos_window(owner, title).is_none(),
                    "{owner}: {title}"
                );
            }
        }
    }

    #[test]
    fn macos_owner_identity_keeps_priority_over_other_ai_document_titles() {
        assert_eq!(
            classify_macos_window("Cursor", "Claude Codex notes")
                .unwrap()
                .provider,
            "cursor"
        );
        assert_eq!(
            classify_macos_window("DeepSeek Harness", "Claude Codex notes")
                .unwrap()
                .provider,
            "dsh"
        );
        assert_eq!(
            classify_macos_window("Terminal", "Codex Claude dsh")
                .unwrap()
                .provider,
            "codex"
        );
    }

    #[test]
    fn real_window_bounds_reject_placeholders_and_invalid_dimensions() {
        for (width, height) in [
            (1496.0, 33.0),
            (54.0, 54.0),
            (0.0, 0.0),
            (119.99, 100.0),
            (120.0, 99.99),
            (f64::NAN, 820.0),
            (1280.0, f64::NAN),
            (f64::INFINITY, 820.0),
            (1280.0, f64::NEG_INFINITY),
        ] {
            assert!(!is_real_window_bounds(width, height), "{width}x{height}");
        }
        for (width, height) in [
            (1280.0, 820.0),
            (1100.0, 780.0),
            (500.0, 500.0),
            (120.0, 100.0),
        ] {
            assert!(is_real_window_bounds(width, height), "{width}x{height}");
        }
    }

    #[test]
    fn excludes_macos_view_services_even_with_ai_titles() {
        for owner in [
            "CursorUIViewService",
            "cursoruiviewservice",
            "ClaudeUIViewService",
        ] {
            for title in ["Cursor", "Codex", "DeepSeek Harness", ""] {
                assert!(
                    classify_macos_window(owner, title).is_none(),
                    "{owner}: {title}"
                );
            }
        }
    }

    #[test]
    fn excludes_macos_browsers_system_apps_and_self() {
        for owner in [
            "Safari",
            "Google Chrome",
            "Firefox",
            "Arc",
            "Brave Browser",
            "Microsoft Edge",
            "Finder",
            "Preview",
            "SystemUIServer",
            "Control Center",
            "WindowServer",
            "Dock",
            "T3 Code",
            "T3 Code (Beta)",
            "BossCat",
            "bosscat-dev",
        ] {
            for title in ["", "Codex", "Claude Code", "WorkBuddy", "Qwen"] {
                assert!(
                    classify_macos_window(owner, title).is_none(),
                    "{owner}: {title}"
                );
            }
        }
        assert!(classify_macos_window("Claude", "BossCat — Claude").is_none());
    }
}
