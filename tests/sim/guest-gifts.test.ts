import { describe, expect, it } from 'vitest';
import { spawnCustomer } from '../../src/sim/customers';
import { NAMED_GUESTS } from '../../src/sim/data/namedGuests';
import { objectsOnShow, shopObjects } from '../../src/sim/data/shopObjects';
import { dispatch } from '../../src/sim/index';
import { FRIEND_VISITS, SECOND_TOUCH_VISITS, onNamedGuestIn, recordNamedVisit } from '../../src/sim/namedGuests';
import { createNewGame } from '../../src/sim/state';
import type { Customer, GameEvent, GameState, NamedGuestId, NamedGuestVisits } from '../../src/sim/types';
import { reportGuests } from '../../src/ui/report/report';

type Gift = Extract<GameEvent, { type: 'named_guest_gift' }>;

const memory = (over: Partial<NamedGuestVisits> = {}): NamedGuestVisits => ({ visits: 2, good: 2, item: 'latte', last: 'good', lastDay: 1, nextDay: 2, ...over });

function open(day: number, guests: GameState['namedGuests'], seed = 42): GameState {
  const s = createNewGame('Quán 257', 'normal', seed);
  dispatch(s, { type: 'apply_restock' });
  dispatch(s, { type: 'start_day' });
  Object.assign(s, { day, minute: 12 * 60, namedGuests: guests, events: [] });
  s.today.day = day;
  return s;
}

/** A visit of `id` that ends this way; the gift events of it. */
function visit(s: GameState, id: NamedGuestId, outcome: 'served' | 'patience' | 'out_of_stock' = 'served'): Gift[] {
  const c = spawnCustomer(s)!;
  Object.assign(c, { guestId: id, order: 'latte', patience: c.maxPatience, arrivedMinute: s.minute } satisfies Partial<Customer>);
  s.events = [];
  recordNamedVisit(s, c, outcome);
  return s.events.filter((e): e is Gift => e.type === 'named_guest_gift');
}

/** The next morning, as far as the guests see it. */
function nextDay(s: GameState): void {
  s.day += 1;
  s.today.day = s.day;
  delete s.today.guestGift;
}

describe('a friend of the shop gives one object (#257)', () => {
  it.each(NAMED_GUESTS.map((g) => g.id))('%s: at the third good visit, not before; it changes once at the eighth', (id) => {
    const s = open(2, undefined);
    const stages: (number | undefined)[] = [];
    const sent: number[] = [];
    for (let n = 1; n <= SECOND_TOUCH_VISITS + 2; n++) {
      sent.push(...visit(s, id).map((e) => e.stage));
      stages.push(s.namedGuests![id]!.gift);
      nextDay(s);
    }
    expect(stages).toEqual([undefined, undefined, 1, 1, 1, 1, 1, 2, 2, 2]);
    expect(sent).toEqual([1, 2]);
  });

  it.each(['patience', 'out_of_stock'] as const)('a bad visit (%s) does not count and takes nothing away', (outcome) => {
    const s = open(2, { suong: memory() });
    expect(visit(s, 'suong', outcome)).toEqual([]);
    expect(s.namedGuests!.suong).toMatchObject({ good: 2 });
    expect(s.namedGuests!.suong!.gift).toBeUndefined();
    s.namedGuests!.suong = memory({ good: 7, gift: 1, away: true, broughtFriend: true });
    expect(visit(s, 'suong', outcome)).toEqual([]);
    expect(s.namedGuests!.suong).toMatchObject({ good: 7, gift: 1, away: true, broughtFriend: true });
  });

  it('never two objects on one day: the second guest brings theirs at the next good visit', () => {
    const s = open(5, { suong: memory(), thinh: memory() });
    expect(visit(s, 'suong')).toHaveLength(1);
    expect(visit(s, 'thinh')).toEqual([]);
    expect(shopObjects(s).map((o) => o.id)).toEqual(['suong']);
    nextDay(s);
    expect(visit(s, 'thinh', 'patience')).toEqual([]);
    nextDay(s);
    expect(visit(s, 'thinh')).toMatchObject([{ guestId: 'thinh', stage: 1 }]);
  });

  it('an old save: six friends bring their objects on six days, and one of eight visits changes it only on a later one', () => {
    const s = open(40, Object.fromEntries(NAMED_GUESTS.map((g) => [g.id, memory({ visits: 12, good: 12, broughtFriend: true })])));
    expect(shopObjects(s)).toEqual([]);
    for (let day = 1; day <= 6; day++) {
      for (const g of NAMED_GUESTS) if (!s.namedGuests![g.id]!.gift) visit(s, g.id);
      expect(shopObjects(s)).toHaveLength(day);
      expect(shopObjects(s).every((o) => o.stage === 1)).toBe(true);
      nextDay(s);
    }
    expect(visit(s, 'suong')).toMatchObject([{ stage: 2 }]);
  });

  it('a new object comes on show, whatever the record says of an earlier one', () => {
    const s = open(9, { suong: memory({ away: true }) });
    expect(visit(s, 'suong')).toHaveLength(1);
    expect(objectsOnShow(s).map((o) => o.id)).toEqual(['suong']);
  });

  it('an object put away changes too, and nobody mentions it', () => {
    const s = open(9, { suong: memory({ visits: 7, good: 7, gift: 1, away: true, broughtFriend: true }) });
    expect(visit(s, 'suong')).toEqual([]);
    expect(s.namedGuests!.suong).toMatchObject({ gift: 2, away: true });
  });
});

