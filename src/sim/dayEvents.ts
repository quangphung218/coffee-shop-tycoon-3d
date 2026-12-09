// Pure string formatting with no imports, so the sim stays free of DOM.
import { formatClock, formatMoney } from '../ui/core/format';
import { DIFFICULTIES } from './data/difficulty';
import { getIngredient } from './data/ingredients';
import { getMenuItem } from './data/menu';
import { DAY_EVENTS, isDecisionEvent } from './data/week';
import { recordRevenue } from './economy';
import { consume, ingredientPrice, servingCost, stockOf } from './inventory';
import { itemPrice } from './menuPrice';
import { sellPriceMult } from './policies';
import { addTickets } from './retention';
import type { Customer, DayEventRun, GameState, IngredientId, MenuItemId } from './types';
import { todayPlan } from './week';

/**
 * #133 day events with a hook: three passive ones (power cut, KOL, health
 * inspection) and three the player accepts or declines in preparation
 * (answer_event). Times, the group's item and the offered ingredient come
 * from a hash of the seed and the day, never from `state.rngState`, so a
 * player who never answers plays the same day as before the answer existed.
 */

/** Power cut: the machines stop this long, starting between 13:00 and 15:00 so it ends by 16:00. */
export const POWER_CUT_MINUTES = 60;
export const POWER_CUT_FIRST_START = 13 * 60;
export const POWER_CUT_LAST_START = 15 * 60;
/** Warning this many minutes before the cut. */
export const POWER_CUT_NOTICE = 30;

/** KOL: the first arrival from one of these hours; served within INFLUENCER_SERVE_MINUTES of arriving. */
export const INFLUENCER_HOURS: readonly number[] = [12, 13, 14, 15];
export const INFLUENCER_SERVE_MINUTES = 15;
/** Day-score change for serving the KOL in time (+) or late or not at all (−). */
export const INFLUENCER_STARS = 0.3;

/** Inspection: on the hour, one of these. */
export const INSPECTION_HOURS: readonly number[] = [10, 11, 12, 13, 14, 15, 16, 17];
/** Day-score change per dirty table, at most INSPECTION_STARS_MAX in all. */
export const INSPECTION_STARS_PER_TABLE = 0.1;
export const INSPECTION_STARS_MAX = 0.5;
/** Tem for a shop with no dirty table. */
export const INSPECTION_TICKETS = 2;

/** Group booking: GROUP_SIZE customers order one item, come in from 09:00, the rest of them give up at 10:30. */
export const GROUP_SIZE = 12;
export const GROUP_PREPAID = 0.8;
export const GROUP_FROM_MINUTE = 9 * 60;
export const GROUP_UNTIL_MINUTE = 10 * 60 + 30;

/** Festival stall: fee at normal difficulty (× the difficulty's price multiplier), arrivals and patience for the day. */
export const STALL_FEE = 200_000;
export const STALL_ARRIVAL_MULT = 1.25;
export const STALL_PATIENCE_MULT = 0.85;

/** Bulk offer: packs bought at once, and the discount on them. */
export const BULK_PACKS = 5;
export const BULK_DISCOUNT = 0.3;

const POWER_SALT = 0x2f6b1c43;
const INFLUENCER_SALT = 0x7a3d91e5;
const INSPECTION_SALT = 0x4c1f8b27;
const GROUP_SALT = 0x63e2a9d1;
const BULK_SALT = 0x1d95f04b;

/** A stable 32-bit hash of the seed, the day and a salt (same mix as specialOrders' dayHash, own salts). */
function eventHash(seed: number, day: number, salt: number): number {
  let h = ((seed >>> 0) ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ ((day + salt) >>> 0), 0xc2b2ae35) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h | 1, 0x27d4eb2f) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}

/** Today's event when it is `id`, else null. */
function eventToday(state: GameState, id: string) {
  const plan = todayPlan(state);
  return plan && plan.event === id ? plan : null;
}

function accepted(state: GameState, id: string): boolean {
  return eventToday(state, id)?.decision === 'accepted';
}

/** Today's tally, created on first use. */
function run(state: GameState): DayEventRun {
  return (state.today.dayEvent ??= { money: 0, stars: 0 });
}

