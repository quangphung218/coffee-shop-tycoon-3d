import { formatMessage } from '../../i18n/format';
import type { MessageKey } from '../../i18n/vi';
import { t } from './i18n';

/**
 * Short gameplay tips shown while the game loads: on the #boot screen in
 * index.html (vite.config.ts writes this list into the page) and in the
 * Main Menu's loading line. Plain text, no emoji, under ~90 characters.
 */
const TIP_KEYS: readonly MessageKey[] = [
  'screens.tip.stock',
  'screens.tip.selfServe',
  'screens.tip.staff',
  'screens.tip.decor',
  'screens.tip.highPrice',
  'screens.tip.report',
  'screens.tip.keys',
];

/**
 * The tips in Vietnamese, the list the #boot screen shows: it runs before
 * the game's code, with no locale yet. The menu's line calls loadingTip().
 */
export const LOADING_TIPS: readonly string[] = TIP_KEYS.map((key) => formatMessage('vi', key));

/** Tip `i` in the current locale. */
export function loadingTip(i: number): string {
  const key = TIP_KEYS[i];
  return key ? t(key) : '';
}

/** Index of the tip the #boot screen picked (window.__cstTip), so the menu keeps showing the same one. */
export function currentTipIndex(): number {
  const i = (globalThis as { __cstTip?: unknown }).__cstTip;
  return typeof i === 'number' && i >= 0 && i < LOADING_TIPS.length ? i : 0;
}
