import { describe, expect, it } from 'vitest';
import { WEATHER_ARRIVALS, arrivalRate } from '../../src/sim/customers';
import { SELL_WAYS, STREET_GOAL_DIFFICULTY, STREET_GOAL_SHARES, STREET_STORIES, guestShare, storySet, streetSizeMult, wayArrivalMult, wayPriceMult, type StorySet, type WayOrUsual } from '../../src/sim/data/street';
import { MARKETING } from '../../src/sim/data/marketing';
import { DAY_EVENTS } from '../../src/sim/data/week';
import { openHours, serviceCapacity } from '../../src/sim/demand';
import { dailyRent, totalWages } from '../../src/sim/economy';
import { bestSellWay, canSetSellWay, dispatch, nextWeekStories, sellWayOptions, shopCapacity, step, weekStories } from '../../src/sim/index';
import { autoRestockSuggestion, planSource, restockPlan } from '../../src/sim/inventory';
import { itemPriceBand, itemWalkoutArrivalMult } from '../../src/sim/menuPrice';
import { policyLevel, priceArrivalMult, priceStarBonus, priceWalkoutChance, sellPriceMult, staffSpeedMult, upgradePriceMult, wageMult } from '../../src/sim/policies';
import { createNewGame } from '../../src/sim/state';
import { streetResult } from '../../src/sim/streetWeek';
import type { Command, DayEventId, DayStats, Difficulty, GameState, SellWay, StreetStoryId, StreetWeek, WeekResult } from '../../src/sim/types';
import { nextWeekGoal, scoreWeek, weekUpgradeCharge } from '../../src/sim/week';
import { playDay, runOpenDay } from '../integration/helpers';

/** The Sunday evening before week `index`, reached without playing: the week is scored, next_day not sent yet. */
function sundayBefore(index: number, opts: { on?: boolean; seed?: number; staff?: number } = {}): GameState {
  const { on = true, seed = 7, staff = 2 } = opts;
  const s = createNewGame('Quán phố', 'normal', seed);
  s.streetStories = on;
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
  return s;
}

