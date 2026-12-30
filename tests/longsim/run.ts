import { expect } from 'vitest';
import { nextChallengeStyle } from '../../src/sim/challenges';
import { LEVELS } from '../../src/sim/data/levels';
import { MARKETING } from '../../src/sim/data/marketing';
import { seasonFor, seasonalStylesFor, seasonalVariantsFor } from '../../src/sim/data/seasons';
import { getMenuItem } from '../../src/sim/data/menu';
import { UPGRADES } from '../../src/sim/data/upgrades';
import { WEEK_LENGTH, dayUnlockDay } from '../../src/sim/data/week';
import { dailyRent, totalWages } from '../../src/sim/economy';
import { dispatch, nextUpgradeCost } from '../../src/sim/index';
import { autoRestockSuggestion } from '../../src/sim/inventory';
import { clampItemPrice } from '../../src/sim/menuPrice';
import { isUnlocked, weekDay, weekIndex } from '../../src/sim/progression';
import { policyLevel } from '../../src/sim/policies';
import { tipHireRole } from '../../src/sim/report';
import { createNewGame } from '../../src/sim/state';
import { canTrain, maxStaff, trainCost } from '../../src/sim/staffGrowth';
import { canAffordStyle } from '../../src/sim/styles';
import { nextUpgradeTicketCost, upgradeBlockedReason } from '../../src/sim/upgrades';
import { totalUpgradeLevels } from '../../src/sim/week';
import type { Difficulty, GameEvent, GameState, MenuItemId, StaffRole, UpgradeId, WeekChallengeId } from '../../src/sim/types';
import { playDay } from '../integration/helpers';

/**
 * E-19 40-week sim: the E-16 strategies (tests/integration/e16-challenges.test.ts)
 * b_steady and c_spend, with the same upgrade buying and challenge play, run
 * for 40 weeks. One row per week: cups, the goal and the week's challenge.
 * E-21 adds d_manage (c_spend with a full team of 4 and high prices from
 * week 9) and b_steady2 (b_steady with a second hire); the E-16 bots leave
 * the new fields unset and play exactly as before. E-24 adds two bots that
 * never buy an upgrade: a2 (2 staff, standard prices) and a_manage (4 staff,
 * high prices from week 1), measured only. E-26 adds b2_styles: b_steady2
 * that also buys the active season's styles (buy_style) whenever its Tem
 * covers one, after its upgrades; a sign style is bought only when the money
 * left above the reserve covers its price; from E-33 it also buys the
 * season's colour variants (Tem only, on sale from week 48). The other bots
 * never buy a style.
 * E-28: the High price lasts 7 days; d_manage and a_manage set it again each
 * time it expires (unchanged play). b2_hi is b_steady2 that sets High once in
 * week 9; b2_hi_weekly is b_steady2 that keeps setting it from week 9.
 * E-29: Strategy flags for the High wage (also 7 days), training and no
 * decor; new bots are entries in STRATEGIES: b2_train, b2_wage_train,
 * b2_nodecor and c4_set. PO v0.47.1 việc 1 adds b2_spend_train (every
 * upgrade plus training, no weekly play).
 * suite.ts (the *.sim.ts files) prints the table and asserts the style unlock and determinism;
 * it runs with `npm run sim:long`, not in `npm run check`.
 */

export const WEEKS = 40;

type Chase = 'relaxed' | 'eager';

