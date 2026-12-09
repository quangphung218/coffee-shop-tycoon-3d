import { describe, expect, it } from 'vitest';
import { loadGame, migrate, saveGame } from '../../src/save/save';
import { SAVE_VERSION } from '../../src/save/slots';
import { createMemoryStorage } from '../../src/save/storage';
import { spawnCustomer } from '../../src/sim/customers';
import { dispatch } from '../../src/sim/index';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { playDay } from '../integration/helpers';

/**
 * #137 adds `assist` to GameState and `assisted` marks to customers, days,
 * reports and week results, all optional, so SAVE_VERSION stays: older saves
 * load with the assist off, saves with it keep it, and broken values are
 * dropped rather than shown.
 */

type Raw = Record<string, unknown>;

function load(file: unknown): GameState {
  const r = migrate(file);
  if (!r.ok) throw new Error(r.error.message);
  expect(r.value.version).toBe(SAVE_VERSION);
  return r.value.state;
}

function roundTrip(state: GameState): GameState {
  const storage = createMemoryStorage();
  expect(saveGame(state, '2', storage, 1).ok).toBe(true);
  const r = loadGame('2', storage);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

describe('#137 patience assist in saves', () => {
  it('loads a save from before the assist (every older version) with it off, and new customers get the usual patience', () => {
    const played = createNewGame('Quán cũ', 'normal', 313);
    playDay(played);
    const old = JSON.parse(JSON.stringify(played)) as Raw;
    expect(old.assist).toBeUndefined();
    for (const version of [SAVE_VERSION, 3]) {
      const g = load({ version, savedAt: 1, state: structuredClone(old) });
      expect(g.assist).toBeUndefined();
      expect(g.lastReport?.assisted).toBeUndefined();
      dispatch(g, { type: 'next_day' });
      dispatch(g, { type: 'start_day' });
      const c = spawnCustomer(g)!;
      expect(c.assisted).toBeUndefined();
    }
  });

  it('keeps the assist and its marks through save and load, mid-day too', () => {
    const g = createNewGame('Quán mới', 'normal', 21);
    dispatch(g, { type: 'set_assist', patience: true });
    dispatch(g, { type: 'start_day' });
    const c = spawnCustomer(g)!;
    const back = roundTrip(g);
    expect(back.assist).toEqual({ patience: true });
    expect(back.today.assisted).toBe(true);
    const kept = back.customers.find((x) => x.id === c.id)!;
    expect(kept.assisted).toBe(true);
    expect(kept.maxPatience).toBe(c.maxPatience);
    // Loaded mid-day with it on: the next customer is helped as before the save.
    expect(spawnCustomer(back)!.assisted).toBe(true);

    const off = createNewGame('Quán tắt', 'normal', 21);
    dispatch(off, { type: 'set_assist', patience: false });
    expect(roundTrip(off).assist).toEqual({ patience: false });
  });

  it('keeps the report and week marks of an assisted day', () => {
    const g = createNewGame('Quán báo cáo', 'normal', 8);
    dispatch(g, { type: 'set_assist', patience: true });
    playDay(g);
    expect(g.lastReport?.assisted).toBe(true);
    const back = roundTrip(g);
    expect(back.lastReport?.assisted).toBe(true);
    expect(back.today.assisted).toBe(true);
  });

  it('turns a malformed assist off and drops assisted marks that are not true', () => {
    const g = createNewGame('Quán hỏng', 'normal', 4);
    playDay(g);
    const raw = JSON.parse(JSON.stringify(g)) as Raw;
    for (const bad of ['on', 1, null, { patience: 'yes' }, { patience: 1 }, []]) {
      const state = { ...structuredClone(raw), assist: bad };
      expect(load({ version: SAVE_VERSION, savedAt: 1, state }).assist, JSON.stringify(bad)).toBeUndefined();
    }
    // Extra keys are dropped; the flag stays.
    expect(load({ version: SAVE_VERSION, savedAt: 1, state: { ...structuredClone(raw), assist: { patience: true, x: 1 } } }).assist).toEqual({ patience: true });

    const marked = structuredClone(raw) as Raw & { today: Raw; lastReport: Raw; history: Raw[] };
    marked.today.assisted = 'yes';
    marked.lastReport.assisted = 1;
    marked.history = [{ ...marked.today, assisted: 'yes' }];
    const loaded = load({ version: SAVE_VERSION, savedAt: 1, state: marked });
    expect(loaded.today.assisted).toBeUndefined();
    expect(loaded.lastReport?.assisted).toBeUndefined();
    expect(loaded.history.every((d) => d.assisted === undefined)).toBe(true);
  });

  it('drops a non-true assisted mark on a customer and on the week result', () => {
    const g = createNewGame('Quán khách', 'normal', 21);
    dispatch(g, { type: 'start_day' });
    spawnCustomer(g);
    const raw = JSON.parse(JSON.stringify(g)) as Raw & { customers: Raw[]; week: Raw };
    raw.customers[0]!.assisted = 'yes';
    raw.week.result = { revenue: 0, revenueTarget: 1, stars: 3, starsTarget: 4, score: 0, cups: 0, days: [], assisted: 'yes' };
    const loaded = load({ version: SAVE_VERSION, savedAt: 1, state: raw });
    expect(loaded.customers[0]!.assisted).toBeUndefined();
    expect(loaded.week?.result?.assisted).toBeUndefined();
  });
});
