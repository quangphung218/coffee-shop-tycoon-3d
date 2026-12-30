import { WEATHER_ARRIVALS } from './customers';
import { DIFFICULTIES } from './data/difficulty';
import { MARKETING } from './data/marketing';
import {
  CAPACITY_BREW_SHARE,
  CAPACITY_PER_SERVER,
  GOAL_DEMAND_MULT,
  HANDS_CAPACITY_MULT,
  RAIN_DAYS_MIN,
  RAIN_DEMAND_MULT,
  SELL_WAYS,
  SELL_WAY_DEFS,
  SOFT_MIN_POWER,
  STOCKOUT_SHARE,
  STREET_GOAL_BIG_POWER,
  STREET_GOAL_BIG_REVENUE,
  STREET_GOAL_DIFFICULTY,
  STREET_GOAL_MIN_PROFIT_SHARE,
  UNDERSERVED_SHARE,
  WAYS_AND_USUAL,
  WRONG_WAY_SHARE,
  streetGoalShare,
  wayArrivalMult,
  wayPriceMult,
  type WayOrUsual,
} from './data/street';
import { WEEK_LENGTH, weekGoal } from './data/week';
import { staffOnFloor } from './dayEvents';
import { expectedArrivals, serviceCapacity, servingsPerGuest } from './demand';
import { dailyRent, totalWages } from './economy';
import { servingCost } from './inventory';
import { getMenuItem } from './data/menu';
import { DEFAULT_POLICIES, upgradePriceMult } from './policies';
import { isUnlocked, weekDay, weekIndex } from './progression';
import { growthSpeedMult } from './staffGrowth';
import { streetOf, streetStoriesOn, weekStories } from './street';
import type { DayStats, GameState, MenuItemId, SellWay, StreetPart, StreetReasonCode, StreetResult, StreetStoryId, StreetWeek, WeekGoal, WeekResult } from './types';

/**
 * The model of a week with stories (#268): what the shop can serve, what each
 * way to sell would bring, the goal that follows from the best one, the
 * numbers the Monday screen reads and the reason the report gives. Pure reads
 * of the state, but for the functions that keep `week.street` and `week.goal`:
 * refreshStreetGoal, bookStreetDay and rebookStreetDays.
 */

/** A smooth minimum: close to the smaller of the two, a little under it where they meet. */
function softMin(a: number, b: number): number {
  if (!(a > 0) || !(b > 0)) return 0;
  return Math.pow(Math.pow(a, -SOFT_MIN_POWER) + Math.pow(b, -SOFT_MIN_POWER), -1 / SOFT_MIN_POWER);
}

/**
 * The shop on a neutral day: no policy, way, campaign or event, sunny, base
 * prices, every unlocked item on the menu. Its staff, their levels, the
 * upgrades and the rating are today's.
 */
function neutralDay(state: GameState): GameState {
  const { dayEvent: _event, ...today } = state.today;
  return {
    ...state,
    menu: state.menu.map((m) => ({ ...m, enabled: isUnlocked(state, 'menu', m.id), price: getMenuItem(m.id).price })),
    weather: 'sunny',
    policies: { ...DEFAULT_POLICIES },
    campaigns: [],
    today,
    week: undefined,
  };
}

/** Arrivals × of the strongest campaign there is: the goal, the best way and the Monday numbers count it as running. */
export function strongestCampaignMult(): number {
  return Math.max(1, ...MARKETING.map((m) => m.customerMult));
}

/** What the shop is worth on a neutral day, before stories and ways. */
interface ShopSize {
  capacity: number;
  /** Guests who would come in at the usual price with no story, the strongest campaign on. */
  guests: number;
  /** Takings and ingredient cost of one guest at the usual price, đồng. */
  price: number;
  cost: number;
  wages: number;
  rent: number;
}

