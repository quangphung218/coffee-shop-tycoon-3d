import { describe, expect, it } from 'vitest';
import { arrivalRate } from '../../src/sim/customers';
import { expectedArrivals, modelDemand, serviceCapacity } from '../../src/sim/demand';
import { dispatch } from '../../src/sim/index';
import { DAY_ONE_SERVINGS, autoRestockSuggestion, expectedDemand, soloStockShort, stockOutlook } from '../../src/sim/inventory';
import { createDayStats, createNewGame } from '../../src/sim/state';
import type { Difficulty, GameState, MenuItemId, StaffRole } from '../../src/sim/types';
import { cupsSold, playDay } from '../integration/helpers';

// #195: "Nhập gợi ý" on day 1 bought for DAY_ONE_SERVINGS whoever was hired,
// said "kho đủ", and a shop with staff then lost 32–73 orders to empty stock.

const SEEDS = [1, 2, 3, 7, 42, 777, 2024, 9001, 31337, 20261014];
const TEAMS: readonly (readonly StaffRole[])[] = [['barista'], ['barista', 'server', 'cleaner']];

function game(difficulty: Difficulty, seed: number, roles: readonly StaffRole[] = []): GameState {
  const s = createNewGame('Quán 195', difficulty, seed);
  hire(s, ...roles);
  return s;
}

function hire(s: GameState, ...roles: StaffRole[]): void {
  for (const role of roles) expect(dispatch(s, { type: 'hire_staff', candidateId: s.candidates[0]!.id, role })).toBe(true);
}

const servings = (demand: Partial<Record<MenuItemId, number>>): number => Object.values(demand).reduce<number>((s, n) => s + (n ?? 0), 0);

describe('day 1 with staff after apply_restock (#195)', () => {
  for (const difficulty of ['easy', 'normal'] as const) {
    for (const roles of TEAMS) {
      it(`${difficulty}, ${roles.join(' + ')}: no item runs out, whether or not the player helps`, () => {
        for (const seed of SEEDS) {
          for (const play of [false, true]) {
            const s = game(difficulty, seed, roles);
            expect(dispatch(s, { type: 'apply_restock' })).toBe(true);
            expect(s.money, `seed ${seed}`).toBeGreaterThan(0);
            playDay(s, { play });
            expect(s.today.outOfStock, `seed ${seed}, play ${play}`).toEqual({});
          }
        }
      });
    }
  }

  // Hard sells the fewest cups, so one day's mix swings the most: a cup or two may still be lost (27–30 before).
  it('hard: at most 2 orders lost to empty stock, and the money covers the list', () => {
    for (const roles of TEAMS) {
      for (const seed of SEEDS) {
        const s = game('hard', seed, roles);
        dispatch(s, { type: 'apply_restock' });
        expect(autoRestockSuggestion(s).items, `seed ${seed}`).toEqual([]);
        expect(s.money, `seed ${seed}`).toBeGreaterThan(0);
        playDay(s, { play: false });
        expect(servings(s.today.outOfStock), `seed ${seed}`).toBeLessThanOrEqual(2);
      }
    }
  });

  // Nobody hired to make drinks: the player does it all, so capacity decides, not arrivals.
  it('any other single role: at most 3 orders lost while the player serves', () => {
    for (const role of ['server', 'cleaner', 'marketer', 'none'] as const) {
      for (const seed of SEEDS) {
        const s = game('easy', seed, [role]);
        dispatch(s, { type: 'apply_restock' });
        playDay(s, { play: true });
        expect(servings(s.today.outOfStock), `${role}, seed ${seed}`).toBeLessThanOrEqual(3);
      }
    }
  });

  it('covers food added to a drink when the croissant is on the menu', () => {
    for (const seed of SEEDS) {
      const s = game('normal', seed, ['barista', 'server', 'cleaner']);
      expect(dispatch(s, { type: 'set_menu_item', itemId: 'croissant', enabled: true })).toBe(true);
      dispatch(s, { type: 'apply_restock' });
      const planned = servings(expectedDemand(s));
      playDay(s, { play: true });
      expect(s.today.outOfStock, `seed ${seed}`).toEqual({});
      expect(Math.abs(cupsSold(s.today) - planned) / planned, `seed ${seed}`).toBeLessThan(0.15);
    }
  });
});

