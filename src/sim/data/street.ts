import type { Difficulty, SellWay, StreetReasonCode, StreetStoryId } from '../types';

/**
 * Numbers of the street stories (#268): what each story does to the guests,
 * what each way to sell changes, and what a week asks for. The rules that
 * read them are in src/sim/street.ts and src/sim/streetWeek.ts; measured in
 * docs/reports/street-stories.md.
 */

/**
 * The switch of the whole rule: stories, ways to sell and the goal by the size
 * of the shop. Off, every game plays exactly as before. It is read once, when
 * a week starts (streetStoriesOn), so a week already under way keeps its rules.
 * `GameState.streetStories` overrides it for one game (tests and previews).
 */
export const STREET_STORIES = false;

/** First week with a story. */
export const STREET_FIRST_WEEK = 3;
/** First week with two stories; from it every odd week has two. */
export const STREET_PAIR_FIRST_WEEK = 5;

/** Order of the stories in the draw: keep it, or every game gets other stories. */
export const STREET_STORY_IDS: readonly StreetStoryId[] = ['rival', 'rush', 'feast'];

/** Order of the ways to sell, as the player reads them; the first wins a tie. */
export const SELL_WAYS: readonly SellWay[] = ['soft', 'high', 'hands'];

/** A way to sell, or 'usual': the usual price and crew of a player who picked none. */
export type WayOrUsual = SellWay | 'usual';
export const WAYS_AND_USUAL: readonly WayOrUsual[] = [...SELL_WAYS, 'usual'];

/** Every reason the report can give, in the order they are tried (streetResult). */
export const STREET_REASONS: readonly StreetReasonCode[] = ['full_best', 'full', 'stars_low', 'wrong_few_guests', 'wrong_price_low', 'wrong_need_hands', 'wrong_other', 'stockout', 'underserved', 'rain', 'profit_short'];

export interface SellWayDef {
  /** Multiplier on every sell price. */
  priceMult: number;
  /** Multiplier on arrivals, besides the share of guests who accept the price. */
  arrivals: number;
  /** Multiplier on the work speed of the staff and of the player. */
  speedMult: number;
  /** Multiplier on every wage. */
  wageMult: number;
}

export const SELL_WAY_DEFS: Readonly<Record<WayOrUsual, SellWayDef>> = {
  soft: { priceMult: 0.9, arrivals: 1.06, speedMult: 1, wageMult: 1 },
  high: { priceMult: 1.15, arrivals: 1, speedMult: 1, wageMult: 1 },
  hands: { priceMult: 1, arrivals: 1, speedMult: 1.3, wageMult: 1.5 },
  usual: { priceMult: 1, arrivals: 1, speedMult: 1, wageMult: 1 },
};

/** Price multiplier of 'high' in a week with `feast`, in place of its own. */
export const FEAST_HIGH_PRICE_MULT = 1.6;

/** Arrivals × in a week with the story. */
export const STORY_ARRIVALS: Readonly<Record<StreetStoryId, number>> = { rival: 1, rush: 1.8, feast: 1 };

type PriceLevel = 'soft' | 'usual' | 'high';

/**
 * Share of the guests who come in at each price, in a week with this story
 * alone. The trial of the issue had 0.35 for the usual price under `rival`: a
 * casual player on Hard, who never picks a way, then got no cup in nearly
 * every such week.
 */
export const STORY_SHARES: Readonly<Record<StreetStoryId, Readonly<Record<PriceLevel, number>>>> = {
  rival: { soft: 1, usual: 0.44, high: 0.06 },
  rush: { soft: 1, usual: 1, high: 0.12 },
  feast: { soft: 1, usual: 1, high: 1 },
};
/** `rival` in a week with a second story (0.26 at the usual price in the issue). */
export const RIVAL_PAIR_SHARES: Readonly<Record<PriceLevel, number>> = { soft: 1, usual: 0.32, high: 0.06 };
/**
 * Share of the guests who never look at the price in a pair with `feast`. At
 * the 0.2 of the issue 'high' was the best way of a large shop in both pairs
 * with `feast`: 63 to 78% of its two-story weeks.
 */
export const FEAST_PAIR_CAREFREE = 0.18;

/**
 * Share of serviceCapacity a shop keeps up over a whole day. With the 0.97 and
 * the 475 of the issue the good player earned 1.10 to 1.17 times the profit of
 * the model in a full shop and 1.04 times in one short of guests, so the model
 * leaned to the ways that leave the shop half empty. Both numbers are 1.12
 * times those of the issue: every way then earns about what the model says.
 */
export const CAPACITY_BREW_SHARE = 1.09;
/** Guests a day one server at speed 1 can carry drinks to. */
export const CAPACITY_PER_SERVER = 530;
/** Power of the soft minimum between two limits: the higher, the closer to the smaller one. */
export const SOFT_MIN_POWER = 4;
/**
 * Capacity × with 'hands'. Measured, not read off speedMult: a full shop serves
 * about 1.17 times its capacity at the usual pace, and 1.01 times 1.42 of it
 * (the number of the issue) with 'hands', so 1.42 × 1.01 / 1.17. At 1.42 the
 * Monday numbers and the goal promised a profit no shop could make, and a
 * `rush` week was all but lost.
 */
