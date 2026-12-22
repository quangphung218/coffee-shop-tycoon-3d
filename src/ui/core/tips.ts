import { LOCALES, formatMessage, localeReady, type Locale } from '../../i18n/format';
import type { MessageKey } from '../../i18n/vi';
import { t } from './i18n';
import { isTouchScreen } from './keyHint';

/**
 * Short gameplay tips shown while the game loads: on the #boot screen in
 * index.html (vite.config.ts writes this list into the page) and in the
 * Main Menu's loading line. Plain text, no emoji, under ~90 characters.
 * These suit every device; a tip that names a key goes to KEYBOARD_TIP_KEYS.
 */
const TIP_KEYS: readonly MessageKey[] = [
  'screens.tip.stock',
  'screens.tip.selfServe',
  'screens.tip.staff',
  'screens.tip.decor',
  'screens.tip.highPrice',
  'screens.tip.report',
];

/** Tips about keys: left out on a touch screen (#201). */
const KEYBOARD_TIP_KEYS: readonly MessageKey[] = ['screens.tip.keys'];

/** The tips for this device. The boot script joins the two lists in the same order, so window.__cstTip means the same tip here. */
function tipKeys(): readonly MessageKey[] {
  return isTouchScreen() ? TIP_KEYS : [...TIP_KEYS, ...KEYBOARD_TIP_KEYS];
}

/** The tips for every device, in Vietnamese for tests; the menu's line calls loadingTip(). */
export const LOADING_TIPS: readonly string[] = TIP_KEYS.map((key) => formatMessage('vi', key));
/** The tips for a keyboard only, in Vietnamese for tests. */
export const KEYBOARD_TIPS: readonly string[] = KEYBOARD_TIP_KEYS.map((key) => formatMessage('vi', key));

/** What the #boot screen writes, per language (#134). */
export interface BootTexts {
  opening: string;
  retry: string;
  failed: string;
  slow: string;
  /** "Mẹo: …" lines for every device, in the order of LOADING_TIPS. */
  tips: string[];
  /** "Mẹo: …" lines the boot script adds after `tips`, except on a touch screen. */
  keyTips: string[];
}

/**
 * The #boot screen's texts in every language: vite.config.ts writes them
 * into index.html, whose boot script picks the player's language before
 * the game's code runs. Call loadLocale() for each language first (#191):
 * throws rather than write Vietnamese texts under `en`.
 */
export function bootTexts(): Record<Locale, BootTexts> {
  const lines = (l: Locale, keys: readonly MessageKey[]): string[] => keys.map((key) => formatMessage(l, 'screens.load.tip', { tip: formatMessage(l, key) }));
  const out = {} as Record<Locale, BootTexts>;
  for (const l of LOCALES) {
    if (!localeReady(l)) throw new Error(`bootTexts: catalogue ${l} is not loaded`);
    out[l] = {
      opening: formatMessage(l, 'screens.boot.opening'),
      retry: formatMessage(l, 'screens.common.retry'),
      failed: formatMessage(l, 'screens.boot.failed'),
      slow: formatMessage(l, 'screens.load.slow'),
      tips: lines(l, TIP_KEYS),
      keyTips: lines(l, KEYBOARD_TIP_KEYS),
    };
  }
  return out;
}

/** Tip `i` of this device's tips in the current locale. */
export function loadingTip(i: number): string {
  const key = tipKeys()[i];
  return key ? t(key) : '';
}

/** Index of the tip the #boot screen picked (window.__cstTip), so the menu keeps showing the same one. */
export function currentTipIndex(): number {
  const i = (globalThis as { __cstTip?: unknown }).__cstTip;
  return typeof i === 'number' && i >= 0 && i < tipKeys().length ? i : 0;
}
