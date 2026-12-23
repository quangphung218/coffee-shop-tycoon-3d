import { describe, expect, it } from 'vitest';
import { arrivalRate, sellPrice, serveCustomer, spawnCustomer } from '../../src/sim/customers';
import { crewSpeedMult } from '../../src/sim/crew';
import { customerMultiplier } from '../../src/sim/marketing';
import { skipBlockedReason, skipWarningMessage } from '../../src/sim/skip';
import { autoAssignRoles } from '../../src/sim/staff';
import {
  BULK_DISCOUNT,
  BULK_MIN_SERVINGS,
  BULK_SHARE,
  GROUP_FROM_MINUTE,
  GROUP_SIZE,
  GROUP_UNTIL_MINUTE,
  INFLUENCER_STARS,
  INSPECTION_TICKETS,
  POWER_CUT_MINUTES,
  POWER_CUT_NOTICE,
  RECENT_DAYS,
  STALL_FEE,
  STALL_FEE_SHARE,
  STALL_MIN_CUPS,
  STALL_SHARE,
  STALL_UNTIL_MINUTE,
  bulkOfferIngredient,
  bulkOfferPrice,
  bulkOfferServings,
  closeDayEvent,
  groupOfferItem,
  groupPrepaid,
  groupRefund,
  groupUnitPrice,
  influencerHour,
  isNextArrivalInfluencer,
  inspectionMinute,
  powerCutStart,
  stallCups,
  stallFee,
  stallOfferItem,
  stallWorker,
  staffOnFloor,
} from '../../src/sim/dayEvents';
import { getIngredient } from '../../src/sim/data/ingredients';
import { getMenuItem } from '../../src/sim/data/menu';
import { DAY_EVENTS, isDecisionEvent } from '../../src/sim/data/week';
import { dispatch } from '../../src/sim/index';
import { ingredientPrice, servingCost as servingCostOf, stockOf } from '../../src/sim/inventory';
import { isNextArrivalVip, isVipDay } from '../../src/sim/specialOrders';
import { dayScore } from '../../src/sim/rating';
import { createNewGame, generateCandidates, withTraits } from '../../src/sim/state';
import type { DayEventId, GameEvent, GameState, IngredientId, Staff, StaffRole } from '../../src/sim/types';
import { todayPlan } from '../../src/sim/week';
import { playDay, runOpenDay } from '../integration/helpers';
import { viText } from '../../src/sim/messageNames';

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

/** Hires the first `n` candidates as baristas and one more as a server. */
function staffUp(state: GameState, baristas: number): void {
  for (let i = 0; i < baristas; i++) expect(dispatch(state, { type: 'hire_staff', candidateId: state.candidates[0]!.id, role: 'barista' })).toBe(true);
  expect(dispatch(state, { type: 'hire_staff', candidateId: state.candidates[0]!.id, role: 'server' })).toBe(true);
}

/**
 * Plays today once accepting and once declining, from the same state, and
 * returns both closed days. `play` false: nobody serves (a shop with no hands).
 */
function bothWays(state: GameState, play = true): { accepted: GameState; declined: GameState } {
  const accepted = structuredClone(state);
  const declined = structuredClone(state);
  expect(dispatch(accepted, { type: 'answer_event', accept: true })).toBe(true);
  expect(dispatch(declined, { type: 'answer_event', accept: false })).toBe(true);
  for (const s of [accepted, declined]) {
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    runOpenDay(s, { play });
    expect(s.phase).toBe('report');
  }
  return { accepted, declined };
}

