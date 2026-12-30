import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAudio, type Audio, type ShopNow } from '../../src/audio';
import { roomLevels } from '../../src/audio/room';

/** #276, part 4: the talk of the guests, the cups on their tables and the rain, and when they must not run. */

const SHOP: ShopNow = { guests: 8, skipping: false, phase: 'opening', minute: 720, rain: true, paused: false };

describe('how loud the room is', () => {
  const near = (guests: number): number => roomLevels({ ...SHOP, guests }).near;
  const far = (guests: number): number => roomLevels({ ...SHOP, guests }).far;

  it('the talk grows with the guests up to 16, first near and then far', () => {
    expect([0, 16, 40].map(near)).toEqual([0, 0.27, 0.27]);
    expect(near(4)).toBeCloseTo(0.27 * Math.pow(0.25, 0.7));
    expect([0, 4, 16, 40].map(far)).toEqual([0, 0, expect.closeTo(0.2), expect.closeTo(0.2)]);
    expect(far(8)).toBeCloseTo(0.06);
  });

  it('a full shop is brighter', () => {
    expect([0, 8, 16].map((guests) => roomLevels({ ...SHOP, guests }).tone)).toEqual([1400, 3000, 4600]);
  });

  it('it rains only on a rainy day', () => {
    expect(roomLevels(SHOP).rain).toBe(0.2);
    expect(roomLevels({ ...SHOP, rain: false }).rain).toBe(0);
  });

  it('nothing on the menu, on a pause in a skip and after the day; no talk before the day', () => {
    const levels = (shop: ShopNow | null): number[] => [roomLevels(shop).near, roomLevels(shop).far, roomLevels(shop).rain];
    expect(levels(null)).toEqual([0, 0, 0]);
    expect(levels({ ...SHOP, paused: true })).toEqual([0, 0, 0]);
    expect(levels({ ...SHOP, phase: 'report' })).toEqual([0, 0, 0]);
    expect(levels({ ...SHOP, phase: 'preparation' })).toEqual([0, 0, 0.2]);
    expect(levels({ ...SHOP, skipping: true })).toEqual([0, 0, 0]);
  });
});

interface Source {
  loop: boolean;
  buffer: { duration: number };
  playbackRate: { value: number };
  startedAt: number | null;
  stopsAt: number;
}
let ctx: FakeContext;

