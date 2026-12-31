// @long-game
import { describe, expect, it } from 'vitest';
import { DIFFICULTIES as DIFFICULTY_DEFS } from '../../src/sim/data/difficulty';
import { WEEK_GOALS } from '../../src/sim/data/week';
import { describeMorningOrder } from './p22-order';
import { BAD, DIFFICULTIES, FORMAT, NUMERIC, SEEDS, SENSIBLE, STRATEGIES, k, markdownTable, mean, playWeek, type WeekRow } from './p22-week';

/**
 * P22 economy audit: plays a 7-day week per difficulty × strategy × seed and
 * prints the averages. Asserted: same seed → same numbers, money pressure
 * (sensible play a–e never goes bankrupt and never below zero on Easy, but
 * comes near the floor on Hard; bad play f goes bankrupt on at least half the
 * Hard seeds and falls into debt on every Normal seed), and the week score telling play apart (profit counts, Hard is
 * harder than Normal, high price beats tools-only on some seeds but not all);
 * the rest of the balance is read from the printed table
 * (docs/reports/p22-economy.md).
 *
 * The p22-strategies-*.test.ts files next to this one hold the other setups,
 * one a file so they run side by side: hiring before the restock, new items on
 * sale, both, a second restock, and the advice of the game. p22-week.ts plays
 * the week and p22-order.ts holds what each morning order asks for.
 */

/** Profit lead over the same seed that counts as clearly more profitable. */
const CLEAR_PROFIT_LEAD = 1_500_000;
/** On Hard, some a–e strategy's lowest money falls below this share of the starting money. */
const HARD_LOW_SHARE = 0.3;
const SEED_HEAD = ['difficulty', 'strategy', 'seed', 'revenue', 'profit', 'minMoney', 'cups', 'abandon', 'stars', 'score', 'trophies', 'flatDays', 'toolDays', 'endMoney', 'bankrupt'];

const runs = new Map<string, WeekRow[]>();

