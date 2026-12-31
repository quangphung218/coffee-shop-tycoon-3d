import { describe, expect, it } from 'vitest';
import type { Difficulty } from '../../src/sim/types';
import { SEEDS, STRATEGIES, WEEKS, k, markdownTable, mean, playWeeks, type WeekRow } from './p23-weeks';

/**
 * P23 long-run economy: plays 8 weeks (56 days) per difficulty × strategy ×
 * seed and prints one row per week. Asserts the hard invariants (money never
 * below zero, same seed → same numbers, no bankruptcy) and the two P23
 * targets: the spender still has an upgrade to buy at the end of week 3, and
 * the basic strategy cannot take 3 cups in week 2. E-07 and E-11 add the score
 * curve of weeks 1–8 (upgrade cost spread over upgradeAmortizeWeeks from
 * week 1, goals on weekGoalMult): the spender scores at least the basic
 * strategy every week and never drops more than 10 points from one week to
 * the next, steady play (b_steady) takes 2 cups in most weeks, the basic
 * strategy keeps a cup through week 8, and the spender reaches 3 cups in
 * weeks 5–8. E-12 makes b_steady a relaxed player who spends at most half the
 * spender and does not take 3 cups every week 5–8. Read in
 * docs/reports/p23-long-economy.md. These run without street stories (#268);
 * the last block plays the same strategies with them.
 *
 * One test file per difficulty (p23-long-run*.test.ts), so they run side by side.
 */
