import { totalUpgradeEffect } from './data/upgrades';
import { priceStarBonus } from './policies';
import { menuPriceStars } from './menuPrice';
import type { DayStats, GameState } from './types';

export { shownRating } from '../i18n/shownRating';

export const MIN_RATING = 1;
export const MAX_RATING = 5;
/** Share of the gap to today's score that the rating moves each day. */
export const RATING_STEP = 0.5;

const WEIGHTS = { served: 0.35, speed: 0.25, clean: 0.2, calm: 0.2 } as const;
/**
 * Share of today's arrivals that must be served before speed and cleanliness
 * count in full (#88). Below it they shrink with the share served, down to 0
 * on a day with nobody served, so serving no one never scores as a fair day.
 */
export const QUALITY_SAMPLE_SHARE = 0.25;

export interface DayQuality {
  /** Served / arrived. */
  serveRate: number;
  /** 1 − average share of patience spent waiting, weighted by how many were served (QUALITY_SAMPLE_SHARE). */
  speed: number;
  /** 1 − share of served customers turned away from dirty seats, weighted the same way. */
  cleanliness: number;
  /** 1 − share of customers who left angry. */
  calm: number;
}

export function dayQuality(stats: DayStats): DayQuality {
  const arrived = Math.max(1, stats.customersArrived);
  const served = Math.max(1, stats.customersServed);
  // No one served means no speed or cleanliness to judge: they count as 0, not as perfect.
  const sample = Math.min(1, stats.customersServed / (QUALITY_SAMPLE_SHARE * arrived));
  return {
    serveRate: stats.customersServed / arrived,
    speed: sample * (1 - Math.min(1, (stats.waitShareSum ?? 0) / served)),
    cleanliness: sample * (1 - Math.min(1, (stats.dirtyTableHits ?? 0) / served)),
    calm: 1 - Math.min(1, stats.customersLost / arrived),
  };
}

/**
 * Star score earned by today's service alone, with upgrade, decor, price
 * policy and menu price (#131) bonuses and today's day event (KOL,
 * inspection; #133), 1..5.
 */
export function dayScore(state: GameState, stats: DayStats = state.today): number {
  const q = dayQuality(stats);
  const quality = WEIGHTS.served * q.serveRate + WEIGHTS.speed * q.speed + WEIGHTS.clean * q.cleanliness + WEIGHTS.calm * q.calm;
  const bonus = totalUpgradeEffect(state.upgrades ?? {}).ratingBonus + priceStarBonus(state) + menuPriceStars(state) + eventStars(stats);
  return clampRating(MIN_RATING + (MAX_RATING - MIN_RATING) * quality + bonus);
}

/**
 * Today's day-event change to the day score (DayEventRun.stars, #133); 0
 * without one, in old saves and for a damaged value. Read here, not imported
 * from dayEvents.ts: that module pulls in the shop layout, which rating.ts
 * must not load ahead of (a load-order cycle broke the nav tests).
 */
export function eventStars(stats: Pick<DayStats, 'dayEvent'>): number {
  const stars = stats.dayEvent?.stars;
  return typeof stars === 'number' && Number.isFinite(stars) ? stars : 0;
}

export function clampRating(r: number): number {
  return Math.min(MAX_RATING, Math.max(MIN_RATING, r));
}

/** `from` moved halfway toward today's score, rounded to 0.01; unchanged on a day without customers. */
export function nextRating(state: GameState, from: number): number {
  if (state.today.customersArrived <= 0) return from;
  const next = from + (dayScore(state) - from) * RATING_STEP;
  return Math.round(clampRating(next) * 100) / 100;
}

/**
 * Moves the rating halfway toward today's score and records it as ratingEnd.
 * A day without customers leaves it unchanged. Tomorrow's arrivals scale with
 * the rating through arrivalRate in customers.ts.
 */
export function updateRating(state: GameState): number {
  state.rating = nextRating(state, state.rating);
  state.today.ratingEnd = state.rating;
  return state.rating;
}
