import { rollWeather } from './customers';
import {
  DAY_EVENTS,
  NEW_EVENTS_FIRST_WEEK,
  SCALED_GOAL_MIN_LEVEL,
  SIZE_GOAL_FIRST_WEEK,
  WEEK_GOALS,
  WEEK_GOAL_BASE,
  WEEK_LENGTH,
  goalProfitTarget,
  scaledWeekGoal,
  sizeGoalRowIndex,
  sizeGoalTargets,
  upgradeAmortizeWeeks,
  weekGoal,
  type SizeGoalExtra,
} from './data/week';
import { UPGRADES } from './data/upgrades';
import { profit } from './economy';
import { weekDay, weekIndex } from './progression';
import { shownRating } from './rating';
import { weightedIndex, type RngHolder } from './rng';
import { openStreetWeek, streetResult } from './streetWeek';
import type { DayEventId, DayPlan, DayStats, GameState, StreetWeek, WeekGoal, WeekResult, WeekSummary } from './types';

type RolledEvent = Exclude<DayEventId, 'grand_opening'>;

/**
 * Draw weights of the events on the rolled days of weeks 1 and 2; the grand
 * opening is day 1 of week 1 only. Key order is part of the draw: keep it.
 */
const EVENT_WEIGHTS: Readonly<Partial<Record<RolledEvent, number>>> = {
  none: 0.4,
  fair: 0.3,
  supplier_hike: 0.3,
};

/**
 * #133: draw weights from week NEW_EVENTS_FIRST_WEEK, with the six new
 * events. Fair and supplier hike keep most of their days (2.7 a week each
 * under the week 1–2 rules, about 2.4 here over weeks 3–40 of seeds 1, 42,
 * 7, 2026), so the week's takings and costs, which the goals and the
 * sim:long bands were tuned on, move little; the new events take the plain
 * days, about two a week.
 */
export const LATE_EVENT_WEIGHTS: Readonly<Record<RolledEvent, number>> = {
  none: 0.04,
  fair: 0.37,
  supplier_hike: 0.37,
  power_cut: 0.05,
  influencer: 0.05,
  health_inspection: 0.05,
  group_booking: 0.03,
  street_festival_stall: 0.02,
  bulk_offer: 0.02,
};

/** The events of the #133 deck, the ones a late week must hold at least one of. */
const NEW_EVENTS: ReadonlySet<DayEventId> = new Set(
  (Object.keys(LATE_EVENT_WEIGHTS) as RolledEvent[]).filter((e) => e !== 'none' && e !== 'fair' && e !== 'supplier_hike'),
);

/** Whole-week draws tried before falling back to FALLBACK_PLAN. */
const MAX_ATTEMPTS = 64;

/** Valid week used if no draw passes the rules (practically never). */
const FALLBACK_PLAN: readonly DayPlan[] = [
  { day: 1, weather: 'sunny', event: 'grand_opening' },
  { day: 2, weather: 'rainy', event: 'none' },
  { day: 3, weather: 'sunny', event: 'fair' },
  { day: 4, weather: 'hot', event: 'supplier_hike' },
  { day: 5, weather: 'hot', event: 'none' },
  { day: 6, weather: 'rainy', event: 'fair' },
  { day: 7, weather: 'sunny', event: 'supplier_hike' },
];

/** Day 1 of FALLBACK_PLAN from week 2 on, when there is no grand opening. */
const FALLBACK_LATER_DAY1: DayPlan = { day: 1, weather: 'hot', event: 'none' };

/**
 * #133: two valid late weeks with different event sets, used by week parity
 * when no draw passes the rules; the other one when the previous week has the
 * same set.
 */
const LATE_FALLBACKS: readonly (readonly DayPlan[])[] = [
  [
    { day: 1, weather: 'hot', event: 'none' },
    { day: 2, weather: 'rainy', event: 'power_cut' },
    { day: 3, weather: 'sunny', event: 'fair' },
    { day: 4, weather: 'hot', event: 'supplier_hike' },
    { day: 5, weather: 'hot', event: 'none' },
    { day: 6, weather: 'rainy', event: 'fair' },
    { day: 7, weather: 'sunny', event: 'influencer' },
  ],
  [
    { day: 1, weather: 'hot', event: 'none' },
    { day: 2, weather: 'rainy', event: 'health_inspection' },
    { day: 3, weather: 'sunny', event: 'fair' },
    { day: 4, weather: 'hot', event: 'supplier_hike' },
    { day: 5, weather: 'hot', event: 'none' },
    { day: 6, weather: 'rainy', event: 'fair' },
    { day: 7, weather: 'sunny', event: 'group_booking' },
  ],
];

