import { NAMED_GUESTS } from '../../src/sim/data/namedGuests';
import { dispatch } from '../../src/sim/index';
import { isUnlocked } from '../../src/sim/progression';
import { createNewGame } from '../../src/sim/state';
import type { Difficulty, GameState } from '../../src/sim/types';
import { readWay } from '../longsim/street';
import { playDay } from './helpers';

const HIRES = ['barista', 'server'] as const;

/** Two staff, High price from week 2 and High wage from week 3 where they can be set, a few upgrades. */
export function playStories(difficulty: Difficulty, seed: number, days: number, stories: boolean, each: (s: GameState) => void): void {
  const s = createNewGame('Quán phố', difficulty, seed);
  s.streetStories = stories;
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
