import { describe, expect, it } from 'vitest';
import { DIFFICULTIES as DIFFICULTY_DEFS } from '../../src/sim/data/difficulty';
import { MARKETING } from '../../src/sim/data/marketing';
import { WEEK_GOALS, WEEK_LENGTH, weekUnlockDay } from '../../src/sim/data/week';
import { totalWages } from '../../src/sim/economy';
import { dispatch, nextUpgradeCost } from '../../src/sim/index';
import { policyLevel } from '../../src/sim/policies';
import { isUnlocked } from '../../src/sim/progression';
import { createNewGame } from '../../src/sim/state';
import type { Difficulty, GameState, StaffRole, ToolId } from '../../src/sim/types';
import { todayPlan } from '../../src/sim/week';
import { cupsSold, playDay, unlockedIds } from './helpers';

/**
 * P22 economy audit: plays a 7-day week per difficulty × strategy × seed and
 * prints the averages. Asserted: same seed → same numbers, money pressure
 * (sensible play a–e never goes bankrupt and never below zero on Easy, but
 * comes near the floor on Hard; bad play f goes bankrupt on at least half the
 * Hard seeds and falls into debt on every Normal seed), and the week score telling play apart (profit counts, Hard is
 * harder than Normal, high price beats tools-only on some seeds but not all);
 * the rest of the balance is read from the printed table
 * (docs/reports/p22-economy.md). The second half plays both morning orders,
 * restock then hire and hire then restock: hiring everyone and running every
 * campaign must not beat careful play in either (docs/reports/week1-balance.md).
 */

const SEEDS = [1, 42, 777, 2024, 31337, 9001];
const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
const TOOLS: readonly ToolId[] = ['grinder', 'pastry_case', 'blender', 'ice_maker', 'dishwasher'];
const CHEAPEST_CAMPAIGN = [...MARKETING].sort((a, b) => a.cost - b.cost)[0]!;
/** Profit lead over the same seed that counts as clearly more profitable. */
const CLEAR_PROFIT_LEAD = 1_500_000;

