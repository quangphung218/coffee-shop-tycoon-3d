import { describe, expect, it } from 'vitest';
import { loadGame, saveGame } from '../../src/save/save';
import { createMemoryStorage } from '../../src/save/storage';
import { makeMission, scoreProgression } from '../../src/sim/progression';
import { createNewGame } from '../../src/sim/state';

describe('a mission scored without a value (#88)', () => {
  it('saves and loads with progress null, and older saves with a number still load', () => {
    const s = createNewGame('Quán Lưu', 'normal', 1);
    s.missions = [makeMission('food_cost', 1), makeMission('serve_customers', 1)];
    s.today.customersArrived = 10;
    scoreProgression(s);
    expect(s.missions[0]!.progress).toBeNull();
    s.lastReport = { ...(s.lastReport ?? ({} as never)), missions: s.missions.map((m) => ({ ...m })) } as never;
    const storage = createMemoryStorage();
    expect(saveGame(s, '1', storage, 0).ok).toBe(true);
    const r = loadGame('1', storage);
    expect(r.ok).toBe(true);
    const loaded = (r as { ok: true; value: typeof s }).value;
    expect(loaded.missions[0]!.progress).toBeNull();
    expect(loaded.missions[1]!.progress).toBe(0);
  });
});
