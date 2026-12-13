use crate::state::{now_ms, HookConnectionInfo, IncomingEvent, SessionHub, Source};
use serde_json::{json, Value};
use std::{
    io::{Read, Write},
    net::{Shutdown, TcpListener, TcpStream},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    thread,
    time::{Duration, Instant},
};

pub type SharedHub = Arc<Mutex<SessionHub>>;
pub type Notify = Arc<dyn Fn() + Send + Sync>;

pub fn coding_tool(tool: &str) -> bool {
    let tool = tool.to_ascii_lowercase();
    ["edit", "write", "patch", "notebook"]
        .iter()
        .any(|name| tool.contains(name))
}

pub fn claude_event(v: &Value) -> Result<IncomingEvent, String> {
    let kind = v["hook_event_name"]
        .as_str()
        .ok_or("Missing hook_event_name")?;
    let tool = v["tool_name"].as_str().unwrap_or("");
    let state = match kind {
        "UserPromptSubmit" => "thinking",
        "PreToolUse" => {
            if coding_tool(tool) {
                "coding"
            } else {
                "tool"
            }
        }
        "PostToolUse" => {
            if coding_tool(tool) {
                "coding"
            } else {
                "thinking"
            }
        }
        "PostToolUseFailure" => "error",
        "PermissionRequest" => "waiting",
        "Notification" => match v["notification_type"].as_str().unwrap_or("") {
            "permission_prompt" | "idle_prompt" | "elicitation_dialog" | "waiting"
            | "permission" | "input" => "waiting",
            _ => "idle",
        },
        "Stop" | "SubagentStop" => "done",
        _ => return Err("Unsupported Claude hook".into()),
    };
    Ok(IncomingEvent {
        id: v["session_id"].as_str().ok_or("Missing session_id")?.into(),
        provider: "claude".into(),
        name: Some("Claude Code".into()),
        project: v["cwd"].as_str().map(str::to_string),
        state: state.into(),
        tool_name: (!tool.is_empty()).then(|| tool.into()),
        window_hint: Some("Claude".into()),
        detail: Some(
            match state {
                "waiting" => "Input or permission requested",
                "error" => "Tool failed",
                "done" => "Turn completed",
                _ => "Local Claude activity",
            }
            .into(),
        ),
        tool_call_delta: (kind == "PostToolUse").then_some(1),
        ..Default::default()
    })
}

pub(crate) fn codex_aborted_state(reason: Option<&str>) -> &'static str {
    if reason.is_some_and(|reason| {
        matches!(
            reason.trim().to_ascii_lowercase().as_str(),
            "interrupted" | "cancelled" | "canceled" | "user_interrupted" | "aborted_by_user"
        )
    }) {
        "idle"
    } else {
        "error"
    }
}

pub fn codex_event(v: &Value) -> Result<IncomingEvent, String> {
    let kind = v["type"].as_str().ok_or("Missing type")?;
    let state = match kind {
        "agent-turn-complete" | "task_complete" => "done",
        "turn-started" | "task_started" => "thinking",
        "turn_aborted" => codex_aborted_state(
            v["reason"]
                .as_str()
                .or_else(|| v["payload"]["reason"].as_str()),
        ),
        "error" => "error",
        "approval-requested" => "waiting",
        _ => return Err("Unsupported Codex notification".into()),
    };
    Ok(IncomingEvent {
        id: v["thread-id"]
            .as_str()
            .or_else(|| v["session_id"].as_str())
            .ok_or("Missing thread-id")?
            .into(),
        provider: "codex".into(),
        name: Some("Codex".into()),
        project: v["cwd"].as_str().map(str::to_string),
        state: state.into(),
        window_hint: Some("Codex".into()),
        detail: Some("Local Codex notification".into()),
        ..Default::default()
    })
}

