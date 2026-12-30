import { expect, it } from 'vitest';
import { SHOPS, TABLE } from './street';
import { cups, expectTrueNumbers, isPair, rowsOf, streetSuite, topWay, type Wanted } from './street-suite';

const NAMES = Object.keys(SHOPS);
/** Shops of other sizes whose weeks are played with each way; street-players.sim.ts does the good player's and the one that stops. */
const PLAYED_EACH_WAY = ['two_staff', 'no_server'];

streetSuite('six shops with the same two stories', NAMES.flatMap((bot): Wanted[] => [[bot, 'normal', PLAYED_EACH_WAY.includes(bot) ? 'ways' : true], [`${bot}_table`, 'normal']]), (plays) => {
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

  it('the good player gets as many 3-cup weeks from reading the shop as from knowing the table, two-story weeks', () => {
    const got = (bot: string) => cups(rowsOf(plays(bot), 5, 12, isPair), 3);
    expect(got('good')).toBeGreaterThanOrEqual(got('good_table'));
  });

  it('played for real, the way the Monday numbers point at earns nearly the most in a small shop too', () => {
    for (const bot of PLAYED_EACH_WAY) expectTrueNumbers(plays(bot));
  });
});
