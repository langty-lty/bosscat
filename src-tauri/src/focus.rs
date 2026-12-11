#[cfg(any(windows, target_os = "macos", test))]
fn focus_keywords(hint: Option<&str>, provider: &str, project: Option<&str>) -> Vec<String> {
    let defaults: &[&str] = match provider {
        "codex" => &[
            "Codex",
            "T3 Code",
            "Windows Terminal",
            "PowerShell",
            "Visual Studio Code",
        ],
        "claude" => &[
            "Claude",
            "Windows Terminal",
            "PowerShell",
            "Visual Studio Code",
        ],
        "t3" | "gemini" => &["T3 Code", "Antigravity", "Visual Studio Code"],
        "cursor" => &["Cursor"],
        "dsh" => &["DSH", "DeepSeek", "Windows Terminal"],
        "workbuddy" => &["WorkBuddy"],
        _ => &[],
    };
    #[cfg(target_os = "macos")]
    let macos_defaults = macos_focus_defaults(provider);
    #[cfg(not(target_os = "macos"))]
    let macos_defaults: &[&str] = &[];
    #[cfg(windows)]
    let windows_defaults = windows_focus_defaults(provider);
    #[cfg(not(windows))]
    let windows_defaults: &[&str] = &[];
    let mut queries = Vec::new();
    for query in project
        .into_iter()
        .chain(hint)
        .chain(Some(provider))
        .chain(defaults.iter().copied())
        .chain(macos_defaults.iter().copied())
        .chain(windows_defaults.iter().copied())
    {
        let query = query.trim().to_lowercase();
        if !query.is_empty() && !queries.contains(&query) {
            queries.push(query);
        }
    }
    queries
}

#[cfg(any(windows, test))]
fn windows_focus_defaults(provider: &str) -> &'static [&'static str] {
    match provider {
        "dsh" => &[
            "DeepSeek Harness",
            "Windows Terminal",
            "WindowsTerminal",
            "wt",
            "PowerShell",
            "pwsh",
            "Command Prompt",
            "cmd",
            "conhost",
            "WezTerm",
            "wezterm-gui",
            "Alacritty",
            "Warp",
            "kitty",
            "Hyper",
            "Tabby",
            "mintty",
            "Visual Studio Code",
            "Code",
        ],
        "codex" | "claude" | "opencode" | "kimi" | "qwen" => &[
            "Windows Terminal",
            "WindowsTerminal",
            "wt",
            "PowerShell",
            "pwsh",
            "Command Prompt",
            "cmd",
            "conhost",
            "WezTerm",
            "wezterm-gui",
            "Alacritty",
            "Warp",
            "kitty",
            "Hyper",
            "Tabby",
            "mintty",
            "Visual Studio Code",
            "Code",
        ],
        _ => &[],
    }
}

#[cfg(any(windows, test))]
fn score_windows_candidate(exe_stem: Option<&str>, title: &str, queries: &[String]) -> usize {
    if exe_stem.is_some_and(crate::presence::excluded_executable) {
        return 0;
    }
    let exe = exe_stem.unwrap_or_default().to_lowercase();
    let exe = exe.rsplit(['/', '\\']).next().unwrap_or_default();
    let exe = exe.strip_suffix(".exe").unwrap_or(exe);
    let title = title.to_lowercase();
    let mut first_match = None;
    let mut matches = 0;
    for (index, query) in queries.iter().enumerate() {
        let query = query.trim().to_lowercase();
        if query.is_empty() {
            continue;
        }
        let title_matched = title.contains(&query);
        if title_matched || exe.contains(&query) {
            first_match.get_or_insert((index, title_matched));
            matches += 1;
        }
    }
    first_match
        .map(|(index, title_matched)| {
            (queries.len() - index) * 100 + matches * 2 + usize::from(title_matched)
        })
        .unwrap_or(0)
}

