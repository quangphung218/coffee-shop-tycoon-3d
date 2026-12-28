// Pure string formatting with no imports, so the sim stays free of DOM.
import { DIFFICULTIES } from './data/difficulty';
import { getIngredient } from './data/ingredients';
import { getMenuItem } from './data/menu';
import { DAY_EVENTS, isDecisionEvent } from './data/week';
import { hourOf, ingredientCostUsed, recordRevenue } from './economy';
import { consume, effectiveUnitPrice, ingredientPrice, servingCost, stockOf } from './inventory';
import { itemPrice } from './menuPrice';
import { sellPriceMult } from './policies';
import { addTickets } from './retention';
import { viName } from './messageNames';
import { msg, notify } from './notify';
import { autoAssignRoles } from './staff';
import type { Customer, DayEventRun, GameState, IngredientId, MenuItemId, Staff, StaffRole } from './types';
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

/** Days of history the stall fee and the event estimates learn from. */
export const RECENT_DAYS = 7;

/**
 * Group booking: GROUP_SIZE customers prepay one item at GROUP_PRICE_MULT of
 * the price and come in one a minute from GROUP_FROM_MINUTE while the line has
 * room. Those not in by GROUP_UNTIL_MINUTE, or who leave angry, get back what
 * they paid × GROUP_REFUND_MULT (the refund and a penalty).
 */
export const GROUP_SIZE = 12;
export const GROUP_PRICE_MULT = 0.8;
export const GROUP_REFUND_MULT = 1.5;
export const GROUP_FROM_MINUTE = 9 * 60;
export const GROUP_UNTIL_MINUTE = 9 * 60 + 45;
/**
 * The group estimate's walk-ins pushed out (#153 review 🟠2), fitted to
 * `npm run probe:events` (docs/reports/day-events-choice.md): each member
 * served takes about GROUP_MEMBER_PUSH of a walk-in's place, and about
 * GROUP_TURNED_LOST of the walk-ins turned away at the full door is a lost
 * sale (the others come back later, or the busy shop would not have served
 * them anyway). Counting every turned-away walk-in as lost read about 3 times
 * the real loss in 4-staff shops.
 */
export const GROUP_MEMBER_PUSH = 0.27;
export const GROUP_TURNED_LOST = 0.45;

/**
 * Festival stall: one staff member works the stall all day, away from the
 * shop, and it sells STALL_SHARE of the servings the shop sold a day lately
 * (at least STALL_MIN_CUPS) of one drink, from the shop's stock, spread over
 * STALL_FROM_MINUTE..STALL_UNTIL_MINUTE. The fee is STALL_FEE_SHARE of the
 * average takings of the last RECENT_DAYS days, at least STALL_FEE at normal
 * difficulty (× the difficulty's price multiplier).
 */
export const STALL_FEE = 200_000;
export const STALL_FEE_SHARE = 0.06;
export const STALL_SHARE = 0.3;
export const STALL_MIN_CUPS = 20;
export const STALL_FROM_MINUTE = 7 * 60;
export const STALL_UNTIL_MINUTE = 20 * 60;
/** Days the stall's estimate compares the shop's gross profit with: few, so a growing shop is not measured against last week. */
export const STALL_BASE_DAYS = 3;

/**
 * Bulk offer: a lot at BULK_DISCOUNT off, used before the rest of the stock;
 * what is left at closing is thrown away. It holds BULK_SHARE of the servings
 * the shop sold a day lately (at least BULK_MIN_SERVINGS), each at the most any
 * enabled item takes of the ingredient: an ingredient few items use is a bad buy.
 */
export const BULK_SHARE = 0.5;
export const BULK_MIN_SERVINGS = 30;
export const BULK_DISCOUNT = 0.4;

const POWER_SALT = 0x2f6b1c43;
const INFLUENCER_SALT = 0x7a3d91e5;
const INSPECTION_SALT = 0x4c1f8b27;
const GROUP_SALT = 0x63e2a9d1;
const BULK_SALT = 0x1d95f04b;
const STALL_SALT = 0x5b8e2c17;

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
  for (let h = hour; h < byHour.length; h++) if (walkInArrivalsInHour(state, h) > 0) return false;
  return true;
}

