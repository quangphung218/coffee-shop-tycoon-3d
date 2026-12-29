import { describe, expect, it } from 'vitest';
import { serveCustomer, spawnCustomer } from '../../src/sim/customers';
import { NAMED_GUESTS } from '../../src/sim/data/namedGuests';
import { REGULARS } from '../../src/sim/data/regulars';
import { dispatch } from '../../src/sim/index';
import { expectedDemand, stockOutlook } from '../../src/sim/inventory';
import { FRIEND_VISITS, NAMED_GUESTS_PER_DAY, arriveMinute, friendDrinks, namedGuestsDue, namedGuestOrder, nextNamedGuest, onNamedGuestIn, recordNamedVisit } from '../../src/sim/namedGuests';
import { finishTask } from '../../src/sim/orders';
import { recordExperiencesSince } from '../../src/sim/reviews';
import { createNewGame } from '../../src/sim/state';
import type { Customer, GameEvent, GameState, NamedGuestId, NamedGuestVisits } from '../../src/sim/types';
import { reportGuests } from '../../src/ui/report/report';
import { playDay, runOpenDay } from '../integration/helpers';

const SEEDS = [1, 7, 42, 777, 2024, 9001];
type Arrived = Extract<GameEvent, { type: 'named_guest_arrived' }>;

const memory = (over: Partial<NamedGuestVisits> = {}): NamedGuestVisits => ({ visits: 1, good: 1, item: 'latte', last: 'good', lastDay: 1, nextDay: 2, ...over });

/** Buys the suggestion, plays the day at one job a minute; the events of the day and who was named. */
function play(s: GameState): { events: GameEvent[]; ids: Set<string>; most: number } {
  s.money = Math.max(s.money, 20_000_000);
  dispatch(s, { type: 'apply_restock' });
  expect(dispatch(s, { type: 'start_day' })).toBe(true);
  const ids = new Set<string>();
  const events = runOpenDay(s, { onMinute: (st) => st.customers.forEach((c) => c.guestId && ids.add(c.guestId)) });
  return { events, ids, most: ids.size };
}

/** A shop in the open phase of `day`, late enough for every guest of the day. */
function open(day: number, guests: GameState['namedGuests'], seed = 42): GameState {
  const s = createNewGame('Quán 246', 'normal', seed);
  dispatch(s, { type: 'apply_restock' });
  dispatch(s, { type: 'start_day' });
  s.day = day;
  s.minute = 16 * 60;
  s.phase = 'peak';
  s.namedGuests = guests;
  s.events = [];
  return s;
}

/** Walk-ins until the named guest `id` is in. */
function bringIn(s: GameState, id: NamedGuestId): Customer {
  for (let i = 0; i < 40; i++) {
    const c = spawnCustomer(s)!;
    if (c.guestId === id) return c;
    s.customers = s.customers.filter((x) => x.guestId || x.friendOf);
  }
  throw new Error(`${id} did not come`);
}

