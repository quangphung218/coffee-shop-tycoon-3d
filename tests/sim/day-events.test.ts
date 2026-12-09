import { describe, expect, it } from 'vitest';
import { arrivalRate } from '../../src/sim/customers';
import {
  BULK_DISCOUNT,
  BULK_PACKS,
  GROUP_FROM_MINUTE,
  GROUP_SIZE,
  GROUP_UNTIL_MINUTE,
  INFLUENCER_STARS,
  INSPECTION_TICKETS,
  POWER_CUT_MINUTES,
  POWER_CUT_NOTICE,
  STALL_PATIENCE_MULT,
  bulkOfferIngredient,
  bulkOfferPrice,
  eventPatienceMult,
  groupOfferItem,
  groupPayAtServe,
  groupPrepaid,
  influencerHour,
  inspectionMinute,
  powerCutStart,
  stallFee,
} from '../../src/sim/dayEvents';
import { getIngredient } from '../../src/sim/data/ingredients';
import { getMenuItem } from '../../src/sim/data/menu';
import { DAY_EVENTS, isDecisionEvent } from '../../src/sim/data/week';
import { dispatch } from '../../src/sim/index';
import { stockOf } from '../../src/sim/inventory';
import { dayScore } from '../../src/sim/rating';
import { createNewGame } from '../../src/sim/state';
import type { DayEventId, GameEvent, GameState, IngredientId } from '../../src/sim/types';
import { todayPlan } from '../../src/sim/week';
import { playDay, runOpenDay } from '../integration/helpers';

/** A fresh Normal game whose day 1 has `event` (rainy, so the day is not plain), with plenty of stock. */
function gameOn(event: DayEventId, seed = 42): GameState {
  const state = createNewGame('Test', 'normal', seed);
  state.week!.plan[0] = { day: 1, weather: 'rainy', event };
  state.weather = 'rainy';
  for (const item of state.inventory) item.qty = Math.max(item.qty, 5000);
  return state;
}

function notices(events: readonly GameEvent[]): string[] {
  return events.flatMap((e) => (e.type === 'notify' ? [e.text] : []));
}

/** Units of each ingredient in stock, by id. */
function stockMap(state: GameState): Record<string, number> {
  return Object.fromEntries(state.inventory.map((i) => [i.id, i.qty]));
}

describe('#133 event data', () => {
  it('gives every new event a name, one effect line, a kind and no multiplier', () => {
    const fresh: DayEventId[] = ['power_cut', 'influencer', 'health_inspection', 'group_booking', 'street_festival_stall', 'bulk_offer'];
    for (const id of fresh) {
      const def = DAY_EVENTS[id];
      expect(def.name.length, id).toBeGreaterThan(0);
      expect(def.effect, id).toMatch(/\S/);
      expect(def.kind, id).toBeDefined();
      expect(def.arrivalMult, id).toBe(1);
      expect(def.ingredientPriceMult, id).toBe(1);
    }
    expect(fresh.filter(isDecisionEvent)).toEqual(['group_booking', 'street_festival_stall', 'bulk_offer']);
  });
});

