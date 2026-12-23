import { afterAll, describe, expect, it } from 'vitest';
import { weekIndex } from '../../src/sim/progression';
import type { Difficulty } from '../../src/sim/types';
import { STRATEGIES, WEEKS, allStylesWeek, avgScore, inWeeks, pct, playWeeks, share, styleSeasons, summary, type DayHook, type StrategyName, type WeekRow, type WeekRows } from './run';

/**
 * E-19 40-week sim for one difficulty and some seeds: 1 and 42 in
 * normal.sim.ts and easy.sim.ts, 7 and 2026 in normal2.sim.ts and
 * easy2.sim.ts, which vitest runs side by side under `npm run sim:long` (the
 * *.sim.ts name keeps them out of `npm run check`); hard.sim.ts only with
 * LONGSIM_HARD=1. Prints one line per seed and strategy: cups, avg score and
 * challenge completion are reported only.
 * Asserted (not on Hard): the E-16 bots never go bankrupt, b_steady opens
 * every challenge-gated style before week 30 on seeds 1 and 42,
 * `determinismSeed` replayed gives the same challenges and goals, and the
 * E-21 promise on every seed (assertPromise). E-22: b_steady2's regular
 * milestones spread over the weeks on every seed (assertMilestones), and
 * replayed come in the same order. E-24: a2 and a_manage (no upgrades) get
 * 3 cups in at most 10% of weeks 21-40; challenges-normal.sim.ts and
 * challenges-easy.sim.ts hold the mean challenge completion of weeks 21-40
 * over the 4 seeds to CHALLENGE_BANDS (challengeBands). E-26, Normal only:
 * b2_styles ends week 40 with at most STYLES_TEM_END_MAX Tem and bought
 * styles in at least STYLES_SEASONS_MIN seasons (assertStyles); the Tem held
 * each week by b_steady2 and b2_styles is printed. E-28 (assertPromise):
 * b2_hi (High once in week 9) gets 3 cups in at most 30% of weeks 21-40 and
 * b2_hi_weekly (High renewed every 7 days) in at least 70% on the mean over
 * seeds 1/42/7/2026 (threeCupMeans). E-29: the 4-seed mean 3-cup share of
 * b2_train, b2_wage_train, b2_nodecor, d_manage and c4_set is held to
 * THREE_CUP_MEANS (threeCupMeans, run from the means-*.sim.ts files); longSim
 * leaves those E-29 bots out (MEAN_ONLY). PO v0.47.1 việc 3: b2_nodecor is
 * also held both ways over weeks 9-40 (TWO_WAY_MEANS): 3 cups in at most 20%
 * and below 2 cups in at most 10% of the weeks. PO v0.47.1 việc 1: so are
 * b2_train, b2_wage_train and b2_spend_train (every upgrade plus training,
 * at most 30% 3-cup weeks), since training scales the goal. #131: the
 * per-item price bots (every item at 130%, 150%, 70%; means-price-*.sim.ts)
 * are held both ways the same way (THREE_CUP_MEANS, TWO_WAY_MEANS). d_two_baristas
 * (means-crew-*.sim.ts), the one bot with two baristas, stays managed play.
 */

/** Node's stdout and env (the tsconfig has no Node types); vitest drops console output of afterAll here. */
declare const process: { stdout: { write(text: string): boolean }; env: Record<string, string | undefined> };

/** Seeds the style unlock is asserted on (E-19); the others are reported only. */
const STYLE_SEEDS = [1, 42];
/** The E-16 bots, which must stay solvent; the E-21 bots are measured only. */
const BASELINE: readonly StrategyName[] = ['c_spend', 'b_steady'];
const STYLES_BEFORE_WEEK = 30;
/** Steady play (b_steady2): weeks 21-40 mostly exactly 2 cups (E-21); 1-staff b_steady is reported only. */
const STEADY_TWO_CUPS_MIN = 0.7;
const STEADY_THREE_CUPS_MAX = 0.3;
const STEADY_BELOW_TWO_MAX = 0.1;
/** Managed play: weeks 21-40 mostly 3 cups, and well above b_steady2's average score. */
const MANAGE_THREE_CUPS_MIN = 0.7;
const MANAGE_SCORE_LEAD = 8;
/** E-24: shops that never upgrade (a2, a_manage) get 3 cups in at most 10% of weeks 21-40 (level floor). */
const NO_UPGRADE: readonly StrategyName[] = ['a2', 'a_manage'];
const NO_UPGRADE_THREE_CUPS_MAX = 0.1;
/** E-28: High lasts 7 days. Set once in week 9 (b2_hi) it lifts few late weeks to 3 cups; kept up every week (b2_hi_weekly) it does most. */
const HI_ONCE_THREE_CUPS_MAX = 0.3;
const HI_WEEKLY_THREE_CUPS_MIN = 0.7;

