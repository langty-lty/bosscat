use std::{cmp::Ordering, process::Command};

const REPO_URL: &str = "https://github.com/langty-lty/bosscat";
const RELEASES_URL: &str = "https://github.com/langty-lty/bosscat/releases";
const LATEST_RELEASE_API: &str = "https://api.github.com/repos/langty-lty/bosscat/releases/latest";
const PACKAGE_URL: &str = "https://raw.githubusercontent.com/langty-lty/bosscat/main/package.json";
const ASSET_PREFIX: &str = "https://github.com/langty-lty/bosscat/releases/download/";
const CHECK_FAILED: &str = "Could not reach GitHub to check for updates.";

// Original attribution is retained under NOTICE (GPL-3.0 section 7).
// Mask each byte with 0x5a ^ its position to deter naive binary text replacement.
const AUTHOR_NAME: &[u8] = &[0x36, 0x3a, 0x36, 0x3e, 0x2a, 0x26, 0x71, 0x31, 0x26, 0x2a];
const AUTHOR_QQ: &[u8] = &[0x6c, 0x6c, 0x6b, 0x68, 0x6e, 0x6d, 0x6c, 0x6a, 0x67];
const STAR_URL: &[u8] = &[
    0x32, 0x2f, 0x2c, 0x29, 0x2d, 0x65, 0x73, 0x72, 0x35, 0x3a, 0x24, 0x39, 0x23, 0x35, 0x7a, 0x36,
    0x25, 0x26, 0x67, 0x25, 0x2f, 0x21, 0x2b, 0x39, 0x3b, 0x6e, 0x2c, 0x35, 0x3f, 0x68, 0x26, 0x2a,
    0x09, 0x08, 0x1b, 0x18, 0x0a,
];
const LICENSE: &[u8] = &[
    0x1d, 0x0b, 0x14, 0x74, 0x6d, 0x71, 0x6c, 0x70, 0x3d, 0x3d, 0x3c, 0x28,
];

fn decode_attribution(masked: &[u8]) -> String {
    // Prevent constant folding back into plaintext when optimizing the binary.
    let bytes = std::hint::black_box(masked)
        .iter()
        .enumerate()
        .map(|(index, byte)| byte ^ (0x5a ^ index as u8))
        .collect();
    String::from_utf8(bytes).expect("embedded attribution must be valid UTF-8")
}

// A cross-language consistency checksum, not a cryptographic signature.
pub fn compute_attribution_seal(
    author_name: &str,
    author_qq: &str,
    star_url: &str,
    license: &str,
) -> String {
    let payload = format!("bosscat-origin-v1|{author_name}|{author_qq}|{star_url}|{license}");
    let mut hash: u64 = 0xcbf29ce484222325;
    for byte in payload.as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{hash:016x}")
}

#[derive(Clone, Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppVersionInfo {
    pub current_version: String,
    pub git_sha: String,
    pub build_unix: u64,
    pub build_id: String,
    pub repo_url: String,
    pub author_name: String,
    pub author_qq: String,
    pub star_url: String,
    pub license: String,
    pub attribution_seal: String,
}

#[derive(Clone, Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_url: String,
    pub build_id: String,
    pub asset_name: Option<String>,
    pub asset_url: Option<String>,
    pub asset_sha256: Option<String>,
    pub can_auto_install: bool,
}

pub fn version_info() -> AppVersionInfo {
    let current_version = env!("CARGO_PKG_VERSION").to_owned();
    let git_sha = option_env!("BOSSCAT_GIT_SHA").unwrap_or("dev").to_owned();
    let build_unix = option_env!("BOSSCAT_BUILD_UNIX")
        .and_then(|value| value.parse::<u64>().ok())
        .unwrap_or(0);
    let build_id = format!("{current_version}-{git_sha}-{build_unix}");
    let author_name = decode_attribution(AUTHOR_NAME);
    let author_qq = decode_attribution(AUTHOR_QQ);
    let star_url = decode_attribution(STAR_URL);
    let license = decode_attribution(LICENSE);
    let attribution_seal = compute_attribution_seal(&author_name, &author_qq, &star_url, &license);
    AppVersionInfo {
        current_version,
        git_sha,
        build_unix,
        build_id,
        repo_url: REPO_URL.into(),
        author_name,
        author_qq,
        star_url,
        license,
        attribution_seal,
    }
}

struct Version<'a> {
    core: [&'a str; 3],
    prerelease: Option<&'a str>,
}

fn without_version_prefix(value: &str) -> &str {
    value
        .strip_prefix('v')
        .or_else(|| value.strip_prefix('V'))
        .unwrap_or(value)
}

fn is_numeric(value: &str) -> bool {
    !value.is_empty() && value.bytes().all(|byte| byte.is_ascii_digit())
}

fn valid_identifiers(value: &str, prerelease: bool) -> bool {
    value.split('.').all(|identifier| {
        !identifier.is_empty()
            && identifier
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
            && !(prerelease
                && is_numeric(identifier)
                && identifier.len() > 1
                && identifier.starts_with('0'))
    })
}

fn parse_version(value: &str) -> Option<Version<'_>> {
    let value = without_version_prefix(value);
    let value = if let Some((version, metadata)) = value.split_once('+') {
        if !valid_identifiers(metadata, false) {
            return None;
        }
        version
    } else {
        value
    };
    let (core, prerelease) = if let Some((core, prerelease)) = value.split_once('-') {
        if !valid_identifiers(prerelease, true) {
            return None;
        }
        (core, Some(prerelease))
    } else {
        (value, None)
    };
    let mut segments = core.split('.');
    let core = [segments.next()?, segments.next()?, segments.next()?];
    if segments.next().is_some()
        || !core
            .iter()
            .all(|segment| is_numeric(segment) && (segment.len() == 1 || !segment.starts_with('0')))
    {
        return None;
    }
    Some(Version { core, prerelease })
}

// Compare decimal strings without overflow, including very large version parts.
fn compare_numeric(left: &str, right: &str) -> Ordering {
    left.len().cmp(&right.len()).then_with(|| left.cmp(right))
}

