import { expect } from 'vitest';
import { UPGRADES } from '../../src/sim/data/upgrades';
import { WEEK_LENGTH, dayUnlockDay, weekReward } from '../../src/sim/data/week';
import { dailyRent, totalWages } from '../../src/sim/economy';
import { LEVELS, MAX_SHOP_LEVEL, maxLevelBonus } from '../../src/sim/data/levels';
import { dispatch, nextUpgradeCost } from '../../src/sim/index';
import { nextUpgradeTicketCost, upgradeBlockedReason, upgradeLevel } from '../../src/sim/upgrades';
import { autoRestockSuggestion } from '../../src/sim/inventory';
import { isUnlocked, weekDay, weekIndex } from '../../src/sim/progression';
import { createNewGame } from '../../src/sim/state';
import { streetOf } from '../../src/sim/street';
import type { Difficulty, GameState, UpgradeId } from '../../src/sim/types';
import { readWay } from '../longsim/street';
import { playDay } from './helpers';

/**
 * The strategies of the P23 long-run economy and the 8 weeks each one plays.
 * p23-curve.ts holds what those weeks have to show.
 */

export const SEEDS = [1, 42, 777];
export const WEEKS = 8;

export interface Strategy {
  /** Morning of the day one barista is hired on; none when absent. */
  hireDay?: number;
  /** Every morning buy the cheapest open upgrade or tool, again and again, while the money keeps tonight's wages and tomorrow's restock. */
  spend: boolean;
  /** Every STEADY_VISIT_EVERY days open Nâng cấp once and buy at most one item: the cheapest steadyPick allows that keeps tonight's wages and tomorrow's restock. */
  steady: boolean;
  /** Picks the week's way to sell from the Monday numbers (#268); a strategy without it never picks. */
  reads?: boolean;
}

/** b_steady opens Nâng cấp on days 3, 6, 9, … */
const STEADY_VISIT_EVERY = 3;

/** Effects that bring more customers, serve them faster or make them pay more; ice_maker (cost only) has none of them. */
const REVENUE_EFFECTS = ['capacity', 'ratingBonus', 'appeal', 'brewSpeed', 'coffeeBrewSpeed', 'coldBrewSpeed', 'foodBrewSpeed', 'foodAppeal', 'priceBonus'] as const;

const TOOLS = new Set<UpgradeId>(LEVELS.flatMap((l) => l.unlocks.tools));

/** b_steady buys only items that affect revenue, and no tool the week-1 calendar does not open (cold_brew_tower, oven). */
function steadyPick(id: UpgradeId): boolean {
  if (TOOLS.has(id) && dayUnlockDay('upgrade', id) > WEEK_LENGTH) return false;
  const def = UPGRADES.find((u) => u.id === id)!;
  return REVENUE_EFFECTS.some((e) => (def.effectPerLevel[e] ?? 0) > 0);
}

/**
 * The P22 strategies a and c, with c spending on every upgrade (not only tools)
 * over the long run, and b_steady: the relaxed player. b_steady hires one
 * barista on day 2, keeps the Standard price, runs no marketing, and every 3
 * days (days 3, 6, 9, …) makes one Nâng cấp visit buying at most one item: the
 * cheapest open one that affects revenue (steadyPick: no ice_maker, no tool
 * unlocked after day 7), if the money keeps tonight's wages and tomorrow's
 * restock. All strategies keep the Standard price and run no marketing.
 */
export const STRATEGIES: Record<string, Strategy> = {
  a_basic: { spend: false, steady: false },
  c_spend: { hireDay: 1, spend: true, steady: false },
  b_steady: { hireDay: 2, spend: false, steady: true },
};

export interface WeekRow {
  week: number;
  revenue: number;
  /** Week revenue target (the week's goal). */
  revenueTarget: number;
  /** Profit the score counts (weekProfit: upgrades spread over UPGRADE_AMORTIZE_WEEKS) and its target. */
  scoreProfit: number;
  profitTarget: number;
  /** Sum of the daily profits (revenue less ingredients, wages and marketing); upgrades are not in it. */
  profit: number;
  /** Upgrades bought over the week. */
  spent: number;
  /** Cup reward paid at the end of the week. */
  reward: number;
  endMoney: number;
  minMoney: number;
  level: number;
  xp: number;
  /** Open upgrades below their cap at the shop's level at the end of the week: can be bought now. */
  buyable: number;
  /** Upgrades below their cap at the top shop level: still to be bought, now or once a level opens more. */
  left: number;
  stars: number;
  score: number;
  cups: number;
  /** Loyalty tickets ('Tem') held at the end of the week, less the challenge and milestone Tem set aside. */
  tickets: number;
  /** Tem spent on upgrades from day 1 to the end of the week (cumulative). */
  ticketsSpent: number;
  /** The game had gone bankrupt by the end of the week. */
  bankrupt: boolean;
}

function enableUnlocked(state: GameState): void {
  for (const m of state.menu) {
    if (!m.enabled && isUnlocked(state, 'menu', m.id)) dispatch(state, { type: 'set_menu_item', itemId: m.id, enabled: true });
  }
}

/** Tonight's wages and rent plus tomorrow's restock: what the suggestion would cost once today's stock is used up. */
function reserve(state: GameState): number {
  const drained = structuredClone(state);
  for (const item of drained.inventory) item.qty = 0;
  return totalWages(state) + dailyRent(state) + autoRestockSuggestion(drained).totalCost;
}