describe('power cut', () => {
  it('starts between 13:00 and 15:00 and ends by 16:00, from the seed and the day', () => {
    for (let day = 1; day < 200; day++) {
      const start = powerCutStart(42, day);
      expect(start).toBeGreaterThanOrEqual(13 * 60);
      expect(start + POWER_CUT_MINUTES).toBeLessThanOrEqual(16 * 60);
      expect(powerCutStart(42, day)).toBe(start);
    }
  });

  it('warns 30 minutes before, at the cut and when the power is back', () => {
    const state = gameOn('power_cut');
    const start = powerCutStart(state.seed, state.day);
    const events = playDay(state);
    const texts = notices(events);
    expect(texts.some((t) => t.startsWith('Sắp cúp điện'))).toBe(true);
    expect(texts.some((t) => t.startsWith('Cúp điện'))).toBe(true);
    expect(texts).toContain('Có điện lại, máy pha chạy tiếp');
    expect(POWER_CUT_NOTICE).toBe(30);
    expect(start).toBeGreaterThan(0);
  });

  it('holds a brew at the head of the player queue but lets the next task run, and makes no brew progress', () => {
    const state = gameOn('power_cut');
    const start = powerCutStart(state.seed, state.day);
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    const queueing = () => state.customers.find((c) => c.state === 'queueing' && !state.orders.some((o) => o.customerId === c.id));
    runOpenDay(state, { play: false, untilMinute: start - 15 });
    while (!queueing() && state.minute < start - 4) runOpenDay(state, { play: false, untilMinute: state.minute + 1 });
    const first = queueing()!;
    expect(dispatch(state, { type: 'take_order', customerId: first.id })).toBe(true);
    runOpenDay(state, { play: false, untilMinute: start });
    const order = state.orders.find((o) => o.customerId === first.id)!;
    expect(order.status).toBe('pending');
    while (!queueing() && state.minute < start + 20) runOpenDay(state, { play: false, untilMinute: state.minute + 1 });
    const next = queueing()!;
    expect(dispatch(state, { type: 'brew', orderId: order.id })).toBe(true);
    expect(dispatch(state, { type: 'take_order', customerId: next.id })).toBe(true);
    const before = order.remaining;
    runOpenDay(state, { play: false, untilMinute: state.minute + 8 });
    expect(state.minute).toBeLessThan(start + POWER_CUT_MINUTES);
    // The order of `next` was taken while the brew waited.
    expect(state.orders.some((o) => o.customerId === next.id)).toBe(true);
    expect(state.playerTasks.map((t) => t.kind)).toEqual(['brew']);
    expect(order.remaining).toBe(before);
    expect(order.status).toBe('pending');
    // Back on power, the brew runs.
    runOpenDay(state, { play: false, untilMinute: start + POWER_CUT_MINUTES + 1 });
    expect(order.remaining < before || order.status === 'ready' || !state.orders.includes(order)).toBe(true);
  });

  it('keeps staff off brewing for the hour and lets them brew again after', () => {
    const state = gameOn('power_cut');
    const start = powerCutStart(state.seed, state.day);
    expect(dispatch(state, { type: 'hire_staff', candidateId: state.candidates[0]!.id, role: 'barista' })).toBe(true);
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    const remaining = new Map<number, number>();
    let brewingInCut = 0;
    let progressInCut = 0;
    let brewsAfter = 0;
    runOpenDay(state, {
      untilMinute: start + POWER_CUT_MINUTES + 30,
      onMinute: (s) => {
        const out = s.minute >= start && s.minute < start + POWER_CUT_MINUTES;
        for (const o of s.orders) {
          const was = remaining.get(o.id);
          if (out && was !== undefined && o.remaining < was) progressInCut++;
          remaining.set(o.id, o.remaining);
        }
        if (out && s.staff.some((m) => m.task?.kind === 'brew')) brewingInCut++;
        if (s.minute > start + POWER_CUT_MINUTES && s.staff.some((m) => m.task?.kind === 'brew')) brewsAfter++;
      },
    });
    expect(brewingInCut).toBe(0);
    expect(progressInCut).toBe(0);
    expect(brewsAfter).toBeGreaterThan(0);
  });

  it('makes a barista put down the brew in hand when the power goes out: the order goes back to pending', () => {
    const state = gameOn('power_cut');
    const start = powerCutStart(state.seed, state.day);
    expect(dispatch(state, { type: 'hire_staff', candidateId: state.candidates[0]!.id, role: 'barista' })).toBe(true);
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    // Play the morning until the barista has a brew in hand, then skip to the minute before the cut.
    let brewer = state.staff.find((x) => x.task?.kind === 'brew');
    while (!brewer && state.minute < start - 2) {
      runOpenDay(state, { untilMinute: state.minute + 1 });
      brewer = state.staff.find((x) => x.task?.kind === 'brew');
    }
    expect(brewer).toBeDefined();
    const member = brewer!.id;
    const order = brewer!.task!.targetId;
    state.minute = start - 1;
    runOpenDay(state, { play: false, untilMinute: start + 1 });
    expect(state.staff.find((x) => x.id === member)!.task?.kind).not.toBe('brew');
    expect(state.orders.find((o) => o.id === order)?.status).toBe('pending');
  });
});