fn compare_prerelease(left: Option<&str>, right: Option<&str>) -> Ordering {
    let (left, right) = match (left, right) {
        (None, None) => return Ordering::Equal,
        (None, Some(_)) => return Ordering::Greater,
        (Some(_), None) => return Ordering::Less,
        (Some(left), Some(right)) => (left, right),
    };
    let mut left = left.split('.');
    let mut right = right.split('.');
    loop {
        let (left, right) = match (left.next(), right.next()) {
            (None, None) => return Ordering::Equal,
            (None, Some(_)) => return Ordering::Less,
            (Some(_), None) => return Ordering::Greater,
            (Some(left), Some(right)) => (left, right),
        };
        let ordering = match (is_numeric(left), is_numeric(right)) {
            (true, true) => compare_numeric(left, right),
            (true, false) => Ordering::Less,
            (false, true) => Ordering::Greater,
            (false, false) => left.cmp(right),
        };
        if ordering != Ordering::Equal {
            return ordering;
        }
    }
}

pub fn is_newer_version(current: &str, latest: &str) -> bool {
    let (Some(current), Some(latest)) = (parse_version(current), parse_version(latest)) else {
        return false;
    };
    for (current, latest) in current.core.into_iter().zip(latest.core) {
        match compare_numeric(latest, current) {
            Ordering::Greater => return true,
            Ordering::Less => return false,
            Ordering::Equal => {}
        }
    }
    compare_prerelease(latest.prerelease, current.prerelease) == Ordering::Greater
}

pub fn validate_update_url(url: &str) -> Result<&str, String> {
    let in_repo = url == REPO_URL
        || url
            .strip_prefix(REPO_URL)
            .is_some_and(|suffix| suffix.starts_with('/'));
    // A deliberately small ASCII alphabet excludes quotes, whitespace, encoded
    // controls and shell syntax. Dot segments could escape the repository path.
    let safe_characters = url
        .bytes()
        .all(|byte| byte.is_ascii_alphanumeric() || b":/.-_~+".contains(&byte));
    let has_dot_segments = url.split('/').any(|segment| matches!(segment, "." | ".."));
    if in_repo && safe_characters && !has_dot_segments {
        Ok(url)
    } else {
        Err("Update URL must point to the BossCat GitHub repository.".into())
    }
}

fn json_version(value: &serde_json::Value, field: &str) -> Option<String> {
    let version = value.get(field)?.as_str()?;
    parse_version(version)?;
    Some(without_version_prefix(version).to_owned())
}

type PlatformAsset = (String, String, Option<String>);
type ReleaseResponse = (String, String, Option<PlatformAsset>);

pub fn select_platform_asset(os: &str, assets: &[serde_json::Value]) -> Option<PlatformAsset> {
    assets
        .iter()
        .filter_map(|asset| {
            let name = asset.get("name")?.as_str()?;
            // Asset names become display strings only; downloads use a fixed local filename.
            let lower = name.to_ascii_lowercase();
            let rank = match os {
                "macos" if lower.ends_with(".app.tar.gz") => {
                    if lower.contains("universal") {
                        0
                    } else {
                        1
                    }
                }
                "macos" if lower.ends_with("_universal.dmg") => 2,
                "macos" if lower.ends_with("_aarch64.dmg") => 3,
                "windows" if lower.ends_with("_x64-setup.exe") => 0,
                "windows" if lower.ends_with("-setup.exe") => 1,
                "windows" if lower.ends_with(".exe") => 2,
                "linux" if lower.ends_with(".appimage") => 0,
                _ => return None,
            };
            let url = asset.get("browser_download_url")?.as_str()?;
            validate_asset_url(url).ok()?;
            let digest = asset
                .get("digest")
                .and_then(|v| v.as_str())
                .and_then(|v| v.strip_prefix("sha256:"))
                .filter(|v| v.len() == 64 && v.bytes().all(|b| b.is_ascii_hexdigit()))
                .map(str::to_ascii_lowercase);
            Some((rank, (name.to_owned(), url.to_owned(), digest)))
        })
        .min_by_key(|(rank, _)| *rank)
        .map(|(_, asset)| asset)
}

fn validate_asset_url(url: &str) -> Result<&str, String> {
    validate_update_url(url)?;
    if url.strip_prefix(ASSET_PREFIX).is_some_and(|path| {
        path.split_once('/')
            .is_some_and(|(tag, file)| !tag.is_empty() && !file.is_empty() && !file.contains('/'))
    }) {
        Ok(url)
    } else {
        Err("Installer must be a BossCat GitHub release asset.".into())
    }
}

fn parse_release_response(body: &[u8]) -> Option<ReleaseResponse> {
    let value: serde_json::Value = serde_json::from_slice(body).ok()?;
    let version = json_version(&value, "tag_name")?;
    let release_url = value
        .get("html_url")
        .and_then(serde_json::Value::as_str)
        .and_then(|url| validate_update_url(url).ok())
        .unwrap_or(RELEASES_URL);
    let asset = value
        .get("assets")
        .and_then(serde_json::Value::as_array)
        .and_then(|assets| select_platform_asset(std::env::consts::OS, assets));
    Some((version, release_url.to_owned(), asset))
}

fn parse_package_response(body: &[u8]) -> Option<String> {
    let value = serde_json::from_slice(body).ok()?;
    json_version(&value, "version")
}

fn fetch_github(url: &str) -> Option<Vec<u8>> {
    let mut command = Command::new(if cfg!(windows) { "curl.exe" } else { "curl" });
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    let output = command
        .args([
            "--disable",
            "-fsSL",
            "--max-time",
            "5",
            "--proto",
            "=https",
            "--proto-redir",
            "=https",
            "-H",
            "Accept: application/vnd.github+json",
            "-H",
            "User-Agent: BossCat-Updater",
            "--write-out",
            "\n%{http_code}",
            url,
        ])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let status_start = output.stdout.iter().rposition(|byte| *byte == b'\n')?;
    if &output.stdout[status_start + 1..] != b"200" {
        return None;
    }
    Some(output.stdout[..status_start].to_vec())
}

fn check_with_fetch(
    mut fetch: impl FnMut(&str) -> Option<Vec<u8>>,
) -> Result<UpdateCheckResult, String> {
    let (latest_version, release_url, asset) = fetch(LATEST_RELEASE_API)
        .and_then(|body| parse_release_response(&body))
        .or_else(|| {
            fetch(PACKAGE_URL)
                .and_then(|body| parse_package_response(&body))
                .map(|version| (version, REPO_URL.to_owned(), None))
        })
        .ok_or_else(|| CHECK_FAILED.to_owned())?;
    let info = version_info();
    let has_update = is_newer_version(&info.current_version, &latest_version);
    let (asset_name, asset_url, asset_sha256) = asset
        .map(|(name, url, sha)| (Some(name), Some(url), sha))
        .unwrap_or_default();
    Ok(UpdateCheckResult {
        has_update,
        can_auto_install: has_update
            && asset_url.is_some()
            && cfg!(any(target_os = "macos", windows)),
        asset_name,
        asset_url,
        asset_sha256,
        current_version: info.current_version,
        latest_version,
        release_url,
        build_id: info.build_id,
    })
}

