import { NAMED_GUESTS, namedGuestById, type NamedGuest } from './data/namedGuests';
import { shopObjects, type ShopObjectId } from './data/shopObjects';
import { canMake } from './inventory';
import { experienceOf, SLOW_WAIT } from './reviews';
import type { RngHolder } from './rng';
import type { Customer, GameState, MenuItemId, NamedGuestId, NamedGuestLine, NamedGuestVisits, PersonaId } from './types';

/**
 * Named guests (#246): who comes today, what the last visit left behind and
 * when they come again. A named guest is an ordinary walk-in given a name, so
 * the arrivals stay as many as before; who, which day and which minute are
 * hashes of the seed, and nothing here draws from rngState. Other modules'
 * constants are read inside functions: src/sim has import cycles.
 */

/** Most named guests on one day; the friend one of them brings is not counted. */
export const NAMED_GUESTS_PER_DAY = 2;
/** Good visits after which a guest is a friend of the shop. */
export const FRIEND_VISITS = 3;
/** Good visits from which a guest changes the object they gave, once (#257). */
export const SECOND_TOUCH_VISITS = 8;
/** Days until the next visit: after a first good one, after a later good one, after a bad one (a hash adds 0 or 1 to the last two). */
export const FIRST_RETURN_DAYS = 1;
export const GOOD_RETURN_DAYS = 2;
export const BAD_RETURN_DAYS = 4;
/** They come in from this minute on; a hash spreads them over the next ARRIVE_SPREAD minutes. */
const ARRIVE_FROM = 7 * 60 + 15;
const ARRIVE_SPREAD = 135;
/** Minutes a guest is looked for among walk-ins of their own persona only, and the minute from which anybody will do. */
const OWN_PERSONA_MINUTES = 60;
const LAST_CALL = 16 * 60;

const DAY_SALT = 0x3c6ef372;
const MINUTE_SALT = 0x5be0cd19;
const GAP_SALT = 0x1f83d9ab;
const FRIEND_SALT = 0x510e527f;
const OBJECT_SALT = 0x6a09e667;

/** A stable 32-bit hash of the seed, a guest, a day and a salt, independent of the game RNG. */
function guestHash(seed: number, id: NamedGuestId, day: number, salt: number): number {
  const index = NAMED_GUESTS.findIndex((g) => g.id === id);
  let h = ((seed >>> 0) ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ ((day * 16 + index + salt) >>> 0), 0xc2b2ae35) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h | 1, 0x27d4eb2f) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}

/** Day the guest may come in for the first time. */
function firstDay(seed: number, guest: NamedGuest): number {
  return guest.fromDay === 1 ? 1 : guest.fromDay + (guestHash(seed, guest.id, 0, DAY_SALT) % 2);
}

/** Minute from which the guest comes in on `day`; on day 1 as the doors open, before a slow player has a line. */
export function arriveMinute(seed: number, id: NamedGuestId, day: number): number {
  return day === 1 ? 0 : ARRIVE_FROM + (guestHash(seed, id, day, MINUTE_SALT) % ARRIVE_SPREAD);
}

function onMenu(state: GameState, item: MenuItemId): boolean {
  return state.menu.some((m) => m.id === item && m.enabled);
}

/** The drink the guest asks for: last visit's, on the first one the favourite. */
function usualDrink(state: GameState, guest: NamedGuest): MenuItemId {
  return state.namedGuests?.[guest.id]?.item ?? guest.favorite;
}

/**
 * What the walk-in who asked for `order` drinks as `guest`: the usual, while
 * it is on the menu. On day 1 and from LAST_CALL on the walk-in keeps the
 * order, which becomes the usual, so the name leaves the day as it was.
 */
export function namedGuestOrder(state: GameState, guest: NamedGuest, order: MenuItemId): MenuItemId {
  const usual = usualDrink(state, guest);
  return state.day > 1 && state.minute < LAST_CALL && onMenu(state, usual) ? usual : order;
}

/** The guest came in today: still in the shop, or the visit is over. */
function cameToday(state: GameState, id: NamedGuestId): boolean {
  return state.namedGuests?.[id]?.lastDay === state.day || state.customers.some((c) => c.guestId === id);
}

/**
 * Guests still to come on `day` (today or the next one), at most
 * NAMED_GUESTS_PER_DAY with those who came already: first who is booked for
 * that very day (the report promised it), then who missed their day, then a
 * guest never seen, once their favourite is on the menu (on day 1 the guest takes
 * what the walk-in orders, so the menu does not matter).
 */
