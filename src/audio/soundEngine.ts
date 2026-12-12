import type { AgentState } from "../types/agent";

export const SOUND_PROFILES = ["thocky", "clicky", "meow"] as const;
export type SoundProfile = (typeof SOUND_PROFILES)[number];

export const AMBIENT_MODES = ["off", "purr", "rain"] as const;
export type AmbientMode = (typeof AMBIENT_MODES)[number];

type AudioLayer = { sources: AudioScheduledSourceNode[]; nodes: AudioNode[] };

class SoundEngine {
  private context?: AudioContext;
  private enabled = false;
  private profile: SoundProfile = "thocky";
  private ambient: AmbientMode = "off";
  private dndMuted = false;
  private lastClick = -Infinity;
  private enableRequest = 0;
  private effects = new Set<() => void>();
  private ambientLayer?: AudioLayer;
  private buffers = new Map<"transient" | "ambient", AudioBuffer>();

  /** Controls typing and state/pet SFX only; focus ambience has its own switch. */
  async setEnabled(enabled: boolean): Promise<void> {
    const request = ++this.enableRequest;
    this.enabled = enabled;
    if (!enabled) {
      this.stopEffects();
      this.lastClick = -Infinity;
      return;
    }
    try {
      await this.resumeContext();
      this.startAmbient();
    } catch (error) {
      if (request === this.enableRequest) this.enabled = false;
      throw error;
    }
  }

  isEnabled(): boolean { return this.enabled; }
  setProfile(profile: SoundProfile): void { this.profile = profile; }
  getProfile(): SoundProfile { return this.profile; }
  getAmbient(): AmbientMode { return this.ambient; }
  isDndMuted(): boolean { return this.dndMuted; }

  /** Ambience is independent of enabled; DND temporarily silences both. */
  async setAmbient(mode: AmbientMode): Promise<void> {
    if (mode !== this.ambient) {
      this.ambient = mode;
      this.stopAmbient();
    }
    if (mode === "off" || this.dndMuted) return;
    await this.resumeContext();
    // Read the latest preference after resume, which can overlap another change.
    this.startAmbient();
  }

  setDndMuted(muted: boolean): void {
    if (muted === this.dndMuted) return;
    this.dndMuted = muted;
    this.lastClick = -Infinity;
    if (muted) {
      this.stopEffects();
      this.stopAmbient();
    } else if (this.enabled || this.ambient !== "off") {
      if (this.context?.state === "running") this.startAmbient();
      else void this.resumeContext().then(() => this.startAmbient()).catch(() => {
        // A denied autoplay resume can be retried by the next user gesture.
      });
    }
  }

  private async resumeContext(): Promise<void> {
    if (!this.context || this.context.state === "closed") {
      if (typeof AudioContext !== "function") return;
      this.stopEffects();
      this.stopAmbient();
      this.context = new AudioContext();
      this.buffers.clear();
    }
    if (this.context.state !== "running" && typeof this.context.resume === "function") {
      await this.context.resume();
    }
  }

  private canPlay(): boolean {
    return this.enabled && !this.dndMuted && this.context?.state === "running";
  }

  private disposeLayer(layer: AudioLayer): void {
    for (const source of layer.sources) {
      source.onended = null;
      try { source.stop(); } catch { /* A source may have already ended. */ }
    }
    for (const node of layer.nodes) node.disconnect();
  }

  private stopEffects(): void {
    for (const stop of this.effects) stop();
  }

  private stopAmbient(): void {
    if (!this.ambientLayer) return;
    this.disposeLayer(this.ambientLayer);
    this.ambientLayer = undefined;
  }

  private scheduleEffect(source: AudioScheduledSourceNode, nodes: AudioNode[], start: number, end: number): void {
    let disposed = false;
    const finish = () => {
      if (disposed) return;
      disposed = true;
      source.onended = null;
      this.effects.delete(stop);
      for (const node of nodes) node.disconnect();
    };
    const stop = () => {
      try { source.stop(); } catch { /* Safe if a browser has already ended it. */ }
      finish();
    };
    this.effects.add(stop);
    source.onended = finish;
    source.start(start);
    source.stop(end);
  }

