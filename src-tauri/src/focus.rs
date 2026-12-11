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
    let mut queries = Vec::new();
    for query in project
        .into_iter()
        .chain(hint)
        .chain(Some(provider))
        .chain(defaults.iter().copied())
    {
        let query = query.trim().to_lowercase();
        if !query.is_empty() && !queries.contains(&query) {
            queries.push(query);
        }
    }
    queries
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
    #[cfg(not(windows))]
    {
        let _ = (window_hint, provider, project);
        Err("Window focusing is currently supported on Windows only.".into())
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
        assert_eq!(
            focus_keywords(Some("DSH"), "dsh", None),
            ["dsh", "deepseek", "windows terminal"]
        );
        assert_eq!(focus_keywords(None, "workbuddy", None), ["workbuddy"]);
    }
}

#[cfg(windows)]
mod windows {
    use std::ffi::c_void;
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
    }
    struct Search {
        queries: Vec<String>,
        best: Option<(usize, Hwnd, String)>,
    }
    fn score_title(title: &str, queries: &[String]) -> usize {
        let title = title.to_lowercase();
        let matches: Vec<_> = queries
            .iter()
            .enumerate()
            .filter(|(_, query)| title.contains(query.as_str()))
            .collect();
        matches
            .first()
            .map(|(index, _)| (queries.len() - index) * 100 + matches.len())
            .unwrap_or(0)
    }
    unsafe extern "system" fn visit(window: Hwnd, data: isize) -> i32 {
        if IsWindowVisible(window) == 0 {
            return 1;
        }
        let len = GetWindowTextLengthW(window);
        if len <= 0 || len > 32768 {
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
        let score = score_title(&title, &search.queries);
        if score > 0 && search.best.as_ref().is_none_or(|b| score > b.0) {
            search.best = Some((score, window, title));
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
                score_title("bosscat — Codex", &queries)
                    > score_title("Codex — PowerShell", &queries)
            );
            assert_eq!(score_title("Unrelated", &queries), 0);
        }
    }
}