function sizeOf(state: GameState): ShopSize {
  const s = neutralDay(state);
  const perGuest = servingsPerGuest(s);
  const priceMult = upgradePriceMult(s);
  const costMult = DIFFICULTIES[s.difficulty].priceMult;
  let price = 0;
  let cost = 0;
  for (const [id, n] of Object.entries(perGuest) as [MenuItemId, number][]) {
    price += n * getMenuItem(id).price * priceMult;
    cost += n * servingCost(s, id) * costMult;
  }
  const brew = CAPACITY_BREW_SHARE * serviceCapacity(s, perGuest);
  const servers = staffOnFloor(s).filter((m) => m.role === 'server').reduce((sum, m) => sum + m.speed * growthSpeedMult(s, m, 'serve'), 0);
  return {
    capacity: servers > 0 ? softMin(brew, CAPACITY_PER_SERVER * servers) : brew,
    guests: (expectedArrivals(s) / WEATHER_ARRIVALS.sunny) * strongestCampaignMult(),
    price,
    cost,
    wages: totalWages(s),
    rent: dailyRent(s),
  };
}

/** Guests the shop can serve on a neutral day, at the usual pace. "Quán làm kịp khoảng N khách một ngày". */
export function shopCapacity(state: GameState): number {
  return Math.round(sizeOf(state).capacity);
}

/** One way to sell in a week with some stories, for the shop as it is now. */
export interface SellWayOption {
  way: WayOrUsual;
  /** Guests a day who want to come in, with the strongest campaign on. */
  guests: number;
  /** Guests a day the shop can serve this way: more with 'hands'. */
  capacity: number;
  /** Guests a day the goal counts on: the soft minimum of the two, with the week's events. */
  served: number;
  /** Takings less ingredients of each of them, and less what the way adds to the wages, đồng. */
  profitPerGuest: number;
  /** Takings of a day, đồng. */
  revenue: number;
  /** Takings of a day less ingredients, wages and rent, đồng. */
  profit: number;
}

function optionOf(size: ShopSize, stories: readonly StreetStoryId[], way: WayOrUsual): SellWayOption {
  const def = SELL_WAY_DEFS[way];
  const guests = size.guests * wayArrivalMult(way, stories);
  const capacity = size.capacity * (way === 'hands' ? HANDS_CAPACITY_MULT : 1);
  const served = softMin(guests * GOAL_DEMAND_MULT, capacity);
  const price = size.price * wayPriceMult(way, stories);
  const extraWages = size.wages * (def.wageMult - 1);
  const revenue = served * price;
  return {
    way,
    guests,
    capacity,
    served,
    profitPerGuest: price - size.cost - (served > 0 ? extraWages / served : 0),
    revenue,
    profit: revenue - served * size.cost - size.wages - extraWages - size.rent,
  };
}

function optionsOf(size: ShopSize, stories: readonly StreetStoryId[]): Record<WayOrUsual, SellWayOption> {
  return Object.fromEntries(WAYS_AND_USUAL.map((way) => [way, optionOf(size, stories, way)])) as Record<WayOrUsual, SellWayOption>;
}

/** The way with the most profit; the first of SELL_WAYS wins a tie. */
function bestOf(ways: Readonly<Record<SellWay, { profit: number }>>): SellWay {
  return SELL_WAYS.reduce((best, way) => (ways[way].profit > ways[best].profit ? way : best), SELL_WAYS[0]!);
}

/** The three ways for the Monday screen, in the order of SELL_WAYS, for the running week's stories or those given. Empty without stories. */
export function sellWayOptions(state: GameState, stories: readonly StreetStoryId[] = streetOf(state)?.stories ?? []): SellWayOption[] {
  if (stories.length === 0) return [];
  const options = optionsOf(sizeOf(state), stories);
  return SELL_WAYS.map((way) => options[way]);
}

/** The way the model counts as the best for the shop as it is now, which sets the goal; null without stories. */
export function bestSellWay(state: GameState, stories: readonly StreetStoryId[] = streetOf(state)?.stories ?? []): SellWay | null {
  return stories.length === 0 ? null : bestOf(optionsOf(sizeOf(state), stories));
}