interface Strategy {
  hireDay: number;
  spend: boolean;
  steady: boolean;
  chase: Chase;
  /** Team size to grow to after the first hire, one role each from `roles`; unset keeps the single barista. */
  staff?: number;
  /** Roles in hiring order, HIRE_ROLES when unset; the first must be the barista. */
  roles?: readonly StaffRole[];
  /** Week from which the price policy is high; unset keeps standard prices. */
  highPriceFromWeek?: number;
  /**
   * E-28: High lasts HIGH_PRICE_DAYS days. 'renew' (default) sets High again
   * whenever it has expired, so the price stays High from highPriceFromWeek on;
   * 'once' sets it a single time and then plays Standard after it expires.
   */
  highPrice?: 'renew' | 'once';
  /** E-26: buy the active season's styles when the Tem (and, for a sign, the spare money) covers them. */
  styles?: boolean;
  /** E-29: week from which the wage policy is High; unset keeps standard wages. */
  highWageFromWeek?: number;
  /** E-29: High wage lasts HIGH_WAGE_DAYS days; 'renew' sets it again whenever it has expired, 'once' (default) sets it a single time. */
  highWage?: 'renew' | 'once';
  /** E-29: train every member whose experience allows the next level, when the money above the reserve (and the Tem) covers it. */
  train?: boolean;
  /** E-29: never buy a decor upgrade. */
  noDecor?: boolean;
  /** #131: every item's price set to this share of its base price (clampItemPrice) each morning from week 1; unset keeps base prices. */
  itemPriceRatio?: number;
  /** Game minutes between two jobs the player takes on during the day; unset plays every minute. */
  tapEvery?: number;
  /** Hires only what the evening report's one tip asked for; hireDay, staff and roles are then unused. */
  hireByTips?: boolean;
}

/** Bots by name; a new bot is one more entry here (the flags above), StrategyName follows. */
export const STRATEGIES = {
  c_spend: { hireDay: 1, spend: true, steady: false, chase: 'eager' },
  b_steady: { hireDay: 2, spend: false, steady: true, chase: 'relaxed' },
  d_manage: { hireDay: 1, spend: true, steady: false, chase: 'eager', staff: 4, highPriceFromWeek: 9 },
  /** d_manage with a second barista in place of the marketer, the fourth hire the game suggests: the only bot whose baristas share the machines (src/sim/crew.ts). */
  d_two_baristas: { hireDay: 1, spend: true, steady: false, chase: 'eager', staff: 4, highPriceFromWeek: 9, roles: ['barista', 'server', 'cleaner', 'barista'] },
  b_steady2: { hireDay: 2, spend: false, steady: true, chase: 'relaxed', staff: 2 },
  /** E-24: no upgrades at all (spend and steady off). */
  a2: { hireDay: 2, spend: false, steady: false, chase: 'relaxed', staff: 2 },
  a_manage: { hireDay: 1, spend: false, steady: false, chase: 'eager', staff: 4, highPriceFromWeek: 1 },
  /** E-26: b_steady2 plus seasonal styles. */
  b2_styles: { hireDay: 2, spend: false, steady: true, chase: 'relaxed', staff: 2, styles: true },
  /** E-28: b_steady2 that sets the High price once in week 9 and lets it expire. */
  b2_hi: { hireDay: 2, spend: false, steady: true, chase: 'relaxed', staff: 2, highPriceFromWeek: 9, highPrice: 'once' },
  /** E-28: b_steady2 that keeps the High price from week 9, setting it again every time it expires. */
  b2_hi_weekly: { hireDay: 2, spend: false, steady: true, chase: 'relaxed', staff: 2, highPriceFromWeek: 9, highPrice: 'renew' },
  /** E-29: b_steady2 that trains its staff. */
  b2_train: { hireDay: 2, spend: false, steady: true, chase: 'relaxed', staff: 2, train: true },
  /** E-29: b_steady2 that sets the High wage once in week 9 (a one-time lever) and trains its staff. */
  b2_wage_train: { hireDay: 2, spend: false, steady: true, chase: 'relaxed', staff: 2, highWageFromWeek: 9, highWage: 'once', train: true },
  /** E-29: b_steady2 that never buys decor. */
  b2_nodecor: { hireDay: 2, spend: false, steady: true, chase: 'relaxed', staff: 2, noDecor: true },
  /** PO v0.47.1 việc 1: two staff, standard prices, buys every upgrade it can afford (decor included) and trains; nothing to do each week. */
  b2_spend_train: { hireDay: 2, spend: true, steady: false, chase: 'relaxed', staff: 2, train: true },
  /** #131: b_steady2 with every item at 130% of its base price (the walk-out starts above it). */
  b2_price130: { hireDay: 2, spend: false, steady: true, chase: 'relaxed', staff: 2, itemPriceRatio: 1.3 },
  /** #131: b_steady2 with every item at the top of its band (150%). */
  b2_price150: { hireDay: 2, spend: false, steady: true, chase: 'relaxed', staff: 2, itemPriceRatio: 1.5 },
  /** #131: b_steady2 with every item at the bottom of its band (70%). */
  b2_price70: { hireDay: 2, spend: false, steady: true, chase: 'relaxed', staff: 2, itemPriceRatio: 0.7 },
  /** E-29: c_spend with 4 staff that keeps High price and High wage from week 9 (set again every 7 days) and trains its staff. */
  c4_set: { hireDay: 1, spend: true, steady: false, chase: 'eager', staff: 4, highPriceFromWeek: 9, highPrice: 'renew', highWageFromWeek: 9, highWage: 'renew', train: true },
  /** b_steady2 whose player takes one job every 30 game minutes. */
  b2_tap30: { hireDay: 2, spend: false, steady: true, chase: 'relaxed', staff: 2, tapEvery: 30 },
  /** b2_tap30 with two baristas, a server and a cleaner. */
  bbsc_tap30: { hireDay: 2, spend: false, steady: true, chase: 'relaxed', staff: 4, roles: ['barista', 'server', 'cleaner', 'barista'], tapEvery: 30 },
  /** The steady player ("đều tay"): one job every 30 game minutes, and hires only what the report's tip says. */
  phone_tap30: { hireDay: Infinity, spend: false, steady: true, chase: 'relaxed', tapEvery: 30, hireByTips: true },
} satisfies Record<string, Strategy>;

