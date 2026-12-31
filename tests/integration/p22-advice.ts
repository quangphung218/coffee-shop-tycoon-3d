import { expect } from 'vitest';
import { WEEK_LENGTH } from '../../src/sim/data/week';
import { dispatch } from '../../src/sim/index';
import { createNewGame } from '../../src/sim/state';
import type { Difficulty, GameState, StaffRole } from '../../src/sim/types';
import { playDay } from './helpers';
import { STRATEGIES, buyTools, type Strategy } from './p22-week';

/** The week p22-strategies-advice.test.ts plays to check the advice of the game. */

export type Campaign = 'social_media' | 'influencer';

function hire(state: GameState, role: StaffRole): void {
  const pick = [...state.candidates].sort((a, b) => a.wagePerDay - b.wagePerDay || a.id - b.id)[0]!;
  expect(dispatch(state, { type: 'hire_staff', candidateId: pick.id, role })).toBe(true);
}

/** Plays week 1 hiring `team` one a day from day 1 in that order, with one campaign on day 4 or none. */
export function teamWeek(d: Difficulty, seed: number, team: readonly StaffRole[], campaignId: Campaign | null, tools: Strategy['tools']): { profit: number; score: number } {
  const state = createNewGame('Quán P22', d, seed);
  let total = 0;
  for (let weekDay = 1; weekDay <= WEEK_LENGTH; weekDay++) {
    if (weekDay > 1) expect(dispatch(state, { type: 'next_day' })).toBe(true);
    if (team[weekDay - 1]) hire(state, team[weekDay - 1]!);
    if (campaignId && weekDay === 4) expect(dispatch(state, { type: 'start_campaign', campaignId })).toBe(true);
    dispatch(state, { type: 'apply_restock' });
    if (tools !== 'none') buyTools(state, { ...STRATEGIES.c_tools!, tools }, [], weekDay, () => {});
    playDay(state);
    const t = state.today;
    total += t.revenue - t.ingredientCost - t.wages - (t.rent ?? 0) - t.upgradeCost - t.marketingCost;
  }
  return { profit: total, score: state.week!.result!.score };
}