  private tone(frequency: number, duration: number, delay = 0, volume = 0.045, type: OscillatorType = "sine", endFrequency = frequency * 0.72): void {
    const context = this.context;
    if (!this.canPlay() || !context) return;
    const start = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.004, duration / 3));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain);
    gain.connect?.(context.destination);
    this.scheduleEffect(oscillator, [oscillator, gain], start, start + duration + 0.01);
  }

  private noiseBuffer(kind: "transient" | "ambient"): AudioBuffer | undefined {
    const context = this.context;
    if (!context || typeof context.createBuffer !== "function" || typeof context.createBufferSource !== "function") return;
    const cached = this.buffers.get(kind);
    if (cached) return cached;
    const sampleRate = context.sampleRate || 44100;
    const frames = Math.ceil(sampleRate * (kind === "ambient" ? 4 : 0.08));
    const buffer = context.createBuffer(1, frames, sampleRate);
    if (!buffer || typeof buffer.getChannelData !== "function") return;
    const samples = buffer.getChannelData(0);
    // Overlap the loop boundary so the four-second wash has no hard seam.
    const overlap = kind === "ambient" ? Math.ceil(sampleRate * 0.02) : 0;
    const noise = new Float32Array(frames + overlap);
    let slow = 0, medium = 0, fast = 0, peak = 0;
    for (let i = 0; i < noise.length; i++) {
      const white = Math.random() * 2 - 1;
      slow = slow * 0.997 + white * 0.003;
      medium = medium * 0.97 + white * 0.03;
      fast = fast * 0.75 + white * 0.25;
      noise[i] = kind === "ambient" ? slow * 5 + medium * 2 + fast : white;
      peak = Math.max(peak, Math.abs(noise[i]));
    }
    for (let i = 0; i < frames; i++) {
      const mix = i < overlap ? i / overlap : 1;
      const value = i < overlap ? noise[i] * mix + noise[frames + i] * (1 - mix) : noise[i];
      samples[i] = value * (0.8 / (peak || 1));
    }
    this.buffers.set(kind, buffer);
    return buffer;
  }

  private noise(frequency: number, duration: number, delay: number, volume: number, type: BiquadFilterType = "bandpass"): void {
    const context = this.context;
    if (!this.canPlay() || !context) return;
    const buffer = this.noiseBuffer("transient");
    if (!buffer || typeof context.createBiquadFilter !== "function") {
      this.tone(frequency, duration, delay, volume * 0.25, "triangle");
      return;
    }
    const start = context.currentTime + delay;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = buffer;
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, start);
    filter.Q.setValueAtTime(0.8, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.001);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect?.(context.destination);
    this.scheduleEffect(source, [source, filter, gain], start, start + duration + 0.005);
  }

  private startAmbient(): void {
    const context = this.context;
    if (this.ambientLayer || this.ambient === "off" || this.dndMuted || !context || context.state !== "running") return;
    const now = context.currentTime;
    const layer: AudioLayer = { sources: [], nodes: [] };
    const buffer = this.noiseBuffer("ambient");
    let source: AudioBufferSourceNode | OscillatorNode;
    if (buffer) {
      const noise = context.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      source = noise;
    } else {
      // Older WebViews and minimal test doubles can still make a quiet hum.
      const oscillator = context.createOscillator();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(this.ambient === "purr" ? 55 : 260, now);
      source = oscillator;
    }
    layer.sources.push(source);
    layer.nodes.push(source);
    let tail: AudioNode = source;
    if (typeof context.createBiquadFilter === "function") {
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(this.ambient === "purr" ? 190 : 1100, now);
      filter.Q.setValueAtTime(0.5, now);
      tail.connect(filter);
      tail = filter;
      layer.nodes.push(filter);
    }
    if (this.ambient === "purr") {
      for (const [frequency, base, depth] of [[25, 0.68, 0.22], [0.28, 0.72, 0.2]]) {
        const envelope = context.createGain();
        const lfo = context.createOscillator();
        const modulation = context.createGain();
        envelope.gain.setValueAtTime(base, now);
        lfo.type = "sine";
        lfo.frequency.setValueAtTime(frequency, now);
        modulation.gain.setValueAtTime(depth, now);
        lfo.connect(modulation);
        modulation.connect?.(envelope.gain);
        tail.connect?.(envelope);
        tail = envelope;
        layer.sources.push(lfo);
        layer.nodes.push(envelope, lfo, modulation);
      }
    }
    const output = context.createGain();
    const volume = buffer ? (this.ambient === "purr" ? 0.055 : 0.022) : 0.004;
    output.gain.setValueAtTime(0.0001, now);
    output.gain.exponentialRampToValueAtTime(volume, now + 0.4);
    tail.connect?.(output);
    output.connect?.(context.destination);
    layer.nodes.push(output);
    this.ambientLayer = layer;
    for (const node of layer.sources) node.start(now);
  }

  enter(state: AgentState): void {
    if (state === "waiting") this.chime([880, 1175], 0.18, 0.18, 0.035);
    if (state === "error") this.chime([110], 0.22, 0, 0.05);
    if (state === "done") this.chime([660, 880, 1320], 0.22, 0.13, 0.035);
  }

  private chime(notes: number[], duration: number, spacing: number, volume: number): void {
    notes.forEach((note, index) => {
      const delay = index * spacing;
      if (this.profile === "meow") {
        this.tone(note * 0.8, duration, delay, volume, "sine", note * 1.1);
        this.tone(note * 1.6, duration, delay + 0.015, volume * 0.22, "sine", note * 2.2);
      } else {
        this.tone(note, duration, delay, volume, this.profile === "clicky" ? "triangle" : "sine");
      }
    });
  }

  pet(): void {
    this.chime([660, 880], 0.22, 0.12, 0.02);
  }

  tick(now: number, intensity: number): void {
    if (!this.canPlay() || !Number.isFinite(now)) return;
    const strength = Number.isFinite(intensity) ? Math.max(0, Math.min(1, intensity)) : 0;
    if (now >= this.lastClick && now - this.lastClick < 190 - strength * 85) return;
    this.lastClick = now;
    const pitch = 0.96 + Math.random() * 0.08;
    if (this.profile === "thocky") {
      this.noise(950 * pitch, 0.024, 0, 0.09, "lowpass");
      this.tone(185 * pitch, 0.065, 0, 0.065, "sine", 95 * pitch);
      this.tone(120 * pitch, 0.025, 0.03, 0.012, "sine", 85 * pitch);
    } else if (this.profile === "clicky") {
      this.noise(2900 * pitch, 0.012, 0, 0.085);
      this.tone(1550 * pitch, 0.018, 0, 0.028, "triangle", 1150 * pitch);
      this.noise(2400 * pitch, 0.009, 0.028, 0.035);
    } else {
      this.tone(420 * pitch, 0.075, 0, 0.035, "sine", 760 * pitch);
      this.tone(840 * pitch, 0.045, 0.008, 0.007, "triangle", 1520 * pitch);
    }
  }
}

export const soundEngine = new SoundEngine();
