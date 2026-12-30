import { expect, it } from 'vitest';
import { SHOPS, TABLE } from './street';
import { cups, isPair, rowsOf, streetSuite, topWay } from './street-suite';

const NAMES = Object.keys(SHOPS);

streetSuite('six shops with the same two stories', NAMES.flatMap((bot) => [[bot, 'normal'], [`${bot}_table`, 'normal']] as const), (plays) => {
  it('one way is best in at most 60% of the two-story weeks, and in 80% of those with the same pair', () => {
    const pairs = NAMES.flatMap((bot) => rowsOf(plays(bot), 5, 12, isPair));
    expect(topWay(pairs)).toBeLessThanOrEqual(0.6);
    for (const key of ['rival,rush', 'feast,rival', 'feast,rush']) expect(topWay(pairs.filter((r) => r.key === key)), key).toBeLessThanOrEqual(0.8);
  });

  it('the player who knows the table picks the way that wins most often for each pair', () => {
    const pairs = NAMES.flatMap((bot) => rowsOf(plays(bot), 5, 12, isPair));
    for (const key of ['rival,rush', 'feast,rival', 'feast,rush']) {
      const rows = pairs.filter((r) => r.key === key);
      const wins = (way: string) => rows.filter((r) => r.best === way).length;
      for (const way of ['soft', 'high', 'hands']) expect(wins(TABLE[key]!), `${key}, ${way}`).toBeGreaterThanOrEqual(wins(way));
    }
  });

  it('reading the shop gives 3 cups in 10 points more of the two-story weeks than knowing which way often wins', () => {
    const got = (suffix: string) => cups(NAMES.flatMap((bot) => rowsOf(plays(bot + suffix), 5, 12, isPair)), 3);
    expect(got('') - got('_table')).toBeGreaterThanOrEqual(0.1);
  });
});