export type StrategyName = keyof typeof STRATEGIES;

/** Roles of the team in hiring order: the first hire is the barista. */
const HIRE_ROLES: readonly StaffRole[] = ['barista', 'server', 'cleaner', 'marketer'];
/** An extra hire waits until the spare money covers this many days of the candidate's wage. */
const HIRE_BUFFER_DAYS = WEEK_LENGTH;

const STEADY_VISIT_EVERY = 3;
const REVENUE_EFFECTS = ['capacity', 'ratingBonus', 'appeal', 'brewSpeed', 'coffeeBrewSpeed', 'coldBrewSpeed', 'foodBrewSpeed', 'foodAppeal', 'priceBonus'] as const;
const TOOLS = new Set<UpgradeId>(LEVELS.flatMap((l) => l.unlocks.tools));
const CHEAPEST_CAMPAIGN = [...MARKETING].sort((a, b) => a.cost - b.cost)[0]!;

function steadyPick(id: UpgradeId): boolean {
  if (TOOLS.has(id) && dayUnlockDay('upgrade', id) > WEEK_LENGTH) return false;
  const def = UPGRADES.find((u) => u.id === id)!;
  return REVENUE_EFFECTS.some((e) => (def.effectPerLevel[e] ?? 0) > 0);
}

const DECOR = new Set<UpgradeId>(UPGRADES.filter((u) => u.category === 'decor').map((u) => u.id));

/** Trains every member the experience, the Tem and the money above the reserve allow; one level each per day. */
function trainTeam(state: GameState): void {
  for (const member of state.staff) {
    if (canTrain(state, member.id) !== null || state.money - reserve(state) < trainCost(member).money) continue;
    expect(dispatch(state, { type: 'train_staff', staffId: member.id })).toBe(true);
  }
}

/**
 * Hires into the role of last night's tip, the first one, which is all the
 * report shows (REPORT_TIPS); nobody without a hire tip. The cheapest
 * candidate, or the fastest when the tip says so (hireSecondBarista).
 */
function hireByTip(state: GameState): void {
  const tip = state.lastReport?.suggestions[0];
  // The role "Tuyển" gives (roleForHire in src/ui/panels/staff.ts), so the bot hires what a player gets.
  const role = tip?.kind.startsWith('hire_') ? tipHireRole(state) : null;
  const fastest = tip?.message?.key === 'report.tip.hireSecondBarista';
  const pick = [...state.candidates].sort((a, b) => (fastest ? b.speed - a.speed : a.wagePerDay - b.wagePerDay) || a.id - b.id)[0];
  if (!role || !pick || state.staff.length >= maxStaff(state)) return;
  expect(dispatch(state, { type: 'hire_staff', candidateId: pick.id, role })).toBe(true);
}