pub fn connection_info(port: u16) -> HookConnectionInfo {
    let base = format!("http://127.0.0.1:{port}");
    #[cfg(windows)]
    let codex_notify_snippet = format!(
        r#"notify = ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "C:/path/to/bosscat/scripts/codex-notify.ps1", "-Port", "{port}"]"#
    );
    #[cfg(not(windows))]
    let codex_notify_snippet = format!(
        r#"notify = ["/bin/bash", "/path/to/bosscat/scripts/codex-notify.sh", "--port", "{port}"]"#
    );
    let mut hooks = serde_json::Map::new();
    for event in [
        "UserPromptSubmit",
        "PreToolUse",
        "PostToolUse",
        "PostToolUseFailure",
        "PermissionRequest",
        "Notification",
        "Stop",
        "SubagentStop",
    ] {
        hooks.insert(event.into(), json!([{ "hooks": [{ "type": "http", "url": format!("{base}/hooks/claude"), "timeout": 2, "onFailure": "continue" }] }]));
    }
    HookConnectionInfo {
        port, running: true, event_url: format!("{base}/event"), claude_hook_url: format!("{base}/hooks/claude"), codex_hook_url: format!("{base}/hooks/codex"),
        claude_hook_snippet: serde_json::to_string_pretty(&json!({ "hooks": hooks })).unwrap_or_default(),
        codex_notify_snippet,
        powershell_test_command: format!("Invoke-RestMethod -Method Post -Uri '{base}/event' -ContentType 'application/json' -Body '{{\"id\":\"hook-test\",\"provider\":\"custom\",\"state\":\"waiting\",\"name\":\"Hook test\"}}'"),
        curl_test_command: format!("curl -X POST {base}/event -H 'Content-Type: application/json' -d '{{\"id\":\"hook-test\",\"provider\":\"custom\",\"state\":\"coding\"}}'"),
    }
}

pub fn bind(port: u16) -> std::io::Result<TcpListener> {
    TcpListener::bind(("127.0.0.1", port)).or_else(|_| TcpListener::bind(("127.0.0.1", 0)))
}

pub fn serve(
    listener: TcpListener,
    hub: SharedHub,
    stop: Arc<AtomicBool>,
    notify: Notify,
) -> thread::JoinHandle<()> {
    thread::spawn(move || {
        let port = listener.local_addr().map(|a| a.port()).unwrap_or(0);
        if listener.set_nonblocking(true).is_err() {
            return;
        }
        while !stop.load(Ordering::Relaxed) {
            match listener.accept() {
                Ok((mut stream, address)) if address.ip().is_loopback() => {
                    if stream.set_nonblocking(false).is_err() {
                        continue;
                    }
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
                    let _ = stream.set_write_timeout(Some(Duration::from_secs(2)));
                    let (status, body) = match request(&mut stream) {
                        Ok((method, path, body)) => {
                            route(&method, &path, &body, &hub, port, &notify)
                        }
                        Err((status, message)) => (status, json!({ "error": message })),
                    };
                    let body = body.to_string();
                    let reason = match status {
                        200 => "OK",
                        400 => "Bad Request",
                        403 => "Forbidden",
                        404 => "Not Found",
                        413 => "Payload Too Large",
                        415 => "Unsupported Media Type",
                        _ => "Internal Server Error",
                    };
                    let _ = write!(stream, "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\n\r\n{body}", body.len());
                    // Send FIN before draining rejected input so Windows does not reset the response.
                    let _ = stream.shutdown(Shutdown::Write);
                    if status != 200 {
                        let until = Instant::now() + Duration::from_millis(50);
                        let _ = stream.set_read_timeout(Some(Duration::from_millis(10)));
                        let mut remaining = 65_536;
                        let mut discard = [0; 4096];
                        while remaining > 0 && Instant::now() < until {
                            match stream.read(&mut discard) {
                                Ok(0) | Err(_) => break,
                                Ok(n) => remaining -= n.min(remaining),
                            }
                        }
                    }
                }
                Ok(_) => (),
                Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    thread::sleep(Duration::from_millis(40))
                }
                Err(_) => break,
            }
        }
    })
}

