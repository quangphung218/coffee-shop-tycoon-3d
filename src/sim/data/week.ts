import type { DayEventId, Difficulty, MenuItemId, Unlocks, UpgradeId, WeekGoal } from '../types';
import { levelDef } from './levels';

/** Days in a week of play. */
export const WEEK_LENGTH = 7;

/**
 * Week targets by difficulty. Revenue sits above what the best week-1
 * strategy makes, so only strong play nears a full score; Hard asks at least
 * as much as Normal from a shop whose prices are higher. Measured with
 * tests/integration/p22-strategies.test.ts.
 */
export const WEEK_GOALS: Readonly<Record<Difficulty, WeekGoal>> = {
  easy: { revenue: 35_000_000, stars: 3.8 },
  normal: { revenue: 32_000_000, stars: 4 },
  hard: { revenue: 33_000_000, stars: 4.2 },
};

/**
 * Week profit target as a share of the week's revenue target, by difficulty
 * (weekProfitTarget). Hard costs more to run, so its share is lower. Lowered
 * with the daily rent (E-04) so the a–e strategies in
 * tests/integration/p22-strategies.test.ts score 3 cups about as often as before.
 */
export const WEEK_PROFIT_SHARE: Readonly<Record<Difficulty, number>> = {
  easy: 0.59,
  normal: 0.5,
  hard: 0.35,
};

/**
 * Profit target of a week with revenue target `revenueTarget`, rounded to
 * 100.000. Derived instead of stored, so goals in saves keep their shape.
 */
export function weekProfitTarget(difficulty: Difficulty, revenueTarget: number): number {
  return Math.round((revenueTarget * WEEK_PROFIT_SHARE[difficulty]) / 100_000) * 100_000;
}

/**
 * Profit target of `goal`: its own `profit` when set (SIZE_GOAL weeks), else
 * derived from its revenue (weekProfitTarget), as goals saved before E-21 are.
 */
export function goalProfitTarget(difficulty: Difficulty, goal: WeekGoal): number {
  return typeof goal.profit === 'number' && Number.isFinite(goal.profit) ? goal.profit : weekProfitTarget(difficulty, goal.revenue);
}

/**
 * Weeks an upgrade is paid over in the week score on Easy and Normal, the week
 * it is bought included (weekUpgradeCharge in src/sim/week.ts); Hard uses
 * UPGRADE_AMORTIZE_WEEKS_BY_DIFFICULTY.
 */
export const UPGRADE_AMORTIZE_WEEKS = 2;

/**
 * Weeks an upgrade is paid over in the week score, by difficulty. Hard keeps
 * the smallest profit share (WEEK_PROFIT_SHARE), so two weeks let the level-up
 * buying of week 3 sink a reinvesting shop by up to 30 points; three keep the
 * drop within 10 (tests/integration/p23-long-run.test.ts) and change no Hard
 * week-1 cup count of tests/integration/p22-strategies.test.ts. Easy and Normal
 * stay at two: three would lift their week-1 3-cup counts past the P22 band.
 */
export const UPGRADE_AMORTIZE_WEEKS_BY_DIFFICULTY: Readonly<Record<Difficulty, number>> = {
  easy: UPGRADE_AMORTIZE_WEEKS,
  normal: UPGRADE_AMORTIZE_WEEKS,
  hard: 3,
};

/** Weeks an upgrade is paid over in the week score on `difficulty`. */
export function upgradeAmortizeWeeks(difficulty: Difficulty): number {
  return UPGRADE_AMORTIZE_WEEKS_BY_DIFFICULTY[difficulty];
}

/**
 * Revenue target of weeks 1, 2, 3, 4 as a multiple of week 1, rising in even
 * steps so a shop that keeps growing never sees its score fall off a cliff.
 * Fitted with tests/integration/p23-long-run.test.ts.
 */