describe('KOL', () => {
  it('marks the first arrival from its hour and lifts the day score when served in time', () => {
    const state = gameOn('influencer');
    expect(dispatch(state, { type: 'hire_staff', candidateId: state.candidates[0]!.id, role: 'barista' })).toBe(true);
    const hour = influencerHour(state.seed, state.day);
    let kol: { id: number; minute: number } | null = null;
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    runOpenDay(state, {
      onMinute: (s) => {
        const c = s.customers.find((x) => x.influencer);
        if (c && !kol) kol = { id: c.id, minute: c.arrivedMinute! };
      },
    });
    expect(kol).not.toBeNull();
    expect(kol!.minute).toBeGreaterThanOrEqual(hour * 60);
    expect(state.today.dayEvent?.influencerDone).toBe(true);
    expect(state.today.dayEvent?.stars).toBe(INFLUENCER_STARS);
    expect(state.lastReport?.event).toMatchObject({ id: 'influencer', stars: 0.3 });
  });

  it('lowers the day score once when the KOL leaves unserved', () => {
    const state = gameOn('influencer');
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    const events = runOpenDay(state, { play: false });
    expect(state.today.dayEvent?.stars).toBe(-INFLUENCER_STARS);
    expect(notices(events).filter((t) => t.startsWith('KOL'))).toHaveLength(1);
  });

  it('counts its stars in dayScore', () => {
    const state = gameOn('influencer');
    playDay(state);
    expect(state.today.dayEvent!.stars).toBe(INFLUENCER_STARS);
    // A good day scores 5 already; a late KOL shows in full below the cap.
    state.today.dayEvent!.stars = -INFLUENCER_STARS;
    const without = dayScore(state, { ...state.today, dayEvent: undefined });
    expect(without - INFLUENCER_STARS).toBeGreaterThan(1);
    expect(dayScore(state) - without).toBeCloseTo(-INFLUENCER_STARS, 5);
  });

  it('never makes a VIP or a group member the KOL', () => {
    const state = gameOn('influencer');
    playDay(state);
    expect(state.customers.every((c) => !(c.influencer && (c.vip || c.group)))).toBe(true);
  });
});

describe('health inspection', () => {
  function upToInspection(): GameState {
    const state = gameOn('health_inspection');
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    runOpenDay(state, { play: false, untilMinute: inspectionMinute(state.seed, state.day) - 1 });
    return state;
  }

  it('takes 0.1 star per dirty table off the day score', () => {
    const state = upToInspection();
    state.tables.forEach((t, i) => (t.trash = i < 2 ? 1 : 0));
    runOpenDay(state, { play: false, untilMinute: state.minute + 2 });
    expect(state.today.dayEvent?.stars).toBeCloseTo(-0.2, 5);
    expect(state.today.dayEvent?.inspected).toBe(true);
  });

  it('takes at most 0.5 star', () => {
    const state = upToInspection();
    state.tables.forEach((t) => (t.trash = 1));
    expect(state.tables.length).toBeGreaterThan(0);
    runOpenDay(state, { play: false, untilMinute: state.minute + 2 });
    expect(state.today.dayEvent!.stars).toBeGreaterThanOrEqual(-0.5);
    expect(state.today.dayEvent!.stars).toBeCloseTo(-Math.min(0.5, state.tables.length * 0.1), 5);
  });

  it('gives Tem to a clean shop, once', () => {
    const state = upToInspection();
    state.tables.forEach((t) => (t.trash = 0));
    const before = state.retention?.tickets ?? 0;
    runOpenDay(state, { play: false });
    expect((state.retention?.tickets ?? 0) - before).toBe(INSPECTION_TICKETS);
    expect(state.today.dayEvent?.stars).toBe(0);
    expect(state.lastReport?.event).toMatchObject({ id: 'health_inspection', tickets: INSPECTION_TICKETS });
  });
});

describe('answer_event', () => {
  it('is refused outside preparation, on a day without a decision event, and a second time', () => {
    const passive = gameOn('power_cut');
    expect(dispatch(passive, { type: 'answer_event', accept: true })).toBe(false);
    const plain = gameOn('fair');
    expect(dispatch(plain, { type: 'answer_event', accept: false })).toBe(false);

    const state = gameOn('street_festival_stall');
    expect(dispatch(state, { type: 'answer_event', accept: false })).toBe(true);
    expect(todayPlan(state)!.decision).toBe('declined');
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(false);
    expect(todayPlan(state)!.decision).toBe('declined');

    const open = gameOn('bulk_offer');
    expect(dispatch(open, { type: 'start_day' })).toBe(true);
    expect(dispatch(open, { type: 'answer_event', accept: true })).toBe(false);
    // Open with no answer on record (a save whose bad answer was dropped on load): still refused.
    delete todayPlan(open)!.decision;
    expect(dispatch(open, { type: 'answer_event', accept: true })).toBe(false);
    expect(todayPlan(open)!.decision).toBeUndefined();
  });

  it('records no answer as declined at start_day, and the report shows it', () => {
    const state = gameOn('group_booking');
    playDay(state);
    expect(todayPlan(state)!.decision).toBe('declined');
    expect(state.lastReport?.event).toEqual({ id: 'group_booking', decision: 'declined', money: 0, stars: 0 });
    expect(state.customers.some((c) => c.group)).toBe(false);
  });

  it('leaves a declined day exactly like a day before #133 answers existed (same RNG, same takings)', () => {
    const declined = gameOn('street_festival_stall');
    const plain = gameOn('street_festival_stall');
    plain.week!.plan[0] = { day: 1, weather: 'rainy', event: 'none' };
    expect(dispatch(declined, { type: 'answer_event', accept: false })).toBe(true);
    playDay(declined);
    playDay(plain);
    expect(declined.rngState).toBe(plain.rngState);
    expect(declined.today.revenue).toBe(plain.today.revenue);
  });
});

