use tauri::{AppHandle, Manager};

const MAX_PNG_BYTES: usize = 5 * 1024 * 1024;
const MAX_PACK_BYTES: usize = 3 * 1024 * 1024;

fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    if input.is_empty() || input.len() > MAX_PNG_BYTES.div_ceil(3) * 4 || input.len() % 4 != 0 {
        return Err("PNG must be valid base64 and at most 5 MB".into());
    }
    let mut output = Vec::with_capacity(input.len() / 4 * 3);
    let blocks = input.as_bytes().chunks_exact(4);
    let count = blocks.len();
    for (index, block) in blocks.enumerate() {
        let padding = if block[2] == b'=' {
            2
        } else {
            usize::from(block[3] == b'=')
        };
        if padding > 0 && (index + 1 != count || block[3] != b'=') {
            return Err("Invalid base64 padding".into());
        }
        let mut value = 0u32;
        for (i, &byte) in block.iter().enumerate() {
            let digit = match byte {
                b'A'..=b'Z' => byte - b'A',
                b'a'..=b'z' => byte - b'a' + 26,
                b'0'..=b'9' => byte - b'0' + 52,
                b'+' => 62,
                b'/' => 63,
                b'=' if i >= 4 - padding => 0,
                _ => return Err("Invalid base64 character".into()),
            };
            value = (value << 6) | u32::from(digit);
        }
        if (padding == 2 && value & 0xffff != 0) || (padding == 1 && value & 0xff != 0) {
            return Err("Invalid base64 trailing bits".into());
        }
        output.extend_from_slice(&value.to_be_bytes()[1..4 - padding]);
    }
    if output.len() > MAX_PNG_BYTES {
        return Err("PNG exceeds 5 MB".into());
    }
    Ok(output)
}

fn safe_filename(filename: &str) -> Result<&str, String> {
    safe_export_filename(filename, ".png")
}

fn safe_pack_filename(filename: &str) -> Result<&str, String> {
    safe_export_filename(filename, ".bosscat.json")
}

fn safe_export_filename<'a>(filename: &'a str, suffix: &str) -> Result<&'a str, String> {
    let stem = filename
        .strip_suffix(suffix)
        .ok_or_else(|| format!("Filename must end in {suffix}"))?;
    if stem.is_empty()
        || filename.len() > 128
        || !stem
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        return Err(
            "Use only letters, numbers, hyphens and underscores in the filename stem".into(),
        );
    }
    let upper = stem.to_ascii_uppercase();
    if [
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
        "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    ]
    .contains(&upper.as_str())
    {
        return Err("Reserved filename".into());
    }
    Ok(filename)
}

fn png_bytes(input: &str) -> Result<Vec<u8>, String> {
    let bytes = decode_base64(input)?;
    if bytes.len() < 33
        || &bytes[..8] != b"\x89PNG\r\n\x1a\n"
        || bytes[8..12] != 13u32.to_be_bytes()
        || &bytes[12..16] != b"IHDR"
        || bytes[16..20] == [0; 4]
        || bytes[20..24] == [0; 4]
    {
        return Err("Invalid PNG signature or image header".into());
    }
    Ok(bytes)
}

#[tauri::command]
pub fn save_report_png(
    app: AppHandle,
    png_base64: String,
    filename: String,
) -> Result<String, String> {
    let filename = safe_filename(&filename)?;
    let bytes = png_bytes(&png_base64)?;
    save_export(&app, filename, &bytes).map_err(|e| format!("Could not save report: {e}"))
}

struct ClipboardFile(std::path::PathBuf);

impl ClipboardFile {
    fn new(bytes: &[u8]) -> Result<Self, String> {
        use std::io::Write;
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let path = std::env::temp_dir().join(format!(
            "bosscat-clipboard-{}-{nanos}.png",
            std::process::id()
        ));
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options
            .open(&path)
            .map_err(|e| format!("Could not create clipboard PNG: {e}"))?;
        let guard = Self(path);
        let written = file.write_all(bytes).and_then(|()| file.sync_all());
        drop(file);
        written.map_err(|e| e.to_string())?;
        Ok(guard)
    }
}

