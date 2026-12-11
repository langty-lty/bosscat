#[cfg(any(target_os = "macos", test))]
use std::path::{Path, PathBuf};

#[cfg(any(target_os = "macos", test))]
const LAUNCH_AGENT_LABEL: &str = "dev.bosscat.desktop";

#[cfg(any(target_os = "macos", test))]
fn launch_agent_plist_path(home: &Path) -> PathBuf {
    home.join("Library/LaunchAgents/dev.bosscat.desktop.plist")
}

#[cfg(any(target_os = "macos", test))]
fn xml_escape(input: &str) -> String {
    let mut escaped = String::with_capacity(input.len());
    for character in input.chars() {
        match character {
            '&' => escaped.push_str("&amp;"),
            '<' => escaped.push_str("&lt;"),
            '>' => escaped.push_str("&gt;"),
            '"' => escaped.push_str("&quot;"),
            '\'' => escaped.push_str("&apos;"),
            _ => escaped.push(character),
        }
    }
    escaped
}

#[cfg(any(target_os = "macos", test))]
fn render_launch_agent_plist(exe_path: &Path) -> String {
    let executable = xml_escape(&exe_path.to_string_lossy());
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n\
         <!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \
         \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n\
         <plist version=\"1.0\">\n\
         <dict>\n\
             <key>Label</key><string>{LAUNCH_AGENT_LABEL}</string>\n\
             <key>ProgramArguments</key>\n\
             <array><string>{executable}</string></array>\n\
             <key>RunAtLoad</key><true/>\n\
             <key>KeepAlive</key><false/>\n\
             <key>ProcessType</key><string>Interactive</string>\n\
         </dict>\n\
         </plist>\n"
    )
}

#[cfg(any(target_os = "macos", test))]
fn plist_is_enabled_content(content: &str) -> bool {
    let compact: String = content.chars().filter(|c| !c.is_whitespace()).collect();
    content.contains(LAUNCH_AGENT_LABEL) && !compact.contains("<key>Disabled</key><true/>")
}

#[cfg(any(windows, test))]
pub fn format_autostart_command(exe_path: &std::path::Path) -> String {
    format!("\"{}\"", exe_path.to_string_lossy().trim_matches('"'))
}

pub fn is_enabled() -> Result<bool, String> {
    #[cfg(windows)]
    {
        windows::is_enabled()
    }
    #[cfg(target_os = "macos")]
    {
        macos::is_enabled()
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        Ok(false)
    }
}

pub fn set_enabled(enabled: bool) -> Result<bool, String> {
    #[cfg(windows)]
    {
        windows::set_enabled(enabled)
    }
    #[cfg(target_os = "macos")]
    {
        macos::set_enabled(enabled)
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        if enabled {
            Err("Autostart is currently supported on Windows and macOS only.".into())
        } else {
            Ok(false)
        }
    }
}

#[cfg(any(target_os = "macos", test))]
mod macos {
    use super::{launch_agent_plist_path, plist_is_enabled_content, render_launch_agent_plist};
    use std::{
        fs::{self, OpenOptions},
        io::{ErrorKind, Write},
        path::{Path, PathBuf},
        sync::atomic::{AtomicU64, Ordering},
        time::{SystemTime, UNIX_EPOCH},
    };

    static NEXT_TEMP_FILE: AtomicU64 = AtomicU64::new(0);

    struct PendingPlist(PathBuf);

    impl Drop for PendingPlist {
        fn drop(&mut self) {
            let _ = fs::remove_file(&self.0);
        }
    }

    #[cfg(target_os = "macos")]
    fn home() -> Result<PathBuf, String> {
        std::env::var_os("HOME")
            .filter(|home| !home.is_empty())
            .map(PathBuf::from)
            .ok_or_else(|| "Could not locate HOME for BossCat autostart.".into())
    }

    pub(super) fn is_enabled_at(home: &Path) -> Result<bool, String> {
        let path = launch_agent_plist_path(home);
        match fs::read_to_string(&path) {
            Ok(content) => Ok(plist_is_enabled_content(&content)),
            Err(error) if error.kind() == ErrorKind::NotFound => Ok(false),
            Err(error) => Err(format!("Could not read {}: {error}", path.display())),
        }
    }

