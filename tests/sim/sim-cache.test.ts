import { describe, expect, it, vi } from 'vitest';
import { UPGRADES, sumUpgradeEffect, totalUpgradeEffect, upgradeLevelsKey } from '../../src/sim/data/upgrades';
import { buildNavGrid, nearestFree } from '../../src/sim/nav';
import { cellCenter } from '../../src/sim/nav/grid';
import { searchFreeCell } from '../../src/sim/nav/path';
import { ensureRetention } from '../../src/sim/retention';
import { createNewGame } from '../../src/sim/state';
import { dispatch, step } from '../../src/sim';
import { buildShopLayout, buyUpgrade, getShopLayout, layoutChanged, maxUpgradeLevel, relayoutTables, removeDecor } from '../../src/sim/upgrades';
import type { GameState, UpgradeId } from '../../src/sim/types';

/** Deterministic pseudo-random levels for every upgrade, extra levels included. */
function levelsFor(seed: number): Partial<Record<UpgradeId, number>> {
  let h = seed * 2654435761;
  const out: Partial<Record<UpgradeId, number>> = {};
  for (const def of UPGRADES) {
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    out[def.id] = (h >>> 0) % (def.maxLevel + (def.extraLevels?.length ?? 0) + 1);
  }
  return out;
}

function richState(seed = 1): GameState {
  const s = createNewGame('Cache', 'normal', seed);
  s.money = 1e15;
  s.shopLevel = 30;
  ensureRetention(s).tickets = 10_000;
  return s;
}

describe('#132 totalUpgradeEffect cache', () => {
  it('gives the same sum as a fresh count for any levels, also past the cache size', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const levels = levelsFor(seed);
      expect(totalUpgradeEffect(levels)).toEqual(sumUpgradeEffect(levels));
    }
  });

  it('keys on every upgrade, so one level more changes the sum', () => {
    const levels = levelsFor(7);
    for (const def of UPGRADES) {
      const more = { ...levels, [def.id]: (levels[def.id] ?? 0) + 1 };
      expect(upgradeLevelsKey(more)).not.toBe(upgradeLevelsKey(levels));
      expect(totalUpgradeEffect(more)).toEqual(sumUpgradeEffect(more));
    }
  });

  it('follows levels changed in place (buyUpgrade writes state.upgrades)', () => {
    const s = richState();
    const before = totalUpgradeEffect(s.upgrades).capacity;
    expect(buyUpgrade(s, 'tables').ok).toBe(true);
    expect(totalUpgradeEffect(s.upgrades).capacity).toBeGreaterThan(before);
    expect(totalUpgradeEffect(s.upgrades)).toEqual(sumUpgradeEffect(s.upgrades));
  });

  it('returns a frozen object that no caller can change', () => {
    const e = totalUpgradeEffect({ tables: 2 });
    expect(Object.isFrozen(e)).toBe(true);
    expect(() => {
      (e as { capacity: number }).capacity = 99;
    }).toThrow(TypeError);
    expect(totalUpgradeEffect({ tables: 2 })).toEqual(sumUpgradeEffect({ tables: 2 }));
  });
});

