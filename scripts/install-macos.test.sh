#!/usr/bin/env bash
# Fully offline: all apps, staging folders and commands stay in a private fixture.
set -euo pipefail

script_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
work=$(mktemp -d "${TMPDIR:-/tmp}/bosscat-installer-test.XXXXXX")
work=$(cd -P -- "$work" && pwd)
cleanup() {
  status=$?
  if [[ "$status" != 0 && -f "$work/output.log" ]]; then cat "$work/output.log" >&2; fi
  rm -rf -- "$work"
  exit "$status"
}
trap cleanup EXIT
mkdir -p "$work/bin" "$work/staging" "$work/source/BossCat.app/Contents/MacOS"
printf '<plist><dict><key>CFBundleIdentifier</key><string>dev.bosscat.desktop</string></dict></plist>\n' \
  > "$work/source/BossCat.app/Contents/Info.plist"
printf '#!/bin/sh\nexit 0\n' > "$work/source/BossCat.app/Contents/MacOS/bosscat"
chmod +x "$work/source/BossCat.app/Contents/MacOS/bosscat"
ln -s MacOS/bosscat "$work/source/BossCat.app/Contents/executable-link"
tar -czf "$work/BossCat.app.tar.gz" -C "$work/source" BossCat.app
sha=$(shasum -a 256 "$work/BossCat.app.tar.gz" | awk '{ print $1 }')
url='https://github.com/langty-lty/bosscat/releases/download/v0.8.0/BossCat_universal.app.tar.gz'

cat > "$work/bin/uname" <<'SH'
#!/bin/sh
printf 'Darwin\n'
SH
cat > "$work/bin/xattr" <<'SH'
#!/bin/sh
printf 'xattr %s %s\n' "$1" "$2" >> "$BOSSCAT_TEST_COMMAND_LOG"
test "${BOSSCAT_TEST_XATTR_FAIL:-0}" != 1
SH
cat > "$work/bin/open" <<'SH'
#!/bin/sh
printf 'open %s\n' "$1" >> "$BOSSCAT_TEST_COMMAND_LOG"
SH
cat > "$work/bin/osascript" <<'SH'
#!/bin/sh
printf 'osascript\n' >> "$BOSSCAT_TEST_COMMAND_LOG"
SH
cat > "$work/bin/curl" <<'SH'
#!/bin/sh
if [ "${BOSSCAT_TEST_CURL_FIXTURES:-0}" = 1 ]; then
  output=''
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --output) output=$2; shift 2 ;;
      *) url=$1; shift ;;
    esac
  done
  printf 'mock-curl %s\n' "$url" >> "$BOSSCAT_TEST_COMMAND_LOG"
  case "$url" in
    https://api.github.com/repos/langty-lty/bosscat/releases/latest) cp "$BOSSCAT_TEST_RELEASE_JSON" "$output" ;;
    https://github.com/langty-lty/bosscat/releases/download/v0.8.0/BossCat_universal.app.tar.gz) cp "$BOSSCAT_TEST_ARCHIVE" "$output" ;;
    *) exit 99 ;;
  esac
  exit
fi
printf 'UNEXPECTED NETWORK\n' >> "$BOSSCAT_TEST_COMMAND_LOG"
exit 99
SH
real_mv=$(command -v mv)
cat > "$work/bin/mv" <<'SH'
#!/bin/sh
case "$1" in
  */.bosscat-install.*/BossCat.app)
    if [ "${BOSSCAT_TEST_MOVE_FAIL:-0}" = 1 ]; then exit 1; fi ;;
esac
exec "$BOSSCAT_TEST_REAL_MV" "$@"
SH
chmod +x "$work/bin/"*
export PATH="$work/bin:$PATH" TMPDIR="$work/staging"
export BOSSCAT_TEST_COMMAND_LOG="$work/commands.log" BOSSCAT_TEST_REAL_MV="$real_mv"
export BOSSCAT_RELEASE_JSON_FILE="$work/release.json" BOSSCAT_ARCHIVE_FILE="$work/BossCat.app.tar.gz"
export BOSSCAT_TEST_RELEASE_JSON="$BOSSCAT_RELEASE_JSON_FILE" BOSSCAT_TEST_ARCHIVE="$BOSSCAT_ARCHIVE_FILE"
export BOSSCAT_INSTALL_DIR="$work/Applications with spaces" BOSSCAT_NO_OPEN=1
: > "$BOSSCAT_TEST_COMMAND_LOG"

