import { describe, expect, it } from 'vitest';
import { loadGame, migrate, saveGame } from '../../src/save/save';
import { SAVE_VERSION } from '../../src/save/slots';
import { createMemoryStorage } from '../../src/save/storage';
import { dispatch } from '../../src/sim/index';
import { createNewGame } from '../../src/sim/state';
import type { DayEventId, GameState } from '../../src/sim/types';
import { todayPlan } from '../../src/sim/week';
import { playDay, runOpenDay } from '../integration/helpers';

/**
 * #133 adds DayPlan.decision and DayStats.dayEvent at SAVE_VERSION, both
 * optional: saves from before load unchanged, damaged values are dropped or
 * reset, and an answer survives a save and a load.
 */

type Raw = Record<string, unknown>;

function gameOn(event: DayEventId): GameState {
  const state = createNewGame('Quán', 'normal', 42);
  state.week!.plan[0] = { day: 1, weather: 'rainy', event };
  state.weather = 'rainy';
  for (const item of state.inventory) item.qty = Math.max(item.qty, 5000);
  return state;
}

function loaded(state: unknown, version = SAVE_VERSION): GameState {
  const r = migrate(JSON.parse(JSON.stringify({ version, savedAt: 1, state })));
  if (!r.ok) throw new Error(r.error.message);
  return r.value.state;
}

describe('#133 save compatibility', () => {
  it('loads a save from before #133 unchanged: no decision, no day event tally', () => {
    const raw = JSON.parse(JSON.stringify(createNewGame('Quán cũ', 'normal', 5))) as Raw;
    for (const version of [8, SAVE_VERSION]) {
      const s = loaded(raw, version);
      expect(s.week!.plan.every((p) => p.decision === undefined)).toBe(true);
      expect(s.today.dayEvent).toBeUndefined();
      expect(s.week!.plan).toEqual((raw.week as { plan: unknown }).plan);
    }
  });

  it('keeps an answer and the day tally through a save and a load', () => {
    const storage = createMemoryStorage();
    const s = gameOn('bulk_offer');
    expect(dispatch(s, { type: 'answer_event', accept: true })).toBe(true);
    expect(s.today.dayEvent?.bulkItem).toBeDefined();
    expect(saveGame(s, '1', storage, 1).ok).toBe(true);
    const r = loadGame('1', storage);
    if (!r.ok) throw new Error(r.error.message);
    expect(todayPlan(r.value)!.decision).toBe('accepted');
    expect(r.value.today.dayEvent).toEqual(s.today.dayEvent);
    // Answered is answered: the loaded game refuses a second answer.
    expect(dispatch(r.value, { type: 'answer_event', accept: false })).toBe(false);
  });

  it('keeps the answer in the report after a load at the end of the day', () => {
    const storage = createMemoryStorage();
    const s = gameOn('bulk_offer');
    expect(dispatch(s, { type: 'answer_event', accept: true })).toBe(true);
    playDay(s);
    expect(saveGame(s, '1', storage, 1).ok).toBe(true);
    const r = loadGame('1', storage);
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.lastReport?.event).toEqual(s.lastReport?.event);
    expect(r.value.lastReport?.event?.decision).toBe('accepted');
  });

  it('turns an unknown event into a plain day and drops an unknown decision', () => {
    const raw = JSON.parse(JSON.stringify(gameOn('group_booking'))) as { week: { plan: Raw[] } };
    raw.week.plan[0]!.event = 'meteor_shower';
    raw.week.plan[0]!.decision = 'maybe';
    raw.week.plan[1]!.event = 42;
    raw.week.plan[2]!.decision = 'declined';
    const s = loaded(raw);
    expect(s.week!.plan[0]).toEqual({ day: 1, weather: 'rainy', event: 'none' });
    expect(s.week!.plan[1]!.event).toBe('none');
    expect(s.week!.plan[2]!.decision).toBe('declined');
  });

  it('drops or resets a damaged day tally', () => {
    const base = JSON.parse(JSON.stringify(gameOn('influencer'))) as { today: Raw };
    for (const bad of ['x', 3, null, []]) {
      const raw = structuredClone(base);
      raw.today.dayEvent = bad;
      expect('dayEvent' in loaded(raw).today, String(bad)).toBe(false);
    }
    const raw = structuredClone(base);
    raw.today.dayEvent = { money: 'lots', stars: Infinity, tickets: 'x', groupItem: 'unicorn_latte', groupLeft: 4 };
    expect(loaded(raw).today.dayEvent).toEqual({ money: 0, stars: 0 });
  });

  it('keeps the group and bulk fields a save holds, and drops damaged ones', () => {
    const base = JSON.parse(JSON.stringify(gameOn('group_booking'))) as { today: Raw };
    const good = {
      money: 0,
      stars: 0,
      groupItem: 'espresso',
      groupLeft: 3,
      groupHeld: 9,
      groupUnit: 20000,
      groupFailed: 1,
      groupInHours: [9, 9],
      walkInArrived: 4,
      walkInLost: 1,
      walkInTurnedAway: 0.5,
      stallFee: 300000,
      stallItem: 'latte',
      stallStaffId: 3,
      stallCups: 40,
      stallTried: 12,
      stallSold: 11,
      stallRevenue: 400000,
      stallOut: true,
      bulkItem: 'milk',
      bulkQty: 6000,
      bulkLeft: 2500,
      bulkPaid: 144000,
      settled: true,
    };
    const raw = structuredClone(base);
    raw.today.dayEvent = good;
    expect(loaded(raw).today.dayEvent).toEqual(good);
    const bad = structuredClone(base);
    bad.today.dayEvent = {
      money: 0,
      stars: 0,
      groupItem: 'unicorn_latte',
      groupLeft: 3,
      groupHeld: 9,
      groupUnit: 'x',
      groupFailed: null,
      groupInHours: [9, 25],
      walkInArrived: NaN,
      walkInLost: '1',
      walkInTurnedAway: {},
      stallFee: [],
      stallItem: 'unicorn_latte',
      stallStaffId: 'x',
      stallCups: 40,
      stallOut: 1,
      bulkItem: 'gold',
      bulkQty: 6000,
      bulkLeft: 2500,
      bulkPaid: Infinity,
      settled: 'yes',
    };
    expect(loaded(bad).today.dayEvent).toEqual({ money: 0, stars: 0, stallCups: 40, bulkQty: 6000 });
  });

  it('plays on from a mid-day save of an event day written before #133, with a finite rating', () => {
    const s = gameOn('health_inspection');
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    runOpenDay(s, { untilMinute: 9 * 60 });
    const raw = JSON.parse(JSON.stringify(s)) as { today: Raw };
    delete raw.today.dayEvent;
    const g = loaded(raw);
    runOpenDay(g);
    expect(g.phase).toBe('report');
    expect(Number.isFinite(g.rating)).toBe(true);
    expect(g.today.dayEvent?.inspected).toBe(true);
  });
});
