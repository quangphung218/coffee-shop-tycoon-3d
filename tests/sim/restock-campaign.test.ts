// @long-game
import { describe, expect, it } from 'vitest';
import { SAVE_VERSION, migrate } from '../../src/save/save';
import { MARKETING, getCampaign } from '../../src/sim/data/marketing';
import { modelDemand } from '../../src/sim/demand';
import { dispatch } from '../../src/sim/index';
import { autoRestockSuggestion, expectedDemand, planSource, restockPlan, restockedFor, stockOutlook } from '../../src/sim/inventory';
import { createNewGame } from '../../src/sim/state';
import type { Difficulty, GameState, MarketingId, MenuItemId, StaffRole } from '../../src/sim/types';
import { todayPlan } from '../../src/sim/week';
import { playDay, runOpenDay } from '../integration/helpers';

// A campaign started this morning brings guests the last day's sales do not
// tell: the restock covers them. One that ran that day is in its sales already.

const TEAM: readonly StaffRole[] = ['barista', 'server', 'cleaner'];
const total = (d: Partial<Record<MenuItemId, number>>): number => Object.values(d).reduce<number>((s, n) => s + (n ?? 0), 0);

function hire(s: GameState, role: StaffRole): void {
  expect(dispatch(s, { type: 'hire_staff', candidateId: s.candidates[0]!.id, role })).toBe(true);
}

function start(s: GameState, id: MarketingId): void {
  expect(dispatch(s, { type: 'start_campaign', campaignId: id })).toBe(true);
}

/** Restocks, plays today and goes on to the next morning. */
function playOn(s: GameState): void {
  dispatch(s, { type: 'apply_restock' });
  playDay(s, { playEvery: 10 });
  expect(dispatch(s, { type: 'next_day' })).toBe(true);
}

/** Morning of day 4 of a player alone who does one job every `playEvery` minutes; the last day ran without a campaign. */
function soloDayFour(difficulty: Difficulty, playEvery: number): GameState {
  const s = createNewGame('Quán', difficulty, 42);
  s.money = 50_000_000;
  for (let day = 1; day < 4; day++) {
    dispatch(s, { type: 'apply_restock' });
    playDay(s, { playEvery });
    expect(dispatch(s, { type: 'next_day' })).toBe(true);
  }
  return s;
}

/** Morning of day 3 with a team of 3; `yesterday` ran on day 2. */
function dayThree(yesterday?: MarketingId): GameState {
  const s = createNewGame('Quán', 'normal', 42);
  s.money = 50_000_000;
  for (const role of TEAM) hire(s, role);
  playOn(s);
  if (yesterday) start(s, yesterday);
  playOn(s);
  return s;
}

