import { loadLocale } from '../../src/i18n/format';
import { vi } from '../../src/i18n/vi';
import { viStreet } from '../../src/i18n/vi/street';

/**
 * Vitest setup file. English is a lazy chunk in the game (#191); tests get it
 * before they start, so setLocale('en') and formatMessage('en', …) answer in
 * English at once. tests/i18n/lazy-locale.test.ts covers the state without it.
 */
await loadLocale('en');
// The game chunk adds these (src/ui/core/streetText.ts); a test may read the catalogue without it.
Object.assign(vi, viStreet);
