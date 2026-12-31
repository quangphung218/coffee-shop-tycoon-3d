import { expect } from 'vitest';
import { MARKETING } from '../../src/sim/data/marketing';
import { WEEK_LENGTH, weekUnlockDay } from '../../src/sim/data/week';
import { totalWages } from '../../src/sim/economy';
import { dispatch, nextUpgradeCost } from '../../src/sim/index';
import { policyLevel } from '../../src/sim/policies';
import { isUnlocked } from '../../src/sim/progression';
import { createNewGame } from '../../src/sim/state';
import type { Difficulty, GameState, StaffRole, ToolId } from '../../src/sim/types';
import { todayPlan } from '../../src/sim/week';
import { cupsSold, playDay, unlockedIds } from './helpers';

/**
 * The strategies of the P22 economy audit and the week each one plays. The
 * p22-strategies*.test.ts files share them; each file plays the games of one
 * setup, so Vitest runs the setups side by side and no game is played in two files.
 */

export const SEEDS = [1, 42, 777, 2024, 31337, 9001];
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
const TOOLS: readonly ToolId[] = ['grinder', 'pastry_case', 'blender', 'ice_maker', 'dishwasher'];
const CHEAPEST_CAMPAIGN = [...MARKETING].sort((a, b) => a.cost - b.cost)[0]!;

export interface Strategy {
  /** Baristas hired on the morning of day 1: none, the cheapest candidate, or every candidate the team has room for. */
  hire: 'none' | 'one' | 'all';
  /**
   * 'level1' buys level 1 of each tool from the morning it opens, once the
   * money covers it and tonight's wages; 'all' buys every level of every open
   * tool the money covers, keeping nothing back for wages and rent.
   */
  tools: 'none' | 'level1' | 'all';
  /** Price policy from day 1. */
  price: 'standard' | 'high' | 'low';
  /**
   * 'odd' runs the cheapest campaign on days 1, 3, 5 and 7 when it leaves
   * tonight's wages; 'daily' starts every campaign the money covers each morning.
   */
  marketing: 'none' | 'odd' | 'daily';
  /** Turns each calendar item on the morning it opens, before the restock, as "Bán thử" does (#214); off when absent. */
  newItems?: boolean;
  /** Roles in hiring order, starting over past the last; everyone a barista when absent. */
  roles?: readonly StaffRole[];
  /** Hires before the restock, so the suggestion counts the team (#195); restocks first when absent. */
  hireFirst?: boolean;
  /** Restocks once more after the campaigns, so the suggestion counts the one just started. */
  restockAgain?: boolean;
}

/** a–e are sensible play; f ('chơi tồi') plays badly: f_bad makes everyone a barista, f_split hands out every role. */
export const STRATEGIES: Record<string, Strategy> = {
  a_basic: { hire: 'none', tools: 'none', price: 'standard', marketing: 'none' },
  b_hire: { hire: 'one', tools: 'none', price: 'standard', marketing: 'none' },
  c_tools: { hire: 'one', tools: 'level1', price: 'standard', marketing: 'none' },
  d_high_price: { hire: 'one', tools: 'level1', price: 'high', marketing: 'none' },
  e_marketing: { hire: 'one', tools: 'level1', price: 'standard', marketing: 'odd' },
  f_bad: { hire: 'all', tools: 'all', price: 'low', marketing: 'daily' },
  f_split: { hire: 'all', tools: 'all', price: 'low', marketing: 'daily', roles: ['barista', 'server', 'cleaner'] },
};
export const SENSIBLE = ['a_basic', 'b_hire', 'c_tools', 'd_high_price', 'e_marketing'];
export const BAD = 'f_bad';
/** Both ways of hiring everyone and running every campaign. */
export const SPENDERS = [BAD, 'f_split'] as const;
/** b–e: the sensible strategies that hire. */
export const HIRING = SENSIBLE.filter((name) => STRATEGIES[name]!.hire !== 'none');
/** More seeds for the share of b–e games with 3 cups. */
export const SHARE_SEEDS = [...SEEDS, 7, 2026, 123, 555];
/** b–e with new items on sale get 3 cups in this share of Normal games. */
export const NORMAL_SHARE = [0.5, 0.75] as const;
/**
 * Most games of SHARE_SEEDS the spenders get 3 cups in, hiring first with new
 * items on sale. Easy is not held back: a goal that does so costs b–e more games
 * than the spenders, because the score counts only half of what the spenders pay
 * for tools (docs/reports/steady-30.md).
 */
