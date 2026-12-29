import { describe, expect, it } from 'vitest';
import { SAVE_VERSION, migrate } from '../../src/save/save';
import { crewOnFloor } from '../../src/sim/dayEvents';
import { modelDemand } from '../../src/sim/demand';
import { dispatch } from '../../src/sim/index';
import { autoRestockSuggestion, expectedDemand, restockedFor, stockOutlook } from '../../src/sim/inventory';
import { createNewGame } from '../../src/sim/state';
import type { GameState, MenuItemId, StaffRole } from '../../src/sim/types';
import { todayPlan } from '../../src/sim/week';
import { playDay, runOpenDay } from '../integration/helpers';

// #232: from day 2 the restock follows the last day's sales, unless the crew
// grew since that day opened: then it covers the guests the new crew can serve.

const total = (d: Partial<Record<MenuItemId, number>>): number => Object.values(d).reduce<number>((s, n) => s + (n ?? 0), 0);

function hire(s: GameState, role: StaffRole): number {
  const { id } = s.candidates[0]!;
  expect(dispatch(s, { type: 'hire_staff', candidateId: id, role })).toBe(true);
  return s.staff.at(-1)!.id;
}

/** Restocks, plays today and goes on to the next morning. */
function playOn(s: GameState): void {
  dispatch(s, { type: 'apply_restock' });
  playDay(s, { playEvery: 10 });
  expect(dispatch(s, { type: 'next_day' })).toBe(true);
}

/** Morning of day 2 after a day 1 with `roles`. */
function dayTwo(...roles: StaffRole[]): GameState {
  const s = createNewGame('Quán 232', 'normal', 42);
  for (const role of roles) hire(s, role);
  playOn(s);
  return s;
}

/** The plan has the servings of the guests expected with the crew in the shop now. */
function expectCoversGuests(s: GameState): void {
  expect(total(expectedDemand(s))).toBeCloseTo(total(modelDemand(s)), 6);
}