pub fn check_github_update() -> Result<UpdateCheckResult, String> {
    check_with_fetch(fetch_github)
}

pub fn open_update_page(url: Option<&str>) -> Result<String, String> {
    let safe_url = validate_update_url(url.unwrap_or(RELEASES_URL))?;
    #[cfg(target_os = "macos")]
    let mut command = {
        let mut command = Command::new("/usr/bin/open");
        command.arg(safe_url);
        command
    };
    #[cfg(windows)]
    let mut command = {
        use std::os::windows::process::CommandExt;
        let mut command = Command::new("rundll32.exe");
        command
            .args(["url.dll,FileProtocolHandler", safe_url])
            .creation_flags(0x0800_0000);
        command
    };
    #[cfg(not(any(windows, target_os = "macos")))]
    let mut command = {
        let mut command = Command::new("xdg-open");
        command.arg(safe_url);
        command
    };
    let status = command
        .status()
        .map_err(|error| format!("Could not open update page: {error}"))?;
    if status.success() {
        Ok(safe_url.to_owned())
    } else {
        Err(format!("Could not open update page ({status})."))
    }
}

// FIPS 180-4 section 6.2. Process full blocks without copying the entire asset.
#[cfg_attr(not(any(target_os = "macos", windows)), allow(dead_code))]
pub fn sha256_hex(bytes: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
        0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
        0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
        0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
        0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
        0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
        0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
        0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
        0xc67178f2,
    ];
    let mut hash = [
        0x6a09e667u32,
        0xbb67ae85,
        0x3c6ef372,
        0xa54ff53a,
        0x510e527f,
        0x9b05688c,
        0x1f83d9ab,
        0x5be0cd19,
    ];
    let blocks = (bytes.len() + 9).div_ceil(64);
    for index in 0..blocks {
        let start = index * 64;
        let mut block = [0u8; 64];
        let count = bytes.len().saturating_sub(start).min(64);
        if count > 0 {
            block[..count].copy_from_slice(&bytes[start..start + count]);
        }
        if start <= bytes.len() && bytes.len() - start < 64 {
            block[bytes.len() - start] = 0x80;
        }
        if index + 1 == blocks {
            block[56..].copy_from_slice(&(bytes.len() as u64).wrapping_mul(8).to_be_bytes());
        }
        let mut w = [0u32; 64];
        for (word, chunk) in w.iter_mut().zip(block.chunks_exact(4)) {
            *word = u32::from_be_bytes(chunk.try_into().unwrap());
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }
        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut h] = hash;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let t1 = h
                .wrapping_add(s1)
                .wrapping_add((e & f) ^ (!e & g))
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let t2 = s0.wrapping_add((a & b) ^ (a & c) ^ (b & c));
            [a, b, c, d, e, f, g, h] = [t1.wrapping_add(t2), a, b, c, d.wrapping_add(t1), e, f, g];
        }
        for (word, value) in hash.iter_mut().zip([a, b, c, d, e, f, g, h]) {
            *word = word.wrapping_add(value);
        }
    }
    hash.iter().map(|word| format!("{word:08x}")).collect()
}

#[cfg_attr(not(any(target_os = "macos", windows)), allow(dead_code))]
#[derive(Clone, Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgressEvent {
    pub stage: &'static str,
    pub message: String,
}

#[cfg(any(target_os = "macos", windows, test))]
struct UpdateDirectory(std::path::PathBuf);

#[cfg(any(target_os = "macos", windows, test))]
impl UpdateDirectory {
    fn new() -> Result<Self, String> {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let path =
            std::env::temp_dir().join(format!("bosscat-update-{}-{nanos}", std::process::id()));
        #[cfg(not(unix))]
        let builder = std::fs::DirBuilder::new();
        #[cfg(unix)]
        let mut builder = std::fs::DirBuilder::new();
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            builder.mode(0o700);
        }
        builder
            .create(&path)
            .map_err(|e| format!("Could not create private update directory: {e}"))?;
        Ok(Self(path))
    }
}

