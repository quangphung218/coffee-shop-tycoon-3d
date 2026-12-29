import { describe, expect, it } from 'vitest';
import { arrivalRate, maybeAddOn, pickOrder, sellPrice, spawnCustomer } from '../../src/sim/customers';
import { finishTask } from '../../src/sim/orders';
import { getMenuItem, MENU } from '../../src/sim/data/menu';
import { NAMED_GUESTS } from '../../src/sim/data/namedGuests';
import { dispatch } from '../../src/sim/index';
import { buildInsights } from '../../src/sim/insights';
import {
  ITEM_PRICE_MAX_RATIO,
  ITEM_PRICE_MIN_RATIO,
  ITEM_WALKOUT_MAX,
  clampItemPrice,
  combinedWalkout,
  isValidItemPrice,
  itemPriceBand,
  itemWalkoutChance,
  menuPriceArrivalMult,
} from '../../src/sim/menuPrice';
import { HIGH_PRICE_WALKOUT } from '../../src/sim/policies';
import { isUnlocked } from '../../src/sim/progression';
import { createNewGame } from '../../src/sim/state';
import type { Customer, GameState, MenuItemId } from '../../src/sim/types';
import { playDay, runOpenDay } from '../integration/helpers';

function game(seed = 7): GameState {
  const s = createNewGame('Quán Giá', 'normal', seed);
  for (const i of s.inventory) i.qty = 1_000_000;
  return s;
}

const entry = (s: GameState, id: MenuItemId) => s.menu.find((m) => m.id === id)!;

describe('#131 set_item_price', () => {
  it('sets a whole 1.000đ step inside 70-150% of the base price while preparing', () => {
    const s = game();
    const { min, max, base } = itemPriceBand('espresso');
    expect([min, max, base]).toEqual([18_000, 37_000, 25_000]);
    expect(dispatch(s, { type: 'set_item_price', itemId: 'espresso', price: max })).toBe(true);
    expect(entry(s, 'espresso').price).toBe(max);
    expect(dispatch(s, { type: 'set_item_price', itemId: 'espresso', price: min })).toBe(true);
    expect(entry(s, 'espresso').price).toBe(min);
    // Works on an item that is switched off too: the price waits for it.
    expect(entry(s, 'mocha').enabled).toBe(false);
    expect(dispatch(s, { type: 'set_item_price', itemId: 'mocha', price: 50_000 })).toBe(true);
    expect(entry(s, 'mocha').price).toBe(50_000);
  });

  it.each([
    ['below 70%', 17_000],
    ['above 150%', 38_000],
    ['off the 1.000đ step', 25_500],
    ['not a whole number', 25_000.5],
    ['not a number', Number.NaN],
    ['zero', 0],
    ['negative', -25_000],
  ])('refuses a price %s with a notice and leaves the price alone', (_, price) => {
    const s = game();
    s.events = [];
    expect(dispatch(s, { type: 'set_item_price', itemId: 'espresso', price })).toBe(false);
    expect(entry(s, 'espresso').price).toBe(25_000);
    expect(s.events).toContainEqual(expect.objectContaining({ type: 'notify', level: 'error' }));
  });

  it('refuses outside preparation, open or in the report', () => {
    const s = game();
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    s.events = [];
    expect(dispatch(s, { type: 'set_item_price', itemId: 'espresso', price: 30_000 })).toBe(false);
    expect(entry(s, 'espresso').price).toBe(25_000);
    expect(s.events).toContainEqual({ type: 'notify', level: 'error', key: 'price.prepOnly', text: 'Chỉ đổi giá món lúc chuẩn bị' });
    runOpenDay(s);
    expect(s.phase).toBe('report');
    expect(dispatch(s, { type: 'set_item_price', itemId: 'espresso', price: 30_000 })).toBe(false);
    expect(dispatch(s, { type: 'next_day' })).toBe(true);
    expect(dispatch(s, { type: 'set_item_price', itemId: 'espresso', price: 30_000 })).toBe(true);
  });

  it('refuses an item the menu does not have, without a notice', () => {
    const s = game();
    s.events = [];
    expect(dispatch(s, { type: 'set_item_price', itemId: 'nope' as MenuItemId, price: 25_000 })).toBe(false);
    expect(s.events).toEqual([]);
  });

  it('every base price is valid and inside its own band', () => {
    for (const item of MENU) {
      const { min, max, base } = itemPriceBand(item.id);
      expect(isValidItemPrice(item.id, base), item.id).toBe(true);
      expect(min).toBeGreaterThanOrEqual(base * ITEM_PRICE_MIN_RATIO);
      expect(max).toBeLessThanOrEqual(base * ITEM_PRICE_MAX_RATIO);
      expect(clampItemPrice(item.id, base)).toBe(base);
      expect(clampItemPrice(item.id, base * 10)).toBe(max);
      expect(clampItemPrice(item.id, 1)).toBe(min);
    }
  });

  it('charges the set price times the price policy at the till', () => {
    const s = game();
    dispatch(s, { type: 'set_item_price', itemId: 'latte', price: 50_000 });
    expect(sellPrice(s, 'latte')).toBe(50_000);
    dispatch(s, { type: 'set_policy', policy: 'price', level: 'high' });
    expect(sellPrice(s, 'latte')).toBe(Math.round(50_000 * 1.15));
  });
});

