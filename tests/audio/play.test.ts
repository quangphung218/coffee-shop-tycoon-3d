import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { skipState } from '../../scripts/lib/saves.mjs';
import { createAudio, type Audio, type ShopNow } from '../../src/audio';
import { barSeconds } from '../../src/audio/music';
import { shopNow } from '../../src/game';
import * as sim from '../../src/sim/index';
import * as orders from '../../src/sim/orders';
import { skipFrame } from '../../src/sim/skip';
import * as stateMod from '../../src/sim/state';
import type { Customer, CustomerState, GameEvent, GameState } from '../../src/sim/types';
import { gameFrame } from '../../src/ui/core/startup';

/** #276: how often a sound may come, the skip to the end of the day, and the first tap. */

interface FakeParam {
  value: number;
  setTargetAtTime: ReturnType<typeof vi.fn>;
}
const param = (): FakeParam & Record<string, unknown> => ({ value: 0, setValueAtTime: vi.fn(), setTargetAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() });
let ctx: FakeContext;

class FakeContext {
  state: AudioContextState = 'running';
  currentTime = 0;
  sampleRate = 8000;
  destination = {};
  starts: number[] = [];
  /** Length of the buffer of each source that started, s: it tells the instrument. */
  lengths: number[] = [];
  gains: { gain: FakeParam }[] = [];
  /** Every source that started. */
  sources: unknown[] = [];
  /** Where each node is connected to. */
  edges = new Map<unknown, unknown[]>();
  /** Nodes that go straight to the speaker. */
  toSpeaker: unknown[] = [];
  limiter: unknown = null;
  /** Settles resume(), which a browser does some time after the gesture. */
  resumed: () => void = () => undefined;
  constructor() {
    ctx = this;
  }
  node = (): Record<string, unknown> => {
    const node: Record<string, unknown> = {
      ...Object.fromEntries(['gain', 'frequency', 'Q', 'pan', 'playbackRate', 'threshold', 'knee', 'ratio', 'attack', 'release'].map((k) => [k, param()])),
      connect: (n: unknown) => {
        if (n === this.destination) this.toSpeaker.push(node);
        this.edges.set(node, [...(this.edges.get(node) ?? []), n]);
        return n;
      },
      start: (at: number) => {
        this.sources.push(node);
        this.starts.push(at);
        this.lengths.push((node.buffer as { duration?: number } | undefined)?.duration ?? 0);
      },
      stop: vi.fn(),
    };
    return node;
  };
  createGain = (): Record<string, unknown> => {
    const node = this.node();
    this.gains.push(node as unknown as { gain: FakeParam });
    return node;
  };
  createOscillator = this.node;
  createBufferSource = this.node;
  createBiquadFilter = this.node;
  createStereoPanner = this.node;
  createDynamicsCompressor = (): unknown => (this.limiter = this.node());
  createBuffer = (_c: number, n: number, rate: number): unknown => {
    const data = new Float32Array(n);
    return { getChannelData: () => data, duration: n / rate };
  };
  resume = (): Promise<void> =>
    new Promise((done) => {
      this.resumed = () => {
        this.state = 'running';
        done();
      };
    });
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

/** Unlocked, with no music: every start is a sound. */
function ready(): Audio {
  const audio = createAudio({ music: 0.5, sfx: 0.5 });
  audio.unlock();
  return audio;
}

/** The nodes between `from` and the speaker, in order. */
function route(from: unknown): unknown[] {
  const nodes: unknown[] = [];
  for (let n = ctx.edges.get(from)?.[0]; n && n !== ctx.destination; n = ctx.edges.get(n)?.[0]) nodes.push(n);
  return nodes;
}

/** The node that each slider moves, found by moving it. */
function buses(audio: Audio): { music: unknown; sfx: unknown } {
  const moved = (music: number, sfx: number): unknown[] => {
    const before = ctx.gains.map((g) => g.gain.setTargetAtTime.mock.calls.length);
    audio.setVolumes(music, sfx);
    return ctx.gains.filter((g, i) => g.gain.setTargetAtTime.mock.calls.slice(before[i]).some(([to]) => to === 0));
  };
  const [music] = moved(0, 0.5);
  const [sfx] = moved(0.5, 0);
  audio.setVolumes(0.5, 0.5);
  return { music, sfx };
}

/** Start times of `name` alone, from 0. */
function notesOf(name: Parameters<Audio['play']>[0]): number[] {
  ready().play(name);
  return ctx.starts;
}

/** An empty shop on a dry morning. */
const SHOP: ShopNow = { guests: 0, skipping: false, phase: 'opening', minute: 480, rain: false, paused: false };
const DOOR: GameEvent[] = [{ type: 'doorbell', customerId: 1 }];

describe('the mix', () => {
  it('reaches the speaker through the limiter only', () => {
    const audio = ready();
    audio.setMusic(true);
    audio.play('levelup');
    expect(ctx.limiter).not.toBeNull();
    expect(ctx.toSpeaker).toEqual([ctx.limiter]);
  });

  it('the music goes through the node that steps back, then its slider; the sounds through theirs', () => {
    const audio = ready();
    const { music, sfx } = buses(audio);
    expect(music).toBeDefined();
    expect(sfx).toBeDefined();
    audio.play('close');
    const duck = ctx.gains.find((g) => g.gain.setTargetAtTime.mock.calls.some(([to]) => to === 0.25));
    const sounds = ctx.sources.splice(0);
    expect(sounds.length).toBeGreaterThan(0);
    for (const s of sounds) expect(route(s).slice(-2)).toEqual([sfx, ctx.limiter]);
    for (const s of sounds) expect(route(s)).not.toContain(music);
    audio.setMusic(true);
    expect(ctx.sources.length).toBeGreaterThan(0);
    for (const s of ctx.sources) expect(route(s).slice(-3)).toEqual([duck, music, ctx.limiter]);
  });

  it('has the levels and the limiter of #276', () => {
    const audio = ready();
    const { music, sfx } = buses(audio) as Record<'music' | 'sfx', { gain: FakeParam }>;
    audio.setVolumes(1, 1);
    expect([music, sfx].map((b) => b.gain.setTargetAtTime.mock.lastCall?.[0])).toEqual([0.4, 0.6]);
    const { threshold, knee, ratio, attack, release } = ctx.limiter as Record<string, FakeParam>;
    expect([threshold, knee, ratio, attack, release].map((p) => p!.value)).toEqual([-10, 6, 12, 0.003, 0.2]);
  });

  it('a sound of the guests is 30% softer in a full shop', () => {
    /** The product of the gains that a door sound passes before its slider. */
    const level = (guests: number): number => {
      const audio = ready();
      const { sfx } = buses(audio);
      audio.handleEvents(DOOR, { ...SHOP, guests });
      const nodes = route(ctx.sources[0]);
      return nodes.slice(0, nodes.indexOf(sfx)).reduce<number>((all, n) => all * ((n as { gain: FakeParam }).gain.value || 1), 1);
    };
    expect(level(0)).toBeCloseTo(0.2);
    expect(level(16)).toBeCloseTo(0.14);
  });
});

describe('the room and the piano as they are played', () => {
  type Source = { loop?: boolean; playbackRate: FakeParam; stop: ReturnType<typeof vi.fn> };
  type Filter = { type: string; frequency: FakeParam };
  const gainOf = (s: unknown): FakeParam => (route(s)[0] as { gain: FakeParam }).gain;
  /** The loops of a shop with every instrument made: the talk near, the talk far, the rain. */
  function loops(audio: Audio, shop: ShopNow): Source[] {
    vi.advanceTimersByTime(3000);
    audio.handleEvents([], shop);
    return (ctx.sources as Source[]).filter((s) => s.loop);
  }
  const WET: ShopNow = { ...SHOP, guests: 16, rain: true };

  it('a full shop in the rain: each loop goes to its level, the talk in 0.8 s and the rain in 1 s', () => {
    const audio = ready();
    const all = loops(audio, WET);
    expect(all.map((s) => gainOf(s).setTargetAtTime.mock.calls)).toEqual([
      [[expect.closeTo(0.27), 0, 0.8]],
      [[expect.closeTo(0.2), 0, 0.8]],
      [[0.2, 0, 1]],
    ]);
    // The number of guests moves the talk, not the rain; then all go down.
    audio.handleEvents([], { ...WET, guests: 4 });
    expect(all.map((s) => gainOf(s).setTargetAtTime.mock.lastCall![0])).toEqual([expect.closeTo(0.27 * Math.pow(0.25, 0.7)), 0, 0.2]);
    audio.handleEvents([], { ...WET, paused: true });
    expect(all.map((s) => gainOf(s).setTargetAtTime.mock.lastCall![0])).toEqual([0, 0, 0]);
  });

  it('the talk has nothing under 220 Hz and gets brighter with the guests, up to 4600 Hz; the rain goes straight to the slider', () => {
    const audio = ready();
    const { sfx } = buses(audio);
    const [near, far, rain] = loops(audio, WET).map(route) as [unknown[], unknown[], unknown[]];
    expect(near).toHaveLength(5);
    const [, floor, top] = near as [unknown, Filter, Filter];
    expect([floor.type, floor.frequency.value]).toEqual(['highpass', 220]);
    expect([top.type, top.frequency.value]).toEqual(['lowpass', 1400]);
    expect(near.slice(1)).toEqual([floor, top, sfx, ctx.limiter]);
    expect(far.slice(1)).toEqual(near.slice(1));
    expect(rain.slice(1)).toEqual([sfx, ctx.limiter]);
    expect(top.frequency.setTargetAtTime.mock.calls).toEqual([[4600, 0, 0.5]]);
    // Only when it changes, not each frame.
    audio.handleEvents([], WET);
    expect(top.frequency.setTargetAtTime).toHaveBeenCalledTimes(1);
    audio.handleEvents([], { ...WET, guests: 8 });
    expect(top.frequency.setTargetAtTime.mock.lastCall).toEqual([3000, 0, 0.5]);
  });

  it('a cup on a table is soft: 0.05 to 0.11, straight to the slider', () => {
    const audio = ready();
    const { sfx } = buses(audio);
    audio.handleEvents([], { ...SHOP, guests: 16 });
    for (let i = 0; i < 400; i++) {
      ctx.currentTime += 0.25;
      vi.advanceTimersByTime(250);
    }
    const levels = ctx.sources.filter((s, i) => !(s as Source).loop && Math.abs(ctx.lengths[i]! - 0.35) < 0.001).map((s) => (expect(route(s)).toContain(sfx), gainOf(s).value));
    expect(levels.length).toBeGreaterThan(20);
    expect(Math.min(...levels)).toBeGreaterThanOrEqual(0.05);
    expect(Math.max(...levels)).toBeLessThanOrEqual(0.11);
    expect(Math.max(...levels) - Math.min(...levels)).toBeGreaterThan(0.02);
  });

  it('the menu starts with C3: the C5 of the piano at a quarter of its speed, stopped after 2.4 beats; notes from C4 ring out', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const audio = ready();
    ctx.sources.length = ctx.starts.length = 0;
    audio.setMusic(true);
    vi.restoreAllMocks();
    // The first bar: C3 B3 E4 G4, and the tune.
    const at = ctx.starts[0]!;
    const bar = (ctx.sources as Source[]).map((s, i) => ({ s, start: ctx.starts[i]!, midi: 72 + 12 * Math.log2(s.playbackRate.value) })).filter((n) => n.start < at + 4 * (60 / 66) - 0.01);
    const lowest = bar.reduce((a, b) => (b.midi < a.midi ? b : a));
    expect(lowest.s.playbackRate.value).toBe(0.25);
    expect(bar.map((n) => Math.round(n.midi))).toEqual(expect.arrayContaining([48, 59, 64, 67]));
    for (const { s, start, midi } of bar) {
      if (midi > 59.5) expect(s.stop, `${midi}`).not.toHaveBeenCalled();
      else expect(s.stop.mock.calls, `${midi}`).toEqual([[expect.closeTo(start + 2.4 * (60 / 66))]]);
    }
    audio.dispose();
  });
});

