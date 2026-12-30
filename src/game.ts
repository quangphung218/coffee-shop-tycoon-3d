/**
 * Entry of the game chunk: everything the menu does not need (sim, HUD,
 * panels, report, save.ts, audio). main.ts imports it once the menu has
 * painted, alongside the 3D scene chunk.
 */
import type { ShopNow } from './audio';
import { dispatch } from './sim';
import { createNewGame } from './sim/state';
import type { CustomerState, GameState } from './sim/types';

export { createAudio } from './audio';
export { dispatch, step } from './sim';
export { createNewGame } from './sim/state';
export { registerPrepPanels } from './ui/panels';
export { registerReviewsPanel } from './ui/report';
export { mountGame } from './ui/screens/game';

/**
 * A busy shop that plays itself behind the main menu: at lunchtime, or at
 * 18:30 after the evening picture (#263), so the sky does not jump to noon.
 */
export function createMenuScene(evening: boolean): GameState {
  const state = createNewGame('Coffee Shop', 'normal', Date.now() >>> 0);
  state.rating = 4.5;
  dispatch(state, { type: 'start_day' });
  state.minute = evening ? 18 * 60 + 30 : 11 * 60;
  state.events.length = 0;
  return state;
}

const INSIDE: ReadonlySet<CustomerState> = new Set(['queueing', 'ordering', 'waiting', 'drinking', 'paying']);

/** The shop as the audio needs it in each frame. Read from the state, not from the drawn world: a skip (#132) draws none. */
export function shopNow(state: GameState, skipping: boolean): ShopNow {
  let guests = 0;
  for (const c of state.customers) if (INSIDE.has(c.state)) guests += 1;
  return { guests, skipping, phase: state.phase, minute: state.minute, rain: state.weather === 'rainy', paused: state.paused };
}
