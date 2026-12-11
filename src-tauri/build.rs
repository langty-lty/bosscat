use std::{
    env, fs,
    path::PathBuf,
    process::Command,
    time::{SystemTime, UNIX_EPOCH},
};

fn git_output(args: &[&str]) -> Option<String> {
    let output = Command::new("git").args(args).output().ok()?;
    if !output.status.success() {
        return None;
    }
    let value = String::from_utf8(output.stdout).ok()?.trim().to_owned();
    (!value.is_empty()).then_some(value)
}

fn inject_build_fingerprint() {
    let sha = git_output(&["rev-parse", "--short", "HEAD"])
        .filter(|sha| sha.bytes().all(|byte| byte.is_ascii_hexdigit()))
        .unwrap_or_else(|| "local".into());
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |duration| duration.as_secs());
    println!("cargo:rustc-env=BOSSCAT_GIT_SHA={sha}");
    println!("cargo:rustc-env=BOSSCAT_BUILD_UNIX={secs}");

    // Resolve paths through Git so linked worktrees also track their own HEAD
    // and the shared refs, without rerunning for unrelated working-tree edits.
    for entry in ["HEAD", "refs/heads", "packed-refs"] {
        if let Some(path) = git_output(&["rev-parse", "--git-path", entry]) {
            if PathBuf::from(&path).exists() {
                println!("cargo:rerun-if-changed={path}");
            }
        }
    }
}

fn main() {
    inject_build_fingerprint();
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
