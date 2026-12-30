import { expect, it } from 'vitest';
import { STORY_KEYS, cups, expectTrueNumbers, isPair, mean, medianGain, rowsOf, stockouts, streetSuite, topWay } from './street-suite';

const SETS: [from: number, to: number][] = [[3, 6], [8, 12]];

streetSuite('good and casual player', [['good', 'normal', 'ways'], ['casual', 'normal'], ['stops', 'normal', 'ways']], (plays) => {
  it('good player: 3 cups in 50-75% of weeks 3-6 and 40-75% of weeks 8-12, 2 cups or more in 85%', () => {
    expect(cups(rowsOf(plays('good'), 3, 6), 3)).toBeGreaterThanOrEqual(0.5);
    expect(cups(rowsOf(plays('good'), 3, 6), 3)).toBeLessThanOrEqual(0.75);
    expect(cups(rowsOf(plays('good'), 8, 12), 3)).toBeGreaterThanOrEqual(0.4);
    expect(cups(rowsOf(plays('good'), 8, 12), 3)).toBeLessThanOrEqual(0.75);
    for (const [from, to] of SETS) expect(cups(rowsOf(plays('good'), from, to), 2)).toBeGreaterThanOrEqual(0.85);
  });

  it('good player: 3 cups in 35-80% of the one-story weeks 8, 10, 12 and of the two-story weeks 9, 11, at most 80% of week 7', () => {
    for (const pair of [false, true]) {
      const got = cups(rowsOf(plays('good'), 8, 12, (r) => isPair(r) === pair), 3);
      expect(got, pair ? 'two stories' : 'one story').toBeGreaterThanOrEqual(0.35);
      expect(got, pair ? 'two stories' : 'one story').toBeLessThanOrEqual(0.8);
    }
    expect(cups(rowsOf(plays('good'), 7, 7), 3)).toBeLessThanOrEqual(0.8);
  });

  it('good player: 3 cups in 40-75% of the weeks with each story and each pair, weeks 3-12', () => {
    for (const key of STORY_KEYS) {
      const got = cups(rowsOf(plays('good'), 3, 12, (r) => r.key === key), 3);
      expect.soft(got, key).toBeGreaterThanOrEqual(0.4);
      expect.soft(got, key).toBeLessThanOrEqual(0.75);
    }
  });

  it('one way is best in at most 60% of the two-story weeks of the good player', () => {
    expect(topWay(rowsOf(plays('good'), 5, 12, isPair))).toBeLessThanOrEqual(0.6);
  });

  it('the Monday numbers lead the good player to a way within 7% of the best one, on every Monday', () => {
    expect(Math.min(...rowsOf(plays('good'), 3, 12).map((r) => r.readShare!))).toBeGreaterThanOrEqual(0.93);
  });

  it('played for real, the way the Monday numbers point at earns nearly the most, for the good player and for a shop that stopped upgrading', () => {
    expectTrueNumbers(plays('good'));
    expectTrueNumbers(plays('stops'));
  });

  it('casual player: a cup in 80% of weeks 3-6 and of the two-story weeks, in 75% of weeks 7-12', () => {
    expect(cups(rowsOf(plays('casual'), 3, 6), 1)).toBeGreaterThanOrEqual(0.8);
    expect(cups(rowsOf(plays('casual'), 5, 12, isPair), 1)).toBeGreaterThanOrEqual(0.8);
    expect(cups(rowsOf(plays('casual'), 7, 12), 1)).toBeGreaterThanOrEqual(0.75);
  });

  it('no way to sell is best in more than 60% of weeks 3-6, and last week\'s best is not good enough', () => {
    expect(topWay(rowsOf(plays('good'), 3, 6))).toBeLessThanOrEqual(0.6);
    expect(medianGain(plays('good'), 4, 6)).toBeGreaterThanOrEqual(0.05);
  });

  it('a player who stops upgrading does no better', () => {
    const points = (bot: string) => mean(rowsOf(plays(bot), 3, 12).map((r) => r.cups));
    expect(points('good')).toBeGreaterThanOrEqual(points('stops'));
  });

  it('a player who stops upgrading gets no more 3-cup weeks out of the two-story ones', () => {
    const pairs = (bot: string) => cups(rowsOf(plays(bot), 5, 12, isPair), 3);
    expect(pairs('good')).toBeGreaterThanOrEqual(pairs('stops'));
  });

  it('nobody goes bankrupt, and "Nhập gợi ý" leaves few guests at an empty item', () => {
    for (const bot of ['good', 'casual', 'stops']) expect(plays(bot).runs.filter((r) => r.bankruptDay)).toEqual([]);
    for (const [key, got] of Object.entries(stockouts(plays('good')))) expect(got, key).toBeLessThanOrEqual(0.05);
  });
});
