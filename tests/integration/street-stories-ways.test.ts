// @long-game
import { describe, expect, it } from 'vitest';
import { GOOD, playWays } from '../longsim/street';

describe('street stories: the Monday numbers against play (#268)', { timeout: 120_000 }, () => {
  /**
   * The same weeks played with each way. In three of them the numbers of #280
   * pointed at 'hands' and 'soft' earned 8 to 12% more. The gate over every
   * story and shop is in tests/longsim (expectTrueNumbers).
   */
  it('points on Monday at a way that earns within 7% of the best one when the week is played', () => {
    for (const seed of [103, 121]) {
      const rows = playWays('normal', seed, GOOD, 7).rows.filter((r) => r.real);
      expect(rows).toHaveLength(5);
      for (const r of rows) expect(r.real![r.read!] / Math.max(...Object.values(r.real!)), `seed ${seed}, week ${r.week}, ${r.key}`).toBeGreaterThanOrEqual(0.93);
    }
  });
});
