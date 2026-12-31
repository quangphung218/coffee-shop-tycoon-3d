// @long-game
import { describe, expect, it } from 'vitest';
import { bestSellWay, dispatch, sellWayOptions } from '../../src/sim/index';
import { CASUAL, GOOD, playStreet, readWay } from '../longsim/street';
import { playStories } from './street-play';

/** What players of the street stories (#268) get out of whole weeks, on a few seeds (see street-stories.test.ts). */
describe('street stories: what players get over whole weeks (#268)', { timeout: 120_000 }, () => {
  it('gives a good player 2 or 3 cups and a player who never picks at least one, with few empty items', () => {
    const good = [101, 106].flatMap((seed) => playStreet('normal', seed, GOOD, true, 6).rows.slice(2));
    const casual = [101, 106].flatMap((seed) => playStreet('normal', seed, CASUAL, true, 6).rows.slice(2));
    expect(good.every((r) => r.cups >= 2)).toBe(true);
    expect(good.some((r) => r.cups === 2)).toBe(true);
    expect(casual.filter((r) => r.cups >= 1).length).toBeGreaterThanOrEqual(7);
    for (const r of good) expect(r.stockoutShare!, `week ${r.week}, ${r.key}`).toBeLessThan(0.05);
  });

  it('sending the staff off on Monday, or saving the money for it, asks for the same goal', () => {
    const goals = (trick?: 'leave' | 'save_monday') => playStreet('normal', 104, { ...GOOD, trick }, true, 4).rows[2]!;
    const fair = goals();
    expect(goals('leave').profitTarget / fair.profitTarget).toBeGreaterThan(0.97);
    const saved = goals('save_monday');
    // Fewer upgrades in week 3 and all of them on Monday: a goal of the larger shop from that day on.
    expect(saved.profitTarget / fair.profitTarget).toBeGreaterThan(0.9);
  });

  it('shows the way the model counts as best on every Monday of a real game', () => {
    let mondays = 0;
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      playStories(difficulty, 71, 42, true, (s) => {
        if (s.day % 7 !== 0 || s.day < 14) return;
        const t = structuredClone(s);
        dispatch(t, { type: 'next_day' });
        const options = sellWayOptions(t);
        const read = options.find((o) => o.way === readWay(t))!;
        const best = options.find((o) => o.way === bestSellWay(t))!;
        // A near tie may read the other way; it never costs more than the 7% that make a way wrong.
        expect(read.profit).toBeGreaterThanOrEqual(0.93 * best.profit);
        mondays++;
      });
    }
    expect(mondays).toBe(15);
  });
});
