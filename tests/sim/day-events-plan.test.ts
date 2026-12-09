import { describe, expect, it } from 'vitest';
import WEEK12 from './fixtures/week12-plans.json';
import { DAY_EVENTS, NEW_EVENTS_FIRST_WEEK, isNewDayEvent } from '../../src/sim/data/week';
import { createNewGame } from '../../src/sim/state';
import type { DayEventId, DayPlan } from '../../src/sim/types';
import { isValidWeekPlan, lateFallback, rollWeekPlan, weekEventSet } from '../../src/sim/week';

/**
 * #133 week plans. tests/sim/fixtures/week12-plans.json holds weeks 1 and 2
 * of 207 seeds as rolled by rollWeekPlan before #133 (commit 3f2e288): one
 * "<weather><event>" pair per day, weeks split by " | ".
 */

const WEATHER: Record<string, string> = { sunny: 's', rainy: 'r', hot: 'h' };
const EVENT: Partial<Record<DayEventId, string>> = { none: 'n', grand_opening: 'g', fair: 'f', supplier_hike: 'u' };

function encode(plan: readonly DayPlan[]): string {
  return plan.map((p) => `${WEATHER[p.weather]}${EVENT[p.event] ?? '?'}`).join(' ');
}

const SEEDS = [1, 42, 7, 2026];
const LAST_WEEK = 40;
const NEW_EVENTS = (Object.keys(DAY_EVENTS) as DayEventId[]).filter(isNewDayEvent);

describe('#133 week plans', () => {
  it('keeps weeks 1 and 2 of every seed as before #133', () => {
    const fixture = WEEK12 as Record<string, string>;
    expect(Object.keys(fixture).length).toBeGreaterThan(200);
    for (const [seed, weeks] of Object.entries(fixture)) {
      const now = `${encode(rollWeekPlan(Number(seed), 1))} | ${encode(rollWeekPlan(Number(seed), 2))}`;
      expect(now, `seed ${seed}`).toBe(weeks);
    }
  });

  it('keeps the new events out of weeks 1 and 2', () => {
    for (let seed = 0; seed < 300; seed++) {
      for (const week of [1, 2]) expect(rollWeekPlan(seed, week).some((p) => isNewDayEvent(p.event)), `seed ${seed} week ${week}`).toBe(false);
    }
  });

  it(`from week ${NEW_EVENTS_FIRST_WEEK} to ${LAST_WEEK} on 4 seeds: every new event shows up and no week repeats the last one's event set`, () => {
    const seen = new Set<DayEventId>();
    for (const seed of SEEDS) {
      let prev = rollWeekPlan(seed, NEW_EVENTS_FIRST_WEEK - 1);
      for (let week = NEW_EVENTS_FIRST_WEEK; week <= LAST_WEEK; week++) {
        const plan = rollWeekPlan(seed, week);
        expect(isValidWeekPlan(plan, week, prev), `seed ${seed} week ${week}`).toBe(true);
        expect(weekEventSet(plan), `seed ${seed} week ${week} repeats week ${week - 1}`).not.toBe(weekEventSet(prev));
        expect(plan.some((p) => isNewDayEvent(p.event)), `seed ${seed} week ${week} has a new event`).toBe(true);
        for (const p of plan) if (isNewDayEvent(p.event)) seen.add(p.event);
        prev = plan;
      }
    }
    expect([...seen].sort()).toEqual([...NEW_EVENTS].sort());
  });

  it('gives each new event at least one day on every seed by week 40', () => {
    for (const seed of SEEDS) {
      const days = new Map<DayEventId, number>();
      for (let week = NEW_EVENTS_FIRST_WEEK; week <= LAST_WEEK; week++) for (const p of rollWeekPlan(seed, week)) days.set(p.event, (days.get(p.event) ?? 0) + 1);
      for (const id of NEW_EVENTS) expect(days.get(id) ?? 0, `seed ${seed} ${id}`).toBeGreaterThan(0);
    }
  });

  it('draws a late week from the seed and the index only, never from the game RNG', () => {
    const state = createNewGame('A', 'normal', 99);
    const rng = state.rngState;
    expect(rollWeekPlan(99, 17)).toEqual(rollWeekPlan(99, 17));
    expect(state.rngState).toBe(rng);
    expect(rollWeekPlan(99, 17)).not.toEqual(rollWeekPlan(100, 17));
  });

  it('rejects a late week without a new event, with an unknown event, or with the last week\'s set', () => {
    const plan = rollWeekPlan(5, 6);
    const prev = rollWeekPlan(5, 5);
    expect(isValidWeekPlan(plan, 6, prev)).toBe(true);
    const oldOnly = plan.map((p) => (isNewDayEvent(p.event) ? { ...p, event: 'fair' as const } : p));
    expect(isValidWeekPlan(oldOnly, 6)).toBe(false);
    const unknown = plan.map((p, i) => (i === 0 ? { ...p, event: 'grand_opening' as const } : p));
    expect(isValidWeekPlan(unknown, 6)).toBe(false);
    expect(isValidWeekPlan(plan, 6, plan)).toBe(false);
    // Weeks 1 and 2 keep their own rule: a fair and a supplier hike.
    expect(isValidWeekPlan(rollWeekPlan(5, 2), 2)).toBe(true);
  });

  it('has two fallback weeks that pass the late rules after each other and after a week with the same set', () => {
    for (const week of [3, 4, 5, 6]) {
      const other = lateFallback(week + 1, []);
      const pick = lateFallback(week, other);
      expect(isValidWeekPlan(pick, week, other), `week ${week} after the other fallback`).toBe(true);
      // The previous week drawn with the same set as this week's fallback: the other one is used.
      const same = lateFallback(week, []);
      const shifted = lateFallback(week, same);
      expect(weekEventSet(shifted)).not.toBe(weekEventSet(same));
      expect(isValidWeekPlan(shifted, week, same), `week ${week} after the same set`).toBe(true);
    }
  });
});
