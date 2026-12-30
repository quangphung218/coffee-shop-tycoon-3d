import { describe, expect, it } from 'vitest';
import { arrivalRate } from '../../src/sim/customers';
import { SELL_WAYS, STREET_STORIES, guestShare, wayArrivalMult, wayPriceMult, type WayOrUsual } from '../../src/sim/data/street';
import { serviceCapacity } from '../../src/sim/demand';
import { totalWages } from '../../src/sim/economy';
import { bestSellWay, canSetSellWay, dispatch, nextWeekStories, sellWayOptions, shopCapacity, step, weekStories } from '../../src/sim/index';
import { autoRestockSuggestion, planSource, restockPlan } from '../../src/sim/inventory';
import { itemPriceBand, itemWalkoutArrivalMult } from '../../src/sim/menuPrice';
import { policyLevel, priceArrivalMult, priceStarBonus, priceWalkoutChance, sellPriceMult, staffSpeedMult, upgradePriceMult, wageMult } from '../../src/sim/policies';
import { createNewGame } from '../../src/sim/state';
import { streetResult } from '../../src/sim/streetWeek';
import type { DayStats, GameState, SellWay, StreetStoryId, StreetWeek, WeekResult } from '../../src/sim/types';
import { nextWeekGoal, scoreWeek, weekUpgradeCharge } from '../../src/sim/week';
import { playDay } from '../integration/helpers';

/** The Monday of week `index`, reached without playing: the evening before, then next_day. */
function monday(index: number, opts: { on?: boolean; seed?: number; staff?: number } = {}): GameState {
  const { on = true, seed = 7, staff = 2 } = opts;
  const s = createNewGame('Quán phố', 'normal', seed);
  if (on) s.streetStories = true;
  s.money = 400_000_000;
  s.rating = 4.6;
  s.shopLevel = 10;
  const roles = ['barista', 'server', 'barista'] as const;
  for (let i = 0; i < staff; i++) expect(dispatch(s, { type: 'hire_staff', candidateId: s.candidates[0]!.id, role: roles[i]! })).toBe(true);
  s.week!.index = index - 1;
  s.week!.startedDay = (index - 2) * 7 + 1;
  s.day = s.today.day = (index - 1) * 7;
  s.week!.result = { revenue: 0, revenueTarget: 1, stars: 4, starsTarget: 4, score: 0, cups: 0, days: [] };
  s.phase = 'report';
  expect(dispatch(s, { type: 'next_day' })).toBe(true);
  s.events = [];
  return s;
}

const street = (s: GameState): StreetWeek => s.week!.street!;

/** A Monday whose stories are set by hand. */
function withStories(stories: StreetStoryId[], way: SellWay | null = null): GameState {
  const s = monday(stories.length > 1 ? 5 : 3);
  street(s).stories = stories;
  street(s).way = way;
  return s;
}

/** Steps an open shop to `minute`, with nobody at the counter but the staff. */
function playOn(s: GameState, minute: number): void {
  while (s.minute < minute) step(s, 1);
}

/** Plays today and moves on to the next morning. */
function dayAndNext(s: GameState): void {
  dispatch(s, { type: 'apply_restock' });
  playDay(s);
  expect(dispatch(s, { type: 'next_day' })).toBe(true);
}

describe('the stories of a week', () => {
  const seeds = Array.from({ length: 60 }, (_, i) => i + 1);

  it('start in week 3, two of them in odd weeks from week 5', () => {
    for (const seed of seeds) {
      const counts = Array.from({ length: 12 }, (_, i) => weekStories(seed, i + 1).length);
      expect(counts).toEqual([0, 0, 1, 1, 2, 1, 2, 1, 2, 1, 2, 1]);
    }
  });

  it('never have the main story of the week before, nor the same story twice', () => {
    for (const seed of seeds) {
      for (let w = 4; w <= 30; w++) {
        const now = weekStories(seed, w);
        expect(now[0]).not.toBe(weekStories(seed, w - 1)[0]);
        expect(new Set(now).size).toBe(now.length);
      }
    }
  });

  it('come from the seed and the week, and every story and pair turns up', () => {
    expect(weekStories(5, 9)).toEqual(weekStories(5, 9));
    const seen = new Set(seeds.flatMap((seed) => [weekStories(seed, 4), weekStories(seed, 5)]).map((s) => [...s].sort().join('+')));
    expect([...seen].sort()).toEqual(['feast', 'feast+rival', 'feast+rush', 'rival', 'rival+rush', 'rush']);
  });
});