impl Drop for ClipboardFile {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

fn with_clipboard_file(
    bytes: &[u8],
    copy: impl FnOnce(&std::path::Path) -> Result<(), String>,
) -> Result<(), String> {
    let file = ClipboardFile::new(bytes)?;
    copy(&file.0)
}

#[tauri::command]
pub async fn copy_report_png(png_base64: String) -> Result<(), String> {
    // Reject invalid/oversized input before any clipboard process or temp file.
    let bytes = png_bytes(&png_base64)?;
    tauri::async_runtime::spawn_blocking(move || with_clipboard_file(&bytes, copy_png_to_clipboard))
        .await
        .map_err(|e| e.to_string())?
}

fn copy_png_to_clipboard(path: &std::path::Path) -> Result<(), String> {
    use std::process::Command;
    #[cfg(target_os = "macos")]
    let status = Command::new("/usr/bin/osascript").args([
        "-e", "on run argv\nset the clipboard to (read (POSIX file (item 1 of argv)) as «class PNGf»)\nend run"
    ]).arg(path).status();
    #[cfg(windows)]
    let status = {
        use std::os::windows::process::CommandExt;
        Command::new("powershell.exe").args(["-NoProfile", "-NonInteractive", "-STA", "-Command",
            "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $img = [System.Drawing.Image]::FromFile($env:BOSSCAT_CLIP_PNG); try { [System.Windows.Forms.Clipboard]::SetImage($img) } finally { $img.Dispose() }"])
            .env("BOSSCAT_CLIP_PNG", path).creation_flags(0x0800_0000).status()
    };
    #[cfg(not(any(windows, target_os = "macos")))]
    let status = {
        let source = std::fs::File::open(path).map_err(|e| e.to_string())?;
        let wayland = Command::new("wl-copy")
            .args(["--type", "image/png"])
            .stdin(std::process::Stdio::from(source))
            .status();
        if wayland.is_ok_and(|status| status.success()) {
            return Ok(());
        }
        Command::new("xclip")
            .args(["-selection", "clipboard", "-t", "image/png", "-i"])
            .arg(path)
            .status()
    };
    match status {
        Ok(status) if status.success() => Ok(()),
        Ok(status) => Err(format!("Could not copy PNG to clipboard ({status})")),
        Err(error) => Err(format!("Could not copy PNG to clipboard: {error}")),
    }
}

fn validate_character_pack(pack_json: &str) -> Result<(), String> {
    if pack_json.len() > MAX_PACK_BYTES {
        return Err("Character pack exceeds 3 MB".into());
    }
    let pack: serde_json::Value =
        serde_json::from_str(pack_json).map_err(|e| format!("Invalid character pack JSON: {e}"))?;
    let object = pack.as_object().ok_or("Character pack must be an object")?;
    if object.get("format").and_then(|v| v.as_str()) != Some("bosscat-character-v1") {
        return Err("Unsupported character pack format".into());
    }
    if !object
        .get("name")
        .and_then(|v| v.as_str())
        .is_some_and(|name| !name.trim().is_empty())
    {
        return Err("Character pack name must not be empty".into());
    }
    for key in ["idleImage", "codingImage", "codingAltImage", "alertImage"] {
        let value = match object.get(key) {
            Some(value) => value,
            None if key != "idleImage" => continue,
            None => return Err("Character pack requires idleImage".into()),
        };
        let image = value
            .as_str()
            .and_then(|image| image.strip_prefix("data:image/png;base64,"))
            .ok_or_else(|| format!("{key} must be a base64 PNG data URL"))?;
        png_bytes(image).map_err(|e| format!("Invalid {key}: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
pub fn save_character_pack(
    app: AppHandle,
    pack_json: String,
    filename: String,
) -> Result<String, String> {
    let filename = safe_pack_filename(&filename)?;
    validate_character_pack(&pack_json)?;
    save_export(&app, filename, pack_json.as_bytes())
        .map_err(|e| format!("Could not save character pack: {e}"))
}

fn write_new_export(
    folder: &std::path::Path,
    filename: &str,
    bytes: &[u8],
) -> Result<String, String> {
    use std::io::Write;
    std::fs::create_dir_all(folder).map_err(|e| e.to_string())?;
    let path = folder.join(filename);
    // Atomic exclusive creation also rejects existing symlinks and prevents a
    // check-then-write race from replacing an earlier export.
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|e| e.to_string())?;
    if let Err(error) = file.write_all(bytes).and_then(|()| file.sync_all()) {
        drop(file);
        let _ = std::fs::remove_file(&path);
        return Err(error.to_string());
    }
    Ok(path.to_string_lossy().into_owned())
}

fn save_export(app: &AppHandle, filename: &str, bytes: &[u8]) -> Result<String, String> {
    let paths = app.path();
    let mut last_error = "No export folder is available".to_string();
    for folder in [
        paths.download_dir(),
        paths.desktop_dir(),
        paths.app_local_data_dir(),
    ] {
        let result = (|| -> Result<String, String> {
            let folder = folder.map_err(|e| e.to_string())?;
            write_new_export(&folder, filename, bytes)
        })();
        match result {
            Ok(path) => return Ok(path),
            Err(error) => last_error = error,
        }
    }
    Err(last_error)
}

#[cfg(test)]
mod tests {
    use super::*;

    const PNG: &str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZQAAAABJRU5ErkJggg==";

    fn pack() -> serde_json::Value {
        serde_json::json!({"format": "bosscat-character-v1", "name": "猫😺", "idleImage": format!("data:image/png;base64,{PNG}")})
    }

    #[test]
    fn clipboard_command_rejects_invalid_or_oversized_png_before_os_access() {
        for input in [
            "!!!!".to_owned(),
            "TWFu".to_owned(),
            "A".repeat(MAX_PNG_BYTES.div_ceil(3) * 4 + 4),
        ] {
            assert!(tauri::async_runtime::block_on(copy_report_png(input)).is_err());
        }
    }

    #[test]
    fn clipboard_temp_file_is_private_and_removed_after_success_or_failure() {
        for fail in [false, true] {
            let mut path = None;
            let bytes = png_bytes(PNG).unwrap();
            let result = with_clipboard_file(&bytes, |file| {
                path = Some(file.to_path_buf());
                assert_eq!(std::fs::read(file).unwrap(), bytes);
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    assert_eq!(
                        std::fs::metadata(file).unwrap().permissions().mode() & 0o777,
                        0o600
                    );
                }
                if fail {
                    Err("simulated clipboard failure".into())
                } else {
                    Ok(())
                }
            });
            assert_eq!(result.is_err(), fail);
            assert!(!path.unwrap().exists());
        }
    }

    #[test]
    fn character_pack_accepts_required_and_optional_png_images() {
        let mut value = pack();
        assert!(validate_character_pack(&value.to_string()).is_ok());
        for key in ["codingImage", "codingAltImage", "alertImage"] {
            value[key] = value["idleImage"].clone();
        }
        assert!(validate_character_pack(&value.to_string()).is_ok());
    }

    #[test]
    fn character_pack_rejects_missing_fields_wrong_types_and_formats() {
        for json in ["null", "[]", "\"text\"", "{", "{}"] {
            assert!(validate_character_pack(json).is_err());
        }
        for (key, invalid) in [
            ("format", serde_json::json!("v2")),
            ("name", serde_json::json!(" \n\t")),
            ("name", serde_json::json!(1)),
            ("idleImage", serde_json::Value::Null),
        ] {
            let mut value = pack();
            value[key] = invalid;
            assert!(
                validate_character_pack(&value.to_string()).is_err(),
                "{key}"
            );
        }
        let mut value = pack();
        value.as_object_mut().unwrap().remove("idleImage");
        assert!(validate_character_pack(&value.to_string()).is_err());
    }

    #[test]
    fn character_pack_rejects_scripts_non_png_and_malformed_images_in_every_slot() {
        for key in ["idleImage", "codingImage", "codingAltImage", "alertImage"] {
            for image in [
                "javascript:alert(1)",
                "<script>alert(1)</script>",
                "data:image/svg+xml;base64,PHN2Zz4=",
                "https://example.com/image.png",
                "data:image/png;base64,TWFu",
                "data:image/png;base64,AAAA",
                "data:image/png;base64,",
                "data:image/png;base64,!!!!",
            ] {
                let mut value = pack();
                value[key] = serde_json::json!(image);
                assert!(
                    validate_character_pack(&value.to_string()).is_err(),
                    "{key}: {image}"
                );
            }
            let mut value = pack();
            value[key] = serde_json::Value::Null;
            assert!(validate_character_pack(&value.to_string()).is_err());
        }
    }

    #[test]
    fn character_pack_enforces_byte_size_before_parsing() {
        let json = pack().to_string();
        let mut boundary = json.clone();
        boundary.push_str(&" ".repeat(MAX_PACK_BYTES - json.len()));
        assert!(validate_character_pack(&boundary).is_ok());
        boundary.push(' ');
        assert!(validate_character_pack(&boundary)
            .unwrap_err()
            .contains("3 MB"));
        assert!(
            validate_character_pack(&"猫".repeat(MAX_PACK_BYTES / 3 + 1))
                .unwrap_err()
                .contains("3 MB")
        );
    }

    #[test]
    fn pack_filename_is_portable_and_cannot_escape_export_folder() {
        assert_eq!(
            safe_pack_filename("Cat_2-dark.bosscat.json").unwrap(),
            "Cat_2-dark.bosscat.json"
        );
        for name in [
            ".bosscat.json",
            "../a.bosscat.json",
            "a/b.bosscat.json",
            "a\\b.bosscat.json",
            "a b.bosscat.json",
            "a.json",
            "a.BOSSCAT.JSON",
            "a:stream.bosscat.json",
            "a\0.bosscat.json",
            "中文.bosscat.json",
            "CON.bosscat.json",
            "prn.bosscat.json",
            "COM9.bosscat.json",
            "lpt1.bosscat.json",
        ] {
            assert!(safe_pack_filename(name).is_err(), "{name}");
        }
        assert!(safe_pack_filename(&format!("{}.bosscat.json", "a".repeat(116))).is_err());
        assert!(safe_pack_filename(&format!("{}.bosscat.json", "a".repeat(115))).is_ok());
    }

    #[test]
    fn export_never_replaces_an_existing_file() {
        let directory = std::env::temp_dir().join(format!(
            "bosscat-export-{}-{}",
            std::process::id(),
            crate::state::now_ms()
        ));
        write_new_export(&directory, "cat.bosscat.json", b"original").unwrap();
        assert!(write_new_export(&directory, "cat.bosscat.json", b"replacement").is_err());
        assert_eq!(
            std::fs::read(directory.join("cat.bosscat.json")).unwrap(),
            b"original"
        );
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn decodes_base64_with_all_padding_forms() {
        for (input, expected) in [
            ("TWFu", "Man"),
            ("TWE=", "Ma"),
            ("TQ==", "M"),
            ("YWJjZGU=", "abcde"),
        ] {
            assert_eq!(decode_base64(input).unwrap(), expected.as_bytes());
        }
        assert_eq!(decode_base64("+/8=").unwrap(), [251, 255]);
    }

    #[test]
    fn rejects_malformed_and_oversized_base64() {
        for input in [
            "", "TQ", "TQ=", "====", "T===", "TQ=A", "TQ==TQ==", "TQ==\n", "TR==", "TWF=", "T?Fu",
            "éé",
        ] {
            assert!(decode_base64(input).is_err(), "{input}");
        }
        assert!(decode_base64(&"A".repeat(MAX_PNG_BYTES.div_ceil(3) * 4 + 4)).is_err());
        // Same encoded length as a valid maximum-size payload, but decodes one byte over.
        assert!(decode_base64(&"A".repeat(MAX_PNG_BYTES.div_ceil(3) * 4)).is_err());
        let mut maximum = "A".repeat(MAX_PNG_BYTES.div_ceil(3) * 4);
        maximum.replace_range(maximum.len() - 4.., "AAA=");
        assert_eq!(decode_base64(&maximum).unwrap().len(), MAX_PNG_BYTES);
    }

    #[test]
    fn rejects_paths_reserved_names_and_unsafe_filenames() {
        assert_eq!(
            safe_filename("BossCat-2026-12-11_en.png").unwrap(),
            "BossCat-2026-12-11_en.png"
        );
        for input in [
            "../report.png",
            "..\\report.png",
            "C:\\report.png",
            "/report.png",
            ".png",
            "a.png.exe",
            "a..png",
            "a b.png",
            "a:stream.png",
            "CON.png",
            "lpt1.png",
            "a\0.png",
            "a.svg",
        ] {
            assert!(safe_filename(input).is_err(), "{input}");
        }
        assert!(safe_filename(&format!("{}.png", "a".repeat(129))).is_err());
    }

    #[test]
    fn validates_png_signature_and_ihdr() {
        assert!(png_bytes(PNG).is_ok());
        assert!(png_bytes("TWFu").is_err());
        assert!(png_bytes("data:image/png;base64,iVBORw0KGgo=").is_err());
        for invalid in [
            "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
            "iVBORw0KGgoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
            "iVBORw0KGgoAAAANSUhEUgAAAAAAAAABCAQAAAC1HAwC",
        ] {
            assert!(png_bytes(invalid).is_err());
        }
    }
}