export function namedGuestsDue(state: GameState, day: number = state.day): NamedGuest[] {
  const came = day === state.day ? NAMED_GUESTS.filter((g) => cameToday(state, g.id)).length : 0;
  const waiting = NAMED_GUESTS.filter((g) => day !== state.day || !cameToday(state, g.id));
  const rank = (g: NamedGuest): number => {
    const seen = state.namedGuests?.[g.id];
    if (seen) return seen.nextDay === day ? 0 : seen.nextDay < day ? 1 : -1;
    return firstDay(state.seed, g) <= day && (day === 1 || onMenu(state, g.favorite)) ? 2 : -1;
  };
  return [0, 1, 2].flatMap((r) => waiting.filter((g) => rank(g) === r)).slice(0, Math.max(0, NAMED_GUESTS_PER_DAY - came));
}

/**
 * The named guest an ordinary walk-in with this persona and order is, or null.
 * The name goes to somebody who asks for the guest's usual drink anyway, for the first
 * hour only with the guest's own persona too, so a name changes neither the
 * sales nor the run of the day (p22-strategies plays the same). Any walk-in
 * will do when the usual is sold out (nobody picks it; the guest asks for it
 * and finds it gone) or from LAST_CALL on, so a promise holds.
 * A known guest whose usual is off the menu takes what the walk-in orders.
 * On day 1 the first walk-in is the guest: the promise in the first report is
 * the reason to play day 2, and later guests wait too long at a slow player's.
 */
export function nextNamedGuest(state: GameState, persona: PersonaId, order: MenuItemId): NamedGuest | null {
  const fits = (g: NamedGuest): boolean => {
    const waited = state.minute - arriveMinute(state.seed, g.id, state.day);
    if (waited < 0) return false;
    if (state.day === 1) return true;
    const usual = usualDrink(state, g);
    if (!onMenu(state, usual) || !canMake(state, usual) || state.minute >= LAST_CALL) return true;
    return order === usual && (persona === g.persona || waited >= OWN_PERSONA_MINUTES);
  };
  return namedGuestsDue(state).find(fits) ?? null;
}

/** Whether the guest is a friend of the shop. */
export function isShopFriend(seen: NamedGuestVisits | undefined): boolean {
  return (seen?.good ?? 0) >= FRIEND_VISITS;
}

/** The next visit is the one with a friend along. */
function bringsFriend(seen: NamedGuestVisits | undefined): boolean {
  return isShopFriend(seen) && !seen!.broughtFriend;
}

/** What the friend a guest brings will order: the same drink; null while it is off the menu, when nobody knows what the two will take instead. */
function friendItem(state: GameState, guest: NamedGuest): MenuItemId | null {
  const usual = usualDrink(state, guest);
  return onMenu(state, usual) ? usual : null;
}

/**
 * Drinks for the friends that named guests bring on `day` and who are not in
 * yet: guests on top of the usual ones, which expectedDemand (inventory.ts) adds.
 */
export function friendDrinks(state: GameState, day: number): MenuItemId[] {
  return namedGuestsDue(state, day).flatMap((g) => {
    const item = bringsFriend(state.namedGuests?.[g.id]) ? friendItem(state, g) : null;
    return item ? [item] : [];
  });
}

/**
 * After a good visit the guest talks about the object on show in place of the
 * drink on about every second day (#257), by a hash. Nguyệt's line announces
 * what her second touch brings, so it ends with that.
 */
function talksOfObject(state: GameState, id: NamedGuestId, seen: NamedGuestVisits): boolean {
  if (seen.last !== 'good' || !seen.gift || seen.away) return false;
  if (id === 'nguyet' && seen.gift === 2) return false;
  return guestHash(state.seed, id, state.day, OBJECT_SALT) % 2 === 0;
}

/**
 * A named guest came through the door as `customer`: says what the guest
 * tells about the last visit (nothing on the first one), and returns the
 * drink of the friend who comes along (the guest's own order), or null. Without `room` for one more
 * the friend waits for a later visit.
 */
export function onNamedGuestIn(state: GameState, guest: NamedGuest, customer: Customer, room: boolean): MenuItemId | null {
  const seen = state.namedGuests?.[guest.id];
  if (!seen) return null;
  const friend = room && bringsFriend(seen) ? customer.order : null;
  if (friend) seen.broughtFriend = true;
  const line: NamedGuestLine = friend ? 'friend' : talksOfObject(state, guest.id, seen) ? 'object' : seen.last;
  state.events.push({ type: 'named_guest_arrived', customerId: customer.id, guestId: guest.id, line, itemId: seen.item });
  return friend;
}