/**
 * Tem the week challenges (E-16) and the regulars' milestones (E-18) paid this
 * game. The strategies set them aside and spend only the Tem of the older
 * sources, and the tickets column leaves them out, so the tables keep the
 * numbers they had before the challenges and the milestones.
 */
let challengeTem = 0;

/** Tem the strategies may spend: the balance less the challenge Tem set aside. */
function spendableTickets(state: GameState): number {
  return (state.retention?.tickets ?? 0) - challengeTem;
}

/** Buys the cheapest open upgrade `pick` allows while `affordable(cost)` holds, again and again, at most `max` times. */
function buyCheapest(state: GameState, track: () => void, affordable: (cost: number) => boolean, pick: (id: UpgradeId) => boolean = () => true, max = 100): number {
  let ticketsSpent = 0;
  for (let guard = 0; guard < max; guard++) {
    let best: { id: UpgradeId; cost: number } | null = null;
    for (const def of UPGRADES) {
      if (!pick(def.id) || !isUnlocked(state, 'upgrade', def.id)) continue;
      const cost = nextUpgradeCost(state, def.id);
      if (cost === null || !affordable(cost)) continue;
      // P27 furniture priced in tickets, or needing the side room first, waits until it can be bought.
      if ((nextUpgradeTicketCost(state, def.id) ?? 0) > spendableTickets(state) || upgradeBlockedReason(state, def.id)) continue;
      if (best === null || cost < best.cost) best = { id: def.id, cost };
    }
    if (!best) return ticketsSpent;
    ticketsSpent += nextUpgradeTicketCost(state, best.id) ?? 0;
    expect(dispatch(state, { type: 'buy_upgrade', upgradeId: best.id })).toBe(true);
    track();
  }
  return ticketsSpent;
}

function buyable(state: GameState): number {
  return UPGRADES.filter((u) => isUnlocked(state, 'upgrade', u.id) && nextUpgradeCost(state, u.id) !== null).length;
}

function left(state: GameState): number {
  return UPGRADES.filter((u) => upgradeLevel(state, u.id) < u.maxLevel + maxLevelBonus(MAX_SHOP_LEVEL, u.id)).length;
}

/** Plays the morning; returns the Tem spent on upgrades. */
function morning(state: GameState, s: Strategy, track: () => void): number {
  if (s.reads && streetOf(state) && weekDay(state) === 1) expect(dispatch(state, { type: 'set_sell_way', way: readWay(state) })).toBe(true);
  enableUnlocked(state);
  dispatch(state, { type: 'apply_restock' });
  track();
  if (state.day === s.hireDay) {
    const pick = [...state.candidates].sort((a, b) => a.wagePerDay - b.wagePerDay || a.id - b.id)[0]!;
    expect(dispatch(state, { type: 'hire_staff', candidateId: pick.id, role: 'barista' })).toBe(true);
  }
  let tickets = 0;
  if (s.spend) tickets += buyCheapest(state, track, (cost) => state.money - reserve(state) >= cost);
  if (s.steady && state.day % STEADY_VISIT_EVERY === 0) tickets += buyCheapest(state, track, (cost) => state.money - reserve(state) >= cost, steadyPick, 1);
  return tickets;
}

export function playWeeks(difficulty: Difficulty, seed: number, s: Strategy, stories = false): WeekRow[] {
  const state = createNewGame('Quán P23', difficulty, seed);
  state.streetStories = stories;
  const rows: WeekRow[] = [];
  let minMoney = state.money;
  const track = () => {
    minMoney = Math.min(minMoney, state.money);
  };
  let spent = 0;
  let ticketsSpent = 0;
  challengeTem = 0;
  for (let day = 1; day <= WEEKS * WEEK_LENGTH; day++) {
    if (day > 1) expect(dispatch(state, { type: 'next_day' })).toBe(true);
    state.events = [];
    ticketsSpent += morning(state, s, track);
    for (const e of playDay(state, { onMinute: track })) {
      if (e.type === 'tickets_earned' && (e.reason === 'challenge' || e.reason === 'regular_milestone')) challengeTem += e.amount;
    }
    track();
    spent += state.today.upgradeCost;
    const result = state.week!.result;
    if (!result) continue;
    const summary = state.week!.archive!.at(-1)!;
    rows.push({
      week: weekIndex(state),
      revenue: summary.revenue,
      revenueTarget: result.revenueTarget,
      scoreProfit: result.profit ?? 0,
      profitTarget: result.profitTarget ?? 0,
      profit: summary.profit,
      spent,
      reward: weekReward(difficulty, result.cups),
      endMoney: state.money,
      minMoney,
      level: state.shopLevel,
      xp: state.xp,
      buyable: buyable(state),
      left: left(state),
      stars: result.stars,
      score: result.score,
      cups: result.cups,
      tickets: spendableTickets(state),
      ticketsSpent,
      bankrupt: state.bankrupt,
    });
    spent = 0;
  }
  return rows;
}

export const k = (v: number) => `${Math.round(v / 1000).toLocaleString('en-US')}k`;

export function markdownTable(head: string[], body: string[][]): string {
  return [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...body.map((r) => `| ${r.join(' | ')} |`)].join('\n');
}

export const mean = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length;
