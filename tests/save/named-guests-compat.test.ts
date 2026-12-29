import { describe, expect, it } from 'vitest';
import { SAVE_VERSION, loadGame, migrate, openSave, saveGame } from '../../src/save/save';
import { decodeTransfer, encodeTransfer, importSave, readImport } from '../../src/save/transfer';
import { dispatch } from '../../src/sim/index';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { playDay, runOpenDay } from '../integration/helpers';
import { createMemoryStorage } from '../../src/save/storage';

const good = { visits: 2, good: 1, item: 'latte', last: 'wait', lastDay: 2, nextDay: 6 };

/** The state a save with these fields loads as. */
function load(over: Record<string, unknown>): GameState {
  const state = { ...createNewGame('Quán 246', 'normal', 42), ...over };
  const r = migrate(JSON.parse(JSON.stringify({ version: SAVE_VERSION, savedAt: 1, state })));
  if (!r.ok) throw new Error(r.error.message);
  return r.value.state;
}

describe('named guests in a save (#246)', () => {
  it('an old save opens and knows nobody', () => {
    expect('namedGuests' in load({})).toBe(false);
  });

  it('keeps visits, drink and last result through save and load, and plays on the same', () => {
    const s = createNewGame('Quán 246', 'normal', 42);
    dispatch(s, { type: 'apply_restock' });
    playDay(s);
    expect(s.namedGuests!.suong).toBeDefined();
    const storage = createMemoryStorage();
    expect(saveGame(s, '1', storage).ok).toBe(true);
    const r = loadGame('1', storage);
    if (!r.ok) throw new Error(r.error.message);
    const loaded = r.value;
    expect(loaded.namedGuests).toEqual(s.namedGuests);
    for (const g of [s, loaded]) {
      dispatch(g, { type: 'next_day' });
      dispatch(g, { type: 'apply_restock' });
      playDay(g);
    }
    expect(loaded.namedGuests).toEqual(s.namedGuests);
    expect(loaded.money).toBe(s.money);
  });

  it('"Chơi tiếp trên máy khác" carries them to the other device', async () => {
    const s = createNewGame('Quán 246', 'normal', 42);
    dispatch(s, { type: 'apply_restock' });
    playDay(s);
    const here = createMemoryStorage();
    expect(saveGame(s, '1', here).ok).toBe(true);
    const opened = openSave('1', here);
    if (!opened.ok) throw new Error(opened.error.message);
    const link = await decodeTransfer(await encodeTransfer(opened.value.text));
    if (!link.ok) throw new Error(link.kind);
    const read = readImport(link.text);
    if (!read.ok) throw new Error('not read');
    const there = createMemoryStorage();
    expect(importSave(read.value, '2', there).ok).toBe(true);
    const r = loadGame('2', there);
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.namedGuests).toEqual(s.namedGuests);
    expect(r.value.namedGuests!.suong).toBeDefined();
  });

  it.each([['a text', 'x'], ['a list', [1]], ['null', null], ['a number', 3]])('drops the field when it is %s, not the save', (_n, value) => {
    const s = load({ namedGuests: value });
    expect(s.namedGuests ?? {}).toEqual({});
    expect(s.shopName).toBe('Quán 246');
  });

  it.each([
    ['visits', 0],
    ['visits', '2'],
    ['good', 3],
    ['good', -1],
    ['item', 'tra_da'],
    ['last', 'price'],
    ['lastDay', null],
    ['nextDay', 1.5],
    ['nextDay', 2],
    ['broughtFriend', 'yes'],
  ])('drops only the guest whose %s is %j', (key, value) => {
    expect(load({ namedGuests: { suong: { ...good, [key]: value }, thinh: good, ai_do: good } }).namedGuests).toEqual({ thinh: good });
  });

  it('takes an unknown name off a customer in the shop', () => {
    const s = createNewGame('Quán 246', 'normal', 42);
    dispatch(s, { type: 'apply_restock' });
    dispatch(s, { type: 'start_day' });
    runOpenDay(s, { play: false, untilMinute: 13 * 60 });
    expect(s.customers.length).toBeGreaterThan(1);
    const customers = s.customers.map((c, i) => (i === 0 ? { ...c, guestId: 'ai_do' } : i === 1 ? { ...c, guestId: 'suong' } : { ...c, friendOf: 5 }));
    const loaded = load({ ...s, customers });
    expect(loaded.customers.map((c) => c.guestId)).toEqual(customers.map((_, i) => (i === 1 ? 'suong' : undefined)));
    expect(loaded.customers.every((c) => c.friendOf === undefined)).toBe(true);
  });
});
