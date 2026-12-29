import { afterEach, describe, expect, it } from 'vitest';
import { WEEK_UNLOCKS } from '../../src/sim/data/week';
import { dispatch } from '../../src/sim/index';
import { autoRestockSuggestion, canMake, restockPlan } from '../../src/sim/inventory';
import { newItemOffer } from '../../src/sim/newItem';
import { createNewGame } from '../../src/sim/state';
import type { GameState, MenuItemId } from '../../src/sim/types';
import { MENU_REQUIRES } from '../../src/sim/upgrades';
import { playDay } from '../integration/helpers';

/** #214: the offer behind "Bán thử" for the item the week-1 calendar opens this morning. */

/** The morning of `day`, every day before it played with the suggested stock. */
function morning(day: number, seed = 7): GameState {
  const s = createNewGame('Quán Món Mới', 'normal', seed);
  while (s.day < day) {
    dispatch(s, { type: 'apply_restock' });
    playDay(s);
    expect(dispatch(s, { type: 'next_day' })).toBe(true);
  }
  return s;
}

const turnOn = (s: GameState, itemId: MenuItemId) => dispatch(s, { type: 'set_menu_item', itemId, enabled: true });

afterEach(() => {
  delete MENU_REQUIRES.cappuccino;
});

describe('newItemOffer', { timeout: 60_000 }, () => {
  it('names each calendar item on its own morning only, and none on day 1, day 7 or in week 2', () => {
    const s = createNewGame('Quán Món Mới', 'normal', 7);
    const seen: (MenuItemId | null)[] = [];
    while (s.day <= 8) {
      seen.push(newItemOffer(s));
      dispatch(s, { type: 'apply_restock' });
      playDay(s);
      expect(newItemOffer(s)).toBeNull();
      dispatch(s, { type: 'next_day' });
    }
    expect(seen).toEqual([null, 'cappuccino', 'orange_juice', 'mocha', 'frappe', 'cake', null, null]);
    // One new item a day at most: the sheet has room for one offer.
    expect(WEEK_UNLOCKS.slice(1).every((d) => d.unlocks.menu.length <= 1)).toBe(true);
  });

  it.each([
    [2, 'cappuccino', 'cacao'],
    [3, 'orange_juice', 'orange'],
  ] as const)('day %i: turning %s on makes the suggestion buy its ingredients', (day, item, ingredient) => {
    const s = morning(day);
    expect(newItemOffer(s)).toBe(item);
    const before = restockPlan(s);
    expect(before.buy.some((l) => l.id === ingredient)).toBe(false);
    const cost = autoRestockSuggestion(s).totalCost;
    expect(turnOn(s, item)).toBe(true);
    expect(restockPlan(s).buy.some((l) => l.id === ingredient)).toBe(true);
    expect(autoRestockSuggestion(s).totalCost).toBeGreaterThan(cost);
    expect(dispatch(s, { type: 'apply_restock' })).toBe(true);
    expect(canMake(s, item)).toBe(true);
    playDay(s);
    expect(s.today.sold[item] ?? 0).toBeGreaterThan(0);
  });

  it('does not come back the same morning once the item was turned on and off again', () => {
    const s = morning(2);
    turnOn(s, 'cappuccino');
    expect(newItemOffer(s)).toBeNull();
    dispatch(s, { type: 'set_menu_item', itemId: 'cappuccino', enabled: false });
    expect(newItemOffer(s)).toBeNull();
    expect(s.newItemsAnswered).toEqual(['cappuccino']);
  });

  it('counts opening the shop with the offer showing as passing it over, and keeps the item off', () => {
    const s = morning(2);
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    expect(s.newItemsAnswered).toEqual(['cappuccino']);
    expect(s.menu.find((m) => m.id === 'cappuccino')!.enabled).toBe(false);
  });

  it('records nothing for a refused opening, for starter items, and on day 1', () => {
    const s = createNewGame('Quán Món Mới', 'normal', 7);
    dispatch(s, { type: 'set_menu_item', itemId: 'latte', enabled: false });
    dispatch(s, { type: 'start_day' });
    dispatch(s, { type: 'start_day' });
    expect(s.newItemsAnswered).toBeUndefined();
  });

  it('is not made while the item needs a tool the shop does not have, and is once the tool is there', () => {
    const s = morning(2);
    MENU_REQUIRES.cappuccino = { id: 'grinder', level: 1 };
    expect(newItemOffer(s)).toBeNull();
    s.upgrades.grinder = 1;
    expect(newItemOffer(s)).toBe('cappuccino');
  });

  it('is made only while the money covers the suggestion with the item on, so a tap never locks "Nhập gợi ý"', () => {
    const s = morning(2);
    let offered = 0;
    let withheld = 0;
    for (s.money = 0; s.money <= 3_000_000; s.money += 50_000) {
      const on = structuredClone(s);
      turnOn(on, 'cappuccino');
      const covered = autoRestockSuggestion(on).totalCost <= s.money;
      expect(newItemOffer(s), `${s.money}`).toBe(covered ? 'cappuccino' : null);
      if (covered) offered++;
      // The case that matters: buyable now, not after the tap.
      else if (restockPlan(s).skipped.length === 0) withheld++;
    }
    expect(offered).toBeGreaterThan(0);
    expect(withheld).toBeGreaterThan(0);
    expect(s.menu.find((m) => m.id === 'cappuccino')!.enabled).toBe(false);
  });

  it('is not made when a campaign started this morning leaves the money for a cut list only', () => {
    const s = morning(2);
    s.money = 10_000_000;
    expect(dispatch(s, { type: 'start_campaign', campaignId: 'influencer' })).toBe(true);
    expect(newItemOffer(s)).toBe('cappuccino');
    const on = structuredClone(s);
    turnOn(on, 'cappuccino');
    const { totalCost } = autoRestockSuggestion(on);
    s.money = on.money = totalCost - 1;
    // Nothing is skipped, yet the list is shorter than the suggestion.
    expect(restockPlan(on).skipped).toEqual([]);
    expect(newItemOffer(s)).toBeNull();
    s.money = totalCost;
    expect(newItemOffer(s)).toBe('cappuccino');
  });

  it('is not made in Chơi tự do, where everything is open from day 1, nor in a game without weeks', () => {
    const sandbox = morning(2);
    sandbox.mode = 'sandbox';
    expect(newItemOffer(sandbox)).toBeNull();
    const old = morning(2);
    delete old.week;
    old.shopLevel = 10;
    expect(newItemOffer(old)).toBeNull();
  });
});