describe('the shop that main.ts tells the audio of', () => {
  it('counts the guests inside, not those who come or go', () => {
    const count = (state: CustomerState): number => shopNow({ ...stateMod.createNewGame('Quán', 'normal', 7), customers: [{ state } as Customer] }, false).guests;
    const states: Record<CustomerState, number> = { entering: 0, queueing: 1, ordering: 1, waiting: 1, drinking: 1, paying: 1, leaving: 0, angry_leave: 0 };
    expect(Object.fromEntries(Object.keys(states).map((s) => [s, count(s as CustomerState)]))).toEqual(states);
  });

  it('has the hour, the phase, the rain and the pause of the state', () => {
    const state = { ...stateMod.createNewGame('Quán', 'normal', 7), minute: 700, phase: 'peak', weather: 'rainy', paused: true } as GameState;
    expect(shopNow(state, false)).toEqual({ guests: 0, skipping: false, phase: 'peak', minute: 700, rain: true, paused: true });
    expect(shopNow({ ...state, weather: 'hot', paused: false }, true)).toMatchObject({ rain: false, paused: false, skipping: true });
  });
});

describe('the music follows the shop', () => {
  /** Plays `seconds` of real time in the ticks of the music's timer. */
  function pass(seconds: number): void {
    for (let i = 0; i < seconds * 4; i++) {
      ctx.currentTime += 0.25;
      vi.advanceTimersByTime(250);
    }
  }
  /** The brush of the rush lasts 0.12 s; no other instrument does. */
  const brushes = (): number[] => ctx.starts.filter((_, i) => Math.abs(ctx.lengths[i]! - 0.12) < 0.001);

  it('changes at most one bar and 1 s after the shop does, whenever that is', () => {
    for (let late = 0; late < 16; late++) {
      const audio = ready();
      audio.setMusic(true);
      audio.handleEvents([], SHOP);
      pass(10 + late / 4);
      expect(brushes()).toEqual([]);
      const at = ctx.currentTime;
      audio.handleEvents([], { ...SHOP, phase: 'peak', minute: 660 });
      pass(8);
      // The brush starts on the second of the four beats of a bar.
      const bar = Math.min(...brushes()) - barSeconds('rush') / 4;
      expect(bar - at).toBeLessThanOrEqual(barSeconds('morning') + 1.01);
      expect(bar).toBeGreaterThan(at);
      audio.dispose();
    }
  });

  it('writes nothing while its slider is at 0, and starts within a tick when it goes up', () => {
    const audio = ready();
    audio.setVolumes(0, 0.5);
    audio.setMusic(true);
    pass(10);
    expect(ctx.starts).toEqual([]);
    audio.setVolumes(0.5, 0.5);
    const at = ctx.currentTime;
    pass(0.25);
    expect(Math.min(...ctx.starts) - at).toBeLessThan(0.4);
  });
});