/** Keeps week draws apart from the daily missions, which hash the same seed and day. */
const WEEK_SALT = 0x5bd1e995;

/** A stable 32-bit hash of the seed and a draw index, independent of the game RNG (same mix as dayHash). */
function planHash(seed: number, index: number): number {
  let h = ((seed >>> 0) ^ WEEK_SALT ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (index + 0x85ebca6b), 0xc2b2ae35) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h | 1, 0x27d4eb2f) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}

/** Seed of the draws for week `weekIndex`: the game seed itself for week 1, so its plan never changes. */
function weekSeed(seed: number, weekIndex: number): number {
  // Negative indices never collide with the draw indices (attempt * WEEK_LENGTH + day).
  return weekIndex <= 1 ? seed : planHash(seed, -weekIndex);
}

/** One day of a draw: weather and event, redrawn until something differs from a plain sunny day. */
function rollDay(seed: number, day: number, attempt: number, weights: Readonly<Partial<Record<RolledEvent, number>>>): DayPlan {
  const rng: RngHolder = { rngState: planHash(seed, attempt * WEEK_LENGTH + day) };
  const events = Object.keys(weights) as RolledEvent[];
  for (;;) {
    const weather = rollWeather(rng);
    const event = events[weightedIndex(rng, events.map((e) => weights[e] ?? 0))] ?? 'none';
    if (weather !== 'sunny' || event !== 'none') return { day, weather, event };
  }
}

/** The events of a week other than 'none', sorted and joined: two weeks with the same key have the same event set. */
export function weekEventSet(plan: readonly DayPlan[]): string {
  return [...new Set(plan.map((p) => p.event).filter((e) => e !== 'none'))].sort().join(',');
}

/**
 * The rules every week plan keeps: day 1 of week 1 is sunny with the grand
 * opening and later weeks have no grand opening, every day has rain, heat or
 * an event, no two days in a row are the same, and the week has at least one
 * rainy day. Weeks 1 and 2 also have at least one fair and one supplier hike.
 * From NEW_EVENTS_FIRST_WEEK (#133) a week has at least one new event instead,
 * and, when the previous week `prev` is given, not the same event set
 * (weekEventSet) as it.
 */
export function isValidWeekPlan(plan: readonly DayPlan[], weekIndex = 1, prev?: readonly DayPlan[]): boolean {
  if (plan.length !== WEEK_LENGTH) return false;
  const first = plan[0];
  if (weekIndex <= 1) {
    if (!first || first.weather !== 'sunny' || first.event !== 'grand_opening') return false;
  } else if (plan.some((p) => p.event === 'grand_opening')) {
    return false;
  }
  for (let i = 0; i < plan.length; i++) {
    const p = plan[i]!;
    if (p.day !== i + 1) return false;
    if (p.weather === 'sunny' && p.event === 'none') return false;
    const prev = plan[i - 1];
    if (prev && prev.weather === p.weather && prev.event === p.event) return false;
  }
  if (!plan.some((p) => p.weather === 'rainy')) return false;
  if (weekIndex < NEW_EVENTS_FIRST_WEEK) return plan.some((p) => p.event === 'fair') && plan.some((p) => p.event === 'supplier_hike');
  if (plan.some((p) => !(p.event in LATE_EVENT_WEIGHTS))) return false;
  if (!plan.some((p) => NEW_EVENTS.has(p.event))) return false;
  return !prev || weekEventSet(prev) !== weekEventSet(plan);
}

/** Plan of week 1 or 2: the draw from before #133, unchanged for every seed. */
function rollEarlyWeek(seed: number, weekIndex: number): DayPlan[] {
  const first = weekIndex <= 1;
  const drawSeed = weekSeed(seed, weekIndex);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const plan: DayPlan[] = first ? [{ day: 1, weather: 'sunny', event: 'grand_opening' }] : [];
    for (let day = plan.length + 1; day <= WEEK_LENGTH; day++) plan.push(rollDay(drawSeed, day, attempt, EVENT_WEIGHTS));
    if (isValidWeekPlan(plan, weekIndex)) return plan;
  }
  return FALLBACK_PLAN.map((p) => (first || p.day !== 1 ? { ...p } : { ...FALLBACK_LATER_DAY1 }));
}