#[cfg(any(target_os = "macos", test))]
fn macos_focus_defaults(provider: &str) -> &'static [&'static str] {
    match provider {
        "codex" | "claude" | "dsh" | "opencode" | "kimi" | "qwen" => &[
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
        ],
        "t3" => &["T3 Code"],
        "gemini" => &["Antigravity", "Code"],
        "cursor" => &["Cursor"],
        "workbuddy" => &["WorkBuddy"],
        "windsurf" => &["Windsurf"],
        "trae" => &["Trae"],
        "kiro" => &["Kiro"],
        _ => &[],
    }
}

#[cfg(any(target_os = "macos", test))]
#[derive(Clone, Debug, PartialEq)]
struct MacWindow {
    owner_name: String,
    owner_pid: i32,
    title: String,
    on_screen: bool,
}

#[cfg(any(target_os = "macos", test))]
fn select_best_window<'a>(windows: &'a [MacWindow], queries: &[String]) -> Option<&'a MacWindow> {
    let mut best = None;
    let mut best_score = None;
    for window in windows {
        if window.owner_pid <= 0
            || window.owner_pid as u32 == std::process::id()
            || crate::presence::excluded_macos_owner(&window.owner_name)
            || window.title.trim().eq_ignore_ascii_case("BossCat")
        {
            continue;
        }
        let owner = window.owner_name.to_lowercase();
        let title = window.title.to_lowercase();
        let mut first_match = None;
        let mut matches = 0;
        for (index, query) in queries.iter().enumerate() {
            let query = query.trim().to_lowercase();
            if query.is_empty() {
                continue;
            }
            let title_match = !title.trim().is_empty() && title.contains(&query);
            let owner_match = owner.contains(&query);
            if title_match || owner_match {
                matches += 1;
                // A title match wins over an owner-only match at the same query index.
                let quality = usize::from(title_match) * 2 + usize::from(owner_match);
                first_match.get_or_insert((queries.len() - index, quality));
            }
        }
        if let Some((priority, quality)) = first_match {
            let score = (priority, quality, matches, window.on_screen);
            if best_score.map_or(true, |previous| score > previous) {
                best_score = Some(score);
                best = Some(window);
            }
        }
    }
    best
}

