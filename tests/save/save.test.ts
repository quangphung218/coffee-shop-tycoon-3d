import { describe, expect, it } from 'vitest';
import { SAVE_VERSION, autosave, autosaveAtRisk, branchOff, checkAutosave, deleteSave, keepAutosave, listSlots, loadGame, migrate, saveGame, saveKey } from '../../src/save/save';
import { DEFAULT_SETTINGS, SETTINGS_KEY, loadSettings, saveSettings } from '../../src/save/settings';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { dispatch, isUnlocked, step } from '../../src/sim';
import { levelForXp, xpToReach } from '../../src/sim/data/levels';
import { CHAIR_OFFSET, buildNavGrid, isWalkable } from '../../src/sim/nav';
import { createDayStats, createNewGame, tablePosition } from '../../src/sim/state';
import type { Customer, GameState, Vec2 } from '../../src/sim/types';
import { getShopLayout } from '../../src/sim/upgrades';

function sampleState() {
  const s = createNewGame('Quán Test', 'normal', 2024);
  s.money = 1234000;
  s.day = 4;
  return s;
}

describe('saveGame / loadGame', () => {
  it('round-trips a game state', () => {
    const storage = createMemoryStorage();
    const s = sampleState();
    // A running game always has one (the shell sets it); without, load derives it.
    s.runId = 'run-1';
    expect(saveGame(s, '1', storage, 1000).ok).toBe(true);
    const r = loadGame('1', storage);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toEqual(s);
    expect(JSON.parse(storage.getItem('cst3d:save:1')!).version).toBe(SAVE_VERSION);
  });

  it('drops transient events from the save', () => {
    const storage = createMemoryStorage();
    const s = sampleState();
    s.events.push({ type: 'notify', level: 'info', text: 'hi' });
    saveGame(s, '2', storage);
    const r = loadGame('2', storage);
    expect(r.ok && r.value.events).toEqual([]);
    expect(s.events).toHaveLength(1);
  });

  it('autosaves to the auto slot', () => {
    const storage = createMemoryStorage();
    autosave(sampleState(), storage);
    expect(storage.getItem(saveKey('auto'))).not.toBeNull();
  });

  it('reports an empty slot as not_found', () => {
    const r = loadGame('3', createMemoryStorage());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.kind).toBe('not_found');
  });

  it('returns a typed error for broken JSON without overwriting it', () => {
    const storage = createMemoryStorage();
    storage.setItem('cst3d:save:1', '{not json');
    const r = loadGame('1', storage);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.kind).toBe('corrupt');
    expect(storage.getItem('cst3d:save:1')).toBe('{not json');
  });

  it('rejects valid JSON that is not a game', () => {
    const storage = createMemoryStorage();
    storage.setItem('cst3d:save:1', JSON.stringify({ version: 1, state: { hello: 1 } }));
    const r = loadGame('1', storage);
    expect(!r.ok && r.error.kind).toBe('invalid');
  });

  it('rejects saves from a newer version', () => {
    const r = migrate({ version: SAVE_VERSION + 1, savedAt: 0, state: sampleState() });
    expect(!r.ok && r.error.kind).toBe('version_unsupported');
  });

  it('does not throw when storage fails', () => {
    const broken: StorageLike = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };
    expect(saveGame(sampleState(), '1', broken).ok).toBe(false);
    const r = loadGame('1', broken);
    expect(!r.ok && r.error.kind).toBe('storage');
    expect(deleteSave('1', broken).ok).toBe(false);
  });
});

