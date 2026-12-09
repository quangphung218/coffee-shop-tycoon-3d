import { afterEach, describe, expect, it, vi } from 'vitest';
import { listSlots, loadGame, saveGame, saveKey, SAVE_VERSION } from '../../src/save/save';
import { listSlotSummaries } from '../../src/save/slots';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { dispatch, step } from '../../src/sim';
import { MENU } from '../../src/sim/data/menu';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';

/** #86: values inside a save are checked; a bad one is repaired or the slot shows Hỏng, never a stuck or NaN run. */

function storeAuto(edit: (state: Record<string, unknown>) => void, raw?: (text: string) => string): StorageLike {
  const storage = createMemoryStorage();
  const state = createNewGame('Quán Sửa', 'normal', 7);
  saveGame(state, '1', storage);
  const file = JSON.parse(storage.getItem(saveKey('1'))!) as { state: Record<string, unknown> };
  edit(file.state);
  const text = JSON.stringify(file);
  storage.setItem(saveKey('1'), raw ? raw(text) : text);
  return storage;
}

/** Loader, Load screen and Main Menu agree the slot is Hỏng ('invalid'). */
function expectBroken(storage: StorageLike): void {
  const r = loadGame('1', storage);
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.error.kind).toBe('invalid');
  expect(listSlots(storage)[0]!.error).toBe('invalid');
  expect(listSlotSummaries(storage)[0]!.error).toBe('invalid');
}

function load(storage: StorageLike): GameState {
  const r = loadGame('1', storage);
  if (!r.ok) throw new Error(r.error.message);
  expect(listSlotSummaries(storage)[0]!.error).toBeUndefined();
  return r.value;
}