describe('restock after the crew changes (#232)', () => {
  it('asks for more again on a hire made after the restock, in the amount and the stock levels', () => {
    const s = dayTwo();
    dispatch(s, { type: 'apply_restock' });
    expect(autoRestockSuggestion(s).items).toEqual([]);
    const before = stockOutlook(s).coffee_beans;
    expect(before.level).toBe('ok');
    hire(s, 'barista');
    expectCoversGuests(s);
    expect(autoRestockSuggestion(s).items.length).toBeGreaterThan(0);
    expect(stockOutlook(s).coffee_beans.need).toBeGreaterThan(before.need);
    s.money = 20_000_000;
    dispatch(s, { type: 'apply_restock' });
    expect(autoRestockSuggestion(s).items).toEqual([]);
  });

  it('keeps following the sales with the same crew, and with one that only shrank', () => {
    const same = dayTwo('barista');
    const sales = total(expectedDemand(same));
    expect(dispatch(same, { type: 'fire_staff', staffId: same.staff[0]!.id })).toBe(true);
    expect(total(expectedDemand(same))).toBe(sales);
    // Someone else in the same role: no larger crew.
    hire(same, 'barista');
    expect(total(expectedDemand(same))).toBe(sales);
  });

  it('counts a role given this morning, and not a hire without a role', () => {
    const s = dayTwo();
    const sales = total(expectedDemand(s));
    const id = hire(s, 'none');
    expect(total(expectedDemand(s))).toBe(sales);
    expect(dispatch(s, { type: 'assign_role', staffId: id, role: 'barista' })).toBe(true);
    expect(total(expectedDemand(s))).toBeGreaterThan(sales);
    expectCoversGuests(s);
  });

  it('keeps following the sales when only a cleaner joins: no more guests are served', () => {
    const s = dayTwo();
    const sales = total(expectedDemand(s));
    hire(s, 'cleaner');
    expect(total(expectedDemand(s))).toBe(sales);
    hire(s, 'barista');
    expectCoversGuests(s);
  });

  it('never asks for less than the sales after a hire', () => {
    const s = dayTwo('barista');
    // Yesterday sold more than the model expects today.
    const { sold } = s.history[0]!;
    for (const id of Object.keys(sold) as MenuItemId[]) sold[id] = sold[id]! * 5;
    const sales = total(expectedDemand(s));
    expect(sales).toBeGreaterThan(total(modelDemand(s)));
    hire(s, 'server');
    expect(total(expectedDemand(s))).toBeCloseTo(sales, 6);
  });

  it('updates the stock levels on a second hire the same morning', () => {
    const s = createNewGame('Quán 247', 'easy', 7);
    playOn(s);
    hire(s, 'server');
    const before = stockOutlook(s).cup.need;
    hire(s, 'barista');
    expect(stockOutlook(s).cup.need).toBeGreaterThan(before);
  });

  it('says the suggested stock is for the team, not for the recent sales', () => {
    const s = dayTwo();
    s.money = 20_000_000;
    dispatch(s, { type: 'apply_restock' });
    expect(restockedFor(s)).toBe('sales');
    hire(s, 'barista');
    expect(restockedFor(s)).toBe('crew');
  });

  it('counts someone hired after the doors opened yesterday: those sales are of a smaller crew', () => {
    const s = createNewGame('Quán 232', 'normal', 42);
    dispatch(s, { type: 'apply_restock' });
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    runOpenDay(s, { playEvery: 10, untilMinute: 17 * 60 });
    hire(s, 'barista');
    runOpenDay(s, { playEvery: 10 });
    expect(dispatch(s, { type: 'next_day' })).toBe(true);
    expectCoversGuests(s);
  });

  it('follows the day\'s sales once the doors closed, whoever was hired during it', () => {
    const s = dayTwo();
    hire(s, 'barista');
    playDay(s, { playEvery: 10 });
    const sales = total(expectedDemand(s));
    hire(s, 'barista');
    expect(total(expectedDemand(s))).toBe(sales);
  });

  it('adds the accepted stall\'s cups once, and only what is left of them while open', () => {
    const s = dayTwo('barista', 'server');
    const sales = expectedDemand(s);
    todayPlan(s)!.event = 'street_festival_stall';
    s.money = 20_000_000;
    expect(expectedDemand(s)).toEqual(sales);
    expect(dispatch(s, { type: 'answer_event', accept: true })).toBe(true);
    const { stallItem, stallCups } = s.today.dayEvent!;
    // The guests' part: the sales or the guests expected, the larger per item.
    const guests = modelDemand(s);
    for (const id of Object.keys(sales) as MenuItemId[]) expect(expectedDemand(s)[id], id).toBeCloseTo(Math.max(sales[id]!, guests[id]!) + (id === stallItem ? stallCups! : 0), 6);
    const morning = stockOutlook(s).cup.need;
    dispatch(s, { type: 'apply_restock' });
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    runOpenDay(s, { playEvery: 10, untilMinute: 13 * 60 + 30 });
    const left = stallCups! - s.today.dayEvent!.stallTried!;
    expect(left).toBeGreaterThan(0);
    // Half the open day left: half the guests, and the stall's own cups left.
    expect(stockOutlook(s).cup.need).toBeCloseTo((morning - stallCups!) / 2 + left, -0.5);
    // The stall closes with its worker.
    expect(dispatch(s, { type: 'fire_staff', staffId: s.today.dayEvent!.stallStaffId! })).toBe(true);
    expect(expectedDemand(s)).toEqual(sales);
  });
});

describe('DayStats.crew in saves (#232)', () => {
  function reload(s: GameState): GameState {
    const loaded = migrate(JSON.parse(JSON.stringify({ version: SAVE_VERSION, savedAt: 0, state: s })));
    if (!loaded.ok) throw new Error('save refused');
    return loaded.value.state;
  }

  it('records the crew in the shop when the doors open, and keeps it through a save', () => {
    const s = dayTwo('barista', 'server');
    expect(s.history[0]!.crew).toEqual({ barista: 1, server: 1 });
    expect(s.history[0]!.crew).toEqual(crewOnFloor(s));
    expect(reload(s).history[0]!.crew).toEqual({ barista: 1, server: 1 });
    expect(dayTwo().history[0]!.crew).toEqual({});
  });

  it('follows the sales alone in a save from before it, or with a broken one', () => {
    for (const crew of [undefined, null, 3, [1], { barista: 'x' }]) {
      const s = dayTwo();
      const sales = total(expectedDemand(s));
      hire(s, 'barista');
      expect(total(expectedDemand(s))).toBeGreaterThan(sales);
      (s.history[0] as { crew?: unknown }).crew = crew;
      const loaded = reload(s);
      expect(loaded.history[0]!.crew, JSON.stringify(crew)).toBeUndefined();
      expect(total(expectedDemand(loaded)), JSON.stringify(crew)).toBe(sales);
    }
  });
});