function settleInfluencer(state: GameState, inTime: boolean): void {
  const r = run(state);
  if (r.influencerDone) return;
  r.influencerDone = true;
  r.stars = n(r.stars) + (inTime ? INFLUENCER_STARS : -INFLUENCER_STARS);
  if (inTime) notify(state, 'success', msg('event.kolHappy', { stars: INFLUENCER_STARS }));
  else notify(state, 'warning', msg('event.kolWaited', { stars: INFLUENCER_STARS }));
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
    notify(state, 'success', msg('event.inspectionClean', { tickets: INSPECTION_TICKETS }));
    return;
  }
  const loss = Math.min(INSPECTION_STARS_MAX, Math.round(dirty * INSPECTION_STARS_PER_TABLE * 10) / 10);
  r.stars = n(r.stars) - loss;
  notify(state, 'warning', msg('event.inspectionDirty', { dirty, stars: loss }));
}

// ---------------------------------------------------------------------------
// Recent days

/** The last `days` closed days, oldest first. */
function recentDays(state: GameState, days: number) {
  return state.history.slice(-days);
}

/** Share of arrivals that left angry over the recent days; 0 with no day to learn from. */
function recentLostShare(state: GameState): number {
  let arrived = 0;
  let lost = 0;
  for (const d of recentDays(state, RECENT_DAYS)) {
    arrived += n(d.customersArrived);
    lost += n(d.customersLost);
  }
  return arrived > 0 ? Math.min(1, lost / arrived) : 0;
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

/** What one member prepays: the shop's selling price (sellPrice in customers.ts) at the group discount. */
export function groupUnitPrice(state: GameState, id: MenuItemId): number {
  return Math.round(itemPrice(state, id) * sellPriceMult(state) * GROUP_PRICE_MULT);
}

/** What the whole group prepays when the player accepts. */
export function groupPrepaid(state: GameState, id: MenuItemId): number {
  return GROUP_SIZE * groupUnitPrice(state, id);
}

/** Refund and penalty for one member the shop fails. */
export function groupRefund(unit: number): number {
  return Math.round(unit * GROUP_REFUND_MULT);
}

/** Puts one held serving back in stock and off today's ingredient use. */
function releaseServing(state: GameState, id: MenuItemId): void {
  state.today.ingredientsUsed = Math.max(0, n(state.today.ingredientsUsed) - servingCost(state, id));
  for (const need of getMenuItem(id).ingredients) {
    const item = state.inventory.find((i) => i.id === need.id);
    if (item) item.qty += need.qty;
    else state.inventory.push({ id: need.id, qty: need.qty });
  }
  const r = run(state);
  r.groupHeld = Math.max(0, n(r.groupHeld) - 1);
}

/** Pays one failed member back, with the penalty, out of today's takings. */
function refundMember(state: GameState): void {
  const r = run(state);
  const refund = groupRefund(n(r.groupUnit));
  state.money -= refund;
  recordRevenue(state, -refund);
  r.groupFailed = n(r.groupFailed) + 1;
}

function acceptGroup(state: GameState): boolean {
  const item = groupOfferItem(state);
  if (!item) {
    notify(state, 'error', msg('event.groupNoDrink'));
    return false;
  }
  if (!makeable(state, item, GROUP_SIZE)) {
    notify(state, 'error', msg('event.groupNoStock', { cups: GROUP_SIZE, item }));
    return false;
  }
  // The group's servings leave the stock now, so walk-ins cannot use them up before 09:00.
  for (let i = 0; i < GROUP_SIZE; i++) consume(state, item);
  const unit = groupUnitPrice(state, item);
  const prepaid = GROUP_SIZE * unit;
  state.money += prepaid;
  recordRevenue(state, prepaid);
  const r = run(state);
  r.groupItem = item;
  r.groupUnit = unit;
  r.groupLeft = GROUP_SIZE;
  r.groupHeld = GROUP_SIZE;
  r.groupServed = 0;
  notify(state, 'success', msg('event.groupAccepted', { prepaid }));
  return true;
}

/** The booked group's item when one more member may come in now (in the window, members left), else null. */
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
  (r.groupInHours ??= []).push(hourOf(state.minute));
}

/**
 * Arrivals in `hour` other than today's group members: "first arrival from
 * an hour" (VIP, KOL) reads this, so a booked group never takes their turn.
 */