describe('migrate', () => {
  it('upgrades a version-0 bare state', () => {
    const current = sampleState();
    const legacy: Record<string, unknown> = JSON.parse(JSON.stringify(current));
    for (const k of ['events', 'campaigns', 'orders', 'history', 'reviews', 'candidates', 'spawnAccumulator', 'today']) {
      delete legacy[k];
    }
    const storage = createMemoryStorage();
    storage.setItem('cst3d:save:2', JSON.stringify(legacy));
    const r = loadGame('2', storage);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.shopName).toBe('Quán Test');
    expect(r.value.money).toBe(1234000);
    expect(r.value.events).toEqual([]);
    expect(r.value.history).toEqual([]);
    expect(r.value.today.day).toBe(4);
  });

  it('upgrades an explicit version-0 wrapper', () => {
    const legacy = JSON.parse(JSON.stringify(sampleState()));
    delete legacy.events;
    const r = migrate({ version: 0, savedAt: 5, state: legacy });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.version).toBe(SAVE_VERSION);
      expect(r.value.savedAt).toBe(5);
      expect(r.value.state.events).toEqual([]);
    }
  });

  it('moves people saved inside furniture out to the nearest free floor', () => {
    const s = sampleState();
    for (let i = s.tables.length; i < 8; i++) {
      s.tables.push({ id: s.nextId++, seats: 2, cash: 0, trash: 0, pos: tablePosition(i), occupants: [] });
    }
    const grid = buildNavGrid(getShopLayout(s));
    // Between the back-to-back chairs of two neighbouring tables.
    const oldSpot = { x: (tablePosition(0).x + tablePosition(2).x) / 2, z: tablePosition(0).z };
    expect(isWalkable(grid, oldSpot)).toBe(false);
    const fine = { x: 3, z: -1 };
    expect(isWalkable(grid, fine)).toBe(true);
    const customer = (id: number, pos: Vec2): Customer => ({
      id,
      state: 'queueing',
      pos: { ...pos },
      target: { ...pos },
      patience: 30,
      maxPatience: 40,
      order: 'latte',
      tableId: null,
      timer: 0,
      look: 0,
    });
    s.customers.push(customer(s.nextId++, oldSpot), customer(s.nextId++, fine));
    // The old unassigned-staff spot, inside the back counter.
    s.staff.push({ ...s.candidates[0]!, role: 'none', pos: { x: 0, z: -3.8 } });
    expect(isWalkable(grid, s.staff[0]!.pos)).toBe(false);

    const storage = createMemoryStorage();
    storage.setItem('cst3d:save:1', JSON.stringify({ version: SAVE_VERSION, savedAt: 1, state: s }));
    const r = loadGame('1', storage);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [moved, stayed] = r.value.customers;
    for (const p of [moved!.pos, stayed!.pos, r.value.staff[0]!.pos]) expect(isWalkable(grid, p), `${p.x},${p.z}`).toBe(true);
    expect(Math.hypot(moved!.pos.x - oldSpot.x, moved!.pos.z - oldSpot.z)).toBeLessThan(1);
    expect(stayed!.pos).toEqual(fine);
  });

  it('keeps people loaded from inside furniture on free floor as the day goes on', () => {
    const s = sampleState();
    for (let i = s.tables.length; i < 8; i++) {
      s.tables.push({ id: s.nextId++, seats: 2, cash: 0, trash: 0, pos: tablePosition(i), occupants: [] });
    }
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    const grid = buildNavGrid(getShopLayout(s));
    // One saved between the back-to-back chairs of two tables, one on a chair heading into a table.
    const inChairs = { x: (tablePosition(4).x + tablePosition(6).x) / 2, z: tablePosition(4).z };
    const onChair = { x: s.tables[1]!.pos.x + CHAIR_OFFSET, z: s.tables[1]!.pos.z };
    const table = s.tables[0]!.pos;
    for (const p of [inChairs, onChair, table]) expect(isWalkable(grid, p), `${p.x},${p.z}`).toBe(false);
    const customer = (id: number, state: Customer['state'], pos: Vec2, target: Vec2): Customer => ({
      id,
      state,
      pos: { ...pos },
      target: { ...target },
      patience: 30,
      maxPatience: 40,
      order: 'latte',
      tableId: null,
      timer: 1,
      look: 0,
    });
    s.customers.push(customer(s.nextId++, 'queueing', inChairs, inChairs), customer(s.nextId++, 'entering', onChair, table));
    s.staff.push({ ...s.candidates[0]!, role: 'none', pos: { x: 0, z: -3.8 } });

    const storage = createMemoryStorage();
    storage.setItem('cst3d:save:1', JSON.stringify({ version: SAVE_VERSION, savedAt: 1, state: s }));
    const r = loadGame('1', storage);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const game = r.value;
    const loaded = game.customers.map((c) => c.id);
    const arrived = new Set<number>();
    for (let t = 1; t <= 40; t++) {
      step(game, 1);
      for (const p of [...game.customers, ...game.staff]) {
        expect(isWalkable(grid, p.pos), `tick ${t}: #${p.id} at ${p.pos.x},${p.pos.z}`).toBe(true);
      }
      for (const c of game.customers) {
        const at = c.target;
        if (loaded.includes(c.id) && at && isWalkable(grid, at) && Math.hypot(c.pos.x - at.x, c.pos.z - at.z) < 1e-6) arrived.add(c.id);
      }
    }
    // Each one reached a free spot the sim gave them, or has walked out of the shop.
    for (const id of loaded) expect(arrived.has(id) || !game.customers.some((c) => c.id === id), `customer #${id}`).toBe(true);
  });
});

