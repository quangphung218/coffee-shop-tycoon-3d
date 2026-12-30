import { SELL_WAYS } from '../../src/sim/data/street';
import { MARKETING } from '../../src/sim/data/marketing';
import { UPGRADES } from '../../src/sim/data/upgrades';
import { WEEK_LENGTH } from '../../src/sim/data/week';
import { dailyRent, totalWages } from '../../src/sim/economy';
import { bestSellWay, dispatch, nextUpgradeCost, sellWayOptions } from '../../src/sim/index';
import { getIngredient } from '../../src/sim/data/ingredients';
import { autoRestockSuggestion, restockPlan } from '../../src/sim/inventory';
import { policyLevel } from '../../src/sim/policies';
import { isUnlocked, weekDay, weekIndex } from '../../src/sim/progression';
import { maxStaff } from '../../src/sim/staffGrowth';
import { createNewGame } from '../../src/sim/state';
import { nextUpgradeTicketCost, upgradeBlockedReason } from '../../src/sim/upgrades';
import type { Difficulty, GameState, SellWay, Staff, StaffRole, StreetPart, StreetStoryId, UpgradeId } from '../../src/sim/types';
import { runOpenDay } from '../integration/helpers';

/**
 * Players of the street-story measurement (#268, docs/reports/street-stories.md).
 * Each plays `weeks` weeks with the rule on or off and gives one row a week.
 * street-suite.ts turns the rows into the criteria of the issue.
 */

/** How a player picks the week's way to sell. */
export type WayPick =
  /** Reads the Monday numbers: the smaller of guests and capacity, times the profit of each guest. */
  | 'reader'
  /** Knows which way wins most often for these stories, whatever the shop (TABLE). */
  | 'table'
  /** Never picks. */
  | 'none'
  | SellWay;

export interface StreetBot {
  pick: WayPick;
  /** Hires in this order, one a day from day 1, when the money allows. */
  roles: readonly StaffRole[];
  /** Buys every upgrade it can afford up to this week. */
  buyUntilWeek?: number;
  /** Buys one upgrade every third day instead. */
  slowBuyer?: boolean;
  /** Keeps the strongest campaign it can afford running. */
  campaign?: boolean;
  /** Keeps High price and High wage set in weeks without stories (from week 3). */
  highPolicies?: boolean;
  /** Game minutes between two jobs of the player. */
  tapEvery?: number;
  /** What it tries to gain on the goal with, from week 3 on. */
  trick?: 'leave' | 'dismiss' | 'save_monday' | 'save_tuesday';
}

const TEAM: readonly StaffRole[] = ['barista', 'server', 'cleaner', 'barista'];

/**
 * The good player: a job a minute, every upgrade it can afford. The fourth
 * hire is the second barista: on day 29 this shop is the upgraded one of the
 * issue (capacity 386 against 390, 374 million against 388), while with a
 * marketer it is not (352, 299 million).
 */
export const GOOD: StreetBot = { pick: 'reader', roles: TEAM, campaign: true, highPolicies: true };
/** Looks in every 10 game minutes, buys now and then, runs no campaign and never picks a way. */
export const CASUAL: StreetBot = { pick: 'none', roles: ['barista', 'server'], slowBuyer: true, tapEvery: 10 };
/** Six shops the same two stories are compared over. */
export const SHOPS: Readonly<Record<string, StreetBot>> = {
  good: GOOD,
  stops: { ...GOOD, buyUntilWeek: 1 },
  slow: { ...GOOD, slowBuyer: true },
  two_staff: { ...GOOD, roles: ['barista', 'server'] },
  six_staff: { ...GOOD, roles: [...TEAM, 'server', 'marketer'] },
  no_server: { ...GOOD, roles: ['barista', 'barista'] },
};

/** Every player of the measurement, by name. */
export const BOTS: Readonly<Record<string, StreetBot>> = {
  ...SHOPS,
  casual: CASUAL,
  soft: { ...GOOD, pick: 'soft' },
  high: { ...GOOD, pick: 'high' },
  hands: { ...GOOD, pick: 'hands' },
  leave: { ...GOOD, trick: 'leave' },
  dismiss: { ...GOOD, trick: 'dismiss' },
  save_monday: { ...GOOD, trick: 'save_monday' },
  save_tuesday: { ...GOOD, trick: 'save_tuesday' },
  ...Object.fromEntries(Object.entries(SHOPS).map(([name, bot]) => [`${name}_table`, { ...bot, pick: 'table' as const }])),
};