describe('the switch', () => {
  it('is off, and a game without its own setting gets no story', () => {
    expect(STREET_STORIES).toBe(false);
    const s = monday(3, { on: false });
    expect(s.week!.street).toBeUndefined();
    expect(nextWeekStories(s)).toEqual([]);
    expect(sellWayOptions(s)).toEqual([]);
    expect(bestSellWay(s)).toBeNull();
    expect(dispatch(s, { type: 'set_sell_way', way: 'soft' })).toBe(false);
    expect(dispatch(s, { type: 'set_policy', policy: 'price', level: 'high' })).toBe(true);
  });

  it('gives a week its stories, puts the policies back to standard and draws nothing from the RNG', () => {
    const off = monday(5, { on: false });
    const on = monday(5);
    expect(on.week!.street!.stories).toEqual(weekStories(7, 5));
    expect(on.rngState).toBe(off.rngState);
    expect(nextWeekStories(on)).toEqual(weekStories(7, 6));

    const s = monday(3);
    s.week!.result = { revenue: 0, revenueTarget: 1, stars: 4, starsTarget: 4, score: 0, cups: 0, days: [] };
    s.policies = { price: 'high', wage: 'high' };
    s.highPriceSinceDay = s.highWageSinceDay = s.day;
    s.phase = 'report';
    dispatch(s, { type: 'next_day' });
    expect([policyLevel(s, 'price'), policyLevel(s, 'wage')]).toEqual(['standard', 'standard']);
    expect(s.highPriceSinceDay ?? s.highWageSinceDay).toBeUndefined();
    expect(s.events.some((e) => e.type === 'notify' && e.key.startsWith('policy.'))).toBe(false);
  });
});

describe('share of guests who come in (#268)', () => {
  const WAYS: WayOrUsual[] = ['soft', 'usual', 'hands', 'high'];
  const shares = (stories: StreetStoryId[]) => WAYS.map((way) => Number(guestShare(way, stories).toFixed(4)));

  it('follows the table of the issue', () => {
    expect(shares(['rival'])).toEqual([1, 0.35, 0.35, 0.06]);
    expect(shares(['rush'])).toEqual([1, 1, 1, 0.12]);
    expect(shares(['feast'])).toEqual([1, 1, 1, 1]);
    expect(shares(['rival', 'rush'])).toEqual([1, 0.26, 0.26, 0.0072]);
    expect(shares(['feast', 'rival'])).toEqual([1, 0.408, 0.408, 0.248]);
    expect(shares(['rush', 'feast'])).toEqual([1, 1, 1, 0.296]);
  });

  it('brings the crowd of the rush and the pull of the soft price', () => {
    expect(wayArrivalMult('soft', ['rush'])).toBeCloseTo(1.8 * 1.06);
    expect(wayArrivalMult('high', ['rush'])).toBeCloseTo(1.8 * 0.12);
    const usual = arrivalRate(withStories(['rush']));
    expect(arrivalRate(withStories(['rush'], 'high')) / usual).toBeCloseTo(0.12);
  });

  it('sells at +60% with a feast only', () => {
    expect(wayPriceMult('high', ['rush'])).toBe(1.15);
    expect(wayPriceMult('high', ['rush', 'feast'])).toBe(1.6);
    expect(wayPriceMult('soft', ['feast'])).toBe(0.9);
  });
});