write_release() {
  printf '{"assets":[{"name":"unrelated.zip","digest":"sha256:%s","browser_download_url":"https://example.invalid/decoy"},{"digest":%s,"uploader":{"name":"decoy","browser_download_url":"https://example.invalid/nested"},"browser_download_url":"%s","name":"BossCat_universal.app.tar.gz"}]}\n' \
    "$sha" "$2" "$1" > "$BOSSCAT_RELEASE_JSON_FILE"
}
run_installer() { bash "$script_dir/install-macos.sh" > "$work/output.log" 2>&1; }
expect_failure() {
  if run_installer; then printf 'FAIL: %s unexpectedly succeeded\n' "$1" >&2; exit 1; fi
  if [[ -n "${2:-}" ]]; then grep -F "$2" "$work/output.log" >/dev/null; fi
  [[ -f "$BOSSCAT_INSTALL_DIR/BossCat.app/keep-existing" ]]
}
assert_clean() {
  [[ -z "$(find "$work/staging" -mindepth 1 -print -quit)" ]]
  [[ -z "$(find "$BOSSCAT_INSTALL_DIR" -name '.bosscat-install.*' -print -quit)" ]]
}

write_release "$url" "\"sha256:$sha\""
run_installer
cmp "$work/source/BossCat.app/Contents/Info.plist" "$BOSSCAT_INSTALL_DIR/BossCat.app/Contents/Info.plist"
[[ -x "$BOSSCAT_INSTALL_DIR/BossCat.app/Contents/MacOS/bosscat" ]]
[[ -L "$BOSSCAT_INSTALL_DIR/BossCat.app/Contents/executable-link" ]]
grep -F 'SHA-256 verified.' "$work/output.log" >/dev/null
grep -F 'xattr -cr ' "$BOSSCAT_TEST_COMMAND_LOG" >/dev/null
if grep -q '^open ' "$BOSSCAT_TEST_COMMAND_LOG"; then exit 1; fi
assert_clean
printf 'PASS: verified install, safe symlinks, paths with spaces, quarantine clearing, no-open and cleanup\n'

touch "$BOSSCAT_INSTALL_DIR/BossCat.app/keep-existing"
write_release "$url" '"sha256:0000000000000000000000000000000000000000000000000000000000000000"'
expect_failure 'digest mismatch' 'SHA-256 mismatch'
assert_clean
printf 'PASS: SHA-256 mismatch rejected without changing the existing app\n'

for bad_url in \
  'https://example.invalid/BossCat_universal.app.tar.gz' \
  'https://github.com/langty-lty/bosscat.evil/releases/download/v0.8.0/BossCat_universal.app.tar.gz' \
  'https://github.com@evil.invalid/langty-lty/bosscat/releases/download/v0.8.0/BossCat_universal.app.tar.gz' \
  'http://github.com/langty-lty/bosscat/releases/download/v0.8.0/BossCat_universal.app.tar.gz' \
  'https://github.com/langty-lty/bosscat/releases/download/../BossCat_universal.app.tar.gz' \
  'https://github.com/langty-lty/bosscat/releases/download/v0.8.0/BossCat_universal.app.tar.gz?redirect=evil'; do
  write_release "$bad_url" "\"sha256:$sha\""
  expect_failure 'non-official URL' 'Refusing an archive URL'
done
assert_clean
printf 'PASS: non-GitHub, lookalike, credential-host, HTTP and traversal URLs rejected\n'

