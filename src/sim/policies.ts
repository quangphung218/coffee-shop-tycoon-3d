import { totalUpgradeEffect } from './data/upgrades';
import { SELL_WAY_DEFS } from './data/street';
import { msg, notify, type Message } from './notify';
import { playerSpeedMult, sellWayOf, streetArrivalMult, streetOf, streetPriceMult } from './street';
import type { GameState, MenuItemId, PolicyId, PolicyLevel, Policies } from './types';

export const POLICY_LEVELS: readonly PolicyLevel[] = ['low', 'standard', 'high'];

export const DEFAULT_POLICIES: Readonly<Policies> = { price: 'standard', wage: 'standard' };

/** Price policy: sell price multiplier, stars added to each order's review and the day score, arrival multiplier. */
export const PRICE_POLICY: Readonly<Record<PolicyLevel, { priceMult: number; stars: number; arrivals: number }>> = {
  low: { priceMult: 0.9, stars: 0.15, arrivals: 1.06 },
  standard: { priceMult: 1, stars: 0, arrivals: 1 },
  high: { priceMult: 1.15, stars: -0.2, arrivals: 0.86 },
};

/** Wage policy: multiplier on every staff member's daily wage and on their work speed. */
export const WAGE_POLICY: Readonly<Record<PolicyLevel, { wageMult: number; speedMult: number }>> = {
  low: { wageMult: 0.85, speedMult: 0.88 },
  standard: { wageMult: 1, speedMult: 1 },
  high: { wageMult: 1.2, speedMult: 1.12 },
};

/** Level of a policy; saves without policies play at standard. */
export function policyLevel(state: GameState, policy: PolicyId): PolicyLevel {
  return state.policies?.[policy] ?? DEFAULT_POLICIES[policy];
}

/**
 * +sao (upgrade ratingBonus) at which its other uses are full: a review's
 * extra-star chance (reviews.ts) and the high-price premium (policies.ts) both
 * stop growing here, and a well-run day already scores 5 (#89). Past it the
 * +sao brings arrivals (ratingBonusAppeal) and a higher sell price (ratingBonusPrice).
 */
export const RATING_BONUS_SATURATION = 0.5;
/** Most extra arrivals the +sao past saturation can bring (+15%). */
export const EXCESS_BONUS_APPEAL_MAX = 0.15;
/** +sao past saturation that brings about 63% of EXCESS_BONUS_APPEAL_MAX. */
export const EXCESS_BONUS_APPEAL_SCALE = 2;

/**
 * Extra appeal (share of arrivals, added to the upgrades' appeal) from the
 * +sao past RATING_BONUS_SATURATION: 0 up to it, then rising with diminishing
 * returns toward EXCESS_BONUS_APPEAL_MAX, so every further +sao level still
 * brings customers (#89).
 */
export function ratingBonusAppeal(ratingBonus: number): number {
  const excess = Math.max(0, ratingBonus - RATING_BONUS_SATURATION);
  return EXCESS_BONUS_APPEAL_MAX * (1 - Math.exp(-excess / EXCESS_BONUS_APPEAL_SCALE));
}

/** Most extra sell price the +sao past saturation can add (+3.5%; 4% leaves the E-05 spender short of things to buy in week 3). */
export const EXCESS_BONUS_PRICE_MAX = 0.035;
/** +sao past saturation at which the extra sell price reaches EXCESS_BONUS_PRICE_MAX. */
export const EXCESS_BONUS_PRICE_FULL = 1.0;

/**
 * Extra sell price (share of the price) from the +sao past
 * RATING_BONUS_SATURATION: 0 up to it, then the same amount for every further
 * +sao up to EXCESS_BONUS_PRICE_FULL past it. A shop that is already full
 * cannot turn ratingBonusAppeal's extra arrivals into sales, but it still
 * earns this on every cup (#89).
 */
export function ratingBonusPrice(ratingBonus: number): number {
  const excess = Math.max(0, ratingBonus - RATING_BONUS_SATURATION);
  return EXCESS_BONUS_PRICE_MAX * Math.min(1, excess / EXCESS_BONUS_PRICE_FULL);
}

/** Sell price multiplier of the owned upgrades: their price bonus (E-05 premium levels and decor) times the +sao past saturation (ratingBonusPrice). */
export function upgradePriceMult(state: GameState): number {
  const effect = totalUpgradeEffect(state.upgrades ?? {});
  return (1 + effect.priceBonus) * (1 + ratingBonusPrice(effect.ratingBonus));
}