describe('named guests (#246): who comes', () => {
  it.each(SEEDS)('seed %i: Sương comes on day 1, is served well and is back on day 2 with that visit in mind', (seed) => {
    const s = createNewGame('Quán 246', 'normal', seed);
    const first = play(s);
    expect([...first.ids]).toEqual(['suong']);
    expect(first.events.some((e) => e.type === 'named_guest_arrived')).toBe(false);
    const item = s.namedGuests!.suong!.item;
    expect(s.namedGuests).toEqual({ suong: { visits: 1, good: 1, item, last: 'good', lastDay: 1, nextDay: 2 } });
    dispatch(s, { type: 'next_day' });
    const second = play(s);
    const back = second.events.find((e): e is Arrived => e.type === 'named_guest_arrived' && e.guestId === 'suong');
    expect(back).toMatchObject({ line: 'good', itemId: item });
    expect(s.namedGuests!.suong!.item).toBe(item);
  });

  it('a slow player reads about Sương on day 1 too: a promise when she was served in time, a gentle line otherwise', () => {
    // One job every ten minutes, as in restock-covers-the-day. Measured on 20 seeds: 17 good visits on Easy.
    let good = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = createNewGame('Quán 246', 'easy', seed);
      dispatch(s, { type: 'apply_restock' });
      playDay(s, { playEvery: 10 });
      const lines = reportGuests(s, 1);
      expect(lines.map((g) => g.id)).toEqual(['suong']);
      if (lines[0]!.next === 'tomorrow') good++;
    }
    expect(good).toBeGreaterThanOrEqual(14);
  });

  it('gives the same guests on the same days for the same seed, at most two a day', () => {
    const run = (seed: number) => {
      const s = createNewGame('Quán 246', 'normal', seed);
      const days: string[] = [];
      for (let d = 1; d <= 10; d++) {
        const { ids } = play(s);
        expect(ids.size).toBeLessThanOrEqual(NAMED_GUESTS_PER_DAY);
        days.push([...ids].join('+'));
        dispatch(s, { type: 'next_day' });
      }
      return days;
    };
    const days = run(42);
    expect(run(42)).toEqual(days);
    expect(run(7)).not.toEqual(days);
    expect(days.filter(Boolean).length).toBeGreaterThanOrEqual(7);
  });

  it('keeps every "back tomorrow": who is booked for a day comes before anybody else', () => {
    const s = open(5, { triet: memory({ nextDay: 5 }), nguyet: memory({ nextDay: 5 }), suong: memory({ nextDay: 3 }) });
    expect(namedGuestsDue(s).map((g) => g.id)).toEqual(['nguyet', 'triet']);
  });

  it('never books more than two guests for one day', () => {
    const s = open(1, { thinh: memory({ lastDay: 0, nextDay: 2 }), luan: memory({ lastDay: 0, nextDay: 2 }) });
    recordNamedVisit(s, bringIn(s, 'suong'), 'served');
    expect(s.namedGuests!.suong!.nextDay).toBe(3);
  });

  it('a guest who missed the day comes on a later one', () => {
    const s = open(6, { suong: memory({ nextDay: 4 }) });
    expect(namedGuestsDue(s).map((g) => g.id)).toContain('suong');
  });

  it('meets a new guest only while the favourite is on the menu; a known one comes and orders something else', () => {
    const s = open(2, undefined);
    s.menu.find((m) => m.id === 'latte')!.enabled = false;
    expect(nextNamedGuest(s, 'office', 'espresso')?.id).not.toBe('suong');
    s.namedGuests = { suong: memory() };
    const c = bringIn(s, 'suong');
    expect(c.order).not.toBe('latte');
    recordNamedVisit(s, c, 'served');
    expect(s.namedGuests.suong!.item).toBe(c.order);
  });

  it('comes once a day, also after a reload in the middle of the visit', () => {
    const s = open(1, undefined);
    bringIn(s, 'suong');
    const loaded = JSON.parse(JSON.stringify(s)) as GameState;
    expect(namedGuestsDue(loaded)).toEqual([]);
  });

  it('never is the VIP, the KOL, a group member or someone of the Sổ khách quen', () => {
    for (const seed of SEEDS) {
      const s = createNewGame('Quán 246', 'normal', seed);
      for (let d = 1; d <= 8; d++) {
        dispatch(s, { type: 'apply_restock' });
        playDay(s, { onMinute: (st) => st.customers.filter((c) => c.guestId || c.friendOf).forEach((c) => expect(c.vip ?? c.influencer ?? c.group ?? c.regularId).toBeUndefined()) });
        dispatch(s, { type: 'next_day' });
      }
    }
    expect(NAMED_GUESTS.map((g) => g.persona)).not.toContain('regular');
    expect(NAMED_GUESTS.filter((g) => REGULARS.some((r) => r.id === g.id))).toEqual([]);
  });
});