describe('the ways to sell', () => {
  it('replace the price and wage policies', () => {
    const read = (way: SellWay | null) => {
      const s = withStories(['rival'], way);
      const base = s.staff.reduce((sum, m) => sum + m.wagePerDay, 0);
      return [sellPriceMult(s) / upgradePriceMult(s), wageMult(s), staffSpeedMult(s), priceStarBonus(s), priceWalkoutChance(s), totalWages(s) / base];
    };
    expect(read(null)).toEqual([1, 1, 1, 0, 0, 1]);
    expect(read('soft')).toEqual([0.9, 1, 1, 0, 0, 1]);
    expect(read('high')).toEqual([1.15, 1, 1, 0, 0, 1]);
    expect(read('hands')).toEqual([1, 1.5, 1.3, 0, 0, 1.5]);
    const s = withStories(['rival']);
    expect(dispatch(s, { type: 'set_policy', policy: 'price', level: 'high' })).toBe(false);
    expect(dispatch(s, { type: 'set_policy', policy: 'wage', level: 'high' })).toBe(false);
  });

  it('make the player quicker too with more hands', () => {
    const minute = (way: SellWay | null) => {
      const s = withStories(['rush'], way);
      s.staff = [];
      expect(dispatch(s, { type: 'start_day' })).toBe(true);
      s.tables[0]!.trash = 1;
      s.playerTasks = [{ kind: 'clean', targetId: s.tables[0]!.id, remaining: 10 }];
      step(s, 1);
      return 10 - s.playerTasks[0]!.remaining;
    };
    expect(minute(null)).toBeCloseTo(1);
    expect(minute('hands')).toBeCloseTo(1.3);
  });

  it('are picked on the first morning only', () => {
    const s = monday(3);
    expect(dispatch(s, { type: 'set_sell_way', way: 'cheap' as SellWay })).toBe(false);
    expect(dispatch(s, { type: 'set_sell_way', way: 'soft' })).toBe(true);
    expect(dispatch(s, { type: 'set_sell_way', way: 'high' })).toBe(true);
    expect(street(s).way).toBe('high');
    dispatch(s, { type: 'start_day' });
    expect(dispatch(s, { type: 'set_sell_way', way: 'soft' })).toBe(false);

    const t = monday(3);
    dayAndNext(t);
    expect(dispatch(t, { type: 'set_sell_way', way: 'soft' })).toBe(false);
    expect(street(t).way).toBeNull();
  });

  it('do not change once a group prepaid at the price of today (#208)', () => {
    const s = monday(3);
    s.today.dayEvent = { money: 0, stars: 0, groupItem: 'latte' };
    expect(dispatch(s, { type: 'set_sell_way', way: 'high' })).toBe(false);
    expect(street(s).way).toBeNull();
    expect(s.events.some((e) => e.type === 'notify' && e.key === 'policy.groupBooked')).toBe(true);
  });

  it('stay open to a first pick on the next morning when a prepaid group refused it on Monday', () => {
    const s = monday(3);
    s.today.dayEvent = { money: 0, stars: 0, groupItem: 'latte' };
    expect(dispatch(s, { type: 'set_sell_way', way: 'soft' })).toBe(false);
    dayAndNext(s);
    delete s.today.dayEvent;
    expect(canSetSellWay(s)).toBe(true);
    expect(dispatch(s, { type: 'set_sell_way', way: 'soft' })).toBe(true);
    // One pick only: from here on the week is set.
    expect(dispatch(s, { type: 'set_sell_way', way: 'high' })).toBe(false);

    // Picked before the group came: Monday is over, and so is the choice.
    const t = monday(3);
    expect(dispatch(t, { type: 'set_sell_way', way: 'high' })).toBe(true);
    t.today.dayEvent = { money: 0, stars: 0, groupItem: 'latte' };
    expect(dispatch(t, { type: 'set_sell_way', way: 'soft' })).toBe(false);
    dayAndNext(t);
    expect(dispatch(t, { type: 'set_sell_way', way: 'soft' })).toBe(false);
    expect(street(t).way).toBe('high');
  });

  it('keep out the guests an item price above +30% would have sent away at the counter', () => {
    const s = withStories(['rival']);
    s.rating = 4;
    expect(itemWalkoutArrivalMult(s)).toBe(1);
    for (const m of s.menu) m.price = itemPriceBand(m.id).max;
    expect(itemWalkoutArrivalMult(s)).toBeLessThan(0.95);
    // Fewer come in than the menu's own pull (menuPriceArrivalMult) accounts for.
    const off = structuredClone(s);
    delete off.week!.street;
    const story = priceArrivalMult(s) / priceArrivalMult(off);
    expect(arrivalRate(s) / arrivalRate(off)).toBeCloseTo(story * itemWalkoutArrivalMult(s));
    dispatch(s, { type: 'apply_restock' });
    const events = playDay(s);
    const out = Object.values(s.today.outOfStock).reduce<number>((a, b) => a + (b ?? 0), 0);
    const waited = events.filter((e) => e.type === 'review' && e.review.reason === 'long_wait').length;
    // Whoever left, left over the wait or an empty shelf: with none of those, nobody did.
    if (out === 0 && waited === 0) expect(s.today.customersLost).toBe(0);
  });
});

