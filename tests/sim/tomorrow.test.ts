import { describe, expect, it } from 'vitest';
import { weekUnlockDay } from '../../src/sim/data/week';
import { dispatch } from '../../src/sim/index';
import { tomorrowUnlocks } from '../../src/sim/progression';
import { createNewGame } from '../../src/sim/state';
import type { GameState, Unlocks } from '../../src/sim/types';
import { todayPlan, tomorrowPlan } from '../../src/sim/week';
import { playDay } from '../integration/helpers';

// #213: what the evening's report says about the next day is what the next morning brings.

const NONE: Unlocks = { menu: [], upgrades: [], tools: [] };

/** Starts the next day; returns what its week_unlocks event announced, or null. */
function morning(state: GameState): Unlocks | null {
  state.events = [];
  expect(dispatch(state, { type: 'next_day' })).toBe(true);
  const event = state.events.find((e) => e.type === 'week_unlocks');
  state.events = [];
  return event?.type === 'week_unlocks' ? event.unlocks : null;
}

describe('tomorrowUnlocks', () => {
  it('day 1 lists Cappuccino, Máy xay hạt and Máy làm đá', () => {
    expect(tomorrowUnlocks(createNewGame('Quán', 'normal', 1))).toEqual({ menu: ['cappuccino'], upgrades: [], tools: ['grinder', 'ice_maker'] });
  });

  it('leaves out what the shop level opened already', () => {
    const s = createNewGame('Quán', 'normal', 1);
    s.shopLevel = 2;
    expect(tomorrowUnlocks(s)).toEqual({ menu: [], upgrades: [], tools: ['ice_maker'] });
    s.day = 3;
    s.shopLevel = 4;
    // Day 4 opens Mocha, paintings, lights and Máy rửa ly; level 4 has the first three.
    expect(tomorrowUnlocks(s)).toEqual({ menu: [], upgrades: [], tools: ['dishwasher'] });
  });

  it('is empty on day 7, from week 2, without a week and in Chơi tự do', () => {
    const s = createNewGame('Quán', 'normal', 1);
    s.day = 7;
    expect(tomorrowUnlocks(s)).toEqual(NONE);
    Object.assign(s.week!, { index: 2, startedDay: 8 });
    s.day = 8;
    expect(tomorrowUnlocks(s)).toEqual(NONE);
    delete s.week;
    s.day = 1;
    expect(tomorrowUnlocks(s)).toEqual(NONE);
    expect(tomorrowUnlocks(createNewGame('Quán', 'normal', 1, { sandbox: true }))).toEqual(NONE);
  });
});

describe('tomorrowPlan', () => {
  it('without a week plan there is none', () => {
    const s = createNewGame('Quán', 'normal', 1);
    delete s.week;
    expect(tomorrowPlan(s)).toBeNull();
  });
});

describe('each evening matches the next morning', () => {
  it.each([1, 7, 42])('seed %i, over two weeks, with no draw from the game RNG', (seed) => {
    const s = createNewGame('Quán', 'normal', seed);
    for (let day = 1; day <= 14; day++) {
      playDay(s, { play: false });
      const rng = s.rngState;
      const unlocks = tomorrowUnlocks(s);
      const plan = tomorrowPlan(s);
      expect(s.rngState, `day ${day}`).toBe(rng);
      expect(s.shopLevel).toBe(1);
      const opened = morning(s);
      expect(unlocks, `day ${day}`).toEqual(opened ?? NONE);
      if (day < 7) expect(opened).toEqual(weekUnlockDay(day + 1)!.unlocks);
      expect(plan, `day ${day}`).not.toBeNull();
      expect(plan).toEqual(todayPlan(s));
      expect(s.weather).toBe(plan!.weather);
    }
    expect(s.week!.index).toBe(3);
  });
});