describe('migrate to version 2 (shop level, XP, missions)', () => {
  /** A version-1 save on disk: a current state with the v2 fields stripped off. */
  function v1Save(patch: (s: ReturnType<typeof createNewGame>) => void): string {
    const s = createNewGame('Quán Cũ', 'normal', 7);
    patch(s);
    const legacy: Record<string, unknown> = JSON.parse(JSON.stringify(s));
    for (const k of ['seed', 'shopLevel', 'xp', 'missions']) delete legacy[k];
    return JSON.stringify({ version: 1, savedAt: 1, state: legacy });
  }

  it('fills in a sensible level and the missing fields', () => {
    const storage = createMemoryStorage();
    storage.setItem('cst3d:save:1', v1Save((s) => {
      s.history = [
        { ...createDayStats(1, 3), customersServed: 300 },
        { ...createDayStats(2, 3), customersServed: 300 },
      ];
    }));
    const r = loadGame('1', storage);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(typeof r.value.seed).toBe('number');
    // 600 served * 2 XP = 1200 → level 2 (from 1100 XP).
    expect(r.value.xp).toBe(1200);
    expect(r.value.shopLevel).toBe(2);
    expect(r.value.missions).toHaveLength(3);
  });

  it('keeps enabled items and bought upgrades usable even when they are above the earned level', () => {
    const storage = createMemoryStorage();
    storage.setItem('cst3d:save:1', v1Save((s) => {
      // A pre-levelling save that already enabled a high-tier item and owns a top upgrade.
      s.menu.find((m) => m.id === 'cappuccino')!.enabled = true; // unlocks at level 2
      s.upgrades = { expand_area: 1 }; // unlocks at level 6
      s.history = [{ ...createDayStats(1, 3), customersServed: 10 }]; // only worth level 1 on its own
    }));
    const r = loadGame('1', storage);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const g = r.value;
    // The level is raised to keep everything already owned unlocked.
    expect(g.shopLevel).toBe(6);
    expect(g.menu.find((m) => m.id === 'cappuccino')!.enabled).toBe(true);
    expect(g.upgrades.expand_area).toBe(1);
    expect(isUnlocked(g, 'menu', 'cappuccino')).toBe(true);
    expect(isUnlocked(g, 'upgrade', 'expand_area')).toBe(true);
    // The player can still toggle the grandfathered item.
    expect(dispatch(g, { type: 'set_menu_item', itemId: 'cappuccino', enabled: true })).toBe(true);
  });

  it('raises the XP to at least the threshold of a level granted by owned items', () => {
    const storage = createMemoryStorage();
    storage.setItem('cst3d:save:1', v1Save((s) => {
      s.upgrades = { expand_area: 1 }; // unlocks at level 6
      s.history = [{ ...createDayStats(1, 3), customersServed: 10 }]; // 20 XP from play
    }));
    const r = loadGame('1', storage);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.shopLevel).toBe(6);
    expect(r.value.xp).toBe(xpToReach(6));
    expect(levelForXp(r.value.xp)).toBe(r.value.shopLevel);
  });

  it('keeps the played XP when it is already above the level threshold', () => {
    const storage = createMemoryStorage();
    storage.setItem('cst3d:save:1', v1Save((s) => {
      s.menu.find((m) => m.id === 'cappuccino')!.enabled = true; // unlocks at level 2
      s.history = [{ ...createDayStats(1, 3), customersServed: 600 }]; // 1200 XP, level 2
    }));
    const r = loadGame('1', storage);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.shopLevel).toBe(2);
    expect(r.value.xp).toBe(1200);
    expect(r.value.xp).toBeGreaterThanOrEqual(xpToReach(2));
  });

  it('upgrades a version-0 bare state all the way to version 2', () => {
    const storage = createMemoryStorage();
    const base = createNewGame('Quán Số 0', 'normal', 3);
    const legacy: Record<string, unknown> = JSON.parse(JSON.stringify(base));
    for (const k of ['version', 'savedAt', 'seed', 'shopLevel', 'xp', 'missions', 'events', 'campaigns', 'today']) {
      delete legacy[k];
    }
    storage.setItem('cst3d:save:2', JSON.stringify(legacy));
    const r = loadGame('2', storage);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.shopLevel).toBe(1);
    expect(r.value.xp).toBe(0);
    expect(r.value.missions).toHaveLength(3);
    expect(typeof r.value.seed).toBe('number');
  });
});

describe('listSlots', () => {
  it('lists auto plus three manual slots with summaries', () => {
    const storage = createMemoryStorage();
    saveGame(sampleState(), '1', storage, 42);
    storage.setItem('cst3d:save:3', 'garbage');
    const slots = listSlots(storage);
    expect(slots.map((s) => s.slot)).toEqual(['auto', '1', '2', '3']);
    expect(slots[0]).toEqual({ slot: 'auto', empty: true });
    expect(slots[1]).toMatchObject({ empty: false, shopName: 'Quán Test', day: 4, money: 1234000, savedAt: 42 });
    expect(slots[3]).toEqual({ slot: '3', empty: false, error: 'corrupt' });
  });

  it('deletes a slot', () => {
    const storage = createMemoryStorage();
    saveGame(sampleState(), '2', storage);
    deleteSave('2', storage);
    expect(listSlots(storage)[2]).toEqual({ slot: '2', empty: true });
  });
});

