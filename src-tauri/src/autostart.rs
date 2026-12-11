#[cfg(any(windows, test))]
pub fn format_autostart_command(exe_path: &std::path::Path) -> String {
    format!("\"{}\"", exe_path.to_string_lossy().trim_matches('"'))
}

pub fn is_enabled() -> Result<bool, String> {
    #[cfg(windows)]
    {
        windows::is_enabled()
    }
    #[cfg(not(windows))]
    {
        Ok(false)
    }
}

pub fn set_enabled(enabled: bool) -> Result<bool, String> {
    #[cfg(windows)]
    {
        windows::set_enabled(enabled)
    }
    #[cfg(not(windows))]
    {
        if enabled {
            Err("Autostart is currently supported on Windows only.".into())
        } else {
            Ok(false)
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
    use super::format_autostart_command;
    use std::path::Path;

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