export function walkInArrivalsInHour(state: GameState, hour: number): number {
  const all = state.today.arrivalsByHour?.[hour] ?? 0;
  const group = state.today.dayEvent?.groupInHours?.filter((h) => h === hour).length ?? 0;
  return Math.max(0, all - group);
}

/** True while an accepted group is still due or in the shop: walk-ins then count toward what the group cost. */
function groupAround(state: GameState): boolean {
  if (!accepted(state, 'group_booking') || !state.today.dayEvent?.groupItem) return false;
  return groupMemberDue(state) !== null || state.customers.some((c) => c.group);
}

/** A walk-in came through the door (customers.ts). */
export function onWalkInArrived(state: GameState): void {
  if (!groupAround(state)) return;
  const r = run(state);
  r.walkInArrived = n(r.walkInArrived) + 1;
}

/** `turned` walk-ins (a fraction of one, often) found the door full this minute (customers.ts). */
export function onWalkInsTurnedAway(state: GameState, turned: number): void {
  if (turned <= 0 || !groupAround(state)) return;
  const r = run(state);
  r.walkInTurnedAway = n(r.walkInTurnedAway) + turned;
}

/** At the end of the window the members who could not get in give up: servings back to stock, money back with the penalty. */
function closeGroupWindow(state: GameState): void {
  const r = state.today.dayEvent;
  if (!r?.groupItem || n(r.groupLeft) <= 0) return;
  const left = n(r.groupLeft);
  for (let i = 0; i < left; i++) {
    releaseServing(state, r.groupItem);
    refundMember(state);
  }
  r.groupLeft = 0;
  notify(state, 'warning', msg('event.groupLeft', { left, refund: left * groupRefund(n(r.groupUnit)) }));
}

/** About how much the group changed today's profit: what it paid less refunds, its servings, and the walk-ins it pushed out (GROUP_MEMBER_PUSH, GROUP_TURNED_LOST). */
function groupEstimate(state: GameState, r: DayEventRun): number {
  const t = state.today;
  const item = r.groupItem;
  if (!item) return 0;
  const priceMult = DIFFICULTIES[state.difficulty].priceMult;
  const paid = GROUP_SIZE * n(r.groupUnit) - n(r.groupFailed) * groupRefund(n(r.groupUnit));
  const groupCost = n(r.groupHeld) * servingCost(state, item) * priceMult;
  // Profit a walk-in brings, from today's walk-ins only.
  const walkInsServed = n(t.customersServed) - n(r.groupServed);
  const walkInMargin = walkInsServed > 0 ? (n(t.revenue) - paid - (ingredientCostUsed(state) - groupCost)) / walkInsServed : 0;
  const extraLost = Math.max(0, n(r.walkInLost) - n(r.walkInArrived) * recentLostShare(state));
  const pushedOut = extraLost + n(r.groupServed) * GROUP_MEMBER_PUSH + n(r.walkInTurnedAway) * GROUP_TURNED_LOST;
  return paid - groupCost - pushedOut * Math.max(0, walkInMargin);
}

// ---------------------------------------------------------------------------
// Festival stall

/** The stall's fee: a share of the average takings of the recent days, at least STALL_FEE × the difficulty's price multiplier. */
export function stallFee(state: GameState): number {
  const days = recentDays(state, RECENT_DAYS);
  const average = days.length > 0 ? days.reduce((s, d) => s + n(d.revenue), 0) / days.length : 0;
  return Math.max(Math.round(STALL_FEE * DIFFICULTIES[state.difficulty].priceMult), Math.round((average * STALL_FEE_SHARE) / 1000) * 1000);
}

/** Servings the shop sold a day over the recent days; 0 with no day to learn from. */
function recentServings(state: GameState): number {
  const days = recentDays(state, RECENT_DAYS);
  const sold = days.reduce((s, d) => s + Object.values(d.sold ?? {}).reduce((a, q) => a + n(q), 0), 0);
  return days.length > 0 ? sold / days.length : 0;
}

