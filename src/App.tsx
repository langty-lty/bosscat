import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export default function App() {
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);
  const [status, setStatus] = useState("Drag the handle to move your cat.");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const listener = listen("open-demo-console", () => {
      setStatus("Demo Console received. Ready for Phase 1.");
    });
    return () => { void listener.then((unlisten) => unlisten()); };
  }, []);

  async function run(command: string, args?: Record<string, unknown>) {
    setBusy(true);
    try {
      await invoke(command, args);
      if (command === "set_always_on_top") setAlwaysOnTop(!alwaysOnTop);
      setStatus(command === "reset_window_position" ? "Position reset." : "Window preference updated.");
    } catch (error) {
      setStatus(String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid h-dvh place-items-center p-5">
      <section className="ready-card" aria-label="BossCat window controls">
        <div className="drag-handle" data-tauri-drag-region title="Drag to move">
          <span aria-hidden="true" data-tauri-drag-region>⠿</span> Drag BossCat
        </div>
        <h1>BossCat <span>v0.1 Ready</span></h1>
        <p role="status">{status}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button disabled={busy} aria-pressed={alwaysOnTop} onClick={() => void run("set_always_on_top", { enabled: !alwaysOnTop })}>
            Always On Top: {alwaysOnTop ? "On" : "Off"}
          </button>
          <button disabled={busy} onClick={() => void run("reset_window_position")}>
            Reset Position
          </button>
        </div>
      </section>
    </main>
  );
}