describe('restock after a campaign starts', () => {
  it.each(MARKETING.map((m) => m.id))('asks for more again when %s starts after the restock, in the amount, the stock levels and the text', (id) => {
    const s = dayThree();
    dispatch(s, { type: 'apply_restock' });
    expect(autoRestockSuggestion(s).items).toEqual([]);
    const before = stockOutlook(s).cup;
    expect(before.level).toBe('ok');
    const sales = total(expectedDemand(s));
    start(s, id);
    expect(planSource(s)).toBe('campaign');
    expect(restockedFor(s)).toBe('campaign');
    // The campaign's extra guests, as far as the crew can serve them.
    expect(total(expectedDemand(s))).toBeCloseTo(Math.min(total(modelDemand(s)), sales * getCampaign(id).customerMult), 6);
    expect(total(expectedDemand(s))).toBeGreaterThan(sales);
    expect(autoRestockSuggestion(s).items.length).toBeGreaterThan(0);
    expect(stockOutlook(s).cup.need).toBeGreaterThan(before.need);
    dispatch(s, { type: 'apply_restock' });
    expect(autoRestockSuggestion(s).items).toEqual([]);
  });

  it.each([
    ['a team of 3', () => dayThree()],
    // modelDemand is the same for both campaigns: one person serves no more.
    ['a player alone', () => soloDayFour('easy', 5)],
  ] as const)('updates the stock levels when a stronger campaign starts the same morning: %s', (_, morning) => {
    const s = morning();
    start(s, 'flyers');
    const before = stockOutlook(s).cup.need;
    start(s, 'influencer');
    expect(stockOutlook(s).cup.need).toBeGreaterThan(before);
  });

  it.each([
    ['easy', 5],
    ['easy', 10],
    ['normal', 5],
    ['normal', 10],
    ['hard', 5],
    ['hard', 10],
  ] as const)('asks a player alone for the campaign\'s share more, not for all one person could serve: %s, a job every %i minutes', (difficulty, playEvery) => {
    for (const { id, customerMult } of MARKETING) {
      const s = soloDayFour(difficulty, playEvery);
      // Empty shelves, so the cost is the whole need and not what the stock leaves of it.
      for (const i of s.inventory) i.qty = 0;
      const sales = total(expectedDemand(s));
      const cost = autoRestockSuggestion(s).totalCost;
      start(s, id);
      expect(total(expectedDemand(s)), id).toBeGreaterThan(sales);
      expect(total(expectedDemand(s)), id).toBeLessThanOrEqual(sales * customerMult + 1e-6);
      // Flyers bring 20% more guests: about 20% more to buy, never double.
      if (id === 'flyers' && playEvery === 10) expect(total(expectedDemand(s)) / sales).toBeCloseTo(1.2, 6);
      // A small order rounded up to whole packs grows by more than the guests do.
      expect(autoRestockSuggestion(s).totalCost / cost, id).toBeLessThan(customerMult + 0.25);
    }
  });

  it('counts a campaign once: from its second day the sales have it', () => {
    const s = dayThree('influencer');
    expect(s.history.at(-1)!.campaignMult).toBe(getCampaign('influencer').customerMult);
    expect(s.campaigns).toEqual([{ id: 'influencer', daysLeft: 2 }]);
    expect(planSource(s)).toBe('sales');
    // A weaker one next to it brings nobody new.
    const need = expectedDemand(s);
    start(s, 'social_media');
    expect(expectedDemand(s)).toEqual(need);
  });

  it('counts a stronger campaign after a weaker one, and not a weaker or equal one after a stronger', () => {
    const up = dayThree('flyers');
    expect(up.campaigns).toEqual([]);
    const sales = total(expectedDemand(up));
    start(up, 'influencer');
    expect(planSource(up)).toBe('campaign');
    expect(total(expectedDemand(up))).toBeGreaterThan(sales);
    // Yesterday's guests had the flyers' 20% already: only the difference is new.
    const pull = getCampaign('influencer').customerMult / getCampaign('flyers').customerMult;
    expect(total(expectedDemand(up))).toBeLessThanOrEqual(sales * pull + 1e-6);

    const same = dayThree('flyers');
    start(same, 'flyers');
    expect(planSource(same)).toBe('sales');

    const down = dayThree('influencer');
    down.campaigns = [];
    const before = expectedDemand(down);
    start(down, 'flyers');
    expect(expectedDemand(down)).toEqual(before);
  });

  it('gives the same suggestion as before on a morning without a new campaign', () => {
    // Without DayStats.campaignMult the restock follows the sales, as it did before the field.
    for (const yesterday of [undefined, 'influencer'] as const) {
      const s = dayThree(yesterday);
      const suggestion = autoRestockSuggestion(s);
      expect(suggestion.items.length).toBeGreaterThan(0);
      delete s.history.at(-1)!.campaignMult;
      expect(autoRestockSuggestion(s)).toEqual(suggestion);
    }
  });

  it('never asks for less than the sales', () => {
    const s = dayThree();
    const { sold } = s.history.at(-1)!;
    for (const id of Object.keys(sold) as MenuItemId[]) sold[id] = sold[id]! * 5;
    const sales = total(expectedDemand(s));
    start(s, 'influencer');
    expect(total(expectedDemand(s))).toBeCloseTo(sales, 6);
  });

  it('caps only the campaign\'s part next to a hire: the crew\'s part follows modelDemand', () => {
    for (const { id, customerMult } of MARKETING) {
      const s = soloDayFour('normal', 10);
      const sales = total(expectedDemand(s));
      hire(s, 'barista');
      const crew = total(expectedDemand(s));
      expect(crew).toBeCloseTo(total(modelDemand(s)), 6);
      expect(crew).toBeGreaterThan(sales);
      start(s, id);
      expect(planSource(s)).toBe('crew_campaign');
      const both = total(expectedDemand(s));
      expect(both, id).toBeCloseTo(Math.min(total(modelDemand(s)), crew * customerMult), 6);
      expect(both, id).toBeGreaterThanOrEqual(crew);
    }
  });

  it('counts a hire next to yesterday\'s weaker campaign once', () => {
    const s = dayThree('flyers');
    const { sold } = s.history.at(-1)!;
    // A slow day, so the crew's part decides.
    for (const id of Object.keys(sold) as MenuItemId[]) sold[id] = Math.ceil(sold[id]! / 4);
    hire(s, 'barista');
    start(s, 'influencer');
    const pull = getCampaign('influencer').customerMult / getCampaign('flyers').customerMult;
    // What the larger crew would sell with yesterday's flyers still running.
    const crew = total(modelDemand({ ...s, campaigns: [{ id: 'flyers', daysLeft: 1 }] }));
    expect(total(expectedDemand(s))).toBeGreaterThan(crew);
    expect(total(expectedDemand(s))).toBeLessThanOrEqual(crew * pull + 1e-6);
  });

  it('counts a hire and a campaign of the same morning together, and names both', () => {
    for (const hireFirst of [true, false]) {
      const s = dayThree();
      if (hireFirst) hire(s, 'barista');
      start(s, 'influencer');
      const one = total(expectedDemand(s));
      if (!hireFirst) hire(s, 'barista');
      expect(planSource(s)).toBe('crew_campaign');
      expect(total(expectedDemand(s))).toBeGreaterThanOrEqual(one);
      expect(total(expectedDemand(s))).toBeLessThanOrEqual(total(modelDemand(s)) + 1e-6);
      dispatch(s, { type: 'apply_restock' });
      expect(['crew_campaign', 'guests']).toContain(restockedFor(s));
    }
  });

  it('adds the stall\'s cups once on top of the campaign\'s guests', () => {
    const s = dayThree();
    todayPlan(s)!.event = 'street_festival_stall';
    start(s, 'influencer');
    expect(dispatch(s, { type: 'answer_event', accept: true })).toBe(true);
    const { stallItem, stallCups } = s.today.dayEvent!;
    const guests = modelDemand(s);
    expect(planSource(s)).toBe('stall');
    expect(expectedDemand(s)[stallItem!]!).toBeGreaterThanOrEqual(guests[stallItem!]! + stallCups!);
    for (const id of Object.keys(guests) as MenuItemId[]) expect(expectedDemand(s)[id]!, id).toBeGreaterThanOrEqual(guests[id]! - 1e-9);
    dispatch(s, { type: 'apply_restock' });
    expect(restockedFor(s)).toBe('guests');
  });

  it('keeps counting the campaign while open, and follows the sales once the doors closed', () => {
    const s = dayThree();
    start(s, 'influencer');
    dispatch(s, { type: 'apply_restock' });
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    runOpenDay(s, { playEvery: 10, untilMinute: 12 * 60 });
    expect(planSource(s)).toBe('campaign');
    runOpenDay(s, { playEvery: 10 });
    expect(s.phase).toBe('report');
    expect(planSource(s)).toBe('sales');
  });
});

