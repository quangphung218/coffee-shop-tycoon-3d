import { FORM_WORDS, NAMED_GUEST_NAMES } from '../../i18n/personNames';
import type { NamedGuestId } from '../../sim/types';
import { currentLocale } from './i18n';
import { personName } from './personName';

/** Name of a named guest (#246), as regularName shows a regular's: "Chị Sương" in Vietnamese, "Suong" in English. */
export function namedGuestName(id: NamedGuestId): string {
  const { form, given } = NAMED_GUEST_NAMES[id];
  return currentLocale() === 'vi' ? `${FORM_WORDS[form]} ${given}` : personName(given);
}
