import { afterAll, describe, expect, it } from 'vitest';
import { SELL_WAYS } from '../../src/sim/data/street';
import type { Difficulty, SellWay } from '../../src/sim/types';
import { BOTS, storyKey, type StreetRow, type StreetRun } from './street';
import { playedGame, type GameMode } from './street-games';

/**
 * The criteria of the street stories (#268) on the players of street.ts. Each
 * street-*.sim.ts file plays a few of them and asserts the criteria that need
 * only those, so the files run side by side. `npm run sim:long -- street`
 * plays 30 seeds; STREET_SEEDS=161-190 picks others. Games are kept on disk
 * (street-games.ts), so a run that was stopped goes on where it was.
 */

declare const process: { env: Record<string, string | undefined> };

export function seeds(): number[] {
  const [from, to] = (process.env.STREET_SEEDS ?? '101-130').split('-').map(Number);
  return Array.from({ length: to! - from! + 1 }, (_, i) => from! + i);
}

export interface Play {
  bot: string;
  difficulty: Difficulty;
  runs: StreetRun[];
}

export const rowsOf = (play: Play, from: number, to: number, keep: (r: StreetRow) => boolean = () => true): StreetRow[] =>
  play.runs.flatMap((run) => run.rows).filter((r) => r.week >= from && r.week <= to && keep(r));

export const share = <T,>(rows: readonly T[], test: (r: T) => boolean): number => (rows.length ? rows.filter(test).length / rows.length : NaN);
/** Share of these weeks with at least `n` cups. */
export const cups = (rows: readonly StreetRow[], n: number): number => share(rows, (r) => r.cups >= n);
export const mean = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0) / values.length;
export const isPair = (r: StreetRow): boolean => (r.key ?? '').includes(',');

/** The three stories and the three pairs, as StreetRow.key spells them. */
export const STORY_KEYS = ['feast', 'rival', 'rush', 'feast,rival', 'feast,rush', 'rival,rush'] as const;

/** Share of the weeks whose best way is the most frequent one. */
export function topWay(rows: readonly StreetRow[]): number {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.best!, (counts.get(r.best!) ?? 0) + 1);
  return Math.max(...counts.values()) / rows.length;
}

/** Median gain in profit of the week's best way over the best way of the week before, in this week. */
export function medianGain(play: Play, from: number, to: number): number {
  const gains: number[] = [];
  for (const { rows } of play.runs) {
    for (const r of rows) {
      const before = rows.find((x) => x.week === r.week - 1);
      if (r.week < from || r.week > to || !before?.best) continue;
      gains.push(r.ways![r.best!].profit / r.ways![before.best].profit - 1);
    }
  }
  return gains.sort((a, b) => a - b)[gains.length >> 1]!;
}

/** Share of guests who met an empty item, by the stories of the week. */
export function stockouts(play: Play): Record<string, number> {
  const sums: Record<string, number[]> = {};
  for (const r of rowsOf(play, 3, 12, (x) => x.key !== undefined)) (sums[storyKeyOf(r)] ??= []).push(r.stockoutShare!);
  return Object.fromEntries(Object.entries(sums).map(([key, list]) => [key, mean(list)]));
}
const storyKeyOf = (r: StreetRow) => storyKey(r.key!.split(',') as never);

/** One line per story and pair: weeks, share with 3 cups, share with none, mean profit over its goal. */
export function storyLines(play: Play, label: string): string[] {
  return STORY_KEYS.map((key) => {
    const rows = rowsOf(play, 3, 12, (r) => r.key === key);
    return [label, key, rows.length, percent(cups(rows, 3)), percent(1 - cups(rows, 1)), mean(rows.map((r) => r.profit / r.profitTarget)).toFixed(2)].join(' | ');
  });
}

/**
 * What following the Monday numbers costs in play, over these weeks: the
 * profit of the way they point at against the best of the three ways played
 * from the same Monday (playWays). Share of the best profit lost, sorted.
 */
export function readLosses(rows: readonly StreetRow[], wayOf: (r: StreetRow) => SellWay = (r) => r.read!): number[] {
  return rows
    .map((r) => {
      const best = Math.max(...Object.values(r.real!));
      return (best - r.real![wayOf(r)]) / Math.abs(best);
    })
    .sort((a, b) => a - b);
}
/** Median of a sorted list; the mean of the two in the middle for an even count. */
export const median = (sorted: readonly number[]): number => (sorted[(sorted.length - 1) >> 1]! + sorted[sorted.length >> 1]!) / 2;

/**
 * The Monday numbers against weeks really played, for each story and pair:
 * the way they point at costs at most 3% of the best way's profit in the
 * median week, and at most 7% in nine weeks of ten. A gate that compares two
 * readings of the same model stays green when the model is wrong (#280).
 */