export const WEEK_GOAL_MULTS: Readonly<Record<Difficulty, readonly number[]>> = {
  easy: [1, 1.7, 2.2, 2.35],
  normal: [1, 1.7, 2.2, 2.4],
  hard: [1, 1.65, 2.1, 2.25],
};

/**
 * Multiple of week 1 the revenue target adds each week after the last entry of
 * WEEK_GOAL_MULTS, with no cap: endless play keeps asking a little more.
 */
export const WEEK_GOAL_LATE_GROWTH: Readonly<Record<Difficulty, number>> = {
  easy: 0.1,
  normal: 0.1,
  hard: 0.1,
};

/** Revenue target multiple of week `index` (from 1): WEEK_GOAL_MULTS, then WEEK_GOAL_LATE_GROWTH a week. */
export function weekGoalMult(difficulty: Difficulty, index: number): number {
  const mults = WEEK_GOAL_MULTS[difficulty];
  const i = Math.max(1, Math.floor(index));
  if (i <= mults.length) return mults[i - 1]!;
  return mults.at(-1)! + WEEK_GOAL_LATE_GROWTH[difficulty] * (i - mults.length);
}

/**
 * Targets of week `index` (from 1): week 1 is WEEK_GOALS, then revenue is
 * weekGoalMult times that, rounded to 100.000; the stars target stays.
 */
export function weekGoal(difficulty: Difficulty, index: number): WeekGoal {
  const base = WEEK_GOALS[difficulty];
  return { revenue: Math.round((base.revenue * weekGoalMult(difficulty, index)) / 100_000) * 100_000, stars: base.stars };
}

/** Shop level from which a new week's revenue target follows the shop's recent revenue (scaledWeekGoal). */
export const SCALED_GOAL_MIN_LEVEL = 10;

/** Finished weeks whose revenue is averaged for a scaled goal. */
export const SCALED_GOAL_WEEKS = 4;

/** Share of the recent average week revenue a scaled goal asks for at least. */
export const SCALED_GOAL_RATIO = 0.9;

/**
 * Targets of week `index` started at shop level `shopLevel`, given the revenue
 * of the finished weeks oldest first. Below SCALED_GOAL_MIN_LEVEL it is
 * weekGoal; from it the revenue target is the larger of weekGoal and
 * SCALED_GOAL_RATIO times the average of the last SCALED_GOAL_WEEKS weeks,
 * rounded to 100.000. `scaled` is true when the average set the target.
 */
export function scaledWeekGoal(
  difficulty: Difficulty,
  index: number,
  shopLevel: number,
  pastRevenues: readonly number[],
): { goal: WeekGoal; scaled: boolean } {
  const goal = weekGoal(difficulty, index);
  const recent = pastRevenues.slice(-SCALED_GOAL_WEEKS);
  if (shopLevel < SCALED_GOAL_MIN_LEVEL || recent.length === 0) return { goal, scaled: false };
  const avg = recent.reduce((s, r) => s + r, 0) / recent.length;
  const revenue = Math.round((avg * SCALED_GOAL_RATIO) / 100_000) * 100_000;
  if (revenue <= goal.revenue) return { goal, scaled: false };
  return { goal: { revenue, stars: goal.stars }, scaled: true };
}

/** First week whose goal comes from SIZE_GOAL once the shop is at SCALED_GOAL_MIN_LEVEL. */
export const SIZE_GOAL_FIRST_WEEK = 9;

/** Highest total of upgrade levels SIZE_GOAL has a row for; larger totals use its last row. */
export const SIZE_GOAL_MAX_LEVELS = 77;

/** Revenue and profit targets of a SIZE_GOAL row. */
export interface SizeGoalRow {
  revenue: number;
  profit: number;
}

