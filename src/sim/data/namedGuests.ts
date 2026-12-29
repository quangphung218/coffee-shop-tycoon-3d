import type { MenuItemId, NamedGuestId, PersonaId } from '../types';

/**
 * Guests with a name who come back and remember the last visit (#246): the
 * "bạn của quán", a group of their own next to the Sổ khách quen (REGULARS),
 * whose milestones and Tem they never touch. The UI shows namedGuestName
 * (src/ui/core/guestNames.ts).
 */
export interface NamedGuest {
  id: NamedGuestId;
  /** What they order whenever it is on the menu. */
  favorite: MenuItemId;
  /** Looked for first among the walk-ins (nextNamedGuest). Never 'regular': that persona is matched to the Sổ khách quen. */
  persona: PersonaId;
  /** Visual variant for the 3D figure, the same on every visit. */
  look: number;
  /** First day they may come in; a hash of the seed adds 0 or 1 (from day 2 on). */
  fromDay: number;
}

/** In the order they first come; Sương comes on day 1, so the first Daily Report can promise a return. */
export const NAMED_GUESTS: readonly NamedGuest[] = [
  { id: 'suong', favorite: 'latte', persona: 'office', look: 3, fromDay: 1 },
  { id: 'thinh', favorite: 'espresso', persona: 'connoisseur', look: 2, fromDay: 2 },
  { id: 'khue', favorite: 'milk_tea', persona: 'student', look: 4, fromDay: 3 },
  { id: 'luan', favorite: 'americano', persona: 'office', look: 1, fromDay: 4 },
  { id: 'nguyet', favorite: 'lemon_tea', persona: 'family', look: 6, fromDay: 5 },
  { id: 'triet', favorite: 'cappuccino', persona: 'connoisseur', look: 7, fromDay: 6 },
];

export function namedGuestById(id: string): NamedGuest | undefined {
  return NAMED_GUESTS.find((g) => g.id === id);
}