/** Plan of a week from NEW_EVENTS_FIRST_WEEK, drawn against the previous week's plan `prev`. */
function rollLateWeek(seed: number, weekIndex: number, prev: readonly DayPlan[]): DayPlan[] {
  const drawSeed = weekSeed(seed, weekIndex);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const plan: DayPlan[] = [];
    for (let day = 1; day <= WEEK_LENGTH; day++) plan.push(rollDay(drawSeed, day, attempt, LATE_EVENT_WEIGHTS));
    if (isValidWeekPlan(plan, weekIndex, prev)) return plan;
  }
  return lateFallback(weekIndex, prev);
}

/** LATE_FALLBACKS by week parity, or the other one when `prev` has the same event set. */
export function lateFallback(weekIndex: number, prev: readonly DayPlan[]): DayPlan[] {
  let pick = LATE_FALLBACKS[weekIndex % 2]!;
  if (weekEventSet(pick) === weekEventSet(prev)) pick = LATE_FALLBACKS[(weekIndex + 1) % 2]!;
  return pick.map((p) => ({ ...p }));
}

/**
 * Weather and event of each day of week `weekIndex` (from 1). Each day draws
 * from a hash of the seed, the week and the day, never from `state.rngState`;
 * a week that breaks the rules (isValidWeekPlan) is drawn again with the next
 * attempt's hashes. Week 1 opens with the grand opening; later weeks roll day 1 too.
 * From NEW_EVENTS_FIRST_WEEK the rules compare with the previous week, so the
 * weeks from week 2 up to this one are drawn in turn: the plan still depends
 * on the seed and the index only.
 */
export function rollWeekPlan(seed: number, weekIndex = 1): DayPlan[] {
  if (weekIndex < NEW_EVENTS_FIRST_WEEK) return rollEarlyWeek(seed, weekIndex);
  let plan = rollEarlyWeek(seed, NEW_EVENTS_FIRST_WEEK - 1);
  for (let w = NEW_EVENTS_FIRST_WEEK; w <= weekIndex; w++) plan = rollLateWeek(seed, w, plan);
  return plan;
}

/** Plan of today, or null when the game has no week plan or today is outside the week. */
export function todayPlan(state: GameState): DayPlan | null {
  const plan = state.week?.plan;
  if (!plan) return null;
  return plan.find((p) => p.day === weekDay(state)) ?? null;
}

/**
 * Plan of the next day, for the evening's report (#213): the plan
 * startNextDay will find in the morning. After the scored last day it is day 1
 * of the next week. Drawn from hashes of the seed (rollWeekPlan), so it never
 * advances `state.rngState`. Null when the game has no week plan.
 */
export function tomorrowPlan(state: GameState): DayPlan | null {
  const week = state.week;
  if (!week) return null;
  if (week.result) return rollWeekPlan(state.seed, weekIndex(state) + 1)[0] ?? null;
  return week.plan.find((p) => p.day === weekDay(state) + 1) ?? null;
}

/** Today's event multiplier on customer arrivals; 1 without a plan. */
export function dayArrivalMult(state: GameState): number {
  const plan = todayPlan(state);
  return plan ? DAY_EVENTS[plan.event].arrivalMult : 1;
}

/** Score points for reaching the revenue, profit and stars targets. */
export const SCORE_REVENUE = 25;
export const SCORE_PROFIT = 55;
export const SCORE_STARS = 20;

/** Lowest score for each cup count, most cups first. */
const CUP_THRESHOLDS: readonly (readonly [number, number])[] = [
  [90, 3],
  [70, 2],
  [40, 1],
];

export interface WeekScoreInput {
  revenue: number;
  revenueTarget: number;
  /** Week profit: weekProfit of its days. */
  profit: number;
  profitTarget: number;
  stars: number;
  starsTarget: number;
}

/**
 * Score 0..100 of a week from its revenue, profit and stars, each a share of
 * its target capped at 1. A loss scores no profit points.
 */
export function weekScore(w: WeekScoreInput): number {
  const share = (value: number, target: number) => (target > 0 ? Math.min(1, Math.max(0, value) / target) : 1);
  return Math.round(
    SCORE_REVENUE * share(w.revenue, w.revenueTarget) +
      SCORE_PROFIT * share(w.profit, w.profitTarget) +
      SCORE_STARS * share(w.stars, w.starsTarget),
  );
}

/**
 * Profit of a run of days for the week score: the daily profit() (revenue
 * less ingredients, wages and marketing) less `upgradeCharge`, the share of
 * the upgrades and tools bought that this week pays (weekUpgradeCharge).
 * Without it every upgrade bought in these days counts in full.
 */
export function weekProfit(days: readonly DayStats[], upgradeCharge = days.reduce((s, d) => s + d.upgradeCost, 0)): number {
  return days.reduce((s, d) => s + profit(d), 0) - upgradeCharge;
}

