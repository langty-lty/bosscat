#[derive(Clone, Debug, PartialEq)]
pub struct OpenAgent {
    pub provider: String,
    pub name: String,
    pub window_hint: String,
}

fn excluded_executable(exe: &str) -> bool {
    let exe = exe.strip_suffix(".exe").unwrap_or(exe);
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
        _ if exe.contains("dsh") => Some(("dsh", "DSH")),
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

pub fn scan_open_agents() -> Vec<OpenAgent> {
    #[cfg(windows)]
    {
        windows::scan()
    }
    #[cfg(not(windows))]
    {
        Vec::new()
    }
}

#[cfg(windows)]
mod windows {
    use super::{classify_open_window, excluded_executable, OpenAgent};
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
        if let Some(agent) =
            classify_open_window(exe, &String::from_utf16_lossy(&text[..count as usize]))
        {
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

    pub fn scan() -> Vec<OpenAgent> {
        let mut scan = Scan::default();
        unsafe {
            EnumWindows(visit, &mut scan as *mut Scan as isize);
        }
        scan.agents
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
        #[cfg(not(windows))]
        assert!(agents.is_empty());
    }
}
