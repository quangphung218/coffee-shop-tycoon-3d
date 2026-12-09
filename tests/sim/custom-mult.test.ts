import { describe, expect, it } from 'vitest';
import { loadGame, migrate, saveGame } from '../../src/save/save';
import { SAVE_VERSION } from '../../src/save/slots';
import { createMemoryStorage } from '../../src/save/storage';
import { customFromChoice, normalizeCustom, runLabel, runSetupLabel } from '../../src/sim/custom';
import { arrivalRate, spawnCustomer } from '../../src/sim/customers';
import { ASSIST_PATIENCE_MULT, DIFFICULTIES } from '../../src/sim/data/difficulty';
import { createNewGame } from '../../src/sim/state';
import type { CustomGame, Difficulty, GameState } from '../../src/sim/types';

/*
 * #136, the rest: a custom game's "Lượng khách" and "Kiên nhẫn" multiply the
 * difficulty's customerMult and patienceMult. Both default to 1 (left out of
 * `custom`), so a game without them plays exactly as before.
 */

function game(difficulty: Difficulty, custom: CustomGame | null, setup: { sandbox?: boolean } = {}): GameState {
  const s = createNewGame('Quán Hệ Số', difficulty, 2026, { ...setup, custom });
  // Doors open on day 2 at noon, so every factor of arrivalRate is the same for both games.
  s.day = 2;
  s.phase = 'peak';
  s.minute = 12 * 60;
  return s;
}

/** maxPatience of the next customer through the door. */
function nextPatience(s: GameState): number {
  const c = spawnCustomer(s);
  if (!c) throw new Error('no customer');
  return c.maxPatience;
}

describe('custom multipliers in the sim', () => {
  it('multiply the arrival rate by customerMult', () => {
    for (const d of ['easy', 'normal', 'hard'] as const) {
      const own = DIFFICULTIES[d].startMoney;
      const base = arrivalRate(game(d, null));
      expect(arrivalRate(game(d, { startMoney: own, customerMult: 1.5 }))).toBeCloseTo(base * 1.5, 10);
      expect(arrivalRate(game(d, { startMoney: own, customerMult: 0.5 }))).toBeCloseTo(base * 0.5, 10);
      // Patience alone leaves arrivals as they were.
      expect(arrivalRate(game(d, { startMoney: own, patienceMult: 2 }))).toBe(base);
    }
  });

  it('multiply a new customer’s patience by patienceMult, drawing nothing more from the RNG', () => {
    const own = DIFFICULTIES.hard.startMoney;
    const plain = game('hard', null);
    const slow = game('hard', { startMoney: own, patienceMult: 2 });
    const quick = game('hard', { startMoney: own, patienceMult: 0.5 });
    for (let i = 0; i < 6; i++) {
      const p = nextPatience(plain);
      // Rounded once after every factor: within a rounding step of p × k.
      expect(Math.abs(nextPatience(slow) - p * 2)).toBeLessThanOrEqual(1);
      expect(Math.abs(nextPatience(quick) - p * 0.5)).toBeLessThanOrEqual(1);
    }
    // Same draws: the RNG ends where it ended without the multiplier.
    expect(slow.rngState).toBe(plain.rngState);
    expect(quick.rngState).toBe(plain.rngState);
  });

  it('with "Khách kiên nhẫn hơn" on, the assist still multiplies after the rounding', () => {
    const own = DIFFICULTIES.normal.startMoney;
    const custom = { startMoney: own, patienceMult: 0.5 };
    const off = game('normal', custom);
    const on = game('normal', custom);
    on.assist = { patience: true };
    for (let i = 0; i < 6; i++) expect(nextPatience(on)).toBe(nextPatience(off) * ASSIST_PATIENCE_MULT);
  });

  it('work in Chơi tự do too', () => {
    const own = DIFFICULTIES.normal.startMoney;
    const base = arrivalRate(game('normal', null, { sandbox: true }));
    const s = game('normal', { startMoney: own, customerMult: 2, patienceMult: 0.75 }, { sandbox: true });
    expect(s.mode).toBe('sandbox');
    expect(arrivalRate(s)).toBeCloseTo(base * 2, 10);
    expect(runSetupLabel(s)).toBe('Chơi tự do · Ván tuỳ chỉnh · Vốn 2 tr đ · Khách ×2 · Kiên nhẫn ×0,75');
  });
});