/** Sell price multiplier: the price policy, or the way to sell in a week with stories (#268), times the upgrades' (upgradePriceMult). */
export function sellPriceMult(state: GameState): number {
  return (streetPriceMult(state) ?? PRICE_POLICY[policyLevel(state, 'price')].priceMult) * upgradePriceMult(state);
}

/** Stars of the price policy; the ways to sell of a week with stories (#268) move none. */
export function priceStarBonus(state: GameState): number {
  if (streetOf(state)) return 0;
  return PRICE_POLICY[policyLevel(state, 'price')].stars;
}

/** Share of customers who see the high prices at the counter and walk out without ordering, in a shop with no premium. */
export const HIGH_PRICE_WALKOUT = 0.11;
/** Rating above which customers start to accept high prices. */
export const PREMIUM_FROM_RATING = 4;
/** Premium per star of rating above PREMIUM_FROM_RATING. */
export const PREMIUM_PER_RATING_STAR = 1;
/** Premium per star of upgrade rating bonus (espresso machine, grinder, decor). */
export const PREMIUM_PER_GEAR_STAR = 2;

/**
 * How far a shop known for quality makes high prices acceptable, 0..1: from
 * the rating above PREMIUM_FROM_RATING and the upgrades' rating bonus. At 1
 * high prices cost no arrivals and no walk-outs.
 */
export function pricePremium(state: GameState): number {
  const stars = Math.max(0, state.rating - PREMIUM_FROM_RATING) * PREMIUM_PER_RATING_STAR;
  const gear = totalUpgradeEffect(state.upgrades ?? {}).ratingBonus * PREMIUM_PER_GEAR_STAR;
  return Math.min(1, stars + gear);
}

/**
 * Arrival multiplier of the price policy; the high-price loss shrinks with
 * pricePremium. In a week with stories (#268) it is that of the stories and
 * the way to sell, and pricePremium does not count.
 */
export function priceArrivalMult(state: GameState): number {
  const street = streetArrivalMult(state);
  if (street !== null) return street;
  const level = policyLevel(state, 'price');
  const base = PRICE_POLICY[level].arrivals;
  if (level !== 'high') return base;
  return base + (1 - base) * pricePremium(state);
}

/**
 * Chance that a customer walks out at the counter over the price: only at high
 * prices, shrinking with pricePremium. None in a week with stories (#268): a
 * guest who minds the price does not come in.
 */
export function priceWalkoutChance(state: GameState): number {
  if (streetOf(state)) return 0;
  if (policyLevel(state, 'price') !== 'high') return 0;
  return HIGH_PRICE_WALKOUT * (1 - pricePremium(state));
}

export function wageMult(state: GameState): number {
  const way = sellWayOf(state);
  if (way) return SELL_WAY_DEFS[way].wageMult;
  return WAGE_POLICY[policyLevel(state, 'wage')].wageMult;
}

export function staffSpeedMult(state: GameState): number {
  if (streetOf(state)) return playerSpeedMult(state);
  return WAGE_POLICY[policyLevel(state, 'wage')].speedMult;
}

/**
 * Policies change only while preparing: work speed applies minute by minute
 * but wages and the star bonus are booked at the end of the day, so a switch
 * mid-day would get the upside of one level and pay the price of another.
 */
export function canChangePolicy(state: GameState): boolean {
  return state.phase === 'preparation';
}

/**
 * The drink today's accepted group booking prepaid (#133), or null. Read from
 * the day's tally (saved, and new every day), so no import of dayEvents.
 */
export function bookedGroupItem(state: GameState): MenuItemId | null {
  return state.today.dayEvent?.groupItem ?? null;
}

/**
 * Why a policy cannot change now, or null: outside preparation, and for the
 * price once a group prepaid at today's price (#208: a day sells at one price).
 */
export function policyRefusal(state: GameState, policy: PolicyId): Message | null {
  if (!canChangePolicy(state)) return msg('policy.prepOnly');
  const item = policy === 'price' ? bookedGroupItem(state) : null;
  return item ? msg('policy.groupBooked', { item }) : null;
}

/**
 * Sets a policy level. Refused for an unknown policy or level, in a week with
 * stories (#268), whose way to sell replaces both policies, and (with a notice)
 * while policyRefusal gives a reason.
 */
export function setPolicy(state: GameState, policy: PolicyId, level: PolicyLevel): boolean {
  if (!(policy in DEFAULT_POLICIES) || !POLICY_LEVELS.includes(level) || streetOf(state)) return false;
  const refusal = policyRefusal(state, policy);
  if (refusal) {
    notify(state, 'error', refusal);
    return false;
  }
  state.policies = { ...DEFAULT_POLICIES, ...state.policies, [policy]: level };
  if (policy === 'price') {
    // Setting High again restarts the count; Low and Standard never expire.
    if (level === 'high') state.highPriceSinceDay = state.day;
    else delete state.highPriceSinceDay;
    delete state.highPriceEndedDay;
  }
  if (policy === 'wage') {
    // E-29: same rule as the price. Setting High again restarts the count.
    if (level === 'high') state.highWageSinceDay = state.day;
    else delete state.highWageSinceDay;
    delete state.highWageEndedDay;
  }
  return true;
}

