import { describe, expect, it } from 'vitest';
import { soundForEvent, soundsForEvents } from '../../src/audio';
import { loudness, minGap } from '../../src/audio/cues';
import type { GameEvent } from '../../src/sim/types';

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
    expect(soundForEvent({ type: 'cash', amount: 1, pos: { x: 0, z: 0 } })).toBe('cash');
    expect(soundForEvent({ type: 'dayEnded', day: 1 })).toBe('close');
    expect(soundForEvent({ type: 'week_unlocks', day: 2, unlocks: NO_UNLOCKS })).toBeNull();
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
  it('the sounds of every guest get rarer up to 16 guests', () => {
    expect([0, 8, 16, 40].map((n) => minGap('doorbell', n))).toEqual([1.4, expect.closeTo(2.24), expect.closeTo(3.08), expect.closeTo(3.08)]);
    expect(minGap('brew', 16)).toBeCloseTo(5.12);
    expect(minGap('cash', 16)).toBeCloseTo(1.62);
  });

  it('and 30% softer', () => {
    expect([0, 8, 16, 40].map((n) => loudness('cash', n))).toEqual([1, 0.85, 0.7, 0.7]);
  });

  it('the rare sounds do not change', () => {
    expect([minGap('levelup', 0), minGap('levelup', 16)]).toEqual([2, 2]);
    expect(loudness('close', 16)).toBe(1);
  });
});