describe('gaps in real seconds', () => {
  /** Shortest and longest time between two door sounds when a guest comes in every 0.1 s. */
  function doorGaps(guests: number): [number, number] {
    const audio = ready();
    const times: number[] = [];
    for (let i = 0; i < 200; i++) {
      ctx.currentTime = i / 10;
      const before = ctx.starts.length;
      audio.handleEvents(DOOR, { ...SHOP, guests });
      if (ctx.starts.length > before) times.push(ctx.currentTime);
    }
    const gaps = times.slice(1).map((t, i) => t - times[i]!);
    return [Math.min(...gaps), Math.max(...gaps)];
  }

  it('the door sounds at most every 1.4 s in an empty shop and 3.1 s in a full one', () => {
    const [empty, emptyMost] = doorGaps(0);
    expect(empty).toBeCloseTo(1.4);
    expect(emptyMost).toBeLessThan(1.51);
    const [full, fullMost] = doorGaps(16);
    expect(full).toBeCloseTo(3.1);
    expect(fullMost).toBeLessThan(3.21);
  });

  it('a sound that the slider mutes does not count as played', () => {
    const audio = ready();
    audio.setVolumes(0.5, 0);
    audio.play('close');
    expect(ctx.starts).toEqual([]);
    audio.setVolumes(0.5, 0.5);
    audio.play('close');
    expect(ctx.starts.length).toBeGreaterThan(0);
  });
});

