import { describe, expect, it, vi } from 'vitest';
import { challengeSize } from '../../src/sim/challenges';
import { getUpgrade } from '../../src/sim/data/upgrades';
import {
  LEVEL_CURVE,
  NON_DECOR_FLOOR_RATIO,
  NON_DECOR_FLOOR_WEEKS,
  SCALED_GOAL_MIN_LEVEL,
  SIZE_GOAL_FIRST_WEEK,
  SIZE_GOAL_MAX_LEVELS,
  TRAINING_GOAL_STEP,
  WEEK_LENGTH,
  sizeGoal,
  sizeGoalRowIndex,
  sizeGoalTargets,
  weekGoal,
} from '../../src/sim/data/week';
import { TOP_MAX_STAFF } from '../../src/sim/staffGrowth';
import { dispatch } from '../../src/sim/index';
import { createDayStats, createNewGame } from '../../src/sim/state';
import type { GameState, Staff, WeekGoal } from '../../src/sim/types';
import { nextWeekGoal, rollWeekPlan, sizeGoalExtra, sizeGoalRowOf, totalUpgradeLevels } from '../../src/sim/week';

// The goals and policies of a game without street stories (#268).
vi.mock('../../src/sim/data/street', async (original) => ({ ...(await original<typeof import('../../src/sim/data/street')>()), STREET_STORIES: false }));

const SEED = 2929;
const DIFFS = ['easy', 'normal', 'hard'] as const;
const floorOf = (d: (typeof DIFFS)[number], week: number) => Math.floor(0.85 * LEVEL_CURVE[d][week - 1]!);

/** A normal game on the last day of week `index` at level 12 with two staff at `levels`, not yet scored. */
function lastDayOf(index: number, levels: readonly number[], upgrades: GameState['upgrades'], goal: WeekGoal = weekGoal('normal', index)): GameState {
  const state = createNewGame('Quán Cấp', 'normal', SEED);
  for (const [i, c] of [...state.candidates].slice(0, levels.length).entries()) {
    expect(dispatch(state, { type: 'hire_staff', candidateId: c.id, role: i === 0 ? 'barista' : 'server' })).toBe(true);
  }
  state.staff.forEach((m: Staff, i) => (m.level = levels[i]));
  const startedDay = (index - 1) * WEEK_LENGTH + 1;
  state.shopLevel = 12;
  state.upgrades = upgrades;
  state.day = startedDay + WEEK_LENGTH - 1;
  state.today = createDayStats(state.day, state.rating);
  state.today.revenue = 50_000_000;
  state.phase = 'report';
  state.week = { length: WEEK_LENGTH, index, startedDay, plan: rollWeekPlan(SEED, index), goal, archive: [] };
  return state;
}

