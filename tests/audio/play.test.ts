import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { skipState } from '../../scripts/lib/saves.mjs';
import { createAudio, type Audio } from '../../src/audio';
import { shopNow } from '../../src/game';
import * as sim from '../../src/sim/index';
import * as orders from '../../src/sim/orders';
import { skipFrame } from '../../src/sim/skip';
import * as stateMod from '../../src/sim/state';
import type { GameEvent, GameState } from '../../src/sim/types';
import { gameFrame } from '../../src/ui/core/startup';

/** #276: how often a sound may come, the skip to the end of the day, and the first tap. */

const param = (): Record<string, unknown> => ({ value: 0, setValueAtTime: vi.fn(), setTargetAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() });
let ctx: FakeContext;

class FakeContext {
  state: AudioContextState = 'running';
  currentTime = 0;
  sampleRate = 8000;
  destination = {};
  starts: number[] = [];
  /** Settles resume(), which a browser does some time after the gesture. */
  resumed: () => void = () => undefined;
  constructor() {
    ctx = this;
  }
  node = (): Record<string, unknown> => ({
    ...Object.fromEntries(['gain', 'frequency', 'Q', 'pan', 'playbackRate', 'threshold', 'knee', 'ratio', 'attack', 'release'].map((k) => [k, param()])),
    connect: (n: unknown) => n,
    start: (at: number) => void this.starts.push(at),
    stop: vi.fn(),
  });
  createGain = this.node;
  createOscillator = this.node;
  createBufferSource = this.node;
  createBiquadFilter = this.node;
  createStereoPanner = this.node;
  createDynamicsCompressor = this.node;
  createBuffer = (_c: number, n: number): unknown => {
    const data = new Float32Array(n);
    return { getChannelData: () => data };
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

/** Start times of `name` alone, from 0. */
function notesOf(name: Parameters<Audio['play']>[0]): number[] {
  ready().play(name);
  return ctx.starts;
}

const DOOR: GameEvent[] = [{ type: 'doorbell', customerId: 1 }];

describe('gaps in real seconds', () => {
  /** Shortest and longest time between two door sounds when a guest comes in every 0.1 s. */
  function doorGaps(guests: number): [number, number] {
    const audio = ready();
    const times: number[] = [];
    for (let i = 0; i < 200; i++) {
      ctx.currentTime = i / 10;
      const before = ctx.starts.length;
      audio.handleEvents(DOOR, { guests, skipping: false });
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