describe('a skip to the end of the day, through the frame of main.ts', () => {
  const mods = { stateMod, sim, orders };

  /** Skips from noon to the report; returns what the audio played and the guests it was told of. */
  function skip(state: GameState): { starts: number[]; frames: number; guests: number[]; levelUp: boolean } {
    const audio = ready();
    const guests: number[] = [];
    let frames = 0;
    let levelUp = false;
    let skipping = true;
    const game = {
      get skipping() {
        return skipping;
      },
      // One step() of the skip each frame.
      skipFrame: () => void (skipping = !skipFrame(state, () => 0, 0)),
      update: () => undefined,
      handleEvents: () => undefined,
    };
    while (skipping) {
      frames += 1;
      ctx.currentTime += 1 / 60;
      gameFrame<GameEvent>({
        state,
        game,
        step: () => undefined,
        drawWorld: () => {
          throw new Error('a skip draws no world');
        },
        handlers: [
          (events, now) => {
            levelUp ||= events.some((e) => e.type === 'level_up');
            const shop = shopNow(state, now);
            guests.push(shop.guests);
            audio.handleEvents(events, shop);
          },
        ],
      });
    }
    return { starts: ctx.starts, frames, guests, levelUp };
  }

  it('plays the close sound, one time, and nothing of the guests', () => {
    const state = skipState(mods);
    state.xp = 0;
    const r = skip(state);
    expect(state.phase).toBe('report');
    expect(r.levelUp).toBe(false);
    expect(r.frames).toBeGreaterThan(60);
    // The number of guests follows the day, although nothing is drawn.
    expect(new Set(r.guests).size).toBeGreaterThan(3);
    expect(r.starts).toHaveLength(notesOf('close').length);
  });

  it('with a level-up: the level-up, then the close sound after it', () => {
    const state = skipState(mods);
    state.xp += 1_000_000;
    const r = skip(state);
    expect(r.levelUp).toBe(true);
    const up = notesOf('levelup');
    const close = notesOf('close');
    expect(r.starts).toHaveLength(up.length + close.length);
    const from = Math.min(...r.starts);
    expect(Math.max(...r.starts) - from).toBeCloseTo(2.2 + Math.max(...close) - Math.min(...close));
  });
});