#[cfg(any(target_os = "macos", windows, test))]
impl Drop for UpdateDirectory {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[cfg(any(target_os = "macos", windows, test))]
fn verify_download(bytes: &[u8], expected: Option<&str>) -> Result<(), String> {
    if bytes.len() <= 100_000 || bytes.len() >= 250 * 1024 * 1024 {
        return Err("Installer size is outside the allowed 100 KB–250 MB range.".into());
    }
    if let Some(expected) = expected {
        if expected.len() != 64
            || !expected.bytes().all(|b| b.is_ascii_hexdigit())
            || sha256_hex(bytes) != expected.to_ascii_lowercase()
        {
            return Err("SHA-256 mismatch; the update was not installed.".into());
        }
    }
    Ok(())
}

#[cfg(any(target_os = "macos", windows))]
fn progress(app: &tauri::AppHandle, stage: &'static str, message: impl Into<String>) {
    use tauri::Emitter;
    let _ = app.emit(
        "update-progress",
        UpdateProgressEvent {
            stage,
            message: message.into(),
        },
    );
}

pub fn perform_in_app_update(app: &tauri::AppHandle) -> Result<String, String> {
    #[cfg(not(any(target_os = "macos", windows)))]
    {
        let _ = app;
        Err("Automatic installation is supported on macOS and Windows; please download from GitHub Releases.".into())
    }
    #[cfg(any(target_os = "macos", windows))]
    {
        use std::io::Read;
        static INSTALL: std::sync::Mutex<()> = std::sync::Mutex::new(());
        let _lock = INSTALL
            .try_lock()
            .map_err(|_| "An update is already being installed.")?;
        let result = check_github_update()?;
        if !result.has_update {
            return Err("BossCat is already up to date.".into());
        }
        let url = result
            .asset_url
            .as_deref()
            .ok_or("No compatible release installer is available.")?;
        validate_asset_url(url)?;
        let name = result
            .asset_name
            .as_deref()
            .ok_or("Missing installer asset name.")?;
        let directory = UpdateDirectory::new()?;
        let extension = if name.to_ascii_lowercase().ends_with(".app.tar.gz") {
            "app.tar.gz"
        } else if name.to_ascii_lowercase().ends_with(".dmg") {
            "dmg"
        } else {
            "exe"
        };
        let archive = directory.0.join(format!("installer.{extension}"));
        progress(app, "downloading", format!("Downloading {name}..."));
        let mut command = Command::new(if cfg!(windows) { "curl.exe" } else { "curl" });
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x0800_0000);
        }
        let output = command
            .args([
                "--disable",
                "-fSL",
                "--max-time",
                "180",
                "--max-filesize",
                "262143999",
                "--proto",
                "=https",
                "--proto-redir",
                "=https",
                "-o",
            ])
            .arg(&archive)
            .arg(url)
            .output()
            .map_err(|e| format!("Could not download update: {e}"))?;
        if !output.status.success() {
            return Err(format!("Could not download update ({}).", output.status));
        }
        progress(app, "verifying", "Verifying SHA-256 integrity...");
        let file = std::fs::File::open(&archive).map_err(|e| e.to_string())?;
        if file.metadata().map_err(|e| e.to_string())?.len() >= 250 * 1024 * 1024 {
            return Err("Installer exceeds 250 MB.".into());
        }
        let mut bytes = Vec::new();
        file.take(250 * 1024 * 1024)
            .read_to_end(&mut bytes)
            .map_err(|e| e.to_string())?;
        verify_download(&bytes, result.asset_sha256.as_deref())?;
        progress(app, "installing", "Installing update...");
        #[cfg(target_os = "macos")]
        install_macos(app, &archive, &directory.0)?;
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            if !bytes.starts_with(b"MZ") {
                return Err("Installer is not a Windows PE executable.".into());
            }
            progress(app, "restarting", "Launching installer...");
            // NSIS must retain the executable while it starts; arrange deferred cleanup.
            launch_windows_installer(&archive, &directory.0)?;
            std::mem::forget(directory);
        }
        #[cfg(target_os = "macos")]
        drop(directory);
        // AppState's Exit handler shuts down workers and shortcuts cleanly.
        app.exit(0);
        Ok(result.latest_version)
    }
}

#[cfg(any(target_os = "macos", test))]
pub fn resolve_macos_app_bundle(exe_path: &std::path::Path) -> std::path::PathBuf {
    exe_path
        .ancestors()
        .find(|path| path.extension().is_some_and(|ext| ext == "app"))
        .unwrap_or_else(|| std::path::Path::new("/Applications/BossCat.app"))
        .to_path_buf()
}

#[cfg(windows)]
fn launch_windows_installer(
    archive: &std::path::Path,
    directory: &std::path::Path,
) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    let child = Command::new(archive)
        .creation_flags(0x0000_0008 | 0x0000_0200)
        .spawn()
        .map_err(|e| format!("Could not launch installer: {e}"))?;
    // Keep the installer on disk until NSIS exits. Cleanup is best effort if
    // PowerShell is unavailable; never delete an installer that is running.
    let cleanup = Command::new("powershell.exe").args(["-NoProfile", "-NonInteractive", "-Command",
        "$ErrorActionPreference = 'Stop'; try { Wait-Process -Id ([int]$env:BOSSCAT_UPDATE_PID) -ErrorAction SilentlyContinue } finally { Remove-Item -LiteralPath $env:BOSSCAT_UPDATE_DIR -Recurse -Force }"])
        .env("BOSSCAT_UPDATE_PID", child.id().to_string()).env("BOSSCAT_UPDATE_DIR", directory)
        .creation_flags(0x0800_0000 | 0x0000_0008).spawn();
    if let Err(error) = cleanup {
        eprintln!("BossCat update temp cleanup could not start: {error}");
    }
    Ok(())
}

#[cfg(target_os = "macos")]
fn checked_status(command: &mut Command, action: &str) -> Result<(), String> {
    let status = command.status().map_err(|e| format!("{action}: {e}"))?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("{action} ({status})"))
    }
}

#[cfg(target_os = "macos")]
struct MountedImage(std::path::PathBuf);

#[cfg(target_os = "macos")]
impl Drop for MountedImage {
    fn drop(&mut self) {
        let _ = Command::new("/usr/bin/hdiutil")
            .arg("detach")
            .arg(&self.0)
            .status();
    }
}

#[cfg(any(target_os = "macos", test))]
fn validate_app_bundle(app: &std::path::Path) -> Result<(), String> {
    use std::fs;
    // Reject links in every required path component, including the app root.
    for relative in ["", "Contents", "Contents/MacOS", "Contents/MacOS/bosscat"] {
        let path = if relative.is_empty() {
            app.to_path_buf()
        } else {
            app.join(relative)
        };
        let metadata =
            fs::symlink_metadata(&path).map_err(|e| format!("Incomplete app bundle: {e}"))?;
        if metadata.file_type().is_symlink()
            || (relative.ends_with("bosscat") && !metadata.is_file())
            || (!relative.ends_with("bosscat") && !metadata.is_dir())
        {
            return Err("App bundle contains an invalid executable path or symbolic link.".into());
        }
    }
    Ok(())
}

#[cfg(any(target_os = "macos", test))]
fn safe_archive_member(name: &str) -> bool {
    let path = std::path::Path::new(name);
    !name.contains('\\')
        && path.components().all(|part| {
            matches!(
                part,
                std::path::Component::Normal(_) | std::path::Component::CurDir
            )
        })
        && path
            .components()
            .filter(|part| *part != std::path::Component::CurDir)
            .next()
            == Some(std::path::Component::Normal(std::ffi::OsStr::new(
                "BossCat.app",
            )))
}

