import { UPGRADES } from './data/upgrades';
import { dailyRent, profit, settleDay, totalWages, updateBankruptcy } from './economy';
import { baristaBottleneck, buildInsights } from './insights';
import { namedText } from './messageNames';
import { msg, type Message } from './notify';
import { autoRestockSuggestion, blockedMenuItems } from './inventory';
import { grantWeekReward, isUnlocked, scoreProgression, type ProgressionResult } from './progression';
import { updateRating } from './rating';
import { endOfDayChallenge } from './challenges';
import { endOfDayRetention } from './retention';
import { endOfDaySpecialOrder } from './specialOrders';
import { closeDayEvent, reportEvent } from './dayEvents';
import { rolePlan } from './staff';
import { endOfDayStaffGrowth, maxStaff } from './staffGrowth';
import { MAX_CANDIDATE_SPEED, candidateWage } from './state';
import { DIFFICULTIES } from './data/difficulty';
import { wageMult } from './policies';
import type { DailyReport, GameState, Insights, MenuItemId, StaffRole, Suggestion, SuggestionKind, UpgradeId } from './types';
import { nextUpgradeCost, nextUpgradeTicketCost } from './upgrades';
import { bookStreetDay, streetResult } from './streetWeek';
import { isLastWeekDay, scoreWeek, summarizeWeek } from './week';

export const TOP_SELLERS = 3;
export const REPORT_REVIEWS = 5;
/** Arrivals under this count as a quiet day. */
export const QUIET_DAY_CUSTOMERS = 40;
/** Customers lost to waiting that call for more staff: at least this many… */
export const WAIT_LOSS_MIN = 3;
/** …and at least this share of arrivals. */
export const WAIT_LOSS_SHARE = 0.1;
/** Takeaway customers blocked by dirty tables that call for a cleaner. */
export const DIRTY_HITS_MIN = 2;

/** Days of a new wage the shop must hold, on top of what tomorrow costs, before a second barista is suggested. */
export const HIRE_WAGE_DAYS = 7;

function sum(values: readonly (number | undefined)[]): number {
  return values.reduce<number>((s, v) => s + (v ?? 0), 0);
}

/** A tip whose text is the Vietnamese of its message. */
function tip(kind: Suggestion['kind'], m: Message): Suggestion {
  return { kind, text: namedText(m), message: m };
}

function countRole(state: GameState, role: StaffRole): number {
  return state.staff.filter((s) => s.role === role).length;
}

/** True while the shop can take one more on: a full team is never told to hire. */
function hasRoom(state: GameState): boolean {
  return state.staff.length < maxStaff(state);
}

/** True when auto-assign would give a team of one more a second barista. */
function plansSecondBarista(state: GameState): boolean {
  const size = state.staff.length + 1;
  return rolePlan(state.today, size).filter((role) => role === 'barista').length >= 2;
}

/** The hire that would shorten today's waits, or null when waits were short, the team is full or the hire would not help. */
function hireForWaits(state: GameState, lostToWait: number, reserve: number): Suggestion | null {
  if (!hasRoom(state)) return null;
  const slow = lostToWait >= WAIT_LOSS_MIN && lostToWait >= state.today.customersArrived * WAIT_LOSS_SHARE;
  const wait = baristaBottleneck(state, state.today);
  if (wait !== null) {
    // Auto-assign hands out the roles: say nothing when the next hire would get another one.
    if (state.autoAssign && !plansSecondBarista(state)) return null;
    // The dearest candidate, so the wage fits whoever comes tomorrow.
    const wage = candidateWage(MAX_CANDIDATE_SPEED, DIFFICULTIES[state.difficulty].priceMult) * wageMult(state);
    return state.money - reserve >= wage * HIRE_WAGE_DAYS ? tip('hire_barista', msg('report.tip.hireSecondBarista', { m: Math.round(wait) })) : null;
  }
  if (!slow) return null;
  if (countRole(state, 'barista') === 0) return tip('hire_barista', msg('report.tip.hireBarista', { n: lostToWait }));
  return tip('hire_server', msg('report.tip.hireServer', { n: lostToWait }));
}