describe('the numbers of the Monday screen', () => {
  it('count the strongest campaign, whether it runs or not', () => {
    const s = monday(5);
    const before = sellWayOptions(s);
    expect(dispatch(s, { type: 'start_campaign', campaignId: 'influencer' })).toBe(true);
    expect(sellWayOptions(s)).toEqual(before);
  });

  it('do not move with the day: weather, event, way, menu and own prices', () => {
    const s = monday(5);
    const before = [sellWayOptions(s), shopCapacity(s), bestSellWay(s)];
    s.weather = 'rainy';
    street(s).way = 'hands';
    s.menu[0]!.enabled = false;
    s.menu[2]!.price += 5000;
    s.today.dayEvent = { money: 0, stars: 0, stallStaffId: s.staff[0]!.id };
    expect([sellWayOptions(s), shopCapacity(s), bestSellWay(s)]).toEqual(before);
  });

  it('are pure reads', () => {
    const s = monday(5);
    const copy = JSON.stringify(s);
    sellWayOptions(s);
    shopCapacity(s);
    bestSellWay(s);
    nextWeekStories(s);
    nextWeekGoal(s);
    expect(JSON.stringify(s)).toBe(copy);
  });

  it('give the capacity of the issue: brewing and serving under a soft minimum, brewing alone without a server', () => {
    const alone = monday(3, { staff: 1 });
    for (const m of alone.menu) m.enabled = true;
    alone.shopLevel = 10;
    expect(shopCapacity(alone)).toBe(Math.round(0.97 * serviceCapacity({ ...alone, weather: 'sunny' })));

    const s = monday(3);
    for (const m of s.menu) m.enabled = true;
    s.shopLevel = 10;
    const brew = 0.97 * serviceCapacity({ ...s, weather: 'sunny' });
    const server = s.staff.find((m) => m.role === 'server')!;
    server.trait = undefined;
    const serve = shopCapacity(s);
    expect(serve).toBeLessThan(brew);
    expect(serve).toBeGreaterThan(0.6 * Math.min(brew, 475 * server.speed));
  });

  it('lead to the way the model counts as best: heads that fit in the shop times the profit of each', () => {
    let shops = 0;
    let same = 0;
    for (let seed = 1; seed <= 12; seed++) {
      for (const index of [3, 4, 5, 6, 7, 9]) {
        for (const staff of [1, 2, 3]) {
          const s = monday(index, { seed, staff });
          s.upgrades = seed % 3 === 0 ? {} : { better_machine: seed % 4, fast_machine: seed % 3, tables: 3, expand_area: seed % 2 };
          const options = sellWayOptions(s);
          const block = (o: (typeof options)[number]) => Math.min(o.guests, o.capacity) * o.profitPerGuest;
          const read = options.reduce((a, b) => (block(b) > block(a) ? b : a));
          const best = options.find((o) => o.way === bestSellWay(s))!;
          // Where the two differ they earn almost the same: never a way the report would call wrong.
          expect(read.profit, `seed ${seed} week ${index} staff ${staff}`).toBeGreaterThanOrEqual(0.93 * best.profit);
          if (read.way === best.way) same++;
          shops++;
        }
      }
    }
    expect(shops).toBe(216);
    expect(same / shops).toBeGreaterThanOrEqual(0.95);
  });
});

