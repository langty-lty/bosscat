import { afterEach, expect, it, vi } from "vitest";
import { soundEngine } from "./soundEngine";

afterEach(async () => { await soundEngine.setEnabled(false); vi.unstubAllGlobals(); });

it("plays a gentle two-note pet chirp only when sound is enabled", async () => {
  const oscillators: any[] = [];
  const gains: any[] = [];
  const context = {
    currentTime: 10, state: "running", destination: {}, resume: vi.fn().mockResolvedValue(undefined),
    createOscillator: () => {
      const oscillator = { frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn().mockReturnValue({ connect: vi.fn() }), start: vi.fn(), stop: vi.fn(), disconnect: vi.fn(), onended: () => {} };
      oscillators.push(oscillator); return oscillator;
    },
    createGain: () => {
      const gain = { gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, disconnect: vi.fn() };
      gains.push(gain); return gain;
    },
  };
  vi.stubGlobal("AudioContext", class { constructor() { return context; } });
  soundEngine.pet(); expect(oscillators).toHaveLength(0);
  await soundEngine.setEnabled(true); soundEngine.pet();
  expect(oscillators).toHaveLength(2);
  expect(oscillators[0].frequency.setValueAtTime).toHaveBeenCalledWith(660, 10);
  expect(oscillators[1].frequency.setValueAtTime).toHaveBeenCalledWith(880, 10.12);
  expect(gains[0].gain.exponentialRampToValueAtTime.mock.calls[0][0]).toBeLessThanOrEqual(0.025);
  oscillators.forEach((oscillator, i) => { oscillator.onended(); expect(oscillator.disconnect).toHaveBeenCalledOnce(); expect(gains[i].disconnect).toHaveBeenCalledOnce(); });
  await soundEngine.setEnabled(false); soundEngine.pet(); expect(oscillators).toHaveLength(2);
});
