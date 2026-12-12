import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AGENT_STATES, type AgentState } from "../types/agent";
import type { AmbientMode, SoundProfile } from "./soundEngine";

function parameter() {
  return {
    value: 0,
    setValueAtTime: vi.fn<(value: number, time: number) => void>(),
    exponentialRampToValueAtTime: vi.fn<(value: number, time: number) => void>(),
  };
}

function node() {
  return { connect: vi.fn().mockReturnThis(), disconnect: vi.fn() };
}

function source() {
  return { ...node(), start: vi.fn(), stop: vi.fn(), onended: null as (() => void) | null };
}

function mockAudio() {
  const oscillators: ReturnType<typeof oscillator>[] = [];
  const sources: ReturnType<typeof bufferSource>[] = [];
  const gains: ReturnType<typeof gain>[] = [];
  const filters: ReturnType<typeof filter>[] = [];
  const nodes: ReturnType<typeof node>[] = [];
  function oscillator(): ReturnType<typeof source> & { type: string; frequency: ReturnType<typeof parameter> } {
    const result = { ...source(), type: "sine", frequency: parameter() };
    oscillators.push(result); nodes.push(result); return result;
  }
  function bufferSource(): ReturnType<typeof source> & { buffer: AudioBuffer | null; loop: boolean } {
    const result = { ...source(), buffer: null as AudioBuffer | null, loop: false };
    sources.push(result); nodes.push(result); return result;
  }
  function gain(): ReturnType<typeof node> & { gain: ReturnType<typeof parameter> } {
    const result = { ...node(), gain: parameter() };
    gains.push(result); nodes.push(result); return result;
  }
  function filter(): ReturnType<typeof node> & { type: string; frequency: ReturnType<typeof parameter>; Q: ReturnType<typeof parameter> } {
    const result = { ...node(), type: "lowpass", frequency: parameter(), Q: parameter() };
    filters.push(result); nodes.push(result); return result;
  }
  const context = {
    currentTime: 10, state: "suspended" as AudioContextState, sampleRate: 8000, destination: {},
    resume: vi.fn(async (): Promise<void> => { context.state = "running"; }),
    createOscillator: vi.fn(oscillator), createGain: vi.fn(gain),
    createBufferSource: vi.fn(bufferSource), createBiquadFilter: vi.fn(filter),
    createBuffer: vi.fn((channels: number, frames: number, sampleRate: number) => {
      const data = new Float32Array(frames);
      return { numberOfChannels: channels, length: frames, sampleRate, getChannelData: () => data };
    }),
  };
  const constructor = vi.fn(function () { return context; });
  vi.stubGlobal("AudioContext", constructor);
  return { context, constructor, oscillators, sources, gains, filters, nodes };
}

let soundEngine: (typeof import("./soundEngine"))["soundEngine"];
let audio: ReturnType<typeof mockAudio>;

beforeEach(async () => {
  vi.resetModules();
  audio = mockAudio();
  soundEngine = (await import("./soundEngine")).soundEngine;
});