describe('restock for a campaign with little money left', () => {
  const cost = (s: GameState): number => restockPlan(s).buy.reduce((sum, l) => sum + l.cost, 0);

  /** Day 3 with the influencer started, the usual list worth `usual` and the longer one worth `full`. */
  function short(): { s: GameState; usual: ReturnType<typeof autoRestockSuggestion>; full: ReturnType<typeof autoRestockSuggestion> } {
    const s = dayThree();
    const usual = autoRestockSuggestion(s);
    start(s, 'influencer');
    const full = autoRestockSuggestion(s);
    expect(full.totalCost).toBeGreaterThan(usual.totalCost);
    return { s, usual, full };
  }

  it('shrinks the extra on every line instead of dropping a line, and never below the usual list', () => {
    const { s, usual, full } = short();
    for (const money of [usual.totalCost, Math.round((usual.totalCost + full.totalCost) / 2), full.totalCost - 1]) {
      s.money = money;
      const plan = restockPlan(s);
      expect(plan.skipped, String(money)).toEqual([]);
      expect(plan.short, String(money)).toBe(full.totalCost - money);
      expect(cost(s), String(money)).toBeLessThanOrEqual(money);
      // Money above the usual list goes to the campaign's extra.
      if (money > usual.totalCost) expect(cost(s), String(money)).toBeGreaterThan(usual.totalCost);
      for (const line of usual.items) expect(plan.buy.find((l) => l.id === line.id)?.qty ?? 0, line.id).toBeGreaterThanOrEqual(line.qty);
    }
    s.money = full.totalCost;
    expect(restockPlan(s)).toEqual({ buy: full.items, skipped: [], short: 0 });
  });

  it('misses nothing when there is nothing to buy, even in debt', () => {
    const s = dayThree();
    for (const i of s.inventory) i.qty = 1_000_000;
    s.money = -50_000;
    expect(restockPlan(s)).toEqual({ buy: [], skipped: [], short: 0 });
    // With something to buy, the debt counts too.
    for (const i of s.inventory) i.qty = 0;
    expect(restockPlan(s).short).toBe(autoRestockSuggestion(s).totalCost + 50_000);
  });

  it('buys as before the campaign when the money does not cover the usual list either', () => {
    const { s, usual, full } = short();
    s.money = Math.round(usual.totalCost / 2);
    const plan = restockPlan(s);
    expect(plan.short).toBe(full.totalCost - s.money);
    s.campaigns = [];
    const before = restockPlan(s);
    expect(plan.buy).toEqual(before.buy);
    expect(plan.skipped).toEqual(before.skipped);
    expect(before.short).toBe(usual.totalCost - s.money);
    expect(plan.skipped.length).toBeGreaterThan(0);
  });

  it('still asks for the rest after the shorter list, and says the money is short then', () => {
    const { s, usual } = short();
    s.money = usual.totalCost;
    dispatch(s, { type: 'apply_restock' });
    expect(s.money).toBeGreaterThanOrEqual(0);
    expect(autoRestockSuggestion(s).items.length).toBeGreaterThan(0);
    expect(restockPlan(s).skipped.length).toBeGreaterThan(0);
  });

  it('keeps the crew\'s need when a hire and a campaign share too little money', () => {
    const s = dayThree();
    hire(s, 'barista');
    const crew = autoRestockSuggestion(s);
    start(s, 'influencer');
    s.money = crew.totalCost;
    expect(autoRestockSuggestion(s).totalCost).toBeGreaterThan(s.money);
    expect(restockPlan(s).skipped).toEqual([]);
    for (const line of crew.items) expect(restockPlan(s).buy.find((l) => l.id === line.id)?.qty ?? 0, line.id).toBeGreaterThanOrEqual(line.qty);
  });
});

describe('DayStats.campaignMult in saves', () => {
  function reload(s: GameState): GameState {
    const loaded = migrate(JSON.parse(JSON.stringify({ version: SAVE_VERSION, savedAt: 0, state: s })));
    if (!loaded.ok) throw new Error('save refused');
    return loaded.value.state;
  }

  it('records the campaigns running when the doors open, and keeps them through a save', () => {
    expect(dayThree().history.map((d) => d.campaignMult)).toEqual([1, 1]);
    expect(reload(dayThree('flyers')).history.map((d) => d.campaignMult)).toEqual([1, 1.2]);
  });

  it('follows the sales alone in a save from before it, or with a broken one', () => {
    for (const mult of [undefined, null, 'x', [1]]) {
      const s = dayThree();
      const sales = expectedDemand(s);
      start(s, 'influencer');
      (s.history.at(-1) as { campaignMult?: unknown }).campaignMult = mult;
      const loaded = reload(s);
      expect(loaded.history.at(-1)!.campaignMult, JSON.stringify(mult)).toBeUndefined();
      expect(expectedDemand(loaded), JSON.stringify(mult)).toEqual(sales);
    }
  });
});
