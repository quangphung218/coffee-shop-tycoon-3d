import { describe, expect, it } from 'vitest';
import { crewSpeedMult } from '../../src/sim/crew';
import { MARKETING, getCampaign } from '../../src/sim/data/marketing';
import { WEEK_GOALS, WEEK_GOAL_BASE, weekGoal, weekProfitTarget } from '../../src/sim/data/week';
import { serviceCapacity } from '../../src/sim/demand';
import { dispatch, step } from '../../src/sim/index';
import { customerMultiplier } from '../../src/sim/marketing';
import { workSpeed } from '../../src/sim/staff';
import { createNewGame } from '../../src/sim/state';
import type { Difficulty, GameState, Staff } from '../../src/sim/types';
import { scoreWeek } from '../../src/sim/week';

// Week 1 balance: only the strongest campaign counts, baristas share the
// machines, and week 1 has goals of its own while later weeks keep theirs.
// The strategies these rules answer are in tests/integration/p22-strategies.test.ts.

const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];

function barista(state: GameState, speed: number): Staff {
  const pick = state.candidates[0]!;
  pick.speed = speed;
  // A trait without a brew bonus, so speed alone ranks the baristas.
  pick.trait = 'tidy';
  expect(dispatch(state, { type: 'hire_staff', candidateId: pick.id, role: 'barista' })).toBe(true);
  return state.staff.at(-1)!;
}

describe('campaigns running together', () => {
  it('bring what the strongest brings, in whichever order they were started', () => {
    for (const ids of [['flyers', 'influencer', 'social_media'], ['influencer', 'flyers']] as const) {
      const s = createNewGame('A', 'normal', 1);
      s.campaigns = ids.map((id) => ({ id, daysLeft: 1 }));
      expect(customerMultiplier(s)).toBeCloseTo(getCampaign('influencer').customerMult);
    }
  });

  it('leave a finished campaign out, and change nothing when none runs', () => {
    const s = createNewGame('A', 'normal', 1);
    expect(customerMultiplier(s)).toBe(1);
    s.campaigns = [{ id: 'influencer', daysLeft: 0 }, { id: 'flyers', daysLeft: 1 }];
    expect(customerMultiplier(s)).toBeCloseTo(getCampaign('flyers').customerMult);
  });

  it('fall back to the weaker one the day after the strongest ends', () => {
    const s = createNewGame('A', 'normal', 1);
    s.campaigns = [{ id: 'influencer', daysLeft: 1 }, { id: 'social_media', daysLeft: 3 }];
    expect(customerMultiplier(s)).toBeCloseTo(1.4);
    s.phase = 'report';
    expect(dispatch(s, { type: 'next_day' })).toBe(true);
    expect(customerMultiplier(s)).toBeCloseTo(1.3);
  });

  it('bring 20, 25, 30 and 40% more guests, more for a higher price a day', () => {
    expect(MARKETING.map((c) => c.customerMult)).toEqual([1.2, 1.25, 1.3, 1.4]);
  });

  it('saved by an older version while several ran keep going to their last day', () => {
    const s = createNewGame('A', 'normal', 1);
    s.campaigns = MARKETING.map((c) => ({ id: c.id, daysLeft: 2 }));
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    step(s, 1);
    expect(customerMultiplier(s)).toBeCloseTo(1.4);
    s.phase = 'report';
    expect(dispatch(s, { type: 'next_day' })).toBe(true);
    expect(s.campaigns.map((c) => c.daysLeft)).toEqual(MARKETING.map(() => 1));
  });
});

describe('baristas sharing the machines', () => {
  it('work at full, half and quarter speed, the fastest first', () => {
    const s = createNewGame('A', 'normal', 1);
    s.money = 50_000_000;
    const slow = barista(s, 0.8);
    expect(crewSpeedMult(s, slow)).toBe(1);
    const fast = barista(s, 1.2);
    const mid = barista(s, 1);
    expect([fast, mid, slow].map((m) => crewSpeedMult(s, m))).toEqual([1, 0.5, 0.25]);
    const fourth: Staff = { ...slow, id: 999, speed: 0.7 };
    s.staff.push(fourth);
    expect(crewSpeedMult(s, fourth)).toBe(0.25);
  });

  it('put the one hired first ahead at the same speed, and slow no other role', () => {
    const s = createNewGame('A', 'normal', 1);
    s.money = 50_000_000;
    const first = barista(s, 1);
    const second = barista(s, 1);
    const server = barista(s, 1.5);
    expect(dispatch(s, { type: 'assign_role', staffId: server.id, role: 'server' })).toBe(true);
    expect([first, second, server].map((m) => crewSpeedMult(s, m))).toEqual([1, 0.5, 1]);
  });

  it('work through their jobs at that speed, ranked by trained speed', () => {
    const s = createNewGame('A', 'normal', 1);
    s.money = 50_000_000;
    const a = barista(s, 1);
    const b = barista(s, 1.05);
    expect([workSpeed(s, a), workSpeed(s, b)]).toEqual([0.5, 1.05]);
    a.level = 3;
    expect(workSpeed(s, a)).toBeGreaterThan(1.05);
    expect(workSpeed(s, b)).toBeCloseTo(1.05 / 2);
  });

  it('count the same way in the guests the shop expects to serve', () => {
    const at = (speeds: readonly number[]): number => {
      const s = createNewGame('A', 'normal', 1);
      s.money = 50_000_000;
      for (const speed of speeds) barista(s, speed);
      return serviceCapacity(s);
    };
    // The player counts as one more pair of hands, so compare what each barista adds.
    const none = at([]);
    const one = at([1]) - none;
    expect(at([1, 1]) - none).toBeCloseTo(one * 1.5);
    expect(at([1, 1, 1]) - none).toBeCloseTo(one * 1.75);
  });
});

describe('week 1 goals', () => {
  it('carry a profit target of their own, and week 2 on keeps the targets it had', () => {
    // Read from the release before week 1 got its own goals (v0.58.0).
    const LATER: Readonly<Record<Difficulty, readonly number[]>> = {
      easy: [59_500_000, 77_000_000, 82_300_000],
      normal: [54_400_000, 70_400_000, 76_800_000],
      hard: [54_500_000, 69_300_000, 74_300_000],
    };
    for (const d of DIFFICULTIES) {
      expect(weekGoal(d, 1)).toEqual(WEEK_GOALS[d]);
      expect([2, 3, 4].map((i) => weekGoal(d, i)), d).toEqual(LATER[d].map((revenue) => ({ revenue, stars: WEEK_GOALS[d].stars })));
    }
  });

  it('leave a week in progress on the goal it was saved with', () => {
    for (const d of DIFFICULTIES) {
      const s = createNewGame('A', d, 1);
      s.week!.goal = { revenue: WEEK_GOAL_BASE[d], stars: WEEK_GOALS[d].stars };
      const r = scoreWeek(s)!;
      expect(r.revenueTarget, d).toBe(WEEK_GOAL_BASE[d]);
      expect(r.profitTarget, d).toBe(weekProfitTarget(d, WEEK_GOAL_BASE[d]));
      delete (s.week as Partial<NonNullable<GameState['week']>>).goal;
      expect(scoreWeek(s)!.revenueTarget, d).toBe(WEEK_GOAL_BASE[d]);
    }
  });
});
