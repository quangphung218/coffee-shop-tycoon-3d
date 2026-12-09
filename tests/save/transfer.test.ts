import { describe, expect, it } from 'vitest';
import { SAVE_VERSION, loadGame, openSave, saveGame, saveKey, slotConsent } from '../../src/save/save';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { importSave, readImport } from '../../src/save/transfer';
import { dispatch, step } from '../../src/sim';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { playDay } from '../integration/helpers';

// #130: Xuất file writes a slot's exact bytes; Nhập file reads them back
// through migrate and writes Ô lưu 1–3 through saveGame.

/** Two days played, then the third open for 90 game minutes: customers, orders and staff mid-move. */
function midDay(): GameState {
  const s = createNewGame('Cà Phê Gió Mùa', 'normal', 42);
  s.runId = 'run-a';
  s.branchId = 'line-a';
  for (let d = 0; d < 2; d++) {
    playDay(s);
    expect(dispatch(s, { type: 'next_day' })).toBe(true);
  }
  expect(dispatch(s, { type: 'start_day' })).toBe(true);
  for (let i = 0; i < 90; i++) step(s, 1);
  s.events = [];
  return s;
}

const stateText = (s: GameState): string => JSON.stringify({ ...s, events: [] });

function loaded(slot: '1' | '2' | '3' | `line:${string}`, storage: StorageLike): GameState {
  const r = loadGame(slot, storage);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

/** Exports `slot` (its exact bytes), imports the file into Ô lưu `to` of `into`. */
function roundTrip(from: StorageLike, slot: '1' | `line:${string}`, into: StorageLike, to: '1' | '2' | '3'): void {
  const opened = openSave(slot, from);
  if (!opened.ok) throw new Error(opened.error.message);
  expect(opened.value.text).toBe(from.getItem(saveKey(slot)));
  const file = readImport(opened.value.text);
  if (!file.ok) throw new Error(file.kind);
  expect(importSave(file.value, to, into, 5_000).ok).toBe(true);
}

/** A save of `state` written at `version`, as tests/save shape each old version. */
function atVersion(state: GameState, version: number): string {
  const s: Record<string, unknown> = JSON.parse(stateText(state));
  if (version === 0) {
    // The prototype format: a bare state, no wrapper, none of the fields v1 added.
    for (const k of ['events', 'campaigns', 'orders', 'history', 'reviews', 'candidates', 'spawnAccumulator', 'today', 'seed', 'shopLevel', 'xp', 'missions']) delete s[k];
    return JSON.stringify(s);
  }
  if (version === 1) for (const k of ['seed', 'shopLevel', 'xp', 'missions']) delete s[k];
  if (version <= 8) delete s.highWageSinceDay;
  return JSON.stringify({ version, savedAt: 1_700_000_000_000, state: s });
}

describe('#130 export → import round trip', { timeout: 60_000 }, () => {
  it('gives the same game in another browser as loading the original slot (events excluded)', () => {
    const a = createMemoryStorage();
    const game = midDay();
    expect(game.customers.length).toBeGreaterThan(0);
    expect(saveGame(game, 'line:line-a', a, 1_000).ok).toBe(true);
    const b = createMemoryStorage();
    roundTrip(a, 'line:line-a', b, '2');
    expect(stateText(loaded('2', b))).toBe(stateText(loaded('line:line-a', a)));
    expect(stateText(loaded('2', b))).toBe(stateText(game));
  });

  it('imports into another slot of the same browser and leaves the original as it was', () => {
    const a = createMemoryStorage();
    expect(saveGame(midDay(), '1', a, 1_000).ok).toBe(true);
    const before = a.getItem(saveKey('1'));
    roundTrip(a, '1', a, '3');
    expect(a.getItem(saveKey('1'))).toBe(before);
    expect(stateText(loaded('3', a))).toBe(stateText(loaded('1', a)));
  });

  for (const version of [2, 7]) {
    it(`a v${version} slot exported as is imports to the game that slot loads`, () => {
      const a = createMemoryStorage();
      a.setItem(saveKey('1'), atVersion(midDay(), version));
      const b = createMemoryStorage();
      roundTrip(a, '1', b, '1');
      expect(stateText(loaded('1', b))).toBe(stateText(loaded('1', a)));
      expect(JSON.parse(b.getItem(saveKey('1'))!).version).toBe(SAVE_VERSION);
    });
  }
});

describe('#130 readImport: every save version', () => {
  const base = createNewGame('Quán Cũ', 'normal', 9);
  base.day = 3;
  for (let version = 0; version <= SAVE_VERSION; version++) {
    it(`takes a v${version} save and brings it to v${SAVE_VERSION}`, () => {
      const r = readImport(atVersion(base, version));
      if (!r.ok) throw new Error(`v${version}: ${r.kind}`);
      expect(r.value.version).toBe(SAVE_VERSION);
      expect(r.value.state.shopName).toBe('Quán Cũ');
      expect(r.value.state.day).toBe(3);
      const storage = createMemoryStorage();
      expect(importSave(r.value, '1', storage).ok).toBe(true);
      expect(loaded('1', storage).shopName).toBe('Quán Cũ');
    });
  }
});

describe('#130 readImport refuses', () => {
  const good = JSON.parse(atVersion(createNewGame('Quán Q', 'normal', 1), SAVE_VERSION));
  const cases: [string, string, string][] = [
    ['text that is not JSON', 'not_json', 'Quán Q ngày 4'],
    ['a JSON cut short', 'not_json', JSON.stringify(good).slice(0, 200)],
    ['an empty file', 'not_json', ''],
    ['a JSON list', 'not_save', '[1,2,3]'],
    ['a JSON string', 'not_save', '"hello"'],
    ['null', 'not_save', 'null'],
    ['an object that is no save', 'not_save', JSON.stringify({ musicVolume: 0.5, sfxVolume: 1 })],
    ['a save of a newer game', 'newer', JSON.stringify({ ...good, version: SAVE_VERSION + 1 })],
    ['a save with a broken version', 'broken', JSON.stringify({ ...good, version: -1 })],
    ['a save without its game fields', 'broken', JSON.stringify({ version: SAVE_VERSION, savedAt: 1, state: { shopName: 'Q' } })],
    ['a save with money that is not a number', 'broken', JSON.stringify({ ...good, state: { ...good.state, money: 'nhiều' } })],
    ['a save in a phase the game has no way out of', 'broken', JSON.stringify({ ...good, state: { ...good.state, phase: 'night' } })],
    ['a bare state missing its fields', 'broken', JSON.stringify({ shopName: 'Q' })],
    // #130 review: migration step 1 read `.enabled` of each menu entry and threw on null.
    ['a v1 save with a menu of [null]', 'broken', JSON.stringify({ version: 1, state: { shopName: 'x', menu: [null] } })],
    ['a bare v0 state with a menu of [null]', 'broken', JSON.stringify({ shopName: 'x', menu: [null] })],
    ['a v1 save with a menu entry that is a number', 'broken', JSON.stringify({ version: 1, state: { shopName: 'x', menu: [3] } })],
  ];
  for (const [what, kind, text] of cases) {
    it(`${what} (${kind})`, () => {
      expect(readImport(text)).toEqual({ ok: false, kind });
    });
  }
});

describe('#130 importSave writes only the slot, as this browser', () => {
  function file(extra: Record<string, unknown>) {
    const s = createNewGame('Quán Q', 'normal', 1);
    const r = readImport(JSON.stringify({ version: SAVE_VERSION, savedAt: 1_000, state: s, ...extra }));
    if (!r.ok) throw new Error(r.kind);
    return r.value;
  }

  it('writes Ô lưu N through saveGame and no other key', () => {
    const storage = createMemoryStorage();
    storage.setItem('cst3d:settings', '{}');
    storage.setItem(saveKey('line:x'), 'line bytes');
    importSave(file({}), '2', storage, 9_000);
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).sort();
    expect(keys).toEqual(['cst3d:save:2', 'cst3d:save:line:x', 'cst3d:settings']);
    expect(storage.getItem(saveKey('line:x'))).toBe('line bytes');
  });

  it("does not take the file's analytics consent: the slot says unasked, so loading keeps this browser's choice", () => {
    const storage = createMemoryStorage();
    importSave(file({ analyticsConsent: 'yes' }), '1', storage, 9_000);
    expect(slotConsent('1', storage)).toBe('unasked');
  });

  it('drops a rescue flag, so the next page open does not move the slot to a line', () => {
    const storage = createMemoryStorage();
    importSave(file({ rescue: true }), '1', storage, 9_000);
    expect(JSON.parse(storage.getItem(saveKey('1'))!).rescue).toBeUndefined();
  });

  it('keeps the save time, but never one ahead of this clock', () => {
    const storage = createMemoryStorage();
    importSave(file({ savedAt: 1_000 }), '1', storage, 9_000);
    expect(JSON.parse(storage.getItem(saveKey('1'))!).savedAt).toBe(1_000);
    importSave(file({ savedAt: 9_000 + 86_400_000 }), '2', storage, 9_000);
    expect(JSON.parse(storage.getItem(saveKey('2'))!).savedAt).toBe(9_000);
    importSave(file({ savedAt: 0 }), '3', storage, 9_000);
    expect(JSON.parse(storage.getItem(saveKey('3'))!).savedAt).toBe(9_000);
  });

  it('reports a full storage and leaves the slot as it was', () => {
    const storage = createMemoryStorage();
    storage.setItem(saveKey('1'), 'old');
    const full: StorageLike = {
      ...storage,
      getItem: (k) => storage.getItem(k),
      key: (i) => storage.key(i),
      get length() {
        return storage.length;
      },
      setItem: () => {
        throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      },
    };
    const r = importSave(file({}), '1', full, 9_000);
    expect(r.ok ? 'ok' : r.error.kind).toBe('quota');
    expect(storage.getItem(saveKey('1'))).toBe('old');
  });
});

describe('#130 review: a stored slot of an old save that migration cannot read', () => {
  const broken = JSON.stringify({ version: 1, state: { shopName: 'x', menu: [null] } });

  it('loads as an error, never a throw, and Tải game still lists every slot', async () => {
    const { listSlots } = await import('../../src/save/save');
    const storage = createMemoryStorage();
    storage.setItem(saveKey('2'), broken);
    expect(saveGame(createNewGame('Quán Tốt', 'normal', 3), '1', storage, 1).ok).toBe(true);
    const r = loadGame('2', storage);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error.kind).toBe('invalid');
    expect(() => listSlots(storage)).not.toThrow();
    const slots = listSlots(storage);
    expect(slots.find((s) => s.slot === '2')?.error).toBeTruthy();
    expect(slots.find((s) => s.slot === '1')?.shopName).toBe('Quán Tốt');
    // Nothing is written or removed.
    expect(storage.getItem(saveKey('2'))).toBe(broken);
  });
});