/**
 * Upgrade spending the score of the current week counts against its profit.
 *
 * Every week, the first included (E-11), pays an upgrade in
 * upgradeAmortizeWeeks(difficulty) equal parts, the week it is bought and the
 * weeks after: a shop that reinvests its takings no longer scores below one
 * that buys nothing (P23 measured c_spend at 57–62 points against a_basic's
 * 67–71 in week 2, and 85 against 93 in week 1, with the full charge), while
 * spending past what the shop earns still sinks the profit share for the
 * weeks after, so reckless buying keeps scoring low. Two weeks on Easy and
 * Normal, three on Hard (UPGRADE_AMORTIZE_WEEKS_BY_DIFFICULTY).
 * Earlier weeks are read from `state.history`, which keeps more days than the
 * spread needs; a week whose archive row has no upgradeCharge was scored
 * before the spread (week 1 before E-11, later weeks before E-07) and paid its
 * upgrades in full, so it carries nothing.
 * Rounded to whole đồng.
 * A week with stories (#268) pays none of it: its goal grows with the shop
 * instead (refreshStreetGoal).
 */
export function weekUpgradeCharge(state: GameState): number {
  const week = state.week;
  if (!week || week.street) return 0;
  const index = weekIndex(state);
  const lastDay = week.startedDay + week.length - 1;
  const spread = upgradeAmortizeWeeks(state.difficulty);
  let charge = 0;
  for (const d of [...state.history, state.today]) {
    if (d.upgradeCost <= 0 || d.day > lastDay) continue;
    // Weeks follow each other with no gap, so a day before this week falls in week index - ceil(gap / length).
    const bought = d.day >= week.startedDay ? index : index - Math.ceil((week.startedDay - d.day) / week.length);
    if (index - bought < spread && (bought === index || spreadInWeek(state, bought))) {
      charge += d.upgradeCost / spread;
    }
  }
  return Math.round(charge);
}

/** True when week `index` was scored with its upgrades spread (its archive row has upgradeCharge). */
function spreadInWeek(state: GameState, index: number): boolean {
  return state.week?.archive?.some((w) => w.index === index && w.upgradeCharge !== undefined) ?? false;
}

/** Cups 0..3 for a week score. */
export function weekCups(score: number): number {
  return CUP_THRESHOLDS.find(([min]) => score >= min)?.[1] ?? 0;
}

/** True when today is the last day of the week. */
export function isLastWeekDay(state: GameState): boolean {
  return state.week !== undefined && weekDay(state) === state.week.length;
}

/**
 * Scores the week from today's and the earlier week days' stats: revenue and
 * profit (weekProfit) are sums over the week, stars the current rating to one
 * decimal. The profit target is the goal's own profit when set, else it comes
 * from the goal's revenue (goalProfitTarget), so goals stored by older saves
 * score the same way. Call once today's day is
 * settled. Null when the game has no week. A result already stored is never
 * scored again.
 */
export function scoreWeek(state: GameState): WeekResult | null {
  const week = state.week;
  if (!week) return null;
  // Saves made before goals existed keep the targets they were played against.
  const goal = week.goal ?? { revenue: WEEK_GOAL_BASE[state.difficulty], stars: WEEK_GOALS[state.difficulty].stars };
  const profitTarget = goalProfitTarget(state.difficulty, goal);
  const lastDay = week.startedDay + week.length - 1;
  const stats = [...state.history, state.today].filter(
    (d) => d.day >= week.startedDay && d.day <= lastDay,
  );
  const days = stats.map((d) => {
    const day = d.day - week.startedDay + 1;
    const plan = week.plan.find((p) => p.day === day);
    return {
      day,
      revenue: d.revenue,
      customersServed: d.customersServed,
      weather: plan?.weather ?? (d === state.today ? state.weather : 'sunny'),
      event: plan?.event ?? 'none',
    };
  });
  const revenue = days.reduce((s, d) => s + d.revenue, 0);
  const stars = shownRating(state.rating);
  const weekProfitSum = weekProfit(stats, weekUpgradeCharge(state));
  const score = weekScore({
    revenue,
    revenueTarget: goal.revenue,
    profit: weekProfitSum,
    profitTarget,
    stars,
    starsTarget: goal.stars,
  });
  const result: WeekResult = {
    revenue,
    revenueTarget: goal.revenue,
    profit: weekProfitSum,
    profitTarget,
    stars,
    starsTarget: goal.stars,
    score,
    cups: weekCups(score),
    days,
    // Shown only ("Có hỗ trợ"): the score above is counted the same with or without it.
    ...(stats.some((d) => d.assisted) ? { assisted: true as const } : {}),
  };
  // Mid-week reads of the score (weekGoalView) get no reason: the days are not all booked.
  const street = weekDay(state) >= week.length ? streetResult(state, result, stats) : null;
  return street ? { ...result, street } : result;
}