export const SPENDER_THREE_CUPS: Readonly<Record<Difficulty, Readonly<Record<(typeof SPENDERS)[number], number>>>> = {
  easy: { f_bad: 9, f_split: 10 },
  normal: { f_bad: 5, f_split: 5 },
  hard: { f_bad: 0, f_split: 0 },
};

export interface WeekRow {
  revenue: number;
  /** revenue − ingredient cost of what was used − wages − rent − upgrades and marketing bought. */
  profit: number;
  /** Profit the week score counts (weekProfit: upgrades spread over UPGRADE_AMORTIZE_WEEKS from week 1, E-11); 0 when bankrupt. */
  scoreProfit: number;
  wages: number;
  rent: number;
  /** Upgrades and marketing bought over the week. */
  spent: number;
  minMoney: number;
  endMoney: number;
  /** The shop went bankrupt; the week stops that evening. */
  bankrupt: boolean;
  /** Days played, the bankrupt day included. */
  days: number;
  cups: number;
  /** Customers who left angry, as a 0..100 share of arrivals. */
  abandonPct: number;
  stars: number;
  score: number;
  trophies: number;
  /** Week days with nothing new to decide: no unlock that morning and no day event. */
  flatDays: number;
  /** Week days (1..7) on which a tool was bought. */
  toolDays: number[];
}

function playMorning(state: GameState, s: Strategy, weekDay: number, track: () => void): void {
  // E-28: High expires after 7 days, so it is set again whenever it has lapsed (never inside one 7-day week).
  if (s.price !== 'standard' && policyLevel(state, 'price') !== s.price) expect(dispatch(state, { type: 'set_policy', policy: 'price', level: s.price })).toBe(true);
  // Day 1 opens the starter menu, not a new item.
  for (const itemId of s.newItems && weekDay > 1 ? weekUnlockDay(weekDay)!.unlocks.menu : []) expect(dispatch(state, { type: 'set_menu_item', itemId, enabled: true })).toBe(true);
  if (s.hireFirst) hireMorning(state, s, weekDay);
  dispatch(state, { type: 'apply_restock' });
  track();
  if (!s.hireFirst) hireMorning(state, s, weekDay);
  if (s.marketing === 'odd' && weekDay % 2 === 1 && state.money >= CHEAPEST_CAMPAIGN.cost + totalWages(state)) {
    expect(dispatch(state, { type: 'start_campaign', campaignId: CHEAPEST_CAMPAIGN.id })).toBe(true);
    track();
  }
  if (s.marketing === 'daily') {
    for (const c of [...MARKETING].sort((a, b) => b.cost - a.cost)) {
      if (state.money >= c.cost) dispatch(state, { type: 'start_campaign', campaignId: c.id });
    }
    track();
  }
  if (s.restockAgain) {
    dispatch(state, { type: 'apply_restock' });
    track();
  }
}

function hireMorning(state: GameState, s: Strategy, weekDay: number): void {
  if (s.hire === 'one' && weekDay === 1) {
    const pick = [...state.candidates].sort((a, b) => a.wagePerDay - b.wagePerDay || a.id - b.id)[0]!;
    expect(dispatch(state, { type: 'hire_staff', candidateId: pick.id, role: 'barista' })).toBe(true);
  }
  if (s.hire === 'all' && weekDay === 1) {
    // Stops being accepted once the team is full.
    for (const c of [...state.candidates]) dispatch(state, { type: 'hire_staff', candidateId: c.id, role: s.roles?.[state.staff.length % s.roles.length] ?? 'barista' });
  }
}