// BEGIN SIZE_GOAL_ROWS (generated by scripts/gen-size-goal.mjs, do not edit by hand)
const SIZE_GOAL_ROWS: Readonly<Record<Difficulty, readonly (readonly [number, number])[]>> = {
  easy: [
    [40300000, 34200000], [40300000, 34200000], [40300000, 34200000], [40500000, 34400000], // 0..3
    [42500000, 34800000], [44900000, 34800000], [47300000, 37300000], [49700000, 39700000], // 4..7
    [52200000, 42200000], [54600000, 44700000], [57000000, 47200000], [59400000, 49700000], // 8..11
    [61900000, 52100000], [64300000, 54600000], [67000000, 56900000], [69700000, 59200000], // 12..15
    [72400000, 61500000], [75100000, 63800000], [77900000, 66200000], [80600000, 68500000], // 16..19
    [82700000, 70200000], [84900000, 72100000], [87000000, 73900000], [90900000, 77200000], // 20..23
    [94800000, 80500000], [96300000, 81800000], [97800000, 83100000], [99100000, 84200000], // 24..27
    [100500000, 85400000], [101800000, 86500000], [107500000, 91300000], [113200000, 96200000], // 28..31
    [117300000, 99700000], [121300000, 103100000], [121300000, 103100000], [121300000, 103100000], // 32..35
    [121300000, 103100000], [127500000, 108300000], [133600000, 113500000], [133900000, 113800000], // 36..39
    [134200000, 114000000], [134600000, 114400000], [135000000, 114700000], [135400000, 115000000], // 40..43
    [146800000, 124700000], [158200000, 134400000], [166000000, 141100000], [173900000, 147800000], // 44..47
    [179600000, 152600000], [185200000, 157400000], [190900000, 162200000], [197800000, 168100000], // 48..51
    [204800000, 174000000], [215000000, 182700000], [225200000, 191400000], [238400000, 202600000], // 52..55
    [251600000, 213800000], [264800000, 225000000], [287300000, 244200000], [309800000, 263300000], // 56..59
    [326400000, 277400000], [343100000, 291600000], [353400000, 300300000], [363700000, 309100000], // 60..63
    [374000000, 317900000], [398800000, 338900000], [423600000, 360000000], [430100000, 365500000], // 64..67
    [436600000, 371100000], [462500000, 393100000], [488400000, 415100000], [514300000, 437100000], // 68..71
    [514300000, 437100000], [514300000, 437100000], [514300000, 437100000], [514300000, 437100000], // 72..75
    [514300000, 437100000], [514300000, 437100000], // 76..77
  ],
  normal: [
    [36900000, 28800000], [36900000, 28800000], [36900000, 28800000], [39200000, 28800000], // 0..3
    [41500000, 28800000], [43800000, 29000000], [46100000, 31200000], [48400000, 33400000], // 4..7
    [50700000, 35600000], [53000000, 37800000], [55300000, 40000000], [57600000, 42200000], // 8..11
    [59900000, 44400000], [62200000, 46600000], [64500000, 48800000], [66800000, 51000000], // 12..15
    [69100000, 53200000], [71400000, 55400000], [73700000, 57600000], [73700000, 57600000], // 16..19
    [76900000, 61000000], [80200000, 64400000], [81100000, 64900000], [84700000, 65500000], // 20..23
    [87300000, 72400000], [87300000, 72400000], [91100000, 72400000], [91100000, 72400000], // 24..27
    [91100000, 72400000], [94400000, 73400000], [101300000, 84100000], [101300000, 84100000], // 28..31
    [106300000, 87800000], [106300000, 87800000], [106300000, 87800000], [106300000, 87800000], // 32..35
    [109300000, 90600000], [120700000, 97300000], [120700000, 97300000], [120700000, 97300000], // 36..39
    [120700000, 97300000], [120700000, 97300000], [120700000, 97300000], [120700000, 97300000], // 40..43
    [138700000, 117500000], [146300000, 121100000], [146300000, 121100000], [159900000, 135900000], // 44..47
    [162400000, 138000000], [164900000, 140100000], [166200000, 140700000], [181900000, 154600000], // 48..51
    [194600000, 165400000], [200000000, 170000000], [200000000, 170000000], [214600000, 182400000], // 52..55
    [229300000, 194900000], [244800000, 208000000], [274500000, 233300000], [289200000, 245800000], // 56..59
    [311800000, 265000000], [323900000, 275300000], [335800000, 285400000], [347700000, 295500000], // 60..63
    [350600000, 298000000], [377600000, 320900000], [403800000, 343200000], [410900000, 349200000], // 64..67
    [439900000, 373900000], [452700000, 384700000], [465600000, 395700000], [500000000, 425000000], // 68..71
    [500000000, 425000000], [500000000, 425000000], [500000000, 425000000], [500000000, 425000000], // 72..75
    [500000000, 425000000], [500000000, 425000000], // 76..77
  ],
  hard: [
    [34100000, 21600000], [35900000, 21600000], [37800000, 21600000], [39600000, 21600000], // 0..3
    [41500000, 21700000], [43300000, 23200000], [45200000, 24800000], [47000000, 26300000], // 4..7
    [48900000, 27900000], [50700000, 29400000], [52600000, 30900000], [54400000, 32500000], // 8..11
    [56300000, 34000000], [58100000, 35600000], [60000000, 37100000], [61800000, 38600000], // 12..15
    [63700000, 40200000], [65500000, 41700000], [67400000, 43200000], [68000000, 44400000], // 16..19
    [68600000, 45500000], [69200000, 46600000], [72400000, 48400000], [75600000, 50200000], // 20..23
    [75600000, 50800000], [75600000, 51400000], [77000000, 51500000], [78400000, 51500000], // 24..27
    [79900000, 51600000], [84700000, 56700000], [89600000, 61700000], [91100000, 62700000], // 28..31
    [92600000, 63700000], [92600000, 64400000], [92600000, 65200000], [92600000, 65900000], // 32..35
    [99400000, 68500000], [106100000, 71200000], [106100000, 71200000], [106100000, 71200000], // 36..39
    [106100000, 71200000], [106100000, 71200000], [106200000, 71200000], [115200000, 79300000], // 40..43
    [124300000, 87400000], [126800000, 89000000], [129300000, 90600000], [133900000, 95700000], // 44..47
    [138400000, 100900000], [142900000, 106100000], [150500000, 115300000], [158100000, 124500000], // 48..51
    [165200000, 130000000], [172200000, 135600000], [179400000, 144800000], [186600000, 154000000], // 52..55
    [193800000, 163200000], [208100000, 176800000], [223600000, 190000000], [242800000, 206300000], // 56..59
    [262100000, 222700000], [275300000, 234000000], [288500000, 245200000], [301700000, 256400000], // 60..63
    [315900000, 268500000], [330100000, 280500000], [349800000, 297300000], [369500000, 314000000], // 64..67
    [383500000, 325900000], [397500000, 337800000], [411600000, 349800000], [450300000, 382700000], // 68..71
    [450300000, 382700000], [450300000, 382700000], [450300000, 382700000], [450300000, 382700000], // 72..75
    [450300000, 382700000], [450300000, 382700000], // 76..77
  ],
};
const LEVEL_CURVE_ROWS: Readonly<Record<Difficulty, readonly number[]>> = {
  easy: [
    0, 3, 5, 8, 10, 12, 15, 17, 19, 22, // weeks 1..10
    24, 26, 29, 31, 33, 36, 38, 40, 43, 45, // weeks 11..20
    47, 50, 52, 54, 57, 59, 61, 64, 66, 68, // weeks 21..30
    71, 71, 71, 71, 71, 71, 71, 71, 71, 71, // weeks 31..40
  ],
  normal: [
    0, 2, 4, 7, 9, 11, 14, 16, 18, 21, // weeks 1..10
    23, 25, 28, 30, 32, 35, 37, 39, 42, 44, // weeks 11..20
    46, 49, 51, 53, 56, 58, 60, 63, 65, 67, // weeks 21..30
    70, 71, 71, 71, 71, 71, 71, 71, 71, 71, // weeks 31..40
  ],
  hard: [
    0, 2, 4, 7, 9, 11, 14, 16, 18, 21, // weeks 1..10
    23, 25, 28, 30, 32, 35, 37, 39, 42, 44, // weeks 11..20
    46, 49, 51, 53, 56, 58, 60, 63, 65, 67, // weeks 21..30
    70, 71, 71, 71, 71, 71, 71, 71, 71, 71, // weeks 31..40
  ],
};
// END SIZE_GOAL_ROWS

