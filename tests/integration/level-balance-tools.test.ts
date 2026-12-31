// @long-game
import { describe, expect, it } from 'vitest';
import { FULL_UNLOCK_LEVEL } from '../../src/sim/data/levels';
import { UPGRADES } from '../../src/sim/data/upgrades';
import { debtLimit } from '../../src/sim/economy';
import { dispatch } from '../../src/sim/index';
import { createNewGame } from '../../src/sim/state';
import { nextUpgradeCost } from '../../src/sim/upgrades';
import type { GameState, ToolId, UpgradeId } from '../../src/sim/types';
import { playDay } from './helpers';
import { enableUnlocked, hireBarista, reserve } from './level-play';

const SEED = 777;
/** Every tool must earn back the price of its first level within this many days on Normal. */
const MAX_PAYBACK_DAYS = 15;

// -------------------------------------------------------------------------
// Tool payback. A level-6 Normal shop is run with the sample strategy but
// without any tool, then forked: one copy buys the first level of a tool,
// the control does not, and both play PAYBACK_FORK_DAYS days restocking as
// suggested. Rating and arrivals carry over between days, so the effect of
// more customers shows up. payback = price / mean daily profit gain over
// the seeds.
// -------------------------------------------------------------------------
describe('tool payback on Normal', { timeout: 120_000 }, () => {
  const TOOLS: readonly ToolId[] = ['grinder', 'pastry_case', 'blender', 'ice_maker', 'dishwasher'];
  // 16 seeds alone put the dishwasher anywhere from 3 to 19 days on a small change of the warm-up money
  // (standard error a third of its daily gain); on 80 seeds it is 3.1 days.
  const PAYBACK_SEEDS = [777, 101, 202, 303, 404, 505, 606, 808, 909, 111, 222, 333, 444, 555, 666, 999, ...Array.from({ length: 24 }, (_, i) => 2001 + i)];
  const WARMUP_DAYS = 8;
  const PAYBACK_FORK_DAYS = 10;

  /** A grown level-6 shop: one barista and every affordable non-tool upgrade. */
  function warmup(seed: number): GameState {
    const s = createNewGame('Quán', 'normal', seed);
    // Far below any threshold, so the evening scoring never lifts the shop past level 6 (levels 7..10 raise caps).
    s.xp = -1e6;
    s.shopLevel = FULL_UNLOCK_LEVEL;
    for (let day = 1; day <= WARMUP_DAYS; day++) {
      enableUnlocked(s);
      dispatch(s, { type: 'apply_restock' });
      hireBarista(s);
      for (const def of UPGRADES) {
        if ((TOOLS as readonly UpgradeId[]).includes(def.id)) continue;
        while ((nextUpgradeCost(s, def.id) ?? Infinity) < s.money - reserve(s)) {
          if (!dispatch(s, { type: 'buy_upgrade', upgradeId: def.id })) break;
        }
      }
      playDay(s);
      // Play on past the scored week (next_day is refused once week day 7 ends).
      delete s.week?.result;
      dispatch(s, { type: 'next_day' });
    }
    return s;
  }

  /** Mean daily profit over the fork days; profit excludes the one-off upgrade cost. */
  function meanProfit(state: GameState): number {
    let total = 0;
    for (let day = 0; day < PAYBACK_FORK_DAYS; day++) {
      enableUnlocked(state);
      dispatch(state, { type: 'apply_restock' });
      playDay(state);
      total += state.lastReport!.profit;
      delete state.week?.result;
      dispatch(state, { type: 'next_day' });
    }
    return total / PAYBACK_FORK_DAYS;
  }

  interface Payback {
    meanDelta: number;
    cost: number;
    days: number;
  }

  const paybacks = new Map<ToolId, Payback>();
  let anyInsolvent = false;
  let anyNonFinite = false;
  for (const seed of PAYBACK_SEEDS) {
    const base = warmup(seed);
    expect(base.shopLevel, `warmup seed ${seed}`).toBe(FULL_UNLOCK_LEVEL);
    const controlProfit = meanProfit(structuredClone(base));
    for (const tool of TOOLS) {
      const fork = structuredClone(base);
      const cost = nextUpgradeCost(fork, tool)!;
      expect(dispatch(fork, { type: 'buy_upgrade', upgradeId: tool }), `${tool} seed ${seed}`).toBe(true);
      const profit = meanProfit(fork);
      if (!Number.isFinite(profit)) anyNonFinite = true;
      if (fork.money <= -debtLimit(fork)) anyInsolvent = true;
      const rec = paybacks.get(tool) ?? { meanDelta: 0, cost, days: 0 };
      rec.meanDelta += (profit - controlProfit) / PAYBACK_SEEDS.length;
      paybacks.set(tool, rec);
    }
  }
  for (const rec of paybacks.values()) rec.days = rec.meanDelta > 0 ? rec.cost / rec.meanDelta : Infinity;

  it('buying any tool keeps the shop solvent with a finite profit', () => {
    expect(anyNonFinite).toBe(false);
    expect(anyInsolvent).toBe(false);
  });

  it(`earns back every tool within ${MAX_PAYBACK_DAYS} days`, () => {
    for (const tool of TOOLS) {
      const p = paybacks.get(tool)!;
      expect(p.meanDelta, `${tool} daily gain`).toBeGreaterThan(0);
      expect(p.days, `${tool}: ${Math.round(p.cost)} / ${Math.round(p.meanDelta)} per day`).toBeLessThanOrEqual(MAX_PAYBACK_DAYS);
    }
  });

  it('proves the ice maker cuts ingredient cost without changing the day', () => {
    // The ice maker changes no timing, so both forks serve the exact same day;
    // the only difference is a lower ingredient cost. Clean, noise-free signal.
    const base = warmup(SEED);
    enableUnlocked(base);
    dispatch(base, { type: 'apply_restock' });
    const without = structuredClone(base);
    const withTool = structuredClone(base);
    expect(dispatch(withTool, { type: 'buy_upgrade', upgradeId: 'ice_maker' })).toBe(true);
    playDay(without);
    playDay(withTool);
    const a = without.lastReport!;
    const b = withTool.lastReport!;
    expect(b.customersServed).toBe(a.customersServed);
    expect(b.revenue).toBe(a.revenue);
    expect(b.ingredientCost).toBeLessThan(a.ingredientCost);
  });
});
