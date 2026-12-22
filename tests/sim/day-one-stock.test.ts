import { describe, expect, it } from 'vitest';
import { arrivalRate } from '../../src/sim/customers';
import { getMenuItem } from '../../src/sim/data/menu';
import { expectedArrivals, modelDemand, serviceCapacity } from '../../src/sim/demand';
import { dispatch } from '../../src/sim/index';
import { DAY_ONE_SERVINGS, autoRestockSuggestion, expectedDemand, restockedFor, stockOutlook } from '../../src/sim/inventory';
import { createDayStats, createNewGame } from '../../src/sim/state';
import type { Difficulty, GameState, MenuItemId, StaffRole } from '../../src/sim/types';
import { todayPlan } from '../../src/sim/week';
import { cupsSold, playDay, runOpenDay } from '../integration/helpers';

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

  it('promises one person\'s pace until the stock covers the guests, or staff are hired and stocked for', () => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      const s = game(difficulty, 7);
      dispatch(s, { type: 'apply_restock' });
      expect(restockedFor(s), difficulty).toBe('solo');
      const hired = game(difficulty, 7, ['barista']);
      dispatch(hired, { type: 'apply_restock' });
      expect(restockedFor(hired), difficulty).toBe('guests');
      for (const i of s.inventory) i.qty = 1_000_000;
      expect(restockedFor(s), difficulty).toBe('guests');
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

describe('restockedFor from day 2 (#195)', () => {
  const TEAMS_DAY_2: readonly (readonly StaffRole[])[] = [[], ['barista'], ['barista', 'server', 'cleaner']];

  /** Day 1 served alone, then the morning of day 2 with the suggestion bought. */
  function dayTwo(difficulty: Difficulty, seed: number): GameState {
    const s = game(difficulty, seed);
    dispatch(s, { type: 'apply_restock' });
    playDay(s, { play: true });
    expect(dispatch(s, { type: 'next_day' })).toBe(true);
    dispatch(s, { type: 'apply_restock' });
    return s;
  }

  it('does not promise enough on a day that then runs out, hired after the restock or not', () => {
    let short = 0;
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      for (const roles of TEAMS_DAY_2) {
        for (const seed of SEEDS) {
          const s = dayTwo(difficulty, seed);
          hire(s, ...roles);
          const promise = restockedFor(s);
          playDay(s, { play: true });
          const lost = servings(s.today.outOfStock);
          if (promise === 'guests') expect(lost, `${difficulty}, ${roles.join('+') || 'alone'}, seed ${seed}`).toBe(0);
          else short++;
        }
      }
    }
    expect(short).toBeGreaterThan(0);
  });

  it('takes "enough" back on a hire, and gives it once the stock covers the guests again', () => {
    const s = dayTwo('normal', 7);
    // Stocked by hand for today's guests alone.
    const alone = modelDemand(s);
    for (const i of s.inventory) i.qty = 0;
    for (const [id, n] of Object.entries(alone) as [MenuItemId, number][]) {
      for (const need of getMenuItem(id).ingredients) s.inventory.find((i) => i.id === need.id)!.qty += Math.ceil(n * need.qty * 1.2) + 1;
    }
    expect(restockedFor(s)).toBe('guests');
    hire(s, 'marketer', 'barista');
    expect(servings(modelDemand(s))).toBeGreaterThan(servings(alone));
    expect(restockedFor(s)).toBe('sales');
    for (const i of s.inventory) i.qty = 1_000_000;
    expect(restockedFor(s)).toBe('guests');
  });

  it('promises nothing about tomorrow\'s guests once the doors close', () => {
    const s = game('normal', 7, ['barista']);
    for (const i of s.inventory) i.qty = 1_000_000;
    expect(restockedFor(s)).toBe('guests');
    playDay(s, { play: true });
    expect(s.phase).toBe('report');
    expect(restockedFor(s)).toBe('sales');
  });
});

