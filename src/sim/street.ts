import {
  SELL_WAYS,
  SELL_WAY_DEFS,
  STREET_FIRST_WEEK,
  STREET_PAIR_FIRST_WEEK,
  STREET_STORIES,
  STREET_STORY_IDS,
  wayArrivalMult,
  wayPriceMult,
  type WayOrUsual,
} from './data/street';
import { msg, notify } from './notify';
import type { GameState, SellWay, StreetStoryId, StreetWeek } from './types';

/**
 * Street stories and the way to sell (#268). A week has them when it holds
 * `week.street`, which only startNextWeek (clock.ts) sets. Every rule reads
 * that block, never the switch, so a week keeps the rules it started with.
 * This module stays light: policies.ts, orders.ts and customers.ts read it on
 * every tick. The goal and the numbers of the Monday screen are in streetWeek.ts.
 */

/** Whether weeks that start in this game get stories: the game's own setting, else the switch. */
export function streetStoriesOn(state: Pick<GameState, 'streetStories'>): boolean {
  return state.streetStories ?? STREET_STORIES;
}

const STORY_SALT = 0x3ad8f1c7;
const SECOND_STORY_SALT = 0x71c5e02d;

/** A stable 32-bit hash of the seed and the week (same mix as the week plan's, own salts); never `state.rngState`. */
function storyHash(seed: number, week: number, salt: number): number {
  let h = ((seed >>> 0) ^ salt ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (week + 0x85ebca6b), 0xc2b2ae35) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h | 1, 0x27d4eb2f) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}

/**
 * Stories of week `index`, the main one first: none before STREET_FIRST_WEEK,
 * two in every odd week from STREET_PAIR_FIRST_WEEK, else one. The main story
 * never repeats that of the week before, so the weeks are drawn in turn from
 * the first one; the result depends on the seed and the index only.
 */
export function weekStories(seed: number, index: number): StreetStoryId[] {
  if (!(index >= STREET_FIRST_WEEK)) return [];
  let main = STREET_STORY_IDS[storyHash(seed, STREET_FIRST_WEEK, STORY_SALT) % STREET_STORY_IDS.length]!;
  const others = (id: StreetStoryId) => STREET_STORY_IDS.filter((s) => s !== id);
  for (let w = STREET_FIRST_WEEK + 1; w <= index; w++) main = others(main)[storyHash(seed, w, STORY_SALT) % 2]!;
  if (index < STREET_PAIR_FIRST_WEEK || index % 2 === 0) return [main];
  return [main, others(main)[storyHash(seed, index, SECOND_STORY_SALT) % 2]!];
}

/** The running week's stories block; null in a week without them. */
export function streetOf(state: Pick<GameState, 'week'>): StreetWeek | null {
  return state.week?.street ?? null;
}

/** The way the shop sells this week, 'usual' when none was picked; null in a week without stories. */
export function sellWayOf(state: GameState): WayOrUsual | null {
  const street = streetOf(state);
  return street ? (street.way ?? 'usual') : null;
}

/** Sell price × of the week's way; null in a week without stories (the price policy counts then). */
export function streetPriceMult(state: GameState): number | null {
  const street = streetOf(state);
  return street ? wayPriceMult(street.way ?? 'usual', street.stories) : null;
}

/** Arrivals × of the week's stories and way; null in a week without stories. */
export function streetArrivalMult(state: GameState): number | null {
  const street = streetOf(state);
  return street ? wayArrivalMult(street.way ?? 'usual', street.stories) : null;
}

/** Work speed × of the player: that of the week's way, 1 in a week without stories. */
export function playerSpeedMult(state: GameState): number {
  const way = sellWayOf(state);
  return way ? SELL_WAY_DEFS[way].speedMult : 1;
}

/**
 * Whether the way to sell can be picked or changed now: in a week with
 * stories, on its first day, before the doors open. A group that prepaid keeps
 * today's price (#208), so accepting one before the pick refuses it for the
 * day; the pick then stays open until the first morning without such a group,
 * or the shop would sell the usual way all week.
 */
export function canSetSellWay(state: GameState): boolean {
  const street = streetOf(state);
  if (!street || state.phase !== 'preparation') return false;
  const first = state.week!.startedDay;
  if (state.day === first) return true;
  const past = state.history.filter((d) => d.day >= first);
  return street.way === null && past.length > 0 && past.every((d) => d.dayEvent?.groupItem !== undefined);
}

/**
 * Picks the week's way to sell. Refused in a week without stories, when
 * canSetSellWay says no, for an unknown way, and once a group prepaid at today's price
 * (#208), as the price policy is.
 */
export function setSellWay(state: GameState, way: SellWay): boolean {
  if (!SELL_WAYS.includes(way) || !canSetSellWay(state)) return false;
  const street = streetOf(state)!;
  if (street.way === way) return true;
  const booked = state.today.dayEvent?.groupItem;
  if (booked) {
    notify(state, 'error', msg('policy.groupBooked', { item: booked }));
    return false;
  }
  street.way = way;
  return true;
}
