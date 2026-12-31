import { describe, expect, it } from 'vitest';
import type { Difficulty } from '../../src/sim/types';
import { BAD, DIFFICULTIES, HIRING, NORMAL_SHARE, SEEDS, SENSIBLE, SHARE_SEEDS, SPENDERS, SPENDER_THREE_CUPS, STRATEGIES, k, mean, playWeek, type WeekRow } from './p22-week';

/**
 * Careful play (a–e) against hiring everyone and running every campaign (f) in
 * one morning order, with the starter menu or with each new item on sale. Four
 * test files call it, one per setup (docs/reports/week1-balance.md).
 */

/**
 * a–e games with 3 cups of 30 per difficulty, [restock first, hire first],
 * with the starter menu only; kept within ±5. Measured with the week 1 goals
 * set after campaigns stopped adding up and baristas began to share the
 * machines. Before, restock first was 16 / 7 / 1 (E-03): those goals were met
 * without selling a single new item.
 */
const THREE_CUPS: Readonly<Record<Difficulty, readonly [number, number]>> = { easy: [3, 13], normal: [0, 2], hard: [0, 1] };
/**
 * The same with each new item on sale the morning it opens (#214). Before,
 * restock first was 24 / 24 / 9, where 24 is every game of b–e: a_basic, who
 * hires nobody, never gets 3 cups.
 */
const THREE_CUPS_NEW_ITEMS: Readonly<Record<Difficulty, readonly [number, number]>> = { easy: [18, 24], normal: [9, 14], hard: [5, 12] };
const CUPS_BAND = 5;

type PlayNamed = (d: Difficulty, name: string, seed: number) => WeekRow;

/** Declares the tests of one setup. A file that has already played these weeks hands them over as `play`. */
export function describeMorningOrder(
  hireFirst: boolean,
  newItems: boolean,
  play: PlayNamed = (d, name, seed) => playWeek(d, seed, { ...STRATEGIES[name]!, hireFirst, newItems }),
): void {
  const label = hireFirst ? 'hire then restock' : 'restock then hire';
  const played = new Map<string, WeekRow>();
  /** The week of a named strategy, played once. */
  const week: PlayNamed = (d, name, seed) => {
    const key = `${d}/${name}/${seed}`;
    let row = played.get(key);
    if (!row) played.set(key, (row = play(d, name, seed)));
    return row;
  };
  const weeks = (d: Difficulty, names: readonly string[], seeds: readonly number[]): WeekRow[] => names.flatMap((name) => seeds.map((seed) => week(d, name, seed)));
  const threeCups = (rows: readonly WeekRow[]) => rows.filter((r) => r.trophies === 3).length;
  const counts = newItems ? THREE_CUPS_NEW_ITEMS : THREE_CUPS;

  describe(`P22 ${label}, ${newItems ? 'each new item on sale the morning it opens (#214)' : 'the starter menu'}: careful play against hiring everyone and running every campaign`, { timeout: 300_000 }, () => {
    it('never bankrupts a–e, and keeps their 3-cup game count within 5 of the measured one', () => {
      for (const d of DIFFICULTIES) {
        const rows = weeks(d, SENSIBLE, SEEDS);
        const three = threeCups(rows);
        const measured = counts[d][hireFirst ? 1 : 0];
        console.log(`${d}, ${label}, new items ${newItems ? 'on' : 'off'}: a–e 3 cups in ${three}/${rows.length} games (measured: ${measured})`);
        expect(rows.filter((r) => r.bankrupt), d).toEqual([]);
        expect(Math.abs(three - measured), d).toBeLessThanOrEqual(CUPS_BAND);
      }
    });

    if (!newItems) {
      it('gives f less profit than the best of a–e, and 3 cups in at most 1 of 6 Easy games and no other', () => {
        for (const d of DIFFICULTIES) {
          const bad = weeks(d, [BAD], SEEDS);
          const best = Math.max(...SENSIBLE.map((name) => mean(weeks(d, [name], SEEDS), 'profit')));
          console.log(`${d}, ${label}: profit of f ${k(mean(bad, 'profit'))}, best of a–e ${k(best)}; f 3 cups in ${threeCups(bad)}/${bad.length}`);
          expect(mean(bad, 'profit'), d).toBeLessThan(best);
          expect(threeCups(bad), d).toBeLessThanOrEqual(d === 'easy' ? 1 : 0);
        }
      });
      return;
    }

    it('gives b–e 3 cups in 50–75% of Normal games, no less on Easy, no more but some on Hard', () => {
      const share = (d: Difficulty) => {
        const rows = weeks(d, HIRING, SHARE_SEEDS);
        return threeCups(rows) / rows.length;
      };
      const [easy, normal, hard] = [share('easy'), share('normal'), share('hard')];
      console.log(`${label}: b–e with new items get 3 cups in ${[easy, normal, hard].map((x) => `${(100 * x).toFixed(1)}%`).join(' / ')} of games`);
      expect(normal).toBeGreaterThanOrEqual(NORMAL_SHARE[0]);
      expect(normal).toBeLessThanOrEqual(NORMAL_SHARE[1]);
      expect(easy).toBeGreaterThanOrEqual(normal);
      expect(hard).toBeLessThanOrEqual(normal);
      expect(hard).toBeGreaterThan(0);
    });

    it('gives f 3 cups less often than b–e on each difficulty, and keeps both spenders under SPENDER_THREE_CUPS', () => {
      for (const d of DIFFICULTIES) {
        const good = weeks(d, HIRING, SHARE_SEEDS);
        for (const name of SPENDERS) {
          const bad = weeks(d, [name], SHARE_SEEDS);
          console.log(`${d}, ${label}, new items on: ${name} 3 cups in ${threeCups(bad)}/${bad.length}, b–e in ${threeCups(good)}/${good.length}`);
          expect(threeCups(bad), `${d}, ${name}`).toBeLessThanOrEqual(hireFirst ? SPENDER_THREE_CUPS[d][name] : 0);
          if (name === BAD) expect(threeCups(bad) / bad.length, d).toBeLessThan(threeCups(good) / good.length);
        }
      }
    });

    it('gives both spenders less real profit than the best of a–e, though they sell more on Easy and Normal when they hire first', () => {
      for (const d of DIFFICULTIES) {
        const of = (name: string, key: 'profit' | 'revenue') => mean(weeks(d, [name], SEEDS), key);
        const best = Math.max(...SENSIBLE.map((name) => of(name, 'profit')));
        for (const name of SPENDERS) {
          console.log(`${d}, ${label}, new items on: ${name} revenue ${k(of(name, 'revenue'))}, profit ${k(of(name, 'profit'))}, best profit of a–e ${k(best)}`);
          expect(of(name, 'profit'), `${d}, ${name}`).toBeLessThan(best);
          // On Hard they go bankrupt before the week ends.
          if (hireFirst && d !== 'hard') expect(of(name, 'revenue'), `${d}, ${name}`).toBeGreaterThan(Math.max(...SENSIBLE.map((s) => of(s, 'revenue'))));
        }
      }
    });
  });
}
