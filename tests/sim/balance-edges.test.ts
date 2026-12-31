// @long-game
import { describe, expect, it } from 'vitest';
import { arrivalRate, canAdmit } from '../../src/sim/customers';
import { totalUpgradeEffect } from '../../src/sim/data/upgrades';
import {
  EXCESS_BONUS_APPEAL_MAX,
  EXCESS_BONUS_PRICE_MAX,
  PRICE_POLICY,
  RATING_BONUS_SATURATION,
  ratingBonusAppeal,
  ratingBonusPrice,
  sellPriceMult,
} from '../../src/sim/policies';
import { dispatch, nextUpgradeCost, step } from '../../src/sim/index';
import { MISSION_POOL, makeMission, missionProgress, scoreProgression } from '../../src/sim/progression';
import { buildDailyReport } from '../../src/sim/report';
import { QUALITY_SAMPLE_SHARE, dayQuality, dayScore } from '../../src/sim/rating';
import { createNewGame } from '../../src/sim/state';
import { ownedPriceBonus } from '../../src/sim/upgrades';
import type { Difficulty, GameState, MissionId, PolicyLevel, UpgradeId } from '../../src/sim/types';
import { DAY_GUARD, autoPlay, playDay } from '../integration/helpers';
import { STRATEGIES, playWeeks } from '../longsim/run';

const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
const SEEDS = [1, 42, 7] as const;

/** Plays day 1 alone, serving only until `maxServed` customers have been served (issue #88's probe). */
function playDayOne(difficulty: Difficulty, seed: number, maxServed: number): GameState {
  const s = createNewGame('Quán Biên', difficulty, seed);
  expect(dispatch(s, { type: 'start_day' })).toBe(true);
  for (let guard = 0; s.phase !== 'report' && guard < DAY_GUARD; guard++) {
    const busy = s.orders.length + s.today.customersServed;
    if (busy < maxServed || s.orders.length > 0) autoPlay(s);
    step(s, 1);
    s.events = [];
  }
  expect(s.phase).toBe('report');
  return s;
}

describe('#88 day score when few or no customers were served', () => {
  it('scores a day with nobody served at or near 1 star on every difficulty', () => {
    for (const diff of DIFFICULTIES) {
      for (const seed of SEEDS) {
        const s = playDayOne(diff, seed, 0);
        expect(s.today.customersServed, `${diff}/${seed}`).toBe(0);
        expect(s.today.customersArrived, `${diff}/${seed}`).toBeGreaterThan(0);
        expect(dayScore(s), `${diff}/${seed}`).toBeLessThanOrEqual(1.5);
        expect(s.rating, `${diff}/${seed}`).toBeLessThan(s.today.ratingStart);
      }
    }
  });

  it('does not raise the rating on Hard after a day where everyone walked out', () => {
    const s = playDayOne('hard', 1, 0);
    expect(s.rating).toBeLessThanOrEqual(s.today.ratingStart);
  });

  it('never scores serving one or three customers below serving none (same seed)', () => {
    for (const diff of DIFFICULTIES) {
      for (const seed of SEEDS) {
        const none = dayScore(playDayOne(diff, seed, 0));
        const one = playDayOne(diff, seed, 1);
        const three = playDayOne(diff, seed, 3);
        expect(one.today.customersServed, `${diff}/${seed}`).toBeGreaterThanOrEqual(1);
        expect(dayScore(one), `${diff}/${seed} 1 vs 0`).toBeGreaterThanOrEqual(none);
        expect(dayScore(three), `${diff}/${seed} 3 vs 0`).toBeGreaterThanOrEqual(none);
      }
    }
  });

  it('scores the day from stats alone: 0 served is the floor, more served with the same wait never scores lower', () => {
    const s = createNewGame('Quán Số', 'normal', 1);
    const scoreFor = (served: number) => {
      s.today = { ...s.today, customersArrived: 60, customersServed: served, customersLost: 60 - served, waitShareSum: served * 0.9, dirtyTableHits: 0 };
      return dayScore(s);
    };
    expect(scoreFor(0)).toBeCloseTo(1, 6);
    let last = scoreFor(0);
    for (let served = 1; served <= 60; served++) {
      const now = scoreFor(served);
      expect(now, `served ${served}`).toBeGreaterThanOrEqual(last);
      last = now;
    }
  });
});