export function buyTools(state: GameState, s: Strategy, toolDays: number[], weekDay: number, track: () => void): void {
  for (const id of TOOLS) {
    if (!isUnlocked(state, 'upgrade', id) || (s.tools === 'level1' && (state.upgrades[id] ?? 0) > 0)) continue;
    const reserve = s.tools === 'all' ? 0 : totalWages(state);
    for (let cost = nextUpgradeCost(state, id); cost !== null && state.money - cost >= reserve; cost = nextUpgradeCost(state, id)) {
      expect(dispatch(state, { type: 'buy_upgrade', upgradeId: id })).toBe(true);
      toolDays.push(weekDay);
      track();
      if (s.tools === 'level1') break;
    }
  }
}

export function playWeek(difficulty: Difficulty, seed: number, s: Strategy): WeekRow {
  const state = createNewGame('Quán P22', difficulty, seed);
  let minMoney = state.money;
  const track = () => {
    minMoney = Math.min(minMoney, state.money);
  };
  let revenue = 0;
  let cogs = 0;
  let wages = 0;
  let rent = 0;
  let spent = 0;
  let cups = 0;
  let arrived = 0;
  let lost = 0;
  let flatDays = 0;
  const toolDays: number[] = [];
  let before = new Set<string>();
  let days = 0;
  for (let weekDay = 1; weekDay <= WEEK_LENGTH && !state.bankrupt; weekDay++) {
    days = weekDay;
    if (weekDay > 1) expect(dispatch(state, { type: 'next_day' })).toBe(true);
    state.events = [];
    const now = unlockedIds(state);
    const opened = [...now].some((id) => !before.has(id));
    before = now;
    if (!opened && todayPlan(state)!.event === 'none') flatDays++;
    // Hire before buying, so the tool budget keeps tonight's wage in hand.
    playMorning(state, s, weekDay, track);
    if (s.tools !== 'none') buyTools(state, s, toolDays, weekDay, track);
    playDay(state, { onMinute: track });
    track();
    const t = state.today;
    revenue += t.revenue;
    cogs += t.ingredientCost;
    wages += t.wages;
    rent += t.rent ?? 0;
    spent += t.upgradeCost + t.marketingCost;
    cups += cupsSold(t);
    arrived += t.customersArrived;
    lost += t.customersLost;
  }
  // A bankrupt run never reaches the week score: it counts as 0 points and no cups.
  const result = state.bankrupt ? { stars: 0, score: 0, cups: 0 } : state.week!.result!;
  expect(result).toBeTruthy();
  return {
    revenue,
    profit: revenue - cogs - wages - rent - spent,
    scoreProfit: state.bankrupt ? 0 : (state.week!.result!.profit ?? 0),
    wages,
    rent,
    spent,
    minMoney,
    endMoney: state.money,
    bankrupt: state.bankrupt,
    days,
    cups,
    abandonPct: arrived > 0 ? (lost / arrived) * 100 : 0,
    stars: result.stars,
    score: result.score,
    trophies: result.cups,
    flatDays,
    toolDays,
  };
}

export const NUMERIC = ['revenue', 'profit', 'wages', 'rent', 'spent', 'minMoney', 'endMoney', 'cups', 'abandonPct', 'stars', 'score', 'trophies', 'flatDays'] as const;
type NumericKey = (typeof NUMERIC)[number];

export function mean(rows: readonly WeekRow[], key: NumericKey): number {
  return rows.reduce((s, r) => s + r[key], 0) / rows.length;
}

export const k = (v: number) => `${Math.round(v / 1000).toLocaleString('en-US')}k`;
export const FORMAT: Record<NumericKey, (v: number) => string> = {
  revenue: k,
  profit: k,
  wages: k,
  rent: k,
  spent: k,
  minMoney: k,
  endMoney: k,
  cups: (v) => v.toFixed(0),
  abandonPct: (v) => `${v.toFixed(1)}%`,
  stars: (v) => v.toFixed(2),
  score: (v) => v.toFixed(1),
  trophies: (v) => v.toFixed(2),
  flatDays: (v) => v.toFixed(1),
};

export function markdownTable(head: string[], body: string[][]): string {
  return [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...body.map((r) => `| ${r.join(' | ')} |`)].join('\n');
}
