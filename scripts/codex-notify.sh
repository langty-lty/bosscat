#!/bin/sh

# Codex appends notification JSON as one argument. Never interrupt its turn.
exec >/dev/null 2>&1

PORT=19283
NOTIFICATION=
while [ "$#" -gt 0 ]; do
    case "$1" in
        --port|-p)
            [ "$#" -ge 2 ] || exit 0
            PORT=$2
            shift 2
            ;;
        --)
            shift
            while [ "$#" -gt 0 ]; do
                NOTIFICATION=$1
                shift
            done
            ;;
        -*) exit 0 ;;
        *)
            NOTIFICATION=$1
            shift
            ;;
    esac
done

case "$PORT" in
    ''|*[!0-9]*) exit 0 ;;
esac
[ "$PORT" -ge 1 ] && [ "$PORT" -le 65535 ] || exit 0

# Keep a fixed allowlist of string metadata; nested values may contain content.
if command -v python3 >/dev/null 2>&1; then
    PAYLOAD=$(printf '%s' "$NOTIFICATION" | python3 -c '
import json, sys
event = json.load(sys.stdin)
if not isinstance(event, dict):
    raise ValueError("Expected an object")
if not isinstance(event.get("reason"), str) and isinstance(event.get("payload"), dict):
    event["reason"] = event["payload"].get("reason")
json.dump({key: event.get(key) if isinstance(event.get(key), str) else None
           for key in ("type", "thread-id", "cwd", "reason")}, sys.stdout)
') || exit 0
elif command -v node >/dev/null 2>&1; then
    PAYLOAD=$(printf '%s' "$NOTIFICATION" | node -e '
const event = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
if (!event || typeof event !== "object" || Array.isArray(event)) process.exit(1);
if (typeof event.reason !== "string") event.reason = event.payload?.reason;
const metadata = Object.fromEntries(["type", "thread-id", "cwd", "reason"].map(key =>
    [key, typeof event[key] === "string" ? event[key] : null]));
process.stdout.write(JSON.stringify(metadata));
') || exit 0
else
    exit 0
fi

curl -fsS --max-time 2 -X POST "http://127.0.0.1:${PORT}/hooks/codex" \
    -H 'Content-Type: application/json' --data-binary "$PAYLOAD"
exit 0
