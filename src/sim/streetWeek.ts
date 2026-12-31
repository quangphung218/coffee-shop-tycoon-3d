import { WEATHER_ARRIVALS, totalSeats } from './customers';
import { DIFFICULTIES } from './data/difficulty';
import { MARKETING } from './data/marketing';
import {
  CAPACITY_BREW_SHARE,
  CAPACITY_PER_SEAT,
  CAPACITY_PER_SERVER,
  GOAL_DEMAND_MULT,
  HANDS_ALONE_CAPACITY_MULT,
  HANDS_CAPACITY_MULT,
  HOUR_CARRY_GUESTS,
  HOUR_MIN_POWER,
  SELL_WAYS,
  SELL_WAY_DEFS,
  SOFT_MIN_POWER,
  STOCKOUT_SHARE,
  STREET_GOAL_DIFFICULTY,
  STREET_GOAL_MIN_PROFIT_SHARE,
  STREET_GOAL_SHARES,
  UNDERSERVED_SHARE,
  WAYS_AND_USUAL,
  WRONG_WAY_SHARE,
  storySet,
  streetSizeMult,
  wayArrivalMult,
  wayPriceMult,
  type DayDemand,
  type WayOrUsual,
} from './data/street';
import { DAY_EVENTS, WEEK_LENGTH, weekGoal } from './data/week';
import { staffOnFloor } from './dayEvents';
import { expectedArrivals, openHours, serviceCapacity, servingsPerGuest } from './demand';
import { dailyRent, totalWages } from './economy';
import { servingCost } from './inventory';
import { getMenuItem } from './data/menu';
import { DEFAULT_POLICIES, upgradePriceMult } from './policies';
import { isUnlocked, weekDay, weekIndex } from './progression';
import { growthSpeedMult } from './staffGrowth';
import { streetOf, streetStoriesOn, weekStories } from './street';
import { rollWeekPlan } from './week';
import type { DayPlan, DayStats, GameState, MenuItemId, SellWay, StreetPart, StreetReasonCode, StreetResult, StreetStoryId, StreetWeek, WeekGoal, WeekResult } from './types';

/**
 * The model of a week with stories (#268): what the shop can serve, what each
 * way to sell would bring, the goal that follows from the best one, the
 * numbers the Monday screen reads and the reason the report gives. Pure reads
 * of the state, but for the functions that keep `week.street` and `week.goal`:
 * refreshStreetGoal, bookStreetDay and rebookStreetDays.
 */

/** A smooth minimum: close to the smallest of the limits, a little under it where they meet. */
function softMin(limits: readonly number[], power: number): number {
  if (limits.some((x) => !(x > 0))) return 0;
  return Math.pow(limits.reduce((sum, x) => sum + Math.pow(x, -power), 0), -1 / power);
}

/**
 * Guests served in a day `guests` want to come in on and that has time for
 * `capacity`, hour by hour: a peak hour brings 2.5 times the guests of a quiet
 * one, so a shop with as many guests as it can serve turns some away at noon
 * and stands idle in the morning. A few of those it had no time for are still
 * in the shop when the hour ends, and are served in the next one.
 */