/**
 * Week targets from week SIZE_GOAL_FIRST_WEEK at shop level
 * SCALED_GOAL_MIN_LEVEL and up, by difficulty, indexed by the shop's total
 * upgrade levels at the week's start (0..SIZE_GOAL_MAX_LEVELS): revenue at
 * 1.0x and profit at 1.5x what b_steady2 (tests/longsim/run.ts, standard play
 * with two staff and standard prices) makes at that size. Regenerate with
 * `node scripts/gen-size-goal.mjs`, which documents how levels it never
 * reaches are filled in.
 */
export const SIZE_GOAL: Readonly<Record<Difficulty, readonly SizeGoalRow[]>> = {
  easy: SIZE_GOAL_ROWS.easy.map(([revenue, profit]) => ({ revenue, profit })),
  normal: SIZE_GOAL_ROWS.normal.map(([revenue, profit]) => ({ revenue, profit })),
  hard: SIZE_GOAL_ROWS.hard.map(([revenue, profit]) => ({ revenue, profit })),
};

/** SIZE_GOAL row for `totalLevels` upgrade levels, clamped to 0..SIZE_GOAL_MAX_LEVELS. */
export function sizeGoal(difficulty: Difficulty, totalLevels: number): SizeGoalRow {
  const rows = SIZE_GOAL[difficulty];
  const i = Math.min(rows.length - 1, Math.max(0, Math.floor(Number.isFinite(totalLevels) ? totalLevels : 0)));
  return rows[i]!;
}