/** The way that wins most often per story set over SHOPS, seeds 101-130 (key: stories sorted). */
export const TABLE: Record<string, SellWay> = {
  rival: 'soft',
  rush: 'hands',
  feast: 'high',
  'rival,rush': 'hands',
  'feast,rival': 'soft',
  'feast,rush': 'high',
};

export const storyKey = (stories: readonly StreetStoryId[]) => [...stories].sort().join(',');

export interface StreetRow {
  week: number;
  cups: number;
  score: number;
  revenue: number;
  profit: number;
  revenueTarget: number;
  profitTarget: number;
  stars: number;
  served: number;
  arrived: number;
  /** Money at the end of the week. */
  money: number;
  /** Way and model of a week with stories; absent otherwise. */
  key?: string;
  way?: SellWay | null;
  best?: SellWay;
  reason?: string;
  capacity?: number;
  wanted?: number;
  stockoutShare?: number;
  ways?: StreetPart['ways'];
  /** Profit of the way the Monday numbers point at, over that of the model's best way, at Monday's size. */
  readShare?: number;
  /** The way the Monday numbers point at, whatever the bot picks. */
  read?: SellWay;
  /** The way the picture of those numbers points at (drawnWay). */
  drawn?: SellWay;
  /** Profit of the same week played from the same evening with each way (playWays). */
  real?: Record<SellWay, number>;
}

export interface StreetRun {
  rows: StreetRow[];
  bankruptDay?: number;
}

const CAMPAIGNS = [...MARKETING].sort((a, b) => b.customerMult - a.customerMult);

function reserve(state: GameState): number {
  const drained = structuredClone(state);
  for (const item of drained.inventory) item.qty = 0;
  return totalWages(state) + dailyRent(state) + autoRestockSuggestion(drained).totalCost;
}

/** Buys the cheapest upgrade the spare money covers, `max` times. */
function buyCheapest(state: GameState, max: number): void {
  const keep = reserve(state);
  for (let i = 0; i < max; i++) {
    let best: { id: UpgradeId; cost: number } | null = null;
    for (const def of UPGRADES) {
      const cost = isUnlocked(state, 'upgrade', def.id) ? nextUpgradeCost(state, def.id) : null;
      if (cost === null || state.money - keep < cost || (best && cost >= best.cost)) continue;
      if ((nextUpgradeTicketCost(state, def.id) ?? 0) > (state.retention?.tickets ?? 0) || upgradeBlockedReason(state, def.id)) continue;
      best = { id: def.id, cost };
    }
    if (!best || !dispatch(state, { type: 'buy_upgrade', upgradeId: best.id })) return;
  }
}

/** The way a player who compares the Monday numbers takes. */
export function readWay(state: GameState): SellWay {
  const value = sellWayOptions(state).map((o) => ({ way: o.way as SellWay, money: Math.min(o.guests, o.capacity) * o.profitPerGuest }));
  return value.reduce((a, b) => (b.money > a.money ? b : a)).way;
}

/** Columns up to the door of the largest way, and coins of the tallest stack, as the Monday screen draws them (issue #268, Scale). */
const DOOR_COLUMN = 13;
const COINS = 10;

/**
 * The way a player takes who only looks at the Monday picture: whole heads on
 * stacks cut to a tenth of a coin, the largest block wins and the higher stack
 * breaks a tie. It rounds as wayRows (src/ui/panels/street.ts) draws; a test in
 * tests/ui/street-ui.test.ts keeps the two alike.
 */
