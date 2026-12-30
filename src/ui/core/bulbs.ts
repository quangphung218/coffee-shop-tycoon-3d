import { progressPercent, type SceneLoadState } from './sceneGate';

/** Bulbs over the shop's sign (index.html): the only progress display (#263). */
export const BULB_COUNT = 18;

/** Lit bulbs at `percent`: rounded down, so the last one lights only at 100, when the shop is ready. */
export const litBulbs = (percent: number): number => Math.floor((percent * BULB_COUNT) / 100);

/** Shows the progress of `state` on the bulbs, through the boot script that drew them so far. A failed load keeps the ones lit. */
export function showOnBulbs(state: SceneLoadState): void {
  if (state.status === 'error') return;
  (globalThis as { __cstBulbs?: (percent: number) => void }).__cstBulbs?.(progressPercent(state));
}