export const HANDS_CAPACITY_MULT = 1.23;
/**
 * Demand × in the goal, over a neutral day. The trial of the issue had 1.2, for
 * fairs and hot days. A shop short of guests serves about 0.9 of a neutral
 * day's, so those weeks asked for far more than the weeks of a full shop, and
 * the way the goal took as best was not always the one the Monday numbers show.
 */
export const GOAL_DEMAND_MULT = 1;

/**
 * Share of the best way's week the goal asks for, by the week's story or pair
 * (storySet). Over 1: the player helps, fairs come. One share for every story
 * gave 3 cups in 5% of the `rush` weeks and 94% of the `rival` ones. 1% of the
 * goal is worth about 6 points of that share, so keep the third digit.
 */
export const STREET_GOAL_SHARES: Readonly<Record<StorySet, number>> = {
  feast: 1.075,
  rival: 1.085,
  rush: 1.065,
  'feast+rival': 0.99,
  'feast+rush': 0.94,
  'rival+rush': 0.945,
};
/** The same × in the weeks before STREET_PAIR_FIRST_WEEK. */
export const STREET_GOAL_EARLY_MULT = 1.02;
export const STREET_GOAL_DIFFICULTY: Readonly<Record<Difficulty, number>> = { easy: 0.85, normal: 1, hard: 1.04 };
/**
 * Week revenue from which a larger shop is asked for more than its size, and
 * the power of that by the number of stories. A small shop earns about 0.88
 * of what the model says and the good player's about 1.00, so without it a
 * small one never got 3 cups. In a pair the power is higher: there the best
 * way of a small shop is another one than that of a large shop, and picking it
 * has to be worth the third cup. The trial of the issue asked large shops for
 * less (-0.08).
 */
export const STREET_GOAL_BIG_REVENUE = 100_000_000;
export const STREET_GOAL_BIG_POWER: Readonly<Record<1 | 2, number>> = { 1: 0.06, 2: 0.12 };
/** Least profit asked for, as a share of the revenue asked for: a shop whose best way loses money still has a goal. */
export const STREET_GOAL_MIN_PROFIT_SHARE = 0.1;

/** Share of the best way's profit under which a way counts as the wrong one. */
export const WRONG_WAY_SHARE = 0.93;
/** Share of the guests who met an empty item from which the report blames the stock. */
export const STOCKOUT_SHARE = 0.05;
/** Share of the guests the shop could serve below which the report blames the service. */
export const UNDERSERVED_SHARE = 0.85;
/** Rain days from which the report blames the rain, in a week whose demand is below RAIN_DEMAND_MULT × the capacity. */
export const RAIN_DAYS_MIN = 3;
export const RAIN_DEMAND_MULT = 1.2;

/** A story alone, or a pair whatever its order. */
export type StorySet = StreetStoryId | 'feast+rival' | 'feast+rush' | 'rival+rush';

export function storySet(stories: readonly StreetStoryId[]): StorySet {
  return [...stories].sort().join('+') as StorySet;
}

/** Share the goal of week `index` asks of the best way's week, for a shop below STREET_GOAL_BIG_REVENUE. */
export function streetGoalShare(index: number, stories: readonly StreetStoryId[]): number {
  return STREET_GOAL_SHARES[storySet(stories)] * (index < STREET_PAIR_FIRST_WEEK ? STREET_GOAL_EARLY_MULT : 1);
}

/** Goal × of a shop whose best way takes `weekRevenue` in the week. */
export function streetSizeMult(weekRevenue: number, stories: readonly StreetStoryId[]): number {
  return Math.pow(Math.max(1, weekRevenue / STREET_GOAL_BIG_REVENUE), STREET_GOAL_BIG_POWER[stories.length >= 2 ? 2 : 1]);
}

/** Price multiplier of a way in a week with these stories. */
export function wayPriceMult(way: WayOrUsual, stories: readonly StreetStoryId[]): number {
  return way === 'high' && stories.includes('feast') ? FEAST_HIGH_PRICE_MULT : SELL_WAY_DEFS[way].priceMult;
}

/**
 * Share of the guests on the street who come in at the price of `way`. In a
 * pair the two shares multiply; with `feast` FEAST_PAIR_CAREFREE of the
 * guests come in whatever the price.
 */
export function guestShare(way: WayOrUsual, stories: readonly StreetStoryId[]): number {
  const price: PriceLevel = way === 'hands' ? 'usual' : way;
  const pair = stories.length > 1;
  const share = stories.reduce((s, id) => s * (pair && id === 'rival' ? RIVAL_PAIR_SHARES : STORY_SHARES[id])[price], 1);
  return pair && stories.includes('feast') ? FEAST_PAIR_CAREFREE + (1 - FEAST_PAIR_CAREFREE) * share : share;
}

/** Arrivals × of a way in a week with these stories: the crowd, the way's own pull and the share who accept the price. */
export function wayArrivalMult(way: WayOrUsual, stories: readonly StreetStoryId[]): number {
  return stories.reduce((s, id) => s * STORY_ARRIVALS[id], 1) * SELL_WAY_DEFS[way].arrivals * guestShare(way, stories);
}
