import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAudio } from '../../src/audio';

/** #194: prepare() pays for the AudioContext in idle time; only unlock() (a gesture) makes sound. */

const node = (): Record<string, unknown> => {
  const param = { value: 0, setValueAtTime: vi.fn(), setTargetAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() };
  return { gain: param, frequency: param, playbackRate: param, threshold: param, knee: param, ratio: param, attack: param, release: param, connect: (n: unknown) => n, start: () => void starts++, stop: vi.fn() };
};
let starts = 0;
let made: FakeContext[] = [];
/** The state a context starts in: 'suspended' where the browser wants a gesture, 'running' where it does not. */
let policy: AudioContextState = 'suspended';

class FakeContext {
  state: AudioContextState = policy;
  currentTime = 0;
  destination = {};
  createGain = node;
  createOscillator = node;
  createDynamicsCompressor = node;
  createBufferSource = node;
  createBiquadFilter = node;
  createBuffer = (_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) });
  resume = vi.fn(async () => void (this.state = 'running'));
  suspend = vi.fn(async () => void (this.state = 'suspended'));
  close = vi.fn(async () => undefined);
  constructor() {
    made.push(this);
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  starts = 0;
  made = [];
  policy = 'suspended';
  vi.stubGlobal('AudioContext', FakeContext);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function audio(): ReturnType<typeof createAudio> {
  const a = createAudio({ music: 0.5, sfx: 0.5 });
  a.setMusic(true);
  return a;
}

describe('prepare() then unlock()', () => {
  for (const state of ['suspended', 'running'] as const) {
    it(`creates one context, silent until the gesture (browser starts it ${state})`, async () => {
      policy = state;
      const a = audio();
      a.prepare();
      a.prepare();
      expect(made).toHaveLength(1);
      a.setMusic(true);
      a.play('coin');
      a.handleEvents([{ type: 'doorbell' }] as never, null);
      vi.advanceTimersByTime(5000);
      expect(starts).toBe(0);
      expect(made[0]!.resume).not.toHaveBeenCalled();
      // The gesture watcher unlocks only while this is false.
      expect(a.running()).toBe(false);

      a.unlock();
      expect(made).toHaveLength(1);
      expect(made[0]!.resume).toHaveBeenCalledTimes(state === 'suspended' ? 1 : 0);
      await vi.advanceTimersByTimeAsync(0);
      expect(a.running()).toBe(true);
      expect(starts).toBeGreaterThan(0);
    });
  }

  it('unlock() alone still creates the context (a tap before the idle time)', () => {
    const a = audio();
    a.unlock();
    a.prepare();
    expect(made).toHaveLength(1);
    expect(starts).toBeGreaterThan(0);
  });

  it('creates nothing on a hidden page', () => {
    const a = audio();
    a.setHidden(true);
    a.prepare();
    expect(made).toHaveLength(0);
  });

  it('a prepared page hidden and shown again stays silent until the gesture', async () => {
    const a = audio();
    a.prepare();
    a.setHidden(true);
    await vi.advanceTimersByTimeAsync(0);
    a.setHidden(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(made[0]!.resume).not.toHaveBeenCalled();
    expect(starts).toBe(0);
    a.unlock();
    await vi.advanceTimersByTimeAsync(0);
    expect(a.running()).toBe(true);
    expect(starts).toBeGreaterThan(0);
  });

  it('no Web Audio in the browser: prepare() and unlock() do nothing', () => {
    vi.stubGlobal('AudioContext', undefined);
    const a = audio();
    a.prepare();
    a.unlock();
    expect(a.running()).toBe(false);
  });
});