/**
 * E-21 promise on weeks 21-40 of one seed, with the SIZE_GOAL table:
 * b_steady2 scores exactly 2 cups in at least 70% of the weeks, 3 cups in at
 * most 30% and below 2 in at most 10%; d_manage scores 3 cups in at least 70%
 * and averages at least 8 points more than b_steady2 over those weeks.
 */
function assertPromise(label: string, run: (name: StrategyName) => WeekRows): void {
  const late = (name: StrategyName) => inWeeks(run(name), 21, 40);
  const steady = late('b_steady2');
  expect(steady, `${label} b_steady2 weeks 21-40`).toHaveLength(20);
  expect(share(steady, (r) => r.cups === 2), `${label} b_steady2 exactly 2 cups`).toBeGreaterThanOrEqual(STEADY_TWO_CUPS_MIN);
  expect(share(steady, (r) => r.cups === 3), `${label} b_steady2 3 cups`).toBeLessThanOrEqual(STEADY_THREE_CUPS_MAX);
  expect(share(steady, (r) => r.cups < 2), `${label} b_steady2 below 2 cups`).toBeLessThanOrEqual(STEADY_BELOW_TWO_MAX);
  const manage = late('d_manage');
  expect(manage, `${label} d_manage weeks 21-40`).toHaveLength(20);
  expect(share(manage, (r) => r.cups === 3), `${label} d_manage 3 cups`).toBeGreaterThanOrEqual(MANAGE_THREE_CUPS_MIN);
  expect(avgScore(manage) - avgScore(steady), `${label} d_manage lead over b_steady2`).toBeGreaterThanOrEqual(MANAGE_SCORE_LEAD);
  for (const name of NO_UPGRADE) {
    const rows = late(name);
    expect(rows, `${label} ${name} weeks 21-40`).toHaveLength(20);
    expect(share(rows, (r) => r.cups === 3), `${label} ${name} 3 cups`).toBeLessThanOrEqual(NO_UPGRADE_THREE_CUPS_MAX);
  }
  const once = late('b2_hi');
  expect(once, `${label} b2_hi weeks 21-40`).toHaveLength(20);
  expect(share(once, (r) => r.cups === 3), `${label} b2_hi 3 cups`).toBeLessThanOrEqual(HI_ONCE_THREE_CUPS_MAX);
  // b2_hi_weekly is asserted on the mean over the 4 seeds (threeCupMeans), not here.
}

/**
 * 3-cup share of weeks 21-40, its mean over the 4 seeds, per bot: [min, max].
 * E-28: b2_hi_weekly at least 70%, relaxed from per seed to the 4-seed mean
 * (owner decision Q-15 A): Easy seed 2026 is an outlier that reaches 3 cups in
 * weeks 9-12 and then mostly 2 cups, so it alone falls below 70%.
 * E-29: training alone (b2_train) lifts at most 20%, a one-time High wage
 * with training (b2_wage_train) at most 30%, skipping decor (b2_nodecor) at
 * most 20%; full management (d_manage, and c4_set with High price and High
 * wage kept up and training) at least 70%.
 * b2_train was planned at most 10%, relaxed to 20% by owner decision Q-16 A:
 * measured on E-29 (T-104 + T-105) Normal 16.3%, Easy 17.5%
 * (v0.39.0 was 22% / 32%); k and the floor were not retuned.
 * PO v0.47.1 việc 1: buying every upgrade and training (b2_spend_train, no
 * weekly play) at most 30%; it read 3 cups in 72-91% while training did not
 * count past the table's last row.
 */