describe('#88 day quality table: served share × difficulty', () => {
  /** Old formula: speed and cleanliness from served customers only, perfect at 0 served. */
  const rawSpeed = (served: number, wait: number) => 1 - Math.min(1, (wait * served) / Math.max(1, served));

  it('keeps speed and cleanliness as before once a quarter of arrivals were served, and shrinks them below that', () => {
    for (const diff of DIFFICULTIES) {
      const s = createNewGame('Quán Bảng', diff, 1);
      for (const share of [0, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 0.7, 0.9, 1]) {
        const arrived = 100;
        const served = Math.round(arrived * share);
        const stats = { ...s.today, customersArrived: arrived, customersServed: served, customersLost: arrived - served, waitShareSum: served * 0.4, dirtyTableHits: 0 };
        const q = dayQuality(stats);
        const label = `${diff} ${share}`;
        if (share >= QUALITY_SAMPLE_SHARE) {
          expect(q.speed, label).toBeCloseTo(rawSpeed(served, 0.4), 12);
          expect(q.cleanliness, label).toBe(1);
        } else {
          expect(q.speed, label).toBeCloseTo((share / QUALITY_SAMPLE_SHARE) * rawSpeed(served, 0.4), 12);
          expect(q.cleanliness, label).toBeCloseTo(share / QUALITY_SAMPLE_SHARE, 12);
        }
      }
    }
  });
});

describe('#88 stay-under missions need an order', () => {
  it('table: {no customer, customers but no sale, a sale} × each stay-under mission', () => {
    const cases = {
      no_customer: { arrived: 0, sold: {} },
      no_sale: { arrived: 10, sold: {} },
      sale: { arrived: 10, sold: { latte: 3 } },
    } as const;
    for (const id of ['no_stockout_loss', 'low_abandon', 'food_cost'] as const) {
      for (const [name, c] of Object.entries(cases)) {
        const s = createNewGame('Quán Bảng', 'normal', 1);
        const m = makeMission(id, 1);
        s.missions = [m];
        s.today.customersArrived = c.arrived;
        s.today.sold = { ...c.sold };
        if (name === 'sale') {
          s.today.revenue = 90_000;
          s.today.ingredientsUsed = 10_000;
        }
        const p = missionProgress(s, m);
        expect(p.met, `${id} ${name}`).toBe(name === 'sale');
        expect(p.ratio, `${id} ${name}`).toBe(name === 'sale' ? 1 : 0);
      }
    }
  });

  /** Ten customers came, nobody ordered anything. */
  function emptyDay(id: MissionId): GameState {
    const s = createNewGame('Quán Trống', 'normal', 1);
    s.missions = [makeMission(id, 1)];
    s.reviews = [];
    s.today.customersArrived = 10;
    return s;
  }

  it('no stay-under mission is met on a day with customers but no sale', () => {
    for (const id of ['no_stockout_loss', 'low_abandon', 'food_cost'] as const) {
      expect(missionProgress(emptyDay(id), makeMission(id, 1)).met, id).toBe(false);
    }
  });

  it('no_stockout_loss pays nothing on a day with no sale', () => {
    const s = emptyDay('no_stockout_loss');
    const money = s.money;
    scoreProgression(s);
    expect(s.missions[0]!.status).toBe('failed');
    expect(s.money).toBe(money);
  });

  it('a stay-under mission counts once the first item is sold', () => {
    const s = emptyDay('no_stockout_loss');
    s.today.sold = { latte: 1 };
    expect(missionProgress(s, s.missions[0]!).met).toBe(true);
  });

  it('no mission of the pool is met after a played day where nobody was served', () => {
    for (const id of MISSION_POOL) {
      const s = playDayOne('normal', 1, 0);
      const m = makeMission(id, 1);
      expect(missionProgress(s, m).met, id).toBe(false);
    }
  });

  it('keeps a mission without a value as null after scoring, not 0', () => {
    const s = emptyDay('food_cost');
    scoreProgression(s);
    expect(s.missions[0]!.progress).toBeNull();
    expect(s.missions[0]!.status).toBe('failed');
  });
});

describe('#88 report tip after a day lost to waiting', () => {
  it('shows the hire tip first when nobody was served, even when stock is low', () => {
    const s = playDayOne('normal', 1, 0);
    const tips = buildDailyReport(s).suggestions.map((x) => x.kind);
    expect(tips[0]).toBe('hire_barista');
  });

  it('shows the hire tip first when ≥ 10% left from waiting and more left from waiting than from empty stock', () => {
    const s = createNewGame('Quán Tip', 'normal', 1);
    s.phase = 'report';
    for (const i of s.inventory) i.qty = 100000;
    s.money = 0;
    Object.assign(s.today, { customersArrived: 60, customersServed: 44, customersLost: 16, sold: { latte: 44 }, outOfStock: { latte: 4 } });
    expect(buildDailyReport(s).suggestions.map((x) => x.kind).slice(0, 2)).toEqual(['hire_barista', 'restock']);
  });

  it('keeps restock first when more customers were lost to empty stock than to waiting', () => {
    const s = createNewGame('Quán Tip', 'normal', 1);
    s.phase = 'report';
    for (const i of s.inventory) i.qty = 100000;
    s.money = 0;
    Object.assign(s.today, { customersArrived: 60, customersServed: 40, customersLost: 20, sold: { latte: 40 }, outOfStock: { latte: 14 } });
    expect(buildDailyReport(s).suggestions.map((x) => x.kind).slice(0, 2)).toEqual(['restock', 'hire_barista']);
  });
});