/** Puts both policies back to standard, with no notice: a week with stories (#268) starts, and its way to sell replaces them. */
export function clearPolicies(state: GameState): void {
  if (state.policies) state.policies = { ...DEFAULT_POLICIES };
  delete state.highPriceSinceDay;
  delete state.highPriceEndedDay;
  delete state.highWageSinceDay;
  delete state.highWageEndedDay;
}

/** In-game days the High price policy lasts before it reverts to Standard (E-28). */
export const HIGH_PRICE_DAYS = 7;

/** Days of High price left, today included (HIGH_PRICE_DAYS on the day it is set), or null while the price is not High. */
export function highPriceDaysLeft(state: GameState): number | null {
  if (policyLevel(state, 'price') !== 'high') return null;
  const since = typeof state.highPriceSinceDay === 'number' ? state.highPriceSinceDay : state.day;
  return Math.max(1, Math.min(HIGH_PRICE_DAYS, HIGH_PRICE_DAYS - (state.day - since)));
}

/** True on the day the High price ran out while the price is still not High again. */
export function highPriceJustEnded(state: GameState): boolean {
  return state.highPriceEndedDay === state.day && policyLevel(state, 'price') !== 'high';
}

/**
 * Reverts the High price policy to Standard once it has run HIGH_PRICE_DAYS
 * days: set on day D, it holds days D..D+6 and is Standard from day D+7. Call
 * when a new day starts. A High price without a start day (a save that slipped
 * past migration) starts its count today. Returns true when it reverted.
 */
export function expireHighPrice(state: GameState): boolean {
  if (policyLevel(state, 'price') !== 'high') {
    delete state.highPriceSinceDay;
    return false;
  }
  if (typeof state.highPriceSinceDay !== 'number') {
    state.highPriceSinceDay = state.day;
    return false;
  }
  if (state.day - state.highPriceSinceDay < HIGH_PRICE_DAYS) return false;
  state.policies = { ...DEFAULT_POLICIES, ...state.policies, price: 'standard' };
  delete state.highPriceSinceDay;
  state.highPriceEndedDay = state.day;
  notify(state, 'info', msg('policy.highPriceEnded', { days: HIGH_PRICE_DAYS }));
  return true;
}

/** In-game days the High wage policy lasts before it reverts to Standard (E-29, same rule as HIGH_PRICE_DAYS). */
export const HIGH_WAGE_DAYS = 7;

/** Days of High wage left, today included (HIGH_WAGE_DAYS on the day it is set), or null while the wage is not High. */
export function highWageDaysLeft(state: GameState): number | null {
  if (policyLevel(state, 'wage') !== 'high') return null;
  const since = typeof state.highWageSinceDay === 'number' ? state.highWageSinceDay : state.day;
  return Math.max(1, Math.min(HIGH_WAGE_DAYS, HIGH_WAGE_DAYS - (state.day - since)));
}

/** True on the day the High wage ran out while the wage is still not High again. */
export function highWageJustEnded(state: GameState): boolean {
  return state.highWageEndedDay === state.day && policyLevel(state, 'wage') !== 'high';
}

/**
 * Reverts the High wage policy to Standard once it has run HIGH_WAGE_DAYS
 * days: set on day D, it holds days D..D+6 and is Standard from day D+7. Call
 * when a new day starts. Low and Standard never expire. A High wage without a
 * start day starts its count today. Re-set it with setPolicy(state, 'wage',
 * 'high'). Returns true when it reverted.
 */
export function expireHighWage(state: GameState): boolean {
  if (policyLevel(state, 'wage') !== 'high') {
    delete state.highWageSinceDay;
    return false;
  }
  if (typeof state.highWageSinceDay !== 'number') {
    state.highWageSinceDay = state.day;
    return false;
  }
  if (state.day - state.highWageSinceDay < HIGH_WAGE_DAYS) return false;
  state.policies = { ...DEFAULT_POLICIES, ...state.policies, wage: 'standard' };
  delete state.highWageSinceDay;
  state.highWageEndedDay = state.day;
  notify(state, 'info', msg('policy.highWageEnded', { days: HIGH_WAGE_DAYS }));
  return true;
}
