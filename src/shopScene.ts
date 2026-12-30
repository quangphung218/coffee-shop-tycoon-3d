/**
 * Entry of the shop chunk: the sim, the shop behind the menu and the way in,
 * all the 3D scene needs. main.ts imports it with the scene once the menu has
 * painted; the rest of the game (game.ts) follows while the scene is built.
 * No HUD, panel, report or audio code here: the first look at the shop would
 * wait for it (tests/scripts/startup-graph.test.ts).
 */
import type { ShopNow } from './audio';
import { listSlotSummaries } from './save/slots';
import { openSave } from './save/save';
import type { StorageLike } from './save/storage';
import { dispatch } from './sim';
import { isOpen } from './sim/clock';
import { createNewGame } from './sim/state';
import type { CustomerState, GameState } from './sim/types';
import { latestSave } from './ui/screens/mainMenu';

export { dispatch, step } from './sim';
export { createNewGame } from './sim/state';
export { createOpening, openingFrame, watchSkip } from './ui/core/opening';

/** The hour of the evening picture (street-evening.webp). */
const EVENING = 18 * 60 + 30;

/**
 * A busy shop that plays itself behind the main menu: at lunchtime, or at
 * 18:30 after the evening picture (#263), so the sky does not jump to noon.
 */
export function createMenuScene(evening: boolean): GameState {
  const state = createNewGame('Coffee Shop', 'normal', Date.now() >>> 0);
  state.rating = 4.5;
  dispatch(state, { type: 'start_day' });
  state.minute = evening ? EVENING : 11 * 60;
  state.events.length = 0;
  return state;
}

/**
 * The shop seen from the street behind the menu (#263): the one "Vào quán"
 * opens, as it was saved, or a new one. It stands still, so nothing jumps
 * when the player goes in. The hour is that of a day in progress, else of the
 * device: `evening`, as the street picture.
 */
export function createStreetScene(evening: boolean, storage: StorageLike): GameState {
  const latest = latestSave(listSlotSummaries(storage));
  const saved = latest ? openSave(latest.slot, storage) : null;
  const state = saved?.ok ? saved.value.state : createNewGame('', 'normal', 1);
  // Not the name an empty one gets: main.ts writes what the player types.
  if (!saved?.ok) state.shopName = '';
  if (!isOpen(state)) state.minute = evening ? EVENING : 11 * 60;
  state.paused = false;
  state.events = [];
  return state;
}

/** The shop of a day that is over, seen from the street in the evening while a newer build waits (#265); it stands still. */
export function createNightScene(state: GameState): GameState {
  return { ...state, minute: EVENING, paused: true, events: [] };
}

const INSIDE: ReadonlySet<CustomerState> = new Set(['queueing', 'ordering', 'waiting', 'drinking', 'paying']);

/** The shop as the audio needs it in each frame. Read from the state, not from the drawn world: a skip (#132) draws none. */
export function shopNow(state: GameState, skipping: boolean): ShopNow {
  let guests = 0;
  for (const c of state.customers) if (INSIDE.has(c.state)) guests += 1;
  return { guests, skipping, phase: state.phase, minute: state.minute, rain: state.weather === 'rainy', paused: state.paused };
}