    pub(super) fn set_enabled_at(
        home: &Path,
        exe_path: &Path,
        enabled: bool,
    ) -> Result<bool, String> {
        let path = launch_agent_plist_path(home);
        if !enabled {
            return match fs::remove_file(&path) {
                Ok(()) => Ok(false),
                Err(error) if error.kind() == ErrorKind::NotFound => Ok(false),
                Err(error) => Err(format!("Could not remove {}: {error}", path.display())),
            };
        }
        let parent = path
            .parent()
            .ok_or_else(|| "Invalid BossCat LaunchAgent path.".to_string())?;
        fs::create_dir_all(parent)
            .map_err(|error| format!("Could not create {}: {error}", parent.display()))?;
        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|error| error.to_string())?
            .as_nanos();
        let sequence = NEXT_TEMP_FILE.fetch_add(1, Ordering::Relaxed);
        let temporary_path = parent.join(format!(
            ".dev.bosscat.desktop.{}.{timestamp}.{sequence}.tmp",
            std::process::id()
        ));
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary_path)
            .map_err(|error| format!("Could not create temporary LaunchAgent: {error}"))?;
        let temporary = PendingPlist(temporary_path);
        let write_result = file
            .write_all(render_launch_agent_plist(exe_path).as_bytes())
            .and_then(|()| file.sync_all());
        drop(file);
        write_result.map_err(|error| format!("Could not write BossCat LaunchAgent: {error}"))?;
        fs::rename(&temporary.0, &path)
            .map_err(|error| format!("Could not save {}: {error}", path.display()))?;
        Ok(true)
    }

    #[cfg(target_os = "macos")]
    pub fn is_enabled() -> Result<bool, String> {
        is_enabled_at(&home()?)
    }

    #[cfg(target_os = "macos")]
    pub fn set_enabled(enabled: bool) -> Result<bool, String> {
        let home = home()?;
        if enabled {
            let executable = std::env::current_exe()
                .map_err(|error| format!("Could not locate BossCat executable: {error}"))?;
            set_enabled_at(&home, &executable, true)
        } else {
            set_enabled_at(&home, Path::new(""), false)
        }
    }
}

#[cfg(windows)]
mod windows {
    use std::{ffi::c_void, ptr};

    type Hkey = *mut c_void;
    const HKCU: Hkey = 0x8000_0001u32 as i32 as isize as Hkey;
    const ERROR_FILE_NOT_FOUND: i32 = 2;
    const KEY_QUERY_VALUE: u32 = 0x0001;
    const KEY_SET_VALUE: u32 = 0x0002;
    const REG_SZ: u32 = 1;

    #[link(name = "advapi32")]
    extern "system" {
        fn RegOpenKeyExW(
            key: Hkey,
            subkey: *const u16,
            options: u32,
            access: u32,
            result: *mut Hkey,
        ) -> i32;
        fn RegQueryValueExW(
            key: Hkey,
            name: *const u16,
            reserved: *mut u32,
            kind: *mut u32,
            data: *mut u8,
            size: *mut u32,
        ) -> i32;
        fn RegSetValueExW(
            key: Hkey,
            name: *const u16,
            reserved: u32,
            kind: u32,
            data: *const u8,
            size: u32,
        ) -> i32;
        fn RegDeleteValueW(key: Hkey, name: *const u16) -> i32;
        fn RegCloseKey(key: Hkey) -> i32;
    }

    struct RunKey(Hkey);

    impl Drop for RunKey {
        fn drop(&mut self) {
            unsafe { RegCloseKey(self.0) };
        }
    }

    fn wide(value: &str) -> Vec<u16> {
        value.encode_utf16().chain(Some(0)).collect()
    }

    fn registry_error(action: &str, status: i32) -> String {
        format!("Could not {action} BossCat autostart (Windows error {status})")
    }

