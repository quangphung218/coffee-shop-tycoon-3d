import { describe, expect, it, vi } from 'vitest';
import { LEGACY_AUTO, MANUAL_SLOTS, SAVE_VERSION, lineSlot, listSlots, loadGame, migrateLayout, saveGame, saveKey, writeLine, type LineParent } from '../../src/save/save';
import { listSlotSummaries } from '../../src/save/slots';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';

/**
 * One autosave key per line (#120), at the save layer: writeLine's order
 * (write first, then retire the parent while its bytes still match) and
 * migrateLayout from the older layout. "ca N" is row N of the design's case
 * table (runs/20261205-190039-reviewer-coffee-shop-tycoon-3d, §3).
 */

const LINE_PREFIX = 'cst3d:save:line:';

function run(name: string, day: number, extra: Partial<GameState> = {}): GameState {
  const s = createNewGame(name, 'normal', 7);
  Object.assign(s, { runId: `run-${name}`, day, ...extra });
  return s;
}

/** Bytes of `state` as the game writes them, without touching `storage`. */
function bytes(state: GameState, savedAt = 1000): string {
  const scratch = createMemoryStorage();
  saveGame(state, '1', scratch, savedAt);
  return scratch.getItem(saveKey('1'))!;
}

function lineKeys(storage: StorageLike): string[] {
  const out: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i)!;
    if (k.startsWith(LINE_PREFIX)) out.push(k);
  }
  return out.sort();
}

function snapshot(storage: StorageLike): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i)!;
    out[k] = storage.getItem(k)!;
  }
  return out;
}

/** A store that logs every write and can be told to throw on some of them. */
function logged(inner: StorageLike = createMemoryStorage()) {
  const log: string[] = [];
  let failSet: ((key: string) => boolean) | null = null;
  let failRemove: ((key: string) => boolean) | null = null;
  const store: StorageLike = {
    getItem: (k) => inner.getItem(k),
    setItem: (k, v) => {
      log.push(`set ${k}`);
      if (failSet?.(k)) throw new DOMException('full', 'QuotaExceededError');
      inner.setItem(k, v);
    },
    removeItem: (k) => {
      log.push(`remove ${k}`);
      if (failRemove?.(k)) throw new Error('denied');
      inner.removeItem(k);
    },
    get length() {
      return inner.length;
    },
    key: (i) => inner.key(i),
  };
  return {
    store,
    log,
    failSetOn(f: ((key: string) => boolean) | null) {
      failSet = f;
    },
    failRemoveOn(f: ((key: string) => boolean) | null) {
      failRemove = f;
    },
  };
}