export const THREE_CUP_MEANS = {
  b2_hi_weekly: [HI_WEEKLY_THREE_CUPS_MIN, 1],
  b2_train: [0, 0.2],
  b2_wage_train: [0, 0.3],
  b2_spend_train: [0, 0.3],
  b2_nodecor: [0, 0.2],
  d_manage: [MANAGE_THREE_CUPS_MIN, 1],
  c4_set: [0.7, 1],
  /** Measured 100% on Easy and Normal, before and after baristas share the machines. */
  d_two_baristas: [MANAGE_THREE_CUPS_MIN, 1],
  /**
   * #131: every item at 130% / 150% of its base price is no shortcut to 3
   * cups, and every item at 70% is no win either. Measured on weeks 21-40
   * (4-seed mean) with MENU_PRICE_ARRIVAL_ELASTICITY 2: Normal 1% / 0% / 0%,
   * Easy 6% / 1% / 0% (b_steady2 0% / 0%).
   */
  b2_price130: [0, 0.2],
  b2_price150: [0, 0.2],
  b2_price70: [0, 0.05],
} as const satisfies Partial<Record<StrategyName, readonly [number, number]>>;

/**
 * PO v0.47.1 việc 3: bots whose cups must stay near 2 in both directions over
 * a wider span than weeks 21-40, on the 4-seed mean: [from, to] weeks, the
 * most 3-cup weeks and the most weeks below 2 cups. b2_nodecor (no decor)
 * read 3 cups in weeks 9-20 and 1 cup in weeks 21-30 before the non-decor
 * floor started at week 9 (Normal 33% / 31%, Easy 30% / 27% over weeks 9-40).
 * PO v0.47.1 việc 1: the training bots, from week 9 like the goal's SIZE_GOAL
 * rows. b2_train and b2_wage_train fell below 2 cups in 39-40% of weeks 21-40
 * on Normal (weeks 17-28 mostly 1 cup) while E-29 added a row per training
 * level; b2_spend_train read 3 cups in 79% of weeks 9-20 and 73% of 21-40.
 * threeCupMeans asserts these on the same runs.
 */
export const TWO_WAY_MEANS = {
  b2_nodecor: { from: 9, to: 40, threeMax: 0.2, belowTwoMax: 0.1 },
  b2_train: { from: 9, to: 40, threeMax: 0.2, belowTwoMax: 0.1 },
  b2_wage_train: { from: 9, to: 40, threeMax: 0.3, belowTwoMax: 0.1 },
  b2_spend_train: { from: 9, to: 40, threeMax: 0.3, belowTwoMax: 0.1 },
  d_two_baristas: { from: 9, to: 40, threeMax: 1, belowTwoMax: 0.1 },
  /**
   * #131, weeks 9-40 (4-seed mean), measured: 3 cups Normal 12% / 6% / 0%,
   * Easy 6% / 2% / 0%; below 2 cups Normal 1% / 7% / 62%, Easy 0% / 2% / 60%
   * for 130% / 150% / 70%. Pricing every item up stays near 2 cups both ways;
   * every item at 70% sells more cups at a loss, held so it gets no worse.
   */
  b2_price130: { from: 9, to: 40, threeMax: 0.2, belowTwoMax: 0.1 },
  b2_price150: { from: 9, to: 40, threeMax: 0.2, belowTwoMax: 0.15 },
  b2_price70: { from: 9, to: 40, threeMax: 0.05, belowTwoMax: 0.8 },
} as const satisfies Partial<Record<keyof typeof THREE_CUP_MEANS, { from: number; to: number; threeMax: number; belowTwoMax: number }>>;

/**
 * b2_hi_weekly per seed and on the mean, by difficulty, tighter than
 * THREE_CUP_MEANS. On Easy seed 2026 its barista had speed 0.8 and 0 of its
 * weeks 21-40 reached 3 cups, which the mean (72.5%) let through.
 */
const HI_WEEKLY_EASY = { seedMin: 0.5, meanMin: 0.8 } as const;

