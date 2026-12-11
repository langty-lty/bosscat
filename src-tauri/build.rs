use std::{env, fs, path::PathBuf};

fn main() {
    let mut attrs = tauri_build::Attributes::new();
    let icon = PathBuf::from("icons/icon.ico");
    if cfg!(target_os = "windows")
        && env::current_dir()
            .ok()
            .is_some_and(|dir| !dir.to_string_lossy().is_ascii())
    {
        if let Ok(out_dir) = env::var("OUT_DIR") {
            let ascii_icon = PathBuf::from(out_dir).join("icon.ico");
            if fs::copy(&icon, &ascii_icon).is_ok() {
                attrs = attrs.windows_attributes(
                    tauri_build::WindowsAttributes::new().window_icon_path(ascii_icon),
                );
            }
        }
    }
    tauri_build::try_build(attrs).expect("failed to run tauri-build");
}
