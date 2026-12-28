// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { dispatch } from '../../src/sim/index';
import { MISSION_POOL } from '../../src/sim/progression';
import { createNewGame } from '../../src/sim/state';
import type { Difficulty, MissionId, StaffRole } from '../../src/sim/types';
import { missionValueText } from '../../src/ui/panels/tasks';
import { cupsSold, playDay } from '../integration/helpers';

// #245: a mission was judged on more decimals than its text shows, so the
// report said "3,6 sao · Mục tiêu ≥ 3,6 sao" and Trượt (#234).

const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
const SEEDS = 20;
const DAYS = 7;
/** Missions whose goal is "at most"; a new one of that kind goes here. */
const AT_MOST: ReadonlySet<MissionId> = new Set(['no_stockout_loss', 'food_cost', 'low_abandon']);

/** The number a player reads in the text: "3,6 sao" → 3.6. */
function shownNumber(text: string): number {
  return Number(text.replace(',', '.').match(/[\d.]+/)?.[0]);
}

describe('mission results (#234, #245)', { timeout: 300_000 }, () => {
  it('agree with the number the report shows, for each of the missions', () => {
    const bad: string[] = [];
    const settled = new Set<MissionId>();
    for (const difficulty of DIFFICULTIES) {
      for (let seed = 1; seed <= SEEDS; seed++) {
        const s = createNewGame('Quán 245', difficulty, seed);
        for (let day = 1; day <= DAYS; day++) {
          if (day === 2) for (const role of ['barista', 'server'] satisfies StaffRole[]) dispatch(s, { type: 'hire_staff', candidateId: s.candidates[0]!.id, role });
          dispatch(s, { type: 'apply_restock' });
          playDay(s, { playEvery: 5 });
          for (const m of s.lastReport!.missions!) {
            if (m.progress === null || m.progress === undefined) continue;
            settled.add(m.id);
            const shown = shownNumber(missionValueText(m.id, m.progress));
            const met = AT_MOST.has(m.id) ? shown <= m.target && cupsSold(s.today) > 0 : shown >= m.target;
            if (met !== (m.status === 'completed')) bad.push(`${difficulty} seed ${seed} day ${day}: ${m.id} raw ${m.progress}, shown ${shown}, goal ${m.target}, ${m.status}`);
          }
          dispatch(s, { type: 'next_day' });
        }
      }
    }
    expect(bad).toEqual([]);
    expect([...settled].sort()).toEqual([...MISSION_POOL].sort());
  });
});