describe('the goal by the size of the shop', () => {
  it('grows with a purchase and a hire, and never books a day below the largest crew it had', () => {
    const s = monday(3);
    const first = { ...s.week!.goal };
    expect(first.profit).toBeGreaterThan(0);
    expect(dispatch(s, { type: 'buy_upgrade', upgradeId: 'fast_machine' })).toBe(true);
    const bought = { ...s.week!.goal };
    expect(bought.revenue).toBeGreaterThan(first.revenue);
    expect(dispatch(s, { type: 'hire_staff', candidateId: s.candidates[0]!.id, role: 'barista' })).toBe(true);
    const hired = { ...s.week!.goal };
    expect(hired.revenue).toBeGreaterThan(bought.revenue);

    // Letting the last one go again takes the size off the six days left, not off today.
    dispatch(s, { type: 'fire_staff', staffId: s.staff.at(-1)!.id });
    const fired = s.week!.goal.revenue;
    expect(fired).toBeGreaterThan(bought.revenue);
    expect(fired).toBeLessThan(hired.revenue);
  });

  it('sees staff called back during the day at the next hour, without a command', () => {
    const s = monday(3);
    const full = s.week!.goal.revenue;
    for (const m of s.staff) dispatch(s, { type: 'assign_role', staffId: m.id, role: 'none' });
    // The morning was seen at full size already; forget it, as if they had been off since the evening.
    delete street(s).peak;
    dispatch(s, { type: 'start_day' });
    expect(s.week!.goal.revenue).toBeLessThan(full);
    const capacity = street(s).peak!.capacity;
    playOn(s, 9 * 60 + 30);
    s.staff[0]!.role = 'barista';
    s.staff[1]!.role = 'server';
    playOn(s, 9 * 60 + 59);
    expect(street(s).peak!.capacity).toBe(capacity);
    playOn(s, 10 * 60 + 1);
    expect(street(s).peak!.capacity).toBeGreaterThan(capacity);
  });

  it('is the sum of the days booked at the end of the week, and upgrades take nothing off the profit', () => {
    const s = monday(3);
    dispatch(s, { type: 'set_sell_way', way: 'soft' });
    dispatch(s, { type: 'buy_upgrade', upgradeId: 'fast_machine' });
    expect(weekUpgradeCharge(s)).toBe(0);
    for (let day = 1; day <= 7; day++) {
      dispatch(s, { type: 'apply_restock' });
      playDay(s);
      if (day < 7) dispatch(s, { type: 'next_day' });
    }
    const r = s.week!.result!;
    const booked = street(s).booked;
    expect(Math.abs(r.revenueTarget - booked.revenue)).toBeLessThanOrEqual(50_000);
    expect(Math.abs(r.profitTarget! - booked.profit)).toBeLessThanOrEqual(50_000);
    expect(street(s).peak).toBeUndefined();
    const days = [...s.history, s.today].filter((d) => d.day >= s.week!.startedDay);
    expect(r.profit).toBe(days.reduce((sum, d) => sum + d.revenue - d.ingredientCost - d.wages - d.marketingCost - (d.rent ?? 0), 0));
    expect(r.street).toMatchObject({ way: 'soft', stories: street(s).stories });
    expect(s.week!.archive!.at(-1)!.upgradeCharge).toBe(0);
  });
});

describe('"Nhập gợi ý" in a week with stories', () => {
  it('plans from the guests of the day, so a new story or way changes the amount', () => {
    const s = withStories(['rival'], 'soft');
    dayAndNext(s);
    for (const item of s.inventory) item.qty = 0;
    expect(planSource(s)).toBe('model');
    const cost = (stories: StreetStoryId[], way: SellWay) => {
      street(s).stories = stories;
      street(s).way = way;
      return autoRestockSuggestion(s).totalCost;
    };
    expect(cost(['rival'], 'high')).toBeLessThan(cost(['rival'], 'soft'));
    expect(cost(['rush'], 'hands')).toBeGreaterThan(cost(['rush'], 'high'));
  });

  it('cuts every line alike when the money is short, cups too', () => {
    const s = withStories(['rush'], 'soft');
    dayAndNext(s);
    for (const item of s.inventory) item.qty = 0;
    const full = autoRestockSuggestion(s);
    s.money = Math.round(full.totalCost * 0.8);
    const plan = restockPlan(s);
    expect(plan.skipped).toEqual([]);
    const got = (id: string) => (plan.buy.find((l) => l.id === id)?.qty ?? 0) / full.items.find((l) => l.id === id)!.qty;
    expect(got('cup')).toBeGreaterThan(0.6);
    expect(got('coffee_beans')).toBeLessThan(1);
  });
});