/** A number from a save that may be damaged: anything not finite reads as 0. */
function n(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function notify(state: GameState, level: 'info' | 'success' | 'warning' | 'error', text: string): void {
  state.events.push({ type: 'notify', level, text });
}

// ---------------------------------------------------------------------------
// Power cut

/** Minute the power goes off on a power-cut day (POWER_CUT_FIRST_START..POWER_CUT_LAST_START, whole quarter hours). */
export function powerCutStart(seed: number, day: number): number {
  const slots = (POWER_CUT_LAST_START - POWER_CUT_FIRST_START) / 15 + 1;
  return POWER_CUT_FIRST_START + (eventHash(seed, day, POWER_SALT) % slots) * 15;
}

/** True while the machines are off: brewing makes no progress (orders.ts, staff.ts). */
export function isPowerOut(state: GameState): boolean {
  if (!eventToday(state, 'power_cut')) return false;
  const start = powerCutStart(state.seed, state.day);
  return state.minute >= start && state.minute < start + POWER_CUT_MINUTES;
}

// ---------------------------------------------------------------------------
// KOL

/** Hour from which the next arrival is the KOL. */
export function influencerHour(seed: number, day: number): number {
  return INFLUENCER_HOURS[eventHash(seed, day, INFLUENCER_SALT) % INFLUENCER_HOURS.length]!;
}

/**
 * Whether the customer about to come in is today's KOL: the first arrival
 * from influencerHour on a KOL day. Call before the arrival is counted in
 * `today.arrivalsByHour` (like isNextArrivalVip).
 */
export function isNextArrivalInfluencer(state: GameState): boolean {
  const byHour = state.today.arrivalsByHour;
  if (!byHour || !eventToday(state, 'influencer') || state.today.dayEvent?.influencerDone) return false;
  const hour = influencerHour(state.seed, state.day);
  if (state.minute < hour * 60) return false;
  for (let h = hour; h < byHour.length; h++) if ((byHour[h] ?? 0) > 0) return false;
  return true;
}

function settleInfluencer(state: GameState, inTime: boolean): void {
  const r = run(state);
  if (r.influencerDone) return;
  r.influencerDone = true;
  r.stars = n(r.stars) + (inTime ? INFLUENCER_STARS : -INFLUENCER_STARS);
  if (inTime) notify(state, 'success', 'KOL hài lòng: điểm ngày +0,3 sao');
  else notify(state, 'warning', 'KOL phải chờ lâu: điểm ngày -0,3 sao');
}

// ---------------------------------------------------------------------------
// Health inspection

/** Minute of the inspection on an inspection day. */
export function inspectionMinute(seed: number, day: number): number {
  return INSPECTION_HOURS[eventHash(seed, day, INSPECTION_SALT) % INSPECTION_HOURS.length]! * 60;
}

function inspect(state: GameState): void {
  const r = run(state);
  if (r.inspected) return;
  r.inspected = true;
  const dirty = state.tables.filter((t) => t.trash > 0).length;
  if (dirty === 0) {
    r.tickets = n(r.tickets) + INSPECTION_TICKETS;
    addTickets(state, INSPECTION_TICKETS, 'inspection');
    notify(state, 'success', `Kiểm tra vệ sinh: quán sạch, +${INSPECTION_TICKETS} Tem`);
    return;
  }
  const loss = Math.min(INSPECTION_STARS_MAX, Math.round(dirty * INSPECTION_STARS_PER_TABLE * 10) / 10);
  r.stars = n(r.stars) - loss;
  notify(state, 'warning', `Kiểm tra vệ sinh: ${dirty} bàn bẩn, điểm ngày -${String(loss).replace('.', ',')} sao`);
}

// ---------------------------------------------------------------------------
// Group booking

function makeable(state: GameState, id: MenuItemId, servings: number): boolean {
  return getMenuItem(id).ingredients.every((need) => stockOf(state, need.id) >= need.qty * servings);
}

/** Item the group would order today: a drink on the menu, picked by a hash of the seed and the day; null with no drink on. */
export function groupOfferItem(state: GameState): MenuItemId | null {
  const drinks = state.menu.filter((m) => m.enabled && getMenuItem(m.id).category === 'drink').map((m) => m.id);
  if (drinks.length === 0) return null;
  return drinks[eventHash(state.seed, state.day, GROUP_SALT) % drinks.length]!;
}

/** Price the group pays for one serving: the shop's selling price (sellPrice in customers.ts). */
function groupPrice(state: GameState, id: MenuItemId): number {
  return Math.round(itemPrice(state, id) * sellPriceMult(state));
}

/** Prepaid share of the whole group, booked when the player accepts. */
export function groupPrepaid(state: GameState, id: MenuItemId): number {
  return Math.round(GROUP_SIZE * groupPrice(state, id) * GROUP_PREPAID);
}

/** What a group member pays when served: the rest of the price. */
export function groupPayAtServe(state: GameState, id: MenuItemId): number {
  return groupPrice(state, id) - Math.round(groupPrice(state, id) * GROUP_PREPAID);
}

/** Puts one held serving back in stock and off today's ingredient use. */
function releaseServing(state: GameState, id: MenuItemId): void {
  state.today.ingredientsUsed = Math.max(0, n(state.today.ingredientsUsed) - servingCost(state, id));
  for (const need of getMenuItem(id).ingredients) {
    const item = state.inventory.find((i) => i.id === need.id);
    if (item) item.qty += need.qty;
    else state.inventory.push({ id: need.id, qty: need.qty });
  }
}

function acceptGroup(state: GameState): boolean {
  const item = groupOfferItem(state);
  if (!item) {
    notify(state, 'error', 'Chưa bật đồ uống nào để nhận khách đoàn');
    return false;
  }
  if (!makeable(state, item, GROUP_SIZE)) {
    notify(state, 'error', `Không đủ nguyên liệu cho ${GROUP_SIZE} ly ${getMenuItem(item).name}`);
    return false;
  }
  // The group's servings leave the stock now, so walk-ins cannot use them up before 09:00.
  for (let i = 0; i < GROUP_SIZE; i++) consume(state, item);
  const prepaid = groupPrepaid(state, item);
  state.money += prepaid;
  recordRevenue(state, prepaid);
  const r = run(state);
  r.money = n(r.money) + prepaid;
  r.groupItem = item;
  r.groupLeft = GROUP_SIZE;
  r.groupServed = 0;
  notify(state, 'success', `Đã nhận khách đoàn: thu trước ${formatMoney(prepaid)}`);
  return true;
}

/** The booked group's item when one more member may come in now (09:00 to 10:30, members left), else null. */
export function groupMemberDue(state: GameState): MenuItemId | null {
  const r = state.today.dayEvent;
  if (!r?.groupItem || n(r.groupLeft) <= 0 || !accepted(state, 'group_booking')) return null;
  if (state.minute < GROUP_FROM_MINUTE || state.minute >= GROUP_UNTIL_MINUTE) return null;
  return r.groupItem;
}

/** A group member came through the door. */
export function onGroupMemberIn(state: GameState): void {
  const r = run(state);
  r.groupLeft = Math.max(0, n(r.groupLeft) - 1);
}

/** At 10:30 the members who could not get in give up: their servings go back to stock. */
function closeGroupWindow(state: GameState): void {
  const r = state.today.dayEvent;
  if (!r?.groupItem || n(r.groupLeft) <= 0) return;
  const left = n(r.groupLeft);
  for (let i = 0; i < left; i++) releaseServing(state, r.groupItem);
  r.groupLeft = 0;
  notify(state, 'warning', `${left} khách đoàn không vào được quán, nguyên liệu trả về kho`);
}

// ---------------------------------------------------------------------------
// Festival stall

export function stallFee(state: GameState): number {
  return Math.round(STALL_FEE * DIFFICULTIES[state.difficulty].priceMult);
}

function acceptStall(state: GameState): boolean {
  const fee = stallFee(state);
  if (state.money < fee) {
    notify(state, 'error', `Không đủ ${formatMoney(fee)} để đặt quầy lễ hội`);
    return false;
  }
  state.money -= fee;
  state.today.marketingCost += fee;
  const r = run(state);
  r.money = n(r.money) - fee;
  state.events.push({ type: 'spend', kind: 'campaign', label: DAY_EVENTS.street_festival_stall.name, amount: fee, moneyLeft: state.money });
  return true;
}

// ---------------------------------------------------------------------------
// Bulk offer

/** Ingredient offered today: one the enabled menu uses, by a hash of the seed and the day; null with an empty menu. */
export function bulkOfferIngredient(state: GameState): IngredientId | null {
  const ids: IngredientId[] = [];
  for (const m of state.menu) {
    if (!m.enabled) continue;
    for (const need of getMenuItem(m.id).ingredients) if (!ids.includes(need.id)) ids.push(need.id);
  }
  if (ids.length === 0) return null;
  return ids[eventHash(state.seed, state.day, BULK_SALT) % ids.length]!;
}

/** Full and offered price of the BULK_PACKS packs. */
export function bulkOfferPrice(state: GameState, id: IngredientId): { full: number; price: number } {
  const full = ingredientPrice(state, id, BULK_PACKS * getIngredient(id).packSize);
  return { full, price: Math.round(full * (1 - BULK_DISCOUNT)) };
}

function acceptBulk(state: GameState): boolean {
  const id = bulkOfferIngredient(state);
  if (!id) {
    notify(state, 'error', 'Thực đơn chưa có món nào dùng nguyên liệu');
    return false;
  }
  const def = getIngredient(id);
  const { full, price } = bulkOfferPrice(state, id);
  if (state.money < price) {
    notify(state, 'error', `Không đủ tiền mua ${def.name}`);
    return false;
  }
  state.money -= price;
  const qty = BULK_PACKS * def.packSize;
  const item = state.inventory.find((i) => i.id === id);
  if (item) item.qty += qty;
  else state.inventory.push({ id, qty });
  state.events.push({ type: 'spend', kind: 'restock', label: def.name, amount: price, moneyLeft: state.money });
  const r = run(state);
  r.money = n(r.money) + (full - price);
  return true;
}

// ---------------------------------------------------------------------------
// Hooks

/**
 * answer_event: preparation only, on a decision day not answered yet. Accepting
 * applies the event now (and is refused, with a notice, when the money or the
 * stock does not cover it); the answer is final for the day.
 */
export function answerEvent(state: GameState, accept: boolean): boolean {
  if (state.phase !== 'preparation') return false;
  const plan = todayPlan(state);
  if (!plan || !isDecisionEvent(plan.event) || plan.decision) return false;
  if (accept) {
    const ok = plan.event === 'group_booking' ? acceptGroup(state) : plan.event === 'street_festival_stall' ? acceptStall(state) : acceptBulk(state);
    if (!ok) return false;
  }
  plan.decision = accept ? 'accepted' : 'declined';
  return true;
}

/** start_day: a decision left unanswered counts as declined. */
export function startDayEvent(state: GameState): void {
  const plan = todayPlan(state);
  if (plan && isDecisionEvent(plan.event) && !plan.decision) plan.decision = 'declined';
}

/** One open minute: the power-cut notices, the inspection and the end of the group's window. */
export function tickDayEvent(state: GameState): void {
  const plan = todayPlan(state);
  if (!plan) return;
  const m = state.minute;
  switch (plan.event) {
    case 'power_cut': {
      const start = powerCutStart(state.seed, state.day);
      if (m === start - POWER_CUT_NOTICE) notify(state, 'warning', `Sắp cúp điện lúc ${formatClock(start)}, máy pha dừng ${POWER_CUT_MINUTES} phút`);
      else if (m === start) notify(state, 'warning', `Cúp điện: máy pha dừng tới ${formatClock(start + POWER_CUT_MINUTES)}`);
      else if (m === start + POWER_CUT_MINUTES) notify(state, 'success', 'Có điện lại, máy pha chạy tiếp');
      return;
    }
    case 'health_inspection':
      if (m >= inspectionMinute(state.seed, state.day)) inspect(state);
      return;
    case 'group_booking':
      if (m >= GROUP_UNTIL_MINUTE) closeGroupWindow(state);
      return;
    default:
      return;
  }
}

/** Arrivals × for today's accepted festival stall; 1 otherwise. */
export function eventArrivalMult(state: GameState): number {
  return accepted(state, 'street_festival_stall') ? STALL_ARRIVAL_MULT : 1;
}

/** Patience × for today's accepted festival stall; 1 otherwise. */
export function eventPatienceMult(state: GameState): number {
  return accepted(state, 'street_festival_stall') ? STALL_PATIENCE_MULT : 1;
}

/** A customer was served: settles the KOL and counts a group member, whose pay at serve joins the event's money. */
export function onEventServed(state: GameState, customer: Customer): void {
  if (customer.influencer) {
    const waited = customer.arrivedMinute === undefined ? Infinity : state.minute - customer.arrivedMinute;
    settleInfluencer(state, waited <= INFLUENCER_SERVE_MINUTES);
  }
  if (customer.group) {
    const r = run(state);
    r.groupServed = n(r.groupServed) + 1;
  }
}

/** A group member paid the rest of the price (customers.ts). */
export function onGroupPaid(state: GameState, amount: number): void {
  const r = run(state);
  r.money = n(r.money) + amount;
}

/**
 * A customer left angry. The KOL counts as served late. A group member who
 * leaves before ordering gives the held serving back to stock; once the
 * order was taken the serving is spent, like any customer's.
 */
export function onEventLost(state: GameState, customer: Customer, beforeOrder: boolean): void {
  if (customer.influencer) settleInfluencer(state, false);
  const item = state.today.dayEvent?.groupItem;
  if (customer.group && beforeOrder && item) releaseServing(state, item);
}

/** Line of the daily report for a #133 event: id, answer and what it did. */
export function reportEvent(state: GameState) {
  const plan = todayPlan(state);
  if (!plan || DAY_EVENTS[plan.event]?.kind === undefined) return undefined;
  const r = state.today.dayEvent;
  return {
    id: plan.event,
    ...(plan.decision ? { decision: plan.decision } : {}),
    money: Math.round(n(r?.money)),
    stars: Math.round(n(r?.stars) * 10) / 10,
    ...(n(r?.tickets) > 0 ? { tickets: n(r?.tickets) } : {}),
  };
}
