import { describe, expect, it } from 'vitest';
import { loadGame, migrate, saveGame } from '../../src/save/save';
import { SAVE_VERSION } from '../../src/save/slots';
import { createMemoryStorage } from '../../src/save/storage';
import { dispatch } from '../../src/sim/index';
import { newItemOffer } from '../../src/sim/newItem';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { playDay } from '../integration/helpers';

/**
 * #214 adds `newItemsAnswered` to GameState, optional, so SAVE_VERSION stays:
 * older saves load without it, an answered offer stays answered after a
 * reload, and broken values are dropped.
 */

function day2(): GameState {
  const s = createNewGame('Quán Món Mới', 'normal', 21);
  dispatch(s, { type: 'apply_restock' });
  playDay(s);
  dispatch(s, { type: 'next_day' });
  return s;
}

function roundTrip(state: GameState): GameState {
  const storage = createMemoryStorage();
  expect(saveGame(state, '2', storage, 1).ok).toBe(true);
  const r = loadGame('2', storage);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

function load(state: unknown, version: number = SAVE_VERSION): GameState {
  const r = migrate({ version, savedAt: 1, state: structuredClone(state) });
  if (!r.ok) throw new Error(r.error.message);
  return r.value.state;
}

describe('#214 answered new items in saves', () => {
  it('keeps an offer not answered yet, and one used or passed over stays gone after a reload', () => {
    expect(newItemOffer(roundTrip(day2()))).toBe('cappuccino');

    const used = day2();
    dispatch(used, { type: 'set_menu_item', itemId: 'cappuccino', enabled: true });
    dispatch(used, { type: 'set_menu_item', itemId: 'cappuccino', enabled: false });
    const usedBack = roundTrip(used);
    expect(usedBack.newItemsAnswered).toEqual(['cappuccino']);
    expect(newItemOffer(usedBack)).toBeNull();

    const passed = day2();
    dispatch(passed, { type: 'start_day' });
    expect(roundTrip(passed).newItemsAnswered).toEqual(['cappuccino']);
  });

  it('loads a save from before the field, of this and an older version, and plays on', () => {
    const old = JSON.parse(JSON.stringify(day2())) as Record<string, unknown>;
    expect(old.newItemsAnswered).toBeUndefined();
    for (const version of [SAVE_VERSION, 3]) {
      const s = load(old, version);
      expect(s.newItemsAnswered).toBeUndefined();
      expect(newItemOffer(s)).toBe('cappuccino');
      expect(dispatch(s, { type: 'set_menu_item', itemId: 'cappuccino', enabled: true })).toBe(true);
      dispatch(s, { type: 'apply_restock' });
      playDay(s);
    }
  });

  it('makes no offer in an old save written while day 2 was open', () => {
    const open = day2();
    dispatch(open, { type: 'start_day' });
    delete open.newItemsAnswered;
    const s = load(open);
    expect(s.phase).not.toBe('preparation');
    expect(newItemOffer(s)).toBeNull();
  });

  it.each([['cappuccino'], [null], [{}], [3]])('drops a value that is not a list: %j', (bad) => {
    const s = load({ ...day2(), newItemsAnswered: bad });
    expect(s.newItemsAnswered).toBeUndefined();
    expect(newItemOffer(s)).toBe('cappuccino');
  });

  it('drops ids the menu does not know from the list and keeps its order', () => {
    expect(load({ ...day2(), newItemsAnswered: ['orange_juice', 'nope', 7, 'cappuccino', 'cappuccino'] }).newItemsAnswered).toEqual(['orange_juice', 'cappuccino']);
  });
});
