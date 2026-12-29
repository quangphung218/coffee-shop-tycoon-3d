import { describe, expect, it } from 'vitest';
import { NAMED_GUESTS } from '../../src/sim/data/namedGuests';
import { dispatch } from '../../src/sim/index';
import { isUnlocked } from '../../src/sim/progression';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { playDay } from './helpers';

const DAYS = 7;

/** One line per day: money, rng, rating, lost customers and every item sold, enough to see any drift. */
function dayLine(state: GameState): string {
  const t = state.today;
  const sold = Object.entries(t.sold)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, n]) => `${id}=${n}`)
    .join(',');
  return `d${t.day} m${state.money} r${state.rngState} rt${state.rating.toFixed(4)} rev${t.revenue} lost${t.customersLost} ${sold}`;
}

/**
 * Seven days on a fixed seed: every open item switched on, restock as
 * suggested, a barista on day 2; `highPrice` sets the High price policy on
 * day 3 so the price walk-out roll runs. Prices are never touched.
 */
function run(seed: number, highPrice: boolean): string[] {
  const state = createNewGame('Quán Giá Gốc', 'normal', seed);
  // Recorded before the named guests (#246): with every one of them away, the days must still match.
  state.namedGuests = Object.fromEntries(NAMED_GUESTS.map((g) => [g.id, { visits: 1, good: 0, item: 'latte', last: 'wait', lastDay: 0, nextDay: 999 }]));
  const lines: string[] = [];
  for (let day = 1; day <= DAYS; day++) {
    for (const m of state.menu) {
      if (!m.enabled && isUnlocked(state, 'menu', m.id)) dispatch(state, { type: 'set_menu_item', itemId: m.id, enabled: true });
    }
    dispatch(state, { type: 'apply_restock' });
    if (day === 2 && state.candidates[0]) dispatch(state, { type: 'hire_staff', candidateId: state.candidates[0].id, role: 'barista' });
    if (day === 3 && highPrice) dispatch(state, { type: 'set_policy', policy: 'price', level: 'high' });
    state.events = [];
    playDay(state);
    lines.push(dayLine(state));
    dispatch(state, { type: 'next_day' });
  }
  return lines;
}

// Recorded on main before per-item prices existed (#131): with every item at its
// base price the game must play out exactly as it did then.
const BASELINE_STANDARD: string[] = [
  'd1 m3667500 r1383066970 rt3.7000 rev2460000 lost3 americano=14,croissant=8,espresso=14,latte=17,lemon_tea=14,milk_tea=14',
  'd2 m6412500 r4224955426 rt3.8100 rev4490000 lost45 americano=10,cappuccino=13,croissant=17,espresso=38,latte=28,lemon_tea=16,milk_tea=22',
  'd3 m7598125 r1154863264 rt4.1400 rev5335000 lost0 americano=17,cappuccino=24,croissant=37,espresso=15,latte=25,lemon_tea=6,milk_tea=24,orange_juice=12',
  'd4 m13153125 r2101244710 rt4.2600 rev7285000 lost0 americano=17,cappuccino=27,croissant=50,espresso=18,latte=33,lemon_tea=14,milk_tea=30,mocha=15,orange_juice=12',
  'd5 m15407500 r2807013968 rt4.3300 rev6570000 lost0 americano=22,cappuccino=9,croissant=42,espresso=3,frappe=27,latte=11,lemon_tea=20,milk_tea=38,mocha=6,orange_juice=16',
  'd6 m18010000 r1703946313 rt4.4900 rev4695000 lost0 americano=8,cake=21,cappuccino=19,croissant=20,espresso=14,frappe=4,latte=17,lemon_tea=7,milk_tea=11,mocha=10,orange_juice=5',
  'd7 m24195000 r1066950434 rt4.2500 rev5330000 lost44 americano=18,cake=27,cappuccino=7,croissant=20,espresso=6,frappe=16,latte=11,lemon_tea=23,milk_tea=22,mocha=4,orange_juice=7',
];
const BASELINE_HIGH: string[] = [
  'd1 m3667500 r1383066970 rt3.7000 rev2460000 lost3 americano=14,croissant=8,espresso=14,latte=17,lemon_tea=14,milk_tea=14',
  'd2 m6412500 r4224955426 rt3.8100 rev4490000 lost45 americano=10,cappuccino=13,croissant=17,espresso=38,latte=28,lemon_tea=16,milk_tea=22',
  'd3 m7164375 r2595205595 rt4.0700 rev4801250 lost8 americano=16,cappuccino=12,croissant=33,espresso=5,latte=21,lemon_tea=14,milk_tea=18,orange_juice=10',
  'd4 m13037375 r3774622929 rt3.9900 rev6693000 lost25 americano=10,cappuccino=20,croissant=42,espresso=14,latte=29,lemon_tea=21,milk_tea=13,mocha=13,orange_juice=14',
  'd5 m14878250 r561495773 rt4.0700 rev5819000 lost9 americano=18,cappuccino=10,croissant=35,espresso=2,frappe=15,latte=11,lemon_tea=18,milk_tea=27,mocha=4,orange_juice=12',
  'd6 m17852000 r970287946 rt4.2700 rev4283750 lost6 americano=8,cake=16,cappuccino=13,croissant=16,espresso=10,frappe=4,latte=13,lemon_tea=4,milk_tea=1,mocha=16,orange_juice=4',
  'd7 m25256000 r133892176 rt4.1700 rev6451500 lost16 americano=18,cake=26,cappuccino=10,croissant=17,espresso=20,frappe=14,latte=13,lemon_tea=23,milk_tea=20,mocha=2,orange_juice=10',
];

describe('#131 every item at its base price plays as before', () => {
  it('standard price policy: 7 days on seed 4242 match the recording', () => {
    const lines = run(4242, false);
    expect(lines).toEqual(BASELINE_STANDARD);
  });

  it('High price policy from day 3 (walk-out rolls): 7 days on seed 4242 match the recording', () => {
    const lines = run(4242, true);
    expect(lines).toEqual(BASELINE_HIGH);
  });
});
