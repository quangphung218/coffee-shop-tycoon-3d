// @long-game
import { describe, expect, it } from 'vitest';
import { shopObjects } from '../../src/sim/data/shopObjects';
import { dispatch } from '../../src/sim/index';
import { createNewGame } from '../../src/sim/state';
import type { DailyReport, GameState } from '../../src/sim/types';
import { playDay } from './helpers';

/** #257: the objects change no number. Same seed and commands, 30 days, with the gifts, without them, and with each put away as it comes. */
const SEEDS = [101, 102, 103, 104, 105, 106, 107, 108, 109, 110];
const DAYS = 30;
type Mode = 'gifts' | 'none' | 'away';

/** The state without what #257 added. */
function bare(s: GameState): unknown {
  const copy = structuredClone(s);
  for (const seen of Object.values(copy.namedGuests ?? {})) {
    delete seen.gift;
    delete seen.away;
  }
  for (const seen of Object.values(copy.regulars ?? {})) delete seen.away;
  for (const day of [copy.today, ...copy.history]) delete day.guestGift;
  return copy;
}

const figures = (r: DailyReport) => ({ day: r.day, profit: r.profit, arrived: r.customersArrived, served: r.customersServed, lost: r.customersLost, rating: r.ratingEnd });

function game(seed: number, mode: Mode): { days: unknown[]; end: unknown; objects: number; shown: number } {
  const s = createNewGame('Quán 257', 'normal', seed);
  const days: unknown[] = [];
  let objects = 0;
  for (let day = 1; day <= DAYS; day++) {
    dispatch(s, { type: 'apply_restock' });
    playDay(s, {
      onMinute: (st) => {
        if (mode === 'none') {
          for (const seen of Object.values(st.namedGuests ?? {})) delete seen.gift;
          delete st.today.guestGift;
        } else if (mode === 'away') for (const o of shopObjects(st)) if (!o.away) dispatch(st, { type: 'set_object_away', objectId: o.id, away: true });
      },
    });
    days.push(figures(s.lastReport!));
    objects = shopObjects(s).length;
    dispatch(s, { type: 'next_day' });
  }
  return { days, end: bare(s), objects, shown: shopObjects(s).filter((o) => !o.away).length };
}

describe('same result with, without and with every object put away (#257)', () => {
  it.each(SEEDS)('seed %i, 30 days', { timeout: 30_000 }, (seed) => {
    const [gifts, none, away] = (['gifts', 'none', 'away'] as const).map((mode) => game(seed, mode));
    expect(none!.days).toEqual(gifts!.days);
    expect(away!.days).toEqual(gifts!.days);
    expect(none!.end).toEqual(gifts!.end);
    expect(away!.end).toEqual(gifts!.end);
    // The three games did differ in what this test is about.
    expect(gifts!.shown).toBeGreaterThanOrEqual(3);
    expect(away!.objects).toBe(gifts!.objects);
    expect(away!.shown).toBe(0);
  });
});
