import { describe, expect, it } from 'vitest';
import { SAVE_VERSION, migrate } from '../../src/save/save';
import { dispatch, sellWayOptions, weekStories } from '../../src/sim/index';
import { policyLevel } from '../../src/sim/policies';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { playDay } from '../integration/helpers';

function load(state: unknown, version = SAVE_VERSION): GameState {
  const r = migrate(JSON.parse(JSON.stringify({ version, savedAt: 1_700_000_000_000, analyticsConsent: 'no', state })));
  expect(r.ok).toBe(true);
  if (!r.ok) throw new Error(r.error.message);
  expect(r.value.version).toBe(SAVE_VERSION);
  return r.value.state;
}

/** The first morning of week `index` after the evening of the week before. */
function monday(index: number, stories: boolean): GameState {
  const s = createNewGame('Quán V9', 'normal', 9);
  if (stories) s.streetStories = true;
  s.money = 300_000_000;
  for (const role of ['barista', 'server'] as const) dispatch(s, { type: 'hire_staff', candidateId: s.candidates[0]!.id, role });
  s.week!.index = index - 1;
  s.week!.startedDay = (index - 2) * 7 + 1;
  s.day = s.today.day = (index - 1) * 7;
  s.week!.result = { revenue: 0, revenueTarget: 1, stars: 4, starsTarget: 4, score: 0, cups: 0, days: [] };
  s.phase = 'report';
  expect(dispatch(s, { type: 'next_day' })).toBe(true);
  return s;
}

function days(s: GameState, n: number): void {
  for (let i = 0; i < n; i++) {
    dispatch(s, { type: 'apply_restock' });
    playDay(s);
    expect(dispatch(s, { type: 'next_day' })).toBe(true);
  }
}

describe('migrate v9 → v10 (#268 street stories)', { timeout: 60_000 }, () => {
  it('is at SAVE_VERSION 10', () => expect(SAVE_VERSION).toBe(10));

  it('keeps the goal and the policies of a week under way; stories start with the next week', () => {
    const old = monday(3, false);
    dispatch(old, { type: 'set_policy', policy: 'price', level: 'high' });
    days(old, 2);
    const goal = { ...old.week!.goal };
    const g = load(old, 9);
    // The switch turned on in the version that loads the save.
    g.streetStories = true;
    expect(g.week!.street).toBeUndefined();
    expect(g.week!.goal).toEqual(goal);
    expect(policyLevel(g, 'price')).toBe('high');
    dispatch(g, { type: 'buy_upgrade', upgradeId: 'tables' });
    expect(g.week!.goal).toEqual(goal);
    days(g, 4);
    expect(g.week!.goal).toEqual(goal);
    days(g, 1);
    expect(g.week!.index).toBe(4);
    expect(g.week!.street!.stories).toEqual(weekStories(g.seed, 4));
    expect(policyLevel(g, 'price')).toBe('standard');
  });

  it('gives the same state as before for a v9 save, but for the version', () => {
    const old = JSON.parse(JSON.stringify({ ...monday(3, false), events: [] }));
    expect(JSON.parse(JSON.stringify(load(old, 9)))).toEqual(JSON.parse(JSON.stringify(load(old, 10))));
  });
});

describe('a week with stories in a save (#268)', { timeout: 60_000 }, () => {
  /** Morning of day 6 of a two-story week, five days booked. */
  const base = monday(5, true);
  expect(dispatch(base, { type: 'set_sell_way', way: 'soft' })).toBe(true);
  days(base, 5);
  const raw = () => JSON.parse(JSON.stringify({ ...base, events: [] })) as any;

  it('round-trips', () => {
    const g = load(raw());
    expect(g.week).toEqual(raw().week);
    expect(g.streetStories).toBe(true);
    expect(sellWayOptions(g)).toEqual(sellWayOptions(base));
  });

  /** Loads the save with one thing broken; everything else of the block must stay. */
  function broken(change: (s: any) => void) {
    const s = raw();
    change(s);
    return load(s);
  }
  const block = base.week!.street!;

  it('brings broken stories back from the seed', () => {
    for (const stories of [undefined, null, 'rush', [], ['rush', 'rush'], ['flood'], ['rush', 'feast', 'rival']]) {
      const g = broken((s) => (s.week.street.stories = stories));
      expect(g.week!.street).toEqual({ ...block, stories: weekStories(base.seed, 5) });
    }
  });

  it('reads an unknown way as not picked', () => {
    for (const way of [undefined, 'cheap', 3, {}]) {
      const g = broken((s) => (s.week.street.way = way));
      expect(g.week!.street).toEqual({ ...block, way: null });
    }
  });

  it('books broken days again, so the goal of the week does not fall', () => {
    const goal = base.week!.goal;
    for (const booked of [undefined, null, 5, {}, { ...block.booked, revenue: null }, { ...block.booked, ways: {} }, { ...block.booked, ways: { ...block.booked.ways, soft: { guests: 1 } } }]) {
      const g = broken((s) => (s.week.street.booked = booked));
      expect(g.week!.street!.way).toBe('soft');
      expect(g.week!.street!.stories).toEqual(block.stories);
      dispatch(g, { type: 'start_day' });
      expect(g.week!.goal.revenue / goal.revenue).toBeGreaterThan(0.9);
      expect(g.week!.goal.revenue / goal.revenue).toBeLessThan(1.1);
      expect(g.week!.goal.profit! / goal.profit!).toBeGreaterThan(0.9);
    }
  });

  it('drops a broken largest size of today, and looks again', () => {
    const g = broken((s) => (s.week.street.peak = { capacity: 'x' }));
    expect(g.week!.street!.peak).toBeUndefined();
    expect(g.week!.street!.booked).toEqual(block.booked);
    dispatch(g, { type: 'start_day' });
    expect(g.week!.street!.peak!.capacity).toBeGreaterThan(0);
  });

  it('mends a block that is no object, and drops one from a week without stories', () => {
    const g = broken((s) => (s.week.street = 'x'));
    expect(g.week!.street!.stories).toEqual(weekStories(base.seed, 5));
    expect(g.week!.street!.way).toBeNull();
    expect(broken((s) => { s.week.street = 'x'; s.week.index = 2; }).week!.street).toBeUndefined();
  });

  it('drops a setting that is no boolean, so it cannot turn the rule on', () => {
    for (const v of ['x', 1, null, {}]) expect(broken((s) => (s.streetStories = v)).streetStories).toBeUndefined();
    expect(broken((s) => (s.streetStories = false)).streetStories).toBe(false);
  });

  it('drops the reason of a scored week when it cannot be read, and keeps the score', () => {
    const done = JSON.parse(JSON.stringify(base)) as GameState;
    done.events = [];
    days(done, 1);
    playDay(done);
    const result = done.week!.result!;
    expect(result.street!.reason).toBeTypeOf('string');
    expect(load(done).week!.result).toEqual(JSON.parse(JSON.stringify(result)));
    for (const change of [(r: any) => (r.reason = 'luck'), (r: any) => (r.capacity = null), (r: any) => (r.best = null), (r: any) => (r.stories = [])]) {
      const s = JSON.parse(JSON.stringify(done));
      change(s.week.result.street);
      const g = load(s);
      expect(g.week!.result!.street).toBeUndefined();
      expect(g.week!.result!.score).toBe(result.score);
      expect(g.week!.result!.cups).toBe(result.cups);
    }
  });
});
