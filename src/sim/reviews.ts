import { ASSIST_PATIENCE_MULT } from './data/difficulty';
import { PERSONAS, type Persona } from './data/personas';
import { regularById } from './data/regulars';
import { STAFF_NAMES } from './data/staffNames';
import { UPGRADES, totalUpgradeEffect } from './data/upgrades';
import { RATING_BONUS_SATURATION, priceStarBonus } from './policies';
import { menuPriceStars } from './menuPrice';
import { reviewTextKey, viText } from './messageNames';
import { chance, pick } from './rng';
import type { Customer, GameState, PersonaId, Review, ReviewReason } from './types';

export const MAX_REVIEWS = 30;
/** Share of customers who write a review. Unhappy customers speak up more. */
export const REVIEW_CHANCE = { served: 0.3, angry: 0.6 } as const;
/** Patience share spent waiting under which service counts as fast. */
const FAST_WAIT = 0.35;
/** From this share on the wait is what the visit is remembered by (reviews, and named guests #246). */
export const SLOW_WAIT = 0.65;

export type Experience =
  | { kind: 'served'; waitShare: number; dirtyTable: boolean; persona?: PersonaId; regularId?: string }
  | { kind: 'angry'; reason: 'long_wait' | 'out_of_stock'; persona?: PersonaId; regularId?: string };

/** Chance a connoisseur rewards an extra star when premium coffee gear is in. */
const CONNOISSEUR_GEAR_BONUS = 0.5;

/** How many shared review sentences each reason has (catalogue keys data.review.general.<reason>.<index>). */
const GENERAL_TEXTS: Readonly<Record<ReviewReason, number>> = {
  fast_service: 2,
  tasty: 2,
  nice_decor: 2,
  long_wait: 2,
  out_of_stock: 2,
  dirty_table: 2,
};

/** Sentence list of a review: the persona's own for the reason, else the shared one. */
function reviewTextIds(persona: Persona | null, reason: ReviewReason): string[] {
  const own = persona?.reviewTexts[reason];
  const list = own !== undefined ? persona!.id : 'general';
  return Array.from({ length: own ?? GENERAL_TEXTS[reason] }, (_, i) => `${list}.${reason}.${i}`);
}

/** The Vietnamese sentence of a review sentence id; undefined for an id the catalogue does not know. */
export function reviewViText(textId: string): string | undefined {
  return viText(reviewTextKey(textId));
}

function decorLevels(state: GameState): number {
  return UPGRADES.filter((u) => u.category === 'decor').reduce((s, u) => s + (state.upgrades[u.id] ?? 0), 0);
}

/** True when the shop has a grinder or a better espresso machine; connoisseurs notice. */
function hasPremiumCoffeeGear(state: GameState): boolean {
  return (state.upgrades.grinder ?? 0) > 0 || (state.upgrades.better_machine ?? 0) > 0;
}

/** Stars and the main reason behind them for one customer's visit. */
export function rateExperience(state: GameState, exp: Experience): { stars: number; reason: ReviewReason } {
  if (exp.kind === 'angry') return exp.reason === 'long_wait' ? { stars: 1, reason: 'long_wait' } : { stars: 2, reason: 'out_of_stock' };
  let stars = exp.waitShare < FAST_WAIT ? 5 : exp.waitShare < SLOW_WAIT ? 4 : 3;
  if (exp.dirtyTable) stars -= 1;
  // Upgrades and decor plus the price policy and the menu's own prices (#131): a positive total may add a star, a negative one may take one off.
  const bonus = totalUpgradeEffect(state.upgrades).ratingBonus + priceStarBonus(state) + menuPriceStars(state);
  if (stars < 5 && bonus > 0 && chance(state, Math.min(RATING_BONUS_SATURATION, bonus))) stars += 1;
  else if (stars > 1 && bonus < 0 && chance(state, Math.min(RATING_BONUS_SATURATION, -bonus))) stars -= 1;
  const persona = exp.persona ? PERSONAS[exp.persona] : null;
  if (persona) {
    if (persona.id === 'connoisseur' && hasPremiumCoffeeGear(state) && stars < 5 && chance(state, CONNOISSEUR_GEAR_BONUS)) stars += 1;
    const lean = persona.reviewStrictness;
    if (lean < 0 && stars < 5 && chance(state, Math.min(1, -lean))) stars += 1;
    else if (lean > 0 && stars > 1 && chance(state, Math.min(1, lean))) stars -= 1;
  }
  stars = Math.max(1, Math.min(5, stars));

  let reason: ReviewReason;
  if (exp.dirtyTable) reason = 'dirty_table';
  else if (exp.waitShare >= SLOW_WAIT) reason = 'long_wait';
  else if (decorLevels(state) > 0 && chance(state, 0.5)) reason = 'nice_decor';
  else if (exp.waitShare < FAST_WAIT && chance(state, 0.5)) reason = 'fast_service';
  else reason = 'tasty';
  return { stars, reason };
}