/** Share of `picks` orders that came out as `id`. */
function orderShare(s: GameState, id: MenuItemId, picks = 4000): number {
  let n = 0;
  for (let i = 0; i < picks; i++) if (pickOrder(s) === id) n++;
  return n / picks;
}

describe('#131 demand follows the item price', () => {
  it('an item at 150% is ordered less, at 70% more, than at its base price', () => {
    const base = orderShare(game(), 'latte');
    const dear = game();
    dispatch(dear, { type: 'set_item_price', itemId: 'latte', price: itemPriceBand('latte').max });
    const cheap = game();
    dispatch(cheap, { type: 'set_item_price', itemId: 'latte', price: itemPriceBand('latte').min });
    const dearShare = orderShare(dear, 'latte');
    const cheapShare = orderShare(cheap, 'latte');
    expect(dearShare).toBeLessThan(base * 0.8);
    expect(cheapShare).toBeGreaterThan(base * 1.2);
  });

  it('raising every item by the same share brings fewer customers; lowering every item brings more', () => {
    const s = game();
    const rate = arrivalRate(s);
    expect(menuPriceArrivalMult(s)).toBe(1);
    for (const m of s.menu) m.price = clampItemPrice(m.id, getMenuItem(m.id).price * 1.3);
    expect(menuPriceArrivalMult(s)).toBeLessThan(0.75);
    expect(arrivalRate(s)).toBeLessThan(rate * 0.75);
    for (const m of s.menu) m.price = itemPriceBand(m.id).min;
    expect(arrivalRate(s)).toBeGreaterThan(rate * 1.5);
  });

  it('one dear item and one cheap item leave the crowd about the same', () => {
    const s = game();
    // Latte and cappuccino: same base price and close popularity.
    entry(s, 'cappuccino').enabled = true;
    entry(s, 'latte').price = 52_000;
    entry(s, 'cappuccino').price = 28_000;
    expect(menuPriceArrivalMult(s)).toBeGreaterThan(0.97);
    expect(menuPriceArrivalMult(s)).toBeLessThan(1.03);
  });

  it('walk-outs start past 130% and reach ITEM_WALKOUT_MAX at 150% in a shop with no premium', () => {
    const s = game();
    s.rating = 3;
    entry(s, 'espresso').price = 32_000; // 128%
    expect(itemWalkoutChance(s, 'espresso')).toBe(0);
    entry(s, 'espresso').price = 37_000; // 148%
    expect(itemWalkoutChance(s, 'espresso')).toBeGreaterThan(ITEM_WALKOUT_MAX * 0.85);
    entry(s, 'latte').price = 60_000; // 150%
    expect(itemWalkoutChance(s, 'latte')).toBeCloseTo(ITEM_WALKOUT_MAX, 10);
    // A 5-star shop's premium removes it, like the High price policy's.
    s.rating = 5;
    expect(itemWalkoutChance(s, 'latte')).toBe(0);
  });

  it('customers ordering an item past 130% walk out at the counter; at 130% nobody does', () => {
    const walkouts = (price: number) => {
      const s = game();
      s.rating = 3;
      // Named guests (#246) never walk out over the price, and with the shop emptied each time every guest would be the first of the day.
      s.namedGuests = Object.fromEntries(NAMED_GUESTS.map((g) => [g.id, { visits: 1, good: 0, item: 'latte', last: 'wait', lastDay: 0, nextDay: 999 }]));
      for (const m of s.menu) m.enabled = m.id === 'latte';
      entry(s, 'latte').price = price;
      expect(dispatch(s, { type: 'start_day' })).toBe(true);
      let gone = 0;
      for (let i = 0; i < 500; i++) {
        const c = spawnCustomer(s)!;
        expect(c.order).toBe('latte');
        finishTask(s, { kind: 'take_order', targetId: c.id, remaining: 0 });
        if (c.state === 'angry_leave') gone++;
        s.customers = [];
        s.orders = [];
      }
      return gone / 500;
    };
    expect(walkouts(52_000)).toBe(0);
    const share = walkouts(60_000);
    expect(share).toBeGreaterThan(ITEM_WALKOUT_MAX * 0.5);
    expect(share).toBeLessThan(ITEM_WALKOUT_MAX * 1.6);
  });

  it('adds the item walk-out to the policy one, and returns the policy one unchanged when the item adds nothing', () => {
    for (const p of [0, 0.11, 0.077, HIGH_PRICE_WALKOUT * 0.3, 0.1 + 0.2]) expect(combinedWalkout(p, 0)).toBe(p);
    expect(combinedWalkout(0, 0.08)).toBeCloseTo(0.08, 12);
    expect(combinedWalkout(0.11, 0.08)).toBeCloseTo(1 - 0.89 * 0.92, 12);
  });

  it('a dear food is added to fewer orders and a cheap one to more', () => {
    const added = (price: number | null) => {
      const s = game();
      for (const m of s.menu) m.enabled = m.id === 'latte' || m.id === 'croissant';
      if (price !== null) entry(s, 'croissant').price = price;
      let n = 0;
      for (let id = 1; id <= 3000; id++) {
        const c = { id, persona: 'student', order: 'latte' } as unknown as Customer;
        maybeAddOn(s, c);
        if (c.extraItem === 'croissant') n++;
      }
      return n;
    };
    const base = added(null);
    expect(base).toBeGreaterThan(100);
    expect(added(itemPriceBand('croissant').max)).toBeLessThan(base * 0.75);
    expect(added(itemPriceBand('croissant').min)).toBeGreaterThan(base * 1.2);
  });
});

