import { LOCALES, formatMessage, type Locale } from '../../i18n/format';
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

/** What the #boot screen writes, per language (#134). */
export interface BootTexts {
  opening: string;
  retry: string;
  failed: string;
  slow: string;
  /** "Mẹo: …" lines, in the order of LOADING_TIPS. */
  tips: string[];
}

/**
 * The #boot screen's texts in every language: vite.config.ts writes them
 * into index.html, whose boot script picks the player's language before
 * the game's code runs.
 */
export function bootTexts(): Record<Locale, BootTexts> {
  const out = {} as Record<Locale, BootTexts>;
  for (const l of LOCALES) {
    out[l] = {
      opening: formatMessage(l, 'screens.boot.opening'),
      retry: formatMessage(l, 'screens.common.retry'),
      failed: formatMessage(l, 'screens.boot.failed'),
      slow: formatMessage(l, 'screens.load.slow'),
      tips: TIP_KEYS.map((key) => formatMessage(l, 'screens.load.tip', { tip: formatMessage(l, key) })),
    };
  }
  return out;
}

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