describe('named guests: the day stays as it was', () => {
  it('names a walk-in who orders the favourite anyway, first one of the same persona', () => {
    const s = open(2, { suong: memory(), thinh: memory({ nextDay: 999 }) });
    s.minute = arriveMinute(s.seed, 'suong', 2) - 1;
    expect(nextNamedGuest(s, 'office', 'latte')).toBeNull();
    s.minute += 1;
    expect(nextNamedGuest(s, 'office', 'espresso')).toBeNull();
    expect(nextNamedGuest(s, 'student', 'latte')).toBeNull();
    expect(nextNamedGuest(s, 'office', 'latte')?.id).toBe('suong');
    s.minute += 60;
    expect(nextNamedGuest(s, 'student', 'latte')?.id).toBe('suong');
    s.minute = 16 * 60;
    expect(nextNamedGuest(s, 'student', 'espresso')?.id).toBe('suong');
  });

  it('from 16:00 on takes what the walk-in asked for, before that the usual drink', () => {
    const s = open(2, { suong: memory() });
    const suong = NAMED_GUESTS.find((g) => g.id === 'suong')!;
    expect(namedGuestOrder(s, suong, 'espresso')).toBe('espresso');
    s.minute -= 1;
    expect(namedGuestOrder(s, suong, 'espresso')).toBe('latte');
  });

  it('is the first walk-in of day 1, whoever that is', () => {
    const s = open(1, undefined);
    s.minute = 7 * 60;
    expect(nextNamedGuest(s, 'student', 'espresso')?.id).toBe('suong');
  });

  it('comes on day 1 with the favourite off the menu too, and takes what the walk-in orders', () => {
    const s = open(1, undefined);
    s.menu.find((m) => m.id === 'latte')!.enabled = false;
    expect(namedGuestsDue(s).map((g) => g.id)).toEqual(['suong']);
    const c = bringIn(s, 'suong');
    expect(c.order).not.toBe('latte');
    // Later a guest never seen waits until the favourite is sold.
    expect(namedGuestsDue({ ...s, day: 9, customers: [], namedGuests: undefined }).map((g) => g.id)).not.toContain('suong');
  });

  it('looks the same on every visit, and leaves no missed demand of the pick that did not happen', () => {
    const suong = NAMED_GUESTS.find((g) => g.id === 'suong')!;
    for (const seed of SEEDS) {
      const s = open(2, { suong: memory() }, seed);
      s.minute = 15 * 60;
      // Latte cannot be made: a walk-in picks another drink, which moves demand; Sương asks for her Latte instead.
      s.inventory.find((i) => i.id === 'milk')!.qty = 0;
      let before: unknown;
      let c: Customer;
      do {
        s.customers = [];
        before = structuredClone(s.today.missedDemand);
        c = spawnCustomer(s)!;
        if (!c.guestId) expect(s.today.missedDemand).not.toEqual(before);
      } while (c.guestId !== 'suong' && s.nextId < 100);
      expect([c.guestId, c.order, c.look]).toEqual(['suong', 'latte', suong.look]);
      expect(s.today.missedDemand).toEqual(before);
    }
  });

  it('comes in and finds the favourite gone, whoever the walk-in was', () => {
    const s = open(1, undefined);
    s.minute = arriveMinute(s.seed, 'suong', 1);
    s.inventory.find((i) => i.id === 'milk')!.qty = 0;
    expect(nextNamedGuest(s, 'student', 'espresso')?.id).toBe('suong');
  });

  it.each(SEEDS)('seed %i: money, sales and stars of three days are those of a shop without named guests', (seed) => {
    const run = (named: boolean) => {
      const s = createNewGame('Quán 246', 'normal', seed);
      const out: unknown[] = [];
      for (let d = 1; d <= 3; d++) {
        if (!named) s.namedGuests = Object.fromEntries(NAMED_GUESTS.map((g) => [g.id, memory({ nextDay: 999 })]));
        play(s);
        out.push([s.money, s.rating, s.today.sold, s.today.customersLost, s.rngState]);
        dispatch(s, { type: 'next_day' });
      }
      return out;
    };
    expect(run(true)).toEqual(run(false));
  });
});