/**
 * Fewest total upgrade levels b_steady2 had at the start of each week 1..40
 * over the generator's seeds, by difficulty (index 0 is week 1; later weeks
 * use the last entry). Generated with SIZE_GOAL by scripts/gen-size-goal.mjs.
 */
export const LEVEL_CURVE: Readonly<Record<Difficulty, readonly number[]>> = LEVEL_CURVE_ROWS;

/** Share of LEVEL_CURVE a week's SIZE_GOAL row is read at, at least (E-24). */
export const LEVEL_FLOOR_SHARE = 0.85;

/** LEVEL_CURVE of week `index` (from 1), clamped to its first and last weeks. */
export function levelCurve(difficulty: Difficulty, index: number): number {
  const curve = LEVEL_CURVE[difficulty];
  const i = Math.min(curve.length - 1, Math.max(0, Math.floor(Number.isFinite(index) ? index : 1) - 1));
  return curve[i]!;
}

/**
 * Share one training level of an employed member adds to both targets of the
 * week's SIZE_GOAL row (sizeGoalTargets; PO v0.47.1 việc 1). Training
 * (+LEVEL_SPEED_STEP speed a level) lasts for good, so the goal follows what
 * it earns: measured on seeds 1/42/7/2026, 8 training levels (two staff at
 * level 5) raised revenue 7.0% and score profit 7.4% at the same upgrade
 * levels (b2_train against b_steady2, Normal), and 9.8% / 9.7% on a shop with
 * every upgrade (b2_spend_train against b2_spend), so about 1% a level.
 * E-29 added k = 1 row a level to the row index instead: the table rises
 * 0-20% a row, so 8 rows asked up to 60% more where the shop grows fast
 * (b2_train below 2 cups in 40% of weeks 21-40) and nothing past the last
 * row (b2_spend_train 3 cups in 72-91%). b_steady2 never trains.
 */
export const TRAINING_GOAL_STEP = 0.01;