/** One day's part of the goal of week `index` for the shop as it is now. */
function partOf(state: GameState, index: number, stories: readonly StreetStoryId[]): StreetPart {
  const size = sizeOf(state);
  const options = optionsOf(size, stories);
  const best = options[bestOf(options)];
  const big = Math.pow(Math.max(1, (best.revenue * WEEK_LENGTH) / STREET_GOAL_BIG_REVENUE), STREET_GOAL_BIG_POWER);
  const share = streetGoalShare(index, stories) * STREET_GOAL_DIFFICULTY[state.difficulty] * big;
  const revenue = Math.round(best.revenue * share);
  return {
    capacity: Math.round(size.capacity),
    revenue,
    profit: Math.max(Math.round(best.profit * share), Math.round(revenue * STREET_GOAL_MIN_PROFIT_SHARE)),
    ways: Object.fromEntries(
      WAYS_AND_USUAL.map((way) => [way, { guests: Math.round(options[way].guests), profit: Math.round(options[way].profit) }]),
    ) as StreetPart['ways'],
  };
}

export function emptyStreetPart(): StreetPart {
  return { capacity: 0, revenue: 0, profit: 0, ways: { soft: { guests: 0, profit: 0 }, high: { guests: 0, profit: 0 }, hands: { guests: 0, profit: 0 }, usual: { guests: 0, profit: 0 } } };
}

function addPart(a: StreetPart, b: StreetPart): StreetPart {
  return {
    capacity: a.capacity + b.capacity,
    revenue: a.revenue + b.revenue,
    profit: a.profit + b.profit,
    ways: Object.fromEntries(
      WAYS_AND_USUAL.map((way) => [way, { guests: a.ways[way].guests + b.ways[way].guests, profit: a.ways[way].profit + b.ways[way].profit }]),
    ) as StreetPart['ways'],
  };
}

const toGoalStep = (dong: number) => Math.round(dong / 100_000) * 100_000;

/** Targets of the week from its finished days, today and the days after today at today's size. */
function goalOf(state: GameState, index: number, booked: StreetPart, today: StreetPart, later: StreetPart, laterDays: number): WeekGoal {
  return {
    revenue: toGoalStep(booked.revenue + today.revenue + laterDays * later.revenue),
    stars: weekGoal(state.difficulty, index).stars,
    profit: toGoalStep(booked.profit + today.profit + laterDays * later.profit),
  };
}

/** Stories block and goal of week `index` starting with the shop as it is now; null when the week has no stories. */
export function openStreetWeek(state: GameState, index: number): { street: StreetWeek; goal: WeekGoal } | null {
  const stories = streetStoriesOn(state) ? weekStories(state.seed, index) : [];
  if (stories.length === 0) return null;
  const part = partOf(state, index, stories);
  const booked = emptyStreetPart();
  return { street: { stories, way: null, booked }, goal: goalOf(state, index, booked, part, part, WEEK_LENGTH - 1) };
}

/** Today's part so far, `now` when it is at least as large as the largest seen (a day counts at the largest crew it had). */
function largest(street: StreetWeek, now: StreetPart): StreetPart {
  return street.peak && street.peak.capacity > now.capacity ? street.peak : now;
}

/**
 * Takes one look at the shop and sets the week's goal again: the finished days
 * as booked, today at the largest capacity seen, the days left at the size of
 * now. Called in the morning, at the opening, every open hour and after each
 * purchase, hire or role change. A goal fixed on Monday could be beaten by
 * saving the money and buying everything right after (#268). Does nothing in a
 * week without stories or once the week is scored.
 */
export function refreshStreetGoal(state: GameState): void {
  const street = streetOf(state);
  if (!street || state.week!.result || state.phase === 'report') return;
  const index = weekIndex(state);
  const now = partOf(state, index, street.stories);
  street.peak = largest(street, now);
  state.week!.goal = goalOf(state, index, street.booked, street.peak, now, Math.max(0, WEEK_LENGTH - weekDay(state)));
}

/** Books today at the largest capacity seen; call once a day, as it closes and before the week is scored. */
export function bookStreetDay(state: GameState): void {
  const street = streetOf(state);
  if (!street || state.week!.result) return;
  const index = weekIndex(state);
  const now = partOf(state, index, street.stories);
  street.booked = addPart(street.booked, largest(street, now));
  delete street.peak;
  state.week!.goal = goalOf(state, index, street.booked, emptyStreetPart(), now, Math.max(0, WEEK_LENGTH - weekDay(state)));
}

