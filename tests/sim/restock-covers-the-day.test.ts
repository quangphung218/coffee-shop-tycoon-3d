// @long-game
import { describe, expect, it } from 'vitest';
import { MARKETING } from '../../src/sim/data/marketing';
import { dispatch } from '../../src/sim/index';
import { friendDrinks } from '../../src/sim/namedGuests';
import { createNewGame } from '../../src/sim/state';
import type { DayStats, Difficulty, GameState, MarketingId, StaffRole } from '../../src/sim/types';
import { todayPlan } from '../../src/sim/week';
import { cupsSold, playDay } from '../integration/helpers';

// #244: "Nhập gợi ý" bought too little 3 times (#195, #217, #232), each time
// because its amount missed something that brings guests today. One case per
// thing that changes the need of the day: a new factor gets one more line in CASES.

const SEEDS = [1, 7, 42, 777, 2024];
const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
const TEAM: readonly StaffRole[] = ['barista', 'server', 'cleaner'];
/** The player does one job every this many game minutes. */
const PLAY_EVERY = 10;
/** Largest share of a day's orders that may be lost to empty stock. */
const MAX_LOST_SHARE = 0.1;
/** Enough for the whole list: the cases judge the amount suggested, not the budget. */
const RICH = 20_000_000;

function hire(s: GameState, ...roles: StaffRole[]): void {
  for (const role of roles) expect(dispatch(s, { type: 'hire_staff', candidateId: s.candidates[0]!.id, role })).toBe(true);
}

/** Restocks, plays today and goes on to the next morning. */
function playOn(s: GameState, days = 1): void {
  for (let i = 0; i < days; i++) {
    dispatch(s, { type: 'apply_restock' });
    playDay(s, { playEvery: PLAY_EVERY });
    expect(dispatch(s, { type: 'next_day' })).toBe(true);
  }
}

function acceptStall(s: GameState): void {
  todayPlan(s)!.event = 'street_festival_stall';
  s.money = Math.max(s.money, RICH);
  expect(dispatch(s, { type: 'answer_event', accept: true })).toBe(true);
}

function campaign(s: GameState, id: MarketingId): void {
  s.money = Math.max(s.money, RICH);
  expect(dispatch(s, { type: 'start_campaign', campaignId: id })).toBe(true);
}

/** Plays up to the morning judged, and makes that morning's change. */
const CASES: Readonly<Record<string, (s: GameState) => void>> = {
  'day 1, one barista': (s) => hire(s, 'barista'),
  'day 1, team of 3': (s) => hire(s, ...TEAM),
  'day 2, nothing new, alone': (s) => playOn(s),
  'day 2, nothing new, barista from day 1': (s) => {
    hire(s, 'barista');
    playOn(s);
  },
  'day 2, barista hired this morning (#232)': (s) => {
    playOn(s);
    hire(s, 'barista');
  },
  'day 2, server hired this morning': (s) => {
    playOn(s);
    hire(s, 'server');
  },
  'day 2, team of 3 hired this morning': (s) => {
    playOn(s);
    hire(s, ...TEAM);
  },
  'day 3, server hired next to the barista': (s) => {
    hire(s, 'barista');
    playOn(s, 2);
    hire(s, 'server');
  },
  'day 3, second barista this morning': (s) => {
    hire(s, 'barista');
    playOn(s, 2);
    hire(s, 'barista');
  },
  'day 4, server hired': (s) => {
    hire(s, 'barista');
    playOn(s, 3);
    hire(s, 'server');
  },
  'day 5, stall accepted, team of 3 (#217)': (s) => {
    hire(s, ...TEAM);
    playOn(s, 4);
    acceptStall(s);
  },
  'day 6, the only barista back from the stall': (s) => {
    hire(s, 'barista');
    playOn(s, 4);
    acceptStall(s);
    playOn(s);
  },
  'day 3, two named guests each bring a friend (#246)': (s) => {
    hire(s, 'barista');
    playOn(s, 2);
    const friend = { visits: 3, good: 3, last: 'good', lastDay: 1, nextDay: 3 } as const;
    s.namedGuests = { suong: { ...friend, item: 'latte' }, luan: { ...friend, item: 'americano' } };
    expect(friendDrinks(s, 3)).toEqual(['latte', 'americano']);
  },
  // A campaign started this morning brings guests the last day's sales did not have.
  ...Object.fromEntries(
    MARKETING.map(({ id }) => [
      `day 4, ${id} started this morning, team of 3`,
      (s: GameState) => {
        hire(s, ...TEAM);
        playOn(s, 3);
        campaign(s, id);
      },
    ]),
  ),
  'day 1, influencer, alone': (s) => campaign(s, 'influencer'),
  'day 1, influencer, team of 3': (s) => {
    hire(s, ...TEAM);
    campaign(s, 'influencer');
  },
  'day 2, influencer started this morning, alone': (s) => {
    playOn(s);
    campaign(s, 'influencer');
  },
  'day 4, influencer started this morning, one barista': (s) => {
    hire(s, 'barista');
    playOn(s, 3);
    campaign(s, 'influencer');
  },
  'day 4, influencer after a day of flyers, team of 3': (s) => {
    hire(s, ...TEAM);
    playOn(s, 2);
    campaign(s, 'flyers');
    playOn(s);
    campaign(s, 'influencer');
  },
  'day 5, second day of the influencer, team of 3': (s) => {
    hire(s, ...TEAM);
    playOn(s, 3);
    campaign(s, 'influencer');
    playOn(s);
  },
  'day 3, influencer and a server hired the same morning': (s) => {
    hire(s, 'barista');
    playOn(s, 2);
    campaign(s, 'influencer');
    hire(s, 'server');
  },
  'day 5, influencer and the stall the same morning, team of 3': (s) => {
    hire(s, ...TEAM);
    playOn(s, 4);
    campaign(s, 'influencer');
    acceptStall(s);
  },
  'day 5, influencer, the stall and a second barista the same morning': (s) => {
    hire(s, ...TEAM);
    playOn(s, 4);
    campaign(s, 'influencer');
    acceptStall(s);
    hire(s, 'barista');
  },
};

const lostOrders = (day: DayStats): number => Object.values(day.outOfStock).reduce<number>((sum, n) => sum + (n ?? 0), 0);

describe('"Nhập gợi ý" covers the day (#244)', { timeout: 120_000 }, () => {
  for (const [name, setup] of Object.entries(CASES)) {
    it.each(DIFFICULTIES)(`${name}: %s`, (difficulty) => {
      for (const seed of SEEDS) {
        const s = createNewGame('Quán 244', difficulty, seed);
        setup(s);
        s.money = Math.max(s.money, RICH);
        dispatch(s, { type: 'apply_restock' });
        playDay(s, { playEvery: PLAY_EVERY });
        const lost = lostOrders(s.today);
        expect(lost / (lost + cupsSold(s.today)), `seed ${seed}: ${lost} orders lost to empty stock`).toBeLessThanOrEqual(MAX_LOST_SHARE);
        expect(s.today.dayEvent?.stallOut ?? false, `seed ${seed}: the stall ran out`).toBe(false);
      }
    });
  }
});