describe('#86 values inside a save', () => {
  it('an unknown phase is Hỏng, not a run with no way forward', () => {
    expectBroken(storeAuto((s) => (s.phase = 'banana')));
  });

  it('a number field that is not finite is Hỏng (1e999 parses to Infinity)', () => {
    expectBroken(storeAuto((s) => (s.money = 123), (t) => t.replace('"money":123', '"money":1e999')));
    expectBroken(storeAuto((s) => (s.minute = 600), (t) => t.replace('"minute":600', '"minute":-1e999')));
  });

  it('a menu price that is not a finite number goes back to the default; a day of sales keeps money finite', () => {
    const storage = storeAuto((s) => {
      const menu = s.menu as Record<string, unknown>[];
      menu[0]!.price = 'x';
      menu[1]!.enabled = 'yes';
    });
    const state = load(storage);
    expect(state.menu[0]!.price).toBe(MENU.find((m) => m.id === state.menu[0]!.id)!.price);
    expect(state.menu[1]!.enabled).toBe(false);
    expect(dispatch(state, { type: 'apply_restock' })).toBe(true);
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    for (let i = 0; i < 600 && state.phase !== 'report'; i++) step(state, 1);
    expect(Number.isFinite(state.money)).toBe(true);
  });

  it('#131 a known item price off its 70-150% band or 1.000đ steps moves to the nearest valid one; the save version stays', () => {
    const storage = storeAuto((s) => {
      const menu = s.menu as Record<string, unknown>[];
      const at = (id: string) => menu.find((m) => m.id === id)!;
      at('latte').price = 1_000_000;
      at('espresso').price = 100;
      at('americano').price = 31_400;
      at('cappuccino').price = 52_000; // valid: kept
    });
    const state = load(storage);
    const price = (id: string) => state.menu.find((m) => m.id === id)!.price;
    expect(price('latte')).toBe(60_000);
    expect(price('espresso')).toBe(18_000);
    expect(price('americano')).toBe(31_000);
    expect(price('cappuccino')).toBe(52_000);
    expect(price('mocha')).toBe(45_000);
    expect((JSON.parse(storage.getItem(saveKey('1'))!) as { version: number }).version).toBe(SAVE_VERSION);
  });

  it('#131 prices the player set come back as set', () => {
    const storage = createMemoryStorage();
    const state = createNewGame('Quán Giá', 'normal', 7);
    expect(dispatch(state, { type: 'set_item_price', itemId: 'latte', price: 28_000 })).toBe(true);
    expect(dispatch(state, { type: 'set_item_price', itemId: 'cake', price: 52_000 })).toBe(true);
    saveGame(state, '1', storage);
    const loaded = load(storage);
    expect(loaded.menu).toEqual(state.menu);
  });

  it('null entries in the lists are dropped', () => {
    const state = load(
      storeAuto((s) => {
        for (const key of ['customers', 'staff', 'tables', 'orders', 'inventory', 'menu', 'missions', 'candidates', 'playerTasks', 'campaigns', 'history', 'reviews']) {
          if (Array.isArray(s[key])) (s[key] as unknown[]).push(null, 3, 'x');
        }
      }),
    );
    for (const key of ['customers', 'staff', 'tables', 'orders', 'inventory', 'menu', 'missions', 'candidates', 'playerTasks', 'campaigns', 'history', 'reviews'] as const) {
      expect((state[key] as unknown[]).every((x) => typeof x === 'object' && x !== null), key).toBe(true);
    }
  });

  it('today with missing or wrong fields is filled from a fresh day, keeping what is there', () => {
    const state = load(
      storeAuto((s) => {
        s.today = { revenue: 5000, sold: null, arrivalsByHour: 'x' };
      }),
    );
    expect(state.today.revenue).toBe(5000);
    expect(state.today.day).toBe(state.day);
    expect(state.today.sold).toEqual({});
    expect(state.today.arrivalsByHour).toHaveLength(24);
    expect(Number.isFinite(state.today.customersServed)).toBe(true);
  });

  it('saveGame refuses a state with a number that is not finite and keeps the last good save', () => {
    const storage = createMemoryStorage();
    const state = createNewGame('Quán NaN', 'normal', 7);
    expect(saveGame(state, '1', storage).ok).toBe(true);
    const before = storage.getItem(saveKey('1'));
    for (const key of ['money', 'xp', 'rating', 'day', 'minute'] as const) {
      const bad = { ...state, [key]: Number.NaN };
      const r = saveGame(bad, '1', storage);
      expect(r.ok, key).toBe(false);
      if (!r.ok) expect(r.error.kind).toBe('invalid');
      expect(storage.getItem(saveKey('1'))).toBe(before);
    }
    expect(storage.getItem(saveKey('1'))).not.toMatch(/"(money|xp|rating|day|minute)":null/);
  });

  it('a save the game wrote itself loads unchanged (no repair needed)', () => {
    const storage = createMemoryStorage();
    const state = createNewGame('Quán Lành', 'normal', 7);
    saveGame(state, '1', storage);
    const loaded = load(storage);
    expect(JSON.stringify({ ...loaded, runId: undefined })).toBe(JSON.stringify({ ...JSON.parse(JSON.stringify({ ...state, events: [] })), runId: undefined }));
    expect(SAVE_VERSION).toBeGreaterThan(0);
  });
});

describe('#85 defaultStorage when localStorage is blocked', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('falls back to memory and says it is not persistent', async () => {
    vi.resetModules();
    vi.stubGlobal('localStorage', undefined);
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('Access is denied for this document.', 'SecurityError');
      },
    });
    const mod = await import('../../src/save/storage');
    const s = mod.defaultStorage();
    s.setItem('k', 'v');
    expect(s.getItem('k')).toBe('v');
    expect(mod.isPersistentStorage(s)).toBe(false);
    expect(mod.isPersistentStorage()).toBe(false);
  });

  it('a working localStorage is persistent', async () => {
    vi.resetModules();
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    });
    const mod = await import('../../src/save/storage');
    expect(mod.isPersistentStorage(mod.defaultStorage())).toBe(true);
    expect(mod.isPersistentStorage(mod.createMemoryStorage())).toBe(true);
  });
});
