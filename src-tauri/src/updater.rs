use std::{cmp::Ordering, process::Command};

const REPO_URL: &str = "https://github.com/langty-lty/bosscat";
const RELEASES_URL: &str = "https://github.com/langty-lty/bosscat/releases";
const LATEST_RELEASE_API: &str = "https://api.github.com/repos/langty-lty/bosscat/releases/latest";
const PACKAGE_URL: &str = "https://raw.githubusercontent.com/langty-lty/bosscat/main/package.json";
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

fn parse_release_response(body: &[u8]) -> Option<(String, String)> {
    let value: serde_json::Value = serde_json::from_slice(body).ok()?;
    let version = json_version(&value, "tag_name")?;
    let release_url = value
        .get("html_url")
        .and_then(serde_json::Value::as_str)
        .and_then(|url| validate_update_url(url).ok())
        .unwrap_or(RELEASES_URL);
    Some((version, release_url.to_owned()))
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
    let (latest_version, release_url) = fetch(LATEST_RELEASE_API)
        .and_then(|body| parse_release_response(&body))
        .or_else(|| {
            fetch(PACKAGE_URL)
                .and_then(|body| parse_package_response(&body))
                .map(|version| (version, REPO_URL.to_owned()))
        })
        .ok_or_else(|| CHECK_FAILED.to_owned())?;
    let info = version_info();
    Ok(UpdateCheckResult {
        has_update: is_newer_version(&info.current_version, &latest_version),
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

#[cfg(test)]
mod tests {
    use super::*;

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
            Some(("0.6.2".into(), format!("{RELEASES_URL}/tag/v0.6.2")))
        );
        assert_eq!(
            parse_release_response(br#"{"tag_name":"V1.0.0-rc.1+build.2"}"#),
            Some(("1.0.0-rc.1+build.2".into(), RELEASES_URL.into()))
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
                Some(("0.6.2".into(), RELEASES_URL.into()))
            );
        }
        assert_eq!(
            parse_release_response(br#"{"tag_name":"0.6.2","html_url":42}"#),
            Some(("0.6.2".into(), RELEASES_URL.into()))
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
        assert_eq!(json.as_object().unwrap().len(), 5);
    }
}