describe('restockedFor on a festival stall day', () => {
  const TEAM: readonly StaffRole[] = ['barista', 'server', 'cleaner'];

  /** Stock for exactly `demand` with the restock margin. */
  function stockFor(s: GameState, demand: Partial<Record<MenuItemId, number>>): void {
    const use = new Map<string, number>();
    for (const [id, n] of Object.entries(demand) as [MenuItemId, number][]) {
      for (const need of getMenuItem(id).ingredients) use.set(need.id, (use.get(need.id) ?? 0) + n * need.qty);
    }
    for (const i of s.inventory) i.qty = Math.ceil((use.get(i.id) ?? 0) * 1.2) + 1;
  }

  /** Makes today a stall day, with the stall offer not answered yet. */
  function offerStall(s: GameState): void {
    const plan = todayPlan(s)!;
    plan.event = 'street_festival_stall';
  }

  function stallMorning(): GameState {
    const s = game('normal', 3, TEAM);
    offerStall(s);
    return s;
  }

  it('needs the stall\'s cups on top of the guests once the stall is accepted', () => {
    const s = stallMorning();
    expect(dispatch(s, { type: 'answer_event', accept: true })).toBe(true);
    const guests = modelDemand(s);
    stockFor(s, guests);
    expect(restockedFor(s)).toBe('sales');
    const { stallItem, stallCups } = s.today.dayEvent!;
    stockFor(s, { ...guests, [stallItem!]: (guests[stallItem!] ?? 0) + stallCups! });
    expect(restockedFor(s)).toBe('guests');
  });

  it('asks nothing for a stall that is declined, not answered, or closed because its worker was let go', () => {
    const s = stallMorning();
    stockFor(s, modelDemand(s));
    expect(restockedFor(s)).toBe('guests');
    expect(dispatch(s, { type: 'answer_event', accept: false })).toBe(true);
    expect(restockedFor(s)).toBe('guests');
    // Stall fields on a declined day (an edited save): the stall sells nothing, so it needs nothing.
    s.today.dayEvent = { money: 0, stars: 0, stallItem: 'latte', stallCups: 40, stallStaffId: s.staff[0]!.id };
    expect(restockedFor(s)).toBe('guests');

    const fired = stallMorning();
    expect(dispatch(fired, { type: 'answer_event', accept: true })).toBe(true);
    expect(dispatch(fired, { type: 'fire_staff', staffId: fired.today.dayEvent!.stallStaffId! })).toBe(true);
    stockFor(fired, modelDemand(fired));
    expect(restockedFor(fired)).toBe('guests');
  });

  it('counts only the cups still to sell while the shop is open', () => {
    const s = stallMorning();
    expect(dispatch(s, { type: 'answer_event', accept: true })).toBe(true);
    for (const i of s.inventory) i.qty = 1_000_000;
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    runOpenDay(s, { untilMinute: 15 * 60 });
    const { stallItem, stallCups, stallTried } = s.today.dayEvent!;
    expect(stallTried).toBeGreaterThan(0);
    const guests = modelDemand(s);
    const withStall = (cups: number) => ({ ...guests, [stallItem!]: (guests[stallItem!] ?? 0) + cups });
    stockFor(s, withStall(stallCups! - stallTried!));
    expect(restockedFor(s)).toBe('guests');
    stockFor(s, withStall(stallCups! - stallTried! - 5));
    expect(restockedFor(s)).toBe('sales');
  });

  // Day 16 of a shop that hired on day 2: the stall accepted, then the suggestion bought.
  // On each difficulty, seed 3 used to say "enough" and then the stall ran out.
  it('does not promise enough on a stall day that then runs out, and does once the player buys for the stall too', { timeout: 60_000 }, () => {
    let short = 0;
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      for (const seed of [3, 7, 42]) {
        const label = `${difficulty}, seed ${seed}`;
        const s = game(difficulty, seed);
        for (let day = 1; day < 16; day++) {
          if (day === 2) hire(s, ...TEAM);
          dispatch(s, { type: 'apply_restock' });
          playDay(s, { play: true });
          expect(dispatch(s, { type: 'next_day' }), label).toBe(true);
        }
        offerStall(s);
        expect(dispatch(s, { type: 'answer_event', accept: true }), label).toBe(true);
        dispatch(s, { type: 'apply_restock' });
        const topped = structuredClone(s);

        const promise = restockedFor(s);
        playDay(s, { play: true });
        const ranOut = servings(s.today.outOfStock) > 0 || s.today.dayEvent!.stallOut === true;
        if (ranOut) short++;
        expect(promise === 'guests' && ranOut, label).toBe(false);

        for (let packs = 0; packs < 40 && restockedFor(topped) !== 'guests'; packs++) {
          for (const i of topped.inventory) dispatch(topped, { type: 'buy_ingredient', ingredientId: i.id, packs: 1 });
        }
        expect(restockedFor(topped), label).toBe('guests');
        playDay(topped, { play: true });
        expect(topped.today.outOfStock, label).toEqual({});
        expect(topped.today.dayEvent!.stallOut, label).toBeFalsy();
      }
    }
    expect(short).toBeGreaterThan(0);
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
