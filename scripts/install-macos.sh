#!/usr/bin/env bash
# Install/upgrade the latest universal macOS release. No jq or Python required.
set -euo pipefail

fail() { printf 'BossCat: %s\n' "$*" >&2; exit 1; }
say() { printf 'BossCat: %s\n' "$*"; }

[[ "$(uname -s)" == Darwin ]] || fail 'This installer supports macOS only.'
for tool in awk sed tar shasum mktemp cp mv mkdir rmdir rm find readlink dirname tr xattr; do
  command -v "$tool" >/dev/null 2>&1 || fail "Required command not found: $tool"
done

staging=$(mktemp -d "${TMPDIR:-/tmp}/bosscat-install.XXXXXX")
staging=$(cd -P -- "$staging" && pwd)
pending=''
backup=''
destination=''
install_lock=''
committed=0
cleanup() {
  local status=$? keep_pending=0
  trap - EXIT
  if [[ -n "$backup" && -d "$backup" && "$committed" != 1 ]]; then
    if [[ -e "$destination" || -L "$destination" ]]; then rm -rf -- "$destination"; fi
    if ! mv "$backup" "$destination"; then
      printf 'BossCat: Restore the previous app manually from %s\n' "$backup" >&2
      keep_pending=1
      status=1
    fi
  fi
  if [[ -n "$pending" && "$keep_pending" == 0 ]]; then rm -rf -- "$pending"; fi
  if [[ -n "$install_lock" ]]; then rmdir "$install_lock"; fi
  rm -rf -- "$staging"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

release_json="$staging/release.json"
if [[ -n "${BOSSCAT_RELEASE_JSON_FILE:-}" ]]; then
  cp "$BOSSCAT_RELEASE_JSON_FILE" "$release_json"
else
  command -v curl >/dev/null 2>&1 || fail 'Required command not found: curl'
  say 'Looking up the latest GitHub release…'
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' \
    --connect-timeout 15 --max-time 60 --retry 2 \
    --header 'Accept: application/vnd.github+json' --header 'User-Agent: BossCat-installer' \
    --output "$release_json" 'https://api.github.com/repos/langty-lty/bosscat/releases/latest'
fi

# Parse JSON structurally so asset URLs and digests cannot come from different
# assets (or an uploader/description). POSIX awk also works on stock macOS.
LC_ALL=C awk '
  function bad() { print "BossCat: Invalid release JSON or missing universal app archive." > "/dev/stderr"; exit 1 }
  function space() { while (substr(json, pos, 1) ~ /^[ \t\r\n]$/) pos++ }
  function expect(c) { space(); if (substr(json, pos++, 1) != c) bad() }
  function string(    result, c, escape, hex, code, i) {
    expect("\"")
    while (pos <= length(json)) {
      c = substr(json, pos++, 1)
      if (c == "\"") return result
      if (c ~ /[[:cntrl:]]/) bad()
      if (c != "\\") { result = result c; continue }
      escape = substr(json, pos++, 1)
      if (escape == "\"" || escape == "\\" || escape == "/") result = result escape
      else if (escape == "b") result = result sprintf("%c", 8)
      else if (escape == "f") result = result sprintf("%c", 12)
      else if (escape == "n") result = result "\n"
      else if (escape == "r") result = result "\r"
      else if (escape == "t") result = result "\t"
      else if (escape == "u") {
        hex = substr(json, pos, 4)
        if (length(hex) != 4 || hex ~ /[^0-9a-fA-F]/) bad()
        pos += 4; code = 0
        for (i = 1; i <= 4; i++) code = code * 16 + index("0123456789abcdef", tolower(substr(hex, i, 1))) - 1
        # Only ASCII is needed for the selected name, URL and digest.
        result = result (code < 128 ? sprintf("%c", code) : "\\u" hex)
      } else bad()
    }
    bad()
  }
  function parse(depth, scope,    c, key, child, text) {
    if (depth > 64) bad()
    space(); c = substr(json, pos, 1)
    if (c == "{") {
      pos++; space()
      if (substr(json, pos, 1) != "}") {
        while (1) {
          key = string(); expect(":"); child = ""
          if (scope == "root" && key == "assets") {
            if (assets_seen++) bad()
            child = "assets"
          }
          parse(depth + 1, child)
          if (child == "assets" && kind != "array") bad()
          if (scope == "asset" && (key == "name" || key == "browser_download_url" || key == "digest")) {
            if (seen[key]++) bad()
            if (kind == "string") fields[key] = value
            else if (key == "digest" && kind == "null") fields[key] = ""
            else bad()
          }
          space(); c = substr(json, pos++, 1)
          if (c == "}") break
          if (c != ",") bad()
        }
      } else pos++
      kind = "object"; value = ""; return
    }
    if (c == "[") {
      pos++; space()
      if (substr(json, pos, 1) != "]") {
        while (1) {
          child = ""
          if (scope == "assets") {
            delete fields["name"]; delete fields["browser_download_url"]; delete fields["digest"]
            delete seen["name"]; delete seen["browser_download_url"]; delete seen["digest"]
            child = "asset"
          }
          parse(depth + 1, child)
          if (scope == "assets") {
            if (kind != "object") bad()
            if (fields["name"] == "BossCat_universal.app.tar.gz") {
              if (++matches != 1) bad()
              url = fields["browser_download_url"]; digest = fields["digest"]
            }
          }
          space(); c = substr(json, pos++, 1)
          if (c == "]") break
          if (c != ",") bad()
        }
      } else pos++
      kind = "array"; value = ""; return
    }
    if (c == "\"") { value = string(); kind = "string"; return }
    text = substr(json, pos)
    if (match(text, /^(true|false|null)/)) {
      value = substr(text, 1, RLENGTH); kind = value; pos += RLENGTH; return
    }
    if (match(text, /^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?/)) {
      value = substr(text, 1, RLENGTH); kind = "number"; pos += RLENGTH; return
    }
    bad()
  }
  { json = json $0 "\n"; if (length(json) > 16777216) bad() }
  END {
    # An earlier input-size failure must not resume parsing in END.
    if (length(json) > 16777216) exit 1
    pos = 1; parse(0, "root"); space()
    if (kind != "object" || pos <= length(json) || matches != 1 || url == "") bad()
    if (url ~ /[[:space:][:cntrl:]]/ || digest ~ /[[:space:][:cntrl:]]/) bad()
    print url; print digest
  }
' "$release_json" > "$staging/asset.txt"

asset_url=$(sed -n '1p' "$staging/asset.txt")
digest=$(sed -n '2p' "$staging/asset.txt")
[[ "$asset_url" =~ ^https://github\.com/langty-lty/bosscat/releases/download/[A-Za-z0-9._+-]+/BossCat_universal\.app\.tar\.gz$ \
  && "$asset_url" != */../* && "$asset_url" != */./* ]] \
  || fail 'Refusing an archive URL outside the official GitHub release path.'
if [[ -n "$digest" && ! "$digest" =~ ^sha256:[0-9a-fA-F]{64}$ ]]; then
  fail 'Invalid SHA-256 digest in GitHub release metadata.'
fi

archive="$staging/BossCat_universal.app.tar.gz"
if [[ -n "${BOSSCAT_ARCHIVE_FILE:-}" ]]; then
  cp "$BOSSCAT_ARCHIVE_FILE" "$archive"
else
  command -v curl >/dev/null 2>&1 || fail 'Required command not found: curl'
  say 'Downloading the universal app archive…'
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' \
    --connect-timeout 15 --max-time 600 --retry 2 --output "$archive" "$asset_url"
fi

if [[ -n "$digest" ]]; then
  expected=$(printf '%s' "${digest#sha256:}" | tr '[:upper:]' '[:lower:]')
  actual=$(shasum -a 256 "$archive" | awk '{ print $1 }')
  [[ "$actual" == "$expected" ]] || fail 'SHA-256 mismatch; your installed app was not changed.'
  say 'SHA-256 verified.'
else
  say 'Warning: GitHub provided no SHA-256 digest; archive integrity cannot be verified.' >&2
fi

# Check every member before extracting; never allow a second top-level item or
# absolute/parent paths to escape the staging directory.
tar -tzf "$archive" > "$staging/members.txt"
LC_ALL=C awk '
  {
    path = $0; sub(/^\.\//, "", path)
    if (path ~ /[[:cntrl:]]/ || path ~ /^\// || path ~ /(^|\/)\.\.(\/|$)/ ||
        (path != "BossCat.app" && path !~ /^BossCat\.app\//)) exit 1
    count++
  }
  END { if (!count) exit 1 }
' "$staging/members.txt" || fail 'Unsafe archive paths; expected only BossCat.app.'
mkdir "$staging/extracted"
tar -xzf "$archive" --no-same-owner --no-same-permissions -C "$staging/extracted"
app="$staging/extracted/BossCat.app"
[[ -d "$app" && ! -L "$app" && -f "$app/Contents/Info.plist" && -d "$app/Contents/MacOS" ]] \
  || fail 'The archive does not contain a valid BossCat.app bundle.'

# Framework symlinks are normal, but none may resolve outside this app bundle.
find "$app" -type l -print0 | while IFS= read -r -d '' link; do
  target=$(readlink "$link")
  [[ "$target" != /* && -e "$link" ]] || fail 'Unsafe or broken symlink in the app archive.'
  resolved_parent=$(cd -P -- "$(dirname -- "$link")/$(dirname -- "$target")" && pwd) \
    || fail 'Unresolvable symlink in the app archive.'
  case "$resolved_parent" in "$app"|"$app"/*) ;; *) fail 'App symlink escapes the bundle.' ;; esac
done

if [[ -n "${BOSSCAT_INSTALL_DIR:-}" ]]; then
  install_dir=$BOSSCAT_INSTALL_DIR
elif [[ -d /Applications && -w /Applications ]]; then
  install_dir=/Applications
else
  [[ -n "${HOME:-}" ]] || fail 'HOME is not set; specify BOSSCAT_INSTALL_DIR.'
  install_dir="$HOME/Applications"
fi
mkdir -p -- "$install_dir"
install_dir=$(cd -P -- "$install_dir" && pwd)
destination="$install_dir/BossCat.app"
if ! mkdir "$install_dir/.bosscat-install.lock"; then
  fail "Another installation is active (or left a stale lock): $install_dir/.bosscat-install.lock"
fi
install_lock="$install_dir/.bosscat-install.lock"
[[ ! -L "$destination" ]] || fail 'Refusing to replace a symlink at the installation path.'
[[ ! -e "$destination" || -d "$destination" ]] || fail 'The installation path is not an app directory.'
pending=$(mktemp -d "$install_dir/.bosscat-install.XXXXXX")
cp -R "$app" "$pending/BossCat.app"
xattr -cr "$pending/BossCat.app"

if [[ -d "$destination" ]]; then
  # Quit a running copy before replacing it so opening the app starts the update.
  command -v osascript >/dev/null 2>&1 || fail 'Quit BossCat first; osascript is unavailable.'
  osascript -e 'if application id "dev.bosscat.desktop" is running then tell application id "dev.bosscat.desktop" to quit' \
    >/dev/null 2>&1 || fail 'Could not quit BossCat. Quit it manually and rerun the installer.'
  backup="$pending/previous.app"
  mv "$destination" "$backup"
fi
mv "$pending/BossCat.app" "$destination"
committed=1
say "Installed $destination"
if [[ "${BOSSCAT_NO_OPEN:-0}" != 1 ]]; then
  open "$destination"
fi
