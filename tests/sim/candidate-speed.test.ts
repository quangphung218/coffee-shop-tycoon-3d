import { describe, expect, it } from 'vitest';
import { DIFFICULTIES } from '../../src/sim/data/difficulty';
import { MIN_CANDIDATE_SPEED, candidateWage, createNewGame, generateCandidates } from '../../src/sim/state';
import { startStaffDay } from '../../src/sim/staff';
import type { Difficulty, Staff } from '../../src/sim/types';

/**
 * Easy raises the slowest candidate to minCandidateSpeed (docs/reports/steady-30.md):
 * a shop that kept one barista of speed 0.8 never reached 3 cups. Normal and
 * Hard draw as before, and the floor takes nothing more from the RNG.
 */

/** Candidates of day 1 and of the next 20 mornings, over some seeds. */
function drawn(difficulty: Difficulty): { first: Staff[]; later: Staff[]; rng: number[] } {
  const first: Staff[] = [];
  const later: Staff[] = [];
  const rng: number[] = [];
  for (const seed of [1, 42, 7, 2026, 777]) {
    const s = createNewGame('A', difficulty, seed);
    first.push(...s.candidates);
    for (let i = 0; i < 20; i++) {
      startStaffDay(s);
      later.push(...s.candidates);
    }
    rng.push(s.rngState);
  }
  return { first, later, rng };
}

const slowest = (list: readonly Staff[]) => Math.min(...list.map((c) => c.speed));

describe('slowest hire candidate by difficulty', () => {
  it('is 0.85 on Easy, on day 1 and every morning after, with the wage of that speed', () => {
    const floor = DIFFICULTIES.easy.minCandidateSpeed!;
    expect(floor).toBe(0.85);
    const { first, later } = drawn('easy');
    for (const list of [first, later]) {
      expect(slowest(list)).toBe(floor);
      for (const c of list) expect(c.wagePerDay).toBe(candidateWage(c.speed, DIFFICULTIES.easy.priceMult));
    }
  });

  it.each(['normal', 'hard'] as const)('stays MIN_CANDIDATE_SPEED on %s', (d) => {
    expect(DIFFICULTIES[d].minCandidateSpeed).toBeUndefined();
    const { first, later } = drawn(d);
    expect(slowest(first)).toBeLessThan(0.85);
    expect(slowest(later)).toBeLessThan(0.85);
    expect(slowest(later)).toBeGreaterThanOrEqual(MIN_CANDIDATE_SPEED);
  });

  it('takes the same draws from the RNG as without a floor, and changes only the slow ones', () => {
    expect(drawn('easy').rng).toEqual(drawn('normal').rng);
    const [free, floored] = [{ rngState: 5 }, { rngState: 5 }];
    const a = generateCandidates(free, 1, 40, 1);
    const b = generateCandidates(floored, 1, 40, 1, 0.85);
    expect(floored.rngState).toBe(free.rngState);
    expect(b.map((c) => c.speed)).toEqual(a.map((c) => Math.max(0.85, c.speed)));
    expect(b.map((c) => [c.name, c.look])).toEqual(a.map((c) => [c.name, c.look]));
  });
});
