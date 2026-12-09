import { FORM_WORDS, NAMED_REGULARS, type RegularForm } from '../../i18n/personNames';
import type { MenuItemId } from '../types';
import { generatedId, generatedIndex, generatedProfile } from './regularChain';

/**
 * Named regulars. A customer with the 'regular' persona is matched to one of
 * them by a hash of the seed and the customer id, never from the game RNG, so
 * naming them does not change orders, patience or the economy. A named
 * regular wears their own `look` on every visit.
 */
export interface Regular {
  id: string;
  /** Vietnamese name with a form of address ("Cô Lan"): what reviews store as their author. The UI shows regularName (src/ui/core/regularNames.ts). */
  name: string;
  /** Form of address, kept apart so the English UI can leave it out. */
  form: RegularForm;
  /** Given name, Vietnamese, from src/i18n/personNames.ts. */
  given: string;
  /** Drink they are known for; shown only, it does not change what they order. */
  favorite: MenuItemId;
  /** Visual variant for the 3D figure. */
  look: number;
}

/** A named regular of seasons 1–2; form and given name come from NAMED_REGULARS. */
function named(id: string, favorite: MenuItemId, look: number): Regular {
  const { form, given } = NAMED_REGULARS[id]!;
  return { id, name: `${FORM_WORDS[form]} ${given}`, form, given, favorite, look };
}

export const REGULARS: readonly Regular[] = [
  named('co_lan', 'latte', 0),
  named('anh_minh', 'americano', 1),
  named('chu_tuan', 'espresso', 2),
  named('chi_hoa', 'cappuccino', 3),
  named('em_vy', 'milk_tea', 4),
  named('bac_hung', 'mocha', 5),
  named('chi_thao', 'lemon_tea', 6),
  named('anh_khoa', 'frappe', 7),
];

/**
 * Season-2 regulars (E-27). When one of REGULARS completes milestone 4 of the
 * Sổ khách quen, one of these moves in and from then on comes in their place:
 * the customers that hash to the old regular are named after the new one, so
 * who is named on which day, and so arrivals, orders and scoring, stay as
 * they were. Which one moves in first is a hash of the seed
 * (newRegularOrder). Looks 8–15 are recolours of the shared customer model
 * (rig.ts picks skin, shirt, pants and hair by look), so no draw call is added.
 */
export const NEW_REGULARS: readonly Regular[] = [
  named('co_mai', 'cold_brew', 8),
  named('anh_duc', 'cappuccino', 9),
  named('chi_ngoc', 'orange_juice', 10),
  named('chu_bay', 'americano', 11),
  named('em_nam', 'frappe', 12),
  named('ba_tu', 'latte', 13),
  named('anh_phong', 'mocha', 14),
  named('chi_linh', 'lemon_tea', 15),
];

/** First game day regulars can be recognised; day 1 is everyone's first visit. */
export const REGULARS_FROM_DAY = 2;

const REGULAR_SALT = 0x165667b1;

/** A stable 32-bit hash of the seed and a customer id, the same mix as the persona hash with its own salt. */
function regularHash(seed: number, id: number): number {
  let h = ((seed >>> 0) ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ ((id + REGULAR_SALT) >>> 0), 0xc2b2ae35) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h | 1, 0x27d4eb2f) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}

/** The regular customer `id` would be, before the once-a-day check. */
export function pickRegular(seed: number, id: number): Regular {
  return REGULARS[regularHash(seed, id) % REGULARS.length]!;
}

/** Whether `id` is one of the first eight regulars (REGULARS), whose places NEW_REGULARS take. */
export function isFirstRegular(id: string): boolean {
  return REGULARS.some((r) => r.id === id);
}

const generated = new Map<number, Regular>();

/** The k-th season 3+ regular (E-32, generatedProfile) as a Regular. */
export function generatedRegular(k: number): Regular {
  let r = generated.get(k);
  if (!r) {
    const p = generatedProfile(k);
    r = { id: p.id, name: p.name, form: p.form, given: p.given, favorite: p.favorite, look: p.look };
    generated.set(k, r);
  }
  return r;
}

export function regularById(id: string): Regular | undefined {
  const k = generatedIndex(id);
  if (k >= 0) return generatedRegular(k);
  return REGULARS.find((r) => r.id === id) ?? NEW_REGULARS.find((r) => r.id === id);
}

/**
 * E-32: who moves in once `id` (season 2 or later) completes milestone 4:
 * NEW_REGULARS[i] is followed by generated regular i, generated k by k + 8.
 * Undefined for the first eight (season 2 comes by newRegularOrder) and
 * unknown ids.
 */
export function chainSuccessor(id: string): string | undefined {
  const k = generatedIndex(id);
  if (k >= 0) return generatedId(k + NEW_REGULARS.length);
  const i = NEW_REGULARS.findIndex((r) => r.id === id);
  return i >= 0 ? generatedId(i) : undefined;
}

/** Whether `id` is a season 3+ regular (E-32). */
export function isGeneratedRegular(id: string): boolean {
  return generatedIndex(id) >= 0;
}

const NEW_REGULAR_SALT = 0x2f6b13c5;

/**
 * NEW_REGULARS ids in the order they move in for `seed`: a Fisher–Yates
 * shuffle driven by regularHash, never the game RNG.
 */
export function newRegularOrder(seed: number): string[] {
  const ids = NEW_REGULARS.map((r) => r.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = regularHash(seed, NEW_REGULAR_SALT + i) % (i + 1);
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  }
  return ids;
}