describe('the first tap', () => {
  it('starts a sound in less than 200 ms, before any idle work ran', () => {
    const audio = createAudio({ music: 0.5, sfx: 0.8 });
    audio.setMusic(true);
    audio.unlock();
    expect(Math.min(...ctx.starts)).toBeLessThan(0.2);
  });

  it('a sound asked for while the context still resumes plays once it runs', async () => {
    const audio = createAudio({ music: 0, sfx: 0.8 });
    audio.prepare();
    ctx.state = 'suspended';
    audio.unlock();
    audio.play('close');
    expect(ctx.starts).toEqual([]);
    vi.advanceTimersByTime(80);
    ctx.resumed();
    await vi.advanceTimersByTimeAsync(0);
    expect(ctx.starts.length).toBeGreaterThan(0);
    expect(Math.min(...ctx.starts) - ctx.currentTime).toBeLessThan(0.2);
  });

  it('but not when the browser took more than a second: the moment is over', async () => {
    const audio = createAudio({ music: 0, sfx: 0.8 });
    audio.prepare();
    ctx.state = 'suspended';
    audio.unlock();
    audio.play('close');
    vi.advanceTimersByTime(1500);
    ctx.resumed();
    await vi.advanceTimersByTimeAsync(0);
    expect(ctx.starts).toEqual([]);
  });
});