describe('SIZE_GOAL targets: training scales them (PO v0.47.1 việc 1)', () => {
  const scaled = (d: (typeof DIFFS)[number], row: number, t: number) => {
    const r = sizeGoal(d, row);
    const f = 1 + 0.01 * t;
    return { revenue: Math.round((r.revenue * f) / 100_000) * 100_000, profit: Math.round((r.profit * f) / 100_000) * 100_000 };
  };

  it('training never moves the row index (the week challenge reads it), only the targets', () => {
    expect(TRAINING_GOAL_STEP).toBe(0.01);
    for (const d of DIFFS) {
      for (const week of [9, 20, 25, 35]) {
        const above = floorOf(d, week) + 2;
        for (const t of [0, 5, 8, 32]) expect(sizeGoalRowIndex(d, week, above, { trainingLevels: t })).toBe(above);
      }
    }
  });

  // (levels under 77 | 77) x (training 0 | 8 | 32 = 4 levels x TOP_MAX_STAFF), and the floors above the levels.
  it('scales both targets by 1 + 0.01 x training levels at any size, a shop with every upgrade included', () => {
    expect(4 * TOP_MAX_STAFF).toBe(32);
    for (const d of DIFFS) {
      for (const levels of [floorOf(d, 35) + 2, SIZE_GOAL_MAX_LEVELS]) {
        expect(sizeGoalTargets(d, 35, levels, { trainingLevels: 0 })).toEqual(sizeGoal(d, levels));
        expect(sizeGoalTargets(d, 35, levels)).toEqual(sizeGoal(d, levels));
        for (const t of [8, 32]) {
          const g = sizeGoalTargets(d, 35, levels, { trainingLevels: t });
          expect(g).toEqual(scaled(d, levels, t));
          expect(g.revenue).toBeGreaterThan(sizeGoal(d, levels).revenue);
          expect(g.profit).toBeGreaterThan(sizeGoal(d, levels).profit);
          expect(g.profit).toBeLessThan(g.revenue);
        }
      }
      // The last row is no cap for training: 77 levels + 8 training asks 8% more than 77 levels alone.
      expect(sizeGoalTargets(d, 35, SIZE_GOAL_MAX_LEVELS, { trainingLevels: 8 }).revenue).toBeGreaterThan(sizeGoal(d, SIZE_GOAL_MAX_LEVELS).revenue * 1.07);
      // The level floor (E-24) above the levels: training scales the floor row.
      expect(sizeGoalTargets(d, 35, 0, { trainingLevels: 8 })).toEqual(scaled(d, floorOf(d, 35), 8));
      // The non-decor floor (weeks 9-30) above the levels: training scales that row.
      expect(sizeGoalTargets(d, 20, 41, { nonDecorLevels: 41, trainingLevels: 8 })).toEqual(scaled(d, Math.max(59, floorOf(d, 20)), 8));
      expect(sizeGoalTargets(d, 35, 60, { trainingLevels: Number.NaN })).toEqual(sizeGoal(d, 60));
      expect(sizeGoalTargets(d, 35, 60, { trainingLevels: -4 })).toEqual(sizeGoal(d, 60));
    }
  });

  it('a trained team is asked about what training earns, far less than E-29 k = 1 row a level in the steep rows', () => {
    // Normal row 50 -> 58 rises 166.2M -> 274.5M (65%); 8 training levels earned b2_train about 7% (seeds 1/42/7/2026).
    const g = sizeGoalTargets('normal', 25, 50, { trainingLevels: 8 });
    expect(g.revenue / sizeGoal('normal', 50).revenue).toBeCloseTo(1.08, 2);
    expect(g.revenue).toBeLessThan(sizeGoal('normal', 58).revenue);
  });

  it('without training or non-decor levels the row is the E-24 one (b_steady2, the generators)', () => {
    for (const d of DIFFS) {
      for (const week of [9, 21, 30, 40]) {
        for (const levels of [0, 30, 71]) {
          const e24 = Math.min(SIZE_GOAL_MAX_LEVELS, Math.max(levels, floorOf(d, week)));
          expect(sizeGoalRowIndex(d, week, levels)).toBe(e24);
          expect(sizeGoalRowIndex(d, week, levels, {})).toBe(e24);
        }
      }
    }
  });
});

describe('SIZE_GOAL row: non-decor floor in weeks 9-30 (E-29, PO v0.47.1 việc 3)', () => {
  it('reads at least floor(1.45 x non-decor levels) in weeks 9..30 only', () => {
    expect(NON_DECOR_FLOOR_RATIO).toBe(1.45);
    expect(NON_DECOR_FLOOR_WEEKS).toEqual([SIZE_GOAL_FIRST_WEEK, 30]);
    for (const d of DIFFS) {
      // 41 non-decor levels and no decor (b2_nodecor's shop): row 59 in weeks 9-30.
      for (const week of [9, 10, 20, 21, 25, 30]) expect(sizeGoalRowIndex(d, week, 41, { nonDecorLevels: 41 })).toBe(Math.max(59, floorOf(d, week)));
      for (const week of [8, 31, 40]) expect(sizeGoalRowIndex(d, week, 41, { nonDecorLevels: 41 })).toBe(Math.max(41, floorOf(d, week)));
      // 12 non-decor levels in week 9 (b2_nodecor early): row 17.
      expect(sizeGoalRowIndex(d, 9, 12, { nonDecorLevels: 12 })).toBe(Math.max(17, floorOf(d, 9)));
      // A shop with decor bought like b_steady2 (total / non-decor >= 1.629) keeps its own levels.
      for (const week of [9, 15, 25]) expect(sizeGoalRowIndex(d, week, 56, { nonDecorLevels: 34 })).toBe(Math.max(56, floorOf(d, week)));
    }
  });
});