afterEach(async () => {
  await soundEngine.setAmbient("off");
  await soundEngine.setEnabled(false);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function expectDisposed(nodes: typeof audio.nodes, sources: (typeof audio.oscillators[number] | typeof audio.sources[number])[]) {
  for (const item of nodes) expect(item.disconnect).toHaveBeenCalledOnce();
  for (const item of sources) {
    expect(item.stop).toHaveBeenCalled();
    expect(item.onended).toBeNull();
  }
}

describe("public settings and availability", () => {
  it("exports the exact profile/mode values with silent, lazy defaults", async () => {
    const { SOUND_PROFILES, AMBIENT_MODES } = await import("./soundEngine");
    expect(SOUND_PROFILES).toEqual(["thocky", "clicky", "meow"]);
    expect(AMBIENT_MODES).toEqual(["off", "purr", "rain"]);
    expect(soundEngine.getProfile()).toBe("thocky");
    expect(soundEngine.getAmbient()).toBe("off");
    expect(soundEngine.isEnabled()).toBe(false);
    expect(soundEngine.isDndMuted()).toBe(false);
    soundEngine.pet(); soundEngine.tick(1000, 1);
    for (const state of AGENT_STATES) soundEngine.enter(state);
    await soundEngine.setAmbient("off");
    soundEngine.setDndMuted(true); soundEngine.setDndMuted(false);
    expect(audio.constructor).not.toHaveBeenCalled();
  });

  it.each<SoundProfile>(["thocky", "clicky", "meow"])("stores profile %s without creating an audio context", (profile) => {
    soundEngine.setProfile(profile);
    expect(soundEngine.getProfile()).toBe(profile);
    expect(audio.constructor).not.toHaveBeenCalled();
  });

  it("reuses one audio context and resumes it when suspended", async () => {
    await soundEngine.setEnabled(true);
    expect(soundEngine.isEnabled()).toBe(true);
    await soundEngine.setEnabled(true);
    expect(audio.constructor).toHaveBeenCalledOnce();
    expect(audio.context.resume).toHaveBeenCalledOnce();
    audio.context.state = "suspended";
    await soundEngine.setEnabled(true);
    expect(audio.context.resume).toHaveBeenCalledTimes(2);
  });

  it("does not revive SFX after an older enable request finishes", async () => {
    let finish!: () => void;
    audio.context.resume.mockImplementationOnce(() => new Promise<void>((resolve) => {
      finish = () => { audio.context.state = "running"; resolve(); };
    }));
    const pending = soundEngine.setEnabled(true);
    await soundEngine.setEnabled(false);
    finish(); await pending;
    expect(soundEngine.isEnabled()).toBe(false);
    soundEngine.pet();
    expect(audio.nodes).toHaveLength(0);
  });

  it("reports resume errors and allows a later gesture to retry", async () => {
    audio.context.resume.mockRejectedValueOnce(new Error("autoplay denied"));
    await expect(soundEngine.setEnabled(true)).rejects.toThrow("autoplay denied");
    expect(soundEngine.isEnabled()).toBe(false);
    await soundEngine.setEnabled(true);
    expect(soundEngine.isEnabled()).toBe(true);
    soundEngine.pet();
    expect(audio.oscillators).toHaveLength(2);
  });

  it("does not let a stale resume rejection overwrite a newer enable request", async () => {
    let reject!: (error: Error) => void;
    audio.context.resume.mockImplementationOnce(() => new Promise<void>((_, fail) => { reject = fail; }));
    const pending = soundEngine.setEnabled(true);
    const rejected = expect(pending).rejects.toThrow("old request");
    await soundEngine.setEnabled(true);
    reject(new Error("old request")); await rejected;
    expect(soundEngine.isEnabled()).toBe(true);
  });

  it("safely retains preferences when WebAudio is unavailable", async () => {
    vi.stubGlobal("AudioContext", undefined);
    await expect(soundEngine.setEnabled(true)).resolves.toBeUndefined();
    await expect(soundEngine.setAmbient("rain")).resolves.toBeUndefined();
    expect(() => {
      soundEngine.pet(); soundEngine.tick(1000, 1); soundEngine.enter("done");
      soundEngine.setDndMuted(true); soundEngine.setDndMuted(false);
    }).not.toThrow();
    expect(soundEngine.isEnabled()).toBe(true);
    expect(soundEngine.getAmbient()).toBe("rain");
    expect(audio.nodes).toHaveLength(0);
  });

  it("does not play SFX while a context is suspended", async () => {
    await soundEngine.setEnabled(true);
    audio.context.state = "suspended";
    soundEngine.tick(1000, 1); soundEngine.pet(); soundEngine.enter("error");
    expect(audio.nodes).toHaveLength(0);
  });

  it("rebuilds a closed context without retaining its sources or cached buffers", async () => {
    await soundEngine.setEnabled(true);
    await soundEngine.setAmbient("purr");
    soundEngine.pet();
    const old = audio;
    old.context.state = "closed";
    audio = mockAudio();
    await soundEngine.setEnabled(true);
    expectDisposed(old.nodes, [...old.sources, ...old.oscillators]);
    expect(audio.constructor).toHaveBeenCalledOnce();
    expect(audio.sources).toHaveLength(1);
    expect(audio.sources[0].buffer).not.toBe(old.sources[0].buffer);
    soundEngine.pet();
    expect(audio.oscillators).toHaveLength(4);
  });
});

describe("mechanical switch profiles", () => {
  it("makes a warm thock, downward body resonance and delayed key-up", async () => {
    await soundEngine.setEnabled(true);
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    soundEngine.tick(0, 1);
    expect(audio.sources).toHaveLength(1);
    expect(audio.filters[0].type).toBe("lowpass");
    expect(audio.filters[0].frequency.setValueAtTime).toHaveBeenCalledWith(950, 10);
    expect(audio.oscillators).toHaveLength(2);
    expect(audio.oscillators[0].type).toBe("sine");
    expect(audio.oscillators[0].frequency.setValueAtTime).toHaveBeenCalledWith(185, 10);
    expect(audio.oscillators[0].frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(95, 10.065);
    expect(audio.oscillators[1].start).toHaveBeenCalledWith(10.03);
    expect(audio.gains[2].gain.exponentialRampToValueAtTime.mock.calls[0][0]).toBeLessThan(0.02);
  });

  it("makes a blue-switch snap and a tactile second click after 28ms", async () => {
    await soundEngine.setEnabled(true);
    soundEngine.setProfile("clicky");
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    soundEngine.tick(0, 1);
    expect(audio.sources).toHaveLength(2);
    expect(audio.filters.map((filter) => filter.type)).toEqual(["bandpass", "bandpass"]);
    expect(audio.filters[0].frequency.setValueAtTime).toHaveBeenCalledWith(2900, 10);
    expect(audio.oscillators[0].frequency.setValueAtTime).toHaveBeenCalledWith(1550, 10);
    expect(audio.oscillators[0].type).toBe("triangle");
    expect(audio.sources[1].start).toHaveBeenCalledWith(10.028);
    expect(audio.sources[0].buffer).toBe(audio.sources[1].buffer);
  });

  it("makes an upward meow bubble with a gentle harmonic", async () => {
    await soundEngine.setEnabled(true);
    soundEngine.setProfile("meow");
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    soundEngine.tick(0, 1);
    expect(audio.sources).toHaveLength(0);
    expect(audio.oscillators.map((oscillator) => oscillator.type)).toEqual(["sine", "triangle"]);
    expect(audio.oscillators[0].frequency.setValueAtTime).toHaveBeenCalledWith(420, 10);
    expect(audio.oscillators[0].frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(760, 10.075);
    expect(audio.gains[1].gain.exponentialRampToValueAtTime.mock.calls[0][0]).toBeLessThan(0.01);
  });

  it.each<SoundProfile>(["thocky", "clicky", "meow"])("subtly varies %s pitch between keystrokes", async (profile) => {
    await soundEngine.setEnabled(true);
    soundEngine.setProfile(profile);
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    soundEngine.tick(0, 1);
    const first = audio.oscillators[0].frequency.setValueAtTime.mock.calls[0][0];
    const count = audio.oscillators.length;
    random.mockReturnValue(1);
    soundEngine.tick(105, 1);
    const second = audio.oscillators[count].frequency.setValueAtTime.mock.calls[0][0];
    expect(second).toBeGreaterThan(first);
    expect(second / first).toBeLessThan(1.09);
  });

  it("reuses its generated transient buffer across keystrokes", async () => {
    await soundEngine.setEnabled(true);
    soundEngine.tick(0, 1); soundEngine.tick(105, 1);
    expect(audio.context.createBuffer).toHaveBeenCalledOnce();
    expect(audio.sources[0].buffer).toBe(audio.sources[1].buffer);
  });
});

describe("typing cadence", () => {
  it.each([0, 0.5, 1])("throttles intensity %s at its exact interval", async (intensity) => {
    await soundEngine.setEnabled(true);
    soundEngine.setProfile("meow");
    const interval = 190 - intensity * 85;
    soundEngine.tick(0, intensity);
    soundEngine.tick(interval - 0.01, intensity);
    expect(audio.oscillators).toHaveLength(2);
    soundEngine.tick(interval, intensity);
    expect(audio.oscillators).toHaveLength(4);
  });

  it.each([[9, 105], [-9, 190], [NaN, 190], [Infinity, 190]])("bounds malformed intensity %s", async (intensity, interval) => {
    await soundEngine.setEnabled(true);
    soundEngine.setProfile("meow");
    soundEngine.tick(0, intensity); soundEngine.tick(interval - 1, intensity);
    expect(audio.oscillators).toHaveLength(2);
    soundEngine.tick(interval, intensity);
    expect(audio.oscillators).toHaveLength(4);
  });

  it("ignores invalid timestamps and recovers if the animation clock resets", async () => {
    await soundEngine.setEnabled(true);
    soundEngine.setProfile("meow");
    soundEngine.tick(NaN, 1); soundEngine.tick(Infinity, 1);
    expect(audio.oscillators).toHaveLength(0);
    soundEngine.tick(1000, 1); soundEngine.tick(0, 1);
    expect(audio.oscillators).toHaveLength(4);
  });

  it("does not consume cadence while disabled or in DND", async () => {
    soundEngine.tick(0, 1);
    await soundEngine.setEnabled(true);
    soundEngine.setProfile("meow");
    soundEngine.tick(0, 1);
    expect(audio.oscillators).toHaveLength(2);
    soundEngine.setDndMuted(true); soundEngine.tick(105, 1);
    soundEngine.setDndMuted(false); soundEngine.tick(105, 1);
    expect(audio.oscillators).toHaveLength(4);
  });
});

describe("state and pet cues", () => {
  it.each<[AgentState, number[]]>([["waiting", [880, 1175]], ["error", [110]], ["done", [660, 880, 1320]]])("plays the %s state cue", async (state, notes) => {
    await soundEngine.setEnabled(true);
    soundEngine.enter(state);
    expect(audio.oscillators.map((oscillator) => oscillator.frequency.setValueAtTime.mock.calls[0][0])).toEqual(notes);
    for (const oscillator of audio.oscillators) expect(oscillator.stop).toHaveBeenCalledOnce();
  });

  it.each<AgentState>(["idle", "thinking", "coding", "tool"])("keeps the %s transition quiet", async (state) => {
    await soundEngine.setEnabled(true);
    soundEngine.enter(state);
    expect(audio.nodes).toHaveLength(0);
  });

  it("gives clicky UI cues a brighter triangle timbre", async () => {
    await soundEngine.setEnabled(true);
    soundEngine.setProfile("clicky");
    soundEngine.enter("waiting"); soundEngine.pet();
    expect(audio.oscillators).toHaveLength(4);
    expect(audio.oscillators.every((oscillator) => oscillator.type === "triangle")).toBe(true);
  });

  it.each<AgentState>(["waiting", "error", "done"])("gives the meow %s cue upward harmonic chimes", async (state) => {
    await soundEngine.setEnabled(true);
    soundEngine.setProfile("meow");
    soundEngine.enter(state);
    expect(audio.oscillators.length).toBe(state === "done" ? 6 : state === "waiting" ? 4 : 2);
    for (const oscillator of audio.oscillators) {
      const start = oscillator.frequency.setValueAtTime.mock.calls[0][0];
      const end = oscillator.frequency.exponentialRampToValueAtTime.mock.calls[0][0];
      expect(end).toBeGreaterThan(start);
    }
  });

  it("plays a gentle two-note pet chirp only while enabled", async () => {
    soundEngine.pet(); expect(audio.oscillators).toHaveLength(0);
    await soundEngine.setEnabled(true); soundEngine.pet();
    expect(audio.oscillators).toHaveLength(2);
    expect(audio.oscillators[0].frequency.setValueAtTime).toHaveBeenCalledWith(660, 10);
    expect(audio.oscillators[1].frequency.setValueAtTime).toHaveBeenCalledWith(880, 10.12);
    for (const gain of audio.gains) expect(gain.gain.exponentialRampToValueAtTime.mock.calls[0][0]).toBeLessThanOrEqual(0.025);
    await soundEngine.setEnabled(false); soundEngine.pet();
    expect(audio.oscillators).toHaveLength(2);
  });

  it("adds soft harmonics when petting with the meow profile", async () => {
    await soundEngine.setEnabled(true);
    soundEngine.setProfile("meow"); soundEngine.pet();
    expect(audio.oscillators).toHaveLength(4);
    expect(audio.gains[1].gain.exponentialRampToValueAtTime.mock.calls[0][0]).toBeLessThan(0.005);
  });
});

describe("procedural focus ambience", () => {
  it("makes low-passed purr noise with separate breathing and rumble modulation", async () => {
    await soundEngine.setAmbient("purr");
    expect(soundEngine.isEnabled()).toBe(false);
    expect(soundEngine.getAmbient()).toBe("purr");
    expect(audio.sources).toHaveLength(1);
    expect(audio.sources[0].loop).toBe(true);
    expect(audio.filters[0].frequency.setValueAtTime).toHaveBeenCalledWith(190, 10);
    expect(audio.oscillators.map((oscillator) => oscillator.frequency.setValueAtTime.mock.calls[0][0])).toEqual([25, 0.28]);
    expect(audio.gains[1].connect).toHaveBeenCalledWith(audio.gains[0].gain);
    expect(audio.gains[3].connect).toHaveBeenCalledWith(audio.gains[2].gain);
    expect(audio.gains[4].gain.exponentialRampToValueAtTime).toHaveBeenCalledWith(0.055, 10.4);
  });

  it("makes non-fatiguing filtered rain without a tonal oscillator", async () => {
    await soundEngine.setAmbient("rain");
    expect(audio.oscillators).toHaveLength(0);
    expect(audio.filters[0].type).toBe("lowpass");
    expect(audio.filters[0].frequency.setValueAtTime).toHaveBeenCalledWith(1100, 10);
    expect(audio.gains[0].gain.exponentialRampToValueAtTime).toHaveBeenCalledWith(0.022, 10.4);
    expect(audio.sources[0].loop).toBe(true);
    expect(audio.sources[0].start).toHaveBeenCalledWith(10);
    expect(audio.sources[0].stop).not.toHaveBeenCalled();
  });

  it("generates a finite, varied, bounded four-second buffer locally and reuses it", async () => {
    let seed = 42;
    vi.spyOn(Math, "random").mockImplementation(() => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646);
    await soundEngine.setAmbient("rain");
    const buffer = audio.sources[0].buffer!;
    const samples = buffer.getChannelData(0);
    expect(buffer.length).toBe(4 * audio.context.sampleRate);
    expect(samples.every((sample) => Number.isFinite(sample) && Math.abs(sample) <= 0.800001)).toBe(true);
    expect(new Set(samples.slice(0, 100)).size).toBeGreaterThan(90);
    let adjacent = 0, uncorrelated = 0;
    for (let i = 100; i < samples.length; i++) {
      adjacent += (samples[i] - samples[i - 1]) ** 2;
      uncorrelated += (samples[i] - samples[i - 100]) ** 2;
    }
    expect(adjacent).toBeLessThan(uncorrelated * 0.5);
    await soundEngine.setAmbient("purr");
    expect(audio.context.createBuffer).toHaveBeenCalledOnce();
    expect(audio.sources[1].buffer).toBe(buffer);
  });

  it("cleans every source, LFO, filter and gain across purr → rain → off", async () => {
    await soundEngine.setAmbient("purr");
    const purrNodes = [...audio.nodes];
    const purrSources = [...audio.sources, ...audio.oscillators];
    await soundEngine.setAmbient("rain");
    expectDisposed(purrNodes, purrSources);
    const rainNodes = audio.nodes.slice(purrNodes.length);
    const rainSource = audio.sources[1];
    await soundEngine.setAmbient("off");
    expectDisposed(rainNodes, [rainSource]);
    expect(soundEngine.getAmbient()).toBe("off");
    await soundEngine.setAmbient("off");
    expectDisposed(audio.nodes, [...audio.sources, ...audio.oscillators]);
  });

  it.each<AmbientMode>(["purr", "rain"])("does not stack nodes for repeated %s selection", async (mode) => {
    await soundEngine.setAmbient(mode);
    const count = audio.nodes.length;
    await soundEngine.setAmbient(mode); await soundEngine.setAmbient(mode);
    expect(audio.nodes).toHaveLength(count);
    for (const item of audio.nodes) expect(item.disconnect).not.toHaveBeenCalled();
  });

  it.each<AmbientMode>(["purr", "rain"])("keeps %s playing when keystroke SFX are toggled off", async (mode) => {
    await soundEngine.setEnabled(true);
    await soundEngine.setAmbient(mode);
    const ambientNodes = [...audio.nodes];
    const count = audio.nodes.length;
    soundEngine.pet();
    const effectNodes = audio.nodes.slice(count);
    await soundEngine.setEnabled(false);
    expect(soundEngine.isEnabled()).toBe(false);
    expect(soundEngine.getAmbient()).toBe(mode);
    for (const item of ambientNodes) expect(item.disconnect).not.toHaveBeenCalled();
    for (const item of effectNodes) expect(item.disconnect).toHaveBeenCalledOnce();
    soundEngine.pet(); soundEngine.tick(1000, 1); soundEngine.enter("done");
    expect(audio.nodes).toHaveLength(count + effectNodes.length);
  });

  it("turns ambience off without silencing enabled SFX", async () => {
    await soundEngine.setEnabled(true);
    await soundEngine.setAmbient("rain");
    soundEngine.pet();
    const effects = [...audio.oscillators];
    await soundEngine.setAmbient("off");
    for (const item of effects) expect(item.disconnect).not.toHaveBeenCalled();
    expect(soundEngine.isEnabled()).toBe(true);
    soundEngine.pet(); expect(audio.oscillators).toHaveLength(4);
  });
});

describe("DND and resource cleanup", () => {
  it.each<AmbientMode>(["purr", "rain"])("mutes all %s/SFX nodes and restores preferences on exit", async (mode) => {
    await soundEngine.setEnabled(true);
    soundEngine.setProfile("clicky");
    await soundEngine.setAmbient(mode);
    soundEngine.tick(0, 1); soundEngine.enter("done"); soundEngine.pet();
    const oldNodes = [...audio.nodes];
    const oldSources = [...audio.sources, ...audio.oscillators];
    const sourceCount = audio.sources.length;
    soundEngine.setDndMuted(true);
    expectDisposed(oldNodes, oldSources);
    expect(soundEngine.isDndMuted()).toBe(true);
    expect(soundEngine.isEnabled()).toBe(true);
    expect(soundEngine.getAmbient()).toBe(mode);
    expect(soundEngine.getProfile()).toBe("clicky");
    soundEngine.tick(105, 1); soundEngine.enter("waiting"); soundEngine.pet();
    soundEngine.setDndMuted(true);
    expect(audio.nodes).toHaveLength(oldNodes.length);
    expectDisposed(oldNodes, oldSources);
    soundEngine.setDndMuted(false);
    expect(soundEngine.isDndMuted()).toBe(false);
    expect(audio.sources).toHaveLength(sourceCount + 1);
    expect(audio.sources.at(-1)!.loop).toBe(true);
    soundEngine.tick(105, 1);
    expect(audio.sources).toHaveLength(sourceCount + 3);
    const resumedCount = audio.nodes.length;
    soundEngine.setDndMuted(false);
    expect(audio.nodes).toHaveLength(resumedCount);
  });

  it("resumes ambience after DND while leaving SFX disabled", async () => {
    await soundEngine.setAmbient("purr");
    soundEngine.setDndMuted(true); soundEngine.setDndMuted(false);
    expect(audio.sources).toHaveLength(2);
    const count = audio.nodes.length;
    soundEngine.pet(); soundEngine.tick(0, 1); soundEngine.enter("done");
    expect(audio.nodes).toHaveLength(count);
    expect(soundEngine.isEnabled()).toBe(false);
  });

  it("honors profile and ambience changes made during DND", async () => {
    soundEngine.setDndMuted(true);
    await soundEngine.setAmbient("purr"); await soundEngine.setAmbient("rain");
    soundEngine.setProfile("meow");
    await soundEngine.setEnabled(true);
    soundEngine.pet(); soundEngine.tick(0, 1);
    expect(audio.nodes).toHaveLength(0);
    soundEngine.setDndMuted(false);
    expect(audio.filters[0].frequency.setValueAtTime).toHaveBeenCalledWith(1100, 10);
    soundEngine.tick(0, 1);
    expect(audio.oscillators[0].type).toBe("sine");
    expect(soundEngine.getProfile()).toBe("meow");
  });

  it("does not restart ambience turned off during DND", async () => {
    await soundEngine.setAmbient("purr");
    soundEngine.setDndMuted(true); await soundEngine.setAmbient("off");
    soundEngine.setDndMuted(false);
    expect(audio.sources).toHaveLength(1);
    expectDisposed(audio.nodes, [...audio.sources, ...audio.oscillators]);
  });

  it("disconnects naturally ended transients exactly once", async () => {
    await soundEngine.setEnabled(true);
    soundEngine.tick(0, 1); soundEngine.pet();
    const sources = [...audio.sources, ...audio.oscillators];
    for (const item of sources) {
      const ended = item.onended!;
      ended(); ended();
      expect(item.stop).toHaveBeenCalledOnce();
    }
    expectDisposed(audio.nodes, sources);
    soundEngine.setDndMuted(true);
    await soundEngine.setEnabled(false);
    expectDisposed(audio.nodes, sources);
    for (const item of sources) expect(item.stop).toHaveBeenCalledOnce();
  });

  it("does not accumulate connected ambient nodes over repeated DND cycles", async () => {
    await soundEngine.setAmbient("purr");
    for (let i = 0; i < 8; i++) {
      soundEngine.setDndMuted(true); soundEngine.setDndMuted(false);
    }
    await soundEngine.setAmbient("off");
    expectDisposed(audio.nodes, [...audio.sources, ...audio.oscillators]);
  });

  it("disconnects the entire ambient graph even if stopping a source throws", async () => {
    await soundEngine.setAmbient("purr");
    audio.sources[0].stop.mockImplementation(() => { throw new Error("already stopped"); });
    await expect(soundEngine.setAmbient("off")).resolves.toBeUndefined();
    expectDisposed(audio.nodes, [...audio.sources, ...audio.oscillators]);
  });
});

describe("asynchronous ambient activation", () => {
  function deferResume() {
    let finish!: () => void;
    audio.context.resume.mockImplementation(() => new Promise<void>((resolve) => {
      finish = () => { audio.context.state = "running"; resolve(); };
    }));
    return () => finish();
  }

  it("does not start a stale ambient request after switching off", async () => {
    const finish = deferResume();
    const pending = soundEngine.setAmbient("purr");
    await soundEngine.setAmbient("off");
    finish(); await pending;
    expect(audio.nodes).toHaveLength(0);
  });

  it("does not start ambience if DND begins during context resume", async () => {
    const finish = deferResume();
    const pending = soundEngine.setAmbient("rain");
    soundEngine.setDndMuted(true);
    finish(); await pending;
    expect(audio.nodes).toHaveLength(0);
    soundEngine.setDndMuted(false);
    expect(audio.sources).toHaveLength(1);
  });

  it("uses the latest mode and starts only one graph for overlapping requests", async () => {
    const resolvers: (() => void)[] = [];
    audio.context.resume.mockImplementation(() => new Promise<void>((resolve) => {
      resolvers.push(() => { audio.context.state = "running"; resolve(); });
    }));
    const purr = soundEngine.setAmbient("purr");
    const rain = soundEngine.setAmbient("rain");
    resolvers[0](); await purr;
    expect(soundEngine.getAmbient()).toBe("rain");
    expect(audio.filters[0].frequency.setValueAtTime).toHaveBeenCalledWith(1100, 10);
    resolvers[1](); await rain;
    expect(audio.sources).toHaveLength(1);
    expect(audio.oscillators).toHaveLength(0);
  });

  it("does not restart an unmuting request if DND returns before resume finishes", async () => {
    await soundEngine.setAmbient("purr");
    soundEngine.setDndMuted(true); audio.context.state = "suspended";
    const finish = deferResume();
    soundEngine.setDndMuted(false);
    soundEngine.setDndMuted(true);
    finish();
    await Promise.resolve(); await Promise.resolve();
    expect(soundEngine.isDndMuted()).toBe(true);
    expect(audio.sources).toHaveLength(1);
    expectDisposed(audio.nodes, [...audio.sources, ...audio.oscillators]);
  });

  it("resumes a suspended context when DND ends", async () => {
    await soundEngine.setAmbient("rain");
    soundEngine.setDndMuted(true);
    audio.context.state = "suspended";
    soundEngine.setDndMuted(false);
    await vi.waitFor(() => expect(audio.sources).toHaveLength(2));
    expect(audio.context.resume).toHaveBeenCalledTimes(2);
  });

  it("handles a rejected DND resume and supports an explicit ambient retry", async () => {
    await soundEngine.setAmbient("rain");
    soundEngine.setDndMuted(true); audio.context.state = "suspended";
    audio.context.resume.mockRejectedValueOnce(new Error("autoplay denied"));
    soundEngine.setDndMuted(false);
    await Promise.resolve(); await Promise.resolve();
    expect(audio.sources).toHaveLength(1);
    expect(soundEngine.getAmbient()).toBe("rain");
    await soundEngine.setAmbient("rain");
    expect(audio.sources).toHaveLength(2);
  });

  it("retries a denied ambient preference on a later SFX enable gesture", async () => {
    audio.context.resume.mockRejectedValueOnce(new Error("autoplay denied"));
    await expect(soundEngine.setAmbient("rain")).rejects.toThrow("autoplay denied");
    expect(soundEngine.getAmbient()).toBe("rain");
    expect(audio.nodes).toHaveLength(0);
    await soundEngine.setEnabled(true);
    expect(audio.sources).toHaveLength(1);
    expect(soundEngine.isEnabled()).toBe(true);
  });
});

describe("minimal AudioContext compatibility", () => {
  function minimalContext() {
    // Intentionally no buffer, buffer-source or filter API, as in older mocks.
    vi.stubGlobal("AudioContext", vi.fn(function () {
      return {
        currentTime: audio.context.currentTime, state: "running", destination: {},
        resume: audio.context.resume,
        createOscillator: audio.context.createOscillator,
        createGain: audio.context.createGain,
      };
    }));
  }

  it.each<SoundProfile>(["thocky", "clicky", "meow"])("synthesizes %s and all cues using only oscillators and gains", async (profile) => {
    minimalContext();
    await soundEngine.setEnabled(true);
    soundEngine.setProfile(profile);
    expect(() => {
      soundEngine.tick(0, 1); soundEngine.pet();
      for (const state of AGENT_STATES) soundEngine.enter(state);
    }).not.toThrow();
    expect(audio.oscillators.length).toBeGreaterThan(0);
    expect(audio.sources).toHaveLength(0);
    expect(audio.filters).toHaveLength(0);
    await soundEngine.setEnabled(false);
    expectDisposed(audio.nodes, audio.oscillators);
  });

  it.each<AmbientMode>(["purr", "rain"])("plays and cleans a gentle oscillator fallback for %s", async (mode) => {
    minimalContext();
    await soundEngine.setAmbient(mode);
    expect(audio.oscillators).toHaveLength(mode === "purr" ? 3 : 1);
    soundEngine.setDndMuted(true); soundEngine.setDndMuted(false);
    await soundEngine.setAmbient("off");
    expectDisposed(audio.nodes, audio.oscillators);
  });

  it.each(["createBiquadFilter", "createBuffer", "createBufferSource"] as const)("handles individually missing %s", async (method) => {
    Object.defineProperty(audio.context, method, { value: undefined, configurable: true });
    await soundEngine.setEnabled(true);
    expect(() => soundEngine.tick(0, 1)).not.toThrow();
    await expect(soundEngine.setAmbient("purr")).resolves.toBeUndefined();
    await expect(soundEngine.setAmbient("rain")).resolves.toBeUndefined();
    await soundEngine.setAmbient("off");
    await soundEngine.setEnabled(false);
    expectDisposed(audio.nodes, [...audio.oscillators, ...audio.sources]);
  });

  it("handles an old gain mock with no connect method", async () => {
    minimalContext();
    const createGain = audio.context.createGain.getMockImplementation()!;
    audio.context.createGain.mockImplementation(() => {
      const gain = createGain();
      Object.defineProperty(gain, "connect", { value: undefined });
      return gain;
    });
    await soundEngine.setEnabled(true);
    expect(() => soundEngine.pet()).not.toThrow();
    await expect(soundEngine.setAmbient("purr")).resolves.toBeUndefined();
    await soundEngine.setAmbient("off"); await soundEngine.setEnabled(false);
    expectDisposed(audio.nodes, audio.oscillators);
  });

  it("falls back safely if a partial createBuffer mock returns no buffer", async () => {
    audio.context.createBuffer.mockReturnValue(undefined!);
    await soundEngine.setEnabled(true);
    expect(() => soundEngine.tick(0, 1)).not.toThrow();
    await expect(soundEngine.setAmbient("purr")).resolves.toBeUndefined();
    expect(audio.sources).toHaveLength(0);
    expect(audio.oscillators).toHaveLength(6);
  });
});
