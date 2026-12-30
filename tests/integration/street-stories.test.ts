import { describe, expect, it } from 'vitest';
import { NAMED_GUESTS } from '../../src/sim/data/namedGuests';
import { bestSellWay, dispatch, sellWayOptions } from '../../src/sim/index';
import { isUnlocked } from '../../src/sim/progression';
import { createNewGame } from '../../src/sim/state';
import type { Difficulty, GameState } from '../../src/sim/types';
import { CASUAL, GOOD, playStreet, playWays, readWay } from '../longsim/street';
import { playDay } from './helpers';

/**
 * The street stories (#268) over whole weeks, on a few seeds. The criteria of
 * the issue need 30 seeds and live in tests/longsim/street-*.sim.ts.
 */

const HIRES = ['barista', 'server'] as const;

/** Two staff, High price from week 2 and High wage from week 3 where they can be set, a few upgrades. */
function play(difficulty: Difficulty, seed: number, days: number, stories: boolean | undefined, each: (s: GameState) => void): void {
  const s = createNewGame('Quán phố', difficulty, seed);
  if (stories !== undefined) s.streetStories = stories;
  // Away, so a change to their visits (#246) does not move the recorded days.
  s.namedGuests = Object.fromEntries(NAMED_GUESTS.map((g) => [g.id, { visits: 1, good: 0, item: 'latte', last: 'wait', lastDay: 0, nextDay: 999 }]));
  for (let day = 1; day <= days; day++) {
    for (const m of s.menu) if (!m.enabled && isUnlocked(s, 'menu', m.id)) dispatch(s, { type: 'set_menu_item', itemId: m.id, enabled: true });
    if (s.week!.street) dispatch(s, { type: 'set_sell_way', way: readWay(s) });
    if (day % 7 === 1 && day > 7) dispatch(s, { type: 'set_policy', policy: 'price', level: 'high' });
    if (day % 7 === 1 && day > 14) dispatch(s, { type: 'set_policy', policy: 'wage', level: 'high' });
    if (HIRES[s.staff.length] && s.candidates[0]) dispatch(s, { type: 'hire_staff', candidateId: s.candidates[0].id, role: HIRES[s.staff.length]! });
    dispatch(s, { type: 'apply_restock' });
    if (day % 5 === 0) dispatch(s, { type: 'buy_upgrade', upgradeId: 'tables' });
    s.events = [];
    playDay(s);
    each(s);
    dispatch(s, { type: 'next_day' });
  }
}

const line = (s: GameState) => `d${s.day} m${s.money} r${s.rngState} rev${s.today.revenue} lost${s.today.customersLost} goal${s.week!.goal.revenue}/${s.week!.goal.profit ?? '-'} cups${s.week!.result?.cups ?? '-'}`;

describe('street stories over whole weeks (#268)', { timeout: 120_000 }, () => {
  /** Recorded on main at c5a38b3 (v0.62.0), before the rule: the last day of weeks 2 to 5. */
  const BEFORE: Record<Difficulty, string[]> = {
    easy: [
      'd14 m74075811 r2762069498 rev8170750 lost11 goal59500000/- cups3',
      'd21 m111763248 r2325318841 rev7457750 lost113 goal77000000/- cups2',
      'd28 m149939623 r4108026682 rev9050500 lost8 goal82300000/- cups2',
      'd35 m196219498 r1974254200 rev9780750 lost69 goal85800000/- cups2',
    ],
    normal: [
      'd14 m56125125 r3237546986 rev6900000 lost15 goal54400000/- cups3',
      'd21 m86630500 r2801711035 rev8533000 lost50 goal70400000/- cups2',
      'd28 m118416125 r301273383 rev8613500 lost6 goal76800000/- cups2',
      'd35 m156047625 r3271889564 rev9223000 lost38 goal80000000/- cups2',
    ],
    hard: [
      'd14 m40189562 r328386536 rev5830500 lost8 goal54500000/- cups3',
      'd21 m61075031 r149230079 rev5750000 lost80 goal69300000/- cups2',
      'd28 m80186937 r3141073775 rev6894250 lost6 goal74300000/- cups1',
      'd35 m105129531 r3367378694 rev6963250 lost48 goal77600000/- cups2',
    ],
  };

  it('with the switch off every week plays as before', () => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      const lines: string[] = [];
      play(difficulty, 268, 35, undefined, (s) => {
        expect(s.week!.street).toBeUndefined();
        if (s.day % 7 === 0 && s.day > 7) lines.push(line(s));
      });
      expect(lines, difficulty).toEqual(BEFORE[difficulty]);
    }
  });

  it('with the rule on, weeks 1 and 2 are the same day by day; week 3 is not', () => {
    for (const seed of [3, 44]) {
      const days = (stories: boolean) => {
        const list: string[] = [];
        play('normal', seed, 15, stories, (s) => {
          const { streetStories: _setting, ...rest } = s;
          list.push(JSON.stringify(rest));
        });
        return list;
      };
      const off = days(false);
      const on = days(true);
      expect(on.slice(0, 14)).toEqual(off.slice(0, 14));
      expect(on[14]).not.toBe(off[14]);
    }
  });

  it('plays the same game twice', () => {
    expect(playStreet('normal', 12, GOOD, true, 5)).toEqual(playStreet('normal', 12, GOOD, true, 5));
  });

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
      play(difficulty, 71, 42, true, (s) => {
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

  /**
   * The same weeks played with each way. In three of them the numbers of #280
   * pointed at 'hands' and 'soft' earned 8 to 12% more. The gate over every
   * story and shop is in tests/longsim (expectTrueNumbers).
   */
  it('points on Monday at a way that earns within 7% of the best one when the week is played', () => {
    for (const seed of [103, 121]) {
      const rows = playWays('normal', seed, GOOD, 7).rows.filter((r) => r.real);
      expect(rows).toHaveLength(5);
      for (const r of rows) expect(r.real![r.read!] / Math.max(...Object.values(r.real!)), `seed ${seed}, week ${r.week}, ${r.key}`).toBeGreaterThanOrEqual(0.93);
    }
  });
});