/** Bots only measured on the 4-seed mean (threeCupMeans), not run by longSim. */
const MEAN_ONLY: readonly StrategyName[] = ['b2_train', 'b2_wage_train', 'b2_nodecor', 'c4_set', 'b2_spend_train', 'd_two_baristas', 'b2_price130', 'b2_price150', 'b2_price70', 'b2_tap30', 'bbsc_tap30', 'phone_tap30'];

/**
 * Asserts each of `bots` (keys of THREE_CUP_MEANS) on its mean 3-cup share of
 * weeks 21-40 over `seeds`, and prints the per-seed shares; a bot in
 * TWO_WAY_MEANS is also held, on the same runs, to its 3-cup and below-2-cup
 * maxima over its weeks. The *.sim.ts files split the bots so vitest runs
 * them side by side.
 */
export function threeCupMeans(difficulty: Difficulty, seeds: number[], bots: readonly (keyof typeof THREE_CUP_MEANS)[]): void {
  describe(`3 cups weeks 21-40, mean of seeds, ${difficulty}`, () => {
    for (const name of bots) {
      const [min, max] = THREE_CUP_MEANS[name];
      it(`${name}: mean 3-cup share over seeds ${seeds.join(', ')} in ${min * 100}-${max * 100}%`, { timeout: TIMEOUT }, () => {
        const runs = seeds.map((seed) => playWeeks(difficulty, seed, STRATEGIES[name], WEEKS));
        const rates = runs.map((rows, i) => {
          const late = inWeeks(rows, 21, 40);
          expect(late, `${difficulty} s${seeds[i]} ${name} weeks 21-40`).toHaveLength(20);
          return share(late, (r) => r.cups === 3);
        });
        const mean = rates.reduce((s, r) => s + r, 0) / rates.length;
        if (name === 'b2_hi_weekly' && difficulty === 'easy') {
          rates.forEach((r, i) => expect(r, `${difficulty} s${seeds[i]} ${name} 3-cup share weeks 21-40`).toBeGreaterThanOrEqual(HI_WEEKLY_EASY.seedMin));
          expect(mean, `${difficulty} ${name} mean 3-cup share weeks 21-40`).toBeGreaterThanOrEqual(HI_WEEKLY_EASY.meanMin);
        }
        if (name in TWO_WAY_MEANS) assertTwoWay(difficulty, name, seeds, runs, TWO_WAY_MEANS[name as keyof typeof TWO_WAY_MEANS]);
        process.stdout.write(
          `\n${difficulty} ${name} 3 cups weeks 21-40: ${seeds.map((s, i) => `s${s} ${Math.round(rates[i]! * 100)}%`).join(', ')} | mean ${Math.round(mean * 1000) / 10}%\n`,
        );
        expect(mean, `${difficulty} ${name} mean 3-cup share weeks 21-40`).toBeGreaterThanOrEqual(min);
        expect(mean, `${difficulty} ${name} mean 3-cup share weeks 21-40`).toBeLessThanOrEqual(max);
      });
    }
  });
}

/**
 * The steady player ("đều tay", docs/spec/week-7-days.md): one job every 30
 * game minutes, hiring what the evening report asks for (phone_tap30). Every
 * seed gets at least 2 cups in STEADY_TAP_TWO_MIN of weeks 21-40 and 3 cups in
 * at most STEADY_THREE_CUPS_MAX; over weeks 9-40 the mean below 2 cups stays
 * under STEADY_TAP_BELOW_MAX. Two fixed teams that hire the cheapest candidate
 * are printed for comparison: b2_tap30 never gets a second barista, bbsc_tap30
 * has two baristas, a server and a cleaner.
 */