/** Profit of the accepted day less the declined one, and the report's estimate of it. */
function gain(both: { accepted: GameState; declined: GameState }): { profit: number; estimate: number } {
  return { profit: both.accepted.lastReport!.profit - both.declined.lastReport!.profit, estimate: both.accepted.lastReport!.event!.money };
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
      expect(viText(`data.event.${id}.name`)?.length, id).toBeGreaterThan(0);
      expect(viText(`data.event.${id}.effect`), id).toMatch(/\S/);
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

  it('is the first walk-in from its hour: a group member that hour does not take the turn', () => {
    const state = gameOn('influencer');
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    const hour = influencerHour(state.seed, state.day);
    state.minute = hour * 60 + 1;
    // As if a group member had come in this hour (a group and a KOL never share a day; the rule still reads walk-ins only).
    state.today.arrivalsByHour![hour] = 1;
    state.today.dayEvent = { money: 0, stars: 0, groupInHours: [hour] };
    expect(isNextArrivalInfluencer(state)).toBe(true);
    state.today.arrivalsByHour![hour] = 2;
    expect(isNextArrivalInfluencer(state)).toBe(false);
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

  it('holds 12 servings and takes the whole group price now, below the shop price', () => {
    const state = gameOn('group_booking');
    const item = groupOfferItem(state)!;
    const before = stockMap(state);
    const money = state.money;
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    const prepaid = groupPrepaid(state, item);
    expect(prepaid).toBe(GROUP_SIZE * groupUnitPrice(state, item));
    expect(groupUnitPrice(state, item)).toBeLessThan(getMenuItem(item).price);
    expect(state.money - money).toBe(prepaid);
    expect(state.today.revenue).toBe(prepaid);
    for (const need of getMenuItem(item).ingredients) expect(before[need.id]! - stockOf(state, need.id), need.id).toBe(need.qty * GROUP_SIZE);
    expect(state.today.dayEvent).toMatchObject({ groupItem: item, groupLeft: GROUP_SIZE, groupHeld: GROUP_SIZE, groupUnit: groupUnitPrice(state, item) });
  });

  it('brings the group in during its window ordering the item; served members pay nothing more and get no refund', () => {
    const state = gameOn('group_booking');
    staffUp(state, 2);
    const item = groupOfferItem(state)!;
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    const seen = new Map<number, number>();
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    const events = runOpenDay(state, {
      onMinute: (s) => {
        for (const c of s.customers) if (c.group && !seen.has(c.id)) seen.set(c.id, c.arrivedMinute!);
      },
    });
    const minutes = [...seen.values()];
    expect(minutes).toHaveLength(GROUP_SIZE);
    expect(Math.min(...minutes)).toBeGreaterThanOrEqual(GROUP_FROM_MINUTE);
    expect(Math.max(...minutes)).toBeLessThan(GROUP_UNTIL_MINUTE);
    const r = state.today.dayEvent!;
    expect(r.groupServed).toBe(GROUP_SIZE);
    expect(r.groupFailed ?? 0).toBe(0);
    expect(events.some((e) => e.type === 'cash' && e.amount === 0)).toBe(false);
    expect(state.customers.filter((c) => c.group).every((c) => c.order === item)).toBe(true);
  });

  it('pays off in a shop with the hands for it, and loses in one without (report estimate of the same sign)', () => {
    const staffed = gameOn('group_booking');
    staffUp(staffed, 2);
    const win = gain(bothWays(staffed));
    expect(win.profit).toBeGreaterThan(0);
    expect(win.estimate).toBeGreaterThan(0);

    // Nobody serves: every member is refunded with the penalty.
    const alone = gameOn('group_booking');
    const item = groupOfferItem(alone)!;
    const loss = gain(bothWays(alone, false));
    expect(loss.profit).toBe(GROUP_SIZE * (groupUnitPrice(alone, item) - groupRefund(groupUnitPrice(alone, item))));
    expect(loss.estimate).toBe(loss.profit);
  });

  it('refunds with the penalty and gives back the servings of members who never got in or left before ordering', () => {
    const state = gameOn('group_booking');
    const item = groupOfferItem(state)!;
    const before = stockMap(state);
    const money = state.money;
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    const unit = state.today.dayEvent!.groupUnit!;
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    // Nobody serves: members queue (6 at most in line), then leave before ordering; the rest give up at the window's end.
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
    const r = state.today.dayEvent!;
    expect(r).toMatchObject({ groupLeft: 0, groupHeld: 0, groupFailed: GROUP_SIZE });
    expect(state.money - money).toBe(GROUP_SIZE * (unit - groupRefund(unit)));
    expect(state.today.revenue).toBe(GROUP_SIZE * (unit - groupRefund(unit)));
  });

  it('refunds a member who leaves after ordering but keeps the serving spent', () => {
    const state = gameOn('group_booking');
    const item = groupOfferItem(state)!;
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    const unit = state.today.dayEvent!.groupUnit!;
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    runOpenDay(state, { play: false, untilMinute: GROUP_FROM_MINUTE + 1 });
    const member = state.customers.find((c) => c.group && c.state === 'queueing')!;
    expect(dispatch(state, { type: 'take_order', customerId: member.id })).toBe(true);
    runOpenDay(state, { play: false, untilMinute: state.minute + 3 });
    expect(state.orders.some((o) => o.customerId === member.id && o.itemId === item)).toBe(true);
    const money = state.money;
    const held = state.today.dayEvent!.groupHeld!;
    const failed = state.today.dayEvent!.groupFailed ?? 0;
    const stock = stockMap(state);
    // Run out the member's patience before anyone brews.
    member.patience = 0;
    runOpenDay(state, { play: false, untilMinute: state.minute + 1 });
    expect(state.customers.find((c) => c.id === member.id)!.state).toBe('angry_leave');
    expect(state.today.dayEvent!.groupFailed).toBe(failed + 1);
    expect(state.today.dayEvent!.groupHeld).toBe(held);
    for (const need of getMenuItem(item).ingredients) expect(stockOf(state, need.id), need.id).toBeLessThanOrEqual(stock[need.id]!);
    expect(money - state.money).toBeGreaterThanOrEqual(groupRefund(unit));
  });
});

/** Hires the first candidates in these roles, in order: the last one is the newest hire, who works the stall. */
function hire(state: GameState, roles: readonly StaffRole[]): void {
  for (const role of roles) expect(dispatch(state, { type: 'hire_staff', candidateId: state.candidates[0]!.id, role })).toBe(true);
}

describe('festival stall worker is away from every role in the shop', () => {
  it('lets the baristas carry when the only server is at the stall: the shop still serves with no player (play: false)', () => {
    const state = gameOn('street_festival_stall');
    state.autoAssign = false;
    hire(state, ['barista', 'barista', 'server']);
    const { accepted, declined } = bothWays(state, false);
    expect(declined.lastReport!.customersServed).toBeGreaterThan(0);
    // Old code: the server at the stall still counted, so no barista carried: 0 served.
    expect(accepted.lastReport!.customersServed).toBeGreaterThan(declined.lastReport!.customersServed / 2);
  });

  it('takes the marketer at the stall out of the arrival bonus', () => {
    const state = gameOn('street_festival_stall');
    state.autoAssign = false;
    hire(state, ['barista', 'marketer']);
    const before = customerMultiplier(state);
    expect(before).toBeGreaterThan(1);
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    expect(customerMultiplier(state)).toBe(1);
  });

  it('lets the barista left in the shop work at full speed, and marks no shared machine on the one at the stall', () => {
    const state = gameOn('street_festival_stall');
    state.autoAssign = false;
    hire(state, ['barista', 'barista']);
    // The newest hire works the stall; make it the faster one, so the other shares its machines on a plain day.
    const [stays, leaves] = state.staff as [Staff, Staff];
    stays.speed = 0.8;
    leaves.speed = 1.3;
    expect([stays, leaves].map((m) => crewSpeedMult(state, m))).toEqual([0.5, 1]);
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    expect([stays, leaves].map((m) => crewSpeedMult(state, m))).toEqual([1, 1]);
    // Also when the slower one is away.
    leaves.speed = 0.5;
    expect([stays, leaves].map((m) => crewSpeedMult(state, m))).toEqual([1, 1]);
  });

  it('blocks the skip when the only cleaner is at the stall', () => {
    const state = gameOn('street_festival_stall');
    state.autoAssign = false;
    hire(state, ['barista', 'server', 'cleaner']);
    const declined = structuredClone(state);
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    expect(dispatch(declined, { type: 'answer_event', accept: false })).toBe(true);
    for (const s of [state, declined]) expect(dispatch(s, { type: 'start_day' })).toBe(true);
    expect(skipBlockedReason(declined)).toBeNull();
    expect(skipBlockedReason(state)).toMatch(/^Thiếu Dọn dẹp/);
  });

  it('reminds to hire a second Barista when one of two Baristas is at the stall', () => {
    const state = gameOn('street_festival_stall');
    state.autoAssign = false;
    // The newest hire works the stall: the second Barista.
    state.candidates = withTraits(state.seed, generateCandidates(state, state.nextId, 4, 1));
    state.nextId += 4;
    hire(state, ['barista', 'server', 'cleaner', 'barista']);
    const declined = structuredClone(state);
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    expect(dispatch(declined, { type: 'answer_event', accept: false })).toBe(true);
    for (const s of [state, declined]) expect(dispatch(s, { type: 'start_day' })).toBe(true);
    expect(skipBlockedReason(state)).toBeNull();
    expect(skipWarningMessage(declined)).toBeNull();
    expect(skipWarningMessage(state)?.key).toBe('skip.oneBarista');
  });

  it('with auto-assign on, hands the roles out again among the staff left in the shop', () => {
    const state = gameOn('street_festival_stall');
    state.autoAssign = true;
    hire(state, ['barista', 'server']);
    const worker = stallWorker(state)!;
    const other = state.staff.find((m) => m.id !== worker.id)!;
    // Yesterday's roles: the stall worker made the drinks, the other one served.
    worker.role = 'barista';
    other.role = 'server';
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    // What auto-assign gives a team without the stall worker.
    const team = structuredClone(state);
    team.staff = team.staff.filter((m) => m.id !== worker.id);
    autoAssignRoles(team);
    expect(staffOnFloor(state).map((m) => [m.id, m.role])).toEqual(team.staff.map((m) => [m.id, m.role]));
    // One person left in the shop makes the drinks.
    expect(other.role).toBe('barista');
  });

  it('is everyone on a day with no stall', () => {
    const state = gameOn('bulk_offer');
    hire(state, ['barista', 'server']);
    expect(staffOnFloor(state)).toEqual(state.staff);
  });
});

describe('group booking estimate: walk-ins pushed out', () => {
  it('counts walk-ins lost beyond the usual share, a share of each member served and of the walk-ins turned away at the full door, at the walk-in margin', () => {
    const state = gameOn('group_booking');
    // One server, a busy morning: the door fills and a walk-in leaves angry while the group is around (seed 42).
    hire(state, ['server']);
    state.rating = 4;
    state.history = Array.from({ length: 3 }, () => ({ customersArrived: 100, customersLost: 10, sold: {} })) as unknown as GameState['history'];
    const { accepted } = bothWays(state);
    const r = accepted.today.dayEvent!;
    expect(r.walkInArrived).toBeGreaterThan(0);
    expect(r.walkInTurnedAway).toBeGreaterThan(0);
    expect(r.groupServed).toBeGreaterThan(0);
    expect(r.walkInLost).toBeGreaterThan(0);
    // The estimate from the recorded counts, with the recent lost share (10%).
    const t = accepted.today;
    const priceMult = 1;
    const paid = GROUP_SIZE * r.groupUnit! - (r.groupFailed ?? 0) * groupRefund(r.groupUnit!);
    const groupCost = (r.groupHeld ?? 0) * servingCostOf(accepted, r.groupItem!) * priceMult;
    const walkIns = t.customersServed - (r.groupServed ?? 0);
    const margin = Math.max(0, (t.revenue - paid - (Math.round(t.ingredientsUsed! * priceMult) - groupCost)) / walkIns);
    // #153 review 🟠2: a member served pushes out about a quarter of a walk-in; under half the walk-ins turned away are lost sales.
    const pushedOut = Math.max(0, (r.walkInLost ?? 0) - r.walkInArrived! * 0.1) + (r.groupServed ?? 0) * 0.27 + r.walkInTurnedAway! * 0.45;
    expect(margin).toBeGreaterThan(0);
    expect(accepted.lastReport!.event!.money).toBe(Math.round(paid - groupCost - pushedOut * margin));
  });
});

describe('group booking pay', () => {
  it('takes nothing more from a served member, at the counter or at a table', () => {
    const state = gameOn('group_booking');
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    const item = state.today.dayEvent!.groupItem!;
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    state.minute = GROUP_FROM_MINUTE;
    // Only the two members below: no one else comes in, gives up or is refunded meanwhile.
    state.today.dayEvent!.groupLeft = 0;
    for (let i = 0; i < 2; i++) {
      const member = spawnCustomer(state, item)!;
      delete member.extraItem;
      const money = state.money;
      const revenue = state.today.revenue;
      serveCustomer(state, member, item);
      // A seated member would pay at the table when done: nobody else is served (play: false), so the tables stay empty.
      runOpenDay(state, { play: false, untilMinute: state.minute + 90 });
      expect(state.customers.some((c) => c.id === member.id && c.state !== 'leaving' && c.state !== 'angry_leave')).toBe(false);
      expect(state.money).toBe(money);
      expect(state.today.revenue).toBe(revenue);
      expect(state.tables.reduce((s, t) => s + t.cash, 0)).toBe(0);
    }
    expect(state.today.dayEvent!.groupServed).toBe(2);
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

describe('group booking at the end of its window', () => {
  it('refunds and gives back the servings of members still outside, once', () => {
    const state = gameOn('group_booking');
    const item = groupOfferItem(state)!;
    const before = stockMap(state);
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    const unit = state.today.dayEvent!.groupUnit!;
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    // Skip to 2 minutes before the end: one member comes in, the other 11 are still outside when it ends.
    state.minute = GROUP_UNTIL_MINUTE - 2;
    const money = state.money;
    const events = runOpenDay(state, { play: false, untilMinute: GROUP_UNTIL_MINUTE + 1 });
    expect(state.customers.filter((c) => c.group)).toHaveLength(1);
    expect(notices(events).some((t) => t.startsWith(`${GROUP_SIZE - 1} khách đoàn không vào được quán`))).toBe(true);
    for (const need of getMenuItem(item).ingredients) expect(before[need.id]! - stockOf(state, need.id), need.id).toBe(need.qty);
    expect(money - state.money).toBeGreaterThanOrEqual((GROUP_SIZE - 1) * groupRefund(unit));
    runOpenDay(state, { play: false, untilMinute: GROUP_UNTIL_MINUTE + 10 });
    expect(notices(state.events).filter((t) => t.includes('khách đoàn không vào được'))).toHaveLength(0);
    expect(state.today.dayEvent!.groupFailed).toBeGreaterThanOrEqual(GROUP_SIZE - 1);
  });
});

describe('group booking and the VIP', () => {
  it('lets the first walk-in from 10:00 be the VIP even after a group member came in that hour', () => {
    let day = 3;
    while (!isVipDay(42, day)) day++;
    const state = gameOn('group_booking');
    // A VIP day in the week's first day slot (DayPlan.day is the week day).
    state.day = day;
    state.week!.startedDay = day;
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    const item = state.today.dayEvent!.groupItem!;
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    state.minute = 10 * 60 + 5;
    expect(isNextArrivalVip(state)).toBe(true);
    const member = spawnCustomer(state, item)!;
    expect(member.group).toBe(true);
    expect(member.vip).toBeUndefined();
    expect(isNextArrivalVip(state)).toBe(true);
    const walkIn = spawnCustomer(state)!;
    expect(walkIn.vip).toBe(true);
    expect(isNextArrivalVip(state)).toBe(false);
  });
});

describe('festival stall', () => {
  it('charges a share of the recent takings, at least the floor, to marketing; arrivals and prices stay', () => {
    const state = gameOn('street_festival_stall');
    staffUp(state, 1);
    expect(stallFee(state)).toBe(STALL_FEE);
    const day = { ...state.today, revenue: 4_000_000 };
    state.history = Array.from({ length: RECENT_DAYS + 2 }, (_, i) => ({ ...day, day: i + 1, revenue: i < 2 ? 100 : 4_000_000 }));
    expect(stallFee(state)).toBe(Math.round(4_000_000 * STALL_FEE_SHARE));
    const rate = arrivalRate(state);
    const price = sellPrice(state, 'espresso');
    const money = state.money;
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    expect(money - state.money).toBe(stallFee(state));
    expect(state.today.marketingCost).toBe(stallFee(state));
    expect(arrivalRate(state)).toBe(rate);
    expect(sellPrice(state, 'espresso')).toBe(price);
  });

  it('sells about STALL_SHARE of the recent servings of one drink from stock, with the newest hire away from the shop all day', () => {
    const state = gameOn('street_festival_stall');
    for (const item of state.inventory) item.qty = 100_000;
    staffUp(state, 2);
    expect(stallCups(state)).toBe(STALL_MIN_CUPS);
    state.history = Array.from({ length: RECENT_DAYS }, (_, i) => ({ ...state.today, day: i + 1, sold: { espresso: 200 } }));
    expect(stallCups(state)).toBe(Math.round(200 * STALL_SHARE));
    const item = stallOfferItem(state)!;
    const worker = stallWorker(state)!;
    expect(worker.id).toBe(state.staff.at(-1)!.id);
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    const stock = stockMap(state);
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    let worked = false;
    runOpenDay(state, { onMinute: (s) => (worked ||= s.staff.find((m) => m.id === worker.id)?.task != null) });
    expect(worked).toBe(false);
    const r = state.today.dayEvent!;
    expect(r.stallSold).toBe(stallCups(state));
    expect(r.stallStaffId).toBe(worker.id);
    for (const need of getMenuItem(item).ingredients) expect(stock[need.id]! - stockOf(state, need.id), need.id).toBeGreaterThanOrEqual(need.qty * r.stallSold!);
  });

  it('stops selling when the drink runs out, and when its worker is let go', () => {
    const short = gameOn('street_festival_stall');
    staffUp(short, 1);
    const item = stallOfferItem(short)!;
    expect(dispatch(short, { type: 'answer_event', accept: true })).toBe(true);
    const need = getMenuItem(item).ingredients[0]!;
    short.inventory.find((i) => i.id === need.id)!.qty = need.qty * 3;
    expect(dispatch(short, { type: 'start_day' })).toBe(true);
    const events = runOpenDay(short, { play: false, untilMinute: STALL_UNTIL_MINUTE });
    expect(short.today.dayEvent!.stallSold).toBeLessThanOrEqual(3);
    expect(notices(events).filter((t) => t.startsWith('Quầy lễ hội hết'))).toHaveLength(1);

    const fired = gameOn('street_festival_stall');
    staffUp(fired, 1);
    expect(dispatch(fired, { type: 'answer_event', accept: true })).toBe(true);
    expect(dispatch(fired, { type: 'start_day' })).toBe(true);
    runOpenDay(fired, { play: false, untilMinute: 9 * 60 });
    const sold = fired.today.dayEvent!.stallSold!;
    expect(sold).toBeGreaterThan(0);
    expect(dispatch(fired, { type: 'fire_staff', staffId: fired.today.dayEvent!.stallStaffId! })).toBe(true);
    runOpenDay(fired, { play: false, untilMinute: 12 * 60 });
    expect(fired.today.dayEvent!.stallSold).toBe(sold);
  });

  it('pays off in a shop with a spare hand, and loses in one that needs every hand (report estimate of the same sign)', () => {
    const spare = gameOn('street_festival_stall');
    for (const item of spare.inventory) item.qty = 100_000;
    staffUp(spare, 2);
    const win = gain(bothWays(spare));
    expect(win.profit).toBeGreaterThan(0);
    expect(win.estimate).toBeGreaterThan(0);

    // One barista and the owner who does not serve: the stall takes the only hand.
    const alone = gameOn('street_festival_stall');
    expect(dispatch(alone, { type: 'hire_staff', candidateId: alone.candidates[0]!.id, role: 'barista' })).toBe(true);
    alone.history = Array.from({ length: RECENT_DAYS }, (_, i) => ({ ...alone.today, day: i + 1, revenue: 3_000_000, customersServed: 120, sold: { espresso: 120 } }));
    const loss = gain(bothWays(alone, false));
    expect(loss.profit).toBeLessThan(0);
    expect(loss.estimate).toBeLessThan(0);
  });

  it('is refused without the money for the fee, without a drink on, and without staff', () => {
    const poor = gameOn('street_festival_stall');
    staffUp(poor, 1);
    poor.money = stallFee(poor) - 1;
    expect(dispatch(poor, { type: 'answer_event', accept: true })).toBe(false);
    expect(todayPlan(poor)!.decision).toBeUndefined();
    const nobody = gameOn('street_festival_stall');
    expect(stallWorker(nobody)).toBeNull();
    expect(dispatch(nobody, { type: 'answer_event', accept: true })).toBe(false);
    expect(notices(nobody.events)).toContain('Cần một nhân viên đứng quầy lễ hội');
  });
});

describe('bulk offer', () => {
  it('sizes the lot by the servings the shop sold lately, at least BULK_MIN_SERVINGS', () => {
    const state = gameOn('bulk_offer');
    expect(bulkOfferServings(state)).toBe(BULK_MIN_SERVINGS);
    state.history = Array.from({ length: RECENT_DAYS + 3 }, (_, i) => ({ ...state.today, day: i + 1, sold: { espresso: i < 3 ? 1 : 300, latte: i < 3 ? 1 : 100 } }));
    expect(bulkOfferServings(state)).toBe(Math.round(400 * BULK_SHARE));
  });

  it('offers a lot for bulkOfferServings servings of an ingredient the menu uses, in whole packs, at the discount', () => {
    const state = gameOn('bulk_offer');
    const id = bulkOfferIngredient(state) as IngredientId;
    const perServing = Math.max(...state.menu.filter((m) => m.enabled).flatMap((m) => getMenuItem(m.id).ingredients.filter((n) => n.id === id).map((n) => n.qty)));
    expect(perServing).toBeGreaterThan(0);
    const { qty, full, price } = bulkOfferPrice(state, id);
    const pack = getIngredient(id).packSize;
    expect(qty % pack).toBe(0);
    expect(qty).toBeGreaterThanOrEqual(bulkOfferServings(state) * perServing);
    expect(qty - pack).toBeLessThan(bulkOfferServings(state) * perServing);
    expect(full).toBe(ingredientPrice(state, id, qty));
    expect(price).toBe(Math.round(full * (1 - BULK_DISCOUNT)));
    const stock = stockOf(state, id);
    const money = state.money;
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    expect(stockOf(state, id) - stock).toBe(qty);
    expect(money - state.money).toBe(price);
    expect(state.today.dayEvent).toMatchObject({ bulkItem: id, bulkQty: qty, bulkLeft: qty, bulkPaid: price });
  });

  it('uses the lot first and throws away what is left at closing; the day pays the lot price, not the market price', () => {
    const state = gameOn('bulk_offer');
    staffUp(state, 1);
    const id = bulkOfferIngredient(state)!;
    const { qty, price } = bulkOfferPrice(state, id);
    const both = bothWays(state);
    expect(both.accepted.today.dayEvent!.bulkLeft).toBe(0);
    // Stock at closing: the declined day's, plus the part of the lot used (it spared the old stock), never the leftover.
    const spared = stockOf(both.accepted, id) - stockOf(both.declined, id);
    expect(spared).toBeGreaterThanOrEqual(0);
    expect(spared).toBeLessThanOrEqual(qty);
    const market = ingredientPrice(both.accepted, id, spared);
    expect(both.accepted.lastReport!.ingredientCost - both.declined.lastReport!.ingredientCost).toBeCloseTo(price - market, -2);
    expect(both.accepted.lastReport!.event!.money).toBeCloseTo(market - price, -2);
  });

  it('pays off when the shop uses most of the lot, and loses when it sells little (report estimate of the same sign)', () => {
    // Seed 10 offers cups on day 1: every drink uses one.
    const busy = gameOn('bulk_offer', 10);
    expect(bulkOfferIngredient(busy)).toBe('cup');
    staffUp(busy, 2);
    const id = bulkOfferIngredient(busy)!;
    const win = gain(bothWays(busy));
    expect(win.profit).toBeGreaterThan(0);
    expect(win.estimate).toBeGreaterThan(0);

    const idle = gameOn('bulk_offer', 10);
    expect(bulkOfferIngredient(idle)).toBe(id);
    const idleDays = bothWays(idle, false);
    const loss = gain(idleDays);
    expect(loss.profit).toBe(-bulkOfferPrice(idle, id).price);
    expect(loss.estimate).toBe(loss.profit);
    // The whole lot is left over: all of it goes to the day's waste, at the price paid.
    expect((idleDays.accepted.today.wasteCost ?? 0) - (idleDays.declined.today.wasteCost ?? 0)).toBe(bulkOfferPrice(idle, id).price);
  });

  it('settles the lot once: a second closeDayEvent changes nothing', () => {
    const state = gameOn('bulk_offer');
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    runOpenDay(state, { play: false, untilMinute: 12 * 60 });
    closeDayEvent(state);
    const once = { used: state.today.ingredientsUsed, money: state.today.dayEvent!.money, stock: stockMap(state) };
    closeDayEvent(state);
    expect({ used: state.today.ingredientsUsed, money: state.today.dayEvent!.money, stock: stockMap(state) }).toEqual(once);
  });

  it('is refused without the money', () => {
    const state = gameOn('bulk_offer');
    const id = bulkOfferIngredient(state)!;
    state.money = bulkOfferPrice(state, id).price - 1;
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(false);
    expect(todayPlan(state)!.decision).toBeUndefined();
  });
});

describe('event_answered', () => {
  it('reports each answer, and a decision left unanswered at opening as missed', () => {
    const accepted = gameOn('bulk_offer');
    expect(dispatch(accepted, { type: 'answer_event', accept: true })).toBe(true);
    expect(accepted.events).toContainEqual({ type: 'event_answered', answer: 'accepted' });
    const declined = gameOn('bulk_offer');
    expect(dispatch(declined, { type: 'answer_event', accept: false })).toBe(true);
    expect(declined.events).toContainEqual({ type: 'event_answered', answer: 'declined' });
    const missed = gameOn('bulk_offer');
    expect(dispatch(missed, { type: 'start_day' })).toBe(true);
    expect(missed.events).toContainEqual({ type: 'event_answered', answer: 'missed' });
    // Answered, or not a decision day: opening says nothing.
    expect(dispatch(declined, { type: 'start_day' })).toBe(true);
    expect(declined.events.filter((e) => e.type === 'event_answered')).toHaveLength(1);
    const passive = gameOn('power_cut');
    expect(dispatch(passive, { type: 'start_day' })).toBe(true);
    expect(passive.events.some((e) => e.type === 'event_answered')).toBe(false);
  });
});