/** The Monday of week `index`: that evening, then next_day. */
function monday(index: number, opts: { on?: boolean; seed?: number; staff?: number } = {}): GameState {
  const s = sundayBefore(index, opts);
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
  it('a game without its own setting gets stories from week 3 when it is on, and none when it is off', () => {
    const s = monday(2, { on: false });
    delete s.streetStories;
    expect(s.week!.street).toBeUndefined();
    s.phase = 'report';
    s.day = s.today.day = 14;
    s.week!.result = { revenue: 0, revenueTarget: 1, stars: 4, starsTarget: 4, score: 0, cups: 0, days: [] };
    expect(dispatch(s, { type: 'next_day' })).toBe(true);
    expect(s.week!.index).toBe(3);
    expect(s.week!.street?.stories).toEqual(STREET_STORIES ? weekStories(s.seed, 3) : undefined);
  });

  it('a game with the rule off gets no story', () => {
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

  it('follows the table of docs/reports/street-stories.md', () => {
    expect(shares(['rival'])).toEqual([1, 0.44, 0.44, 0.06]);
    expect(shares(['rush'])).toEqual([1, 1, 1, 0.12]);
    expect(shares(['feast'])).toEqual([1, 1, 1, 1]);
    expect(shares(['rival', 'rush'])).toEqual([1, 0.34, 0.34, 0.0072]);
    expect(shares(['feast', 'rival'])).toEqual([1, 0.4588, 0.4588, 0.2292]);
    expect(shares(['rush', 'feast'])).toEqual([1, 1, 1, 0.2784]);
  });

  it('brings the crowd of the rush and the pull of the soft price', () => {
    expect(wayArrivalMult('soft', ['rush'])).toBeCloseTo(1.8 * 1.06);
    expect(wayArrivalMult('high', ['rush'])).toBeCloseTo(1.8 * 0.12);
    const usual = arrivalRate(withStories(['rush']));
    expect(arrivalRate(withStories(['rush'], 'high')) / usual).toBeCloseTo(0.12);
  });

  it('sells at +60% with a feast, at +50% with a feast and a rush', () => {
    expect(wayPriceMult('high', ['rush'])).toBe(1.15);
    expect(wayPriceMult('high', ['feast'])).toBe(1.6);
    expect(wayPriceMult('high', ['rival', 'feast'])).toBe(1.6);
    expect(wayPriceMult('high', ['rush', 'feast'])).toBe(1.5);
    expect(wayPriceMult('high', ['feast', 'rush'])).toBe(1.5);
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

  it('count in the capacity of a player who works alone', () => {
    const alone = (way: SellWay | null) => {
      const s = withStories(['rush'], way);
      s.staff = [];
      return serviceCapacity(s);
    };
    expect(alone('hands') / alone(null)).toBeCloseTo(1.3);
    expect(alone('soft')).toBe(alone(null));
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

  it('give the capacity of the shop: what the staff can make and carry, and the seats, under a soft minimum', () => {
    const capacityOf = (s: GameState, crew: number) => Math.round(((1.115 * crew) ** -2.8 + (34 * s.tables.reduce((sum, t) => sum + t.seats, 0)) ** -2.8) ** (-1 / 2.8));
    const alone = monday(3, { staff: 1 });
    for (const m of alone.menu) m.enabled = true;
    alone.shopLevel = 10;
    expect(shopCapacity(alone)).toBe(capacityOf(alone, serviceCapacity({ ...alone, weather: 'sunny' })));

    const s = monday(3);
    for (const m of s.menu) m.enabled = true;
    s.shopLevel = 10;
    const server = s.staff.find((m) => m.role === 'server')!;
    server.trait = 'tidy';
    const helped = serviceCapacity({ ...s, weather: 'sunny' });
    const without = serviceCapacity({ ...s, staff: s.staff.filter((m) => m !== server), weather: 'sunny' });
    // A slow server carries a part of the drinks, the player and the baristas the rest.
    server.speed = 0.5;
    const serve = shopCapacity(s);
    expect(serve).toBe(capacityOf(s, without + (1 - without / helped) * 300 * 0.5));
    expect(serve).toBeGreaterThan(capacityOf(s, without));
    server.speed = 5;
    expect(shopCapacity(s)).toBe(capacityOf(s, helped));
    server.speed = 0.5;

    // Two tables fewer: the same staff serve fewer guests.
    const small = structuredClone(s);
    small.tables = small.tables.slice(2);
    expect(shopCapacity(small)).toBeLessThan(serve);
  });

  it('count the guests hour by hour: with as many as the shop can serve, the peak hours turn some away', () => {
    const s = withStories(['rival']);
    const at = (ratio: number) => {
      const [soft] = sellWayOptions(s);
      s.rating *= (ratio * soft!.capacity) / soft!.guests;
      const now = sellWayOptions(s)[0]!;
      expect(now.guests / now.capacity).toBeCloseTo(ratio, 1);
      return now.served / Math.min(now.guests, now.capacity);
    };
    // Few guests: all of them.
    expect(at(0.3)).toBeCloseTo(1, 1);
    expect(at(1)).toBeLessThan(0.85);
    expect(at(1)).toBeGreaterThan(0.7);
    expect(at(3)).toBeCloseTo(1, 1);
  });

  it('serve a few of the guests an hour had no time for in the next one', () => {
    // As many guests as the shop can serve, on a day like every other: only the hours decide.
    const s = withStories(['rival']);
    const [soft] = sellWayOptions(s);
    s.rating *= soft!.capacity / soft!.guests;
    const now = sellWayOptions(s)[0]!;
    const hours = openHours();
    const weights = hours.reduce((sum, h) => sum + h.weight, 0);
    const room = now.capacity / hours.length;
    const min = (a: number, b: number) => (a ** -10 + b ** -10) ** (-1 / 10);
    const day = (mult: number, carry: number) => {
      let waiting = 0;
      return hours.reduce((sum, h) => {
        const wanted = (plain * 0.994 * mult * h.weight) / weights + waiting;
        const served = min(wanted, room);
        waiting = Math.min(wanted - served, carry);
        return sum + served;
      }, 0);
    };
    const mults = s.week!.plan.map((p) => WEATHER_ARRIVALS[p.weather] * DAY_EVENTS[p.event].arrivalMult);
    const plain = now.guests / (mults.reduce((a, b) => a + b, 0) / 7);
    const mean = (carry: number) => mults.reduce((sum, m) => sum + day(m, carry), 0) / 7;
    expect(now.served).toBeCloseTo(mean(4), 3);
    expect(mean(4)).toBeGreaterThan(mean(0) * 1.01);
  });

  it('count what the strongest campaign costs a day, for they count the guests it brings', () => {
    const s = withStories(['rival']);
    const costs = sellWayOptions(s).map((o) => Math.min(o.guests, o.capacity) * o.profitPerGuest - o.profit);
    const campaign = MARKETING.reduce((a, b) => (b.customerMult > a.customerMult ? b : a));
    expect(costs[0]!).toBeCloseTo(totalWages(s) + dailyRent(s) + campaign.cost / campaign.days, 3);
  });

  it('give each guest what the day leaves before wages, rent and the campaign, so heads times profit has the order of the profit', () => {
    for (const stories of [['rival'], ['rush'], ['feast'], ['rival', 'feast'], ['rush', 'feast'], ['rush', 'rival']] as StreetStoryId[][]) {
      const s = withStories(stories);
      const fixed = sellWayOptions(s).map((o) => Math.min(o.guests, o.capacity) * o.profitPerGuest - o.profit);
      for (const x of fixed) expect(x / fixed[0]!).toBeCloseTo(1, 6);
    }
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

  it('count less work from extra hands in a shop without a server', () => {
    const gain = (staff: number): number => {
      const s = monday(3, { staff });
      expect(s.staff.filter((m) => m.role === 'server')).toHaveLength(staff - 1);
      const [soft, , hands] = sellWayOptions(s);
      return hands!.capacity / soft!.capacity;
    };
    expect(gain(1)).toBeCloseTo(1.15, 2);
    expect(gain(2)).toBeGreaterThan(gain(1) + 0.02);
  });
});

describe('the goal by the size of the shop', () => {
  it('falls with the stars of the shop, once the doors open', () => {
    const open = (rating: number): GameState => {
      const s = monday(3);
      s.rating = rating;
      expect(dispatch(s, { type: 'start_day' })).toBe(true);
      return s;
    };
    expect(open(4).week!.goal.revenue).toBeLessThan(open(4.6).week!.goal.revenue);
  });

  it('grows with a purchase and a hire, and forgets a hire let go again before the doors open', () => {
    const s = monday(3);
    const first = { ...s.week!.goal };
    expect(first.profit).toBeGreaterThan(0);
    expect(dispatch(s, { type: 'buy_upgrade', upgradeId: 'fast_machine' })).toBe(true);
    const bought = { ...s.week!.goal };
    expect(bought.revenue).toBeGreaterThan(first.revenue);
    expect(dispatch(s, { type: 'hire_staff', candidateId: s.candidates[0]!.id, role: 'barista' })).toBe(true);
    const hired = { ...s.week!.goal };
    expect(hired.revenue).toBeGreaterThan(bought.revenue);

    // Nobody has worked yet: the day asks for the crew that opens the shop.
    const extra = s.staff.at(-1)!.id;
    const opened = structuredClone(s);
    dispatch(s, { type: 'fire_staff', staffId: extra });
    expect(s.week!.goal).toEqual(bought);
    dispatch(s, { type: 'start_day' });
    expect(s.week!.goal).toEqual(bought);

    // Once the doors are open it takes the size off the six days left, not off today.
    dispatch(opened, { type: 'start_day' });
    dispatch(opened, { type: 'fire_staff', staffId: extra });
    expect(opened.week!.goal.revenue).toBeGreaterThan(bought.revenue);
    expect(opened.week!.goal.revenue).toBeLessThan(hired.revenue);
  });

  it('asks the same of a day whether or not somebody was hired and let go that morning', () => {
    const morning = (hire: boolean) => {
      const s = monday(3);
      for (let day = 1; day <= 3; day++) {
        if (hire) {
          expect(dispatch(s, { type: 'hire_staff', candidateId: s.candidates[0]!.id, role: 'barista' })).toBe(true);
          expect(dispatch(s, { type: 'fire_staff', staffId: s.staff.at(-1)!.id })).toBe(true);
        }
        dispatch(s, { type: 'start_day' });
        const { peak } = street(s);
        runOpenDay(s);
        expect(street(s).booked.capacity, `day ${day}`).toBeGreaterThanOrEqual(day * peak!.capacity);
        dispatch(s, { type: 'next_day' });
      }
      return street(s).booked.capacity / 3;
    };
    // Letting someone go costs nothing else the model reads.
    expect(morning(true) / morning(false)).toBeCloseTo(1, 2);
  });

  it('books a day at the largest crew it had, for staff sent off just before the doors close', () => {
    const s = monday(3, { staff: 3 });
    // Seats for everyone three can serve: the crew sets the capacity.
    for (let i = 0; i < 3; i++) expect(dispatch(s, { type: 'buy_upgrade', upgradeId: 'tables' })).toBe(true);
    dispatch(s, { type: 'apply_restock' });
    dispatch(s, { type: 'start_day' });
    runOpenDay(s, { untilMinute: 19 * 60 + 30 });
    const peak = structuredClone(street(s).peak!);
    for (const m of s.staff) expect(dispatch(s, { type: 'assign_role', staffId: m.id, role: 'none' })).toBe(true);
    expect(shopCapacity(s)).toBeLessThan(0.5 * peak.capacity);
    runOpenDay(s);
    expect(s.phase).toBe('report');
    // The day is booked by now: at the crew of the morning, not at the empty shop that closed.
    expect(street(s).peak).toBeUndefined();
    expect(street(s).booked.capacity).toBe(peak.capacity);
    expect(street(s).booked.profit).toBeGreaterThanOrEqual(peak.profit);
  });

  it('counts today at the shop with the upgrade bought today, also when the upgrade costs a little capacity', () => {
    const s = monday(3, { staff: 3 });
    // Room for more guests than the staff can serve.
    for (let i = 0; s.tables.length < 24; i++) s.tables.push({ ...s.tables[0]!, id: 100 + i });
    s.upgrades = { ...s.upgrades, ice_maker: 2, grinder: 5, better_machine: 5, fast_machine: 3, blender: 3, dishwasher: 3, pastry_case: 3 };
    look(s);
    const before = shopCapacity(s);
    const peak = street(s).peak!.revenue;
    // Each guest orders more: the shop earns more and serves a few guests less.
    s.upgrades.pastry_case = 5;
    look(s, false);
    expect(shopCapacity(s)).toBeLessThan(before);
    expect(street(s).peak!.revenue).toBeGreaterThan(peak);
    expect(street(s).peak!.capacity).toBe(shopCapacity(s));
  });

  /** What the goal of a Monday asks of the revenue of the best way over the week. */
  function asked(s: GameState): number {
    const best = sellWayOptions(s).find((o) => o.way === bestSellWay(s))!;
    return s.week!.goal.revenue / (7 * best.revenue);
  }
  /** Sets the week's goal again, as any command that changes the size of the shop does. */
  const look = (s: GameState, afresh = true) => {
    if (afresh) delete street(s).peak;
    expect(dispatch(s, { type: 'set_auto_assign', enabled: false })).toBe(true);
  };

  it('asks its share of the best way by the story, and by the difficulty', () => {
    const sets: Record<StorySet, StreetStoryId[]> = { feast: ['feast'], rival: ['rival'], rush: ['rush'], 'feast+rival': ['rival', 'feast'], 'feast+rush': ['rush', 'feast'], 'rival+rush': ['rush', 'rival'] };
    for (const [key, stories] of Object.entries(sets) as [StorySet, StreetStoryId[]][]) {
      expect(storySet(stories)).toBe(key);
      for (const difficulty of ['easy', 'normal', 'hard'] as Difficulty[]) {
        // One staff member: a shop below the revenue from which the size counts.
        const s = monday(stories.length > 1 ? 5 : 3, { staff: 1 });
        s.difficulty = difficulty;
        street(s).stories = stories;
        look(s);
        expect(asked(s), `${key}, ${difficulty}`).toBeCloseTo(STREET_GOAL_SHARES[key] * STREET_GOAL_DIFFICULTY[difficulty], 2);
      }
    }
    expect(STREET_GOAL_DIFFICULTY.easy).toBeLessThan(STREET_GOAL_DIFFICULTY.normal);
    expect(STREET_GOAL_DIFFICULTY.hard).toBeGreaterThan(STREET_GOAL_DIFFICULTY.normal);
  });

  it('asks a little more of a large shop in a week with two stories, the same of every shop with one', () => {
    for (const [stories, power] of [[['feast'], 0], [['rush', 'feast'], 0.01]] as [StreetStoryId[], number][]) {
      const s = withStories(stories);
      for (let i = 0; i < 3; i++) expect(dispatch(s, { type: 'buy_upgrade', upgradeId: 'tables' })).toBe(true);
      s.upgrades = { ...s.upgrades, better_machine: 3, fast_machine: 3, expand_area: 1 };
      for (const m of s.staff) m.speed = 3;
      s.rating = 5;
      look(s);
      const revenue = 7 * sellWayOptions(s).find((o) => o.way === bestSellWay(s))!.revenue;
      expect(revenue).toBeGreaterThan(120_000_000);
      expect(asked(s) / STREET_GOAL_SHARES[storySet(stories)]).toBeCloseTo((revenue / 100_000_000) ** power, 3);
      expect(streetSizeMult(99_000_000, stories)).toBe(1);
    }
  });

  /** The days of the week's calendar, from its first one. */
  const plan = (s: GameState, ...days: [GameState['weather'], DayEventId][]) => {
    s.week!.plan = s.week!.plan.map((p, i) => (days[i] ? { ...p, weather: days[i][0], event: days[i][1] } : p));
    s.weather = s.week!.plan[0]!.weather;
  };
  const allWeek = (weather: GameState['weather'], event: DayEventId = 'none') => Array.from({ length: 7 }, (): [GameState['weather'], DayEventId] => [weather, event]);

  it('follows the weather and the prices of every day of the calendar, also of those to come', () => {
    // Few guests, so what the day brings is what the shop sells.
    const s = withStories(['feast']);
    s.rating = 3;
    for (const day of [0, 4]) {
      const goalOn = (weather: GameState['weather'], event: DayEventId) => {
        const days = allWeek('sunny');
        days[day] = [weather, event];
        plan(s, ...days);
        look(s);
        return { ...s.week!.goal };
      };
      const sunny = goalOn('sunny', 'none');
      const rainy = goalOn('rainy', 'none');
      const dear = goalOn('sunny', 'supplier_hike');
      const fair = goalOn('sunny', 'fair');
      // Rain takes a quarter of one day's guests, about 1/7 of a quarter of the week.
      expect(rainy.revenue / sunny.revenue).toBeGreaterThan(0.95);
      expect(rainy.revenue / sunny.revenue).toBeLessThan(0.98);
      expect(rainy.profit!).toBeLessThan(sunny.profit!);
      // Dear ingredients take from the profit only.
      expect(dear.revenue).toBe(sunny.revenue);
      expect(dear.profit!).toBeLessThan(sunny.profit!);
      // A fair brings more, up to 1/7 of the 40% it adds: at noon the shop is full.
      expect(fair.revenue / sunny.revenue).toBeGreaterThan(1.02);
      expect(fair.profit!).toBeGreaterThan(sunny.profit!);
    }
  });

  it('the Monday numbers count the weather, the fairs and the prices of this week', () => {
    // High has room left, so it earns by the weather; Soft is full whatever it brings (#268, the two-staff shop).
    const s = withStories(['rival', 'feast']);
    const on = (weather: GameState['weather'], event: DayEventId = 'none') => {
      plan(s, ...allWeek(weather, event));
      const [soft, high] = sellWayOptions(s);
      return { soft: soft!, high: high! };
    };
    const [rain, sun, fair, dear] = [on('rainy'), on('sunny'), on('sunny', 'fair'), on('sunny', 'supplier_hike')];
    expect(rain.high.guests / sun.high.guests).toBeCloseTo(0.75, 6);
    expect(fair.high.guests / sun.high.guests).toBeCloseTo(1.4, 6);
    expect(rain.high.profit).toBeLessThan(sun.high.profit);
    expect(sun.high.profit).toBeLessThan(fair.high.profit);
    expect(dear.high.profit).toBeLessThan(sun.high.profit);
    expect(rain.high.capacity).toBe(sun.high.capacity);
    expect(rain.high.revenue / sun.high.revenue).toBeLessThan(rain.soft.revenue / sun.soft.revenue);
  });

  it('a week of rain and a week of fairs can have another best way, and the goal follows it', () => {
    const s = withStories(['rival', 'feast']);
    const bests = new Set<string>();
    // As the shop grows it goes from one way to the other; on that edge the weather decides.
    for (let rating = 2; rating <= 5 && bests.size < 2; rating += 0.05) {
      s.rating = rating;
      bests.clear();
      for (const [weather, event] of [['rainy', 'none'], ['hot', 'fair']] as const) {
        plan(s, ...allWeek(weather, event));
        look(s);
        const best = bestSellWay(s)!;
        bests.add(best);
        const profit = sellWayOptions(s).find((o) => o.way === best)!.profit;
        expect(street(s).peak!.ways[best].profit).toBe(Math.round(profit));
      }
    }
    expect(bests.size).toBe(2);
  });

  it('is on Monday what the week end showed on the evening before', () => {
    for (const index of [3, 4, 5]) {
      for (const seed of [7, 8, 9]) {
        const s = sundayBefore(index, { seed });
        const eve = structuredClone(nextWeekGoal(s).goal);
        expect(dispatch(s, { type: 'next_day' })).toBe(true);
        expect(s.week!.goal, `seed ${seed}, week ${index}`).toEqual(eve);
      }
    }
  });

  it('does not move with a day that goes as the calendar said', () => {
    const s = monday(3);
    // The shop stays as it is: a closed day is booked as it was counted on Monday.
    plan(s, ['rainy', 'none']);
    look(s);
    const goal = s.week!.goal.revenue;
    const [rating, upgrades] = [s.rating, structuredClone(s.upgrades)];
    dispatch(s, { type: 'apply_restock' });
    playDay(s);
    s.rating = rating;
    s.upgrades = upgrades;
    expect(dispatch(s, { type: 'next_day' })).toBe(true);
    expect(s.week!.goal.revenue / goal).toBeCloseTo(1, 1);
  });

  it('books a rainy day and the day of a fair as they were', () => {
    const bookedOn = (weather: GameState['weather'], event: DayEventId) => {
      const s = withStories(['feast']);
      // Room for more guests than come, and a rating that cannot rise: the last look sees the shop of the morning.
      for (let i = 0; i < 3; i++) expect(dispatch(s, { type: 'buy_upgrade', upgradeId: 'tables' })).toBe(true);
      for (const m of s.staff) m.speed = 4;
      s.rating = 5;
      s.weather = weather;
      s.week!.plan![0] = { ...s.week!.plan![0]!, weather, event };
      look(s);
      dispatch(s, { type: 'apply_restock' });
      dispatch(s, { type: 'start_day' });
      runOpenDay(s, { untilMinute: 19 * 60 + 30 });
      const peak = street(s).peak!.revenue;
      runOpenDay(s);
      expect(s.phase).toBe('report');
      return { peak, booked: street(s).booked.revenue };
    };
    const [rain, sun, fair] = [bookedOn('rainy', 'none'), bookedOn('sunny', 'none'), bookedOn('sunny', 'fair')];
    for (const day of [rain, sun, fair]) expect(day.booked / day.peak).toBeCloseTo(1, 2);
    expect(rain.booked).toBeLessThan(0.85 * sun.booked);
    expect(fair.booked).toBeGreaterThan(1.1 * sun.booked);
  });

  it('asks for a profit of a tenth of the revenue at least, for a shop whose every way loses money', () => {
    const s = withStories(['rival']);
    for (const m of s.staff) m.wagePerDay = 50_000_000;
    look(s);
    expect(sellWayOptions(s).every((o) => o.profit < 0)).toBe(true);
    expect(s.week!.goal.profit! / s.week!.goal.revenue).toBeCloseTo(0.1, 1);
    expect(s.week!.goal.profit).toBeGreaterThan(0);
  });

  it('is set again by every command that changes the size of the shop', () => {
    const commands: Record<string, (s: GameState) => Command> = {
      hire_staff: (s) => ({ type: 'hire_staff', candidateId: s.candidates[0]!.id, role: 'barista' }),
      fire_staff: (s) => ({ type: 'fire_staff', staffId: s.staff[0]!.id }),
      assign_role: (s) => ({ type: 'assign_role', staffId: s.staff[0]!.id, role: 'none' }),
      set_auto_assign: () => ({ type: 'set_auto_assign', enabled: true }),
      buy_upgrade: () => ({ type: 'buy_upgrade', upgradeId: 'fast_machine' }),
      remove_decor: () => ({ type: 'remove_decor', upgradeId: 'plants' }),
      train_staff: (s) => ({ type: 'train_staff', staffId: s.staff[0]!.id }),
    };
    for (const [name, command] of Object.entries(commands)) {
      const s = monday(3);
      s.upgrades.plants = 1;
      s.staff[0]!.exp = 10_000;
      s.retention = { ...s.retention!, tickets: 100 };
      street(s).peak = undefined;
      s.week!.goal = { revenue: 1, stars: 4, profit: 1 };
      expect(dispatch(s, command(s)), name).toBe(true);
      expect(s.week!.goal.revenue, name).toBeGreaterThan(1_000_000);
    }

    // The morning hands out roles after the day has begun: the goal is that of the staff at work.
    const s = monday(3);
    dispatch(s, { type: 'apply_restock' });
    playDay(s);
    s.autoAssign = true;
    for (const m of s.staff) m.role = 'none';
    expect(dispatch(s, { type: 'next_day' })).toBe(true);
    expect(s.staff.some((m) => m.role === 'barista')).toBe(true);
    expect(street(s).peak!.capacity).toBe(shopCapacity(s));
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
    // As many guests as the shop can serve: the peak hours cost a fifth of them, whoever is at work.
    expect(reasonOf('soft', { soft: [400, 100] }, {}, [day({ customersServed: 310 })]).reason).toBe('profit_short');
    expect(reasonOf('soft', { soft: [400, 100] }, {}, [day({ customersServed: 240 })]).reason).toBe('underserved');
    // The goal already asks less of a rainy day, so the rain is no reason to miss it.
    for (const guests of [450, 900]) expect(reasonOf('soft', { soft: [guests, 100] }, rainy).reason).toBe('profit_short');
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

  it('never calls the best way wrong, not even when every way loses money', () => {
    const loss = { soft: [390, -10], high: [60, -50], hands: [390, -60], usual: [390, -40] } as const;
    const ways = loss as unknown as Parameters<typeof reasonOf>[1];
    expect(reasonOf('soft', ways)).toMatchObject({ best: 'soft', reason: 'profit_short' });
    expect(reasonOf('high', ways)).toMatchObject({ best: 'soft', reason: 'wrong_few_guests' });
  });

  it('carries the numbers, no text', () => {
    const r = reasonOf('hands', { soft: [900, 100], hands: [190, 40] }, {}, [day({ outOfStock: { latte: 6 }, missedDemand: { mocha: 4, latte: -4 } }), day({ customersServed: 200 })], 350);
    expect(r).toEqual({ stories: ['rival'], way: 'hands', best: 'soft', reason: 'wrong_few_guests', capacity: 418, wanted: 190, served: 300, profitPerGuest: 0, stockouts: 10, stockoutShare: 0.013, profitShort: 40 });
  });
});