describe('"Cất đi" and "Bày ra"', () => {
  it('puts any object away and out again, in any phase, and draws no random number', () => {
    const s = open(9, { suong: memory({ gift: 1 }) });
    s.regulars = { chi_hoa: { visits: 15, firstDay: 2, lastDay: 8, keptMilestones: 0 }, bac_hung: { visits: 180, firstDay: 2, lastDay: 8, keptMilestones: 0 }, co_lan: { visits: 195, firstDay: 2, lastDay: 8, keptMilestones: 0 } };
    const before = structuredClone(s);
    const all = shopObjects(s).map((o) => o.id);
    expect(all).toEqual(['suong', 'chi_hoa', 'bac_hung', 'co_lan']);
    for (const objectId of all) expect(dispatch(s, { type: 'set_object_away', objectId, away: true })).toBe(true);
    expect(objectsOnShow(s)).toEqual([]);
    expect(shopObjects(s)).toHaveLength(4);
    expect(s.rngState).toBe(before.rngState);
    s.phase = 'preparation';
    for (const objectId of all) expect(dispatch(s, { type: 'set_object_away', objectId, away: false })).toBe(true);
    expect(s).toEqual({ ...before, phase: 'preparation' });
  });

  it('refuses an object the shop was not given', () => {
    const s = open(9, { suong: memory() });
    s.regulars = { chi_hoa: { visits: 14, firstDay: 2, lastDay: 8, keptMilestones: 0 } };
    const before = structuredClone(s);
    for (const objectId of ['suong', 'thinh', 'chi_hoa', 'anh_minh'] as never[]) expect(dispatch(s, { type: 'set_object_away', objectId, away: true })).toBe(false);
    expect(s).toEqual(before);
  });
});

describe('what the guest says at the door', () => {
  /** Lines over 40 days for this memory. */
  function lines(id: NamedGuestId, over: Partial<NamedGuestVisits>): Set<string> {
    const out = new Set<string>();
    for (let day = 10; day < 50; day++) {
      const s = open(day, { [id]: memory({ good: 5, broughtFriend: true, nextDay: 999, ...over }) });
      const c = spawnCustomer(s)!;
      s.events = [];
      const rng = s.rngState;
      onNamedGuestIn(s, NAMED_GUESTS.find((g) => g.id === id)!, c, true);
      expect(s.rngState).toBe(rng);
      for (const e of s.events) if (e.type === 'named_guest_arrived') out.add(e.line);
    }
    return out;
  }

  it('speaks of the object on some days after a good visit', () => {
    expect(lines('suong', { gift: 1 })).toEqual(new Set(['good', 'object']));
    expect(lines('suong', { gift: 2 })).toEqual(new Set(['good', 'object']));
    expect(lines('nguyet', { gift: 1 })).toEqual(new Set(['good', 'object']));
  });

  it('keeps to the usual lines without an object, with it put away, and first after a bad visit or with a friend', () => {
    expect(lines('suong', {})).toEqual(new Set(['good']));
    expect(lines('suong', { gift: 1, away: true })).toEqual(new Set(['good']));
    expect(lines('suong', { gift: 1, last: 'wait' })).toEqual(new Set(['wait']));
    expect(lines('suong', { gift: 1, last: 'sold_out' })).toEqual(new Set(['sold_out']));
    expect(lines('suong', { gift: 1, broughtFriend: undefined })).toEqual(new Set(['friend']));
  });

  it("drops Nguyệt's line once her new drawings are there", () => {
    expect(lines('nguyet', { gift: 2 })).toEqual(new Set(['good']));
  });
});

describe('the Daily Report', () => {
  it('says the gift on its day only, and promises a friend only while one is to come', () => {
    const s = open(5, { suong: memory(), luan: memory({ good: FRIEND_VISITS - 1 }) });
    visit(s, 'suong');
    visit(s, 'luan');
    expect(reportGuests(s, 5).map((g) => [g.id, g.next])).toEqual([['suong', 'gift'], ['luan', 'friend']]);
    nextDay(s);
    s.namedGuests!.luan!.broughtFriend = true;
    visit(s, 'suong');
    visit(s, 'luan');
    expect(reportGuests(s, 6).map((g) => [g.id, g.next])).toEqual([['suong', 'soon'], ['luan', 'gift_only']]);
  });
});
