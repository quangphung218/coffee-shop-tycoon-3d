import { describe, expect, it } from 'vitest';
import { soundForEvent, soundsForEvents } from '../../src/audio';
import { loudness, minGap, type SoundName } from '../../src/audio/cues';
import { INSTRUMENTS, makeInstrument } from '../../src/audio/instruments';
import { createSounds } from '../../src/audio/sounds';
import { dispatch, step } from '../../src/sim/index';
import { createNewGame } from '../../src/sim/state';
import type { GameEvent, Review } from '../../src/sim/types';

const NO_UNLOCKS = { menu: [], upgrades: [], tools: [] };
const spend = (kind: 'restock' | 'upgrade' | 'campaign'): GameEvent => ({ type: 'spend', kind, label: 'x', amount: 100, moneyLeft: 0 });

describe('soundForEvent', () => {
  it('plays the level-up arpeggio on level_up', () => {
    expect(soundForEvent({ type: 'level_up', level: 2, unlocks: NO_UNLOCKS })).toBe('levelup');
  });

  it('plays the upgrade bell only for an upgrade spend', () => {
    expect(soundForEvent(spend('upgrade'))).toBe('upgrade');
    expect(soundForEvent(spend('restock'))).toBeNull();
    expect(soundForEvent(spend('campaign'))).toBeNull();
  });

  it('keeps the earlier mappings', () => {
    expect(soundForEvent({ type: 'doorbell', customerId: 1 })).toBe('doorbell');
    expect(soundForEvent({ type: 'cash', amount: 1, pos: { x: 0, z: 0 } })).toBe('coin');
    expect(soundForEvent({ type: 'brew', staffId: null, itemId: 'latte' })).toBe('steam');
    expect(soundForEvent({ type: 'dayEnded', day: 1 })).toBe('close');
    expect(soundForEvent({ type: 'week_unlocks', day: 2, unlocks: NO_UNLOCKS })).toBeNull();
  });
});

describe('the sounds of #276', () => {
  it('a drink served is a cup, five stars a good review, a gift or a milestone a gift', () => {
    expect(soundForEvent({ type: 'served', customerId: 1, itemId: 'latte' })).toBe('cup');
    const review = (stars: number): GameEvent => ({ type: 'review', review: { stars } as Review });
    expect([5, 4, 1].map((n) => soundForEvent(review(n)))).toEqual(['good', null, null]);
    expect(soundForEvent({ type: 'named_guest_gift', customerId: 1, guestId: 'suong', stage: 1 })).toBe('gift');
    expect(soundForEvent({ type: 'regular_milestone', regularId: 'chi_hoa', milestone: 1, visits: 5, tickets: 1 })).toBe('gift');
  });

  it('a notice is heard unless it is only information', () => {
    const notice = (level: 'info' | 'success' | 'warning'): GameEvent => ({ type: 'notify', level, key: 'day.ended', text: '' });
    expect(soundForEvent(notice('info'))).toBeNull();
    expect(soundForEvent(notice('success'))).toBe('notify');
    expect(soundForEvent({ type: 'low_stock', ingredientId: 'milk' })).toBe('notify');
  });

  it('the shop opens once a day in a played day, though the phase comes back after each rush', () => {
    const state = createNewGame('Quán', 'normal', 7);
    const heard: SoundName[] = [];
    let openings = 0;
    for (let day = 1; day <= 2; day++) {
      if (day > 1) dispatch(state, { type: 'next_day' });
      dispatch(state, { type: 'start_day' });
      while (state.phase !== 'report') {
        step(state, 1);
        openings += state.events.filter((e) => e.type === 'phase' && e.phase === 'opening').length;
        heard.push(...soundsForEvents(state.events));
        state.events = [];
      }
    }
    expect(openings).toBeGreaterThan(2);
    expect(heard.filter((n) => n === 'open')).toHaveLength(2);
    expect(heard.filter((n) => n === 'close' || n === 'levelup')).toHaveLength(2);
  });
});

describe('the notes (#276)', () => {
  /** Notes of `name` played `times` times, one second apart. */
  function semitones(name: SoundName, times: number, apart = 1): number[] {
    const notes: number[] = [];
    const sounds = createSounds();
    for (let i = 0; i < times; i++) sounds[name]((_id, _at, n) => void notes.push(n), i * apart, 0);
    return notes;
  }

  it('the door never plays the same note two times in a row', () => {
    const notes = semitones('doorbell', 200);
    expect(new Set(notes)).toEqual(new Set([-5, -3, -1, 2]));
    expect(notes.some((n, i) => n === notes[i - 1])).toBe(false);
  });

  it('coins climb while they follow each other, and start again after 4 s', () => {
    expect(semitones('coin', 6)).toEqual([-5, -3, -1, 2, 4, -5]);
    expect(semitones('coin', 3, 5)).toEqual([-5, -5, -5]);
  });

  it('five stars play the notes of the shop, an angry guest falls from E flat to C', () => {
    // From C5 (72): G4 A4 C5, then Eb4 C4.
    expect(semitones('good', 1)).toEqual([-5, -3, 0]);
    expect(semitones('angry', 1)).toEqual([-9, -12]);
  });

  it('every instrument stays under its level, starts and ends in silence', () => {
    for (const id of INSTRUMENTS) {
      let out = new Float32Array(0);
      const ctx = { createBuffer: (_c: number, n: number) => ({ getChannelData: () => (out = out.length ? out : new Float32Array(n)) }) };
      makeInstrument(ctx as unknown as BaseAudioContext, id);
      const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(peak, id).toBeGreaterThan(0.69);
      expect(peak, id).toBeLessThan(0.81);
      // A loop never ends.
      if (id !== 'talk' && id !== 'rain') expect([Math.abs(out[0]!), Math.abs(out.at(-1)!)], id).toEqual([expect.closeTo(0, 2), expect.closeTo(0, 2)]);
    }
  });
});