describe('settings', () => {
  it('returns defaults when nothing is stored', () => {
    expect(loadSettings(createMemoryStorage())).toEqual(DEFAULT_SETTINGS);
  });

  it('round-trips under its own key', () => {
    const storage = createMemoryStorage();
    const s = { musicVolume: 0.2, sfxVolume: 1, quality: 'high', gameSpeed: 4, cameraKeys: 'qa-arrows', cameraRotateSpeed: 'fast', reducedMotion: 'reduce' } as const;
    expect(saveSettings(s, storage)).toBe(true);
    expect(storage.getItem(SETTINGS_KEY)).not.toBeNull();
    expect(loadSettings(storage)).toEqual(s);
  });

  it('repairs broken or out-of-range values', () => {
    const storage = createMemoryStorage();
    storage.setItem(SETTINGS_KEY, '{oops');
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
    storage.setItem(SETTINGS_KEY, JSON.stringify({ musicVolume: 3, quality: 'ultra', gameSpeed: 3 }));
    expect(loadSettings(storage)).toEqual({ ...DEFAULT_SETTINGS, musicVolume: 1 });
    storage.setItem(SETTINGS_KEY, JSON.stringify({ cameraRotateSpeed: 'turbo' }));
    expect(loadSettings(storage).cameraRotateSpeed).toBe('normal');
  });

  it('gives settings saved before the rotate speed existed the normal speed', () => {
    const storage = createMemoryStorage();
    const old = { musicVolume: 0.3, sfxVolume: 0.6, quality: 'low', gameSpeed: 2, cameraKeys: 'qa-arrows' };
    storage.setItem(SETTINGS_KEY, JSON.stringify(old));
    expect(loadSettings(storage)).toEqual({ ...old, cameraRotateSpeed: 'normal', reducedMotion: 'system' });
  });

  it('gives settings saved before reduced motion existed the system default', () => {
    const storage = createMemoryStorage();
    storage.setItem(SETTINGS_KEY, JSON.stringify({ musicVolume: 0.3, quality: 'high' }));
    expect(loadSettings(storage).reducedMotion).toBe('system');
    storage.setItem(SETTINGS_KEY, JSON.stringify({ reducedMotion: 'wiggle' }));
    expect(loadSettings(storage).reducedMotion).toBe('system');
    storage.setItem(SETTINGS_KEY, JSON.stringify({ reducedMotion: 'reduce' }));
    expect(loadSettings(storage).reducedMotion).toBe('reduce');
  });
});

describe('menu items the game does not know', () => {
  /** A save from a build that sold an item this build lacks (added, then rolled back). */
  function saveWithUnknownItem(): StorageLike {
    const s = createNewGame('Quán Lạ', 'normal', 11);
    const raw = JSON.parse(JSON.stringify(s)) as { menu: unknown[] };
    raw.menu.push({ id: 'matcha_cloud', enabled: true, price: 55000 });
    const storage = createMemoryStorage();
    storage.setItem(saveKey('1'), JSON.stringify({ version: SAVE_VERSION, savedAt: 1, state: raw }));
    return storage;
  }

  it('keeps the entry but switches it off, so the sim never looks it up', () => {
    const r = loadGame('1', saveWithUnknownItem());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.menu.at(-1)).toEqual({ id: 'matcha_cloud', enabled: false, price: 55000 });
  });

  it('plays a whole day from that save without throwing', () => {
    const r = loadGame('1', saveWithUnknownItem());
    if (!r.ok) throw new Error(r.error.message);
    const g = r.value;
    expect(dispatch(g, { type: 'apply_restock' })).toBe(true);
    expect(dispatch(g, { type: 'start_day' })).toBe(true);
    expect(() => {
      for (let i = 0; i < 2000 && g.phase !== 'report'; i++) step(g, 1);
    }).not.toThrow();
    expect(g.phase).toBe('report');
  });
});

describe('keepAutosave', () => {
  it('does nothing for an empty autosave, copies once, and reports a full set of slots', () => {
    const storage = createMemoryStorage();
    expect(keepAutosave(storage)).toEqual({ kind: 'none' });
    expect(autosaveAtRisk(storage)).toBeNull();
    autosave(sampleState(), storage);
    saveGame(createNewGame('Một', 'normal', 1), '1', storage);
    expect(keepAutosave(storage)).toEqual({ kind: 'kept', slot: '2', copied: true });
    expect(keepAutosave(storage)).toEqual({ kind: 'kept', slot: '2', copied: false });

    autosave(createNewGame('Ván Sau', 'normal', 2), storage);
    saveGame(createNewGame('Ba', 'normal', 3), '3', storage);
    expect(autosaveAtRisk(storage)).toMatchObject({ slot: 'auto', shopName: 'Ván Sau' });
    expect(keepAutosave(storage)).toEqual({ kind: 'no_room' });
    expect(loadGame('auto', storage).ok).toBe(true);
  });

  it('keeps autosave data that no longer loads, byte for byte', () => {
    const storage = createMemoryStorage();
    storage.setItem(saveKey('auto'), '{broken');
    expect(keepAutosave(storage)).toEqual({ kind: 'kept', slot: '1', copied: true });
    expect(storage.getItem(saveKey('1'))).toBe('{broken');
  });
});

describe('runId', () => {
  it('is kept through save and load', () => {
    const storage = createMemoryStorage();
    const s = createNewGame('Quán Một', 'normal', 9);
    s.runId = 'run-abc';
    saveGame(s, '1', storage);
    const r = loadGame('1', storage);
    expect(r.ok && r.value.runId).toBe('run-abc');
  });

  it('is derived from the seed and shop name for a save without one, the same for every copy of that run', () => {
    const storage = createMemoryStorage();
    const s = createNewGame('Quán Cũ', 'normal', 9);
    saveGame(s, 'auto', storage);
    s.day = 5;
    saveGame(s, '1', storage);
    const a = loadGame('auto', storage);
    const b = loadGame('1', storage);
    if (!a.ok || !b.ok) throw new Error('load failed');
    expect(a.value.runId).toBeTruthy();
    expect(a.value.runId).toBe(b.value.runId);
    const other = createNewGame('Quán Khác', 'normal', 9);
    saveGame(other, '2', storage);
    const c = loadGame('2', storage);
    expect(c.ok && c.value.runId).not.toBe(a.value.runId);
  });

  it('lets keepAutosave tell this run\'s autosave from another run\'s', () => {
    const storage = createMemoryStorage();
    const s = createNewGame('Quán Một', 'normal', 9);
    s.runId = 'run-1';
    autosave(s, storage);
    expect(keepAutosave(storage, 'run-1')).toEqual({ kind: 'same_run' });
    expect(storage.getItem(saveKey('1'))).toBeNull();
    for (const slot of ['1', '2', '3'] as const) saveGame(createNewGame(`Slot ${slot}`, 'normal', 1), slot, storage);
    expect(autosaveAtRisk(storage, s)).toBeNull();
    expect(autosaveAtRisk(storage, { ...s, runId: 'run-2' })).toMatchObject({ slot: 'auto', shopName: 'Quán Một' });
    expect(keepAutosave(storage, 'run-2')).toEqual({ kind: 'no_room' });
  });
});

