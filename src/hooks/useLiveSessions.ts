import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { AgentSession, HookConnectionInfo } from "../types/agent";

export function useLiveSessions() {
  const [sessions, setSessions] = useState<AgentSession[]>([]);
  const [info, setInfo] = useState<HookConnectionInfo>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    let fetching = false;
    let pending = false;
    const refresh = async () => {
      if (disposed) return;
      if (fetching) { pending = true; return; }
      fetching = true;
      try {
        do {
          pending = false;
          const next = await invoke<AgentSession[]>("get_live_sessions");
          if (!disposed) { setSessions(next); setError(""); }
        } while (pending && !disposed);
      } catch (e) { if (!disposed) setError(String(e)); }
      finally { fetching = false; }
    };
    void listen("sessions-updated", () => void refresh())
      .then((cleanup) => { if (disposed) cleanup(); else { unlisten = cleanup; void refresh(); } })
      .catch((e: unknown) => { if (!disposed) setError(String(e)); });
    void invoke<HookConnectionInfo>("get_hook_info").then((value) => { if (!disposed) setInfo(value); })
      .catch((e: unknown) => { if (!disposed) setError(String(e)); });
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => { disposed = true; unlisten?.(); window.clearInterval(timer); };
  }, []);
  return { sessions, info, error };
}