/** Drink the stall sells today: one on the menu, by a hash of the seed and the day; null with no drink on. */
export function stallOfferItem(state: GameState): MenuItemId | null {
  const drinks = state.menu.filter((m) => m.enabled && getMenuItem(m.id).category === 'drink').map((m) => m.id);
  if (drinks.length === 0) return null;
  return drinks[eventHash(state.seed, state.day, STALL_SALT) % drinks.length]!;
}

/** Cups the stall sells over the day when the stock holds them. */
export function stallCups(state: GameState): number {
  return Math.max(STALL_MIN_CUPS, Math.round(recentServings(state) * STALL_SHARE));
}

/**
 * Cups today's accepted stall is still to take from the shop's stock, with the
 * drink: what is left of its stallCups while its worker is on the staff (as
 * tickStall sells them). Null with no stall, or none left to sell.
 */
export function stallCupsLeft(state: GameState): { item: MenuItemId; cups: number } | null {
  const r = state.today.dayEvent;
  if (!r?.stallItem || !accepted(state, 'street_festival_stall')) return null;
  if (!state.staff.some((m) => m.id === r.stallStaffId)) return null;
  const cups = n(r.stallCups) - n(r.stallTried);
  return cups > 0 ? { item: r.stallItem, cups } : null;
}

/** Staff member who would work the stall: the newest hire. Null with no staff. */
export function stallWorker(state: GameState): Staff | null {
  return state.staff.at(-1) ?? null;
}

/** True for the staff member at today's accepted stall: away from the shop, no task there (findJob). */
export function isAtStall(state: GameState, member: Staff): boolean {
  return accepted(state, 'street_festival_stall') && state.today.dayEvent?.stallStaffId === member.id;
}

/**
 * Staff in the shop today: everyone but the stall worker. Read this, not
 * `state.staff`, wherever a role counts as present in the shop (carrying,
 * marketer bonus, skip, auto-assign).
 */
export function staffOnFloor(state: GameState): Staff[] {
  return state.staff.filter((m) => !isAtStall(state, m));
}

/** staffOnFloor counted by role; roles nobody has are left out. */
export function crewOnFloor(state: GameState): Partial<Record<StaffRole, number>> {
  const crew: Partial<Record<StaffRole, number>> = {};
  for (const m of staffOnFloor(state)) crew[m.role] = (crew[m.role] ?? 0) + 1;
  return crew;
}

function acceptStall(state: GameState): boolean {
  const fee = stallFee(state);
  const item = stallOfferItem(state);
  const worker = stallWorker(state);
  if (!item) {
    notify(state, 'error', msg('event.stallNoDrink'));
    return false;
  }
  if (!worker) {
    notify(state, 'error', msg('event.stallNoWorker'));
    return false;
  }
  if (state.money < fee) {
    notify(state, 'error', msg('event.stallNoMoney', { fee }));
    return false;
  }
  state.money -= fee;
  state.today.marketingCost += fee;
  const r = run(state);
  r.stallFee = fee;
  r.stallItem = item;
  r.stallStaffId = worker.id;
  r.stallCups = stallCups(state);
  r.stallSold = 0;
  r.stallRevenue = 0;
  state.events.push({ type: 'spend', kind: 'campaign', label: viName('event', 'street_festival_stall'), amount: fee, moneyLeft: state.money, id: 'street_festival_stall' });
  notify(state, 'success', msg('event.stallAccepted', { person: worker.name, role: worker.role }));
  return true;
}

/** One open minute of the stall: sells its share of the day's cups from stock while its worker is still on the staff. */
function tickStall(state: GameState): void {
  const r = state.today.dayEvent;
  const item = r?.stallItem;
  if (!r || !item || !accepted(state, 'street_festival_stall')) return;
  if (state.minute < STALL_FROM_MINUTE || state.minute >= STALL_UNTIL_MINUTE) return;
  if (!state.staff.some((m) => m.id === r.stallStaffId)) return;
  // Whole cups due by the end of this minute: exactly stallCups by the last one.
  const due = Math.floor((n(r.stallCups) * (state.minute - STALL_FROM_MINUTE + 1)) / (STALL_UNTIL_MINUTE - STALL_FROM_MINUTE));
  while (n(r.stallTried) < due) {
    r.stallTried = n(r.stallTried) + 1;
    if (!makeable(state, item, 1)) {
      if (!r.stallOut) notify(state, 'warning', msg('event.stallOut', { item }));
      r.stallOut = true;
      continue;
    }
    consume(state, item);
    const price = Math.round(itemPrice(state, item) * sellPriceMult(state));
    state.money += price;
    recordRevenue(state, price);
    r.stallSold = n(r.stallSold) + 1;
    r.stallRevenue = n(r.stallRevenue) + price;
  }
}

