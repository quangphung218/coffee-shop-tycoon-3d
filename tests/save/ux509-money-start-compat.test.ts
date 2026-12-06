import { describe, expect, it } from 'vitest';
import { loadGame, saveGame } from '../../src/save/save';
import { createMemoryStorage } from '../../src/save/storage';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';

// UX-509: DayStats.moneyStart is optional; saves keep it, older saves load without it.
function roundTrip(s: GameState): GameState {
  const storage = createMemoryStorage();
  expect(saveGame(s, '1', storage, 0).ok).toBe(true);
  const r = loadGame('1', storage);
  expect(r.ok).toBe(true);
  return (r as { ok: true; value: GameState }).value;
}

describe('UX-509 moneyStart in saves', () => {
  it('is saved and loaded with the day', () => {
    const s = createNewGame('Quán Lưu', 'normal', 1);
    s.today.moneyStart = 1_234_000;
    expect(roundTrip(s).today.moneyStart).toBe(1_234_000);
  });

  it('a save from before it loads, and the field stays absent', () => {
    const s = createNewGame('Quán Cũ', 'normal', 1);
    delete s.today.moneyStart;
    const loaded = roundTrip(s);
    expect('moneyStart' in loaded.today).toBe(false);
  });
});