pub fn focus_window(
    window_hint: Option<&str>,
    provider: &str,
    project: Option<&str>,
) -> Result<String, String> {
    #[cfg(windows)]
    {
        windows::focus(window_hint, provider, project)
    }
    #[cfg(target_os = "macos")]
    {
        macos::focus(window_hint, provider, project)
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = (window_hint, provider, project);
        Err("Window focusing is currently supported on Windows and macOS only.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn arbitrary_providers_use_project_hint_and_provider_keywords() {
        assert_eq!(
            focus_keywords(Some("MyCI Window"), "myci", Some("project")),
            ["project", "myci window", "myci"]
        );
        assert_eq!(focus_keywords(None, "custom-bot", None), ["custom-bot"]);
        #[cfg(not(target_os = "macos"))]
        assert!(focus_keywords(Some("DSH"), "dsh", None).starts_with(&[
            "dsh".into(),
            "deepseek".into(),
            "windows terminal".into(),
        ]));
        assert_eq!(focus_keywords(None, "workbuddy", None), ["workbuddy"]);
    }

    #[test]
    fn windows_defaults_cover_modern_terminals_and_deepseek_harness() {
        for provider in ["codex", "claude", "dsh", "opencode", "kimi", "qwen"] {
            for name in [
                "Windows Terminal",
                "WindowsTerminal",
                "PowerShell",
                "Command Prompt",
                "WezTerm",
                "Alacritty",
                "Warp",
                "Visual Studio Code",
            ] {
                assert!(
                    windows_focus_defaults(provider).contains(&name),
                    "{provider}: {name}"
                );
            }
        }
        assert!(windows_focus_defaults("dsh").contains(&"DeepSeek Harness"));
        assert!(windows_focus_defaults("custom-bot").is_empty());
    }

    #[cfg(windows)]
    #[test]
    fn windows_keywords_append_defaults_and_preserve_project_hint_priority() {
        let queries = focus_keywords(Some("Session"), "dsh", Some("项目"));
        assert_eq!(
            &queries[..5],
            ["项目", "session", "dsh", "deepseek", "windows terminal"]
        );
        for name in windows_focus_defaults("dsh") {
            assert!(queries.contains(&name.to_lowercase()), "{name}");
        }
    }

    #[test]
    fn windows_scores_exclude_browsers_explorer_and_bosscat_even_for_project_titles() {
        let queries = vec!["my-repo".into(), "codex".into(), "deepseek".into()];
        for exe in [
            "chrome.exe",
            "MSEDGE.EXE",
            "firefox.exe",
            "brave.exe",
            "opera.exe",
            "vivaldi.exe",
            "arc.exe",
            "explorer.exe",
            "bosscat.exe",
            "BossCat-dev.EXE",
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            "T3 Code.exe",
        ] {
            assert_eq!(
                score_windows_candidate(Some(exe), "my-repo — Codex DeepSeek", &queries),
                0,
                "{exe}"
            );
        }
    }

    #[test]
    fn windows_project_titles_outweigh_generic_terminal_matches() {
        let queries = vec!["bosscat".into(), "codex".into(), "powershell".into()];
        assert!(
            score_windows_candidate(Some("pwsh.exe"), "bosscat — session", &queries)
                > score_windows_candidate(Some("powershell.exe"), "Codex — PowerShell", &queries)
        );
        assert_eq!(
            score_windows_candidate(Some("unknown.exe"), "Unrelated", &queries),
            0
        );
    }

    #[test]
    fn windows_executables_match_project_only_and_empty_titles() {
        for (exe, query) in [
            ("DeepSeek Harness.exe", "deepseek harness"),
            ("Codex.EXE", "codex"),
            ("claude.exe", "claude"),
            ("cursor.exe", "cursor"),
            (r"C:\Apps\Cursor\Cursor.exe", "cursor"),
        ] {
            for title in ["我的项目", ""] {
                assert!(
                    score_windows_candidate(Some(exe), title, &[query.into()]) > 0,
                    "{exe}: {title}"
                );
            }
        }
        assert_eq!(
            score_windows_candidate(Some("codex.exe"), "My project", &[".exe".into()]),
            0
        );
    }

    #[test]
    fn windows_terminal_executables_match_defaults_without_application_titles() {
        let queries: Vec<_> = windows_focus_defaults("codex")
            .iter()
            .map(|name| name.to_string())
            .collect();
        for exe in [
            "WindowsTerminal.exe",
            "wt.exe",
            "powershell.exe",
            "pwsh.exe",
            "cmd.exe",
            "conhost.exe",
            "wezterm-gui.exe",
            "alacritty.exe",
            "warp.exe",
            "code.exe",
        ] {
            assert!(
                score_windows_candidate(Some(exe), "My project", &queries) > 0,
                "{exe}"
            );
        }
    }

    #[test]
    fn windows_title_matches_win_equal_query_executable_ties() {
        let queries = vec!["codex".into()];
        assert!(
            score_windows_candidate(Some("pwsh"), "Codex", &queries)
                > score_windows_candidate(Some("codex"), "Other", &queries)
        );
        assert!(
            score_windows_candidate(Some("pwsh"), "Codex", &queries)
                > score_windows_candidate(Some("codex"), "", &queries)
        );
    }

    #[test]
    fn windows_scores_normalize_queries_and_ignore_empty_or_unmatched_queries() {
        assert!(score_windows_candidate(None, "项目 — Codex", &[" CODEX ".into()]) > 0);
        assert_eq!(score_windows_candidate(Some("codex.exe"), "Codex", &[]), 0);
        assert_eq!(
            score_windows_candidate(Some("codex.exe"), "Codex", &[" ".into()]),
            0
        );
        assert_eq!(score_windows_candidate(None, "", &["codex".into()]), 0);
        assert_eq!(
            score_windows_candidate(None, "Editor", &["codex".into()]),
            0
        );
    }

    fn window(owner: &str, title: &str) -> MacWindow {
        MacWindow {
            owner_name: owner.into(),
            owner_pid: if std::process::id() == 1 { 2 } else { 1 },
            title: title.into(),
            on_screen: true,
        }
    }

    #[test]
    fn macos_terminal_defaults_cover_common_terminal_and_editor_names() {
        for provider in ["codex", "claude", "dsh", "opencode", "kimi", "qwen"] {
            for name in ["Terminal", "iTerm2", "Ghostty", "Warp", "Code"] {
                assert!(
                    macos_focus_defaults(provider).contains(&name),
                    "{provider}: {name}"
                );
            }
        }
        assert!(macos_focus_defaults("custom-bot").is_empty());
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_keywords_append_defaults_and_preserve_project_hint_priority() {
        let queries = focus_keywords(Some("Session"), "dsh", Some("项目"));
        assert_eq!(
            &queries[..5],
            ["项目", "session", "dsh", "deepseek", "windows terminal"]
        );
        for keyword in ["terminal", "iterm2", "ghostty", "warp", "code"] {
            assert!(queries.iter().any(|query| query == keyword));
        }
    }

    #[test]
    fn macos_project_titles_outweigh_generic_terminal_owners() {
        let windows = vec![
            window("Terminal", "Codex"),
            window("Ghostty", "我的项目 — Claude"),
        ];
        let queries = vec!["我的项目".into(), "codex".into(), "terminal".into()];
        assert_eq!(select_best_window(&windows, &queries), Some(&windows[1]));
    }

    #[test]
    fn macos_hint_titles_outweigh_application_defaults() {
        let windows = vec![
            window("Codex", "Other project"),
            window("iTerm2", "My session"),
        ];
        let queries = focus_keywords(Some("My session"), "codex", None);
        assert_eq!(select_best_window(&windows, &queries), Some(&windows[1]));
    }

    #[test]
    fn macos_empty_titles_can_match_application_names() {
        let windows = vec![window("Finder", ""), window("cOdEx", "")];
        let queries = vec!["CODEX".into()];
        assert_eq!(select_best_window(&windows, &queries), Some(&windows[1]));
    }

    #[test]
    fn macos_query_order_precedes_match_count() {
        let windows = vec![
            window("Claude", "Hint"),
            window("Codex Terminal", "Codex Terminal"),
        ];
        let queries = vec!["hint".into(), "codex".into(), "terminal".into()];
        assert_eq!(select_best_window(&windows, &queries), Some(&windows[0]));
    }

    #[test]
    fn macos_title_matches_win_owner_only_ties_and_keep_frontmost_ties() {
        let windows = vec![
            window("Codex", ""),
            window("Terminal", "Codex session"),
            window("Terminal", "Another Codex session"),
        ];
        assert_eq!(
            select_best_window(&windows, &["codex".into()]),
            Some(&windows[1])
        );
        let windows = vec![window("Terminal", "Codex"), window("Codex", "Codex")];
        assert_eq!(
            select_best_window(&windows, &["codex".into()]),
            Some(&windows[1])
        );
    }

    #[test]
    fn macos_excludes_bosscat_owners_and_its_own_process() {
        let mut own_process = window("Terminal", "Codex");
        own_process.owner_pid = std::process::id() as i32;
        let windows = vec![
            window("BossCat", "Codex"),
            window("BOSSCAT-dev", "Codex"),
            own_process,
            window("Electron", "BossCat"),
            window("Codex", "bosscat — Codex"),
        ];
        assert_eq!(
            select_best_window(&windows, &["codex".into()]),
            Some(&windows[4])
        );
    }

    #[test]
    fn macos_background_applications_and_terminal_sessions_remain_matchable() {
        for (owner, title, provider) in [
            ("DeepSeek Harness", "", "dsh"),
            ("Cursor", "My project", "cursor"),
            ("Terminal", "DSH session", "dsh"),
        ] {
            let mut background = window(owner, title);
            background.on_screen = false;
            let windows = vec![window("Claude", "Unrelated"), background];
            assert_eq!(
                select_best_window(&windows, &focus_keywords(None, provider, None)),
                Some(&windows[1]),
                "{owner}: {title}"
            );
        }
    }

    #[test]
    fn macos_on_screen_windows_win_only_equal_score_ties() {
        let mut background = window("DeepSeek Harness", "Project");
        background.on_screen = false;
        let windows = vec![
            background,
            window("DeepSeek Harness", "Project"),
            window("DeepSeek Harness", "Project"),
        ];
        let queries = focus_keywords(None, "dsh", None);
        assert!(std::ptr::eq(
            select_best_window(&windows, &queries).unwrap(),
            &windows[1]
        ));
        let queries = vec!["project".into(), "deepseek".into()];
        let mut windows = windows;
        windows[0].title = "Project".into();
        windows[1].title = "Other".into();
        windows[2].title = "Other".into();
        assert!(std::ptr::eq(
            select_best_window(&windows, &queries).unwrap(),
            &windows[0]
        ));
        windows[1].on_screen = false;
        windows[2].on_screen = false;
        assert!(std::ptr::eq(
            select_best_window(&windows, &["deepseek".into()]).unwrap(),
            &windows[0]
        ));
    }

    #[test]
    fn macos_view_services_cannot_win_cursor_matches() {
        let windows = vec![
            window("CursorUIViewService", "Cursor"),
            window("Cursor", "My project"),
        ];
        assert_eq!(
            select_best_window(&windows, &focus_keywords(None, "cursor", None)),
            Some(&windows[1])
        );
        assert!(select_best_window(&windows[..1], &["cursor".into()]).is_none());
    }

    #[test]
    fn macos_unmatched_or_empty_queries_return_none() {
        let windows = vec![window("Finder", "Documents"), window("Terminal", "")];
        assert!(select_best_window(&windows, &["claude".into()]).is_none());
        assert!(select_best_window(&windows, &[]).is_none());
        assert!(select_best_window(&windows, &["  ".into()]).is_none());
        assert!(select_best_window(&[], &["codex".into()]).is_none());
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use super::{focus_keywords, select_best_window, MacWindow};
    use crate::presence::{excluded_macos_owner, is_real_window_bounds};
    use std::{ffi::c_void, os::raw::c_char, process::Command, ptr};

    type CfRef = *const c_void;
    const UTF8: u32 = 0x0800_0100;
    const NUMBER_SINT32: isize = 3;
    const NUMBER_FLOAT64: isize = 6;
    // Background, minimized and other-Space windows must remain focus candidates.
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
        fn CFBooleanGetTypeID() -> usize;
        fn CFBooleanGetValue(value: CfRef) -> u8;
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

    fn boolean(value: CfRef) -> Option<bool> {
        if value.is_null() {
            None
        } else if unsafe { CFGetTypeID(value) == CFBooleanGetTypeID() } {
            Some(unsafe { CFBooleanGetValue(value) != 0 })
        } else {
            number(value).map(|number| number != 0)
        }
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

    fn collect() -> Option<Vec<MacWindow>> {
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
        let on_screen_key = OwnedCf::key("kCGWindowIsOnscreen")?;
        let mut result = Vec::new();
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
            if excluded_macos_owner(&owner) || title.trim().eq_ignore_ascii_case("BossCat") {
                continue;
            }
            result.push(MacWindow {
                owner_name: owner,
                owner_pid: pid,
                title,
                on_screen: boolean(unsafe { CFDictionaryGetValue(window, on_screen_key.0) })
                    .unwrap_or(false),
            });
        }
        Some(result)
    }

    const FOCUS_PROCESS_SCRIPT: &str = r#"on run argv
    set targetPID to (item 1 of argv) as integer
    set targetTitle to item 2 of argv
    tell application "System Events"
        set targetProcess to first application process whose unix id is targetPID
        set frontmost of targetProcess to true
        if targetTitle is not "" then
            try
                tell targetProcess
                    set targetWindow to first window whose name is targetTitle
                    try
                        set value of attribute "AXMinimized" of targetWindow to false
                    end try
                    perform action "AXRaise" of targetWindow
                end tell
            end try
        end if
    end tell
end run"#;

    const ACTIVATE_APP_SCRIPT: &str = r#"on run argv
    tell application (item 1 of argv) to activate
end run"#;

    fn run_script(script: &str, arguments: &[&str]) -> Result<(), String> {
        // Runtime values remain argv data, including quotes, newlines and backslashes.
        let output = Command::new("/usr/bin/osascript")
            .arg("-e")
            .arg(script)
            .arg("--")
            .args(arguments)
            .output()
            .map_err(|error| format!("Could not run macOS window activation: {error}"))?;
        if output.status.success() {
            Ok(())
        } else {
            let detail = String::from_utf8_lossy(&output.stderr);
            Err(format!("osascript {}: {}", output.status, detail.trim()))
        }
    }

    pub fn focus(
        hint: Option<&str>,
        provider: &str,
        project: Option<&str>,
    ) -> Result<String, String> {
        let queries = focus_keywords(hint, provider, project);
        let windows = collect()
            .ok_or_else(|| "Could not enumerate macOS application windows.".to_string())?;
        let window = select_best_window(&windows, &queries)
            .ok_or("No matching agent window found. Open your agent or terminal and try again.")?;
        let label = if window.title.trim().is_empty() {
            &window.owner_name
        } else {
            &window.title
        };
        let pid = window.owner_pid.to_string();
        match run_script(FOCUS_PROCESS_SCRIPT, &[&pid, &window.title]) {
            Ok(()) => Ok(label.clone()),
            Err(process_error) => match run_script(ACTIVATE_APP_SCRIPT, &[&window.owner_name]) {
                Ok(()) => Ok(label.clone()),
                Err(application_error) => Err(format!(
                    "Could not focus {label}. Process activation failed: {process_error}. \
                     Application activation failed: {application_error}."
                )),
            },
        }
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
            static kCFBooleanTrue: CfRef;
            static kCFBooleanFalse: CfRef;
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
        fn cf_on_screen_accepts_booleans_and_numbers_and_defaults_missing_to_false() {
            assert_eq!(boolean(unsafe { kCFBooleanTrue }), Some(true));
            assert_eq!(boolean(unsafe { kCFBooleanFalse }), Some(false));
            for (number, expected) in [(0i32, false), (1i32, true)] {
                let value = OwnedCf::new(unsafe {
                    CFNumberCreate(ptr::null(), NUMBER_SINT32, (&number as *const i32).cast())
                })
                .unwrap();
                assert_eq!(boolean(value.0), Some(expected));
            }
            let text = OwnedCf::key("true").unwrap();
            assert_eq!(boolean(text.0), None);
            assert!(!boolean(ptr::null()).unwrap_or(false));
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

#[cfg(windows)]
mod windows {
    use super::score_windows_candidate;
    use std::{collections::HashMap, ffi::c_void};
    type Hwnd = *mut c_void;
    #[link(name = "user32")]
    extern "system" {
        fn EnumWindows(callback: unsafe extern "system" fn(Hwnd, isize) -> i32, data: isize)
            -> i32;
        fn GetWindowTextW(window: Hwnd, text: *mut u16, max: i32) -> i32;
        fn GetWindowTextLengthW(window: Hwnd) -> i32;
        fn IsWindowVisible(window: Hwnd) -> i32;
        fn IsIconic(window: Hwnd) -> i32;
        fn ShowWindow(window: Hwnd, command: i32) -> i32;
        fn SetForegroundWindow(window: Hwnd) -> i32;
        fn GetForegroundWindow() -> Hwnd;
        fn GetWindowThreadProcessId(window: Hwnd, process: *mut u32) -> u32;
        fn AttachThreadInput(from: u32, to: u32, attach: i32) -> i32;
        fn BringWindowToTop(window: Hwnd) -> i32;
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentThreadId() -> u32;
        fn OpenProcess(access: u32, inherit: i32, process: u32) -> Hwnd;
        fn QueryFullProcessImageNameW(
            process: Hwnd,
            flags: u32,
            name: *mut u16,
            size: *mut u32,
        ) -> i32;
        fn CloseHandle(handle: Hwnd) -> i32;
    }
    struct Search {
        queries: Vec<String>,
        best: Option<(usize, Hwnd, String)>,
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
                .rsplit(['/', '\\'])
                .next()
                .unwrap_or_default()
                .to_ascii_lowercase()
        })
    }
    unsafe extern "system" fn visit(window: Hwnd, data: isize) -> i32 {
        if IsWindowVisible(window) == 0 {
            return 1;
        }
        let len = GetWindowTextLengthW(window);
        if !(0..=32768).contains(&len) {
            return 1;
        }
        let mut text = vec![0u16; len as usize + 1];
        let count = GetWindowTextW(window, text.as_mut_ptr(), text.len() as i32);
        let title = String::from_utf16_lossy(&text[..count.max(0) as usize]);
        let mut process = 0;
        GetWindowThreadProcessId(window, &mut process);
        if process == std::process::id() || title.eq_ignore_ascii_case("BossCat") {
            return 1;
        }
        let search = &mut *(data as *mut Search);
        // Skip inaccessible processes: a title alone cannot rule out browser tabs.
        let Some(exe) = search
            .processes
            .entry(process)
            .or_insert_with(|| process_exe(process))
            .as_deref()
        else {
            return 1;
        };
        let score = score_windows_candidate(Some(exe), &title, &search.queries);
        if score > 0 && search.best.as_ref().is_none_or(|b| score > b.0) {
            let label = if title.trim().is_empty() {
                exe.to_string()
            } else {
                title
            };
            search.best = Some((score, window, label));
        }
        1
    }
    pub fn focus(
        hint: Option<&str>,
        provider: &str,
        project: Option<&str>,
    ) -> Result<String, String> {
        let queries = super::focus_keywords(hint, provider, project);
        let mut search = Search {
            queries,
            best: None,
            processes: HashMap::new(),
        };
        unsafe {
            EnumWindows(visit, &mut search as *mut Search as isize);
            let (_, window, title) = search.best.ok_or(
                "No matching agent window found. Open your agent or terminal and try again.",
            )?;
            if IsIconic(window) != 0 {
                ShowWindow(window, 9);
            }
            let current = GetCurrentThreadId();
            let foreground = GetWindowThreadProcessId(GetForegroundWindow(), std::ptr::null_mut());
            let attached = foreground != 0
                && foreground != current
                && AttachThreadInput(current, foreground, 1) != 0;
            BringWindowToTop(window);
            SetForegroundWindow(window);
            if attached {
                AttachThreadInput(current, foreground, 0);
            }
            if GetForegroundWindow() == window {
                Ok(title)
            } else {
                Err(format!(
                    "Windows prevented focusing {title}. Click its taskbar entry."
                ))
            }
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        #[test]
        fn project_titles_outweigh_generic_terminal_matches() {
            let queries = vec!["bosscat".into(), "codex".into(), "powershell".into()];
            assert!(
                score_windows_candidate(Some("codex"), "bosscat — Codex", &queries)
                    > score_windows_candidate(Some("powershell"), "Codex — PowerShell", &queries)
            );
            assert_eq!(score_windows_candidate(None, "Unrelated", &queries), 0);
        }
    }
}