class FakeContext {
  state: AudioContextState = 'running';
  currentTime = 0;
  destination = {};
  sources: Source[] = [];
  constructor() {
    ctx = this;
  }
  param = (): Record<string, unknown> => ({ value: 0, setValueAtTime: vi.fn(), setTargetAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() });
  node = (): Record<string, unknown> => ({
    ...Object.fromEntries(['gain', 'frequency', 'pan', 'playbackRate', 'threshold', 'knee', 'ratio', 'attack', 'release'].map((k) => [k, this.param()])),
    connect: (n: unknown) => n,
    disconnect: vi.fn(),
  });
  createGain = this.node;
  createBiquadFilter = this.node;
  createStereoPanner = this.node;
  createDynamicsCompressor = this.node;
  createBufferSource = (): unknown => {
    const node = this.node() as unknown as Source & { start(at: number): void; stop(at?: number): void };
    Object.assign(node, { loop: false, startedAt: null, stopsAt: Infinity });
    node.start = (at) => void (node.startedAt = Math.max(at, this.currentTime));
    node.stop = (at = 0) => void (node.stopsAt = Math.max(at, this.currentTime));
    this.sources.push(node);
    return node;
  };
  createBuffer = (_c: number, n: number, rate: number): unknown => {
    const data = new Float32Array(n);
    return { getChannelData: () => data, duration: n / rate };
  };
  suspend = vi.fn(async () => void (this.state = 'suspended'));
  resume = vi.fn(async () => void (this.state = 'running'));
  close = async (): Promise<void> => undefined;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('AudioContext', FakeContext);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Loops with a running source at this time of the context. */
const loops = (): Source[] => ctx.sources.filter((s) => s.loop && s.startedAt !== null && s.stopsAt > ctx.currentTime);
/** Time goes on; a suspended context stands still. */
function pass(seconds: number): void {
  for (let i = 0; i < seconds * 4; i++) {
    if (ctx.state === 'running') ctx.currentTime += 0.25;
    vi.advanceTimersByTime(250);
  }
}

/** Unlocked and with every instrument made; no music. */
function ready(shop: ShopNow | null = SHOP): Audio {
  const audio = createAudio({ music: 0.5, sfx: 0.8 });
  audio.unlock();
  pass(2);
  audio.handleEvents([], shop);
  return audio;
}

describe('the loops of the room', () => {
  it('are the talk near, the talk far and the rain, one source each however many frames pass', () => {
    const audio = ready();
    for (let i = 0; i < 100; i++) audio.handleEvents([], { ...SHOP, guests: 8 + (i % 5) });
    expect(loops()).toHaveLength(3);
    // The far talk is slower than the near one.
    expect(loops().map((s) => s.playbackRate.value)).toEqual([0.5, expect.closeTo(0.435), 1]);
  });

  it('start only once a gesture allowed sound', () => {
    const audio = createAudio({ music: 0.5, sfx: 0.8 });
    audio.prepare();
    pass(2);
    audio.handleEvents([], SHOP);
    expect(loops()).toHaveLength(0);
    audio.unlock();
    expect(loops()).toHaveLength(3);
  });

  it('wait for their buffer: no frame computes one', () => {
    const audio = createAudio({ music: 0.5, sfx: 0.8 });
    audio.unlock();
    audio.handleEvents([], SHOP);
    expect(loops()).toHaveLength(0);
    pass(2);
    audio.handleEvents([], SHOP);
    expect(loops()).toHaveLength(3);
  });

  const again: [string, (a: Audio) => void, (a: Audio) => void][] = [
    ['the sound slider is at 0', (a) => a.setVolumes(0.5, 0), (a) => a.setVolumes(0.5, 0.8)],
    ['the game is paused', (a) => a.handleEvents([], { ...SHOP, paused: true }), (a) => a.handleEvents([], SHOP)],
    ['the page is hidden', (a) => a.setHidden(true), (a) => a.setHidden(false)],
    ['the player is on the main menu', (a) => a.handleEvents([], null), (a) => a.handleEvents([], SHOP)],
    ['the day is over', (a) => a.handleEvents([], { ...SHOP, phase: 'report' }), (a) => a.handleEvents([], SHOP)],
  ];
  for (const [when, stop, start] of again) {
    it(`have no running source when ${when}, and start again after it`, async () => {
      const audio = ready();
      for (let round = 0; round < 3; round++) {
        expect(loops()).toHaveLength(3);
        stop(audio);
        pass(1);
        expect(loops()).toHaveLength(0);
        pass(5);
        expect(loops()).toHaveLength(0);
        await vi.advanceTimersByTimeAsync(0);
        start(audio);
        await vi.advanceTimersByTimeAsync(0);
      }
      expect(loops()).toHaveLength(3);
    });
  }

  it('stop at once on a hidden page: its suspended context would not end a fade', () => {
    const audio = ready();
    audio.setHidden(true);
    expect(loops()).toHaveLength(0);
  });

  it('also stop at once when the page hides while they still go down after a pause', () => {
    const audio = ready();
    audio.handleEvents([], { ...SHOP, paused: true });
    expect(loops()).toHaveLength(3);
    audio.setHidden(true);
    expect(loops()).toHaveLength(0);
  });

  const quick: [string, (a: Audio) => void][] = [
    ['a pause that ends at once', (a) => (a.handleEvents([], { ...SHOP, paused: true }), a.handleEvents([], SHOP))],
    ['the slider to 0 and up at once', (a) => (a.setVolumes(0.5, 0), a.setVolumes(0.5, 0.8))],
    ['a page that hides and shows at once', (a) => (a.setHidden(true), a.setHidden(false))],
  ];
  for (const [what, change] of quick) {
    it(`are three again after ${what}, and the old ones do not stop the new`, async () => {
      const audio = ready();
      const old = loops();
      change(audio);
      await vi.advanceTimersByTimeAsync(0);
      pass(2);
      expect(loops()).toHaveLength(3);
      expect(loops().some((s) => old.includes(s))).toBe(false);
    });
  }

  it('stay off when the page hides and shows during a pause, or with the slider at 0', async () => {
    const audio = ready();
    audio.handleEvents([], { ...SHOP, paused: true });
    pass(1);
    audio.setHidden(true);
    await vi.advanceTimersByTimeAsync(0);
    audio.setHidden(false);
    pass(1);
    expect(loops()).toHaveLength(0);
    audio.setVolumes(0.5, 0);
    audio.handleEvents([], SHOP);
    audio.setHidden(true);
    await vi.advanceTimersByTimeAsync(0);
    audio.setHidden(false);
    pass(1);
    expect(loops()).toHaveLength(0);
  });

  it('do not start on a hidden page', async () => {
    const audio = ready(null);
    audio.setHidden(true);
    await vi.advanceTimersByTimeAsync(0);
    audio.handleEvents([], SHOP);
    audio.setVolumes(0.5, 0.7);
    expect(loops()).toHaveLength(0);
  });

  it('the talk ends when the last guest leaves, the rain goes on', () => {
    const audio = ready();
    audio.handleEvents([], { ...SHOP, guests: 0 });
    pass(1);
    expect(loops()).toHaveLength(1);
  });
});

describe('cups on tables', () => {
  /** A cup lasts 0.35 s; no other instrument does. */
  const cups = (): number => ctx.sources.filter((s) => Math.abs(s.buffer.duration - 0.35) < 0.001).length;
  const heard = (shop: ShopNow, seconds = 120): number => {
    ready(shop);
    pass(seconds);
    return cups();
  };

  it('come every 1.2 to 8.2 s times (1.4 - how full the shop is)', () => {
    // 16 guests: every 0.5 to 3.3 s. One guest: every 1.6 to 11 s.
    const full = heard({ ...SHOP, guests: 16 });
    expect(full).toBeGreaterThan(120 / 3.6);
    expect(full).toBeLessThan(120 / 0.48);
    const one = heard({ ...SHOP, guests: 1 });
    expect(one).toBeGreaterThan(120 / 11.3);
    expect(one).toBeLessThan(120 / 1.6);
  });

  it('come with the music slider at 0 too', () => {
    const audio = createAudio({ music: 0, sfx: 0.8 });
    audio.unlock();
    audio.handleEvents([], SHOP);
    pass(60);
    expect(cups()).toBeGreaterThan(5);
  });

  it('do not come without guests, on a pause, in a skip or with the slider at 0', () => {
    expect(heard({ ...SHOP, guests: 0 })).toBe(0);
    expect(heard({ ...SHOP, paused: true })).toBe(0);
    expect(heard({ ...SHOP, skipping: true })).toBe(0);
    const audio = ready();
    audio.setVolumes(0.5, 0);
    pass(60);
    expect(cups()).toBe(0);
  });
});