/**
 * Action hints for tomorrow, from simple rules over today's numbers. When
 * insights are given, the upgrade hint points at more tables while seats are
 * the bottleneck; the suggestion kinds stay the same so the UI never breaks.
 * The hire tip goes before restocking when waiting cost at least as many
 * customers as empty stock did, since the report shows only the first tip.
 */
export function buildSuggestions(state: GameState, outOfStock: readonly MenuItemId[], insights?: Insights): Suggestion[] {
  const t = state.today;
  const out: Suggestion[] = [];

  const restock = autoRestockSuggestion(state);
  let restockTip: Suggestion | null = null;
  if (outOfStock.length > 0 || restock.items.length > 0) {
    restockTip =
      outOfStock.length > 0
        ? tip('restock', msg('report.tip.restockItems', { items: outOfStock.join(',') }))
        : tip('restock', msg('report.tip.restockIngredients', { ingredients: restock.items.map((i) => i.id).join(',') }));
  }

  const lostToStock = sum(Object.values(t.outOfStock));
  const lostToWait = t.customersLost - lostToStock;
  // Keep tomorrow's wages, rent and restock in hand before spending on a hire or an upgrade.
  const reserve = totalWages(state) + dailyRent(state) + restock.totalCost;
  const hireTip = hireForWaits(state, lostToWait, reserve);
  // The report shows only the first tip: the one behind more lost customers goes first (#88).
  const ordered = hireTip && lostToWait >= lostToStock ? [hireTip, restockTip] : [restockTip, hireTip];
  for (const tip of ordered) if (tip) out.push(tip);

  if ((t.dirtyTableHits ?? 0) >= DIRTY_HITS_MIN && countRole(state, 'cleaner') === 0 && hasRoom(state)) {
    out.push(tip('hire_cleaner', msg('report.tip.hireCleaner', { n: t.dirtyTableHits ?? 0 })));
  }

  const campaignRunning = state.campaigns.some((c) => c.daysLeft > 0);
  if (t.customersArrived < QUIET_DAY_CUSTOMERS && !campaignRunning) {
    out.push(tip('marketing', msg('report.tip.marketing')));
  }

  const seatFillBad = insights?.metrics.find((m) => m.id === 'seat_fill')?.status === 'bad';
  if (seatFillBad) {
    const tablesDef = UPGRADES.find((u) => u.id === 'tables');
    // nextUpgradeCost: the price the panel asks, past maxLevel too (shop level 7+, Chơi tự do).
    const cost = tablesDef ? nextUpgradeCost(state, 'tables') : null;
    if (tablesDef && cost !== null && state.money - reserve >= cost) {
      out.push(tip('upgrade', msg('report.tip.upgradeSeats', { upgrade: tablesDef.id })));
      return out;
    }
  }
  let best: { id: UpgradeId; cost: number } | null = null;
  const tickets = state.retention?.tickets ?? 0;
  for (const def of UPGRADES) {
    // Only what the player can buy now: open (shop level, week day, Chơi tự do), below its cap, Tem in hand.
    if (!isUnlocked(state, 'upgrade', def.id)) continue;
    const cost = nextUpgradeCost(state, def.id);
    if (cost === null || (nextUpgradeTicketCost(state, def.id) ?? 0) > tickets) continue;
    if (best === null || cost < best.cost) best = { id: def.id, cost };
  }
  if (best && state.money - reserve >= best.cost) {
    out.push(tip('upgrade', msg('report.tip.upgradeAfford', { upgrade: best.id })));
  }
  return out;
}

/** The role each hire tip asks for. */
const TIP_ROLES: Readonly<Partial<Record<SuggestionKind, StaffRole>>> = { hire_barista: 'barista', hire_server: 'server', hire_cleaner: 'cleaner' };