interface Strategy {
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
const STRATEGIES: Record<string, Strategy> = {
  a_basic: { hire: 'none', tools: 'none', price: 'standard', marketing: 'none' },
  b_hire: { hire: 'one', tools: 'none', price: 'standard', marketing: 'none' },
  c_tools: { hire: 'one', tools: 'level1', price: 'standard', marketing: 'none' },
  d_high_price: { hire: 'one', tools: 'level1', price: 'high', marketing: 'none' },
  e_marketing: { hire: 'one', tools: 'level1', price: 'standard', marketing: 'odd' },
  f_bad: { hire: 'all', tools: 'all', price: 'low', marketing: 'daily' },
  f_split: { hire: 'all', tools: 'all', price: 'low', marketing: 'daily', roles: ['barista', 'server', 'cleaner'] },
};
const SENSIBLE = ['a_basic', 'b_hire', 'c_tools', 'd_high_price', 'e_marketing'];
const BAD = 'f_bad';
/** Both ways of hiring everyone and running every campaign. */
const SPENDERS = [BAD, 'f_split'] as const;
/** On Hard, some a–e strategy's lowest money falls below this share of the starting money. */
const HARD_LOW_SHARE = 0.3;
/** Both morning orders, as Strategy.hireFirst. */
const ORDERS = [
  { label: 'restock then hire', hireFirst: false },
  { label: 'hire then restock', hireFirst: true },
] as const;
/**
 * a–e games with 3 cups of 30 per difficulty, [restock first, hire first],
 * with the starter menu only; kept within ±5. Measured with the week 1 goals
 * set after campaigns stopped adding up and baristas began to share the
 * machines. Before, restock first was 16 / 7 / 1 (E-03): those goals were met
 * without selling a single new item.
 */
const THREE_CUPS: Readonly<Record<Difficulty, readonly [number, number]>> = { easy: [3, 13], normal: [0, 2], hard: [0, 1] };
/**
 * The same with each new item on sale the morning it opens (#214). Before,
 * restock first was 24 / 24 / 9, where 24 is every game of b–e: a_basic, who
 * hires nobody, never gets 3 cups.
 */
const THREE_CUPS_NEW_ITEMS: Readonly<Record<Difficulty, readonly [number, number]>> = { easy: [18, 24], normal: [9, 14], hard: [5, 12] };
const CUPS_BAND = 5;
/** b–e: the sensible strategies that hire. */
const HIRING = SENSIBLE.filter((name) => STRATEGIES[name]!.hire !== 'none');
/** More seeds for the share of b–e games with 3 cups. */
const SHARE_SEEDS = [...SEEDS, 7, 2026, 123, 555];
/** b–e with new items on sale get 3 cups in this share of Normal games. */
const NORMAL_SHARE = [0.5, 0.75] as const;
/**
 * Most games of SHARE_SEEDS the spenders get 3 cups in, hiring first with new
 * items on sale. Easy is not held back: a goal that does so costs b–e more games
 * than the spenders, because the score counts only half of what the spenders pay
 * for tools (docs/reports/steady-30.md).
 */
const SPENDER_THREE_CUPS: Readonly<Record<Difficulty, Readonly<Record<(typeof SPENDERS)[number], number>>>> = {
  easy: { f_bad: 9, f_split: 10 },
  normal: { f_bad: 5, f_split: 5 },
  hard: { f_bad: 0, f_split: 0 },
};

interface WeekRow {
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

function buyTools(state: GameState, s: Strategy, toolDays: number[], weekDay: number, track: () => void): void {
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

function playWeek(difficulty: Difficulty, seed: number, s: Strategy): WeekRow {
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

const NUMERIC = ['revenue', 'profit', 'wages', 'rent', 'spent', 'minMoney', 'endMoney', 'cups', 'abandonPct', 'stars', 'score', 'trophies', 'flatDays'] as const;
type NumericKey = (typeof NUMERIC)[number];

function mean(rows: readonly WeekRow[], key: NumericKey): number {
  return rows.reduce((s, r) => s + r[key], 0) / rows.length;
}

const k = (v: number) => `${Math.round(v / 1000).toLocaleString('en-US')}k`;
const FORMAT: Record<NumericKey, (v: number) => string> = {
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

const SEED_HEAD = ['difficulty', 'strategy', 'seed', 'revenue', 'profit', 'minMoney', 'cups', 'abandon', 'stars', 'score', 'trophies', 'flatDays', 'toolDays', 'endMoney', 'bankrupt'];

function markdownTable(head: string[], body: string[][]): string {
  return [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...body.map((r) => `| ${r.join(' | ')} |`)].join('\n');
}

describe('P22 strategies: 3 difficulties × 7 strategies × 6 seeds', { timeout: 300_000 }, () => {
  const runs = new Map<string, WeekRow[]>();
  for (const d of DIFFICULTIES) {
    for (const [name, s] of Object.entries(STRATEGIES)) runs.set(`${d}/${name}`, SEEDS.map((seed) => playWeek(d, seed, s)));
  }

  it('prints the mean and per-seed tables', () => {
    const meanBody = [...runs].map(([key, rows]) => [...key.split('/'), ...NUMERIC.map((n) => FORMAT[n](mean(rows, n)))]);
    console.log(`Mean of seeds ${SEEDS.join(', ')}\n${markdownTable(['difficulty', 'strategy', ...NUMERIC], meanBody)}`);
    console.log(`Per seed\n${markdownTable(SEED_HEAD, seedRows())}`);
    expect(meanBody).toHaveLength(DIFFICULTIES.length * Object.keys(STRATEGIES).length);
  });

  const seedRows = () => [...runs].flatMap(([key, rows]) =>
    rows.map((r, i) => [
      ...key.split('/'),
      String(SEEDS[i]),
      k(r.revenue),
      k(r.profit),
      k(r.minMoney),
      String(r.cups),
      `${r.abandonPct.toFixed(1)}%`,
      r.stars.toFixed(2),
      String(r.score),
      String(r.trophies),
      String(r.flatDays),
      r.toolDays.join(',') || '-',
      k(r.endMoney),
      r.bankrupt ? `day ${r.days}` : '-',
    ]),
  );

  it('never bankrupts a–e on any difficulty', () => {
    for (const d of DIFFICULTIES) {
      for (const name of SENSIBLE) runs.get(`${d}/${name}`)!.forEach((r, i) => expect(r.bankrupt, `${d}/${name} seed ${SEEDS[i]}`).toBe(false));
    }
  });

  it('never lets a–e money drop below zero on Easy', () => {
    for (const name of SENSIBLE) runs.get(`easy/${name}`)!.forEach((r, i) => expect(r.minMoney, `${name} seed ${SEEDS[i]}`).toBeGreaterThanOrEqual(0));
  });

  it('brings some a–e strategy below 30% of the starting money on Hard', () => {
    const floor = DIFFICULTY_DEFS.hard.startMoney * HARD_LOW_SHARE;
    const lowest = SENSIBLE.map((name) => Math.min(...runs.get(`hard/${name}`)!.map((r) => r.minMoney)));
    console.log(`hard: lowest money of a–e ${lowest.map(k).join(' / ')} (30% of start: ${k(floor)})`);
    expect(Math.min(...lowest)).toBeLessThan(floor);
  });

  // Normal was bankrupt on 6 of 6 seeds while campaigns added up: the crowd they brought emptied the
  // shelves and sank the rating. With only the strongest campaign counting it is 0 of 6, so Normal asks
  // for what is still true on every seed: f falls into debt and stays below 2 cups.
  it('bankrupts f on at least half the seeds on Hard, and puts it in debt below 2 cups on every Normal seed', () => {
    for (const d of DIFFICULTIES) {
      const rows = runs.get(`${d}/${BAD}`)!;
      const broke = rows.filter((r) => r.bankrupt).length;
      console.log(`${d}: f bankrupt in ${broke}/${SEEDS.length} seeds, lowest money ${rows.map((r) => k(r.minMoney)).join(' / ')}`);
      if (d === 'hard') expect(broke, d).toBeGreaterThanOrEqual(SEEDS.length / 2);
      if (d === 'normal') {
        rows.forEach((r, i) => {
          expect(r.minMoney, `${d} seed ${SEEDS[i]}`).toBeLessThan(0);
          expect(r.trophies, `${d} seed ${SEEDS[i]}`).toBeLessThan(2);
        });
      }
    }
  });

  // Week 1 spreads tools over upgradeAmortizeWeeks like later weeks (E-11): only a share of their price
  // counts, so hiring alone no longer leads hiring plus tools by CLEAR_PROFIT_LEAD on the profit the
  // score counts (it is under 1.000.000đ on every seed). Profit still counts: on Easy the tools earn more
  // than their share and hiring plus tools scores higher on every seed.
  it('scores hiring plus tools above hiring alone on Easy, where the tools pay their week-1 share (E-11)', () => {
    for (const d of DIFFICULTIES) {
      const b = runs.get(`${d}/b_hire`)!;
      const c = runs.get(`${d}/c_tools`)!;
      SEEDS.forEach((seed, i) => {
        console.log(`${d} seed ${seed}: score profit/score b ${k(b[i]!.scoreProfit)}/${b[i]!.score} · c ${k(c[i]!.scoreProfit)}/${c[i]!.score}`);
        expect(b[i]!.scoreProfit - c[i]!.scoreProfit, `${d} seed ${seed}`).toBeLessThan(CLEAR_PROFIT_LEAD);
      });
    }
    const easyB = runs.get('easy/b_hire')!;
    const easyC = runs.get('easy/c_tools')!;
    SEEDS.forEach((seed, i) => expect(easyC[i]!.score, `easy seed ${seed}`).toBeGreaterThan(easyB[i]!.score));
  });

  // A "win" for d is a seed where its week score beats c's on the same seed.
  it('makes high price a trade-off: d beats c on some seeds but not on all, per difficulty', () => {
    for (const d of DIFFICULTIES) {
      const c = runs.get(`${d}/c_tools`)!;
      const dRows = runs.get(`${d}/d_high_price`)!;
      const wins = SEEDS.filter((_, i) => dRows[i]!.score > c[i]!.score).length;
      console.log(`${d}: d beats c on score in ${wins}/${SEEDS.length} seeds`);
      expect(wins, `${d} d wins at least once`).toBeGreaterThanOrEqual(1);
      expect(wins, `${d} d does not win every seed`).toBeLessThan(SEEDS.length);
    }
  });

  it('keeps 3 cups out of reach for some strategy on Hard', () => {
    const hard = [...runs].filter(([key]) => key.startsWith('hard/')).flatMap(([, rows]) => rows);
    expect(hard.every((r) => r.trophies === 3)).toBe(false);
    expect(SENSIBLE.some((name) => runs.get(`hard/${name}`)!.some((r) => r.trophies < 3))).toBe(true);
  });

  it('asks Hard for at least the revenue of Normal', () => {
    expect(WEEK_GOALS.hard.revenue).toBeGreaterThanOrEqual(WEEK_GOALS.normal.revenue);
  });

  it('scores Hard below Normal and the basic strategy below the hiring ones', () => {
    for (const name of SENSIBLE) {
      expect(mean(runs.get(`hard/${name}`)!, 'score'), name).toBeLessThan(mean(runs.get(`normal/${name}`)!, 'score'));
    }
    for (const d of DIFFICULTIES) {
      expect(mean(runs.get(`${d}/a_basic`)!, 'score'), d).toBeLessThan(mean(runs.get(`${d}/b_hire`)!, 'score'));
    }
  });

  it('gives the same numbers when a seed is played again', () => {
    for (const d of DIFFICULTIES) {
      for (const [name, s] of Object.entries(STRATEGIES)) {
        SEEDS.forEach((seed, i) => expect(playWeek(d, seed, s), `${d}/${name} seed ${seed}`).toEqual(runs.get(`${d}/${name}`)![i]));
      }
    }
  });
});

describe('P22 in both morning orders: careful play against hiring everyone and running every campaign', { timeout: 300_000 }, () => {
  const played = new Map<string, WeekRow>();
  /** The week of a named strategy, played once per setup. */
  const week = (d: Difficulty, name: string, seed: number, hireFirst: boolean, newItems: boolean): WeekRow => {
    const key = `${d}/${name}/${seed}/${hireFirst}/${newItems}`;
    let row = played.get(key);
    if (!row) played.set(key, (row = playWeek(d, seed, { ...STRATEGIES[name]!, hireFirst, newItems })));
    return row;
  };
  const weeks = (d: Difficulty, names: readonly string[], seeds: readonly number[], hireFirst: boolean, newItems: boolean): WeekRow[] =>
    names.flatMap((name) => seeds.map((seed) => week(d, name, seed, hireFirst, newItems)));
  const threeCups = (rows: readonly WeekRow[]) => rows.filter((r) => r.trophies === 3).length;

  it.each([
    ['the starter menu', false, THREE_CUPS],
    ['each new item on sale the morning it opens (#214)', true, THREE_CUPS_NEW_ITEMS],
  ] as const)('never bankrupts a–e with %s, and keeps their 3-cup game count within 5 of the measured one', (_, newItems, counts) => {
    for (const d of DIFFICULTIES) {
      ORDERS.forEach(({ label, hireFirst }, i) => {
        const rows = weeks(d, SENSIBLE, SEEDS, hireFirst, newItems);
        const three = threeCups(rows);
        console.log(`${d}, ${label}, new items ${newItems ? 'on' : 'off'}: a–e 3 cups in ${three}/${rows.length} games (measured: ${counts[d][i]})`);
        expect(rows.filter((r) => r.bankrupt), `${d}, ${label}`).toEqual([]);
        expect(Math.abs(three - counts[d][i]!), `${d}, ${label}`).toBeLessThanOrEqual(CUPS_BAND);
      });
    }
  });

  it('gives b–e with new items 3 cups in 50–75% of Normal games, no less on Easy, no more but some on Hard', () => {
    for (const { label, hireFirst } of ORDERS) {
      const share = (d: Difficulty) => {
        const rows = weeks(d, HIRING, SHARE_SEEDS, hireFirst, true);
        return threeCups(rows) / rows.length;
      };
      const [easy, normal, hard] = [share('easy'), share('normal'), share('hard')];
      console.log(`${label}: b–e with new items get 3 cups in ${[easy, normal, hard].map((x) => `${(100 * x).toFixed(1)}%`).join(' / ')} of games`);
      expect(normal, label).toBeGreaterThanOrEqual(NORMAL_SHARE[0]);
      expect(normal, label).toBeLessThanOrEqual(NORMAL_SHARE[1]);
      expect(easy, label).toBeGreaterThanOrEqual(normal);
      expect(hard, label).toBeLessThanOrEqual(normal);
      expect(hard, label).toBeGreaterThan(0);
    }
  });

  it('gives f less profit than the best of a–e, and 3 cups in at most 1 of 6 Easy games and no other', () => {
    for (const d of DIFFICULTIES) {
      for (const { label, hireFirst } of ORDERS) {
        const bad = weeks(d, [BAD], SEEDS, hireFirst, false);
        const best = Math.max(...SENSIBLE.map((name) => mean(weeks(d, [name], SEEDS, hireFirst, false), 'profit')));
        console.log(`${d}, ${label}: profit of f ${k(mean(bad, 'profit'))}, best of a–e ${k(best)}; f 3 cups in ${threeCups(bad)}/${bad.length}`);
        expect(mean(bad, 'profit'), `${d}, ${label}`).toBeLessThan(best);
        expect(threeCups(bad), `${d}, ${label}`).toBeLessThanOrEqual(d === 'easy' ? 1 : 0);
      }
    }
  });

  it('gives f with new items 3 cups less often than b–e on each difficulty, and keeps both spenders under SPENDER_THREE_CUPS', () => {
    for (const d of DIFFICULTIES) {
      for (const { label, hireFirst } of ORDERS) {
        const good = weeks(d, HIRING, SHARE_SEEDS, hireFirst, true);
        for (const name of SPENDERS) {
          const bad = weeks(d, [name], SHARE_SEEDS, hireFirst, true);
          console.log(`${d}, ${label}, new items on: ${name} 3 cups in ${threeCups(bad)}/${bad.length}, b–e in ${threeCups(good)}/${good.length}`);
          expect(threeCups(bad), `${d}, ${label}, ${name}`).toBeLessThanOrEqual(hireFirst ? SPENDER_THREE_CUPS[d][name] : 0);
          if (name === BAD) expect(threeCups(bad) / bad.length, `${d}, ${label}`).toBeLessThan(threeCups(good) / good.length);
        }
      }
    }
  });

  it('gives both spenders less real profit than the best of a–e with new items, though they sell more on Easy and Normal when they hire first', () => {
    for (const d of DIFFICULTIES) {
      for (const { label, hireFirst } of ORDERS) {
        const of = (name: string, key: 'profit' | 'revenue') => mean(weeks(d, [name], SEEDS, hireFirst, true), key);
        const best = Math.max(...SENSIBLE.map((name) => of(name, 'profit')));
        for (const name of SPENDERS) {
          console.log(`${d}, ${label}, new items on: ${name} revenue ${k(of(name, 'revenue'))}, profit ${k(of(name, 'profit'))}, best profit of a–e ${k(best)}`);
          expect(of(name, 'profit'), `${d}, ${label}, ${name}`).toBeLessThan(best);
          // On Hard they go bankrupt before the week ends.
          if (hireFirst && d !== 'hard') expect(of(name, 'revenue'), `${d}, ${name}`).toBeGreaterThan(Math.max(...SENSIBLE.map((s) => of(s, 'revenue'))));
        }
      }
    }
  });
});

describe('P22 restocking again after the campaigns start', { timeout: 300_000 }, () => {
  // The suggestion covers the guests of a campaign started this morning, which helps the spenders most.
  const of = (d: Difficulty, name: string) => SHARE_SEEDS.map((seed) => playWeek(d, seed, { ...STRATEGIES[name]!, hireFirst: true, restockAgain: true, newItems: true }));
  const share = (rows: readonly WeekRow[]) => rows.filter((r) => r.trophies === 3).length / rows.length;

  it.each(DIFFICULTIES)('%s: careful play still wins over hiring everyone and running every campaign', (d) => {
    const good = HIRING.map((name) => of(d, name));
    const best = Math.max(...good.map((rows) => mean(rows, 'profit')));
    console.log(`${d}, restock again: b–e 3 cups in ${(100 * share(good.flat())).toFixed(1)}% of games, best profit ${k(best)}`);
    if (d === 'normal') {
      expect(share(good.flat())).toBeGreaterThanOrEqual(NORMAL_SHARE[0]);
      expect(share(good.flat())).toBeLessThanOrEqual(NORMAL_SHARE[1]);
    }
    for (const name of SPENDERS) {
      const bad = of(d, name);
      console.log(`${d}, restock again: ${name} 3 cups in ${(100 * share(bad)).toFixed(0)}%, profit ${k(mean(bad, 'profit'))}`);
      expect(share(bad) * bad.length, name).toBeLessThanOrEqual(SPENDER_THREE_CUPS[d][name]);
      if (name === BAD) expect(share(bad), name).toBeLessThan(share(good.flat()));
      expect(mean(bad, 'profit'), name).toBeLessThan(best);
    }
  });
});

describe('P22 the advice of the game still pays', { timeout: 300_000 }, () => {
  /** Plays a Normal or other week with one extra step each morning, after hiring one barista and buying level 1 tools. */
  function weekWith(d: Difficulty, seed: number, morning: (state: GameState, weekDay: number) => void, tools: Strategy['tools'] = 'level1'): { profit: number; score: number } {
    const state = createNewGame('Quán P22', d, seed);
    let total = 0;
    for (let weekDay = 1; weekDay <= WEEK_LENGTH; weekDay++) {
      if (weekDay > 1) expect(dispatch(state, { type: 'next_day' })).toBe(true);
      morning(state, weekDay);
      dispatch(state, { type: 'apply_restock' });
      if (tools !== 'none') buyTools(state, { ...STRATEGIES.c_tools!, tools }, [], weekDay, () => {});
      playDay(state);
      const t = state.today;
      total += t.revenue - t.ingredientCost - t.wages - (t.rent ?? 0) - t.upgradeCost - t.marketingCost;
    }
    return { profit: total, score: state.week!.result!.score };
  }
  const hire = (state: GameState, role: 'barista' | 'server' | 'cleaner') => {
    const pick = [...state.candidates].sort((a, b) => a.wagePerDay - b.wagePerDay || a.id - b.id)[0]!;
    expect(dispatch(state, { type: 'hire_staff', candidateId: pick.id, role })).toBe(true);
  };
  const avg = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

  it('one campaign alone earns back more than it costs: social media from day 4', () => {
    for (const d of DIFFICULTIES) {
      const gains = SEEDS.map((seed) => {
        const plan = (campaign: boolean) => (state: GameState, weekDay: number) => {
          if (weekDay === 1) hire(state, 'barista');
          if (campaign && weekDay === 4) expect(dispatch(state, { type: 'start_campaign', campaignId: 'social_media' })).toBe(true);
        };
        return weekWith(d, seed, plan(true)).profit - weekWith(d, seed, plan(false)).profit;
      });
      console.log(`${d}: social media on day 4 changes the week's profit by ${gains.map(k).join(' / ')}`);
      expect(avg(gains), d).toBeGreaterThan(0);
    }
  });

  /** Mean change of the week's profit from one campaign on day 4, hiring `team` one a day from day 1. */
  function campaignGain(d: Difficulty, campaignId: 'social_media' | 'influencer', team: readonly ('barista' | 'server')[]): number {
    const plan = (campaign: boolean) => (state: GameState, weekDay: number) => {
      if (team[weekDay - 1]) hire(state, team[weekDay - 1]!);
      if (campaign && weekDay === 4) expect(dispatch(state, { type: 'start_campaign', campaignId })).toBe(true);
    };
    return avg(SEEDS.map((seed) => weekWith(d, seed, plan(true)).profit - weekWith(d, seed, plan(false)).profit));
  }

  // At 1.500.000đ it lost 2.12 million on Hard with one barista: three seeds could not pay for the next restock.
  it('the influencer pays on every difficulty; social media wins for a lone barista, the influencer for a crew on Easy and Normal', () => {
    const crew = ['barista', 'server', 'barista'] as const;
    for (const d of DIFFICULTIES) {
      const alone = { social: campaignGain(d, 'social_media', ['barista']), influencer: campaignGain(d, 'influencer', ['barista']) };
      const full = { social: campaignGain(d, 'social_media', crew), influencer: campaignGain(d, 'influencer', crew) };
      console.log(`${d}: from day 4, lone barista social ${k(alone.social)} / influencer ${k(alone.influencer)}; crew social ${k(full.social)} / influencer ${k(full.influencer)}`);
      expect(alone.influencer, d).toBeGreaterThan(0);
      expect(full.influencer, d).toBeGreaterThan(0);
      expect(alone.social, d).toBeGreaterThan(alone.influencer);
      if (d !== 'hard') expect(full.influencer, d).toBeGreaterThan(full.social);
    }
  });

  it('hiring one a day in the order the game suggests, a second barista last, scores above hiring nobody', () => {
    const ORDER = ['barista', 'server', 'cleaner', 'barista'] as const;
    for (const d of DIFFICULTIES) {
      const alone = SEEDS.map((seed) => weekWith(d, seed, () => {}, 'none').score);
      const team = SEEDS.map((seed) => weekWith(d, seed, (state, weekDay) => void (ORDER[weekDay - 1] && hire(state, ORDER[weekDay - 1]!)), 'none').score);
      console.log(`${d}: mean score hiring nobody ${avg(alone).toFixed(1)}, four in the suggested order ${avg(team).toFixed(1)}`);
      expect(avg(team), d).toBeGreaterThan(avg(alone));
    }
  });
});