export function addReview(state: GameState, review: Review): void {
  state.reviews.push(review);
  if (state.reviews.length > MAX_REVIEWS) state.reviews.splice(0, state.reviews.length - MAX_REVIEWS);
  state.events.push({ type: 'review', review });
}

/** Builds a review for the visit and keeps it. */
export function writeReview(state: GameState, exp: Experience): Review {
  const { stars, reason } = rateExperience(state, exp);
  const persona = exp.persona ? PERSONAS[exp.persona] : null;
  // One pick over the list, as before the sentence ids (#134): the RNG sequence stays the same.
  const textId = pick(state, reviewTextIds(persona, reason));
  const text = reviewViText(textId) ?? '';
  // Always draw the stand-in author so the RNG sequence is the same with or without a named regular.
  const stranger = pick(state, STAFF_NAMES);
  const author = (exp.regularId && regularById(exp.regularId)?.name) || stranger;
  const review: Review = { day: state.day, stars, text, textId, author, reason };
  addReview(state, review);
  return review;
}

/** Records how the visit went in today's stats, and sometimes leaves a review. */
export function recordExperience(state: GameState, exp: Experience, mayReview = true): void {
  if (exp.kind === 'served') {
    state.today.waitShareSum = (state.today.waitShareSum ?? 0) + exp.waitShare;
    if (exp.dirtyTable) state.today.dirtyTableHits = (state.today.dirtyTableHits ?? 0) + 1;
  }
  if (mayReview && chance(state, REVIEW_CHANCE[exp.kind])) writeReview(state, exp);
}

/** What a customer went through, read right after the served or angry event. */
export function experienceOf(state: GameState, customer: Customer, event: 'served' | 'angry'): Experience {
  if (event === 'angry') {
    return {
      kind: 'angry',
      reason: customer.patience <= 0 ? 'long_wait' : 'out_of_stock',
      persona: customer.persona,
      regularId: customer.regularId,
    };
  }
  // Measured against the patience the customer would have had without the assist (#137),
  // so the assist gives time before they leave but never better stars for the same wait.
  const max = customer.maxPatience;
  const waitShare =
    max <= 0 ? 0 : customer.assisted ? Math.min(1, Math.max(0, ((max - customer.patience) * ASSIST_PATIENCE_MULT) / max)) : Math.min(1, Math.max(0, 1 - customer.patience / max));
  // Served without a seat while a table with free seats was waiting to be cleaned.
  const dirtyTable =
    customer.tableId === null && state.tables.some((t) => t.trash > 0 && t.occupants.length < t.seats);
  return { kind: 'served', waitShare, dirtyTable, persona: customer.persona, regularId: customer.regularId };
}

/**
 * Reads the served and angry events pushed since `fromIndex` (within one tick)
 * and records each customer's experience.
 */
export function recordExperiencesSince(state: GameState, fromIndex: number): void {
  const end = state.events.length;
  for (let i = fromIndex; i < end; i++) {
    const e = state.events[i]!;
    if (e.type !== 'served' && e.type !== 'angry') continue;
    const customer = state.customers.find((c) => c.id === e.customerId);
    if (!customer) continue;
    // The friend a named guest brings (#246) counts in the day's service but writes no review: that would draw from the RNG.
    recordExperience(state, experienceOf(state, customer, e.type), customer.friendOf === undefined);
  }
}