#[cfg(target_os = "macos")]
fn install_macos(
    app: &tauri::AppHandle,
    archive: &std::path::Path,
    directory: &std::path::Path,
) -> Result<(), String> {
    use std::{fs, path::Path};
    let extract = directory.join("extracted");
    fs::create_dir(&extract).map_err(|e| e.to_string())?;
    let extracted_app = extract.join("BossCat.app");
    if archive.extension().is_some_and(|ext| ext == "dmg") {
        let mount = directory.join("mount");
        fs::create_dir(&mount).map_err(|e| e.to_string())?;
        checked_status(
            Command::new("/usr/bin/hdiutil")
                .args(["attach", "-nobrowse", "-readonly", "-mountpoint"])
                .arg(&mount)
                .arg(archive),
            "Could not mount update",
        )?;
        let mounted = MountedImage(mount);
        validate_app_bundle(&mounted.0.join("BossCat.app"))?;
        checked_status(
            Command::new("/usr/bin/ditto")
                .arg(mounted.0.join("BossCat.app"))
                .arg(&extracted_app),
            "Could not copy update from disk image",
        )?;
        drop(mounted);
    } else {
        let members = Command::new("/usr/bin/tar")
            .args(["-tzf"])
            .arg(archive)
            .output()
            .map_err(|e| e.to_string())?;
        let names =
            std::str::from_utf8(&members.stdout).map_err(|_| "Invalid update archive paths")?;
        if !members.status.success() || names.is_empty() || !names.lines().all(safe_archive_member)
        {
            return Err("Update archive contains unsafe paths.".into());
        }
        // Reject archive links before extraction, so a link cannot redirect a
        // later member outside the private directory. Official Tauri bundles
        // contain the native executable and resources without archive links.
        let verbose = Command::new("/usr/bin/tar")
            .args(["-tvzf"])
            .arg(archive)
            .output()
            .map_err(|e| e.to_string())?;
        if !verbose.status.success()
            || String::from_utf8_lossy(&verbose.stdout)
                .lines()
                .any(|line| line.starts_with('l') || line.starts_with('h'))
        {
            return Err("Update archive contains symbolic or hard links.".into());
        }
        checked_status(
            Command::new("/usr/bin/tar")
                .args(["-xzf"])
                .arg(archive)
                .arg("-C")
                .arg(&extract)
                .args(["--no-same-owner", "--no-same-permissions"]),
            "Could not extract update",
        )?;
    }
    validate_app_bundle(&extracted_app)?;
    let _ = Command::new("/usr/bin/xattr")
        .arg("-cr")
        .arg(&extracted_app)
        .status();
    let target = resolve_macos_app_bundle(&std::env::current_exe().map_err(|e| e.to_string())?);
    if target.starts_with(Path::new("/Volumes"))
        || target.to_string_lossy().contains("/AppTranslocation/")
    {
        return Err("Move BossCat to Applications before installing an update.".into());
    }
    // Stage next to the target, so the final replacement is an atomic rename
    // even when the system temp directory is on another filesystem.
    let staging = target.with_extension(format!("app.new-{}", std::process::id()));
    let backup = target.with_extension("app.old");
    if staging.exists() || backup.exists() {
        return Err(
            "A previous update backup/staging bundle exists; recover or remove it first.".into(),
        );
    }
    fs::create_dir(&staging).map_err(|e| format!("Could not stage update beside the app: {e}"))?;
    let staged = UpdateDirectory(staging.clone());
    checked_status(
        Command::new("/usr/bin/ditto")
            .arg(&extracted_app)
            .arg(&staging),
        "Could not stage update",
    )?;
    validate_app_bundle(&staging)?;
    replace_bundle(&staging, &target, &backup)?;
    drop(staged);
    progress(app, "restarting", "Restarting BossCat...");
    let restart = Command::new("/bin/sh")
        .args(["-c", "sleep 0.6 && /usr/bin/open -n \"$1\"", "--"])
        .arg(&target)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn();
    if let Err(error) = restart {
        return Err(format!(
            "Update installed, but could not restart BossCat: {error}"
        ));
    }
    Ok(())
}