/** Role the last report's first hire tip asks for; null without one, or once someone was hired since. */
export function tipHireRole(state: GameState): StaffRole | null {
  const report = state.lastReport;
  if (!report || report.staffCount === undefined || state.staff.length > report.staffCount) return null;
  for (const { kind } of report.suggestions) {
    const role = TIP_ROLES[kind];
    if (role) return role;
  }
  return null;
}

/**
 * Summary of the current day. Call after settleDay and updateRating so costs
 * and rating are final. `prog` carries the XP earned and any level-up from
 * scoring; without it the report shows the missions as they stand with no XP.
 */
export function buildDailyReport(state: GameState, prog?: ProgressionResult): DailyReport {
  const t = state.today;
  const topSellers = (Object.entries(t.sold) as [MenuItemId, number][])
    .filter(([, qty]) => qty > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, TOP_SELLERS)
    .map(([id, qty]) => ({ id, qty }));
  const ranOut = (Object.keys(t.outOfStock) as MenuItemId[]).filter((id) => (t.outOfStock[id] ?? 0) > 0);
  const outOfStock = [...new Set([...ranOut, ...blockedMenuItems(state)])];
  const insights = buildInsights(state, t);
  const event = reportEvent(state);
  return {
    day: t.day,
    revenue: t.revenue,
    ingredientCost: t.ingredientCost,
    wages: t.wages,
    marketingCost: t.marketingCost,
    rent: t.rent ?? 0,
    rentNext: dailyRent(state),
    profit: profit(t),
    money: state.money,
    ...(typeof t.moneyStart === 'number' ? { moneyStart: t.moneyStart } : {}),
    customersArrived: t.customersArrived,
    customersServed: t.customersServed,
    customersLost: t.customersLost,
    topSellers,
    outOfStock,
    ratingStart: t.ratingStart,
    ratingEnd: t.ratingEnd,
    reviews: state.reviews.filter((r) => r.day === t.day).slice(-REPORT_REVIEWS),
    suggestions: buildSuggestions(state, outOfStock, insights),
    staffCount: state.staff.length,
    insights,
    missions: state.missions,
    xpGained: prog?.xpGained ?? 0,
    levelUp: prog?.levelUp,
    ...(event ? { event } : {}),
    ...(t.assisted ? { assisted: true as const } : {}),
  };
}

/**
 * End-of-day bookkeeping: pay costs, update the rating, score progression and
 * store the report. On the last week day it also scores the week into
 * `state.week.result` and adds its row to `state.week.archive` (endOfDay announces it).
 */
export function closeDay(state: GameState): DailyReport {
  // Before the costs settle: a bulk lot's cost changes today's ingredient cost (#133).
  closeDayEvent(state);
  settleDay(state);
  updateRating(state);
  const prog = scoreProgression(state);
  const report = buildDailyReport(state, prog);
  state.lastReport = report;
  bookStreetDay(state);
  if (state.week && !state.week.result && isLastWeekDay(state)) {
    const result = scoreWeek(state);
    const summary = result && summarizeWeek(state, result);
    if (result) {
      // Only here: a score read before the last day is booked (weekGoalView) has no reason yet.
      const street = streetResult(state, result);
      if (street) result.street = street;
      state.week.result = result;
    }
    if (summary) (state.week.archive ??= []).push(summary);
    // The week's cup reward lands tonight, so the report shows the money with it.
    // The result keeps the amount paid; the week summary shows that, never a recount.
    if (result) {
      result.reward = grantWeekReward(state, result);
      if (result.reward > 0) report.money = state.money;
    }
  }
  endOfDayStaffGrowth(state);
  endOfDaySpecialOrder(state, report);
  endOfDayChallenge(state, report);
  endOfDayRetention(state, report);
  // Last, after every payment and reward of the day has landed.
  updateBankruptcy(state);
  return report;
}
