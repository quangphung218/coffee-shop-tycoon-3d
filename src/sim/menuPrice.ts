import { getMenuItem, MENU } from './data/menu';
import { bookedGroupItem, canChangePolicy, pricePremium } from './policies';
import { msg, notify, type Message } from './notify';
import type { GameState, MenuItemId } from './types';

/**
 * Per-item prices (#131). Each menu entry carries its own price, set in
 * preparation within ITEM_PRICE_MIN_RATIO..ITEM_PRICE_MAX_RATIO of the item's
 * base price in ITEM_PRICE_STEP steps. The price policy (Mức giá) still
 * multiplies it at the till. Every item at its base price plays exactly as
 * before: each multiplier below is exactly 1 there, with no RNG roll added.
 */

/** Lowest price, as a share of the item's base price. */
export const ITEM_PRICE_MIN_RATIO = 0.7;
/** Highest price, as a share of the item's base price. */
export const ITEM_PRICE_MAX_RATIO = 1.5;
/** Prices move in whole steps of this many đồng. */
export const ITEM_PRICE_STEP = 1000;
/**
 * Demand elasticity of one item: at `ratio` × its base price it is wanted
 * `ratio^-ITEM_PRICE_ELASTICITY` times as much in the order mix and as a
 * food added to a drink.
 */
export const ITEM_PRICE_ELASTICITY = 1.5;
/**
 * Elasticity of the crowd to the menu's average price ratio (menuPriceArrivalMult).
 * Steeper than one item's: a shop already full loses few sales to fewer
 * arrivals, and at 1.5 every item at 130-150% still won 3 cups in 30-48% of
 * weeks 9-40 on Easy (b_steady2 1%); at 2 it is 2-12% (#131, tests/longsim).
 */
export const MENU_PRICE_ARRIVAL_ELASTICITY = 2;
/** Price ratio above which customers ordering the item may walk out at the counter. */
export const ITEM_WALKOUT_FROM_RATIO = 1.3;
/** Walk-out chance at ITEM_PRICE_MAX_RATIO in a shop with no premium; grows linearly from 0 at ITEM_WALKOUT_FROM_RATIO. */
export const ITEM_WALKOUT_MAX = 0.08;

/** Lowest and highest price the item can be set to, in đồng, on ITEM_PRICE_STEP. */
export function itemPriceBand(id: MenuItemId): { min: number; max: number; base: number } {
  const base = getMenuItem(id).price;
  return {
    min: Math.ceil((base * ITEM_PRICE_MIN_RATIO) / ITEM_PRICE_STEP) * ITEM_PRICE_STEP,
    max: Math.floor((base * ITEM_PRICE_MAX_RATIO) / ITEM_PRICE_STEP) * ITEM_PRICE_STEP,
    base,
  };
}

/** True for a whole number of ITEM_PRICE_STEP inside the item's band. */
export function isValidItemPrice(id: MenuItemId, price: number): boolean {
  const { min, max } = itemPriceBand(id);
  return Number.isInteger(price) && price % ITEM_PRICE_STEP === 0 && price >= min && price <= max;
}

/** The nearest valid price: rounded to ITEM_PRICE_STEP, then held inside the band. */
export function clampItemPrice(id: MenuItemId, price: number): number {
  const { min, max } = itemPriceBand(id);
  return Math.min(max, Math.max(min, Math.round(price / ITEM_PRICE_STEP) * ITEM_PRICE_STEP));
}

/** The item's menu price (its base price when the menu has no entry). */
export function itemPrice(state: GameState, id: MenuItemId): number {
  return state.menu.find((m) => m.id === id)?.price ?? getMenuItem(id).price;
}

/** Menu price over base price; exactly 1 at the base price. */
export function itemPriceRatio(state: GameState, id: MenuItemId): number {
  return itemPrice(state, id) / getMenuItem(id).price;
}

/** Demand multiplier of a price ratio: `ratio^-ITEM_PRICE_ELASTICITY`, exactly 1 at ratio 1. */
export function priceDemandMult(ratio: number): number {
  return ratio === 1 ? 1 : Math.pow(ratio, -ITEM_PRICE_ELASTICITY);
}

/** Demand multiplier of the item at its menu price (priceDemandMult). */
export function itemDemandMult(state: GameState, id: MenuItemId): number {
  return priceDemandMult(itemPriceRatio(state, id));
}

/**
 * Stars per 1.0 of the menu's average price ratio above (−) or below (+) the
 * base: the High price policy's −0.2 stars for +15% (PRICE_POLICY), so a menu
 * priced up by hand costs the same stars as the policy would.
 */
export const MENU_PRICE_STARS_PER_RATIO = 0.2 / 0.15;

/**
 * Average price ratio of the enabled items, weighted by popularity; exactly 1
 * while every enabled item is at its base price (and with an empty menu).
 */
