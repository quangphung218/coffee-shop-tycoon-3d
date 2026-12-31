// @long-game
import { describe, expect, it } from 'vitest';
import type { Difficulty } from '../../src/sim/types';
import { BAD, DIFFICULTIES, HIRING, NORMAL_SHARE, SHARE_SEEDS, SPENDERS, SPENDER_THREE_CUPS, STRATEGIES, k, mean, playWeek, type WeekRow } from './p22-week';

describe('P22 restocking again after the campaigns start', { timeout: 300_000 }, () => {
  // The suggestion covers the guests of a campaign started this morning, which helps the spenders most.
  const of = (d: Difficulty, name: string) => SHARE_SEEDS.map((seed) => playWeek(d, seed, { ...STRATEGIES[name]!, hireFirst: true, restockAgain: true, newItems: true }));
  const share = (rows: readonly WeekRow[]) => rows.filter((r) => r.trophies === 3).length / rows.length;

  it.each(DIFFICULTIES)('%s: careful play still wins over hiring everyone and running every campaign', (d) => {
    const good = HIRING.map((name) => of(d, name));
    const best = Math.max(...good.map((rows) => mean(rows, 'profit')));
    console.log(`${d}, restock again: b–e 3 cups in ${(100 * share(good.flat())).toFixed(1)}% of games, best profit ${k(best)}`);
    if (d === 'normal') {
      expect(share(good.flat())).toBeGreaterThanOrEqual(NORMAL_SHARE[0]);
      expect(share(good.flat())).toBeLessThanOrEqual(NORMAL_SHARE[1]);
    }
    for (const name of SPENDERS) {
      const bad = of(d, name);
      console.log(`${d}, restock again: ${name} 3 cups in ${(100 * share(bad)).toFixed(0)}%, profit ${k(mean(bad, 'profit'))}`);
      expect(share(bad) * bad.length, name).toBeLessThanOrEqual(SPENDER_THREE_CUPS[d][name]);
      if (name === BAD) expect(share(bad), name).toBeLessThan(share(good.flat()));
      expect(mean(bad, 'profit'), name).toBeLessThan(best);
    }
  });
});