/**
 * About how much the stall changed today's profit: what it sold less its
 * servings and the fee, plus how the shop's own gross profit moved against
 * its average over the last STALL_BASE_DAYS days. That second part is what
 * the shop lost working one person short (fewer customers get in) and
 * selling the stall's drink from the same stock (shop customers then buy
 * what is left).
 */
function stallEstimate(state: GameState, r: DayEventRun): number {
  const t = state.today;
  const priceMult = DIFFICULTIES[state.difficulty].priceMult;
  const item = r.stallItem;
  const stallCost = item ? n(r.stallSold) * servingCost(state, item) * priceMult : 0;
  const stall = n(r.stallRevenue) - stallCost - n(r.stallFee);
  const days = recentDays(state, STALL_BASE_DAYS);
  if (days.length === 0) return stall;
  const usual = days.reduce((s, d) => s + n(d.revenue) - n(d.ingredientCost), 0) / days.length;
  const shopGross = n(t.revenue) - n(r.stallRevenue) - (ingredientCostUsed(state) - stallCost);
  return stall + shopGross - usual;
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

/** Servings the lot is for: BULK_SHARE of the servings sold a day over the recent days, at least BULK_MIN_SERVINGS. */
export function bulkOfferServings(state: GameState): number {
  return Math.max(BULK_MIN_SERVINGS, Math.round(recentServings(state) * BULK_SHARE));
}

/** Units in the lot: bulkOfferServings of the enabled item that uses the most of it per serving, in whole packs. */
export function bulkOfferQty(state: GameState, id: IngredientId): number {
  let perServing = 0;
  for (const m of state.menu) {
    if (!m.enabled) continue;
    for (const need of getMenuItem(m.id).ingredients) if (need.id === id) perServing = Math.max(perServing, need.qty);
  }
  const pack = getIngredient(id).packSize;
  return Math.max(1, Math.ceil((bulkOfferServings(state) * perServing) / pack)) * pack;
}

/** Full and offered price of the lot. */
export function bulkOfferPrice(state: GameState, id: IngredientId): { qty: number; full: number; price: number } {
  const qty = bulkOfferQty(state, id);
  const full = ingredientPrice(state, id, qty);
  return { qty, full, price: Math.round(full * (1 - BULK_DISCOUNT)) };
}

function acceptBulk(state: GameState): boolean {
  const id = bulkOfferIngredient(state);
  if (!id) {
    notify(state, 'error', msg('event.bulkNoItem'));
    return false;
  }
  const { qty, price } = bulkOfferPrice(state, id);
  if (state.money < price) {
    notify(state, 'error', msg('buy.noMoneyIngredient', { ingredient: id }));
    return false;
  }
  state.money -= price;
  const item = state.inventory.find((i) => i.id === id);
  if (item) item.qty += qty;
  else state.inventory.push({ id, qty });
  state.events.push({ type: 'spend', kind: 'restock', label: viName('ingredient', id), amount: price, moneyLeft: state.money, id });
  const r = run(state);
  r.bulkItem = id;
  r.bulkQty = qty;
  r.bulkLeft = qty;
  r.bulkPaid = price;
  return true;
}

/**
 * At closing the unused part of the lot is thrown away, and the lot's cost
 * replaces the market cost of the part used: today's ingredient cost then
 * holds what the lot really cost. Returns the change to the day's profit.
 */
function closeBulk(state: GameState, r: DayEventRun): number {
  const id = r.bulkItem;
  if (!id) return 0;
  const left = Math.min(n(r.bulkLeft), stockOf(state, id));
  const used = Math.max(0, n(r.bulkQty) - n(r.bulkLeft));
  const item = state.inventory.find((i) => i.id === id);
  if (item) item.qty = Math.max(0, item.qty - left);
  r.bulkLeft = 0;
  const priceMult = DIFFICULTIES[state.difficulty].priceMult;
  // ingredientsUsed is before the difficulty's price multiplier.
  const market = effectiveUnitPrice(state, id) * used;
  const paid = n(r.bulkPaid) / priceMult;
  state.today.ingredientsUsed = Math.max(0, n(state.today.ingredientsUsed) - market + paid);
  if (state.today.wasteCost !== undefined) state.today.wasteCost += (paid * left) / Math.max(1, n(r.bulkQty));
  if (left > 0) notify(state, 'warning', msg('event.bulkLeftover', { ingredient: id, qty: left, unit: id }));
  return (market - paid) * priceMult;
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
  // The stall worker is out of the shop from now on (isAtStall reads the decision): their role goes to the staff left.
  if (accept && plan.event === 'street_festival_stall' && state.autoAssign) autoAssignRoles(state);
  state.events.push({ type: 'event_answered', answer: plan.decision });
  return true;
}

/** start_day: a decision left unanswered counts as declined. */
export function startDayEvent(state: GameState): void {
  const plan = todayPlan(state);
  if (!plan || !isDecisionEvent(plan.event) || plan.decision) return;
  plan.decision = 'declined';
  state.events.push({ type: 'event_answered', answer: 'missed' });
}

/** One open minute: the power-cut notices, the inspection and the end of the group's window. */
export function tickDayEvent(state: GameState): void {
  const plan = todayPlan(state);
  if (!plan) return;
  const m = state.minute;
  switch (plan.event) {
    case 'power_cut': {
      const start = powerCutStart(state.seed, state.day);
      if (m === start - POWER_CUT_NOTICE) notify(state, 'warning', msg('event.powerCutSoon', { at: start, minutes: POWER_CUT_MINUTES }));
      else if (m === start) notify(state, 'warning', msg('event.powerCut', { until: start + POWER_CUT_MINUTES }));
      else if (m === start + POWER_CUT_MINUTES) notify(state, 'success', msg('event.powerBack'));
      return;
    }
    case 'health_inspection':
      if (m >= inspectionMinute(state.seed, state.day)) inspect(state);
      return;
    case 'group_booking':
      if (m >= GROUP_UNTIL_MINUTE) closeGroupWindow(state);
      return;
    case 'street_festival_stall':
      tickStall(state);
      return;
    default:
      return;
  }
}

/**
 * Closing, before the day's costs are settled: throws away what is left of a
 * bulk lot and books, in `money`, about how much more profit the accepted
 * event made than declining would have. Runs once a day.
 */
export function closeDayEvent(state: GameState): void {
  const plan = todayPlan(state);
  const r = state.today.dayEvent;
  if (!plan || !r || r.settled || plan.decision !== 'accepted') return;
  r.settled = true;
  if (plan.event === 'group_booking') {
    // Members still outside when the window ends early on a skip, or a save from before closeGroupWindow ran.
    closeGroupWindow(state);
    r.money = Math.round(groupEstimate(state, r));
  } else if (plan.event === 'street_festival_stall') r.money = Math.round(stallEstimate(state, r));
  else if (plan.event === 'bulk_offer') r.money = Math.round(closeBulk(state, r));
}

/** Arrivals × of today's event: 1. The hook arrivalRate reads; the stall no longer changes arrivals. */
export function eventArrivalMult(_state: GameState): number {
  return 1;
}

/** Patience × of today's event: 1. The hook spawnCustomer reads; the stall no longer changes patience. */
export function eventPatienceMult(_state: GameState): number {
  return 1;
}

/** A customer was served: settles the KOL and counts a group member. */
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

/**
 * A customer left angry. The KOL counts as served late. A group member is
 * refunded with the penalty; one who leaves before ordering also gives the
 * held serving back to stock (once the order was taken the serving is spent,
 * like any customer's). A walk-in who leaves while the group is around counts
 * toward what the group cost.
 */
export function onEventLost(state: GameState, customer: Customer, beforeOrder: boolean): void {
  if (customer.influencer) settleInfluencer(state, false);
  const item = state.today.dayEvent?.groupItem;
  if (customer.group && item) {
    if (beforeOrder) releaseServing(state, item);
    refundMember(state);
  } else if (!customer.group && groupAround(state)) {
    const r = run(state);
    r.walkInLost = n(r.walkInLost) + 1;
  }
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
