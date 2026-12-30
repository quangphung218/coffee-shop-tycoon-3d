import { LOCALES, formatMessage, localeReady, type Locale } from '../../i18n/format';
import type { MessageKey } from '../../i18n/vi';
import { STREET_STORIES } from '../../sim/data/street';

/**
 * Short gameplay tips shown on the #boot card in index.html when the menu is
 * slow to come (vite.config.ts writes this list into the page). Plain text, no emoji, under ~90 characters.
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

/** The tips for every device. With the street stories on (#268) Mức giá is gone from week 3, so its tip goes too. */
export const tipKeys = (stories: boolean = STREET_STORIES): readonly MessageKey[] => (stories ? TIP_KEYS.filter((key) => key !== 'screens.tip.highPrice') : TIP_KEYS);

/** Tips about keys: left out on a touch screen (#201). */
const KEYBOARD_TIP_KEYS: readonly MessageKey[] = ['screens.tip.keys'];

/** The tips for every device, in Vietnamese for tests */
export const LOADING_TIPS: readonly string[] = tipKeys().map((key) => formatMessage('vi', key));
/** The tips for a keyboard only, in Vietnamese for tests. */
export const KEYBOARD_TIPS: readonly string[] = KEYBOARD_TIP_KEYS.map((key) => formatMessage('vi', key));

/** What the #boot screen writes, per language (#134). */
export interface BootTexts {
  opening: string;
  retry: string;
  failed: string;
  slow: string;
  /** Name of the bulbs for a screen reader. */
  bar: string;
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
export function bootTexts(stories: boolean = STREET_STORIES): Record<Locale, BootTexts> {
  const lines = (l: Locale, keys: readonly MessageKey[]): string[] => keys.map((key) => formatMessage(l, 'screens.load.tip', { tip: formatMessage(l, key) }));
  const out = {} as Record<Locale, BootTexts>;
  for (const l of LOCALES) {
    if (!localeReady(l)) throw new Error(`bootTexts: catalogue ${l} is not loaded`);
    out[l] = {
      opening: formatMessage(l, 'screens.boot.opening'),
      retry: formatMessage(l, 'screens.common.retry'),
      failed: formatMessage(l, 'screens.boot.failed'),
      slow: formatMessage(l, 'screens.load.slow'),
      bar: formatMessage(l, 'screens.load.bar'),
      tips: lines(l, tipKeys(stories)),
      keyTips: lines(l, KEYBOARD_TIP_KEYS),
    };
  }
  return out;
}