const STEADY_TAP_TWO_MIN = 0.7;
const STEADY_TAP_BELOW_MAX = 0.25;
export function steadyTaps(difficulty: Difficulty, seeds: number[]): void {
  describe(`one job every 30 game minutes, ${difficulty}`, () => {
    for (const name of ['phone_tap30', 'bbsc_tap30', 'b2_tap30'] as const) {
      it(`${name}: cups on seeds ${seeds.join(', ')}`, { timeout: TIMEOUT }, () => {
        const runs = seeds.map((seed) => playWeeks(difficulty, seed, STRATEGIES[name], WEEKS));
        const late = runs.map((rows) => inWeeks(rows, 21, 40));
        const two = late.map((rows) => share(rows, (r) => r.cups >= 2));
        const three = late.map((rows) => share(rows, (r) => r.cups === 3));
        const below = runs.map((rows) => share(inWeeks(rows, 9, 40), (r) => r.cups < 2));
        const line = (xs: number[]) => seeds.map((s, i) => `s${s} ${pct(xs[i]!)}`).join(', ');
        process.stdout.write(`\n${difficulty} ${name} weeks 21-40: 2+ cups ${line(two)}; 3 cups ${line(three)}; weeks 9-40 below 2 ${line(below)}\n`);
        if (name !== 'phone_tap30') return;
        seeds.forEach((s, i) => {
          expect(late[i], `${difficulty} s${s} ${name} weeks 21-40`).toHaveLength(20);
          expect(two[i], `${difficulty} s${s} ${name} at least 2 cups`).toBeGreaterThanOrEqual(STEADY_TAP_TWO_MIN);
          expect(three[i], `${difficulty} s${s} ${name} 3 cups`).toBeLessThanOrEqual(STEADY_THREE_CUPS_MAX);
        });
        expect(below.reduce((s, x) => s + x, 0) / below.length, `${difficulty} ${name} mean below 2 cups weeks 9-40`).toBeLessThanOrEqual(STEADY_TAP_BELOW_MAX);
      });
    }
  });
}

/** TWO_WAY_MEANS of one bot over its runs (one per seed): prints the per-seed shares, asserts the 4-seed means. */
function assertTwoWay(
  difficulty: Difficulty,
  name: string,
  seeds: number[],
  runs: WeekRows[],
  band: { from: number; to: number; threeMax: number; belowTwoMax: number },
): void {
  const span = band.to - band.from + 1;
  const weeks = runs.map((rows, i) => {
    const w = inWeeks(rows, band.from, band.to);
    expect(w, `${difficulty} s${seeds[i]} ${name} weeks ${band.from}-${band.to}`).toHaveLength(span);
    return w;
  });
  const three = weeks.map((w) => share(w, (r) => r.cups === 3));
  const below = weeks.map((w) => share(w, (r) => r.cups < 2));
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const line = (xs: number[]) => `${seeds.map((s, i) => `s${s} ${Math.round(xs[i]! * 100)}%`).join(', ')} | mean ${Math.round(mean(xs) * 1000) / 10}%`;
  process.stdout.write(`\n${difficulty} ${name} weeks ${band.from}-${band.to}: 3 cups ${line(three)}; below 2 ${line(below)}\n`);
  expect(mean(three), `${difficulty} ${name} mean 3-cup share weeks ${band.from}-${band.to}`).toBeLessThanOrEqual(band.threeMax);
  expect(mean(below), `${difficulty} ${name} mean below-2-cup share weeks ${band.from}-${band.to}`).toBeLessThanOrEqual(band.belowTwoMax);
}

/** E-22 Sổ khách quen spread for b_steady2: a milestone in at least 60% of weeks 5-40, never more than 3 in one week. */
const MILESTONE_FROM_WEEK = 5;
const MILESTONE_WEEKS_MIN = 0.6;
const MILESTONES_PER_WEEK_MAX = 3;

/** One 'regular_milestone' of a run: `week:regularId:milestone`. */
type Milestones = string[];

/** Day hook that records the run's regular milestones. */
const recordMilestones =
  (into: Milestones): DayHook =>
  (state, events) => {
    for (const e of events) if (e.type === 'regular_milestone') into.push(`${weekIndex(state)}:${e.regularId}:${e.milestone}`);
  };

/** Milestones per week 1..WEEKS. */
const milestonesPerWeek = (milestones: Milestones) => {
  const counts = Array<number>(WEEKS).fill(0);
  for (const m of milestones) counts[Number(m.split(':')[0]) - 1]! += 1;
  return counts;
};

