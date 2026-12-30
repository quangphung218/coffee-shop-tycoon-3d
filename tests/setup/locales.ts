import '../../src/i18n/viRegulars';
import '../../src/i18n/viStreet';
import { loadLocale } from '../../src/i18n/format';

/**
 * Vitest setup file. English is a lazy chunk in the game (#191); tests get it
 * before they start, so setLocale('en') and formatMessage('en', …) answer in
 * English at once. The regulars' texts come with the game chunk (viRegulars.ts), the street stories' too (viStreet.ts). tests/i18n/lazy-locale.test.ts covers the state without it.
 */
await loadLocale('en');