describe('group booking', () => {
  it('is refused without the stock for the whole group, leaving the day unanswered', () => {
    const state = gameOn('group_booking');
    const item = groupOfferItem(state)!;
    const need = getMenuItem(item).ingredients[0]!;
    state.inventory.find((i) => i.id === need.id)!.qty = need.qty * (GROUP_SIZE - 1);
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(false);
    expect(todayPlan(state)!.decision).toBeUndefined();
  });

  it('holds 12 servings and takes 80% now', () => {
    const state = gameOn('group_booking');
    const item = groupOfferItem(state)!;
    const before = stockMap(state);
    const money = state.money;
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    const prepaid = groupPrepaid(state, item);
    expect(state.money - money).toBe(prepaid);
    expect(state.today.revenue).toBe(prepaid);
    for (const need of getMenuItem(item).ingredients) expect(before[need.id]! - stockOf(state, need.id), need.id).toBe(need.qty * GROUP_SIZE);
    expect(state.today.dayEvent).toMatchObject({ money: prepaid, groupItem: item, groupLeft: GROUP_SIZE });
  });

  it('brings the group in from 09:00 to 10:30 ordering the item, served for 20% each, without taking stock again', () => {
    const state = gameOn('group_booking');
    expect(dispatch(state, { type: 'hire_staff', candidateId: state.candidates[0]!.id, role: 'barista' })).toBe(true);
    const item = groupOfferItem(state)!;
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    const prepaid = state.today.dayEvent!.money;
    const seen = new Map<number, number>();
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    runOpenDay(state, {
      onMinute: (s) => {
        for (const c of s.customers) if (c.group && !seen.has(c.id)) seen.set(c.id, c.arrivedMinute!);
      },
    });
    const minutes = [...seen.values()];
    expect(minutes.length).toBeGreaterThan(0);
    expect(minutes.length).toBeLessThanOrEqual(GROUP_SIZE);
    expect(Math.min(...minutes)).toBeGreaterThanOrEqual(GROUP_FROM_MINUTE);
    expect(Math.max(...minutes)).toBeLessThan(GROUP_UNTIL_MINUTE);
    const r = state.today.dayEvent!;
    expect(r.groupServed).toBeGreaterThan(0);
    expect(r.money).toBe(prepaid + r.groupServed! * groupPayAtServe(state, item));
    expect(state.lastReport?.event).toMatchObject({ id: 'group_booking', decision: 'accepted', money: r.money });
  });

  it('gives back the servings of members who never got in or left before ordering', () => {
    const state = gameOn('group_booking');
    const item = groupOfferItem(state)!;
    const before = stockMap(state);
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    // Nobody serves: members queue (6 at most in line), then leave before ordering; the rest give up at 10:30.
    const members = new Set<number>();
    const events = runOpenDay(state, {
      play: false,
      untilMinute: 13 * 60,
      onMinute: (s) => {
        for (const c of s.customers) if (c.group) members.add(c.id);
      },
    });
    expect(members.size).toBeGreaterThan(0);
    if (members.size < GROUP_SIZE) expect(notices(events).some((t) => t.includes(`${GROUP_SIZE - members.size} khách đoàn không vào được`))).toBe(true);
    expect(state.customers.filter((c) => c.group && c.state !== 'leaving' && c.state !== 'angry_leave')).toHaveLength(0);
    for (const need of getMenuItem(item).ingredients) expect(stockOf(state, need.id), need.id).toBe(before[need.id]);
    expect(state.today.ingredientsUsed ?? 0).toBe(0);
    expect(state.today.dayEvent!.groupLeft).toBe(0);
  });
});

describe('group booking orders', () => {
  it('takes a member\'s order from the held stock: the stock does not drop again', () => {
    const state = gameOn('group_booking');
    const item = groupOfferItem(state)!;
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    runOpenDay(state, { play: false, untilMinute: GROUP_FROM_MINUTE + 3 });
    const member = state.customers.find((c) => c.group && c.state === 'queueing')!;
    expect(member.order).toBe(item);
    const stock = stockMap(state);
    expect(dispatch(state, { type: 'take_order', customerId: member.id })).toBe(true);
    runOpenDay(state, { play: false, untilMinute: state.minute + 3 });
    expect(state.orders.some((o) => o.customerId === member.id && o.itemId === item)).toBe(true);
    for (const need of getMenuItem(item).ingredients) expect(stockOf(state, need.id), need.id).toBe(stock[need.id]);
  });
});