write_release "$url" '"sha256:invalid"'
expect_failure 'malformed digest' 'Invalid SHA-256 digest'
printf '{"assets":[' > "$BOSSCAT_RELEASE_JSON_FILE"
expect_failure 'malformed JSON' 'Invalid release JSON'
printf '{"assets":[]}\n' > "$BOSSCAT_RELEASE_JSON_FILE"
expect_failure 'missing app asset' 'Invalid release JSON'
write_release "$url" "\"sha256:$sha\""
sed 's/"name":"BossCat_universal/"name":"decoy","name":"BossCat_universal/' \
  "$BOSSCAT_RELEASE_JSON_FILE" > "$work/duplicate.json"
cp "$work/duplicate.json" "$BOSSCAT_RELEASE_JSON_FILE"
expect_failure 'duplicate asset fields' 'Invalid release JSON'
assert_clean
printf 'PASS: malformed digest/JSON, missing assets and ambiguous fields rejected\n'

# No digest is a documented compatibility path; never borrow the decoy digest.
write_release "$url" null
run_installer
grep -F 'no SHA-256 digest' "$work/output.log" >/dev/null
[[ ! -e "$BOSSCAT_INSTALL_DIR/BossCat.app/keep-existing" ]]
grep -x 'osascript' "$BOSSCAT_TEST_COMMAND_LOG" >/dev/null
assert_clean
printf 'PASS: missing digest warns explicitly and upgrade replaces the old bundle\n'

# Pretty JSON and escaped slashes are legal GitHub API representations.
cat > "$BOSSCAT_RELEASE_JSON_FILE" <<JSON
{
  "body": "A description with {braces} and \"quotes\"",
  "assets": [
    {"name": "BossCat_universal.app.tar.gz",
     "digest": "sha256:$sha",
     "browser_download_url": "https:\\/\\/github.com/langty-lty/bosscat/releases/download/v0.8.0/BossCat_universal.app.tar.gz"}
  ]
}
JSON
BOSSCAT_NO_OPEN=0 run_installer
grep -F "open $BOSSCAT_INSTALL_DIR/BossCat.app" "$BOSSCAT_TEST_COMMAND_LOG" >/dev/null
assert_clean
printf 'PASS: pretty/escaped JSON and app launch\n'

BOSSCAT_TEST_CURL_FIXTURES=1 BOSSCAT_RELEASE_JSON_FILE= BOSSCAT_ARCHIVE_FILE= run_installer
grep -F 'mock-curl https://api.github.com/repos/langty-lty/bosscat/releases/latest' "$BOSSCAT_TEST_COMMAND_LOG" >/dev/null
grep -F "mock-curl $url" "$BOSSCAT_TEST_COMMAND_LOG" >/dev/null
assert_clean
printf 'PASS: GitHub API lookup and asset download through offline curl fixtures\n'

touch "$BOSSCAT_INSTALL_DIR/BossCat.app/keep-existing"
write_release "$url" "\"sha256:$sha\""
export BOSSCAT_TEST_XATTR_FAIL=1
expect_failure 'quarantine command failure'
unset BOSSCAT_TEST_XATTR_FAIL
export BOSSCAT_TEST_MOVE_FAIL=1
expect_failure 'replacement move failure'
unset BOSSCAT_TEST_MOVE_FAIL
assert_clean
printf 'PASS: quarantine failure preserves old app; failed replacement rolls it back\n'

mkdir "$work/unexpected"
printf 'unexpected\n' > "$work/unexpected/file"
tar -czf "$work/unsafe.tar.gz" -C "$work" unexpected
write_release "$url" null
BOSSCAT_ARCHIVE_FILE="$work/unsafe.tar.gz" expect_failure 'unexpected archive paths' 'Unsafe archive paths'
ln -s /etc/passwd "$work/source/BossCat.app/Contents/escape"
tar -czf "$work/unsafe.tar.gz" -C "$work/source" BossCat.app
BOSSCAT_ARCHIVE_FILE="$work/unsafe.tar.gz" expect_failure 'escaping archive symlink' 'Unsafe or broken symlink'
assert_clean
printf 'PASS: unexpected archive roots and escaping symlinks rejected\n'

if grep -q 'UNEXPECTED NETWORK' "$BOSSCAT_TEST_COMMAND_LOG"; then
  printf 'FAIL: installer attempted network access\n' >&2; exit 1
fi
printf 'BossCat macOS installer: all offline checks passed.\n'