describe('rescue slots (#112)', () => {
  /** A run at a moment: `day`, `minute`. */
  function at(runId: string, name: string, day: number, minute: number) {
    const s = createNewGame(name, 'normal', 5);
    s.runId = runId;
    s.day = day;
    s.minute = minute;
    return s;
  }
  const file = (storage: StorageLike, slot: '1' | '2' | '3' | 'auto') => {
    const text = storage.getItem(saveKey(slot));
    return text === null ? null : (JSON.parse(text) as { rescue?: boolean; state: { runId: string; minute: number; day: number } });
  };

  it('marks the copy as a rescue copy in the file, and only that copy', () => {
    const storage = createMemoryStorage();
    autosave(at('run-a', 'A', 1, 500), storage);
    expect(keepAutosave(storage)).toEqual({ kind: 'kept', slot: '1', copied: true });
    expect(file(storage, '1')).toMatchObject({ rescue: true, state: { runId: 'run-a', minute: 500 } });
    expect(file(storage, 'auto')?.rescue).toBeUndefined();
    // The rest of the file is as written, byte for byte once parsed; listSlots tells the copy apart.
    const { rescue, ...rest } = JSON.parse(storage.getItem(saveKey('1'))!) as Record<string, unknown>;
    expect(rescue).toBe(true);
    expect(rest).toEqual(JSON.parse(storage.getItem(saveKey('auto'))!));
    expect(listSlots(storage).map((s) => s.rescue === true)).toEqual([false, true, false, false]);
  });

  it('a newer copy of the same run replaces its own rescue slot, not an empty one', () => {
    const storage = createMemoryStorage();
    autosave(at('run-a', 'A', 1, 500), storage);
    keepAutosave(storage);
    autosave(at('run-a', 'A', 1, 560), storage);
    expect(keepAutosave(storage)).toEqual({ kind: 'kept', slot: '1', copied: true, replaced: true });
    expect(file(storage, '1')).toMatchObject({ rescue: true, state: { minute: 560 } });
    expect(storage.getItem(saveKey('2'))).toBeNull();
    // Same moment again: nothing to write.
    expect(keepAutosave(storage)).toEqual({ kind: 'kept', slot: '1', copied: false });
    // A later day counts as further on, whatever the minute.
    autosave(at('run-a', 'A', 2, 430), storage);
    expect(keepAutosave(storage)).toEqual({ kind: 'kept', slot: '1', copied: true, replaced: true });
  });

  it('keeps the rescue slot when it is further on than the autosave of the same run, and copies the earlier branch too', () => {
    const storage = createMemoryStorage();
    autosave(at('run-a', 'A', 2, 600), storage);
    keepAutosave(storage);
    const before = storage.getItem(saveKey('1'));
    autosave(at('run-a', 'A', 2, 540), storage);
    expect(keepAutosave(storage)).toEqual({ kind: 'kept', slot: '2', copied: true });
    expect(storage.getItem(saveKey('1'))).toBe(before);
    expect(file(storage, '2')?.state.minute).toBe(540);
  });

  it('an older save of a run loaded and played on is never dropped because its rescue copy is further on', () => {
    const storage = createMemoryStorage();
    autosave(at('run-r', 'R', 10, 600), storage);
    keepAutosave(storage); // R day 10 → Ô lưu 1 (rescue)
    saveGame(at('run-r', 'R', 3, 600), '2', storage); // the player's own save, day 3
    autosave(at('run-r', 'R', 4, 600), storage); // loaded day 3, played day 4
    expect(keepAutosave(storage)).toEqual({ kind: 'kept', slot: '3', copied: true });
    expect(file(storage, '1')?.state.day).toBe(10);
    expect(file(storage, '3')?.state.day).toBe(4);
  });

  it('never writes over a slot the player saved, even one of the same run', () => {
    const storage = createMemoryStorage();
    saveGame(at('run-a', 'A', 1, 450), '1', storage);
    const own = storage.getItem(saveKey('1'));
    autosave(at('run-a', 'A', 1, 600), storage);
    expect(keepAutosave(storage)).toEqual({ kind: 'kept', slot: '2', copied: true });
    expect(storage.getItem(saveKey('1'))).toBe(own);
    saveGame(at('x', 'X', 1, 1), '3', storage);
    // Ô lưu 2 is the player's now: saving by hand drops the rescue mark.
    saveGame(at('run-a', 'A', 1, 610), '2', storage);
    expect(file(storage, '2')?.rescue).toBeUndefined();
    autosave(at('run-a', 'A', 1, 700), storage);
    expect(keepAutosave(storage)).toEqual({ kind: 'no_room' });
    expect(autosaveAtRisk(storage)).toMatchObject({ slot: 'auto', shopName: 'A' });
  });

  it('never writes over another run\'s rescue slot', () => {
    const storage = createMemoryStorage();
    for (const [id, slot] of [['run-a', '1'], ['run-b', '2'], ['run-c', '3']] as const) {
      autosave(at(id, id, 1, 500), storage);
      expect(keepAutosave(storage)).toMatchObject({ kind: 'kept', slot });
    }
    autosave(at('run-d', 'D', 1, 500), storage);
    expect(keepAutosave(storage)).toEqual({ kind: 'no_room' });
    expect(['1', '2', '3'].map((s) => file(storage, s as '1')?.state.runId)).toEqual(['run-a', 'run-b', 'run-c']);
    // A run that has its rescue slot is still kept there when the others are full.
    autosave(at('run-b', 'run-b', 1, 900), storage);
    expect(autosaveAtRisk(storage)).toBeNull();
    expect(keepAutosave(storage)).toEqual({ kind: 'kept', slot: '2', copied: true, replaced: true });
  });

  it('with no slot free, another run goes over the writing run\'s own rescue copy, only when that copy is no further on', () => {
    const storage = createMemoryStorage();
    saveGame(at('own-1', 'Của tôi', 1, 1), '1', storage);
    saveGame(at('own-2', 'Của tôi', 1, 1), '2', storage);
    autosave(at('run-a', 'A', 1, 500), storage);
    expect(keepAutosave(storage)).toMatchObject({ kind: 'kept', slot: '3' });
    autosave(at('run-b', 'B', 1, 500), storage);
    // Run A at 09:00 is about to write: its rescue copy at 08:20 makes way for B.
    expect(autosaveAtRisk(storage, at('run-a', 'A', 1, 540))).toBeNull();
    expect(autosaveAtRisk(storage, at('run-c', 'C', 1, 540))).toMatchObject({ shopName: 'B' });
    // A tab of run A behind its rescue copy may not go over it.
    expect(autosaveAtRisk(storage, at('run-a', 'A', 1, 499))).toMatchObject({ shopName: 'B' });
    expect(checkAutosave(storage, at('run-a', 'A', 1, 540), null)).toEqual({ kind: 'write', kept: { slot: '3', copied: true, replaced: true } });
    expect(file(storage, '3')).toMatchObject({ rescue: true, state: { runId: 'run-b' } });
    // A tab of run B behind its own rescue copy does not write over it.
    autosave(at('run-c', 'C', 1, 500), storage);
    const before = storage.getItem(saveKey('3'));
    expect(checkAutosave(storage, at('run-b', 'B', 1, 499), null)).toEqual({ kind: 'no_room' });
    expect(storage.getItem(saveKey('3'))).toBe(before);
    expect(storage.getItem(saveKey('1'))).toContain('own-1');
    expect(storage.getItem(saveKey('2'))).toContain('own-2');
  });

  it('an autosave that does not load is copied byte for byte, unmarked, and never replaced', () => {
    const storage = createMemoryStorage();
    storage.setItem(saveKey('auto'), '{broken');
    expect(keepAutosave(storage)).toEqual({ kind: 'kept', slot: '1', copied: true });
    expect(keepAutosave(storage)).toEqual({ kind: 'kept', slot: '1', copied: false });
    autosave(at('run-a', 'A', 1, 500), storage);
    expect(keepAutosave(storage)).toEqual({ kind: 'kept', slot: '2', copied: true });
    expect(storage.getItem(saveKey('1'))).toBe('{broken');
  });

  it('reads the mark from a save of any version; a file without it is a slot the player saved', () => {
    const r = migrate({ version: SAVE_VERSION, savedAt: 1, analyticsConsent: 'unasked', state: at('run-a', 'A', 1, 500) });
    expect(r.ok && r.value.rescue).toBeUndefined();
    const m = migrate({ version: SAVE_VERSION, savedAt: 1, analyticsConsent: 'unasked', rescue: true, state: at('run-a', 'A', 1, 500) });
    expect(m.ok && m.value.rescue).toBe(true);
    const odd = migrate({ version: SAVE_VERSION, savedAt: 1, analyticsConsent: 'unasked', rescue: 'yes', state: at('run-a', 'A', 1, 500) });
    expect(odd.ok && odd.value.rescue).toBeUndefined();
    // An older version's steps rebuild the wrapper: the mark is read before them.
    const older = migrate({ version: 6, savedAt: 1, rescue: true, state: at('run-a', 'A', 1, 500) });
    expect(older.ok && older.value.rescue).toBe(true);
  });
});