function reserve(state: GameState): number {
  const drained = structuredClone(state);
  for (const item of drained.inventory) item.qty = 0;
  return totalWages(state) + dailyRent(state) + autoRestockSuggestion(drained).totalCost;
}

/**
 * Buys every style of the week's season the Tem covers (a priced one only from
 * money above the reserve), then (E-33) its colour variants on sale, newest
 * cycle first (Tem only); returns the number bought. Variants start at week
 * 48, so the 40-week runs are unchanged.
 */
function buySeasonStyles(state: GameState): number {
  let bought = 0;
  const week = weekIndex(state);
  for (const style of [...seasonalStylesFor(week), ...seasonalVariantsFor(week)]) {
    if (!canAffordStyle(state, style.id) || state.money - reserve(state) < style.price) continue;
    expect(dispatch(state, { type: 'buy_style', styleId: style.id })).toBe(true);
    bought++;
  }
  return bought;
}

function buyCheapest(state: GameState, pick: (id: UpgradeId) => boolean, max: number): void {
  for (let guard = 0; guard < max; guard++) {
    let best: { id: UpgradeId; cost: number } | null = null;
    for (const def of UPGRADES) {
      if (!pick(def.id) || !isUnlocked(state, 'upgrade', def.id)) continue;
      const cost = nextUpgradeCost(state, def.id);
      if (cost === null || state.money - reserve(state) < cost) continue;
      if ((nextUpgradeTicketCost(state, def.id) ?? 0) > (state.retention?.tickets ?? 0) || upgradeBlockedReason(state, def.id)) continue;
      if (best === null || cost < best.cost) best = { id: def.id, cost };
    }
    if (!best) return;
    expect(dispatch(state, { type: 'buy_upgrade', upgradeId: best.id })).toBe(true);
  }
}

export interface WeekRow {
  week: number;
  level: number;
  cups: number;
  score: number;
  revenue: number;
  revenueTarget: number;
  profit: number;
  profitTarget: number;
  challenge: WeekChallengeId | null;
  /** The challenge's target, item and calm-day floor, for the determinism check. */
  challengeGoal: string;
  completed: boolean;
  /** The challenge's best day (WeekChallenge.best: calm_day's most customers on a day without walkouts); null without one. */
  challengeBest: number | null;
  /** Every challenge-gated style is open at the end of the week. */
  allStyles: boolean;
  /** Total upgrade levels at the week's start, before its first purchase (the SIZE_GOAL row). */
  startLevels: number;
  /** The goal came from SIZE_GOAL (it carries its own profit target). */
  sized: boolean;
  /** Customers served over the week's days (E-24 challenge standard). */
  served: number;
  /** Regulars served over the week's days. */
  regulars: number;
  /** Cups sold per menu item over the week's days. */
  sold: Partial<Record<MenuItemId, number>>;
  /** Tem held at the end of the week. */
  tem: number;
  /** Styles bought over the week (E-26 b2_styles). */
  stylesBought: number;
}

/** Weekly rows of a run; bankruptDay is set when the shop went bankrupt and the run stopped there. */
export type WeekRows = WeekRow[] & { bankruptDay?: number };

/** Season indices (seasonFor().index) in which a run bought at least one style. */
export const styleSeasons = (rows: WeekRow[]) => [...new Set(rows.filter((r) => r.stylesBought > 0).map((r) => seasonFor(r.week)!.index))];

/** Called after each played day with that day's events (E-22 reads the regular milestones). */
export type DayHook = (state: GameState, events: GameEvent[]) => void;