export function menuPriceRatio(state: GameState): number {
  let weight = 0;
  let sum = 0;
  for (const m of state.menu) {
    if (!m.enabled) continue;
    const pop = getMenuItem(m.id).popularity;
    weight += pop;
    sum += pop * itemPriceRatio(state, m.id);
  }
  if (weight <= 0 || sum === weight) return 1;
  return sum / weight;
}

/**
 * Arrival multiplier of the menu's prices: `menuPriceRatio^-MENU_PRICE_ARRIVAL_ELASTICITY`.
 * Raising every item by the same share brings fewer customers instead of the
 * same crowd paying more; pricing one item up and another down roughly
 * cancels out. Exactly 1 at base prices.
 */
export function menuPriceArrivalMult(state: GameState): number {
  const ratio = menuPriceRatio(state);
  return ratio === 1 ? 1 : Math.pow(ratio, -MENU_PRICE_ARRIVAL_ELASTICITY);
}

/**
 * Stars the menu's prices add to each review's bonus and to the day score,
 * like the price policy's (priceStarBonus): −MENU_PRICE_STARS_PER_RATIO per
 * 1.0 of menuPriceRatio above 1, + below it. Exactly 0 at base prices.
 */
export function menuPriceStars(state: GameState): number {
  const ratio = menuPriceRatio(state);
  return ratio === 1 ? 0 : -MENU_PRICE_STARS_PER_RATIO * (ratio - 1);
}

/**
 * Chance that a customer ordering the item walks out at the counter over its
 * price: 0 up to ITEM_WALKOUT_FROM_RATIO, then rising to ITEM_WALKOUT_MAX at
 * ITEM_PRICE_MAX_RATIO, shrinking with pricePremium like the High price policy.
 */
export function itemWalkoutChance(state: GameState, id: MenuItemId): number {
  const ratio = itemPriceRatio(state, id);
  if (ratio <= ITEM_WALKOUT_FROM_RATIO) return 0;
  const over = Math.min(1, (ratio - ITEM_WALKOUT_FROM_RATIO) / (ITEM_PRICE_MAX_RATIO - ITEM_WALKOUT_FROM_RATIO));
  return ITEM_WALKOUT_MAX * over * (1 - pricePremium(state));
}

/**
 * Arrival multiplier of the walk-outs of single items: 1 less the average
 * itemWalkoutChance of the enabled items, weighted by popularity. It replaces
 * the walk-out in a week with stories (#268), where a guest who minds a price
 * does not come in. Exactly 1 up to ITEM_WALKOUT_FROM_RATIO.
 */
export function itemWalkoutArrivalMult(state: GameState): number {
  let weight = 0;
  let out = 0;
  for (const m of state.menu) {
    if (!m.enabled) continue;
    const pop = getMenuItem(m.id).popularity * itemDemandMult(state, m.id);
    weight += pop;
    out += pop * itemWalkoutChance(state, m.id);
  }
  return weight > 0 ? 1 - out / weight : 1;
}

/**
 * Walk-out chance at the counter from the price policy (`policy`) and the
 * item's own price together. Returns `policy` itself while the item adds
 * nothing, so a base-priced item rolls exactly as before.
 */
export function combinedWalkout(policy: number, item: number): number {
  if (item === 0) return policy;
  return 1 - (1 - policy) * (1 - item);
}

/** Why no price can be set for the item now (outside preparation, or a group prepaid for it today, #208), or null. */
export function itemPriceLock(state: GameState, id: MenuItemId): Message | null {
  if (!canChangePolicy(state)) return msg('price.prepOnly');
  return bookedGroupItem(state) === id ? msg('price.groupBooked', { item: id }) : null;
}

/** Why the item cannot be set to this price now (itemPriceLock, off the band or its steps), or null. */
export function itemPriceRefusal(state: GameState, id: MenuItemId, price: number): Message | null {
  const lock = itemPriceLock(state, id);
  if (lock) return lock;
  if (!isValidItemPrice(id, price)) {
    const { min, max } = itemPriceBand(id);
    return msg('price.offBand', { item: id, min, max, step: ITEM_PRICE_STEP });
  }
  return null;
}

/**
 * Sets the item's menu price. Refused (false) for an item not on the menu;
 * refused with a notice outside preparation, for the drink a group prepaid
 * today, or for a price off the band or its steps. Prices are booked like policies: a day sells at one price.
 */
export function setItemPrice(state: GameState, id: MenuItemId, price: number): boolean {
  const entry = state.menu.find((m) => m.id === id);
  if (!entry || !MENU.some((m) => m.id === id)) return false;
  const refusal = itemPriceRefusal(state, id, price);
  if (refusal) {
    notify(state, 'error', refusal);
    return false;
  }
  entry.price = price;
  return true;
}