function milestoneLine(label: string, milestones: Milestones): string {
  const counts = milestonesPerWeek(milestones);
  const late = counts.slice(MILESTONE_FROM_WEEK - 1);
  return `${label} milestones w${MILESTONE_FROM_WEEK}-${WEEKS} ${late.filter((n) => n > 0).length}/${late.length} | max/week ${Math.max(...counts)} | per week ${counts.join('')}`;
}

function assertMilestones(label: string, milestones: Milestones): void {
  const counts = milestonesPerWeek(milestones);
  const late = counts.slice(MILESTONE_FROM_WEEK - 1);
  expect(late.filter((n) => n > 0).length / late.length, `${label} b_steady2 weeks with a milestone`).toBeGreaterThanOrEqual(MILESTONE_WEEKS_MIN);
  expect(Math.max(...counts), `${label} b_steady2 milestones in one week`).toBeLessThanOrEqual(MILESTONES_PER_WEEK_MAX);
}
const TIMEOUT = 1_200_000;

/** E-26: seasonal styles drain the Tem that piles up after the upgrades are done (Normal). */
const STYLES_TEM_END_MAX = 150;
const STYLES_SEASONS_MIN = 2;
const TEM_TABLE: readonly StrategyName[] = ['b_steady2', 'd_manage', 'b2_styles'];

function assertStyles(label: string, rows: WeekRows): void {
  expect(rows, `${label} b2_styles weeks`).toHaveLength(WEEKS);
  expect(rows.at(-1)!.tem, `${label} b2_styles Tem at week ${WEEKS}`).toBeLessThanOrEqual(STYLES_TEM_END_MAX);
  expect(styleSeasons(rows).length, `${label} b2_styles seasons with a style bought`).toBeGreaterThanOrEqual(STYLES_SEASONS_MIN);
}

/** Tem held at the end of each week, and the seasons styles were bought in. */
const temLine = (label: string, rows: WeekRows) =>
  `${label} Tem by week ${rows.map((r) => r.tem).join(' ')} | styles bought ${rows.reduce((n, r) => n + r.stylesBought, 0)} in seasons [${styleSeasons(rows).join(',')}]`;

/**
 * E-24 part B: challenge completion over weeks 21-40, its mean over `seeds`
 * per bot. Single seeds may fall outside; only the mean is held to the band.
 */
const CHALLENGE_BANDS: Readonly<Partial<Record<StrategyName, readonly [number, number]>>> = {
  b_steady2: [0.4, 0.7],
  d_manage: [0.7, 0.95],
};

/**
 * Plays b_steady2 and d_manage on all of `seeds` (the seeds are split over
 * two files in longSim, so the 4-seed mean needs its own file) and asserts
 * each bot's mean challenge completion over weeks 21-40 is in CHALLENGE_BANDS.
 * Prints the per-seed rates.
 */
export function challengeBands(difficulty: Difficulty, seeds: number[]): void {
  describe(`E-24 challenges weeks 21-40, ${difficulty}`, () => {
    for (const [name, [min, max]] of Object.entries(CHALLENGE_BANDS) as [StrategyName, readonly [number, number]][]) {
      it(`${name}: mean completion over seeds ${seeds.join(', ')} in ${min * 100}-${max * 100}%`, { timeout: TIMEOUT }, () => {
        const rates = seeds.map((seed) => {
          const late = inWeeks(playWeeks(difficulty, seed, STRATEGIES[name], WEEKS), 21, 40).filter((r) => r.challenge);
          expect(late, `${difficulty} s${seed} ${name} challenges weeks 21-40`).toHaveLength(20);
          return share(late, (r) => r.completed);
        });
        const mean = rates.reduce((s, r) => s + r, 0) / rates.length;
        process.stdout.write(
          `\n${difficulty} ${name} ch21-40 ${seeds.map((s, i) => `s${s} ${Math.round(rates[i]! * 100)}%`).join(' ')} | mean ${Math.round(mean * 100)}%\n`,
        );
        expect(mean, `${difficulty} ${name} mean challenge completion weeks 21-40`).toBeGreaterThanOrEqual(min);
        expect(mean, `${difficulty} ${name} mean challenge completion weeks 21-40`).toBeLessThanOrEqual(max);
      });
    }
  });
}