export function playWeeks(difficulty: Difficulty, seed: number, s: Strategy, weeks = WEEKS, onDay?: DayHook): WeekRows {
  const state = createNewGame('Quán E19', difficulty, seed);
  // These bots set the price and wage policies and never pick a way to sell; the players of the street stories are in street.ts.
  state.streetStories = false;
  const rows: WeekRows = [];
  const narrowed = new Set<string>();
  const enableUnlocked = () => {
    for (const m of state.menu) {
      if (narrowed.has(m.id)) continue;
      if (!m.enabled && isUnlocked(state, 'menu', m.id)) dispatch(state, { type: 'set_menu_item', itemId: m.id, enabled: true });
    }
  };
  const narrowMenu = (itemId: string) => {
    const category = getMenuItem(itemId as never).category;
    for (const m of state.menu) {
      if (m.id === itemId || !m.enabled || getMenuItem(m.id).category !== category) continue;
      expect(dispatch(state, { type: 'set_menu_item', itemId: m.id, enabled: false })).toBe(true);
      narrowed.add(m.id);
    }
  };
  let startLevels = 0;
  let stylesBought = 0;
  let highPriceSet = false;
  let highWageSet = false;
  for (let day = 1; day <= weeks * WEEK_LENGTH; day++) {
    if (day > 1) expect(dispatch(state, { type: 'next_day' })).toBe(true);
    state.events = [];
    if (weekDay(state) === 1) {
      narrowed.clear();
      startLevels = totalUpgradeLevels(state);
      stylesBought = 0;
    }
    enableUnlocked();
    if (s.itemPriceRatio !== undefined) {
      for (const m of state.menu) {
        const price = clampItemPrice(m.id, getMenuItem(m.id).price * s.itemPriceRatio);
        if (m.price !== price) expect(dispatch(state, { type: 'set_item_price', itemId: m.id, price })).toBe(true);
      }
    }
    const challenge = state.week?.challenge;
    const active = challenge && challenge.status === 'active';
    if (active && challenge.id === 'sell_item' && challenge.itemId && (s.chase === 'eager' || state.day % STEADY_VISIT_EVERY === 0)) narrowMenu(challenge.itemId);
    dispatch(state, { type: 'apply_restock' });
    if (state.day === s.hireDay) {
      const pick = [...state.candidates].sort((a, b) => a.wagePerDay - b.wagePerDay || a.id - b.id)[0]!;
      expect(dispatch(state, { type: 'hire_staff', candidateId: pick.id, role: 'barista' })).toBe(true);
    }
    const roles = s.roles ?? HIRE_ROLES;
    if (s.staff && state.day > s.hireDay && state.staff.length < Math.min(s.staff, roles.length)) {
      const pick = [...state.candidates].sort((a, b) => a.wagePerDay - b.wagePerDay || a.id - b.id)[0];
      if (pick && state.money - reserve(state) >= pick.wagePerDay * HIRE_BUFFER_DAYS) {
        expect(dispatch(state, { type: 'hire_staff', candidateId: pick.id, role: roles[state.staff.length]! })).toBe(true);
      }
    }
    if (s.hireByTips) hireByTip(state);
    // E-28: High expires after HIGH_PRICE_DAYS days; 'renew' bots set it again the morning it lapses.
    if (s.highPriceFromWeek && weekIndex(state) >= s.highPriceFromWeek && policyLevel(state, 'price') !== 'high' && !(s.highPrice === 'once' && highPriceSet)) {
      expect(dispatch(state, { type: 'set_policy', policy: 'price', level: 'high' })).toBe(true);
      highPriceSet = true;
    }
    // E-29: High wage expires the same way; 'once' bots set it a single time.
    if (s.highWageFromWeek && weekIndex(state) >= s.highWageFromWeek && policyLevel(state, 'wage') !== 'high' && !(s.highWage !== 'renew' && highWageSet)) {
      expect(dispatch(state, { type: 'set_policy', policy: 'wage', level: 'high' })).toBe(true);
      highWageSet = true;
    }
    const decorOk = (id: UpgradeId) => !(s.noDecor && DECOR.has(id));
    if (s.spend) buyCheapest(state, decorOk, 100);
    if (s.steady && state.day % STEADY_VISIT_EVERY === 0) buyCheapest(state, (id) => decorOk(id) && steadyPick(id), 1);
    if (s.train) trainTeam(state);
    if (s.styles) stylesBought += buySeasonStyles(state);
    if (s.chase === 'eager' && active && (challenge.id === 'served_week' || challenge.id === 'regular_visits') && state.money - reserve(state) >= CHEAPEST_CAMPAIGN.cost) {
      dispatch(state, { type: 'start_campaign', campaignId: CHEAPEST_CAMPAIGN.id });
    }
    const events = playDay(state, { playEvery: s.tapEvery });
    onDay?.(state, events);
    if (state.bankrupt) {
      rows.bankruptDay = state.day;
      break;
    }
    const week = state.week!;
    const result = week.result;
    if (!result) continue;
    const c = week.challenge;
    const days = [...state.history.filter((d) => d.day >= week.startedDay), state.today];
    const sold: Partial<Record<MenuItemId, number>> = {};
    for (const d of days) for (const [id, n] of Object.entries(d.sold)) sold[id as MenuItemId] = (sold[id as MenuItemId] ?? 0) + (n ?? 0);
    rows.push({
      week: weekIndex(state),
      level: state.shopLevel,
      cups: result.cups,
      score: result.score,
      revenue: result.revenue,
      revenueTarget: result.revenueTarget,
      profit: result.profit ?? 0,
      profitTarget: result.profitTarget ?? 0,
      challenge: c?.id ?? null,
      challengeGoal: c ? `${c.target}/${c.itemId ?? '-'}/${c.minServed ?? '-'}` : '',
      completed: c?.status === 'completed',
      challengeBest: c?.best ?? null,
      allStyles: nextChallengeStyle(state) === null,
      startLevels,
      sized: weekIndex(state) > 1 && week.goal.profit !== undefined,
      served: days.reduce((sum, d) => sum + d.customersServed, 0),
      regulars: days.reduce((sum, d) => sum + (d.regularsServed ?? 0), 0),
      sold,
      tem: state.retention?.tickets ?? 0,
      stylesBought,
    });
  }
  return rows;
}