type HttpRequest = (String, String, Vec<u8>);
fn request(stream: &mut TcpStream) -> Result<HttpRequest, (u16, &'static str)> {
    let deadline = Instant::now() + Duration::from_secs(2);
    let mut bytes = Vec::new();
    let header_end;
    loop {
        if let Some(pos) = bytes.windows(4).position(|b| b == b"\r\n\r\n") {
            header_end = pos + 4;
            break;
        }
        if bytes.len() > 8192 {
            return Err((413, "Headers too large"));
        }
        read_chunk(stream, &mut bytes, deadline)?;
    }
    if header_end > 8192 {
        return Err((413, "Headers too large"));
    }
    let headers =
        std::str::from_utf8(&bytes[..header_end]).map_err(|_| (400, "Invalid headers"))?;
    let mut lines = headers.split("\r\n");
    let parts: Vec<_> = lines.next().unwrap_or("").split_whitespace().collect();
    if parts.len() != 3 || parts[2] != "HTTP/1.1" {
        return Err((400, "Expected HTTP/1.1"));
    }
    let method = parts[0].to_string();
    let path = parts[1].to_string();
    let mut length = None;
    let mut json_type = false;
    let mut host = false;
    for line in lines.filter(|line| !line.is_empty()) {
        let (key, value) = line.split_once(':').ok_or((400, "Invalid header"))?;
        match key.trim().to_ascii_lowercase().as_str() {
            "content-length" => {
                if length.is_some() {
                    return Err((400, "Duplicate content length"));
                }
                length = Some(
                    value
                        .trim()
                        .parse::<usize>()
                        .map_err(|_| (400, "Invalid length"))?,
                );
            }
            "content-type" => {
                json_type = value
                    .trim()
                    .split(';')
                    .next()
                    .unwrap_or("")
                    .eq_ignore_ascii_case("application/json")
            }
            "origin" => return Err((403, "Browser origins are not allowed")),
            "transfer-encoding" => return Err((400, "Chunked requests are not supported")),
            "host" => {
                if host
                    || !["127.0.0.1", "localhost"]
                        .contains(&value.trim().split(':').next().unwrap_or(""))
                {
                    return Err((403, "Local host required"));
                }
                host = true;
            }
            _ => (),
        }
    }
    if !host {
        return Err((400, "Host required"));
    }
    if method == "POST" && !json_type {
        return Err((415, "Use application/json"));
    }
    let length = length.unwrap_or(0);
    if length > 65_536 {
        return Err((413, "Body exceeds 64 KB"));
    }
    while bytes.len() < header_end + length {
        read_chunk(stream, &mut bytes, deadline)?;
    }
    Ok((
        method,
        path,
        bytes[header_end..header_end + length].to_vec(),
    ))
}
fn read_chunk(
    stream: &mut TcpStream,
    bytes: &mut Vec<u8>,
    deadline: Instant,
) -> Result<(), (u16, &'static str)> {
    let remaining = deadline
        .checked_duration_since(Instant::now())
        .filter(|d| !d.is_zero())
        .ok_or((400, "Request timed out"))?;
    stream
        .set_read_timeout(Some(remaining))
        .map_err(|_| (400, "Socket error"))?;
    let mut chunk = [0; 4096];
    let count = stream
        .read(&mut chunk)
        .map_err(|_| (400, "Incomplete request"))?;
    if count == 0 {
        return Err((400, "Incomplete request"));
    }
    bytes.extend_from_slice(&chunk[..count]);
    Ok(())
}
fn route(
    method: &str,
    path: &str,
    body: &[u8],
    hub: &SharedHub,
    port: u16,
    notify: &Notify,
) -> (u16, Value) {
    let (endpoint, query) = path.split_once('?').unwrap_or((path, ""));
    if method == "GET" && endpoint == "/usage" {
        let range = query.split('&').find_map(|part| {
            let (key, value) = part.split_once('=')?;
            (key == "range").then_some(value)
        });
        return match crate::usage::get_token_usage(range) {
            Ok(report) => (200, json!(report)),
            Err(error) => (400, json!({ "error": error })),
        };
    }
    let Ok(mut hub) = hub.lock() else {
        return (500, json!({ "error": "Session hub unavailable" }));
    };
    hub.tick(now_ms());
    if method == "GET" {
        return match path {
            "/health" => (
                200,
                json!({ "ok": true, "app": "BossCat", "port": port, "activeCount": hub.list().len() }),
            ),
            "/sessions" => (200, json!(hub.list())),
            "/stats" => (200, json!(hub.stats)),
            _ => (404, json!({ "error": "Unknown route" })),
        };
    }
    if method != "POST" || !["/event", "/hooks/claude", "/hooks/codex"].contains(&path) {
        return (404, json!({ "error": "Unknown route" }));
    }
    let event = match path {
        "/event" => serde_json::from_slice::<IncomingEvent>(body)
            .map_err(|_| "Invalid event JSON".to_string()),
        _ => serde_json::from_slice::<Value>(body)
            .map_err(|_| "Invalid hook JSON".to_string())
            .and_then(|v| {
                if path == "/hooks/claude" {
                    claude_event(&v)
                } else {
                    codex_event(&v)
                }
            }),
    };
    match event.and_then(|e| hub.update(e, Source::Hook, now_ms())) {
        Ok(()) => {
            drop(hub);
            notify();
            (
                200,
                if path == "/event" {
                    json!({ "ok": true })
                } else {
                    json!({})
                },
            )
        }
        Err(error) => (400, json!({ "error": error })),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn native_hook_mapping_discards_private_content() {
        for (kind, tool, notification, state) in [
            ("UserPromptSubmit", "", "", "thinking"),
            ("PreToolUse", "Edit", "", "coding"),
            ("PreToolUse", "Bash", "", "tool"),
            ("PostToolUse", "Write", "", "coding"),
            ("PostToolUse", "Bash", "", "thinking"),
            ("PostToolUseFailure", "Bash", "", "error"),
            ("PermissionRequest", "", "", "waiting"),
            ("Notification", "", "permission_prompt", "waiting"),
            ("Notification", "", "idle_prompt", "waiting"),
            ("Notification", "", "auth_success", "idle"),
            ("Stop", "", "", "done"),
            ("SubagentStop", "", "", "done"),
        ] {
            let event = claude_event(&json!({ "session_id": "a", "hook_event_name": kind, "tool_name": tool, "notification_type": notification, "message": "SECRET PROMPT", "tool_input": { "code": "SECRET CODE" } })).unwrap();
            assert_eq!(event.state, state);
            assert!(!format!("{event:?}").contains("SECRET"));
            assert_eq!(event.tool_call_delta, (kind == "PostToolUse").then_some(1));
        }
        let event = codex_event(&json!({ "type": "agent-turn-complete", "thread-id": "b", "last-assistant-message": "SECRET" })).unwrap();
        assert_eq!(event.state, "done");
        assert!(!format!("{event:?}").contains("SECRET"));
    }

    #[test]
    fn codex_aborted_hook_distinguishes_cancellation_from_errors() {
        let path =
            std::env::temp_dir().join(format!("bosscat-codex-aborted-hook-{}.json", now_ms()));
        let hub = Arc::new(Mutex::new(SessionHub::new(path.clone())));
        let notify: Notify = Arc::new(|| {});
        let mut error_count = 0;
        for (index, (metadata, state)) in [
            (json!({ "reason": "interrupted" }), "idle"),
            (json!({ "reason": "  CANCELLED  " }), "idle"),
            (json!({ "reason": "canceled" }), "idle"),
            (json!({ "reason": "user_interrupted" }), "idle"),
            (json!({ "reason": "aborted_by_user" }), "idle"),
            (json!({ "payload": { "reason": " InTeRrUpTeD " } }), "idle"),
            (json!({ "payload": { "reason": "cancelled" } }), "idle"),
            (json!({}), "error"),
            (json!({ "reason": "failed" }), "error"),
            (json!({ "payload": { "reason": "timeout" } }), "error"),
        ]
        .into_iter()
        .enumerate()
        {
            let id = format!("aborted-{index}");
            let mut body = metadata;
            body["type"] = "turn_aborted".into();
            body["thread-id"] = id.clone().into();
            let (status, _) = route(
                "POST",
                "/hooks/codex",
                body.to_string().as_bytes(),
                &hub,
                0,
                &notify,
            );
            assert_eq!(status, 200);
            let hub = hub.lock().unwrap();
            assert_eq!(hub.list().iter().find(|s| s.id == id).unwrap().state, state);
            error_count += u64::from(state == "error");
            assert_eq!(hub.stats.error_count, error_count);
        }
        let event = codex_event(&json!({
            "type": "error", "thread-id": "real-error", "reason": "interrupted"
        }))
        .unwrap();
        assert_eq!(event.state, "error");
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn usage_route_validates_range_without_locking_session_hub() {
        let hub = Arc::new(Mutex::new(SessionHub::new(
            std::env::temp_dir().join("bosscat-usage-unused.json"),
        )));
        let _guard = hub.lock().unwrap();
        let notify: Notify = Arc::new(|| {});
        let (status, body) = route("GET", "/usage?range=invalid", &[], &hub, 0, &notify);
        assert_eq!(status, 400);
        assert!(body["error"].as_str().unwrap().contains("usage range"));
    }
    fn http(port: u16, method: &str, path: &str, body: &str, extra: &str) -> (u16, Value) {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(3)))
            .unwrap();
        write!(stream, "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{extra}\r\n{body}", body.len()).unwrap();
        let mut result = String::new();
        stream.read_to_string(&mut result).unwrap();
        let (headers, body) = result.split_once("\r\n\r\n").unwrap();
        (
            headers.split_whitespace().nth(1).unwrap().parse().unwrap(),
            serde_json::from_str(body).unwrap(),
        )
    }
    #[test]
    fn localhost_http_end_to_end_and_bounds() {
        let path = std::env::temp_dir().join(format!("bosscat-http-{}.json", now_ms()));
        let hub = Arc::new(Mutex::new(SessionHub::new(path.clone())));
        let listener = bind(0).unwrap();
        let port = listener.local_addr().unwrap().port();
        let stop = Arc::new(AtomicBool::new(false));
        let handle = serve(listener, hub, stop.clone(), Arc::new(|| {}));
        assert_eq!(http(port, "GET", "/health", "", "").1["app"], "BossCat");
        let mut fragmented = TcpStream::connect(("127.0.0.1", port)).unwrap();
        fragmented
            .set_read_timeout(Some(Duration::from_secs(3)))
            .unwrap();
        fragmented
            .write_all(b"GET /health HTTP/1.1\r\nHost: 127.")
            .unwrap();
        thread::sleep(Duration::from_millis(30));
        fragmented.write_all(b"0.0.1\r\n\r\n").unwrap();
        let mut response = String::new();
        fragmented.read_to_string(&mut response).unwrap();
        assert!(response.starts_with("HTTP/1.1 200"));
        assert_eq!(
            http(
                port,
                "POST",
                "/event",
                r#"{"id":"test","provider":"custom","state":"coding","tokensDelta":12}"#,
                ""
            )
            .0,
            200
        );
        assert_eq!(
            http(
                port,
                "POST",
                "/hooks/claude",
                r#"{"session_id":"claude","hook_event_name":"PermissionRequest"}"#,
                ""
            )
            .0,
            200
        );
        let list = http(port, "GET", "/sessions", "", "").1;
        assert_eq!(list[0]["state"], "waiting");
        assert_eq!(list.as_array().unwrap().len(), 2);
        assert_eq!(http(port, "GET", "/stats", "", "").1["totalTokens"], 12);
        assert_eq!(http(port, "POST", "/hooks/codex", r#"{"thread-id":"codex","type":"agent-turn-complete","last-assistant-message":"SECRET"}"#, "").0, 200);
        assert!(!http(port, "GET", "/sessions", "", "")
            .1
            .to_string()
            .contains("SECRET"));
        assert_eq!(http(port, "POST", "/event", "{}", "").0, 400);
        assert_eq!(http(port, "POST", "/event", &"x".repeat(65_537), "").0, 413);
        assert_eq!(
            http(
                port,
                "GET",
                "/health",
                "",
                "Origin: https://example.com\r\n"
            )
            .0,
            403
        );
        stop.store(true, Ordering::Relaxed);
        handle.join().unwrap();
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn occupied_port_falls_back_and_snippets_use_actual_port() {
        let occupied = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = occupied.local_addr().unwrap().port();
        let fallback = bind(port).unwrap();
        let actual = fallback.local_addr().unwrap().port();
        assert_ne!(actual, port);
        let info = connection_info(actual);
        assert!(info.event_url.ends_with(&format!(":{actual}/event")));
        assert!(info.codex_notify_snippet.contains(&format!("\"{actual}\"")));
        let config: Value = serde_json::from_str(&info.claude_hook_snippet).unwrap();
        assert_eq!(
            config["hooks"]["PermissionRequest"][0]["hooks"][0]["type"],
            "http"
        );
    }

    #[test]
    fn codex_notify_snippets_use_platform_adapter_and_selected_port() {
        for port in [19283, 19284] {
            let info = connection_info(port);
            // These TOML arrays use JSON-compatible strings and quoting.
            let args: Vec<String> =
                serde_json::from_str(info.codex_notify_snippet.strip_prefix("notify = ").unwrap())
                    .unwrap();
            #[cfg(windows)]
            assert_eq!(
                &args[..args.len() - 1],
                [
                    "powershell.exe",
                    "-NoProfile",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-File",
                    "C:/path/to/bosscat/scripts/codex-notify.ps1",
                    "-Port",
                ]
            );
            #[cfg(not(windows))]
            assert_eq!(
                &args[..args.len() - 1],
                [
                    "/bin/bash",
                    "/path/to/bosscat/scripts/codex-notify.sh",
                    "--port",
                ]
            );
            assert_eq!(args.last().unwrap(), &port.to_string());
            assert_eq!(
                serde_json::to_value(&info).unwrap()["codexNotifySnippet"],
                info.codex_notify_snippet
            );
        }
    }
}