export function describeLongRun(d: Difficulty): void {
  describe(`P23 long run on ${d}: 56 days × strategies a/c/b_steady`, { timeout: 600_000 }, () => {
    const runs = new Map<string, WeekRow[][]>();
    for (const [name, s] of Object.entries(STRATEGIES)) runs.set(`${d}/${name}`, SEEDS.map((seed) => playWeeks(d, seed, s)));

    it('prints a table per week (mean of the seeds) and per seed', () => {
      const head = ['difficulty', 'strategy', 'week', 'revenue', 'profit', 'spent', 'reward', 'endMoney', 'level', 'xp', 'buyable', 'left', 'stars', 'score', 'cups', 'tickets'];
      const meanBody: string[][] = [];
      const seedBody: string[][] = [];
      for (const [key, perSeed] of runs) {
        for (let w = 0; w < WEEKS; w++) {
          const rows = perSeed.map((r) => r[w]!);
          const m = (f: (r: WeekRow) => number) => mean(rows.map(f));
          meanBody.push([
            ...key.split('/'),
            String(w + 1),
            k(m((r) => r.revenue)),
            k(m((r) => r.profit)),
            k(m((r) => r.spent)),
            k(m((r) => r.reward)),
            k(m((r) => r.endMoney)),
            m((r) => r.level).toFixed(1),
            m((r) => r.xp).toFixed(0),
            m((r) => r.buyable).toFixed(1),
            m((r) => r.left).toFixed(1),
            m((r) => r.stars).toFixed(2),
            m((r) => r.score).toFixed(1),
            m((r) => r.cups).toFixed(2),
            m((r) => r.tickets).toFixed(1),
          ]);
          perSeed.forEach((r, i) => {
            const row = r[w]!;
            seedBody.push([
              ...key.split('/'),
              String(SEEDS[i]),
              String(row.week),
              k(row.revenue),
              k(row.revenueTarget),
              k(row.scoreProfit),
              k(row.profitTarget),
              k(row.endMoney),
              String(row.level),
              String(row.buyable),
              String(row.left),
              row.stars.toFixed(1),
              String(row.score),
              String(row.cups),
              String(row.tickets),
            ]);
          });
        }
      }
      console.log(`Mean of seeds ${SEEDS.join(', ')}\n${markdownTable(head, meanBody)}`);
      console.log(`Per seed\n${markdownTable(['difficulty', 'strategy', 'seed', 'week', 'revenue', 'goal', 'scoreProfit', 'profitTarget', 'endMoney', 'level', 'buyable', 'left', 'stars', 'score', 'cups', 'tickets'], seedBody)}`);
      const scores = [...runs].flatMap(([key, perSeed]) =>
        perSeed.map((rows, i) => [...key.split('/'), String(SEEDS[i]), ...rows.map((r) => `${r.score}/${r.cups}`)]),
      );
      console.log(`Score/cups per week\n${markdownTable(['difficulty', 'strategy', 'seed', ...Array.from({ length: WEEKS }, (_, w) => `w${w + 1}`)], scores)}`);
      for (const perSeed of runs.values()) for (const rows of perSeed) expect(rows.map((r) => r.week)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    });

    it('never lets the money drop below zero', () => {
      for (const [key, perSeed] of runs) {
        perSeed.forEach((rows, i) => expect(Math.min(...rows.map((r) => r.minMoney)), `${key} seed ${SEEDS[i]}`).toBeGreaterThanOrEqual(0));
      }
    });

    it('gives the same numbers when a seed is played again', () => {
      for (const [name, s] of Object.entries(STRATEGIES)) {
        expect(playWeeks(d, SEEDS[0]!, s), `${d}/${name}`).toEqual(runs.get(`${d}/${name}`)![0]);
      }
    });

    it('leaves the spender at least one upgrade below its top level at the end of week 3', () => {
      runs.get(`${d}/c_spend`)!.forEach((rows, i) => expect(rows[2]!.left, `${d} seed ${SEEDS[i]}`).toBeGreaterThanOrEqual(1));
    });

    it('leaves the spender something to buy at the end of every week up to week 3 (E-05)', () => {
      runs.get(`${d}/c_spend`)!.forEach((rows, i) => {
        for (const row of rows.slice(0, 3)) expect(row.buyable, `${d} seed ${SEEDS[i]} week ${row.week}`).toBeGreaterThan(0);
      });
    });

    it('has the spender spend at least 20% of the week’s profit in weeks 3 and 4 (E-05)', () => {
      runs.get(`${d}/c_spend`)!.forEach((rows, i) => {
        for (const row of rows.slice(2, 4)) expect(row.spent, `${d} seed ${SEEDS[i]} week ${row.week}`).toBeGreaterThanOrEqual(0.2 * row.profit);
      });
    });

    it('still leaves the spender richer than the basic strategy at the end of week 4 (E-05)', () => {
      const basic = runs.get(`${d}/a_basic`)!;
      runs.get(`${d}/c_spend`)!.forEach((rows, i) => {
        expect(rows[3]!.endMoney, `${d} seed ${SEEDS[i]}`).toBeGreaterThan(basic[i]![3]!.endMoney);
      });
    });

    it('keeps 3 cups out of reach of the basic strategy in week 2', () => {
      runs.get(`${d}/a_basic`)!.forEach((rows, i) => expect(rows[1]!.cups, `${d} seed ${SEEDS[i]}`).toBeLessThan(3));
    });

    it('scores the spender at least as high as the basic strategy in every week 1–8 (E-11)', () => {
      const basic = runs.get(`${d}/a_basic`)!;
      runs.get(`${d}/c_spend`)!.forEach((rows, i) => {
        for (const row of rows) expect(row.score, `${d} seed ${SEEDS[i]} week ${row.week}`).toBeGreaterThanOrEqual(basic[i]![row.week - 1]!.score);
      });
    });

    it('never drops the spender more than 10 points from one week to the next from week 2 (E-11)', () => {
      runs.get(`${d}/c_spend`)!.forEach((rows, i) => {
        for (let w = 2; w < rows.length; w++) {
          expect(rows[w]!.score, `${d} seed ${SEEDS[i]} weeks ${w}→${w + 1}`).toBeGreaterThanOrEqual(rows[w - 1]!.score - 10);
        }
      });
    });

    it('gives steady play 2 cups or more in at least 75% of its week 2–8 games per difficulty (E-11)', () => {
      const games = runs.get(`${d}/b_steady`)!.flatMap((rows) => rows.slice(1));
      const two = games.filter((r) => r.cups >= 2).length;
      console.log(`${d}: b_steady 2+ cups in ${two}/${games.length} week 2–8 games`);
      expect(two, d).toBeGreaterThanOrEqual(0.75 * games.length);
    });

    it('keeps steady play’s upgrade spend over weeks 1–8 at most half the spender’s per difficulty (E-12)', () => {
      const total = (key: string) => runs.get(key)!.flatMap((rows) => rows).reduce((s, r) => s + r.spent, 0);
      const steady = total(`${d}/b_steady`);
      const spend = total(`${d}/c_spend`);
      console.log(`${d}: b_steady spent ${k(steady)} = ${((100 * steady) / spend).toFixed(0)}% of c_spend ${k(spend)}`);
      expect(steady, d).toBeLessThanOrEqual(0.5 * spend);
    });

    // 3 cups needs optimizing: the spender reaches them, steady play does not take them every week (E-12).
    it('lets the spender reach 3 cups in weeks 5–8 and keeps steady play below 3 cups in some of them per difficulty (E-11, E-12)', () => {
      for (const name of ['c_spend', 'b_steady']) {
        const games = runs.get(`${d}/${name}`)!.flatMap((rows) => rows.slice(4, 8));
        const three = games.filter((r) => r.cups === 3).length;
        console.log(`${d}: ${name} 3 cups in ${three}/${games.length} week 5–8 games`);
        if (name === 'c_spend') expect(three, `${d}/${name}`).toBeGreaterThan(0);
        else expect(three, `${d}/${name}`).toBeLessThan(games.length);
      }
    });

    // Week 1 keeps the WEEK_GOALS measured by p22, which a spread upgrade charge lets c_spend and b_steady top at 106% (E-11).
    it('scores 100 from week 2 only when the revenue reaches 120% of its target (E-07)', () => {
      for (const [key, perSeed] of runs) {
        perSeed.forEach((rows, i) => {
          for (const row of rows.filter((r) => r.week >= 2 && r.score === 100)) {
            expect(row.revenue, `${key} seed ${SEEDS[i]} week ${row.week}`).toBeGreaterThanOrEqual(row.revenueTarget * 1.2);
          }
        });
      }
    });

    it('keeps the basic strategy at 1 cup or more in weeks 2–8, never gaining cups (E-07, E-11)', () => {
      runs.get(`${d}/a_basic`)!.forEach((rows, i) => {
        const cups = rows.slice(1).map((r) => r.cups);
        for (const c of cups) expect(c, `${d} seed ${SEEDS[i]} cups ${cups.join(',')}`).toBeGreaterThanOrEqual(1);
        for (let w = 1; w < cups.length; w++) expect(cups[w], `${d} seed ${SEEDS[i]} cups ${cups.join(',')}`).toBeLessThanOrEqual(cups[w - 1]!);
      });
    });

    // Tem earned = held + spent (a new game starts at 0). The spender spends at least half by the end of week 4, steady play a quarter (E-13).
    it('has the spender spend ≥50% and steady play ≥25% of the Tem earned by the end of week 4 (E-13)', () => {
      const MIN_SHARE: Record<string, number> = { c_spend: 0.5, b_steady: 0.25 };
      const body: string[][] = [];
      const checks: { label: string; spent: number; min: number }[] = [];
      for (const name of Object.keys(STRATEGIES)) {
        runs.get(`${d}/${name}`)!.forEach((rows, i) => {
          const row = rows[3]!;
          const earned = row.tickets + row.ticketsSpent;
          body.push([d, name, String(SEEDS[i]), String(earned), String(row.ticketsSpent), earned ? `${Math.round((100 * row.ticketsSpent) / earned)}%` : '-']);
          const share = MIN_SHARE[name];
          if (share !== undefined) checks.push({ label: `${d}/${name} seed ${SEEDS[i]} earned ${earned}`, spent: row.ticketsSpent, min: share * earned });
        });
      }
      console.log(`Tem by the end of week 4\n${markdownTable(['difficulty', 'strategy', 'seed', 'earned', 'spent', 'share'], body)}`);
      for (const c of checks) expect(c.spent, c.label).toBeGreaterThanOrEqual(c.min);
    });

    it('never goes bankrupt (E-07)', () => {
      for (const [key, perSeed] of runs) {
        perSeed.forEach((rows, i) => expect(rows.some((r) => r.bankrupt), `${key} seed ${SEEDS[i]}`).toBe(false));
      }
    });
  });

  /**
   * The same strategies with the street stories on (#268). The curve above
   * belongs to goals fixed by the week number: a score that never falls by more
   * than 10 points, cups that never rise, a big shop ahead of a small one. With
   * stories the goal follows the shop and the week, so the score of a player who
   * picks no way goes up in a week with a crowd and down in one with a rival.
   * What has to hold is that such a player lives on, and that picking pays.
   */
  describe(`P23 long run with street stories on ${d}: 56 days, no way to sell picked, and one read from the Monday numbers`, { timeout: 600_000 }, () => {
    const played = new Map<string, WeekRow[][]>();
    /** The games of a strategy over the seeds, played once. */
    const play = (name: string, reads: boolean): WeekRow[][] => {
      let games = played.get(`${name}/${reads}`);
      if (!games) played.set(`${name}/${reads}`, (games = SEEDS.map((seed) => playWeeks(d, seed, { ...STRATEGIES[name]!, reads }, true))));
      return games;
    };
    const cups = (perSeed: WeekRow[][]) => perSeed.flatMap((rows) => rows.slice(2)).reduce((sum, r) => sum + r.cups, 0);

    it(`${d}: a player who picks no way keeps the shop, earns every week and gets a cup in each`, () => {
      for (const name of ['a_basic', 'b_steady']) {
        play(name, false).forEach((rows, i) => {
          const label = `${name} seed ${SEEDS[i]}`;
          expect(rows, label).toHaveLength(WEEKS);
          for (const [w, row] of rows.entries()) {
            expect(row.bankrupt, `${label} week ${row.week}`).toBe(false);
            expect(row.minMoney, `${label} week ${row.week}`).toBeGreaterThanOrEqual(0);
            expect(row.profit, `${label} week ${row.week}`).toBeGreaterThan(0);
            if (w > 0) expect(row.endMoney, `${label} week ${row.week}`).toBeGreaterThan(rows[w - 1]!.endMoney);
            expect(row.cups, `${label} week ${row.week}`).toBeGreaterThanOrEqual(1);
          }
        });
      }
    });

    it(`${d}: reading the Monday numbers gives steady play more cups and more money`, () => {
      const [none, reads] = [play('b_steady', false), play('b_steady', true)];
      console.log(`${d}: b_steady cups in weeks 3-8, ${cups(none)} without a way, ${cups(reads)} reading the numbers, of ${3 * 6 * SEEDS.length}`);
      expect(cups(reads)).toBeGreaterThan(cups(none));
      reads.forEach((rows, i) => expect(rows.at(-1)!.endMoney, `seed ${SEEDS[i]}`).toBeGreaterThan(none[i]!.at(-1)!.endMoney));
    });
  });
}