    fn open_run_key(access: u32) -> Result<Option<RunKey>, String> {
        let path = wide(r"Software\Microsoft\Windows\CurrentVersion\Run");
        let mut key = ptr::null_mut();
        let status = unsafe { RegOpenKeyExW(HKCU, path.as_ptr(), 0, access, &mut key) };
        match status {
            0 => Ok(Some(RunKey(key))),
            ERROR_FILE_NOT_FOUND => Ok(None),
            _ => Err(registry_error("open", status)),
        }
    }

    pub fn is_enabled() -> Result<bool, String> {
        let Some(key) = open_run_key(KEY_QUERY_VALUE)? else {
            return Ok(false);
        };
        let name = wide("BossCat");
        let status = unsafe {
            RegQueryValueExW(
                key.0,
                name.as_ptr(),
                ptr::null_mut(),
                ptr::null_mut(),
                ptr::null_mut(),
                ptr::null_mut(),
            )
        };
        match status {
            0 => Ok(true),
            ERROR_FILE_NOT_FOUND => Ok(false),
            _ => Err(registry_error("query", status)),
        }
    }

    pub fn set_enabled(enabled: bool) -> Result<bool, String> {
        let Some(key) = open_run_key(KEY_SET_VALUE)? else {
            return if enabled {
                Err("Windows autostart Run registry key is unavailable".into())
            } else {
                Ok(false)
            };
        };
        let name = wide("BossCat");
        let status = if enabled {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let command = wide(&super::format_autostart_command(&exe));
            unsafe {
                RegSetValueExW(
                    key.0,
                    name.as_ptr(),
                    0,
                    REG_SZ,
                    command.as_ptr().cast(),
                    (command.len() * 2) as u32,
                )
            }
        } else {
            unsafe { RegDeleteValueW(key.0, name.as_ptr()) }
        };
        if status != 0 && (enabled || status != ERROR_FILE_NOT_FOUND) {
            return Err(registry_error("update", status));
        }
        Ok(enabled)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        fs,
        sync::atomic::{AtomicU64, Ordering},
    };

    struct TempHome(PathBuf);

    impl TempHome {
        fn new() -> Self {
            static NEXT_HOME: AtomicU64 = AtomicU64::new(0);
            let sequence = NEXT_HOME.fetch_add(1, Ordering::Relaxed);
            let timestamp = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos();
            let home = std::env::temp_dir().join(format!(
                "bosscat-autostart-test-{}-{timestamp}-{sequence}",
                std::process::id()
            ));
            fs::create_dir(&home).unwrap();
            Self(home)
        }
    }

    impl Drop for TempHome {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn launch_agent_path_is_relative_to_the_supplied_home() {
        let home = Path::new("test-home");
        assert_eq!(
            launch_agent_plist_path(home),
            home.join("Library/LaunchAgents/dev.bosscat.desktop.plist")
        );
    }

    #[test]
    fn escapes_all_xml_special_characters_and_preserves_unicode() {
        assert_eq!(
            xml_escape("猫咪 & <BossCat> \"app\" 'path'"),
            "猫咪 &amp; &lt;BossCat&gt; &quot;app&quot; &apos;path&apos;"
        );
        assert_eq!(xml_escape(""), "");
    }

    #[test]
    fn renders_a_complete_launch_agent_with_an_escaped_executable() {
        let plist = render_launch_agent_plist(Path::new("/Applications/猫 & <猫>/\"Boss'Cat\""));
        for fragment in [
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?>",
            "<!DOCTYPE plist PUBLIC",
            "<plist version=\"1.0\">",
            "<key>Label</key><string>dev.bosscat.desktop</string>",
            "<key>ProgramArguments</key>",
            "<array><string>/Applications/猫 &amp; &lt;猫&gt;/&quot;Boss&apos;Cat&quot;</string></array>",
            "<key>RunAtLoad</key><true/>",
            "<key>KeepAlive</key><false/>",
            "<key>ProcessType</key><string>Interactive</string>",
            "</plist>",
        ] {
            assert!(plist.contains(fragment), "Missing {fragment}");
        }
        assert!(plist_is_enabled_content(&plist));
    }

    #[test]
    fn disabled_launch_agents_are_detected_ignoring_whitespace() {
        assert!(!plist_is_enabled_content("<plist></plist>"));
        assert!(!plist_is_enabled_content(
            "dev.bosscat.desktop\n<key>Disabled</key>\n\t<true />"
        ));
        assert!(plist_is_enabled_content(
            "dev.bosscat.desktop\n<key>Disabled</key> <false/>"
        ));
    }

