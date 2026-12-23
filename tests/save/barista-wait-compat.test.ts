import { describe, expect, it } from 'vitest';
import { loadGame, saveGame } from '../../src/save/save';
import { createMemoryStorage } from '../../src/save/storage';
import { step } from '../../src/sim/index';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';

/** DayStats.baristaWaitMinutes: optional, added without a new save version. */

function reload(s: GameState): GameState {
  const storage = createMemoryStorage();
  expect(saveGame(s, '1', storage).ok).toBe(true);
  const loaded = loadGame('1', storage);
  if (!loaded.ok) throw new Error('the save does not load');
  return loaded.value;
}

describe('today.baristaWaitMinutes in saves', () => {
  it('survives a round trip', () => {
    const s = createNewGame('A', 'normal', 1);
    s.today.baristaWaitMinutes = 12.5;
    expect(reload(s).today.baristaWaitMinutes).toBe(12.5);
  });

  it('stays absent in a save from before it, so half a day is not taken for a whole one', () => {
    const s = createNewGame('A', 'normal', 1);
    delete s.today.baristaWaitMinutes;
    const loaded = reload(s);
    expect(loaded.today.baristaWaitMinutes).toBeUndefined();
    loaded.phase = 'opening';
    step(loaded, 1);
    expect(loaded.today.baristaWaitMinutes).toBeUndefined();
  });
});
