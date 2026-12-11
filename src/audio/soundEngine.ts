import type { AgentState } from "../types/agent";

class SoundEngine {
  private context?: AudioContext;
  private enabled = false;
  private lastClick = 0;

  async setEnabled(enabled: boolean) {
    if (!enabled) { this.enabled = false; return; }
    this.context ??= new AudioContext();
    await this.context.resume();
    this.enabled = true;
  }

  private tone(frequency: number, duration: number, delay = 0, volume = 0.045, type: OscillatorType = "sine") {
    const context = this.context;
    if (!this.enabled || !context || context.state !== "running") return;
    const start = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(frequency * 0.72, start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.01);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  }

  enter(state: AgentState) {
    if (state === "waiting") { this.tone(880, 0.16); this.tone(1175, 0.2, 0.18); }
    if (state === "error") this.tone(110, 0.22, 0, 0.07, "triangle");
    if (state === "done") [660, 880, 1320].forEach((note, index) => this.tone(note, 0.22, index * 0.13));
  }

  pet() {
    this.tone(660, 0.18, 0, 0.025);
    this.tone(880, 0.24, 0.12, 0.02);
  }

  tick(now: number, intensity: number) {
    if (now - this.lastClick < 190 - intensity * 85) return;
    this.lastClick = now;
    this.tone(180 + Math.random() * 80, 0.035, 0, 0.025, "triangle");
  }
}

export const soundEngine = new SoundEngine();
