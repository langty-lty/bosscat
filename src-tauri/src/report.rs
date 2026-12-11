use tauri::{AppHandle, Manager};

const MAX_PNG_BYTES: usize = 5 * 1024 * 1024;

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
    let stem = filename
        .strip_suffix(".png")
        .ok_or("Filename must end in .png")?;
    if stem.is_empty()
        || filename.len() > 128
        || !stem
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        return Err(
            "Use only letters, numbers, hyphens and underscores in the PNG filename".into(),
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
    let paths = app.path();
    let mut last_error = "No export folder is available".to_string();
    for folder in [
        paths.download_dir(),
        paths.desktop_dir(),
        paths.app_local_data_dir(),
    ] {
        let result = (|| -> Result<String, String> {
            let folder = folder.map_err(|e| e.to_string())?;
            std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
            let path = folder.join(filename);
            // Avoid replacing earlier exports; generated names include a timestamp.
            if path.symlink_metadata().is_ok() {
                return Err("A file with this name already exists. Try saving again.".into());
            }
            std::fs::write(&path, &bytes).map_err(|e| e.to_string())?;
            Ok(path.to_string_lossy().into_owned())
        })();
        match result {
            Ok(path) => return Ok(path),
            Err(error) => last_error = error,
        }
    }
    Err(format!("Could not save report: {last_error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const PNG: &str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZQAAAABJRU5ErkJggg==";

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