/**
 * Archive row of the week just scored: the result's revenue, stars, score and
 * cups plus the profit and customers summed over its days. Null without a week.
 */
export function summarizeWeek(state: GameState, result: WeekResult): WeekSummary | null {
  const week = state.week;
  if (!week) return null;
  const lastDay = week.startedDay + week.length - 1;
  const stats = [...state.history, state.today].filter((d) => d.day >= week.startedDay && d.day <= lastDay);
  return {
    index: weekIndex(state),
    startedDay: week.startedDay,
    revenue: result.revenue,
    profit: stats.reduce((s, d) => s + profit(d), 0),
    customersServed: stats.reduce((s, d) => s + d.customersServed, 0),
    stars: result.stars,
    score: result.score,
    cups: result.cups,
    upgradeCharge: weekUpgradeCharge(state),
  };
}

/** Today's event multiplier on ingredient prices; 1 without a plan. */
export function dayIngredientPriceMult(state: GameState): number {
  const plan = todayPlan(state);
  return plan ? DAY_EVENTS[plan.event].ingredientPriceMult : 1;
}

/** Sum of the shop's upgrade levels (the SIZE_GOAL row). */
export function totalUpgradeLevels(state: GameState): number {
  return Object.values(state.upgrades).reduce<number>((s, l) => s + (typeof l === 'number' ? l : 0), 0);
}

const DECOR_UPGRADES: ReadonlySet<string> = new Set(UPGRADES.filter((u) => u.category === 'decor').map((u) => u.id));

/** Training levels (sum of level - 1 over the employed staff) and non-decor upgrade levels the SIZE_GOAL row reads beside the total levels (E-29). */
export function sizeGoalExtra(state: GameState): SizeGoalExtra {
  let decor = 0;
  for (const [id, level] of Object.entries(state.upgrades)) if (typeof level === 'number' && DECOR_UPGRADES.has(id)) decor += level;
  return {
    trainingLevels: state.staff.reduce((s, m) => s + Math.max(0, (m.level ?? 1) - 1), 0),
    nonDecorLevels: totalUpgradeLevels(state) - decor,
  };
}

/** SIZE_GOAL row index of week `index` for the shop as it is now (sizeGoalRowIndex with sizeGoalExtra). */
export function sizeGoalRowOf(state: GameState, index: number): number {
  return sizeGoalRowIndex(state.difficulty, index, totalUpgradeLevels(state), sizeGoalExtra(state));
}

/**
 * Targets of the week that follows the current one. From week
 * SIZE_GOAL_FIRST_WEEK at shop level SCALED_GOAL_MIN_LEVEL they are the
 * SIZE_GOAL row sizeGoalRowOf picks from the shop's total upgrade levels,
 * its non-decor levels (E-29) and the week, scaled by its staff's training
 * (sizeGoalTargets; revenue and profit; stars of weekGoal). Otherwise scaledWeekGoal: from shop level 10 they follow the
 * revenue of the archived weeks, and `scaled` is true when that revenue set
 * the target. Call before next_day to preview the next week. With street
 * stories on (#268) a week with stories asks for its share of the best way to
 * sell at today's size instead (openStreetWeek), and the goal then follows the
 * shop day by day.
 */
export function nextWeekGoal(state: GameState): { goal: WeekGoal; scaled: boolean; street?: StreetWeek } {
  const index = weekIndex(state) + 1;
  const open = openStreetWeek(state, index);
  if (open) return { ...open, scaled: false };
  if (state.shopLevel >= SCALED_GOAL_MIN_LEVEL && index >= SIZE_GOAL_FIRST_WEEK) {
    const levels = totalUpgradeLevels(state);
    const rowIndex = sizeGoalRowOf(state, index);
    const row = sizeGoalTargets(state.difficulty, index, levels, sizeGoalExtra(state));
    return {
      goal: { revenue: row.revenue, stars: weekGoal(state.difficulty, index).stars, profit: row.profit, levels, row: rowIndex },
      scaled: false,
    };
  }
  const past = (state.week?.archive ?? []).filter((w) => w.index < index).map((w) => w.revenue);
  return scaledWeekGoal(state.difficulty, index, state.shopLevel, past);
}

/** True when the running week's goal was scaled to the shop's recent revenue (the UI's "scaled" goal). */
export function isWeekGoalScaled(state: GameState): boolean {
  return state.week?.goalScaled === true;
}