describe('named guests: what they remember', () => {
  it.each([
    ['a good visit', 'served', 'good', 1],
    ['a long wait', 'patience', 'wait', 4],
    ['a sold-out drink', 'out_of_stock', 'sold_out', 4],
  ] as const)('%s on day 1 is what the guest says next time', (_name, outcome, line, gap) => {
    for (const seed of SEEDS) {
      const s = open(1, undefined, seed);
      recordNamedVisit(s, bringIn(s, 'suong'), outcome);
      const { nextDay, item } = s.namedGuests!.suong!;
      expect(nextDay).toBeGreaterThanOrEqual(1 + gap);
      expect(nextDay).toBeLessThanOrEqual(1 + gap + (outcome === 'served' ? 0 : 1));
      s.day = nextDay;
      s.customers = [];
      s.events = [];
      bringIn(s, 'suong');
      expect(s.events.find((e) => e.type === 'named_guest_arrived')).toMatchObject({ guestId: 'suong', line, itemId: item });
    }
  });

  it('leaves without the drink when it is sold out, through the real order', () => {
    const s = createNewGame('Quán 246', 'normal', 42);
    s.money = 20_000_000;
    dispatch(s, { type: 'apply_restock' });
    // Every drink wants something that is gone, so whatever the first one in asks for is sold out.
    for (const i of s.inventory) i.qty = 0;
    dispatch(s, { type: 'start_day' });
    runOpenDay(s, { untilMinute: 9 * 60 });
    expect(s.namedGuests!.suong).toMatchObject({ last: 'sold_out', good: 0 });
  });

  it('waits in vain when nobody serves', () => {
    const s = createNewGame('Quán 246', 'normal', 42);
    playDay(s, { play: false });
    expect(s.namedGuests!.suong).toMatchObject({ last: 'wait', good: 0 });
  });

  it('counts a drink served after most of the patience is gone as a long wait', () => {
    const s = open(1, undefined);
    const c = bringIn(s, 'suong');
    c.patience = c.maxPatience * 0.3;
    recordNamedVisit(s, c, 'served');
    expect(s.namedGuests!.suong).toMatchObject({ last: 'wait', good: 0 });
  });

  it('a bad visit is longer away than any good one, and not for ever', () => {
    for (const seed of SEEDS) {
      const good = open(5, { suong: memory({ nextDay: 5 }) }, seed);
      recordNamedVisit(good, bringIn(good, 'suong'), 'served');
      const bad = open(5, { suong: memory({ nextDay: 5 }) }, seed);
      recordNamedVisit(bad, bringIn(bad, 'suong'), 'patience');
      expect(bad.namedGuests!.suong!.nextDay).toBeGreaterThan(good.namedGuests!.suong!.nextDay);
      expect(bad.namedGuests!.suong!.nextDay).toBeLessThanOrEqual(10);
    }
  });
});