    #[test]
    fn launch_agent_enable_query_disable_round_trip_uses_an_isolated_home() {
        let home = TempHome::new();
        let executable = home.0.join("猫咪 & friends").join("BossCat");
        assert!(!macos::is_enabled_at(&home.0).unwrap());
        assert!(macos::set_enabled_at(&home.0, &executable, true).unwrap());
        assert!(macos::is_enabled_at(&home.0).unwrap());
        let path = launch_agent_plist_path(&home.0);
        assert_eq!(
            fs::read_to_string(&path).unwrap(),
            render_launch_agent_plist(&executable)
        );
        assert_eq!(fs::read_dir(path.parent().unwrap()).unwrap().count(), 1);
        assert!(!macos::set_enabled_at(&home.0, &executable, false).unwrap());
        assert!(!path.exists());
        assert!(!macos::is_enabled_at(&home.0).unwrap());
        assert!(!macos::set_enabled_at(&home.0, &executable, false).unwrap());
    }

    #[test]
    fn launch_agent_query_rejects_an_unrelated_or_disabled_plist() {
        let home = TempHome::new();
        let path = launch_agent_plist_path(&home.0);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, "<plist>another.app</plist>").unwrap();
        assert!(!macos::is_enabled_at(&home.0).unwrap());
        fs::write(&path, "dev.bosscat.desktop <key>Disabled</key> <true/>").unwrap();
        assert!(!macos::is_enabled_at(&home.0).unwrap());
    }

    #[test]
    fn re_enabling_replaces_the_executable_without_leaving_temporary_files() {
        let home = TempHome::new();
        let first = home.0.join("BossCat-old");
        let second = home.0.join("BossCat-new");
        assert!(macos::set_enabled_at(&home.0, &first, true).unwrap());
        assert!(macos::set_enabled_at(&home.0, &second, true).unwrap());
        let path = launch_agent_plist_path(&home.0);
        assert_eq!(
            fs::read_to_string(&path).unwrap(),
            render_launch_agent_plist(&second)
        );
        assert_eq!(fs::read_dir(path.parent().unwrap()).unwrap().count(), 1);
    }

    #[test]
    fn failed_launch_agent_replacement_cleans_up_and_reports_io_errors() {
        let home = TempHome::new();
        let path = launch_agent_plist_path(&home.0);
        fs::create_dir_all(&path).unwrap();
        assert!(macos::set_enabled_at(&home.0, Path::new("BossCat"), true).is_err());
        assert!(path.is_dir());
        assert_eq!(fs::read_dir(path.parent().unwrap()).unwrap().count(), 1);
        assert!(macos::is_enabled_at(&home.0).is_err());
        assert!(macos::set_enabled_at(&home.0, Path::new("BossCat"), false).is_err());
    }

    #[test]
    fn quotes_plain_executable_paths() {
        assert_eq!(
            format_autostart_command(Path::new(r"C:\Apps\bosscat.exe")),
            r#""C:\Apps\bosscat.exe""#
        );
    }

    #[test]
    fn quotes_paths_with_spaces() {
        assert_eq!(
            format_autostart_command(Path::new(r"C:\Program Files\BossCat\bosscat.exe")),
            r#""C:\Program Files\BossCat\bosscat.exe""#
        );
    }

    #[test]
    fn preserves_non_ascii_paths() {
        assert_eq!(
            format_autostart_command(Path::new(r"D:\小软件\猫咪 助手\bosscat.exe")),
            r#""D:\小软件\猫咪 助手\bosscat.exe""#
        );
    }

    #[test]
    fn normalizes_existing_surrounding_quotes() {
        for path in [
            r#""C:\Program Files\BossCat\bosscat.exe""#,
            r#"""C:\Program Files\BossCat\bosscat.exe"""#,
        ] {
            assert_eq!(
                format_autostart_command(Path::new(path)),
                r#""C:\Program Files\BossCat\bosscat.exe""#
            );
        }
    }
}
