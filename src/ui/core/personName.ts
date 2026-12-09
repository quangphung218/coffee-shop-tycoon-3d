import { latinize } from '../../i18n/format';
import { currentLocale } from './i18n';

/**
 * A Vietnamese proper name the game made up (a staff member, a regular, a
 * review author) as the current locale shows it (#134): as stored in vi,
 * without tone marks in en ("Tuấn" → "Tuan"). Never for the player's shop name.
 */
export function personName(name: string): string {
  return currentLocale() === 'vi' ? name : latinize(name);
}