/** Seeds and days of the whole-day runs: enough sales that one seed's luck does not decide. */
const SEEDS = [11, 23, 37, 51];
const DAYS = 3;

interface DayRun {
  sold: Partial<Record<MenuItemId, number>>;
  cups: number;
  profitPerCup: Partial<Record<MenuItemId, number>>;
  profit: number;
}

/** Plays DAYS days on each seed with every open item on sale and `prices` set each morning; sums the days. */
function playWith(prices: (s: GameState) => void): DayRun {
  const run: DayRun = { sold: {}, cups: 0, profitPerCup: {}, profit: 0 };
  const take: Partial<Record<MenuItemId, { qty: number; gross: number }>> = {};
  for (const seed of SEEDS) {
    const s = createNewGame('Quán Giá', 'normal', seed);
    s.week!.plan = [];
    for (let day = 1; day <= DAYS; day++) {
      for (const m of s.menu) if (!m.enabled && isUnlocked(s, 'menu', m.id)) dispatch(s, { type: 'set_menu_item', itemId: m.id, enabled: true });
      prices(s);
      dispatch(s, { type: 'apply_restock' });
      if (day === 1 && s.candidates[0]) dispatch(s, { type: 'hire_staff', candidateId: s.candidates[0].id, role: 'barista' });
      playDay(s);
      run.profit += s.lastReport!.profit;
      for (const p of buildInsights(s, s.today).itemProfits) {
        run.sold[p.id] = (run.sold[p.id] ?? 0) + p.qty;
        run.cups += p.qty;
        const t = (take[p.id] ??= { qty: 0, gross: 0 });
        t.qty += p.qty;
        t.gross += p.grossProfit;
      }
      dispatch(s, { type: 'next_day' });
    }
  }
  for (const [id, t] of Object.entries(take) as [MenuItemId, { qty: number; gross: number }][]) run.profitPerCup[id] = t.gross / t.qty;
  return run;
}

const share = (r: DayRun, id: MenuItemId) => (r.sold[id] ?? 0) / r.cups;
const setOne = (id: MenuItemId, pick: 'min' | 'max') => (s: GameState) => {
  dispatch(s, { type: 'set_item_price', itemId: id, price: itemPriceBand(id)[pick] });
};

describe('#131 whole days: price, share of sales and profit per cup', () => {
  const base = playWith(() => {});

  it.each(['latte', 'croissant'] as const)('%s at the top of its band: a smaller share of the day sales and more profit per cup', (id) => {
    const dear = playWith(setOne(id, 'max'));
    expect(share(dear, id)).toBeLessThan(share(base, id) * 0.85);
    expect(dear.profitPerCup[id]!).toBeGreaterThan(base.profitPerCup[id]! * 1.3);
  });

  it.each(['latte', 'croissant'] as const)('%s at the bottom of its band: a larger share of the day sales and less profit per cup', (id) => {
    const cheap = playWith(setOne(id, 'min'));
    expect(share(cheap, id)).toBeGreaterThan(share(base, id) * 1.15);
    expect(cheap.profitPerCup[id]!).toBeLessThan(base.profitPerCup[id]! * 0.75);
  });

  it('every item 30% up does not make the shop much richer', () => {
    const up = playWith((s) => {
      for (const m of s.menu) if (s.phase === 'preparation') dispatch(s, { type: 'set_item_price', itemId: m.id, price: clampItemPrice(m.id, getMenuItem(m.id).price * 1.3) });
    });
    process.stdout.write(`\n#131 every item +30%: profit ${up.profit} vs ${base.profit} (${((up.profit / base.profit - 1) * 100).toFixed(1)}%), cups ${up.cups} vs ${base.cups}\n`);
    expect(up.profit).toBeLessThan(base.profit * 1.1);
  });
});

declare const process: { stdout: { write(text: string): boolean } };
