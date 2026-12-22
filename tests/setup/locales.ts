import { loadLocale } from '../../src/i18n/format';

/**
 * Vitest setup file. English is a lazy chunk in the game (#191); tests get it
 * before they start, so setLocale('en') and formatMessage('en', …) answer in
 * English at once. tests/i18n/lazy-locale.test.ts covers the state without it.
 */
await loadLocale('en');