/**
 * Weeks NON_DECOR_FLOOR_WEEKS read their row at least at
 * floor(NON_DECOR_FLOOR_RATIO x non-decor upgrade levels) (E-29): a shop that
 * skips decor and puts the money into revenue upgrades gets about the row of
 * a shop with the same revenue upgrades and the decor b_steady2 buys
 * alongside them. b_steady2's lowest total / non-decor levels over weeks 9-40
 * is 1.629 (Normal, Easy; seeds 1/42/7/2026), and Hard rows do not move up
 * to 1.6, so standard play keeps its row.
 * PO v0.47.1 việc 3: the floor starts at SIZE_GOAL_FIRST_WEEK (it was weeks
 * 21-30, so b2_nodecor read 3 cups in weeks 9-20 and 1 cup in weeks 21-30),
 * and the ratio is 1.45, chosen by re-scoring the weeks b2_nodecor played
 * (seeds 1/42/7/2026): weeks 9-40 at 3 cups Normal 11.7%, Easy 7.0%, Hard
 * 18.8%, below 2 cups 0%, 1.6%, 0.8%. It sits between two edges: 1.4 left
 * 37-38% of the weeks at 3 cups, 1.55 sent 12-26% below 2 (1.6: 43-50%).
 * Weeks 31 on keep no floor: there it only added weeks below 2 cups
 * (LEVEL_CURVE already holds the row up). The other gated bots (b_steady2,
 * d_manage, c4_set, b2_hi_weekly, b2_train, b2_wage_train) re-score the same.
 */
export const NON_DECOR_FLOOR_RATIO = 1.45;
export const NON_DECOR_FLOOR_WEEKS: readonly [number, number] = [SIZE_GOAL_FIRST_WEEK, 30];

/** What the shop has at a week's start beyond its total upgrade levels (E-29). */
export interface SizeGoalExtra {
  /** Training levels of the employed staff: sum of (level - 1). */
  trainingLevels?: number;
  /** Upgrade levels outside the decor category. */
  nonDecorLevels?: number;
}

const whole = (n: number | undefined) => Math.max(0, Math.floor(Number.isFinite(n) ? n! : 0));

/**
 * SIZE_GOAL row index of week `index` started with `totalLevels` upgrade
 * levels: the largest of those levels, floor(LEVEL_FLOOR_SHARE x
 * LEVEL_CURVE[week]), so not upgrading does not lower the goal below that of
 * a shop of the same age (E-24), and in NON_DECOR_FLOOR_WEEKS
 * floor(NON_DECOR_FLOOR_RATIO x non-decor levels), so skipping decor does not
 * lower it either (E-29). Training does not move the row (sizeGoalTargets
 * scales the row's targets instead), so the week challenge, which reads this
 * row, does not follow training either.
 */
export function sizeGoalRowIndex(difficulty: Difficulty, index: number, totalLevels: number, extra: SizeGoalExtra = {}): number {
  const [from, to] = NON_DECOR_FLOOR_WEEKS;
  const nonDecor = index >= from && index <= to ? Math.floor(NON_DECOR_FLOOR_RATIO * whole(extra.nonDecorLevels)) : 0;
  return Math.min(SIZE_GOAL_MAX_LEVELS, Math.max(whole(totalLevels), nonDecor, Math.floor(LEVEL_FLOOR_SHARE * levelCurve(difficulty, index))));
}

/**
 * Revenue and profit targets of week `index`: the SIZE_GOAL row of
 * sizeGoalRowIndex, each times (1 + TRAINING_GOAL_STEP x the staff's training
 * levels) and rounded to 100.000 đồng like the table, so a trained team is
 * asked for what its training earns at any shop size, a shop with every
 * upgrade included. Without training it is the row itself.
 */
export function sizeGoalTargets(difficulty: Difficulty, index: number, totalLevels: number, extra: SizeGoalExtra = {}): SizeGoalRow {
  const row = sizeGoal(difficulty, sizeGoalRowIndex(difficulty, index, totalLevels, extra));
  const scale = 1 + TRAINING_GOAL_STEP * whole(extra.trainingLevels);
  if (scale === 1) return row;
  const round = (x: number) => Math.round((x * scale) / 100_000) * 100_000;
  return { revenue: round(row.revenue), profit: round(row.profit) };
}

