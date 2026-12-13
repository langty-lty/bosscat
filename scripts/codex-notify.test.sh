#!/bin/sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
python3 - "$SCRIPT_DIR/codex-notify.sh" <<'PY'
import json
import os
from pathlib import Path
import queue
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

adapter = sys.argv[1]
received = queue.Queue()
stall = threading.Event()


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if stall.is_set():
            time.sleep(3)
            return
        body = self.rfile.read(int(self.headers["Content-Length"]))
        received.put((self.path, self.headers["Content-Type"], json.loads(body)))
        self.send_response(204)
        self.end_headers()

    def log_message(self, *args):
        pass


def run(*args, env=None):
    started = time.monotonic()
    result = subprocess.run(
        ["/bin/sh", adapter, *args], capture_output=True, timeout=5, env=env
    )
    assert result.returncode == 0, result
    assert result.stdout == b"" and result.stderr == b"", result
    assert time.monotonic() - started < 5


def check_post(expected):
    path, content_type, body = received.get(timeout=3)
    assert path == "/hooks/codex", path
    assert content_type == "application/json", content_type
    assert body == expected, body
    assert set(body) == {"type", "thread-id", "cwd", "reason"}, body
    assert "PRIVATE" not in json.dumps(body), body


metadata = {
    "type": "agent-turn-complete",
    "thread-id": "test-thread",
    "cwd": '/tmp/项目 with spaces/"quoted"',
    "reason": None,
}
event = {
    **metadata,
    "secret": "PRIVATE SECRET",
    "prompt": "PRIVATE PROMPT",
    "input-messages": ["PRIVATE INPUT"],
    "last-assistant-message": "PRIVATE CODE",
}
notification = json.dumps(event)
server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
worker = threading.Thread(target=server.serve_forever, daemon=True)
worker.start()
port = str(server.server_port)
node_checked = False
try:
    run("--port", port, notification)
    check_post(metadata)
    # Codex's final positional argument wins; also cover the short port flag.
    run("-p", port, "ignored positional argument", notification)
    check_post(metadata)
    run("--port", port, json.dumps({**event, "cwd": {"secret": "PRIVATE"}}))
    check_post({**metadata, "cwd": None})

    def check_reasons(env=None):
        for fields, reason in [
            ({"type": "turn_aborted", "reason": "interrupted"}, "interrupted"),
            ({"type": "turn_aborted", "payload": {"reason": "cancelled", "text": "PRIVATE"}}, "cancelled"),
            ({"type": "turn_aborted", "reason": "failed", "payload": {"reason": "interrupted"}}, "failed"),
            ({"type": "turn_aborted", "reason": {"text": "PRIVATE"}}, None),
            ({"type": "turn_aborted", "payload": {"reason": {"text": "PRIVATE"}}}, None),
        ]:
            run("--port", port, json.dumps({**event, **fields}), env=env)
            check_post({**metadata, "type": "turn_aborted", "reason": reason})

    check_reasons()

    # Remove python3 from PATH so the actual Node fallback handles the request.
    node = shutil.which("node")
    curl = shutil.which("curl")
    if node and curl:
        with tempfile.TemporaryDirectory(prefix="bosscat-notify-node-") as path:
            for name, executable in (("node", node), ("curl", curl)):
                Path(path, name).symlink_to(executable)
            env = {**os.environ, "PATH": path}
            run("--port", port, notification, env=env)
            check_post(metadata)
            check_reasons(env)
            run("--port", port, "invalid JSON", env=env)
            node_checked = True

    for args in [
        ("--port", port, "invalid JSON"),
        ("--port", port, "[]"),
        ("--port", port, "null"),
        ("--port",),
        ("--port", "invalid", notification),
        ("--port", "0", notification),
        ("--port", "65536", notification),
        (),
    ]:
        run(*args)
    assert received.empty(), "Invalid input was forwarded"

    # Keep the random port reserved without listening, avoiding a port reuse race.
    with socket.socket() as unavailable:
        unavailable.bind(("127.0.0.1", 0))
        run("--port", str(unavailable.getsockname()[1]), notification)

    # A listening service that never responds must stop at curl's two-second limit.
    stall.set()
    run("--port", port, notification)

    # No JSON parser or curl installed must also be a silent success.
    with tempfile.TemporaryDirectory(prefix="bosscat-notify-missing-") as path:
        run("--port", port, notification, env={**os.environ, "PATH": path})
        Path(path, "python3").symlink_to(sys.executable)
        run("--port", port, notification, env={**os.environ, "PATH": path})
finally:
    server.shutdown()
    server.server_close()
    worker.join(timeout=2)

fallback = "Python + Node fallback" if node_checked else "Python (Node unavailable)"
print(f"Codex shell notify: cancellation reasons, privacy, port flags, invalid input, offline and timeout checks passed ({fallback}).")
PY
