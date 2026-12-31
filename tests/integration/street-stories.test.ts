// @long-game
import { describe, expect, it } from 'vitest';
import type { Difficulty, GameState } from '../../src/sim/types';
import { GOOD, playStreet } from '../longsim/street';
import { playStories } from './street-play';

/**
 * The street stories (#268) over whole weeks, on a few seeds. The criteria of
 * the issue need 30 seeds and live in tests/longsim/street-*.sim.ts.
 * street-stories-players.test.ts and street-stories-ways.test.ts hold the rest, so the three run side by side.
 */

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

  it('with the rule off every week plays as before', () => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      const lines: string[] = [];
      playStories(difficulty, 268, 35, false, (s) => {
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
        playStories('normal', seed, 15, stories, (s) => {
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
});