export const inWeeks = (rows: WeekRow[], from: number, to: number) => rows.filter((r) => r.week >= from && r.week <= to);
export const share = (rows: WeekRow[], f: (r: WeekRow) => boolean) => (rows.length ? rows.filter(f).length / rows.length : 0);
export const pct = (x: number) => `${Math.round(100 * x)}%`;

/** First week whose end has every challenge-gated style open; null when none. */
export function allStylesWeek(rows: WeekRow[]): number | null {
  return rows.find((r) => r.allStyles)?.week ?? null;
}

export const avgScore = (rows: WeekRow[]) => (rows.length ? rows.reduce((sum, r) => sum + r.score, 0) / rows.length : 0);

/** Summary line of one run for the console. */
export function summary(name: string, rows: WeekRows): string {
  const late = inWeeks(rows, 21, 40);
  const challenges = (from: number, to: number) => inWeeks(rows, from, to).filter((r) => r.challenge);
  const done = (from: number, to: number) => share(challenges(from, to), (r) => r.completed);
  return [
    name,
    `2+cups ${pct(share(late, (r) => r.cups >= 2))}`,
    `=2cups ${pct(share(late, (r) => r.cups === 2))}`,
    `3cups ${pct(share(late, (r) => r.cups === 3))}`,
    `<2cups ${pct(share(late, (r) => r.cups < 2))}`,
    `avg21-40 ${avgScore(late).toFixed(1)}`,
    `ch5-20 ${pct(done(5, 20))}`,
    `ch21-40 ${pct(done(21, 40))}`,
    `styles@w${allStylesWeek(rows) ?? '-'}`,
    `lvl ${rows.at(-1)?.level}`,
    `avg score ${avgScore(rows).toFixed(1)}`,
    ...(rows.bankruptDay ? [`bankrupt d${rows.bankruptDay}`] : []),
    `cups ${rows.map((r) => r.cups).join('')}`,
  ].join(' | ');
}