describe('E-29 sizeGoalExtra / nextWeekGoal', () => {
  const upgrades = { tables: 4, better_machine: 3, fast_machine: 2, plants: 2, paintings: 1 };

  it('counts level - 1 of every employed member and the levels outside decor', () => {
    expect(getUpgrade('plants').category).toBe('decor');
    expect(getUpgrade('paintings').category).toBe('decor');
    expect(getUpgrade('tables').category).not.toBe('decor');
    const s = lastDayOf(20, [3, 2], upgrades);
    expect(totalUpgradeLevels(s)).toBe(12);
    expect(sizeGoalExtra(s)).toEqual({ trainingLevels: 3, nonDecorLevels: 9 });
    expect(sizeGoalExtra(lastDayOf(20, [], {}))).toEqual({ trainingLevels: 0, nonDecorLevels: 0 });
    // Staff of an older save have no level: they count as untrained.
    for (const m of s.staff) delete m.level;
    expect(sizeGoalExtra(s).trainingLevels).toBe(0);
  });

  it('the next week goal and challenge read the same row; training scales the goal only', () => {
    // 26 non-decor and 13 decor levels: total / non-decor is 1.5 (over 1.45), so the non-decor floor (weeks 9-30) keeps the shop's own row.
    const big = { tables: 5, better_machine: 3, fast_machine: 3, big_counter: 3, outdoor_seating: 3, expand_area: 3, grinder: 3, pastry_case: 3, plants: 3, paintings: 3, lights: 2, window_bar: 2, bookshelf: 2, neon_sign: 1 };
    const untrained = lastDayOf(19, [1, 1], big);
    const trained = lastDayOf(19, [4, 3], big);
    const levels = totalUpgradeLevels(trained);
    expect(levels).toBeGreaterThan(floorOf('normal', 20));
    expect(nextWeekGoal(untrained).goal.row).toBe(levels);
    const g = nextWeekGoal(trained).goal;
    expect(g.row).toBe(levels);
    expect(g.levels).toBe(levels);
    // 5 training levels: both targets 5% above the row.
    expect(g.revenue).toBe(Math.round((sizeGoal('normal', levels).revenue * 1.05) / 100_000) * 100_000);
    expect(g.profit).toBe(Math.round((sizeGoal('normal', levels).profit * 1.05) / 100_000) * 100_000);
    expect(nextWeekGoal(untrained).goal.revenue).toBe(sizeGoal('normal', levels).revenue);
    expect(challengeSize(trained, 20)).toEqual(challengeSize(untrained, 20));
    expect(challengeSize(trained, 20).row).toBe(sizeGoalRowOf(trained, 20));
    expect(sizeGoalRowOf(trained, 20)).toBe(levels);
  });

  it('weeks 1-8 ignore training and decor (goal before SIZE_GOAL_FIRST_WEEK)', () => {
    for (let index = 1; index < SIZE_GOAL_FIRST_WEEK - 1; index++) {
      const plain = nextWeekGoal(lastDayOf(index, [1, 1], { tables: 2 }));
      expect(nextWeekGoal(lastDayOf(index, [5, 5], { tables: 2 }))).toEqual(plain);
      expect(plain.goal.profit).toBeUndefined();
    }
    expect(SCALED_GOAL_MIN_LEVEL).toBeLessThanOrEqual(12);
  });

  it('the running week keeps its goal when staff are trained mid-week; the next week reads the new row', () => {
    const goal = { revenue: 123_400_000, stars: 4, profit: 99_900_000, levels: 3, row: 40 };
    const s = lastDayOf(24, [1, 1], { tables: 4, better_machine: 3, fast_machine: 2 }, goal);
    s.day -= 3;
    s.today = createDayStats(s.day, s.rating);
    s.phase = 'report';
    s.staff[0]!.level = 5;
    expect(dispatch(s, { type: 'next_day' })).toBe(true);
    expect(s.week!.index).toBe(24);
    expect(s.week!.goal).toEqual(goal);
    expect(sizeGoalRowOf(s, 25)).toBe(Math.max(9, floorOf('normal', 25)));
    expect(nextWeekGoal(s).goal.revenue).toBe(Math.round((sizeGoal('normal', sizeGoalRowOf(s, 25)).revenue * 1.04) / 100_000) * 100_000);
  });
});