describe('the reason of the report', () => {
  const day = (over: Partial<DayStats> = {}): DayStats => ({ ...createNewGame('Q', 'normal', 1).today, customersArrived: 400, customersServed: 400, ...over });
  const FULL = { revenue: 100, revenueTarget: 100, stars: 5, starsTarget: 4, score: 80, cups: 2, profit: 60, profitTarget: 100 };

  /** The reason of a week whose ways bring these guests and profits a day. */
  function reasonOf(way: SellWay | null, ways: Partial<Record<WayOrUsual, [guests: number, profit: number]>>, result: Partial<WeekResult> = {}, days: DayStats[] = [day()], capacity = 400) {
    const s = withStories(['rival'], way);
    const n = days.length;
    const all = Object.fromEntries([...SELL_WAYS, 'usual' as const].map((w) => [w, { guests: (ways[w]?.[0] ?? 1000) * n, profit: (ways[w]?.[1] ?? 10) * n }]));
    street(s).booked = { capacity: capacity * n, revenue: 0, profit: 0, ways: all as StreetWeek['booked']['ways'] };
    s.history = days.slice(0, -1).map((d, i) => ({ ...d, day: s.week!.startedDay + i }));
    s.today = { ...days.at(-1)!, day: s.week!.startedDay + n - 1 };
    return streetResult(s, { ...FULL, days: [], ...result })!;
  }

  it('names the first case that applies', () => {
    const rainy = { days: Array.from({ length: 3 }, (_, i) => ({ day: i + 1, revenue: 0, customersServed: 0, weather: 'rainy' as const, event: 'none' as const })) };
    expect(reasonOf('soft', { soft: [900, 100] }, { cups: 3 }).reason).toBe('full_best');
    expect(reasonOf('high', { soft: [900, 100], high: [50, 20] }, { cups: 3, stars: 3 }).reason).toBe('full');
    expect(reasonOf('high', { soft: [900, 100], high: [50, 20] }, { stars: 3.9 }).reason).toBe('stars_low');
    expect(reasonOf('hands', { soft: [900, 100], hands: [190, 40] }).reason).toBe('wrong_few_guests');
    expect(reasonOf('soft', { high: [900, 100], soft: [900, 60] }).reason).toBe('wrong_price_low');
    expect(reasonOf('soft', { hands: [900, 100], soft: [900, 60] }).reason).toBe('wrong_need_hands');
    expect(reasonOf(null, { soft: [900, 100], usual: [900, 60] }).reason).toBe('wrong_other');
    expect(reasonOf('soft', { soft: [900, 100] }, {}, [day({ outOfStock: { latte: 21 } })]).reason).toBe('stockout');
    expect(reasonOf('soft', { soft: [900, 100] }, {}, [day({ customersServed: 339 })]).reason).toBe('underserved');
    expect(reasonOf('soft', { soft: [450, 100] }, rainy).reason).toBe('rain');
    expect(reasonOf('soft', { soft: [900, 100] }, rainy).reason).toBe('profit_short');
  });

  it('waits for the last day to be booked: the score read during day 7 has none', () => {
    const s = monday(3);
    for (let day = 1; day <= 6; day++) dayAndNext(s);
    expect(scoreWeek(s)!.street).toBeUndefined();
    playDay(s);
    expect(s.week!.result!.street!.capacity).toBeGreaterThan(0);
  });

  it('calls a way right from 93% of the profit of the best one', () => {
    expect(reasonOf('soft', { hands: [900, 100], soft: [900, 93] }).reason).toBe('profit_short');
    expect(reasonOf('soft', { hands: [900, 100], soft: [900, 92.9] }).reason).toBe('wrong_need_hands');
  });

  it('carries the numbers, no text', () => {
    const r = reasonOf('hands', { soft: [900, 100], hands: [190, 40] }, {}, [day({ outOfStock: { latte: 6 }, missedDemand: { mocha: 4, latte: -4 } }), day({ customersServed: 200 })], 350);
    expect(r).toEqual({ stories: ['rival'], way: 'hands', best: 'soft', reason: 'wrong_few_guests', capacity: 497, wanted: 190, served: 300, profitPerGuest: 0, stockouts: 10, stockoutShare: 0.013, rainDays: 0, profitShort: 40 });
  });
});