describe('#89 +sao past the review and price-premium caps still helps', () => {
  it('turns no +sao into arrivals up to the saturation point', () => {
    expect(RATING_BONUS_SATURATION).toBe(0.5);
    expect(ratingBonusAppeal(0)).toBe(0);
    expect(ratingBonusAppeal(0.5)).toBe(0);
  });

  it('every further 0.05 of +sao past saturation adds arrivals, with diminishing returns and a ceiling', () => {
    let last = ratingBonusAppeal(0.5);
    let lastGain = Infinity;
    for (let b = 0.55; b <= 4.0001; b += 0.05) {
      const now = ratingBonusAppeal(b);
      const gain = now - last;
      expect(gain, `bonus ${b.toFixed(2)}`).toBeGreaterThan(0);
      expect(gain, `bonus ${b.toFixed(2)}`).toBeLessThanOrEqual(lastGain + 1e-12);
      last = now;
      lastGain = gain;
    }
    expect(ratingBonusAppeal(100)).toBeLessThanOrEqual(EXCESS_BONUS_APPEAL_MAX);
  });

  it('each better_machine level bought past saturation brings more customers', () => {
    const s = createNewGame('Quán Máy', 'normal', 1);
    s.upgrades = { plants: 3, paintings: 3, lights: 2, better_machine: 1 }; // 0.6 +sao
    let rate = arrivalRate(s);
    for (const level of [2, 3, 4]) {
      s.upgrades.better_machine = level;
      expect(arrivalRate(s), `better_machine ${level}`).toBeGreaterThan(rate * 1.005);
      rate = arrivalRate(s);
    }
  });

  it('leaves arrivals unchanged while +sao stays at or under saturation', () => {
    const s = createNewGame('Quán Máy', 'normal', 1);
    const plain = arrivalRate(s);
    s.upgrades = { better_machine: 2 }; // 0.4, no appeal of its own
    expect(arrivalRate(s)).toBe(plain);
  });
});

/** Upgrade levels with the +sao of the key, built from real levels (no priceBonus of their own). */
const BONUS_LEVELS: Record<string, Partial<Record<UpgradeId, number>>> = {
  '0.4': { better_machine: 2 },
  '0.5': { better_machine: 2, plants: 2 },
  '0.6': { better_machine: 3 },
  '1.0': { better_machine: 3, plants: 3, paintings: 3, lights: 2 },
};

/** Sums of the 8 days after the end of week `week` of b_steady2, with better_machine bought up to 3 or not. */
function fullShopWeek(difficulty: Difficulty, week: number) {
  let snap: GameState | null = null;
  playWeeks(difficulty, 1, STRATEGIES.b_steady2, week, (s) => {
    if (s.day === week * 7) snap = structuredClone(s);
  });
  const base = snap! as GameState;
  base.money += 50_000_000; // same money in both branches, enough for the machine
  const play = (s: GameState) => {
    let revenue = 0;
    let profit = 0;
    let served = 0;
    let open = 0;
    let full = 0;
    let peak = 0;
    let peakFull = 0;
    for (let i = 0; i < 8; i++) {
      expect(dispatch(s, { type: 'next_day' })).toBe(true);
      dispatch(s, { type: 'apply_restock' });
      playDay(s, {
        onMinute: (m) => {
          if (m.phase !== 'opening' && m.phase !== 'peak') return;
          open++;
          if (!canAdmit(m)) full++;
          if (m.phase === 'peak') {
            peak++;
            if (!canAdmit(m)) peakFull++;
          }
        },
      });
      const t = s.today;
      revenue += t.revenue;
      profit += t.revenue - t.ingredientCost - t.wages - (t.firedWages ?? 0) - t.marketingCost - (t.rent ?? 0);
      served += t.customersServed;
    }
    return { revenue, profit, served, fullShare: full / open, peakFullShare: peakFull / peak };
  };
  const a = structuredClone(base);
  const b = structuredClone(base);
  while ((b.upgrades.better_machine ?? 0) < 3 && nextUpgradeCost(b, 'better_machine') !== null) {
    expect(dispatch(b, { type: 'buy_upgrade', upgradeId: 'better_machine' })).toBe(true);
  }
  return { a: play(a), b: play(b), bonus: [totalUpgradeEffect(a.upgrades).ratingBonus, totalUpgradeEffect(b.upgrades).ratingBonus] };
}