/** Ids of friends and their orders lie from here on, far above any nextId. */
const FRIEND_IDS = 1_000_000_000;

/**
 * The friend's customer id; the order takes the next number. Not from nextId:
 * the persona of a walk-in is a hash of the id, so two more numbers would
 * change every guest after the friend.
 */
export function friendId(state: GameState, id: NamedGuestId): number {
  return FRIEND_IDS + 2 * (state.day * NAMED_GUESTS.length + NAMED_GUESTS.findIndex((g) => g.id === id));
}

/** A random stream of the friend's own, so one more guest takes no number from rngState. */
export function friendRng(state: GameState, id: NamedGuestId): RngHolder {
  return { rngState: guestHash(state.seed, id, state.day, FRIEND_SALT) };
}

/** First day from `day` on with room for one more booked guest. */
function freeDay(state: GameState, id: NamedGuestId, day: number): number {
  const booked = (d: number): number => NAMED_GUESTS.filter((g) => g.id !== id && state.namedGuests?.[g.id]?.nextDay === d).length;
  while (booked(day) >= NAMED_GUESTS_PER_DAY) day += 1;
  return day;
}

/**
 * The object after a good visit, the guest's `good`th (#257): it comes once
 * the guest is a friend, one object a day in the whole shop, so a second
 * guest brings theirs on a later good visit; and it changes once, on a visit
 * after the one it came on. Nothing else in the game reads it.
 */
function giftAfter(state: GameState, customer: Customer, id: NamedGuestId, good: number, before: NamedGuestVisits | undefined): NamedGuestVisits['gift'] {
  const had = before?.gift;
  if (!had) {
    if (good < FRIEND_VISITS || state.today.guestGift) return undefined;
    state.today.guestGift = id;
    state.events.push({ type: 'named_guest_gift', customerId: customer.id, guestId: id, stage: 1 });
    return 1;
  }
  if (had === 2 || good < SECOND_TOUCH_VISITS) return had;
  // Put away: nobody mentions the object; it has changed when the player puts it out again.
  if (!before.away) state.events.push({ type: 'named_guest_gift', customerId: customer.id, guestId: id, stage: 2 });
  return 2;
}

/** Puts away or puts out an object the shop was given (#257); false when the shop does not have it. */
export function setObjectAway(state: GameState, id: ShopObjectId, away: boolean): boolean {
  if (!shopObjects(state).some((o) => o.id === id)) return false;
  const seen = state.namedGuests?.[id as NamedGuestId] ?? state.regulars?.[id];
  if (!seen) return false;
  if (away) seen.away = true;
  else delete seen.away;
  return true;
}

/**
 * The visit of a named guest is decided: served, or gone without the drink.
 * Keeps the result and books the next visit. Call it when the 'served' or
 * 'angry' event goes out; other customers are left alone.
 */
export function recordNamedVisit(state: GameState, customer: Customer, outcome: 'served' | 'patience' | 'out_of_stock'): void {
  const guest = customer.guestId && namedGuestById(customer.guestId);
  if (!guest || !customer.order) return;
  const guests = (state.namedGuests ??= {});
  const before = guests[guest.id];
  let last: NamedGuestVisits['last'];
  if (outcome === 'served') {
    const exp = experienceOf(state, customer, 'served');
    // As slow as a review calls it: the drink came, but the wait is what stays in mind.
    last = exp.kind === 'served' && exp.waitShare >= SLOW_WAIT ? 'wait' : 'good';
  } else last = outcome === 'patience' ? 'wait' : 'sold_out';
  const good = (before?.good ?? 0) + (last === 'good' ? 1 : 0);
  const spread = guestHash(state.seed, guest.id, state.day, GAP_SALT) % 2;
  const gap = last !== 'good' ? BAD_RETURN_DAYS + spread : before ? GOOD_RETURN_DAYS + spread : FIRST_RETURN_DAYS;
  const gift = last === 'good' ? giftAfter(state, customer, guest.id, good, before) : before?.gift;
  guests[guest.id] = {
    visits: (before?.visits ?? 0) + 1,
    good,
    item: customer.order,
    last,
    lastDay: state.day,
    nextDay: freeDay(state, guest.id, state.day + gap),
    ...(before?.broughtFriend ? { broughtFriend: true as const } : {}),
    ...(gift ? { gift } : {}),
    // Only what was there can be put away: a new object always comes on show.
    ...(before?.gift && before.away ? { away: true as const } : {}),
  };
}