describe('the week cups', () => {
  /** A cup on the table lasts 0.35 s; no other instrument does. */
  const cups = (): number => ctx.lengths.filter((s) => Math.abs(s - 0.35) < 0.001).length;

  for (const won of [0, 1, 2, 3]) {
    it(`${won} cup(s): one group each, while the context runs`, () => {
      ready().play('week', won);
      expect(cups()).toBe(won);
      expect(ctx.starts.length).toBeGreaterThan(0);
    });

    it(`${won} cup(s): the same after the context had to resume first`, async () => {
      const audio = createAudio({ music: 0, sfx: 0.8 });
      audio.prepare();
      ctx.state = 'suspended';
      audio.unlock();
      audio.play('week', won);
      expect(ctx.starts).toEqual([]);
      ctx.resumed();
      await vi.advanceTimersByTimeAsync(0);
      expect(cups()).toBe(won);
      expect(ctx.starts.length).toBeGreaterThan(0);
    });
  }

  it('the groups come 0.75 s apart, and the last run only with three', () => {
    ready().play('week', 3);
    const at = ctx.starts.filter((_, i) => Math.abs(ctx.lengths[i]! - 0.35) < 0.001);
    expect(at.slice(1).map((t, i) => t - at[i]!)).toEqual([expect.closeTo(0.75), expect.closeTo(0.75)]);
    expect(Math.max(...ctx.starts)).toBeCloseTo(0.01 + 2.45 + 3 * 0.07);
  });

  it('opened a second time within 2 s, the summary is silent', () => {
    const audio = ready();
    audio.play('week', 2);
    const n = ctx.starts.length;
    ctx.currentTime = 1;
    audio.play('week', 2);
    expect(ctx.starts).toHaveLength(n);
  });

  it('a close sound that still waits for a level-up gives way to the cups', () => {
    const audio = ready();
    audio.handleEvents([{ type: 'level_up', level: 2, unlocks: { menu: [], upgrades: [], tools: [] } }, { type: 'dayEnded', day: 7 }], { ...SHOP, skipping: true });
    const before = ctx.gains.map((g) => g.gain.setTargetAtTime.mock.calls.length);
    ctx.currentTime = 0.5;
    audio.play('week', 1);
    const faded = ctx.gains.slice(0, before.length).filter((g, i) => g.gain.setTargetAtTime.mock.calls.slice(before[i]).some(([to]) => to === 0));
    expect(faded).toHaveLength(1);
  });
});

describe('the music steps back', () => {
  /** [level, time, time constant] steps of the music for `play`. */
  function steps(run: (audio: Audio) => void): number[][] {
    const audio = ready();
    run(audio);
    // Buses first: music, sounds, then the one that goes down.
    return ctx.gains[2]!.gain.setTargetAtTime.mock.calls as number[][];
  }

  it('to 25% for the end of the day, a level-up and the cups, then back: down in 0.08 s, up in 0.6 s', () => {
    expect(steps((a) => a.play('close'))).toEqual([[0.25, expect.closeTo(0.01), 0.08], [1, expect.closeTo(1.61), 0.6]]);
    expect(steps((a) => a.play('levelup'))).toEqual([[0.25, expect.closeTo(0.01), 0.08], [1, expect.closeTo(2.21), 0.6]]);
    expect(steps((a) => a.play('week', 3))).toEqual([[0.25, expect.closeTo(0.01), 0.08], [1, expect.closeTo(4.11), 0.6]]);
  });

  it('not for the sounds of the guests', () => {
    expect(steps((a) => (['doorbell', 'steam', 'cup', 'coin', 'good', 'open'] as const).forEach((n) => a.play(n)))).toEqual([]);
  });
});
