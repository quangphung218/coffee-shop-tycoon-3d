// @long-game
import { describe, expect, it } from 'vitest';
import { customFromChoice, parseSeed, runLabel } from '../../src/sim/custom';
import { dispatch } from '../../src/sim/index';
import { isUnlocked } from '../../src/sim/progression';
import { createNewGame, type NewGameSetup } from '../../src/sim/state';
import type { Difficulty, GameState } from '../../src/sim/types';
import { playDay } from './helpers';

const DAYS = 7;

/** A fixed command script over DAYS played days, the same for every run. */
function run(seed: number, difficulty: Difficulty, setup: NewGameSetup = {}): GameState {
  const state = createNewGame('Quán Seed', difficulty, seed, setup);
  for (let day = 1; day <= DAYS; day++) {
    for (const m of state.menu) {
      if (!m.enabled && isUnlocked(state, 'menu', m.id)) dispatch(state, { type: 'set_menu_item', itemId: m.id, enabled: true });
    }
    dispatch(state, { type: 'apply_restock' });
    if (state.staff.length === 0 && state.candidates[0] && state.money > 1_000_000) {
      dispatch(state, { type: 'hire_staff', candidateId: state.candidates[0].id, role: 'barista' });
    }
    playDay(state);
    if (day < DAYS) expect(dispatch(state, { type: 'next_day' })).toBe(true);
  }
  state.events = [];
  return state;
}

describe('custom games repeat from their seed (#136)', () => {
  it('gives identical states after 7 played days for the same seed, difficulty and custom values', () => {
    const custom = customFromChoice('hard', { startMoney: 5_000_000 });
    expect(custom).toEqual({ startMoney: 5_000_000 });
    const a = run(2026, 'hard', { custom });
    const b = run(2026, 'hard', { custom });
    expect(a.day).toBe(DAYS);
    expect(a.custom).toEqual({ startMoney: 5_000_000 });
    // No-break space before "·", so a wrapped subtitle never starts with it.
    expect(runLabel(a)).toBe('Khó\u00a0· Ván tuỳ chỉnh');
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('gives identical states after 7 played days with the customer and patience multipliers too', () => {
    const custom = customFromChoice('normal', { startMoney: null, customerMult: 1.5, patienceMult: 0.75 });
    expect(custom).toEqual({ startMoney: 2_000_000, customerMult: 1.5, patienceMult: 0.75 });
    const a = run(31, 'normal', { custom });
    const b = run(31, 'normal', { custom });
    expect(a.day).toBe(DAYS);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    // The multipliers change the run: more customers come than in the plain game.
    const plain = run(31, 'normal');
    const arrived = (s: GameState): number => s.history.reduce((n, d) => n + d.customersArrived, 0);
    expect(arrived(a)).toBeGreaterThan(arrived(plain));
  });

  it('gives identical sandbox runs for the same seed', () => {
    const a = run(77, 'easy', { sandbox: true });
    const b = run(77, 'easy', { sandbox: true });
    expect(a.mode).toBe('sandbox');
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('reproduces the run from the seed the pause menu shows and copies', () => {
    const a = run(4_000_000_123, 'normal');
    const copied = parseSeed(String(a.seed));
    expect(copied).toBe(a.seed);
    const b = run(copied!, 'normal');
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('plays differently on another seed or other custom values', () => {
    const base = JSON.stringify(run(2026, 'hard'));
    expect(JSON.stringify(run(2027, 'hard'))).not.toBe(base);
    expect(JSON.stringify(run(2026, 'hard', { custom: { startMoney: 5_000_000 } }))).not.toBe(base);
  });

  it('starts a custom game with its money and keeps no custom when the pick equals the difficulty', () => {
    const s = createNewGame('Quán', 'easy', 1, { custom: customFromChoice('easy', { startMoney: 500_000 }) });
    expect(s.money).toBe(500_000);
    expect(s.today.moneyStart).toBe(500_000);
    expect(customFromChoice('easy', { startMoney: 3_000_000 })).toBeNull();
    expect(customFromChoice('easy', { startMoney: null })).toBeNull();
  });
});

describe('parseSeed', () => {
  it('reads 0…4294967295 written in digits, spaces at the ends allowed', () => {
    expect(parseSeed('0')).toBe(0);
    expect(parseSeed(' 2026 ')).toBe(2026);
    expect(parseSeed('4294967295')).toBe(4294967295);
  });

  it('refuses anything else', () => {
    for (const bad of ['', ' ', '-1', '1.5', '1e3', 'abc', '4294967296', '12345678901', '０１']) expect(parseSeed(bad), bad).toBeNull();
  });
});
