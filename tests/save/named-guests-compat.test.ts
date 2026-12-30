import { describe, expect, it } from 'vitest';
import { SAVE_VERSION, loadGame, migrate, openSave, saveGame } from '../../src/save/save';
import { decodeTransfer, encodeTransfer, importSave, readImport } from '../../src/save/transfer';
import { spawnCustomer } from '../../src/sim/customers';
import { recordNamedVisit } from '../../src/sim/namedGuests';
import { objectsOnShow, shopObjects } from '../../src/sim/data/shopObjects';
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

  it('keeps the object and its state (#257), and a save from before it has none', () => {
    const seen = { ...good, gift: 2, away: true };
    expect(load({ namedGuests: { suong: seen, thinh: good } }).namedGuests).toEqual({ suong: seen, thinh: good });
    expect(SAVE_VERSION).toBe(10);
  });

  it.each([
    ['gift', 0],
    ['gift', 3],
    ['gift', '1'],
    ['gift', null],
    ['away', false],
    ['away', 'yes'],
    ['away', 1],
  ])('drops only the value when %s is %j, and keeps the guest', (key, value) => {
    const other = key === 'gift' ? {} : { gift: 1 };
    expect(load({ namedGuests: { suong: { ...good, ...other, [key]: value } } }).namedGuests).toEqual({ suong: { ...good, ...other } });
  });

  it.each([7, undefined])('an object that comes after a load with gift %j and away stands in the shop', (gift) => {
    const s = load({ day: 5, namedGuests: { suong: { ...good, visits: 3, good: 3, gift, away: true } } });
    expect('away' in s.namedGuests!.suong!).toBe(false);
    dispatch(s, { type: 'apply_restock' });
    dispatch(s, { type: 'start_day' });
    const c = spawnCustomer(s)!;
    Object.assign(c, { guestId: 'suong', patience: c.maxPatience });
    recordNamedVisit(s, c, 'served');
    expect(objectsOnShow(s).map((o) => o.id)).toEqual(['suong']);
  });

  it('does the same for the object of a regular and for the gift of the day', () => {
    const hoa = { visits: 15, firstDay: 2, lastDay: 16, keptMilestones: 0 };
    expect(load({ regulars: { chi_hoa: { ...hoa, away: true } } }).regulars).toEqual({ chi_hoa: { ...hoa, away: true } });
    expect(load({ regulars: { chi_hoa: { ...hoa, away: 'x' } } }).regulars).toEqual({ chi_hoa: hoa });
    const { today } = createNewGame('Quán 246', 'normal', 42);
    expect(load({ today: { ...today, guestGift: 'suong' } }).today.guestGift).toBe('suong');
    for (const guestGift of ['ai_do', 3, null]) expect('guestGift' in load({ today: { ...today, guestGift } }).today).toBe(false);
  });

  it('save, reload and the link to another device keep every object', async () => {
    const s = createNewGame('Quán 246', 'normal', 42);
    s.namedGuests = { suong: { ...good, last: 'good', item: 'latte', gift: 1, away: true }, thinh: { ...good, last: 'good', item: 'espresso', gift: 2 } };
    s.regulars = { chi_hoa: { visits: 15, firstDay: 2, lastDay: 16, keptMilestones: 0, away: true } };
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
    for (const r of [loadGame('1', here), loadGame('2', there)]) {
      if (!r.ok) throw new Error(r.error.message);
      expect(shopObjects(r.value)).toEqual(shopObjects(s));
      expect(shopObjects(r.value).map((o) => o.away)).toEqual([true, false, true]);
    }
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