/** Fewest cups a week needs to pay WEEK_REWARDS. */
export const WEEK_REWARD_MIN_CUPS = 2;

/**
 * Cash paid when a week ends with 2 or 3 cups, by difficulty. Harder games pay
 * more because their prices are higher. Numbers in docs/reports/p23-long-economy.md.
 */
export const WEEK_REWARDS: Readonly<Record<Difficulty, Readonly<Record<2 | 3, number>>>> = {
  easy: { 2: 1_000_000, 3: 1_500_000 },
  normal: { 2: 1_500_000, 3: 2_250_000 },
  hard: { 2: 2_000_000, 3: 3_000_000 },
};

/** Cash reward of a week scored with `cups` cups; 0 below WEEK_REWARD_MIN_CUPS. */
export function weekReward(difficulty: Difficulty, cups: number): number {
  if (cups < WEEK_REWARD_MIN_CUPS) return 0;
  return WEEK_REWARDS[difficulty][cups >= 3 ? 3 : 2];
}

export interface WeekUnlockDay {
  /** Day of the week, 1..WEEK_LENGTH. */
  day: number;
  /** What opens on the morning of this day. */
  unlocks: Unlocks;
  /** The shop gets its side room (one free level of expand_area) on this day. */
  expandShop?: boolean;
}

/**
 * The 7-day unlock calendar of week 1. Something new opens every day from day
 * 2, and day 7 expands the shop. A menu item or upgrade is available once the
 * shop level or this calendar reaches it, whichever comes first; from week 2
 * all of it stays open (see isUnlocked).
 * Table in docs/spec/week-7-days.md.
 */
export const WEEK_UNLOCKS: readonly WeekUnlockDay[] = [
  { day: 1, unlocks: levelDef(1).unlocks },
  { day: 2, unlocks: { menu: ['cappuccino'], upgrades: [], tools: ['grinder', 'ice_maker'] } },
  { day: 3, unlocks: { menu: ['orange_juice'], upgrades: [], tools: ['pastry_case'] } },
  { day: 4, unlocks: { menu: ['mocha'], upgrades: ['paintings', 'lights'], tools: ['dishwasher'] } },
  { day: 5, unlocks: { menu: ['frappe'], upgrades: ['outdoor_seating'], tools: ['blender'] } },
  { day: 6, unlocks: { menu: ['cake'], upgrades: ['window_bar'], tools: [] } },
  { day: 7, unlocks: { menu: [], upgrades: ['expand_area'], tools: [] }, expandShop: true },
];

/** Calendar entry for a day of the week; undefined outside 1..WEEK_LENGTH. */
export function weekUnlockDay(day: number): WeekUnlockDay | undefined {
  return WEEK_UNLOCKS.find((d) => d.day === day);
}

/** Day of the week a menu item or upgrade opens on, or Infinity when the calendar never opens it. */
export function dayUnlockDay(kind: 'menu' | 'upgrade', id: MenuItemId | UpgradeId): number {
  for (const { day, unlocks } of WEEK_UNLOCKS) {
    const ids: readonly string[] = kind === 'menu' ? unlocks.menu : [...unlocks.upgrades, ...unlocks.tools];
    if (ids.includes(id)) return day;
  }
  return Infinity;
}

export interface DayEventDef {
  id: DayEventId;
  name: string;
  description: string;
  /** Multiplier on customer arrivals for the day. */
  arrivalMult: number;
  /** Multiplier on ingredient prices for the day: buying and the cost of servings made. */
  ingredientPriceMult: number;
  /** #133: 'decision' asks the player to accept or decline in preparation (answer_event); absent for the first four events. */
  kind?: 'passive' | 'decision';
  /** #133: one line on what the event does (and, for a decision, what accepting does); absent where the multipliers say it. */
  effect?: string;
}