describe('lines of one run (#112): a rescue copy is replaced only by a later moment of its own line', () => {
  type Point = { branchId: string; day: number; minute: number };
  /** Run `runId` on line `branchId` at `day`/`minute`, loaded earlier from the points in `lineage`. */
  function line(runId: string, branchId: string, day: number, minute: number, lineage: Point[] = [], name = runId) {
    const s = createNewGame(name, 'normal', 5);
    Object.assign(s, { runId, branchId, day, minute, ...(lineage.length ? { lineage } : {}) });
    return s;
  }
  const put = (storage: StorageLike, slot: '1' | '2' | '3' | 'auto', state: GameState, rescue = false) =>
    storage.setItem(saveKey(slot), JSON.stringify({ version: SAVE_VERSION, savedAt: 1, analyticsConsent: 'unasked', ...(rescue ? { rescue: true } : {}), state }));
  const day = (storage: StorageLike, slot: '1' | '2' | '3' | 'auto') => {
    const text = storage.getItem(saveKey(slot));
    return text === null ? null : (JSON.parse(text) as { state: { branchId?: string; day: number } }).state;
  };

  it('P1: another line of the run in the autosave goes to an empty slot, never over the first line\'s only copy', () => {
    const storage = createMemoryStorage();
    put(storage, '1', line('run-r', 'r-a', 5, 600), true);
    put(storage, '2', line('run-r', 'r-0', 2, 600));
    put(storage, 'auto', line('run-r', 'r-b', 6, 600, [{ branchId: 'r-0', day: 2, minute: 600 }]));
    expect(checkAutosave(storage, line('run-s', 'run-s', 1, 600), 'seen')).toEqual({ kind: 'write', kept: { slot: '3', copied: true } });
    expect(day(storage, '1')).toMatchObject({ branchId: 'r-a', day: 5 });
    expect(day(storage, '3')).toMatchObject({ branchId: 'r-b', day: 6 });
  });

  it('P2: a run loaded from the player\'s own save never writes over another line\'s rescue copy, and the warning names the game that goes', () => {
    const storage = createMemoryStorage();
    put(storage, '1', line('own-1', 'own-1', 1, 600));
    put(storage, '2', line('run-w', 'w-0', 2, 600));
    put(storage, '3', line('run-w', 'w-a', 5, 600, [{ branchId: 'w-0', day: 2, minute: 600 }]), true);
    put(storage, 'auto', line('run-x', 'run-x', 1, 600, [], 'X'));
    const loaded = line('run-w', 'w-b', 2, 600, [{ branchId: 'w-0', day: 2, minute: 600 }]);
    expect(autosaveAtRisk(storage, loaded)).toMatchObject({ slot: 'auto', shopName: 'X' });
    const rescue = storage.getItem(saveKey('3'));
    expect(checkAutosave(storage, { ...loaded, day: 6 }, null)).toEqual({ kind: 'no_room' });
    expect(storage.getItem(saveKey('3'))).toBe(rescue);
  });

  it('another line at the same day and minute does not replace a rescue copy', () => {
    const storage = createMemoryStorage();
    put(storage, '1', line('run-r', 'r-a', 5, 600), true);
    put(storage, 'auto', line('run-r', 'r-b', 5, 600));
    expect(checkAutosave(storage, line('run-s', 'run-s', 1, 600), 'seen')).toEqual({ kind: 'write', kept: { slot: '2', copied: true } });
    expect(day(storage, '1')?.branchId).toBe('r-a');
  });

  it('with no slot free, the writing run goes over a rescue copy of its own line only', () => {
    const storage = createMemoryStorage();
    put(storage, '1', line('own-1', 'own-1', 1, 600));
    put(storage, '2', line('own-2', 'own-2', 1, 600));
    put(storage, '3', line('run-r', 'r-a', 3, 600), true);
    put(storage, 'auto', line('run-x', 'run-x', 1, 600));
    const other = line('run-r', 'r-b', 5, 600);
    expect(autosaveAtRisk(storage, other)).toMatchObject({ slot: 'auto' });
    expect(checkAutosave(storage, other, null)).toEqual({ kind: 'no_room' });
    // A line that was loaded from r-a at 3/600 or later passed through that copy: it may go.
    const after = line('run-r', 'r-c', 5, 600, [{ branchId: 'r-a', day: 3, minute: 600 }]);
    expect(autosaveAtRisk(storage, after)).toBeNull();
    expect(checkAutosave(storage, after, null)).toEqual({ kind: 'write', kept: { slot: '3', copied: true, replaced: true } });
  });

  it('a rescue copy of an ancestor line, several loads back, is replaced by its later line', () => {
    const storage = createMemoryStorage();
    put(storage, '1', line('run-r', 'r-1', 4, 600), true);
    put(storage, 'auto', line('run-r', 'r-3', 9, 600, [{ branchId: 'r-2', day: 8, minute: 600 }, { branchId: 'r-1', day: 6, minute: 600 }]));
    expect(checkAutosave(storage, line('run-s', 'run-s', 1, 600), 'seen')).toEqual({ kind: 'write', kept: { slot: '1', copied: true, replaced: true } });
    expect(storage.getItem(saveKey('2'))).toBeNull();
    // The ancestor's copy past the point this line left it is another line: kept.
    put(storage, '1', line('run-r', 'r-1', 7, 600), true);
    put(storage, 'auto', line('run-r', 'r-3', 10, 600, [{ branchId: 'r-1', day: 6, minute: 600 }]));
    expect(checkAutosave(storage, line('run-s', 'run-s', 1, 600), 'seen')).toEqual({ kind: 'write', kept: { slot: '2', copied: true } });
  });

  describe('checkAutosave: {own line, other line} × {never held, held} × {autosave further on, not}', () => {
    const Y = (day: number) => line('run-r', 'r-y', day, 600, [{ branchId: 'r-0', day: 2, minute: 600 }]);
    const cases: [string, ReturnType<typeof line>, string | null, unknown][] = [
      ['own line, never held, earlier: overwritten in place', line('run-r', 'r-y', 4, 600), null, { kind: 'write' }],
      ['own line passed through by loading, never held: overwritten in place', line('run-r', 'r-0', 2, 500), null, { kind: 'write' }],
      ['own line, never held, further: kept first', line('run-r', 'r-y', 9, 600), null, { kind: 'write', kept: { slot: '1', copied: true } }],
      ['own line, held, earlier: kept first', line('run-r', 'r-y', 4, 600), 'seen', { kind: 'write', kept: { slot: '1', copied: true } }],
      ['own line, held, further: held', line('run-r', 'r-y', 9, 600), 'seen', { kind: 'newer' }],
      ['other line, never held, earlier: kept first', line('run-r', 'r-z', 4, 600), null, { kind: 'write', kept: { slot: '1', copied: true } }],
      ['ancestor past the load point, never held: kept first', line('run-r', 'r-0', 3, 600), null, { kind: 'write', kept: { slot: '1', copied: true } }],
      ['other line, never held, further: kept first', line('run-r', 'r-z', 9, 600), null, { kind: 'write', kept: { slot: '1', copied: true } }],
      ['other line, held, earlier: kept first', line('run-r', 'r-z', 4, 600), 'seen', { kind: 'write', kept: { slot: '1', copied: true } }],
      ['other line, held, further: held', line('run-r', 'r-z', 9, 600), 'seen', { kind: 'newer' }],
    ];
    for (const [name, x, seen, expected] of cases) {
      it(name, () => {
        const storage = createMemoryStorage();
        put(storage, 'auto', x);
        expect(checkAutosave(storage, Y(5), seen)).toEqual(expected);
      });
    }

    it('with no slot free: another line further on is held, one not further on is no_room', () => {
      const storage = createMemoryStorage();
      for (const s of ['1', '2', '3'] as const) put(storage, s, line(`own-${s}`, `own-${s}`, 1, 600));
      put(storage, 'auto', line('run-r', 'r-z', 9, 600));
      expect(checkAutosave(storage, Y(5), null)).toEqual({ kind: 'newer' });
      expect(autosaveAtRisk(storage, Y(5))).toBeNull();
      put(storage, 'auto', line('run-r', 'r-z', 4, 600));
      expect(checkAutosave(storage, Y(5), null)).toEqual({ kind: 'no_room' });
      expect(autosaveAtRisk(storage, Y(5))).toMatchObject({ slot: 'auto' });
    });
  });

  it('branchOff starts a new line that remembers where it left, newest first, at most 32 points', () => {
    const s = line('run-r', 'r-1', 4, 600, [{ branchId: 'r-0', day: 2, minute: 500 }]);
    const next = branchOff(s, 'r-2');
    expect(next).toMatchObject({ runId: 'run-r', branchId: 'r-2', lineage: [{ branchId: 'r-1', day: 4, minute: 600 }, { branchId: 'r-0', day: 2, minute: 500 }] });
    expect(s.branchId).toBe('r-1');
    // A save from before lines: its line is the run itself.
    const old = createNewGame('Cũ', 'normal', 5);
    old.runId = 'run-o';
    expect(branchOff(old, 'o-1').lineage).toEqual([{ branchId: 'run-o', day: old.day, minute: old.minute }]);
    let long = s;
    for (let i = 0; i < 40; i++) long = branchOff(long, `r-${i + 10}`);
    expect(long.lineage).toHaveLength(32);
    expect(long.lineage?.[0]?.branchId).toBe('r-48');
  });

  it('loads a save without branchId or lineage unchanged, and drops lineage points it cannot read', () => {
    const plain = line('run-r', 'x', 3, 600);
    delete (plain as Partial<GameState>).branchId;
    const r = migrate({ version: 6, savedAt: 1, state: plain });
    expect(r.ok && r.value.state.branchId).toBeUndefined();
    expect(r.ok && r.value.state.lineage).toBeUndefined();
    const odd = migrate({
      version: SAVE_VERSION,
      savedAt: 1,
      analyticsConsent: 'unasked',
      state: { ...line('run-r', 'r-2', 3, 600), lineage: [{ branchId: 'r-1', day: 2, minute: 500 }, null, { branchId: 3, day: 1, minute: 1 }, { branchId: 'r-0', day: 'x', minute: 1 }] },
    });
    expect(odd.ok && odd.value.state.lineage).toEqual([{ branchId: 'r-1', day: 2, minute: 500 }]);
    const notList = migrate({ version: SAVE_VERSION, savedAt: 1, analyticsConsent: 'unasked', state: { ...line('run-r', 'r-2', 3, 600), lineage: 'x', branchId: 7 } });
    expect(notList.ok && notList.value.state.lineage).toBeUndefined();
    expect(notList.ok && notList.value.state.branchId).toBeUndefined();
  });
});