function servedOf(guests: number, capacity: number): number {
  const hours = openHours();
  const weights = hours.reduce((sum, h) => sum + h.weight, 0);
  let served = 0;
  let waiting = 0;
  for (const { weight } of hours) {
    const wanted = (guests * weight) / weights + waiting;
    const now = softMin([wanted, capacity / hours.length], HOUR_MIN_POWER);
    waiting = Math.min(wanted - now, HOUR_CARRY_GUESTS);
    served += now;
  }
  return served;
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

/** The strongest campaign there is: the goal, the best way and the Monday numbers count it as running, guests and cost. */
function strongestCampaign(): { customerMult: number; costPerDay: number } {
  return MARKETING.map((m) => ({ customerMult: m.customerMult, costPerDay: m.cost / m.days })).reduce((a, b) => (b.customerMult > a.customerMult ? b : a), { customerMult: 1, costPerDay: 0 });
}

/** What the shop is worth on a neutral day, before stories and ways. */
interface ShopSize {
  capacity: number;
  /** Capacity × with 'hands': less without a server. */
  hands: number;
  /** Guests who would come in at the usual price with no story, the strongest campaign on. */
  guests: number;
  /** Takings and ingredient cost of one guest at the usual price, đồng. */
  price: number;
  cost: number;
  wages: number;
  rent: number;
  /** What a day of the strongest campaign costs, đồng. */
  ads: number;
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
  // Without a server the player and the baristas carry the drinks too, and serve fewer. Servers take over up to
  // CAPACITY_PER_SERVER of that work each; past what they can carry, the player still leaves the counter for it.
  const alone = serviceCapacity({ ...s, staff: staffOnFloor(s).filter((m) => m.role !== 'server') }, perGuest);
  const helped = serviceCapacity(s, perGuest);
  const servers = staffOnFloor(s).filter((m) => m.role === 'server').reduce((sum, m) => sum + m.speed * growthSpeedMult(s, m, 'serve'), 0);
  const crew = Math.min(helped, alone + (1 - alone / helped) * CAPACITY_PER_SERVER * servers);
  const campaign = strongestCampaign();
  return {
    capacity: softMin([CAPACITY_BREW_SHARE * crew, CAPACITY_PER_SEAT * totalSeats(s)], SOFT_MIN_POWER),
    hands: HANDS_ALONE_CAPACITY_MULT + (HANDS_CAPACITY_MULT - HANDS_ALONE_CAPACITY_MULT) * Math.min(1, servers),
    guests: (expectedArrivals(s) / WEATHER_ARRIVALS.sunny) * campaign.customerMult,
    price,
    cost,
    wages: totalWages(s),
    rent: dailyRent(s),
    ads: campaign.costPerDay,
  };
}

/** Guests the shop can serve on a neutral day, at the usual pace. "Quán làm kịp khoảng N khách một ngày". */
export function shopCapacity(state: GameState): number {
  return Math.round(sizeOf(state).capacity);
}

/** One way to sell in a week with some stories, for the shop as it is now. */
export interface SellWayOption {
  way: WayOrUsual;
  /** Guests a day who want to come in over the days given, with the strongest campaign on. */
  guests: number;
  /** Guests a day the shop can serve this way: more with 'hands'. */
  capacity: number;
  /** Guests a day served: those of the two that meet hour by hour (servedOf), as a mean of the days given. */
  served: number;
  /**
   * What the day leaves before the usual wages, the rent and the campaign, over the smaller
   * of `guests` and `capacity`, đồng. The Monday screen draws that many heads,
   * so heads times this is in the order of `profit`: a way that loses its
   * guests at noon has less on each head.
   */
  profitPerGuest: number;
  /** Takings of a day, đồng. */
  revenue: number;
  /** Takings of a day less ingredients, wages, rent and the campaign, đồng. */
  profit: number;
}

/** What the calendar does to the guests and to the price of the ingredients on a day; a day without a plan is a plain one. */
function demandOf(day: DayPlan | undefined): DayDemand {
  if (!day) return { arrivals: 1, ingredients: 1 };
  const event = DAY_EVENTS[day.event];
  return { arrivals: WEATHER_ARRIVALS[day.weather] * event.arrivalMult, ingredients: event.ingredientPriceMult };
}

/** The seven days of a plan. Day by day and not as one mean day: a full shop gains nothing from a fair, one short of guests does. */
function demandsOf(plan: readonly DayPlan[]): DayDemand[] {
  return Array.from({ length: WEEK_LENGTH }, (_, i) => demandOf(plan.find((p) => p.day === i + 1)));
}

/** What `way` brings a day, as a mean of `days`. */
function optionOf(size: ShopSize, stories: readonly StreetStoryId[], way: WayOrUsual, days: readonly DayDemand[]): SellWayOption {
  const def = SELL_WAY_DEFS[way];
  const mean = (of: (day: DayDemand) => number): number => days.reduce((sum, day) => sum + of(day), 0) / days.length;
  const plain = size.guests * wayArrivalMult(way, stories);
  const capacity = size.capacity * (way === 'hands' ? size.hands : 1);
  const servedOn = days.map((day) => servedOf(plain * GOAL_DEMAND_MULT * day.arrivals, capacity));
  const served = servedOn.reduce((sum, n) => sum + n, 0) / days.length;
  const ingredients = (days.reduce((sum, day, i) => sum + servedOn[i]! * day.ingredients, 0) / days.length) * size.cost;
  const guests = plain * mean((day) => day.arrivals);
  const extraWages = size.wages * (def.wageMult - 1);
  const revenue = served * size.price * wayPriceMult(way, stories);
  const left = revenue - ingredients - extraWages;
  const heads = Math.min(guests, capacity);
  return {
    way,
    guests,
    capacity,
    served,
    profitPerGuest: heads > 0 ? left / heads : 0,
    revenue,
    profit: left - size.wages - size.rent - size.ads,
  };
}

function optionsOf(size: ShopSize, stories: readonly StreetStoryId[], days: readonly DayDemand[]): Record<WayOrUsual, SellWayOption> {
  return Object.fromEntries(WAYS_AND_USUAL.map((way) => [way, optionOf(size, stories, way, days)])) as Record<WayOrUsual, SellWayOption>;
}

/** The way with the most profit; the first of SELL_WAYS wins a tie. */
function bestOf(ways: Readonly<Record<SellWay, { profit: number }>>): SellWay {
  return SELL_WAYS.reduce((best, way) => (ways[way].profit > ways[best].profit ? way : best), SELL_WAYS[0]!);
}

/** The three ways for the Monday screen over the seven days of the week as its calendar has them, in the order of SELL_WAYS, for the running week's stories or those given. Empty without stories. */
export function sellWayOptions(state: GameState, stories: readonly StreetStoryId[] = streetOf(state)?.stories ?? []): SellWayOption[] {
  if (stories.length === 0) return [];
  const options = optionsOf(sizeOf(state), stories, demandsOf(state.week?.plan ?? []));
  return SELL_WAYS.map((way) => options[way]);
}

/** The way the model counts as the best for the shop as it is now, which sets the goal; null without stories. */
export function bestSellWay(state: GameState, stories: readonly StreetStoryId[] = streetOf(state)?.stories ?? []): SellWay | null {
  return stories.length === 0 ? null : bestOf(optionsOf(sizeOf(state), stories, demandsOf(state.week?.plan ?? [])));
}

/**
 * Parts of the week's goal for the shop as it is now: what each of the days
 * `asked` (from 0) asks for, added up, and the ways over the whole
 * week, the numbers of the Monday screen. The best way is that of the week and
 * not of the day; what the goal asks of it follows each day of the calendar: a
 * week of rain asked as much as a week of fairs, and the weather decided the
 * third cup.
 */
function partsOf(state: GameState, stories: readonly StreetStoryId[], week: readonly DayDemand[]): (from: number, to: number) => StreetPart {
  const size = sizeOf(state);
  const options = optionsOf(size, stories, week);
  const best = options[bestOf(options)];
  const share = STREET_GOAL_SHARES[storySet(stories)] * STREET_GOAL_DIFFICULTY[state.difficulty] * streetSizeMult(best.revenue * WEEK_LENGTH, stories);
  const ways = Object.fromEntries(
    WAYS_AND_USUAL.map((way) => [way, { guests: Math.round(options[way].guests), profit: Math.round(options[way].profit) }]),
  ) as StreetPart['ways'];
  const partOn = (day: DayDemand): StreetPart => {
    const asked = optionOf(size, stories, best.way, [day]);
    const revenue = Math.round(asked.revenue * share);
    return { capacity: Math.round(size.capacity), revenue, profit: Math.max(Math.round(asked.profit * share), Math.round(revenue * STREET_GOAL_MIN_PROFIT_SHARE)), ways };
  };
  return (from, to) => week.slice(from, to).map(partOn).reduce(addPart, emptyStreetPart());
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

/** Targets of the week: its finished days as booked and the days left, each with its own weather. */
function goalOf(state: GameState, index: number, booked: StreetPart, left: StreetPart): WeekGoal {
  return { revenue: toGoalStep(booked.revenue + left.revenue), stars: weekGoal(state.difficulty, index).stars, profit: toGoalStep(booked.profit + left.profit) };
}

/** Stories block and goal of week `index` starting with the shop as it is now; null when the week has no stories. */
export function openStreetWeek(state: GameState, index: number): { street: StreetWeek; goal: WeekGoal } | null {
  const stories = streetStoriesOn(state) ? weekStories(state.seed, index) : [];
  if (stories.length === 0) return null;
  const parts = partsOf(state, stories, demandsOf(rollWeekPlan(state.seed, index)));
  const booked = emptyStreetPart();
  return { street: { stories, way: null, booked }, goal: goalOf(state, index, booked, parts(0, WEEK_LENGTH)) };
}

/**
 * Today's part so far, `now` when it asks for at least as much as the largest
 * seen (an open day counts at the largest shop it had). By revenue and not by
 * capacity: an oven brings dearer guests and a little less room for them, and
 * the day it was bought counted as the shop without it.
 */
function largest(street: StreetWeek, now: StreetPart): StreetPart {
  return street.peak && street.peak.revenue > now.revenue ? street.peak : now;
}

/**
 * Takes one look at the shop and sets the week's goal again: the finished days
 * as booked, today at the largest shop seen since the doors opened, the days
 * left at the size of now. Before the doors open nobody has worked yet: someone
 * hired and let go in the same morning does not count. Called in the morning, at the opening, every open hour and after each
 * purchase, hire or role change. A goal fixed on Monday could be beaten by
 * saving the money and buying everything right after (#268). Does nothing in a
 * week without stories or once the week is scored.
 */
export function refreshStreetGoal(state: GameState): void {
  const street = streetOf(state);
  if (!street || state.week!.result || state.phase === 'report') return;
  const index = weekIndex(state);
  const today = weekDay(state);
  const parts = partsOf(state, street.stories, demandsOf(state.week!.plan));
  const now = parts(today - 1, today);
  // openShop looks once more before it leaves 'preparation': the crew at the opening is where the day starts.
  street.peak = state.phase === 'preparation' ? now : largest(street, now);
  state.week!.goal = goalOf(state, index, street.booked, addPart(street.peak, parts(today, WEEK_LENGTH)));
}

/** Books today at the largest shop seen; call once a day, as it closes and before the week is scored. */
export function bookStreetDay(state: GameState): void {
  const street = streetOf(state);
  if (!street || state.week!.result) return;
  const index = weekIndex(state);
  const today = weekDay(state);
  const parts = partsOf(state, street.stories, demandsOf(state.week!.plan));
  street.booked = addPart(street.booked, largest(street, parts(today - 1, today)));
  delete street.peak;
  state.week!.goal = goalOf(state, index, street.booked, parts(today, WEEK_LENGTH));
}

/** Books the finished days of the week at the shop's size of now, for a save whose bookings cannot be read. */
export function rebookStreetDays(state: GameState): void {
  const street = streetOf(state);
  if (!street) return;
  // A closed day is booked already; before that, today is not.
  const closed = state.phase === 'report' ? 1 : 0;
  const days = Math.min(WEEK_LENGTH, Math.max(0, weekDay(state) - 1 + closed));
  street.booked = partsOf(state, street.stories, demandsOf(state.week!.plan))(0, days);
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
  const capacity = Math.round((booked.capacity / n) * (way === 'hands' ? sizeOf(state).hands : 1));
  const wanted = Math.round(mine.guests / n);
  const servedTotal = days.reduce((s, d) => s + d.customersServed, 0);
  const served = Math.round(servedTotal / n);
  const share = stockoutShare(days);
  const profitShort = Math.max(0, (result.profitTarget ?? 0) - (result.profit ?? 0));

  let reason: StreetReasonCode;
  if (result.cups >= 3) reason = way === best ? 'full_best' : 'full';
  else if (result.stars < result.starsTarget) reason = 'stars_low';
  else if (way !== best && mine.profit < WRONG_WAY_SHARE * booked.ways[best].profit) {
    if (wanted < capacity) reason = 'wrong_few_guests';
    else if (best === 'high') reason = 'wrong_price_low';
    else reason = best === 'hands' ? 'wrong_need_hands' : 'wrong_other';
  } else if (share > STOCKOUT_SHARE) reason = 'stockout';
  else if (served < UNDERSERVED_SHARE * servedOf(wanted, capacity)) reason = 'underserved';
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
    profitShort,
  };
}

/** Stories of the week after the running one, for the end of this week; empty with the rule off. */
export function nextWeekStories(state: GameState): StreetStoryId[] {
  return streetStoriesOn(state) ? weekStories(state.seed, weekIndex(state) + 1) : [];
}