export function expectTrueNumbers(play: Play): void {
  for (const key of STORY_KEYS) {
    const lost = readLosses(rowsOf(play, 3, 12, (r) => r.key === key));
    expect.soft(lost.length, `${play.bot}, ${key}: weeks`).toBeGreaterThan(0);
    expect.soft(median(lost), `${play.bot}, ${key}: median loss`).toBeLessThanOrEqual(0.03);
    expect.soft(share(lost, (x) => x <= 0.07), `${play.bot}, ${key}: weeks within 7%`).toBeGreaterThanOrEqual(0.9);
    // The picture has to lead to a way as good as the numbers do: most players never see the numbers.
    const drawn = readLosses(rowsOf(play, 3, 12, (r) => r.key === key), (r) => r.drawn!);
    expect.soft(median(drawn), `${play.bot}, ${key}: median loss, from the picture`).toBeLessThanOrEqual(0.03);
    expect.soft(share(drawn, (x) => x <= 0.07), `${play.bot}, ${key}: weeks within 7%, from the picture`).toBeGreaterThanOrEqual(0.9);
  }
}

/** Standard error of the difference between two shares of weeks. */
export function shareError(a: number, n: number, b: number, m: number): number {
  return Math.sqrt((a * (1 - a)) / n + (b * (1 - b)) / m);
}

/** One line per story and pair: weeks, how often each way earned most in play and was read as the best, and what the reading cost. */
function truthLines(play: Play, label: string): string[] {
  return STORY_KEYS.map((key) => {
    const rows = rowsOf(play, 3, 12, (r) => r.key === key);
    const lost = readLosses(rows);
    const bestOf = (r: StreetRow) => SELL_WAYS.reduce((a, b) => (r.real![b] > r.real![a] ? b : a));
    const counts = (wayOf: (r: StreetRow) => string) => SELL_WAYS.map((way) => rows.filter((r) => wayOf(r) === way).length).join('/');
    const drawn = readLosses(rows, (r) => r.drawn!);
    const cost = (list: readonly number[]) => [median(list).toFixed(3), percent(share(list, (x) => x <= 0.07)), list.at(-1)?.toFixed(3)];
    return [label, key, rows.length, counts(bestOf), counts((r) => r.read!), ...cost(lost), counts((r) => r.drawn!), ...cost(drawn)].join(' | ');
  });
}

const percent = (x: number) => `${Math.round(x * 100)}%`;

/** One line of the table in docs/reports/street-stories.md. */
export function line(play: Play, label: string): string {
  const early = rowsOf(play, 3, 6);
  const late = rowsOf(play, 8, 12);
  return [
    label,
    ...[3, 2, 1].map((n) => percent(cups(early, n))),
    ...[3, 2, 1].map((n) => percent(cups(late, n))),
    mean(rowsOf(play, 3, 12).map((r) => r.cups)).toFixed(2),
    String(Math.round(mean(rowsOf(play, 12, 12).map((r) => r.money)) / 1e6)),
    String(play.runs.filter((r) => r.bankruptDay).length),
  ].join(' | ');
}

export type Plays = (bot: string, difficulty?: Difficulty) => Play;

/** A player to play: with the rule on, off, or on with every week played again with each way (`StreetRow.real`). */
export type Wanted = readonly [bot: string, difficulty: Difficulty, stories?: boolean | 'ways'];

/** Plays `wanted` (one test per player), prints their table, then runs `criteria` on them. */
export function streetSuite(title: string, wanted: readonly Wanted[], criteria: (plays: Plays, off: Plays) => void): void {
  describe(`street stories: ${title}`, { timeout: 4 * 3_600_000 }, () => {
    const done = new Map<string, Play>();
    const get = (stories: boolean) => (bot: string, difficulty: Difficulty = 'normal') => done.get(`${bot} ${difficulty} ${stories}`)!;
    for (const [bot, difficulty, stories = true] of wanted) {
      it(`plays ${bot}, ${difficulty}${stories ? '' : ', rule off'}`, () => {
        const mode: GameMode = stories === 'ways' ? 'ways' : stories ? 'on' : 'off';
        const play: Play = { bot, difficulty, runs: seeds().map((seed) => playedGame(bot, BOTS[bot]!, difficulty, seed, mode)) };
        done.set(`${bot} ${difficulty} ${stories !== false}`, play);
        expect(play.runs).toHaveLength(seeds().length);
      });
    }
    criteria(get(true), get(false));
    afterAll(() => {
      const table = [...done].map(([label, play]) => line(play, label));
      const byStory = [...done].filter(([label]) => label.endsWith('true')).flatMap(([label, play]) => storyLines(play, label));
      console.log(['player | story | weeks 3-12 | 3 cups | no cup | profit / goal', ...byStory].join('\n'));
      const truth = [...done].filter(([, play]) => play.runs[0]?.rows.some((r) => r.real)).flatMap(([label, play]) => truthLines(play, label));
      if (truth.length) console.log(['player | story | weeks 3-12 | best in play: soft/high/hands | read on Monday | profit lost, median | weeks within 7% | worst | read from the picture | lost, median | within 7% | worst', ...truth].join('\n'));
      console.log(['player | w3-6: 3, 2+, 1+ cups | w8-12: 3, 2+, 1+ cups | mean cups | money w12 (M) | bankrupt', ...table].join('\n'));
    });
  });
}