/** What must repeat for a seed: each week's challenge with its target, and the goal. */
const sequence = (rows: WeekRow[]) => rows.map((r) => [r.week, r.challenge, r.challengeGoal, r.revenueTarget, r.profitTarget]);

export interface LongSimOptions {
  seeds: number[];
  /** Seed replayed with b_steady for the determinism check; none when unset. */
  determinismSeed?: number;
  /** Report only, nothing asserted (Hard). */
  measureOnly?: boolean;
}

/** Hard runs only on demand: `LONGSIM_HARD=1 npm run sim:long -- hard`. */
export const hardEnabled = () => process.env.LONGSIM_HARD === '1';

export function longSim(difficulty: Difficulty, { seeds, determinismSeed, measureOnly = false }: LongSimOptions): void {
  const runs = new Map<string, WeekRows>();
  /** b_steady2's regular milestones per seed. */
  const milestones = new Map<number, Milestones>();
  const run = (seed: number, name: StrategyName): WeekRows => {
    const key = `${seed}/${name}`;
    let rows = runs.get(key);
    if (!rows) {
      const reached: Milestones = [];
      rows = playWeeks(difficulty, seed, STRATEGIES[name], WEEKS, name === 'b_steady2' ? recordMilestones(reached) : undefined);
      if (name === 'b_steady2') milestones.set(seed, reached);
      runs.set(key, rows);
    }
    return rows;
  };

  describe(`E-19 40 weeks, ${difficulty}`, () => {
    afterAll(() => {
      const lines = [...runs].map(([key, rows]) => summary(`${difficulty} s${key.replace('/', ' ')}`, rows));
      for (const [seed, reached] of milestones) lines.push(milestoneLine(`${difficulty} s${seed} b_steady2`, reached));
      for (const [key, rows] of runs) if (TEM_TABLE.some((name) => key.endsWith(`/${name}`))) lines.push(temLine(`${difficulty} s${key.replace('/', ' ')}`, rows));
      process.stdout.write(`\n${lines.join('\n')}\n\n`);
    });

    for (const seed of seeds) {
      it(`seed ${seed}: every bot plays ${WEEKS} weeks`, { timeout: TIMEOUT }, () => {
        for (const name of Object.keys(STRATEGIES) as StrategyName[]) if (!MEAN_ONLY.includes(name)) run(seed, name);
        if (measureOnly) return;
        for (const name of BASELINE) expect(run(seed, name).bankruptDay, `${difficulty} seed ${seed} ${name} bankrupt`).toBeUndefined();
        assertPromise(`${difficulty} seed ${seed}`, (name) => run(seed, name));
        assertMilestones(`${difficulty} seed ${seed}`, milestones.get(seed)!);
        if (difficulty === 'normal') assertStyles(`${difficulty} seed ${seed}`, run(seed, 'b2_styles'));
        if (!STYLE_SEEDS.includes(seed)) return;
        const week = allStylesWeek(run(seed, 'b_steady'));
        expect(week, `${difficulty} seed ${seed} b_steady all styles`).not.toBeNull();
        expect(week!).toBeLessThan(STYLES_BEFORE_WEEK);
      });
    }

    if (determinismSeed !== undefined) {
      it(`seed ${determinismSeed}: same seed, same challenges and goals`, { timeout: TIMEOUT }, () => {
        const again = playWeeks(difficulty, determinismSeed, STRATEGIES.b_steady);
        expect(sequence(again)).toEqual(sequence(run(determinismSeed, 'b_steady')));
      });

      it(`seed ${determinismSeed}: same seed, same regular milestones in the same order`, { timeout: TIMEOUT }, () => {
        run(determinismSeed, 'b_steady2');
        const again: Milestones = [];
        playWeeks(difficulty, determinismSeed, STRATEGIES.b_steady2, WEEKS, recordMilestones(again));
        expect(again.length, `${difficulty} seed ${determinismSeed} b_steady2 milestones`).toBeGreaterThan(0);
        expect(again).toEqual(milestones.get(determinismSeed));
      });
    }
  });
}