#[cfg(any(target_os = "macos", test))]
fn replace_bundle(
    staging: &std::path::Path,
    target: &std::path::Path,
    backup: &std::path::Path,
) -> Result<(), String> {
    use std::fs;
    let had_target = target.try_exists().map_err(|e| e.to_string())?;
    // Never replace or delete a pre-existing recovery copy.
    if fs::symlink_metadata(backup).is_ok() {
        return Err("Update backup already exists.".into());
    }
    if had_target {
        fs::rename(target, backup).map_err(|e| format!("Could not back up installed app: {e}"))?;
    }
    if let Err(error) = fs::rename(staging, target) {
        if had_target {
            fs::rename(backup, target).map_err(|rollback| format!("Install failed ({error}); rollback failed ({rollback}). Previous app remains at {}", backup.display()))?;
        }
        return Err(format!("Could not install update: {error}"));
    }
    if had_target {
        let _ = fs::remove_dir_all(backup);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sha256_matches_nist_vectors_including_long_messages() {
        // https://www.nist.gov/itl/ai/ai-standards-and-guidelines-group/nsrl-test-data
        for (input, expected) in [
            (
                &b""[..],
                "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            ),
            (
                &b"abc"[..],
                "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            ),
            (
                &b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"[..],
                "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
            ),
        ] {
            assert_eq!(sha256_hex(input), expected);
        }
        assert_eq!(
            sha256_hex(&vec![b'a'; 1_000_000]),
            "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0"
        );
    }

    fn asset(name: &str, digest: serde_json::Value) -> serde_json::Value {
        serde_json::json!({ "name": name, "browser_download_url": format!("{ASSET_PREFIX}v99.0.0/{name}"), "digest": digest })
    }

    #[test]
    fn platform_assets_prefer_native_installers_and_normalize_valid_sha256() {
        let digest = format!("sha256:{}", "AB".repeat(32));
        let assets = [
            asset("BossCat_universal.dmg", serde_json::Value::Null),
            asset("BossCat_aarch64.dmg", serde_json::Value::Null),
            asset("BossCat_universal.app.tar.gz", serde_json::json!(digest)),
            asset("BossCat.exe", serde_json::Value::Null),
            asset("BossCat_x64-setup.exe", serde_json::Value::Null),
            asset("BossCat.AppImage", serde_json::Value::Null),
        ];
        let selected = select_platform_asset("macos", &assets).unwrap();
        assert_eq!(selected.0, "BossCat_universal.app.tar.gz");
        assert_eq!(selected.2, Some("ab".repeat(32)));
        assert_eq!(
            select_platform_asset("macos", &assets[..2]).unwrap().0,
            "BossCat_universal.dmg"
        );
        assert_eq!(
            select_platform_asset("windows", &assets).unwrap().0,
            "BossCat_x64-setup.exe"
        );
        assert_eq!(
            select_platform_asset("linux", &assets).unwrap().0,
            "BossCat.AppImage"
        );
        assert!(select_platform_asset("other", &assets).is_none());
        assert!(select_platform_asset("macos", &[]).is_none());
        for digest in [
            "sha256:abc".into(),
            format!("sha256:{}", "g".repeat(64)),
            format!("sha512:{}", "a".repeat(64)),
        ] {
            assert_eq!(
                select_platform_asset(
                    "macos",
                    &[asset(
                        "BossCat_universal.app.tar.gz",
                        serde_json::json!(digest)
                    )]
                )
                .unwrap()
                .2,
                None
            );
        }
    }

    #[test]
    fn installer_assets_reject_unsafe_urls_even_with_matching_names() {
        for url in [
            "https://evil.test/a.app.tar.gz",
            "https://github.com/langty-lty/bosscat-evil/releases/download/v1/BossCat.app.tar.gz",
            RELEASES_URL,
            "https://github.com/langty-lty/bosscat/releases/download/../BossCat.app.tar.gz",
            "https://github.com/langty-lty/bosscat/releases/download/v1/a.app.tar.gz?bad",
        ] {
            let mut candidate = asset("BossCat_universal.app.tar.gz", serde_json::Value::Null);
            candidate["browser_download_url"] = serde_json::json!(url);
            assert!(
                select_platform_asset("macos", &[candidate]).is_none(),
                "{url}"
            );
        }
    }

    #[test]
    fn release_metadata_sets_auto_install_only_for_available_new_native_assets() {
        let body = serde_json::to_vec(&serde_json::json!({"tag_name": "v99.0.0", "assets": [
            asset("BossCat_universal.app.tar.gz", serde_json::json!(format!("sha256:{}", "a".repeat(64)))),
            asset("BossCat_x64-setup.exe", serde_json::Value::Null),
            asset("BossCat.AppImage", serde_json::Value::Null)
        ]})).unwrap();
        let report = check_with_fetch(|_| Some(body.clone())).unwrap();
        assert!(report.asset_name.is_some() && report.asset_url.is_some());
        assert_eq!(
            report.can_auto_install,
            cfg!(any(target_os = "macos", windows))
        );
        let no_asset = check_with_fetch(|_| Some(br#"{"tag_name":"v99.0.0"}"#.to_vec())).unwrap();
        assert!(!no_asset.can_auto_install);
        assert!(
            no_asset.asset_name.is_none()
                && no_asset.asset_url.is_none()
                && no_asset.asset_sha256.is_none()
        );
    }

    #[test]
    fn update_download_verification_checks_size_and_hash() {
        assert!(verify_download(&[0; 100_000], None).is_err());
        let bytes = vec![42; 100_001];
        assert!(verify_download(&bytes, None).is_ok());
        assert!(verify_download(&bytes, Some(&sha256_hex(&bytes))).is_ok());
        assert!(verify_download(&bytes, Some(&"0".repeat(64)))
            .unwrap_err()
            .contains("SHA-256"));
        assert!(verify_download(&bytes, Some("bad")).is_err());
    }

    #[test]
    fn update_directory_is_private_and_cleaned_up_on_error() {
        let mut path = None;
        let failure = (|| -> Result<(), String> {
            let dir = UpdateDirectory::new()?;
            path = Some(dir.0.clone());
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                assert_eq!(
                    std::fs::metadata(&dir.0).unwrap().permissions().mode() & 0o777,
                    0o700
                );
            }
            std::fs::write(dir.0.join("partial"), b"download").unwrap();
            Err("simulated download failure".into())
        })();
        assert!(failure.is_err());
        assert!(!path.unwrap().exists());
    }

    #[test]
    fn macos_bundle_resolution_and_archive_paths_are_bounded() {
        use std::path::Path;
        assert_eq!(
            resolve_macos_app_bundle(Path::new(
                "/Applications/BossCat.app/Contents/MacOS/bosscat"
            )),
            Path::new("/Applications/BossCat.app")
        );
        assert_eq!(
            resolve_macos_app_bundle(Path::new("/tmp/bosscat")),
            Path::new("/Applications/BossCat.app")
        );
        for path in [
            "BossCat.app/Contents/MacOS/bosscat",
            "./BossCat.app/Contents/Info.plist",
        ] {
            assert!(safe_archive_member(path));
        }
        for path in [
            "/BossCat.app/file",
            "../BossCat.app/file",
            "BossCat.app/../../evil",
            "Other.app/file",
            "BossCat.app\\..\\evil",
        ] {
            assert!(!safe_archive_member(path));
        }
    }

    #[test]
    fn macos_bundle_validation_rejects_symlink_executable_and_swap_rolls_back() {
        use std::fs;
        let dir = UpdateDirectory::new().unwrap();
        let original = dir.0.join("BossCat.app");
        fs::create_dir_all(original.join("Contents/MacOS")).unwrap();
        fs::write(original.join("Contents/MacOS/bosscat"), b"original").unwrap();
        assert!(validate_app_bundle(&original).is_ok());
        #[cfg(unix)]
        {
            let linked = dir.0.join("Linked.app");
            std::os::unix::fs::symlink(&original, &linked).unwrap();
            assert!(validate_app_bundle(&linked).is_err());
        }
        let backup = dir.0.join("BossCat.app.old");
        assert!(replace_bundle(&dir.0.join("missing"), &original, &backup).is_err());
        assert_eq!(
            fs::read(original.join("Contents/MacOS/bosscat")).unwrap(),
            b"original"
        );
        assert!(!backup.exists());
        #[cfg(unix)]
        {
            let exe = original.join("Contents/MacOS/bosscat");
            fs::remove_file(&exe).unwrap();
            std::os::unix::fs::symlink("/bin/sh", &exe).unwrap();
            assert!(validate_app_bundle(&original).is_err());
        }
        let staging = dir.0.join("new.app");
        fs::create_dir(&staging).unwrap();
        fs::write(staging.join("new"), b"replacement").unwrap();
        replace_bundle(&staging, &original, &backup).unwrap();
        assert_eq!(fs::read(original.join("new")).unwrap(), b"replacement");
        assert!(!backup.exists());
    }

    #[test]
    fn update_progress_event_has_the_frontend_contract() {
        let event = serde_json::to_value(UpdateProgressEvent {
            stage: "downloading",
            message: "Downloading...".into(),
        })
        .unwrap();
        assert_eq!(
            event,
            serde_json::json!({"stage": "downloading", "message": "Downloading..."})
        );
    }

    #[test]
    fn masked_attribution_decodes_to_the_original_author_and_license() {
        assert_eq!(decode_attribution(AUTHOR_NAME), "langty-lty");
        assert_eq!(decode_attribution(AUTHOR_QQ), "673102075");
        assert_eq!(
            decode_attribution(STAR_URL),
            "https://github.com/langty-lty/bosscat"
        );
        assert_eq!(decode_attribution(LICENSE), "GPL-3.0-only");
    }

    #[test]
    fn attribution_seal_matches_the_fnv1a64_reference_vector() {
        let seal = compute_attribution_seal(
            "langty-lty",
            "673102075",
            "https://github.com/langty-lty/bosscat",
            "GPL-3.0-only",
        );
        assert_eq!(seal, "c06b22f1b33cf214");
        assert_eq!(seal.len(), 16);
        assert!(seal
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte)));
        assert_eq!(seal, version_info().attribution_seal);
    }

    #[test]
    fn attribution_seal_changes_when_any_field_changes() {
        let info = version_info();
        let fields = [
            info.author_name,
            info.author_qq,
            info.star_url,
            info.license,
        ];
        for index in 0..fields.len() {
            let mut changed = fields.clone();
            changed[index].push('!');
            assert_ne!(
                compute_attribution_seal(&changed[0], &changed[1], &changed[2], &changed[3]),
                info.attribution_seal,
                "changing field {index} must change the seal",
            );
        }
    }

    #[test]
    fn star_button_accepts_the_original_github_repository() {
        assert_eq!(
            validate_update_url("https://github.com/langty-lty/bosscat"),
            Ok("https://github.com/langty-lty/bosscat"),
        );
        assert_eq!(
            validate_update_url(&version_info().star_url),
            Ok("https://github.com/langty-lty/bosscat"),
        );
    }

    #[test]
    fn compares_major_minor_and_patch_numerically() {
        for (current, latest) in [
            ("0.6.1", "0.6.2"),
            ("0.9.9", "0.10.0"),
            ("0.99.99", "1.0.0"),
            ("9.9.9", "10.0.0"),
            ("1.0.9", "1.0.10"),
            ("1.0.0", "18446744073709551616.0.0"),
        ] {
            assert!(is_newer_version(current, latest), "{current} -> {latest}");
            assert!(!is_newer_version(latest, current), "{latest} -> {current}");
        }
    }

    #[test]
    fn accepts_version_prefixes_and_ignores_build_metadata() {
        assert!(is_newer_version("v0.6.1", "V0.6.2+build.001"));
        assert!(is_newer_version("V0.6.1+old", "v0.6.2"));
        for (current, latest) in [
            ("0.6.1", "0.6.1"),
            ("v0.6.1", "V0.6.1"),
            ("0.6.1+one", "0.6.1+two"),
            ("0.6.1-rc.1+one", "0.6.1-rc.1+two"),
        ] {
            assert!(!is_newer_version(current, latest));
            assert!(!is_newer_version(latest, current));
        }
    }

    #[test]
    fn orders_prereleases_before_stable_and_by_semver_identifiers() {
        let versions = [
            "1.0.0-alpha",
            "1.0.0-alpha.1",
            "1.0.0-alpha.beta",
            "1.0.0-beta",
            "1.0.0-beta.2",
            "1.0.0-beta.11",
            "1.0.0-rc.1",
            "1.0.0-rc.2",
            "1.0.0-rc.10",
            "1.0.0",
        ];
        for pair in versions.windows(2) {
            assert!(is_newer_version(pair[0], pair[1]));
            assert!(!is_newer_version(pair[1], pair[0]));
        }
        assert!(is_newer_version("0.6.1", "0.6.2-beta"));
        assert!(!is_newer_version("0.6.2-beta", "0.6.1"));
        assert!(is_newer_version("1.0.0-99", "1.0.0-alpha"));
    }

    #[test]
    fn invalid_versions_never_report_an_update() {
        for invalid in [
            "",
            "latest",
            "1",
            "1.2",
            "1.2.3.4",
            "vv1.2.3",
            " 1.2.3",
            "1.2.3\n",
            "01.2.3",
            "1.02.3",
            "1.2.03",
            "-1.2.3",
            "1.2.x",
            "1.2.3-",
            "1.2.3-rc..1",
            "1.2.3-01",
            "1.2.3-rc.01",
            "1.2.3+",
            "1.2.3+one+two",
            "1.2.3+one..two",
            "1.2.3-猫",
            "1.2.3_beta",
        ] {
            assert!(!is_newer_version(invalid, "9.9.9"), "{invalid:?}");
            assert!(!is_newer_version("0.0.0", invalid), "{invalid:?}");
        }
    }

    #[test]
    fn parses_release_version_and_safe_page() {
        assert_eq!(
            parse_release_response(
                br#"{"tag_name":"v0.6.2","html_url":"https://github.com/langty-lty/bosscat/releases/tag/v0.6.2"}"#
            ),
            Some(("0.6.2".into(), format!("{RELEASES_URL}/tag/v0.6.2"), None))
        );
        assert_eq!(
            parse_release_response(br#"{"tag_name":"V1.0.0-rc.1+build.2"}"#),
            Some(("1.0.0-rc.1+build.2".into(), RELEASES_URL.into(), None))
        );
    }

    #[test]
    fn unsafe_or_missing_release_urls_use_the_safe_default() {
        for url in [
            "https://evil.test/releases",
            "https://github.com/langty-lty/bosscat.evil/releases",
            "http://github.com/langty-lty/bosscat/releases",
            "https://github.com/langty-lty/bosscat/../other",
        ] {
            let body = serde_json::json!({"tag_name": "v0.6.2", "html_url": url});
            assert_eq!(
                parse_release_response(&serde_json::to_vec(&body).unwrap()),
                Some(("0.6.2".into(), RELEASES_URL.into(), None))
            );
        }
        assert_eq!(
            parse_release_response(br#"{"tag_name":"0.6.2","html_url":42}"#),
            Some(("0.6.2".into(), RELEASES_URL.into(), None))
        );
    }

    #[test]
    fn rejects_missing_invalid_and_malformed_release_versions() {
        for body in [
            "not json",
            "null",
            "[]",
            "{}",
            r#"{"tag_name":42}"#,
            r#"{"tag_name":""}"#,
            r#"{"tag_name":"vnext"}"#,
            r#"{"tag_name":"v0.6"}"#,
        ] {
            assert!(parse_release_response(body.as_bytes()).is_none());
        }
    }

    #[test]
    fn parses_package_version_and_rejects_invalid_responses() {
        assert_eq!(
            parse_package_response(br#"{"name":"bosscat","version":"0.6.2"}"#),
            Some("0.6.2".into())
        );
        assert_eq!(
            parse_package_response(br#"{"version":"v1.0.0-beta+test"}"#),
            Some("1.0.0-beta+test".into())
        );
        for body in [
            "not json",
            "null",
            "[]",
            "{}",
            r#"{"version":null}"#,
            r#"{"version":"latest"}"#,
            r#"{"version":"0.6"}"#,
        ] {
            assert!(parse_package_response(body.as_bytes()).is_none());
        }
    }

    #[test]
    fn accepts_only_repository_home_and_paths() {
        for url in [
            REPO_URL.to_owned(),
            format!("{REPO_URL}/"),
            RELEASES_URL.to_owned(),
            format!("{RELEASES_URL}/tag/v0.6.2-rc.1+build"),
            format!("{REPO_URL}/tree/main"),
        ] {
            assert_eq!(validate_update_url(&url).unwrap(), url);
        }
    }

    #[test]
    fn rejects_other_domains_protocols_and_repository_prefix_tricks() {
        for url in [
            "",
            "https://evil.test",
            "https://github.com.evil.test/langty-lty/bosscat",
            "https://github.com@evil.test/langty-lty/bosscat",
            "http://github.com/langty-lty/bosscat",
            "file:///tmp/bosscat",
            "javascript:alert(1)",
            "//github.com/langty-lty/bosscat",
            "https://github.com/langty-lty/bosscat-evil/releases",
            "https://github.com/langty-lty/bosscat.evil/releases",
            "https://github.com/langty-lty/bosscat@evil.test/releases",
            "https://github.com/langty-lty/bosscat/../../other",
            "https://github.com/langty-lty/bosscat/./releases",
            "https://github.com/langty-lty/bosscat/%2e%2e/other",
        ] {
            assert!(validate_update_url(url).is_err(), "{url:?}");
        }
    }

    #[test]
    fn rejects_controls_whitespace_quotes_and_shell_metacharacters() {
        for suffix in [
            "\n", "\r", "\0", "\t", " ", "\u{7f}", "\u{a0}", "\u{202e}", "'", "\"", "`", "$HOME",
            "$(id)", ";id", "|id", "&id", "<id", ">id", "\\evil", "*", "?query", "[x]", "{x}",
            "#comment", "%0A", "%PATH%",
        ] {
            let url = format!("{RELEASES_URL}/{suffix}");
            assert!(validate_update_url(&url).is_err(), "{url:?}");
            // Validation must fail before any native opener can be launched.
            assert!(open_update_page(Some(&url)).is_err());
        }
    }

    #[test]
    fn valid_release_wins_without_fetching_package_json() {
        let mut requests = Vec::new();
        let result = check_with_fetch(|url| {
            requests.push(url.to_owned());
            Some(br#"{"tag_name":"v99.0.0"}"#.to_vec())
        })
        .unwrap();
        assert_eq!(requests, [LATEST_RELEASE_API]);
        assert_eq!(result.latest_version, "99.0.0");
        assert_eq!(result.release_url, RELEASES_URL);
        assert!(result.has_update);
        assert_eq!(result.build_id, version_info().build_id);
    }

    #[test]
    fn failed_or_invalid_release_falls_back_to_package_json() {
        for release in [None, Some(br#"{"message":"Not Found"}"#.to_vec())] {
            let mut requests = Vec::new();
            let result = check_with_fetch(|url| {
                requests.push(url.to_owned());
                if url == LATEST_RELEASE_API {
                    release.clone()
                } else {
                    Some(br#"{"version":"0.6.1"}"#.to_vec())
                }
            })
            .unwrap();
            assert_eq!(requests, [LATEST_RELEASE_API, PACKAGE_URL]);
            assert_eq!(result.current_version, env!("CARGO_PKG_VERSION"));
            assert_eq!(result.latest_version, "0.6.1");
            assert_eq!(result.release_url, REPO_URL);
            assert!(!result.has_update);
        }
    }

    #[test]
    fn both_failed_or_invalid_sources_return_a_clear_error() {
        assert_eq!(check_with_fetch(|_| None).unwrap_err(), CHECK_FAILED);
        assert_eq!(
            check_with_fetch(|_| Some(b"{}".to_vec())).unwrap_err(),
            CHECK_FAILED
        );
    }

    #[test]
    fn version_info_has_consistent_nonempty_fields_and_camel_case_json() {
        let info = version_info();
        assert_eq!(info.current_version, env!("CARGO_PKG_VERSION"));
        assert!(parse_version(&info.current_version).is_some());
        assert!(!info.git_sha.is_empty());
        assert!(info.build_unix > 0);
        assert_eq!(
            info.build_id,
            format!(
                "{}-{}-{}",
                info.current_version, info.git_sha, info.build_unix
            )
        );
        assert_eq!(info.repo_url, REPO_URL);
        let json = serde_json::to_value(&info).unwrap();
        assert_eq!(json["currentVersion"], info.current_version);
        assert_eq!(json["gitSha"], info.git_sha);
        assert_eq!(json["buildUnix"], info.build_unix);
        assert_eq!(json["buildId"], info.build_id);
        assert_eq!(json["repoUrl"], REPO_URL);
        assert_eq!(json["authorName"], "langty-lty");
        assert_eq!(json["authorQq"], "673102075");
        assert_eq!(json["starUrl"], REPO_URL);
        assert_eq!(json["license"], "GPL-3.0-only");
        assert_eq!(json["attributionSeal"], "c06b22f1b33cf214");
        assert_eq!(json.as_object().unwrap().len(), 10);
    }

    #[test]
    fn update_result_uses_the_frontend_camel_case_contract() {
        let result = check_with_fetch(|_| Some(br#"{"tag_name":"v99.0.0"}"#.to_vec())).unwrap();
        let json = serde_json::to_value(&result).unwrap();
        assert_eq!(json["currentVersion"], result.current_version);
        assert_eq!(json["latestVersion"], "99.0.0");
        assert_eq!(json["hasUpdate"], true);
        assert_eq!(json["releaseUrl"], RELEASES_URL);
        assert_eq!(json["buildId"], result.build_id);
        assert_eq!(json.as_object().unwrap().len(), 9);
    }
}
