import { describe, expect, it } from 'vitest';
import { loadGame, saveGame } from '../../src/save/save';
import { createMemoryStorage } from '../../src/save/storage';
import { sellPrice } from '../../src/sim/customers';
import { GROUP_PRICE_MULT, GROUP_SIZE, groupOfferItem } from '../../src/sim/dayEvents';
import { dispatch } from '../../src/sim/index';
import { itemPrice, itemPriceBand } from '../../src/sim/menuPrice';
import { policyLevel } from '../../src/sim/policies';
import { createNewGame } from '../../src/sim/state';
import type { DayEventId, GameEvent, GameState, MenuItemId } from '../../src/sim/types';
import { playDay } from '../integration/helpers';

/** #208: once a group prepaid, its drink's price and Mức giá stay as they are for the day. */

function gameOn(event: DayEventId): GameState {
  const state = createNewGame('Quán', 'normal', 42);
  state.week!.plan[0] = { day: 1, weather: 'rainy', event };
  state.weather = 'rainy';
  for (const item of state.inventory) item.qty = Math.max(item.qty, 5000);
  return state;
}

const setPrice = (s: GameState, itemId: MenuItemId, price: number) => dispatch(s, { type: 'set_item_price', itemId, price });
const setLevel = (s: GameState, level: 'low' | 'standard' | 'high') => dispatch(s, { type: 'set_policy', policy: 'price', level });
const answer = (s: GameState, accept: boolean) => dispatch(s, { type: 'answer_event', accept });
const errors = (events: readonly GameEvent[]) => events.flatMap((e) => (e.type === 'notify' && e.level === 'error' ? [e.key] : []));

describe('#208 a booked group pays the price of the day', () => {
  it('keeps the item price the group prepaid: raise, accept, lower back is refused with a reason', () => {
    const s = gameOn('group_booking');
    const item = groupOfferItem(s)!;
    const { base, max } = itemPriceBand(item);
    expect(setPrice(s, item, max)).toBe(true);
    expect(answer(s, true)).toBe(true);
    s.events = [];
    expect(setPrice(s, item, base)).toBe(false);
    expect(errors(s.events)).toEqual(['price.groupBooked']);
    expect(itemPrice(s, item)).toBe(max);
    expect(s.today.dayEvent!.groupUnit).toBe(Math.round(sellPrice(s, item) * GROUP_PRICE_MULT));
    expect(s.today.revenue).toBe(GROUP_SIZE * s.today.dayEvent!.groupUnit!);
  });

  it('keeps Mức giá the same way: High, accept, back to Standard is refused with a reason', () => {
    const s = gameOn('group_booking');
    const item = groupOfferItem(s)!;
    expect(setLevel(s, 'high')).toBe(true);
    expect(answer(s, true)).toBe(true);
    s.events = [];
    for (const level of ['standard', 'low'] as const) expect(setLevel(s, level), level).toBe(false);
    expect(errors(s.events)).toEqual(['policy.groupBooked', 'policy.groupBooked']);
    expect(policyLevel(s, 'price')).toBe('high');
    expect(s.today.dayEvent!.groupUnit).toBe(Math.round(sellPrice(s, item) * GROUP_PRICE_MULT));
  });

  it('leaves the other items and Mức lương free after accepting', () => {
    const s = gameOn('group_booking');
    const item = groupOfferItem(s)!;
    expect(answer(s, true)).toBe(true);
    const other = s.menu.find((m) => m.id !== item)!.id;
    expect(setPrice(s, other, itemPriceBand(other).max)).toBe(true);
    expect(dispatch(s, { type: 'set_policy', policy: 'wage', level: 'high' })).toBe(true);
  });

  it('locks nothing before the answer, after declining, after a refused accept, or on another event accepted', () => {
    const free = (s: GameState, label: string) => {
      const item = groupOfferItem(s)!;
      expect(setPrice(s, item, itemPriceBand(item).max), label).toBe(true);
      expect(setPrice(s, item, itemPriceBand(item).base), label).toBe(true);
      expect(setLevel(s, 'high'), label).toBe(true);
      expect(setLevel(s, 'standard'), label).toBe(true);
    };
    const s = gameOn('group_booking');
    free(s, 'unanswered');
    const short = gameOn('group_booking');
    for (const i of short.inventory) i.qty = 0;
    expect(answer(short, true)).toBe(false);
    free(short, 'refused');
    expect(answer(s, false)).toBe(true);
    free(s, 'declined');
    const bulk = gameOn('bulk_offer');
    bulk.money = 50_000_000;
    expect(answer(bulk, true)).toBe(true);
    free(bulk, 'bulk offer');
  });

  it('survives a save in the morning and ends with the day', () => {
    const s = gameOn('group_booking');
    const item = groupOfferItem(s)!;
    const { base, max } = itemPriceBand(item);
    setPrice(s, item, max);
    expect(answer(s, true)).toBe(true);
    const storage = createMemoryStorage();
    expect(saveGame(s, '1', storage, 1).ok).toBe(true);
    const r = loadGame('1', storage);
    if (!r.ok) throw new Error(r.error.message);
    const back = r.value;
    expect(setPrice(back, item, base)).toBe(false);
    expect(setLevel(back, 'low')).toBe(false);

    playDay(back);
    expect(setPrice(back, item, base)).toBe(false);
    expect(dispatch(back, { type: 'next_day' })).toBe(true);
    expect(setPrice(back, item, base)).toBe(true);
    expect(setLevel(back, 'low')).toBe(true);
  });
});