describe('#89 +sao past saturation still pays in a full shop', { timeout: 60_000 }, () => {
  it('adds no sell price up to saturation, the same share for every further +sao, and stops at EXCESS_BONUS_PRICE_MAX', () => {
    expect(ratingBonusPrice(0)).toBe(0);
    expect(ratingBonusPrice(RATING_BONUS_SATURATION)).toBe(0);
    const step = ratingBonusPrice(RATING_BONUS_SATURATION + 0.2);
    expect(step).toBeGreaterThan(0);
    expect(ratingBonusPrice(RATING_BONUS_SATURATION + 0.4)).toBeCloseTo(2 * step, 12);
    for (let b = 0.55; b <= 4.0001; b += 0.05) {
      expect(ratingBonusPrice(b), `bonus ${b.toFixed(2)}`).toBeGreaterThanOrEqual(ratingBonusPrice(b - 0.05));
      expect(ratingBonusPrice(b), `bonus ${b.toFixed(2)}`).toBeLessThanOrEqual(EXCESS_BONUS_PRICE_MAX);
    }
    expect(ratingBonusPrice(100)).toBe(EXCESS_BONUS_PRICE_MAX);
  });

  it('table: price policy × +sao 0.4 / 0.5 / 0.6 / 1.0 from real levels', () => {
    for (const level of ['low', 'standard', 'high'] as PolicyLevel[]) {
      for (const [key, upgrades] of Object.entries(BONUS_LEVELS)) {
        const s = createNewGame('Quán Giá', 'normal', 1);
        s.policies = { price: level, wage: 'standard' };
        s.upgrades = { ...upgrades };
        const effect = totalUpgradeEffect(s.upgrades);
        expect(effect.ratingBonus, key).toBeCloseTo(Number(key), 9);
        expect(effect.priceBonus, key).toBe(0);
        const plain = PRICE_POLICY[level].priceMult;
        const label = `${level} +sao ${key}`;
        if (Number(key) <= RATING_BONUS_SATURATION) expect(sellPriceMult(s), label).toBe(plain);
        else expect(sellPriceMult(s), label).toBeCloseTo(plain * (1 + ratingBonusPrice(effect.ratingBonus)), 12);
        if (key === '0.6') expect(sellPriceMult(s), label).toBeGreaterThan(plain * 1.003);
        if (key === '1.0') expect(sellPriceMult(s), label).toBeGreaterThan(plain * 1.015);
      }
    }
  });

  it('the upgrades panel line counts the +sao part of the price, as sellPrice charges it', () => {
    const s = createNewGame('Quán Giá', 'normal', 1);
    s.upgrades = { ...BONUS_LEVELS['1.0'] };
    expect(ownedPriceBonus(s)).toBeCloseTo(ratingBonusPrice(1.0), 12);
    expect(sellPriceMult(s)).toBeCloseTo(1 + ownedPriceBonus(s), 12);
    s.policies = { price: 'high', wage: 'standard' };
    expect(sellPriceMult(s)).toBeCloseTo(PRICE_POLICY.high.priceMult * (1 + ownedPriceBonus(s)), 12);
  });

  it('each better_machine level bought past saturation raises the sell price', () => {
    const s = createNewGame('Quán Máy', 'normal', 1);
    s.upgrades = { plants: 3, paintings: 3, lights: 2, better_machine: 1 }; // 0.6 +sao
    let mult = sellPriceMult(s);
    for (const level of [2, 3, 4]) {
      s.upgrades.better_machine = level;
      expect(sellPriceMult(s), `better_machine ${level}`).toBeGreaterThan(mult * 1.005);
      mult = sellPriceMult(s);
    }
  });

  it('b_steady2 Normal end of week 14 (full shop, machine 1 → 3): 8 days earn ≥ 1.5% more profit and more revenue', () => {
    const { a, b, bonus } = fullShopWeek('normal', 14);
    expect(bonus[0]).toBeGreaterThan(RATING_BONUS_SATURATION);
    // Full: the door turns arrivals away about half of the peak (a fifth to a quarter of the open hours), so extra arrivals add few sales.
    // #133 drew week 15 again with the late deck: 19.8% of the open hours, from over 20%; the peak share is the premise that matters.
    expect(a.fullShare).toBeGreaterThan(0.18);
    expect(a.peakFullShare).toBeGreaterThan(0.4);
    expect(b.served).toBeLessThan(a.served * 1.01);
    expect(b.revenue).toBeGreaterThan(a.revenue);
    expect(b.profit).toBeGreaterThanOrEqual(a.profit * 1.015);
  });

  it('b_steady2 Easy end of week 9 (machine 0 → 3): 8 days earn ≥ 1.5% more profit and more revenue', () => {
    const { a, b } = fullShopWeek('easy', 9);
    expect(b.revenue).toBeGreaterThan(a.revenue);
    expect(b.profit).toBeGreaterThanOrEqual(a.profit * 1.015);
  });
});
