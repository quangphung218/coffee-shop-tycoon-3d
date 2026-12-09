import { formatMessage, type Locale, type MessageParams } from '../../i18n/format';
import type { MessageKey } from '../../i18n/vi';

/**
 * The UI side of the string catalogue (#134). The locale is Vietnamese until
 * Settings gets a language choice (a later step of #134); setLocale is there
 * for it and for tests.
 */

let locale: Locale = 'vi';

export function currentLocale(): Locale {
  return locale;
}

export function setLocale(next: Locale): void {
  locale = next;
}

/** The catalogue string of `key` in the current locale, its placeholders filled. */
export function t(key: MessageKey, params?: MessageParams): string {
  return formatMessage(locale, key, params);
}