describe('named guests: a friend of the shop', () => {
  const friend = memory({ visits: 3, good: FRIEND_VISITS, nextDay: 5 });

  it('brings one guest on the next visit, once', () => {
    const s = open(5, { suong: { ...friend } });
    const c = bringIn(s, 'suong');
    const along = s.customers.filter((x) => x.friendOf === 'suong');
    expect(along).toHaveLength(1);
    expect(along[0]).toMatchObject({ order: 'latte', state: 'entering' });
    expect(s.events.find((e) => e.type === 'named_guest_arrived')).toMatchObject({ line: 'friend' });
    recordNamedVisit(s, c, 'served');
    expect(s.namedGuests!.suong!.broughtFriend).toBe(true);
    s.day = s.namedGuests!.suong!.nextDay;
    s.customers = [];
    s.events = [];
    bringIn(s, 'suong');
    expect(s.customers.some((x) => x.friendOf)).toBe(false);
    expect(s.events.find((e) => e.type === 'named_guest_arrived')).toMatchObject({ line: 'good' });
  });

  it('comes too while the favourite is off the menu, and orders what the guest orders', () => {
    const s = open(5, { suong: { ...friend } });
    s.menu.find((m) => m.id === 'latte')!.enabled = false;
    expect(friendDrinks(s, 5)).toEqual([]);
    const c = bringIn(s, 'suong');
    expect(c.order).not.toBe('latte');
    expect(s.customers.filter((x) => x.friendOf === 'suong').map((x) => x.order)).toEqual([c.order]);
    expect(s.events.find((e) => e.type === 'named_guest_arrived')).toMatchObject({ line: 'friend' });
  });

  it('keeps the friend for a later visit when the shop has no room', () => {
    const s = open(5, { suong: { ...friend } });
    const c = { ...bringIn(open(5, { suong: memory({ nextDay: 5 }) }), 'suong') };
    expect(onNamedGuestIn(s, NAMED_GUESTS[0]!, c, false)).toBeNull();
    expect(s.namedGuests!.suong!.broughtFriend).toBeUndefined();
  });

  it('leaves the ids alone, so the guests after the friend keep their persona and order', () => {
    const run = (broughtFriend: boolean) => {
      const s = open(5, { suong: { ...friend, ...(broughtFriend ? { broughtFriend: true as const } : {}) } });
      bringIn(s, 'suong');
      for (const c of [...s.customers]) finishTask(s, { kind: 'take_order', targetId: c.id, remaining: 0 });
      const ids = [...s.customers, ...s.orders, ...s.tables].map((x) => x.id);
      expect(new Set(ids).size).toBe(ids.length);
      return { friends: s.customers.filter((c) => c.friendOf).length, nextId: s.nextId, rng: s.rngState };
    };
    const [along, alone] = [run(false), run(true)];
    expect([along.friends, alone.friends]).toEqual([1, 0]);
    expect({ ...along, friends: 0 }).toEqual(alone);
  });

  it('takes no number from the shared random stream', () => {
    const run = (guests: GameState['namedGuests']) => {
      const s = open(5, guests);
      const c = bringIn(s, 'suong');
      return { rng: s.rngState, order: c.order, patience: c.patience };
    };
    expect(run({ suong: { ...friend } })).toEqual(run({ suong: memory({ nextDay: 5 }) }));
  });

  it('the friend takes none either while drinking and going home, and writes no review', () => {
    const s = open(5, { suong: { ...friend } });
    bringIn(s, 'suong');
    const along = s.customers.find((c) => c.friendOf)!;
    along.state = 'waiting';
    const rng = s.rngState;
    s.events = [];
    serveCustomer(s, along, 'latte');
    expect(along.state).toBe('drinking');
    recordExperiencesSince(s, 0);
    expect(s.events.some((e) => e.type === 'served')).toBe(true);
    expect(s.rngState).toBe(rng);
  });

  it('neither a named guest nor the friend walks out over the price', () => {
    const s = open(5, undefined);
    s.rating = 3;
    s.menu.find((m) => m.id === 'latte')!.price = 60_000;
    let strangers = 0;
    for (let i = 0; i < 200; i++) {
      for (const tag of [{ guestId: 'suong' }, { friendOf: 'suong' }, {}] as const) {
        const c = Object.assign(spawnCustomer(s, 'latte')!, tag);
        // spawnCustomer('latte') brings a group member, who has prepaid.
        delete c.group;
        for (const i of s.inventory) i.qty = 10_000;
        finishTask(s, { kind: 'take_order', targetId: c.id, remaining: 0 });
        if (c.state === 'angry_leave') {
          expect(tag).toEqual({});
          strangers++;
        }
        s.customers = [];
        s.orders = [];
      }
    }
    expect(strangers).toBeGreaterThan(0);
  });

  it('a named guest draws as many numbers as the stranger in their place', () => {
    const named = open(1, undefined);
    const strangers = open(1, { suong: memory({ nextDay: 99 }) });
    for (let i = 0; i < 4; i++) {
      spawnCustomer(named);
      spawnCustomer(strangers);
      expect(named.rngState).toBe(strangers.rngState);
    }
    expect(named.customers.some((c) => c.guestId)).toBe(true);
    expect(strangers.customers.some((c) => c.guestId)).toBe(false);
  });

  it('is in the stock need of the day until they are in: today, and tomorrow once the doors close', () => {
    const s = open(5, { suong: { ...friend } });
    const without = open(5, { suong: { ...friend, broughtFriend: true } });
    expect(friendDrinks(s, 5)).toEqual(['latte']);
    expect(expectedDemand(s).latte! - expectedDemand(without).latte!).toBeCloseTo(1);
    bringIn(s, 'suong');
    expect(friendDrinks(s, 5)).toEqual([]);
    // The shown need follows at once, not at the next ten-minute mark (stockOutlook keeps its value in between).
    const shown = open(5, { suong: { ...friend } });
    const need = stockOutlook(shown);
    shown.namedGuests!.suong!.broughtFriend = true;
    expect(stockOutlook(shown)).not.toEqual(need);
    expect(stockOutlook(shown)).toEqual(stockOutlook(structuredClone(shown)));
    const evening = open(4, { suong: { ...friend } });
    expect(friendDrinks(evening, 4)).toEqual([]);
    expect(friendDrinks(evening, 5)).toEqual(['latte']);
  });

  it('spreads the arrivals over the morning, from the first minute on day 1', () => {
    for (const seed of SEEDS) {
      expect(arriveMinute(seed, 'suong', 1)).toBeLessThanOrEqual(7 * 60);
      expect(arriveMinute(seed, 'suong', 2)).toBeGreaterThan(7 * 60);
      expect(arriveMinute(seed, 'suong', 2)).toBeLessThan(10 * 60);
    }
  });
});