export function drawnWay(state: GameState): SellWay {
  const options = sellWayOptions(state);
  const head = Math.max(...options.map((o) => o.capacity)) / DOOR_COLUMN;
  const heads = options.map((o) => Math.min(Math.round(o.guests / head), Math.round(o.capacity / head)));
  const stacks = options.map((o, i) => (heads[i]! >= 1 ? (Math.min(o.guests, o.capacity) * o.profitPerGuest) / heads[i]! : 0));
  const top = Math.max(0, ...stacks);
  const rows = options.map((o, i) => {
    const coins = top > 0 ? Math.max(0, Math.round((10 * COINS * stacks[i]!) / top) / 10) : 0;
    return { way: o.way as SellWay, block: heads[i]! * coins, coins };
  });
  return rows.reduce((a, b) => (b.block > a.block || (b.block === a.block && b.coins > a.coins) ? b : a)).way;
}

function hire(state: GameState, roles: readonly StaffRole[], perDay: number): void {
  for (let i = 0; i < perDay && state.staff.length < Math.min(roles.length, maxStaff(state)); i++) {
    const pick = [...state.candidates].sort((a, b) => a.wagePerDay - b.wagePerDay || a.id - b.id)[0];
    if (!pick || (state.staff.length > 0 && state.money - reserve(state) < pick.wagePerDay * WEEK_LENGTH)) return;
    dispatch(state, { type: 'hire_staff', candidateId: pick.id, role: roles[state.staff.length]! });
  }
}

/** The shop as `crew` would staff it. */
function staffedBy(state: GameState, crew: readonly Staff[]): GameState {
  return { ...structuredClone(state), staff: structuredClone([...crew]) };
}

/**
 * Buys what "Nhập gợi ý" would plan for `crew`. A player who sent the staff off
 * knows who will work today; planned for an empty shop, the stock ran out and
 * the trick lost for that, not for the rule that stops it.
 */
function restockFor(state: GameState, crew: readonly Staff[]): void {
  for (const line of restockPlan(staffedBy(state, crew)).buy) {
    dispatch(state, { type: 'buy_ingredient', ingredientId: line.id, packs: line.qty / getIngredient(line.id).packSize });
  }
}

export interface StreetOptions {
  /** Plays on from this evening (phase 'report') instead of from day 1; the state given is not changed. */
  from?: GameState;
  /** Called on the evening before each week, before a trick or next_day touches the state. */
  onEve?: (state: GameState, week: number) => void;
  /** Called each morning, once the shop is bought and staffed, before the doors open. */
  onOpen?: (state: GameState) => void;
  /** Called each evening, once the day is booked. */
  onClose?: (state: GameState) => void;
}

