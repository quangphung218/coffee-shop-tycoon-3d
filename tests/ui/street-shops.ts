import { expect } from 'vitest';
import { dispatch } from '../../src/sim';
import { UPGRADES } from '../../src/sim/data/upgrades';
import { createNewGame } from '../../src/sim/state';
import type { Difficulty, GameState, StaffRole, StreetStoryId } from '../../src/sim/types';

export interface ShopOpts {
  roles?: readonly StaffRole[];
  /** Levels of every upgrade, capped at its own maximum. */
  levels?: number;
  rating?: number;
  difficulty?: Difficulty;
  on?: boolean;
  seed?: number;
}

/** The Monday of week `index`, reached without playing: the evening before, then next_day (as tests/sim/street-stories.test.ts). */
export function monday(index: number, opts: ShopOpts = {}): GameState {
  const { roles = ['barista', 'server'], levels = 0, rating = 4.6, difficulty = 'normal', on = true, seed = 7 } = opts;
  const s = createNewGame('Quán phố', difficulty, seed);
  if (on) s.streetStories = true;
  s.money = 400_000_000;
  s.rating = rating;
  s.shopLevel = 10;
  for (const u of UPGRADES) if (levels > 0) s.upgrades[u.id] = Math.min(levels, u.maxLevel);
  for (const [i, role] of roles.entries()) {
    const pool = s.candidates[0] ?? { ...s.staff[0]!, id: 900 + i };
    s.staff.push({ ...structuredClone(s.staff[0] ?? hired(s)), ...pool, id: 500 + i, role } as GameState['staff'][number]);
  }
  s.week!.index = index - 1;
  s.week!.startedDay = (index - 2) * 7 + 1;
  s.day = s.today.day = (index - 1) * 7;
  s.week!.result = { revenue: 0, revenueTarget: 1, stars: 4, starsTarget: 4, score: 0, cups: 0, days: [] };
  s.phase = 'report';
  expect(dispatch(s, { type: 'next_day' })).toBe(true);
  s.events = [];
  return s;
}

/** A staff member as hire_staff makes one. */
function hired(s: GameState): GameState['staff'][number] {
  const copy = structuredClone(s);
  copy.phase = 'preparation';
  dispatch(copy, { type: 'hire_staff', candidateId: copy.candidates[0]!.id, role: 'barista' });
  return copy.staff[0]!;
}

/** A Monday whose stories are set by hand. */
export function mondayWith(stories: StreetStoryId[], opts: ShopOpts = {}): GameState {
  const s = monday(stories.length > 1 ? 5 : 3, opts);
  s.week!.street!.stories = stories;
  return s;
}
