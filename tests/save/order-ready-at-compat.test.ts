import { describe, expect, it } from 'vitest';
import { loadGame, saveGame } from '../../src/save/save';
import { createMemoryStorage } from '../../src/save/storage';
import { dispatch } from '../../src/sim/index';
import { findJob } from '../../src/sim/staff';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';

// PO việc 5: Order.readyAt is optional; saves keep it, older saves load without it.
function roundTrip(s: GameState): GameState {
  const storage = createMemoryStorage();
  expect(saveGame(s, '1', storage, 0).ok).toBe(true);
  const r = loadGame('1', storage);
  expect(r.ok).toBe(true);
  return (r as { ok: true; value: GameState }).value;
}

/** A shop mid-day with one lone barista and one ready drink. */
function shop(readyAt: number | undefined): GameState {
  const s = createNewGame('Quán Lưu', 'normal', 1);
  const pick = s.candidates[0]!;
  expect(dispatch(s, { type: 'hire_staff', candidateId: pick.id, role: 'barista' })).toBe(true);
  expect(dispatch(s, { type: 'start_day' })).toBe(true);
  s.minute = 600;
  s.orders = [{ id: 501, customerId: 502, itemId: 'espresso', status: 'ready', remaining: 0, staffId: null, ...(readyAt === undefined ? {} : { readyAt }) }];
  return s;
}

describe('Order.readyAt in saves', () => {
  it('is saved and loaded with the order, and still gates the barista', () => {
    const loaded = roundTrip(shop(598));
    expect(loaded.orders[0]!.readyAt).toBe(598);
    expect(findJob(loaded, loaded.staff[0]!)).toBeNull();
  });

  it('a save from before it loads, the field stays absent, and the barista carries the drink', () => {
    const loaded = roundTrip(shop(undefined));
    expect('readyAt' in loaded.orders[0]!).toBe(false);
    expect(findJob(loaded, loaded.staff[0]!)).toMatchObject({ kind: 'serve', targetId: 501 });
  });
});