describe('customFromChoice with multipliers', () => {
  it('is null when money and both multipliers equal what the difficulty gives', () => {
    expect(customFromChoice('easy', { startMoney: null, customerMult: 1, patienceMult: 1 })).toBeNull();
    expect(customFromChoice('easy', { startMoney: DIFFICULTIES.easy.startMoney, customerMult: null, patienceMult: null })).toBeNull();
  });

  it('keeps the difficulty’s money when only a multiplier changed, and leaves ×1 out', () => {
    expect(customFromChoice('hard', { startMoney: null, customerMult: 1.5, patienceMult: 1 })).toEqual({ startMoney: DIFFICULTIES.hard.startMoney, customerMult: 1.5 });
    expect(customFromChoice('hard', { startMoney: null, patienceMult: 0.75 })).toEqual({ startMoney: DIFFICULTIES.hard.startMoney, patienceMult: 0.75 });
  });

  it('holds only the money when the multipliers stay ×1', () => {
    expect(customFromChoice('normal', { startMoney: 5_000_000, customerMult: 1, patienceMult: 1 })).toEqual({ startMoney: 5_000_000 });
  });
});

describe('normalizeCustom with multipliers', () => {
  it('brings each multiplier within 0.5–2 in 0.05 steps and drops ×1', () => {
    expect(normalizeCustom({ startMoney: 1_000_000, customerMult: 9, patienceMult: 0.1 })).toEqual({ startMoney: 1_000_000, customerMult: 2, patienceMult: 0.5 });
    expect(normalizeCustom({ startMoney: 1_000_000, customerMult: 1.149, patienceMult: 1.01 })).toEqual({ startMoney: 1_000_000, customerMult: 1.15 });
  });

  it('drops a multiplier that is not a finite number and keeps the rest', () => {
    expect(normalizeCustom({ startMoney: 1_000_000, customerMult: 'x', patienceMult: Number.NaN })).toEqual({ startMoney: 1_000_000 });
    expect(normalizeCustom({ startMoney: 1_000_000, customerMult: null, patienceMult: 1.5 })).toEqual({ startMoney: 1_000_000, patienceMult: 1.5 });
  });

  it('still needs the start money, as a build before the multipliers does', () => {
    expect(normalizeCustom({ customerMult: 1.5 })).toBeNull();
  });
});

describe('labels', () => {
  it('runLabel stays short; runSetupLabel adds the money and each multiplier the game set', () => {
    const s = game('hard', { startMoney: 5_000_000, customerMult: 1.5, patienceMult: 0.75 });
    expect(runLabel(s)).toBe('Khó · Ván tuỳ chỉnh');
    expect(runSetupLabel(s)).toBe('Khó · Ván tuỳ chỉnh · Vốn 5 tr đ · Khách ×1,5 · Kiên nhẫn ×0,75');
    expect(runSetupLabel(game('easy', { startMoney: 500_000 }))).toBe('Dễ · Ván tuỳ chỉnh · Vốn 500 nghìn đ');
    expect(runSetupLabel(game('easy', { startMoney: 2_500_000 }))).toBe('Dễ · Ván tuỳ chỉnh · Vốn 2,5 tr đ');
    expect(runSetupLabel(game('normal', null))).toBe('Thường');
  });
});

describe('save with multipliers', () => {
  it('keeps both multipliers through a save and a load', () => {
    const storage = createMemoryStorage();
    const custom = { startMoney: 2_000_000, customerMult: 1.25, patienceMult: 2 };
    expect(saveGame(game('normal', custom), '1', storage, 1).ok).toBe(true);
    const r = loadGame('1', storage);
    expect(r.ok && r.value.custom).toEqual(custom);
  });

  it('brings hand-edited multipliers back within bounds on load', () => {
    const state = JSON.parse(JSON.stringify(game('normal', null))) as Record<string, unknown>;
    state.custom = { startMoney: 2_000_000, customerMult: 50, patienceMult: 'slow' };
    const r = migrate({ version: SAVE_VERSION, savedAt: 1, state });
    expect(r.ok && r.value.state.custom).toEqual({ startMoney: 2_000_000, customerMult: 2 });
  });
});