describe('a loop (#276)', () => {
  it.each(['talk', 'rain'] as const)('%s has no click at its seam and is as loud there as elsewhere', (id) => {
    let out = new Float32Array(0);
    makeInstrument({ createBuffer: (_c: number, n: number) => ({ getChannelData: () => (out = out.length ? out : new Float32Array(n)) }) } as unknown as BaseAudioContext, id);
    const n = out.length;
    const at = (i: number): number => out[(i + n) % n]!;
    /** How far sample `i` is from where the two before it were going. */
    const bend = (i: number): number => Math.abs(at(i) - 2 * at(i - 1) + at(i - 2));
    const near = Array.from({ length: 400 }, (_, i) => i - 200).filter((i) => i !== 0 && i !== 1);
    const usual = near.reduce((sum, i) => sum + bend(i), 0) / near.length;
    // The first sample after the end goes on from the last ones.
    expect(Math.max(bend(0), bend(1))).toBeLessThan(5 * usual);
    const loud = (from: number, to: number): number => Math.sqrt(Array.from({ length: to - from }, (_, i) => at(from + i) ** 2).reduce((a, b) => a + b, 0) / (to - from));
    const seam = loud(0, 6000) / loud(6000, n);
    expect(seam).toBeGreaterThan(0.5);
    expect(seam).toBeLessThan(2);
  });
});

describe('soundsForEvents', () => {
  it('lets a level-up replace the close sound in the same frame', () => {
    expect(soundsForEvents([{ type: 'dayEnded', day: 1 }, { type: 'level_up', level: 2, unlocks: NO_UNLOCKS }])).toEqual(['levelup']);
  });

  it('keeps the close sound without a level-up', () => {
    expect(soundsForEvents([{ type: 'dayEnded', day: 1 }, spend('upgrade')])).toEqual(['close', 'upgrade']);
  });
});

describe('the notices of the end of a day (#276)', () => {
  const notice = (level: 'info' | 'success', key: 'day.ended' | 'week.reward'): GameEvent => ({ type: 'notify', level, key, text: '' });

  it('do not play with the close sound', () => {
    expect(soundsForEvents([notice('info', 'day.ended'), { type: 'dayEnded', day: 1 }])).toEqual(['close']);
    expect(soundsForEvents([notice('success', 'week.reward'), { type: 'dayEnded', day: 7 }])).toEqual(['close']);
  });

  it('nor with a level-up', () => {
    expect(soundsForEvents([{ type: 'level_up', level: 2, unlocks: NO_UNLOCKS }, notice('success', 'week.reward'), { type: 'dayEnded', day: 7 }])).toEqual(['levelup']);
  });
});

describe('a skip to the end of the day (#276)', () => {
  const guests: GameEvent[] = [
    { type: 'doorbell', customerId: 1 },
    { type: 'brew', staffId: null, itemId: 'latte' },
    { type: 'cash', amount: 1, pos: { x: 0, z: 0 } },
    { type: 'angry', customerId: 2 },
    { type: 'low_stock', ingredientId: 'milk' },
  ];
  const end: GameEvent = { type: 'dayEnded', day: 1 };

  it('plays no sound of the guests', () => {
    expect(soundsForEvents(guests, true)).toEqual([]);
    expect(soundsForEvents([...guests, end], true)).toEqual(['close']);
  });

  it('a level-up plays with the close sound, not in its place', () => {
    expect(soundsForEvents([...guests, { type: 'level_up', level: 2, unlocks: NO_UNLOCKS }, end], true)).toEqual(['levelup', 'close']);
  });
});

describe('gap and loudness by the number of guests (#276)', () => {
  /** [gap in an empty shop, gap at 16 guests, loudness at 16 guests]. The cup and the coin are rarer than in #276, so that no measured seed is over 2.2 sounds a second. */
  const TABLE: Record<SoundName, [number, number, number]> = {
    doorbell: [1.4, 3.08, 0.7],
    steam: [3.2, 5.12, 0.7],
    cup: [1.3, 2.6, 0.7],
    coin: [1.3, 2.21, 0.7],
    good: [9, 9, 1],
    angry: [2.5, 2.5, 1],
    notify: [3, 3, 1],
    open: [2, 2, 1],
    close: [2, 2, 1],
    gift: [2, 2, 1],
    levelup: [2, 2, 1],
    upgrade: [0.25, 0.25, 1],
    week: [2, 2, 1],
  };
  for (const [name, [empty, full, soft]] of Object.entries(TABLE) as [SoundName, [number, number, number]][]) {
    it(`${name}: ${empty} s to ${full} s, loudness 1 to ${soft}`, () => {
      expect([minGap(name, 0), minGap(name, 16), loudness(name, 0), loudness(name, 16)]).toEqual([empty, full, 1, soft].map((n) => expect.closeTo(n, 5)));
    });
  }

  it('grows step by step, and no more past 16 guests', () => {
    expect([8, 40].map((n) => minGap('doorbell', n))).toEqual([expect.closeTo(2.24), expect.closeTo(3.08)]);
    expect([8, 40].map((n) => loudness('coin', n))).toEqual([0.85, 0.7]);
  });
});