describe('#132 getShopLayout cache', () => {
  it('equals a freshly built layout while upgrades are bought one by one', () => {
    const s = richState();
    for (const def of UPGRADES) {
      for (let i = 0; i < maxUpgradeLevel(s, def.id); i++) {
        if (!buyUpgrade(s, def.id).ok) break;
        expect(getShopLayout(s)).toEqual(buildShopLayout(s));
      }
    }
  });

  it('shares one deep-frozen layout per signature, so a change throws instead of leaking to the next call', () => {
    const s = richState();
    expect(buyUpgrade(s, 'plants').ok).toBe(true);
    const a = getShopLayout(s);
    expect(getShopLayout(s)).toBe(a);
    expect(() => {
      (a.decor[0] as { pos: unknown }).pos = { x: 0, z: 0 };
    }).toThrow(TypeError);
    expect(() => {
      (a.tables[0]!.pos as { x: number }).x = 0;
    }).toThrow(TypeError);
    expect(() => {
      (a.machines as unknown[]).push(null);
    }).toThrow(TypeError);
  });

  it('builds a new layout when a table moves or gets other seats and the writer calls layoutChanged', () => {
    const s = richState();
    const a = getShopLayout(s);
    s.tables[0]!.pos = { x: s.tables[0]!.pos.x + 0.5, z: s.tables[0]!.pos.z };
    layoutChanged(s);
    const b = getShopLayout(s);
    expect(b).not.toBe(a);
    expect(b).toEqual(buildShopLayout(s));
    s.tables[0]!.seats += 1;
    layoutChanged(s);
    expect(getShopLayout(s).totalSeats).toBe(b.totalSeats + 1);
  });

  it('#165: a write in place without layoutChanged keeps the old layout (the O(1) lookup does not read the tables)', () => {
    const s = richState();
    const a = getShopLayout(s);
    s.tables[0]!.seats += 1;
    s.upgrades.big_counter = 1;
    expect(getShopLayout(s)).toBe(a);
    layoutChanged(s);
    expect(getShopLayout(s)).not.toBe(a);
    expect(getShopLayout(s)).toEqual(buildShopLayout(s));
  });

  it('#165: gives the same object while nothing changes, steps included', () => {
    const s = richState();
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    const a = getShopLayout(s);
    for (let i = 0; i < 50; i++) step(s, 0.5);
    expect(getShopLayout(s)).toBe(a);
  });

  it('#165: buying a seating upgrade gives a new layout with its tables', () => {
    for (const id of ['tables', 'outdoor_seating', 'expand_area'] as UpgradeId[]) {
      const s = richState();
      const a = getShopLayout(s);
      const tables = s.tables.length;
      expect(buyUpgrade(s, id).ok, id).toBe(true);
      expect(s.tables.length, id).toBeGreaterThan(tables);
      const b = getShopLayout(s);
      expect(b, id).not.toBe(a);
      expect(b, id).toEqual(buildShopLayout(s));
      expect(b.tables, id).toHaveLength(s.tables.length);
    }
  });

  it('#165: buying, then taking down decor gives the new layout each time', () => {
    const s = richState();
    const a = getShopLayout(s);
    expect(buyUpgrade(s, 'plants').ok).toBe(true);
    const b = getShopLayout(s);
    expect(b).not.toBe(a);
    expect(b.decor.length).toBeGreaterThan(a.decor.length);
    expect(removeDecor(s, 'plants').ok).toBe(true);
    const c = getShopLayout(s);
    expect(c).not.toBe(b);
    expect(c).toEqual(buildShopLayout(s));
    expect(c.decor).toHaveLength(a.decor.length);
  });

  it('#165: relayoutTables gives the new table spots', () => {
    const s = richState();
    const a = getShopLayout(s);
    // An older floor plan: the tables sat elsewhere; load puts them back.
    for (const t of s.tables) t.pos = { x: t.pos.x + 0.25, z: t.pos.z };
    layoutChanged(s);
    const moved = getShopLayout(s);
    expect(moved).not.toEqual(a);
    relayoutTables(s);
    const back = getShopLayout(s);
    expect(back).not.toBe(moved);
    expect(back).toEqual(buildShopLayout(s));
    expect(back).toEqual(a);
  });

  it('#165: a new upgrades object, a new tables array or a table pushed without layoutChanged still gives the new layout', () => {
    const s = richState();
    const a = getShopLayout(s);
    s.upgrades = { ...s.upgrades, big_counter: 1 };
    const b = getShopLayout(s);
    expect(b).not.toBe(a);
    expect(b).toEqual(buildShopLayout(s));
    s.tables = s.tables.map((t) => ({ ...t, seats: t.seats + 1 }));
    expect(getShopLayout(s).totalSeats).toBe(b.totalSeats + s.tables.length);
    s.tables = s.tables.slice(1);
    const c = getShopLayout(s);
    expect(c.tables).toHaveLength(b.tables.length - 1);
    s.tables.push({ ...s.tables[0]!, id: s.nextId++, occupants: [] });
    expect(getShopLayout(s).tables).toHaveLength(c.tables.length + 1);
  });

  it('#165: a second copy of the module (vi.resetModules) sees a write the first copy made', async () => {
    const s = richState();
    vi.resetModules();
    const other = await import('../../src/sim/upgrades');
    expect(other.getShopLayout).not.toBe(getShopLayout);
    const a = other.getShopLayout(s);
    expect(buyUpgrade(s, 'plants').ok).toBe(true);
    const b = other.getShopLayout(s);
    expect(b).not.toBe(a);
    expect(b).toEqual(buildShopLayout(s));
  });

  it('#165: a clone or a loaded state shares the layout of the same shop', () => {
    const s = richState();
    expect(buyUpgrade(s, 'plants').ok).toBe(true);
    const a = getShopLayout(s);
    expect(getShopLayout(structuredClone(s))).toBe(a);
    expect(getShopLayout(JSON.parse(JSON.stringify(s)) as GameState)).toBe(a);
  });
});

describe('#132 nearestFree memo', () => {
  it('gives the ring search answer for blocked points, the first time and from the memo', () => {
    const s = richState();
    for (const def of UPGRADES) buyUpgrade(s, def.id);
    const grid = buildNavGrid(getShopLayout(s));
    let blocked = 0;
    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        const p = cellCenter(grid, r * grid.cols + c);
        const q = { x: p.x + 0.07, z: p.z - 0.03 };
        if (!grid.blocked[r * grid.cols + c]) continue;
        blocked++;
        const j = searchFreeCell(grid, q);
        const want = j >= 0 ? cellCenter(grid, j) : null;
        expect(nearestFree(grid, q)).toEqual(want);
        expect(nearestFree(grid, q)).toEqual(want);
      }
    }
    expect(blocked).toBeGreaterThan(100);
  });

  it('keeps the memo per grid: the same point on another layout gets that layout’s answer', () => {
    const s = richState();
    const small = buildNavGrid(getShopLayout(s));
    const table = getShopLayout(s).tables[0]!.pos;
    const first = nearestFree(small, table);
    for (const def of UPGRADES) buyUpgrade(s, def.id);
    const big = buildNavGrid(getShopLayout(s));
    expect(big).not.toBe(small);
    const j = searchFreeCell(big, table);
    expect(nearestFree(big, table)).toEqual(j >= 0 ? cellCenter(big, j) : null);
    expect(nearestFree(small, table)).toEqual(first);
  });
});