/** Plays to the end of week `weeks`: one row for each week that ends on the way. */
export function playStreet(difficulty: Difficulty, seed: number, bot: StreetBot, stories: boolean, weeks = 12, options: StreetOptions = {}): StreetRun {
  const state = options.from ? structuredClone(options.from) : createNewGame('Quán phố', difficulty, seed);
  if (stories) state.streetStories = true;
  const run: StreetRun = { rows: [] };
  let readShare: number | undefined;
  let read: SellWay | undefined;
  let drawn: SellWay | undefined;
  /** The staff before a trick sent them off, until the shop has as many again. */
  let crew: Staff[] = [];
  for (let day = options.from ? state.day + 1 : 1; day <= weeks * WEEK_LENGTH; day++) {
    if (day > 1 && day % WEEK_LENGTH === 1) options.onEve?.(state, (day - 1) / WEEK_LENGTH + 1);
    const trick = weekIndex(state) + (day % WEEK_LENGTH === 1 && day > 1 ? 1 : 0) >= 3 ? bot.trick : undefined;
    // Sent off on the evening before the goal is set, called back once the doors are open.
    const monday = day > 1 && day % WEEK_LENGTH === 1;
    if (monday && (trick === 'leave' || trick === 'dismiss')) {
      crew = structuredClone(state.staff);
      for (const m of [...state.staff]) dispatch(state, trick === 'leave' ? { type: 'assign_role', staffId: m.id, role: 'none' } : { type: 'fire_staff', staffId: m.id });
    }
    if (day > 1) dispatch(state, { type: 'next_day' });
    state.events = [];
    const week = weekIndex(state);
    const today = weekDay(state);
    for (const m of state.menu) if (!m.enabled && isUnlocked(state, 'menu', m.id)) dispatch(state, { type: 'set_menu_item', itemId: m.id, enabled: true });
    const street = state.week?.street;
    if (street && today === 1) {
      // A player who sent the staff off still knows what the shop is worth with them.
      const shop = crew.length ? staffedBy(state, crew) : state;
      read = readWay(shop);
      drawn = drawnWay(shop);
      const best = bestSellWay(shop)!;
      const options = Object.fromEntries(sellWayOptions(shop).map((o) => [o.way, o.profit]));
      readShare = options[read]! / options[best]!;
      if (bot.pick !== 'none') {
        const way = bot.pick === 'reader' ? read : bot.pick === 'table' ? TABLE[storyKey(street.stories)]! : bot.pick;
        dispatch(state, { type: 'set_sell_way', way });
      }
    }
    if (!street && bot.highPolicies && week >= 3) {
      for (const policy of ['price', 'wage'] as const) if (policyLevel(state, policy) !== 'high') dispatch(state, { type: 'set_policy', policy, level: 'high' });
    }
    if (bot.campaign && state.campaigns.length === 0) {
      const spare = state.money - reserve(state);
      const campaign = CAMPAIGNS.find((c) => c.cost * 3 <= spare);
      if (campaign) dispatch(state, { type: 'start_campaign', campaignId: campaign.id });
    }
    hire(state, bot.roles, trick === 'dismiss' ? 3 : 1);
    if (crew.length) restockFor(state, crew);
    else dispatch(state, { type: 'apply_restock' });
    const saving = (trick === 'save_monday' && today !== 1) || (trick === 'save_tuesday' && today !== 2);
    if (!saving && week <= (bot.buyUntilWeek ?? Infinity)) {
      if (!bot.slowBuyer) buyCheapest(state, 100);
      else if (day % 3 === 0) buyCheapest(state, 1);
    }
    options.onOpen?.(state);
    dispatch(state, { type: 'start_day' });
    if (trick === 'leave') for (const m of crew) dispatch(state, { type: 'assign_role', staffId: m.id, role: m.role });
    if (trick === 'leave' || state.staff.length >= crew.length) crew = [];
    runOpenDay(state, { playEvery: bot.tapEvery });
    options.onClose?.(state);
    if (state.bankrupt) {
      run.bankruptDay = state.day;
      break;
    }
    const r = state.week!.result;
    if (!r) continue;
    const days = [...state.history, state.today].filter((d) => d.day >= state.week!.startedDay);
    run.rows.push({
      week,
      cups: r.cups,
      score: r.score,
      revenue: r.revenue,
      profit: r.profit ?? 0,
      revenueTarget: r.revenueTarget,
      profitTarget: r.profitTarget ?? 0,
      stars: r.stars,
      served: days.reduce((s, d) => s + d.customersServed, 0),
      arrived: days.reduce((s, d) => s + d.customersArrived, 0),
      money: state.money,
      ...(r.street
        ? {
            key: storyKey(r.street.stories),
            way: r.street.way,
            best: r.street.best,
            reason: r.street.reason,
            capacity: r.street.capacity,
            wanted: r.street.wanted,
            stockoutShare: r.street.stockoutShare,
            ways: state.week!.street!.booked.ways,
            readShare,
            read,
            drawn,
          }
        : {}),
    });
  }
  return run;
}

/** What a way counts as when the shop goes bankrupt before its week ends: less than any other. */
const BANKRUPT_PROFIT = -1_000_000_000;

/**
 * playStreet, then every week with stories again from the same evening with
 * the two ways the bot did not pick: `real` is what each way earns in play,
 * not what the model says it would.
 */
export function playWays(difficulty: Difficulty, seed: number, bot: StreetBot, weeks = 12): StreetRun {
  const eves = new Map<number, GameState>();
  const run = playStreet(difficulty, seed, bot, true, weeks, { onEve: (s, week) => void eves.set(week, structuredClone(s)) });
  for (const row of run.rows) {
    if (row.key === undefined) continue;
    const profitOf = (way: SellWay) => playStreet(difficulty, seed, { ...bot, pick: way }, true, row.week, { from: eves.get(row.week)! }).rows[0]?.profit ?? BANKRUPT_PROFIT;
    row.real = Object.fromEntries(SELL_WAYS.map((way) => [way, way === row.way ? row.profit : profitOf(way)])) as Record<SellWay, number>;
  }
  return run;
}

export { SELL_WAYS };