/** Day events of the week; the plan picks one per day (rollWeekPlan in src/sim/week.ts). */
export const DAY_EVENTS: Readonly<Record<DayEventId, DayEventDef>> = {
  none: { id: 'none', name: 'Ngày thường', description: 'Không có sự kiện', arrivalMult: 1, ingredientPriceMult: 1 },
  grand_opening: {
    id: 'grand_opening',
    name: 'Khai trương',
    description: 'Khách tò mò ghé thử quán mới',
    arrivalMult: 1.15,
    ingredientPriceMult: 1,
  },
  fair: { id: 'fair', name: 'Hội chợ', description: 'Phố đông, khách tăng mạnh', arrivalMult: 1.4, ingredientPriceMult: 1 },
  supplier_hike: {
    id: 'supplier_hike',
    name: 'Nhà cung cấp tăng giá',
    description: 'Nguyên liệu đắt hơn trong ngày',
    arrivalMult: 1,
    ingredientPriceMult: 1.25,
  },
  power_cut: {
    id: 'power_cut',
    name: 'Cúp điện',
    description: 'Khu phố cúp điện một giờ buổi chiều',
    arrivalMult: 1,
    ingredientPriceMult: 1,
    kind: 'passive',
    effect: 'máy pha dừng 60 phút trong 13:00–16:00, báo trước 30 phút',
  },
  influencer: {
    id: 'influencer',
    name: 'KOL ghé quán',
    description: 'Một KOL sẽ ghé quán buổi trưa',
    arrivalMult: 1,
    ingredientPriceMult: 1,
    kind: 'passive',
    effect: 'phục vụ KOL trong 15 phút: +0,3 sao điểm ngày, chậm: -0,3 sao',
  },
  health_inspection: {
    id: 'health_inspection',
    name: 'Kiểm tra vệ sinh',
    description: 'Đoàn kiểm tra ghé quán một lần trong ngày',
    arrivalMult: 1,
    ingredientPriceMult: 1,
    kind: 'passive',
    effect: 'mỗi bàn bẩn -0,1 sao điểm ngày, quán sạch: +2 Tem',
  },
  group_booking: {
    id: 'group_booking',
    name: 'Khách đoàn',
    description: 'Một đoàn 12 khách đặt trước, trả trước giá đoàn',
    arrivalMult: 1,
    ingredientPriceMult: 1,
    kind: 'decision',
    effect: 'nhận: thu trước 12 ly giá -20%, khách đoàn lỡ hẹn thì hoàn 150%',
  },
  street_festival_stall: {
    id: 'street_festival_stall',
    name: 'Quầy lễ hội',
    description: 'Ban tổ chức mời đặt quầy bán mang đi trước cửa',
    arrivalMult: 1,
    ingredientPriceMult: 1,
    kind: 'decision',
    effect: 'nhận: một nhân viên bán ở quầy cả ngày, trả phí theo doanh thu',
  },
  bulk_offer: {
    id: 'bulk_offer',
    name: 'Nhà cung cấp chào hàng',
    description: 'Lô nguyên liệu cận hạn giá rẻ, dùng trong ngày',
    arrivalMult: 1,
    ingredientPriceMult: 1,
    kind: 'decision',
    effect: 'nhận: lô nguyên liệu giá -40%, cuối ngày phần dư bỏ đi',
  },
};

/** #133: first week whose plan may draw the new day events (weeks 1–2 keep the old draw). */
export const NEW_EVENTS_FIRST_WEEK = 3;

/** True for the #133 events that ask the player to accept or decline. */
export function isDecisionEvent(id: DayEventId): boolean {
  return DAY_EVENTS[id]?.kind === 'decision';
}

/** True for the #133 events (passive or decision), the ones with a line in the daily report. */
export function isNewDayEvent(id: DayEventId): boolean {
  return DAY_EVENTS[id]?.kind !== undefined;
}