/** Books the finished days of the week at the shop's size of now, for a save whose bookings cannot be read. */
export function rebookStreetDays(state: GameState): void {
  const street = streetOf(state);
  if (!street) return;
  // A closed day is booked already; before that, today is not.
  const closed = state.phase === 'report' ? 1 : 0;
  const days = Math.min(WEEK_LENGTH, Math.max(0, weekDay(state) - 1 + closed));
  const now = partOf(state, weekIndex(state), street.stories);
  street.booked = emptyStreetPart();
  for (let d = 0; d < days; d++) street.booked = addPart(street.booked, now);
}

/** Guests of these days who met an empty item: they left, or took another one. */
export function stockoutGuests(days: readonly DayStats[]): number {
  let guests = 0;
  for (const d of days) {
    for (const n of Object.values(d.outOfStock)) guests += n ?? 0;
    for (const n of Object.values(d.missedDemand ?? {})) guests += Math.max(0, n ?? 0);
  }
  return Math.round(guests);
}

/** Share of the guests of these days who met an empty item (stockoutGuests over arrivals); 0 without arrivals. */
export function stockoutShare(days: readonly DayStats[]): number {
  const arrived = days.reduce((s, d) => s + d.customersArrived, 0);
  return arrived > 0 ? stockoutGuests(days) / arrived : 0;
}

/**
 * What the week's stories came to, for the report: the way chosen against the
 * best one over the days booked, and the first reason that applies. Call with
 * the scored result, once the last day is booked and while it is still
 * `state.today`. Null in a week without stories.
 */
export function streetResult(state: GameState, result: Omit<WeekResult, 'street'>): StreetResult | null {
  const street = streetOf(state);
  if (!street) return null;
  const days: DayStats[] = [...state.history, state.today].filter((d) => d.day >= state.week!.startedDay);
  const n = days.length;
  const { booked, stories, way } = street;
  const best = bestOf(booked.ways);
  const mine = booked.ways[way ?? 'usual'];
  const capacity = Math.round((booked.capacity / n) * (way === 'hands' ? HANDS_CAPACITY_MULT : 1));
  const wanted = Math.round(mine.guests / n);
  const servedTotal = days.reduce((s, d) => s + d.customersServed, 0);
  const served = Math.round(servedTotal / n);
  const share = stockoutShare(days);
  const rainDays = result.days.filter((d) => d.weather === 'rainy').length;
  const profitShort = Math.max(0, (result.profitTarget ?? 0) - (result.profit ?? 0));

  let reason: StreetReasonCode;
  if (result.cups >= 3) reason = way === best ? 'full_best' : 'full';
  else if (result.stars < result.starsTarget) reason = 'stars_low';
  else if (way !== best && mine.profit < WRONG_WAY_SHARE * booked.ways[best].profit) {
    if (wanted < capacity) reason = 'wrong_few_guests';
    else if (best === 'high') reason = 'wrong_price_low';
    else reason = best === 'hands' ? 'wrong_need_hands' : 'wrong_other';
  } else if (share > STOCKOUT_SHARE) reason = 'stockout';
  else if (served < UNDERSERVED_SHARE * Math.min(wanted, capacity)) reason = 'underserved';
  else if (rainDays >= RAIN_DAYS_MIN && wanted < RAIN_DEMAND_MULT * capacity) reason = 'rain';
  else reason = 'profit_short';

  return {
    stories: [...stories],
    way,
    best,
    reason,
    capacity,
    wanted,
    served,
    profitPerGuest: servedTotal > 0 ? Math.round((result.profit ?? 0) / servedTotal) : 0,
    stockouts: stockoutGuests(days),
    stockoutShare: Math.round(share * 1000) / 1000,
    rainDays,
    profitShort,
  };
}

/** Stories of the week after the running one, for the end of this week; empty with the rule off. */
export function nextWeekStories(state: GameState): StreetStoryId[] {
  return streetStoriesOn(state) ? weekStories(state.seed, weekIndex(state) + 1) : [];
}