describe('P22 strategies: 3 difficulties × 7 strategies × 6 seeds', { timeout: 300_000 }, () => {
  for (const d of DIFFICULTIES) {
    for (const [name, s] of Object.entries(STRATEGIES)) runs.set(`${d}/${name}`, SEEDS.map((seed) => playWeek(d, seed, s)));
  }

  it('prints the mean and per-seed tables', () => {
    const meanBody = [...runs].map(([key, rows]) => [...key.split('/'), ...NUMERIC.map((n) => FORMAT[n](mean(rows, n)))]);
    console.log(`Mean of seeds ${SEEDS.join(', ')}\n${markdownTable(['difficulty', 'strategy', ...NUMERIC], meanBody)}`);
    console.log(`Per seed\n${markdownTable(SEED_HEAD, seedRows())}`);
    expect(meanBody).toHaveLength(DIFFICULTIES.length * Object.keys(STRATEGIES).length);
  });

  const seedRows = () => [...runs].flatMap(([key, rows]) =>
    rows.map((r, i) => [
      ...key.split('/'),
      String(SEEDS[i]),
      k(r.revenue),
      k(r.profit),
      k(r.minMoney),
      String(r.cups),
      `${r.abandonPct.toFixed(1)}%`,
      r.stars.toFixed(2),
      String(r.score),
      String(r.trophies),
      String(r.flatDays),
      r.toolDays.join(',') || '-',
      k(r.endMoney),
      r.bankrupt ? `day ${r.days}` : '-',
    ]),
  );

  it('never bankrupts a–e on any difficulty', () => {
    for (const d of DIFFICULTIES) {
      for (const name of SENSIBLE) runs.get(`${d}/${name}`)!.forEach((r, i) => expect(r.bankrupt, `${d}/${name} seed ${SEEDS[i]}`).toBe(false));
    }
  });

  it('never lets a–e money drop below zero on Easy', () => {
    for (const name of SENSIBLE) runs.get(`easy/${name}`)!.forEach((r, i) => expect(r.minMoney, `${name} seed ${SEEDS[i]}`).toBeGreaterThanOrEqual(0));
  });

  it('brings some a–e strategy below 30% of the starting money on Hard', () => {
    const floor = DIFFICULTY_DEFS.hard.startMoney * HARD_LOW_SHARE;
    const lowest = SENSIBLE.map((name) => Math.min(...runs.get(`hard/${name}`)!.map((r) => r.minMoney)));
    console.log(`hard: lowest money of a–e ${lowest.map(k).join(' / ')} (30% of start: ${k(floor)})`);
    expect(Math.min(...lowest)).toBeLessThan(floor);
  });

  // Normal was bankrupt on 6 of 6 seeds while campaigns added up: the crowd they brought emptied the
  // shelves and sank the rating. With only the strongest campaign counting it is 0 of 6, so Normal asks
  // for what is still true on every seed: f falls into debt and stays below 2 cups.
  it('bankrupts f on at least half the seeds on Hard, and puts it in debt below 2 cups on every Normal seed', () => {
    for (const d of DIFFICULTIES) {
      const rows = runs.get(`${d}/${BAD}`)!;
      const broke = rows.filter((r) => r.bankrupt).length;
      console.log(`${d}: f bankrupt in ${broke}/${SEEDS.length} seeds, lowest money ${rows.map((r) => k(r.minMoney)).join(' / ')}`);
      if (d === 'hard') expect(broke, d).toBeGreaterThanOrEqual(SEEDS.length / 2);
      if (d === 'normal') {
        rows.forEach((r, i) => {
          expect(r.minMoney, `${d} seed ${SEEDS[i]}`).toBeLessThan(0);
          expect(r.trophies, `${d} seed ${SEEDS[i]}`).toBeLessThan(2);
        });
      }
    }
  });

  // Week 1 spreads tools over upgradeAmortizeWeeks like later weeks (E-11): only a share of their price
  // counts, so hiring alone no longer leads hiring plus tools by CLEAR_PROFIT_LEAD on the profit the
  // score counts (it is under 1.000.000đ on every seed). Profit still counts: on Easy the tools earn more
  // than their share and hiring plus tools scores higher on every seed.
  it('scores hiring plus tools above hiring alone on Easy, where the tools pay their week-1 share (E-11)', () => {
    for (const d of DIFFICULTIES) {
      const b = runs.get(`${d}/b_hire`)!;
      const c = runs.get(`${d}/c_tools`)!;
      SEEDS.forEach((seed, i) => {
        console.log(`${d} seed ${seed}: score profit/score b ${k(b[i]!.scoreProfit)}/${b[i]!.score} · c ${k(c[i]!.scoreProfit)}/${c[i]!.score}`);
        expect(b[i]!.scoreProfit - c[i]!.scoreProfit, `${d} seed ${seed}`).toBeLessThan(CLEAR_PROFIT_LEAD);
      });
    }
    const easyB = runs.get('easy/b_hire')!;
    const easyC = runs.get('easy/c_tools')!;
    SEEDS.forEach((seed, i) => expect(easyC[i]!.score, `easy seed ${seed}`).toBeGreaterThan(easyB[i]!.score));
  });

  // A "win" for d is a seed where its week score beats c's on the same seed.
  it('makes high price a trade-off: d beats c on some seeds but not on all, per difficulty', () => {
    for (const d of DIFFICULTIES) {
      const c = runs.get(`${d}/c_tools`)!;
      const dRows = runs.get(`${d}/d_high_price`)!;
      const wins = SEEDS.filter((_, i) => dRows[i]!.score > c[i]!.score).length;
      console.log(`${d}: d beats c on score in ${wins}/${SEEDS.length} seeds`);
      expect(wins, `${d} d wins at least once`).toBeGreaterThanOrEqual(1);
      expect(wins, `${d} d does not win every seed`).toBeLessThan(SEEDS.length);
    }
  });

  it('keeps 3 cups out of reach for some strategy on Hard', () => {
    const hard = [...runs].filter(([key]) => key.startsWith('hard/')).flatMap(([, rows]) => rows);
    expect(hard.every((r) => r.trophies === 3)).toBe(false);
    expect(SENSIBLE.some((name) => runs.get(`hard/${name}`)!.some((r) => r.trophies < 3))).toBe(true);
  });

  it('asks Hard for at least the revenue of Normal', () => {
    expect(WEEK_GOALS.hard.revenue).toBeGreaterThanOrEqual(WEEK_GOALS.normal.revenue);
  });

  it('scores Hard below Normal and the basic strategy below the hiring ones', () => {
    for (const name of SENSIBLE) {
      expect(mean(runs.get(`hard/${name}`)!, 'score'), name).toBeLessThan(mean(runs.get(`normal/${name}`)!, 'score'));
    }
    for (const d of DIFFICULTIES) {
      expect(mean(runs.get(`${d}/a_basic`)!, 'score'), d).toBeLessThan(mean(runs.get(`${d}/b_hire`)!, 'score'));
    }
  });

  it('gives the same numbers when a seed is played again', () => {
    for (const d of DIFFICULTIES) {
      for (const [name, s] of Object.entries(STRATEGIES)) {
        SEEDS.forEach((seed, i) => expect(playWeek(d, seed, s), `${d}/${name} seed ${seed}`).toEqual(runs.get(`${d}/${name}`)![i]));
      }
    }
  });
});

// These strategies restock before they hire and sell the starter menu: the weeks above.
describeMorningOrder(false, false, (d, name, seed) => runs.get(`${d}/${name}`)![SEEDS.indexOf(seed)]!);