describe('writeLine: write the new moment first, then retire the parent', () => {
  it('writes only the line\'s own key and retires a parent that still holds the bytes opened', () => {
    const storage = createMemoryStorage();
    const p = bytes(run('P', 3, { branchId: 'p' }));
    storage.setItem(saveKey(lineSlot('p')), p);
    const r = writeLine(run('P', 4, { branchId: 'c' }), { slot: lineSlot('p'), text: p }, storage, 2000);
    expect(r.ok && r.value.parent).toBe('removed');
    expect(lineKeys(storage)).toEqual([saveKey(lineSlot('c'))]);
  });

  it('ca 13: a parent another tab wrote since it was opened is kept', () => {
    const storage = createMemoryStorage();
    const day8 = bytes(run('B', 8, { branchId: 'b1' }));
    const day9 = bytes(run('B', 9, { branchId: 'b1' }));
    storage.setItem(saveKey(lineSlot('b1')), day9);
    const r = writeLine(run('B', 9, { branchId: 'n' }), { slot: lineSlot('b1'), text: day8 }, storage);
    expect(r.ok && r.value.parent).toBe('kept');
    expect(storage.getItem(saveKey(lineSlot('b1')))).toBe(day9);
    expect(lineKeys(storage)).toEqual([saveKey(lineSlot('b1')), saveKey(lineSlot('n'))].sort());
  });

  it('never removes Ô lưu 1–3, even named as a parent with matching bytes', () => {
    const storage = createMemoryStorage();
    const own = bytes(run('Của tôi', 3));
    storage.setItem(saveKey('1'), own);
    const parent = { slot: '1', text: own } as unknown as LineParent;
    const r = writeLine(run('Của tôi', 4, { branchId: 'c' }), parent, storage);
    expect(r.ok && r.value.parent).toBe('kept');
    expect(storage.getItem(saveKey('1'))).toBe(own);
  });

  it('ca 7, ca 28: a state a save cannot hold touches no key; the parent stays for the next good write', () => {
    const { store, log } = logged();
    const p = bytes(run('P', 3, { branchId: 'p' }));
    store.setItem(saveKey(lineSlot('p')), p);
    log.length = 0;
    const parent: LineParent = { slot: lineSlot('p'), text: p };
    const bad = run('P', 5, { branchId: 'c', money: Number.NaN });
    const r = writeLine(bad, parent, store);
    expect(r.ok ? 'ok' : r.error.kind).toBe('invalid');
    expect(log).toEqual([]);
    bad.money = 1000;
    expect(writeLine(bad, parent, store).ok).toBe(true);
    expect(log).toEqual([`set ${saveKey(lineSlot('c'))}`, `remove ${saveKey(lineSlot('p'))}`]);
  });

  it('ca 8: a full storage fails as quota, before any removeItem; the parent stays', () => {
    const { store, log, failSetOn } = logged();
    const p = bytes(run('W', 3, { branchId: 'w' }));
    store.setItem(saveKey(lineSlot('w')), p);
    log.length = 0;
    failSetOn((k) => k.startsWith(LINE_PREFIX));
    const r = writeLine(run('W', 5, { branchId: 'c' }), { slot: lineSlot('w'), text: p }, store);
    expect(r.ok ? 'ok' : r.error.kind).toBe('quota');
    expect(log).toEqual([`set ${saveKey(lineSlot('c'))}`]);
    expect(store.getItem(saveKey(lineSlot('w')))).toBe(p);
  });

  it('ca 20: storage that cannot be read gets no setItem and no removeItem', () => {
    const { store, log } = logged();
    vi.spyOn(store, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    const r = writeLine(run('Q', 1, { branchId: 'q' }), { slot: lineSlot('p'), text: 'x' }, store);
    expect(r.ok ? 'ok' : r.error.kind).toBe('storage');
    expect(log).toEqual([]);
  });

  it('a parent whose read or removal throws after the write: the write still counts and the parent stays', () => {
    const { store, failRemoveOn } = logged();
    const p = bytes(run('P', 3, { branchId: 'p' }));
    store.setItem(saveKey(lineSlot('p')), p);
    failRemoveOn(() => true);
    const r = writeLine(run('P', 4, { branchId: 'c' }), { slot: lineSlot('p'), text: p }, store);
    expect(r.ok && r.value.parent).toBe('failed');
    expect(store.getItem(saveKey(lineSlot('p')))).toBe(p);
    expect(store.getItem(saveKey(lineSlot('c')))).not.toBeNull();
  });

  it('refuses a state without a line id', () => {
    const r = writeLine(run('Q', 1), undefined, createMemoryStorage());
    expect(r.ok).toBe(false);
  });
});

describe('listSlots and listSlotSummaries agree on lines', () => {
  it('list every line newest first, the older autosave while it is there, then Ô lưu 1–3', () => {
    const storage = createMemoryStorage();
    saveGame(run('A', 1, { branchId: 'a' }), lineSlot('a'), storage, 1000);
    saveGame(run('B', 2, { branchId: 'b' }), lineSlot('b'), storage, 3000);
    storage.setItem(saveKey(lineSlot('z')), '{broken');
    storage.setItem(saveKey(LEGACY_AUTO), bytes(run('Cũ', 5), 2000));
    saveGame(run('Của tôi', 1), '2', storage, 500);
    const order = ['line:b', 'auto', 'line:a', 'line:z', '1', '2', '3'];
    expect(listSlots(storage).map((s) => s.slot)).toEqual(order);
    expect(listSlotSummaries(storage).map((s) => s.slot)).toEqual(order);
    expect(listSlots(storage).find((s) => s.slot === 'line:z')?.error).toBe('corrupt');
  });

  it('a store whose keys cannot be listed shows Ô lưu 1–3', () => {
    const storage = createMemoryStorage();
    Object.defineProperty(storage, 'length', {
      get: () => {
        throw new Error('denied');
      },
    });
    expect(listSlots(storage).map((s) => s.slot)).toEqual(['1', '2', '3']);
  });
});

describe('migrateLayout: the older layout to one key per line', () => {
  /** A save of the older layout: `rescue` on the wrapper, `lineage` in the state, as #112 wrote them. */
  function oldFile(state: GameState, rescue = false): string {
    return JSON.stringify({ version: SAVE_VERSION, savedAt: 1000, analyticsConsent: 'unasked', ...(rescue ? { rescue: true } : {}), state: { ...state, events: [] } });
  }

  it('ca 24: the shared autosave (v6, no branchId) moves byte for byte, a rescue copy too; Ô lưu 1–3 left alone; a second run changes nothing', () => {
    const storage = createMemoryStorage();
    const auto = JSON.stringify({ version: 6, savedAt: 1000, state: { ...run('R', 4), runId: undefined } });
    storage.setItem(saveKey(LEGACY_AUTO), auto);
    const rescue = oldFile(run('Q', 2, { branchId: 'q1', lineage: [{ branchId: 'q0', day: 1, minute: 420 }] } as Partial<GameState>), true);
    storage.setItem(saveKey('2'), rescue);
    const own = oldFile(run('Của tôi', 3));
    storage.setItem(saveKey('1'), own);
    migrateLayout(storage);
    expect(storage.getItem(saveKey(LEGACY_AUTO))).toBeNull();
    expect(storage.getItem(saveKey('2'))).toBeNull();
    expect(storage.getItem(saveKey('1'))).toBe(own);
    const texts = lineKeys(storage).map((k) => storage.getItem(k));
    expect(texts.sort()).toEqual([auto, rescue].sort());
    expect(storage.getItem(saveKey(lineSlot('q1')))).toBe(rescue);
    const once = snapshot(storage);
    migrateLayout(storage);
    expect(snapshot(storage)).toEqual(once);
    // The moved saves load; lineage and the rescue mark are gone from what loads.
    for (const k of lineKeys(storage)) {
      const r = loadGame(k.slice('cst3d:save:'.length) as `line:${string}`, storage);
      expect(r.ok).toBe(true);
      if (r.ok) expect('lineage' in r.value).toBe(false);
    }
  });

  it('ca 25: an autosave that does not load (JSON cut, newer version) is copied byte for byte and listed as broken', () => {
    for (const text of ['{"version":', JSON.stringify({ version: SAVE_VERSION + 1, state: {} })]) {
      const storage = createMemoryStorage();
      storage.setItem(saveKey(LEGACY_AUTO), text);
      migrateLayout(storage);
      expect(storage.getItem(saveKey(LEGACY_AUTO))).toBeNull();
      const [key] = lineKeys(storage);
      expect(storage.getItem(key!)).toBe(text);
      expect(listSlots(storage)[0]?.error).toBeDefined();
    }
  });

  it('ca 26: a branchId whose line key holds other bytes goes to a new id; that line stays', () => {
    const storage = createMemoryStorage();
    const theirs = bytes(run('B', 9, { branchId: 'b' }));
    storage.setItem(saveKey(lineSlot('b')), theirs);
    const auto = oldFile(run('B', 5, { branchId: 'b' }));
    storage.setItem(saveKey(LEGACY_AUTO), auto);
    migrateLayout(storage);
    expect(storage.getItem(saveKey(lineSlot('b')))).toBe(theirs);
    expect(lineKeys(storage)).toHaveLength(2);
    expect(lineKeys(storage).map((k) => storage.getItem(k))).toContain(auto);
  });

  it('ca 27: a copy that throws keeps the autosave, listed in Tải game; the next open moves it', () => {
    const { store, failSetOn } = logged();
    const auto = oldFile(run('R', 4, { branchId: 'r' }));
    store.setItem(saveKey(LEGACY_AUTO), auto);
    failSetOn((k) => k.startsWith(LINE_PREFIX));
    migrateLayout(store);
    expect(store.getItem(saveKey(LEGACY_AUTO))).toBe(auto);
    expect(listSlots(store).map((s) => s.slot)).toContain(LEGACY_AUTO);
    failSetOn(null);
    migrateLayout(store);
    expect(store.getItem(saveKey(LEGACY_AUTO))).toBeNull();
    expect(store.getItem(saveKey(lineSlot('r')))).toBe(auto);
  });

  it('a copy that reads back different keeps the source', () => {
    const inner = createMemoryStorage();
    const store: StorageLike = { ...inner, getItem: inner.getItem, removeItem: inner.removeItem, key: inner.key, get length() { return inner.length; }, setItem: (k, v) => inner.setItem(k, k.startsWith(LINE_PREFIX) ? v.slice(0, 10) : v) };
    const auto = oldFile(run('R', 4, { branchId: 'r' }));
    inner.setItem(saveKey(LEGACY_AUTO), auto);
    migrateLayout(store);
    expect(inner.getItem(saveKey(LEGACY_AUTO))).toBe(auto);
  });

  /** A move that stopped after the copy (removeItem threw, or the page closed): the next open finds the copy and only removes the source. */
  const stopped: [string, (s: StorageLike) => string, string][] = [
    ['the shared autosave without branchId', (s) => {
      const t = JSON.stringify({ version: 6, savedAt: 1000, state: { ...run('R', 4), runId: undefined } });
      s.setItem(saveKey(LEGACY_AUTO), t);
      return t;
    }, saveKey(LEGACY_AUTO)],
    ['the shared autosave whose branchId key holds other bytes', (s) => {
      s.setItem(saveKey(lineSlot('b')), bytes(run('B', 9, { branchId: 'b' })));
      const t = oldFile(run('B', 5, { branchId: 'b' }));
      s.setItem(saveKey(LEGACY_AUTO), t);
      return t;
    }, saveKey(LEGACY_AUTO)],
    ['a rescue copy in Ô lưu 3', (s) => {
      const t = oldFile(run('Q', 2), true);
      s.setItem(saveKey('3'), t);
      return t;
    }, saveKey('3')],
  ];
  for (const [name, setup, sourceKey] of stopped) {
    it(`a move stopped between copy and delete leaves one copy only: ${name}`, () => {
      const { store, failRemoveOn } = logged();
      const text = setup(store);
      const before = lineKeys(store).length;
      failRemoveOn((k) => k === sourceKey);
      migrateLayout(store);
      expect(store.getItem(sourceKey)).toBe(text);
      failRemoveOn(null);
      migrateLayout(store);
      migrateLayout(store);
      expect(store.getItem(sourceKey)).toBeNull();
      expect(lineKeys(store)).toHaveLength(before + 1);
      expect(lineKeys(store).filter((k) => store.getItem(k) === text)).toHaveLength(1);
    });
  }

  it('a source an older tab wrote between the copy and the delete is kept (shared autosave and rescue copy)', () => {
    for (const source of [LEGACY_AUTO, '2'] as const) {
      const inner = createMemoryStorage();
      const first = oldFile(run('R', 4, { branchId: 'r' }), source !== LEGACY_AUTO);
      const later = oldFile(run('R', 5, { branchId: 'r' }), source !== LEGACY_AUTO);
      inner.setItem(saveKey(source), first);
      const store: StorageLike = {
        getItem: (k) => inner.getItem(k),
        removeItem: (k) => inner.removeItem(k),
        key: (i) => inner.key(i),
        get length() {
          return inner.length;
        },
        setItem: (k, v) => {
          inner.setItem(k, v);
          // The older build's tab writes its source again right after the copy lands.
          if (k.startsWith(LINE_PREFIX)) inner.setItem(saveKey(source), later);
        },
      };
      migrateLayout(store);
      expect(inner.getItem(saveKey(source)), source).toBe(later);
      expect(inner.getItem(saveKey(lineSlot('r')))).toBe(first);
    }
  });

  it('leaves Ô lưu 1–3 without the rescue mark, and a store with nothing old, untouched', () => {
    const { store, log } = logged();
    for (const s of MANUAL_SLOTS) store.setItem(saveKey(s), oldFile(run(`Của tôi ${s}`, 1)));
    store.setItem(saveKey(lineSlot('x')), bytes(run('X', 2, { branchId: 'x' })));
    log.length = 0;
    migrateLayout(store);
    expect(log).toEqual([]);
  });
});