describe('hiring after the restock', () => {
  it('asks for more stock again, and one more apply_restock covers the day', () => {
    for (const difficulty of ['easy', 'normal'] as const) {
      const s = game(difficulty, 7);
      dispatch(s, { type: 'apply_restock' });
      expect(autoRestockSuggestion(s).items).toEqual([]);
      const before = stockOutlook(s);
      hire(s, 'barista');
      expect(autoRestockSuggestion(s).items.length).toBeGreaterThan(0);
      // The outlook cache sees the hire too, though stock, menu and clock are the same.
      expect(stockOutlook(s)).not.toBe(before);
      expect(stockOutlook(s).coffee_beans.need).toBeGreaterThan(before.coffee_beans.need);
      expect(before.coffee_beans.level).toBe('ok');
      expect(stockOutlook(s).coffee_beans.level).toBe('low');
      dispatch(s, { type: 'apply_restock' });
      expect(autoRestockSuggestion(s).items).toEqual([]);
      playDay(s, { play: false });
      expect(s.today.outOfStock).toEqual({});
    }
  });
});

describe('day 1 alone (UX-501)', () => {
  it('keeps the short first list: DAY_ONE_SERVINGS, whatever the arrivals', () => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      const s = game(difficulty, 7);
      expect(servings(expectedDemand(s))).toBeCloseTo(DAY_ONE_SERVINGS[difficulty], 6);
    }
  });

  it('is flagged short of all the guests until the stock covers them or someone is hired', () => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      const s = game(difficulty, 7);
      dispatch(s, { type: 'apply_restock' });
      expect(soloStockShort(s), difficulty).toBe(true);
      const hired = game(difficulty, 7, ['barista']);
      expect(soloStockShort(hired), difficulty).toBe(false);
      for (const i of s.inventory) i.qty = 1_000_000;
      expect(soloStockShort(s), difficulty).toBe(false);
    }
  });

  it('never leaves a Hard shop below zero at closing, even when nobody serves', () => {
    for (const seed of SEEDS) {
      const s = game('hard', seed);
      dispatch(s, { type: 'apply_restock' });
      playDay(s, { play: false });
      expect(s.money, `seed ${seed}`).toBeGreaterThan(0);
    }
  });
});

describe('modelDemand', () => {
  it('expects the guests that arrive, opening bonus included', () => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      const s = game(difficulty, 7, ['barista', 'server', 'cleaner']);
      const expected = expectedArrivals(s);
      for (const i of s.inventory) i.qty = 1_000_000;
      playDay(s, { play: true });
      expect(Math.abs(s.today.customersArrived - expected) / expected, difficulty).toBeLessThan(0.05);
    }
  });

  it('gives the same number in an open shop at a peak hour', () => {
    const s = game('normal', 7, ['barista']);
    const morning = expectedArrivals(s);
    s.phase = 'peak';
    expect(arrivalRate(s)).toBeGreaterThan(arrivalRate(s, false));
    expect(expectedArrivals(s)).toBe(morning);
  });

  it('stops at what the team can serve when more guests come', () => {
    const s = game('easy', 7, ['none']);
    expect(expectedArrivals(s)).toBeGreaterThan(serviceCapacity(s));
    expect(servings(modelDemand(s))).toBeCloseTo(serviceCapacity(s), 6);
    const before = serviceCapacity(s);
    hire(s, 'server');
    const withServer = serviceCapacity(s);
    expect(withServer).toBeGreaterThan(before);
    hire(s, 'barista');
    expect(serviceCapacity(s)).toBeGreaterThan(withServer);
    expect(servings(modelDemand(s))).toBeCloseTo(expectedArrivals(s), 6);
  });

  it('gives way to real sales once a day has some', () => {
    const s = game('normal', 7, ['barista']);
    s.history.push({ ...createDayStats(1, 3), sold: { espresso: 3, latte: 4, americano: 5, lemon_tea: 6 } });
    s.day = 2;
    expect(expectedDemand(s)).toEqual({ espresso: 3, latte: 4, americano: 5, lemon_tea: 6 });
  });

  it('plans nothing with every item off', () => {
    const s = game('normal', 7, ['barista']);
    for (const m of s.menu) m.enabled = false;
    expect(modelDemand(s)).toEqual({});
    expect(autoRestockSuggestion(s).items).toEqual([]);
  });
});