describe('group booking at 10:30', () => {
  it('gives back the servings of members still outside, once', () => {
    const state = gameOn('group_booking');
    const item = groupOfferItem(state)!;
    const before = stockMap(state);
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    // Skip to 10:28: one member comes in at 10:29, the other 11 are still outside at 10:30.
    state.minute = GROUP_UNTIL_MINUTE - 2;
    const events = runOpenDay(state, { play: false, untilMinute: GROUP_UNTIL_MINUTE + 1 });
    expect(state.customers.filter((c) => c.group)).toHaveLength(1);
    expect(notices(events)).toContain(`${GROUP_SIZE - 1} khách đoàn không vào được quán, nguyên liệu trả về kho`);
    for (const need of getMenuItem(item).ingredients) expect(before[need.id]! - stockOf(state, need.id), need.id).toBe(need.qty);
    runOpenDay(state, { play: false, untilMinute: GROUP_UNTIL_MINUTE + 10 });
    expect(notices(state.events).filter((t) => t.includes('khách đoàn không vào được'))).toHaveLength(0);
  });
});

describe('festival stall', () => {
  it('charges its fee to marketing and lifts arrivals 25% for the day', () => {
    const state = gameOn('street_festival_stall');
    const rate = arrivalRate(state);
    const money = state.money;
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    expect(money - state.money).toBe(stallFee(state));
    expect(state.today.marketingCost).toBe(stallFee(state));
    expect(arrivalRate(state)).toBeCloseTo(rate * 1.25, 9);
    expect(state.today.dayEvent!.money).toBe(-stallFee(state));
  });

  it('gives customers 15% less patience', () => {
    const plain = gameOn('street_festival_stall');
    const stall = gameOn('street_festival_stall');
    expect(dispatch(plain, { type: 'answer_event', accept: false })).toBe(true);
    expect(dispatch(stall, { type: 'answer_event', accept: true })).toBe(true);
    expect(eventPatienceMult(plain)).toBe(1);
    expect(eventPatienceMult(stall)).toBe(STALL_PATIENCE_MULT);
    // Over a morning of walk-ins the mean patience is 15% lower (the per-customer roll is the same 0.8-1.2).
    const mean = (s: GameState) => {
      const seen = new Map<number, number>();
      expect(dispatch(s, { type: 'start_day' })).toBe(true);
      runOpenDay(s, { play: false, untilMinute: 12 * 60, onMinute: (m) => m.customers.forEach((c) => seen.set(c.id, c.maxPatience)) });
      const all = [...seen.values()];
      return all.reduce((a, b) => a + b, 0) / all.length;
    };
    const ratio = mean(stall) / mean(plain);
    expect(ratio).toBeGreaterThan(STALL_PATIENCE_MULT - 0.06);
    expect(ratio).toBeLessThan(STALL_PATIENCE_MULT + 0.06);
  });

  it('is refused without the money for the fee', () => {
    const state = gameOn('street_festival_stall');
    state.money = stallFee(state) - 1;
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(false);
    expect(todayPlan(state)!.decision).toBeUndefined();
  });
});

describe('bulk offer', () => {
  it('buys 5 packs of an ingredient the menu uses at 30% off and books the saving', () => {
    const state = gameOn('bulk_offer');
    const id = bulkOfferIngredient(state) as IngredientId;
    const used = state.menu.filter((m) => m.enabled).some((m) => getMenuItem(m.id).ingredients.some((n) => n.id === id));
    expect(used).toBe(true);
    const { full, price } = bulkOfferPrice(state, id);
    expect(price).toBe(Math.round(full * (1 - BULK_DISCOUNT)));
    const stock = stockOf(state, id);
    const money = state.money;
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    expect(stockOf(state, id) - stock).toBe(BULK_PACKS * getIngredient(id).packSize);
    expect(money - state.money).toBe(price);
    expect(state.today.dayEvent!.money).toBe(full - price);
  });

  it('is refused without the money', () => {
    const state = gameOn('bulk_offer');
    const id = bulkOfferIngredient(state)!;
    state.money = bulkOfferPrice(state, id).price - 1;
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(false);
    expect(todayPlan(state)!.decision).toBeUndefined();
  });
});
