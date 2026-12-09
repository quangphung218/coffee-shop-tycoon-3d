import { FAMILY, FEMALE_MIDDLE, FEMALE_NAMES, FORM_WORDS, MALE_MIDDLE, MALE_NAMES, type RegularForm } from '../../i18n/personNames';
import type { MenuItemId } from '../types';

/**
 * Season 3+ regulars (E-32). Once a season-2 or later regular completes
 * milestone 4, their successor moves in to their place, so the Sổ khách quen
 * never runs out. Each first-eight place is a chain: first-eight regular,
 * season-2 regular NEW_REGULARS[i], then generated regulars i, i + 8,
 * i + 16, ... (chainSuccessor in regulars.ts). generatedProfile(k) is pure
 * data of k, no RNG and no state.
 *
 * Stories are composed, not written per season: a profession template gives
 * the facts of each of the four milestone beats of the first two seasons
 * (1: who they are, 2: they open up about their work, 3: they bring
 * something or someone to the shop, 4: a turning point in their life), and
 * the beat adds a second sentence about the shop. Two sentences per
 * milestone, no emoji. The texts are catalogue keys (`regulars.gen.*`,
 * src/i18n/vi/regulars.ts); this file keeps ids, indices and numbers only.
 *
 * Uniqueness: given names come from pools that leave out the 16 regulars of
 * seasons 1–2 and the female and male pools share none, so every generated
 * name differs from every other regular's. A profession is the template's job
 * and workplace; after the 16 templates are used once, each later round
 * moves the workplace to a numbered street (street number 2, 3, ...), so no two
 * regulars share one either.
 */

export interface GeneratedProfile {
  id: string;
  /** 0-based index: chain slot k % 8, generation k / 8 after season 2. */
  index: number;
  /** Profession template id: the `regulars.gen.<template>.*` keys of the catalogue hold its texts. */
  template: TemplateId;
  /** Form of address of the template. */
  form: RegularForm;
  female: boolean;
  /** Given name from the pools of src/i18n/personNames.ts, e.g. "Thanh Hằng". */
  given: string;
  /** Form of address + given name in Vietnamese, e.g. "Chị Hằng": what reviews store as their author. */
  name: string;
  /** 0 for the first use of the template, then 1, 2, ...: the workplace moves to street number round + 1. */
  round: number;
  favorite: MenuItemId;
  look: number;
  /** Visits of milestones 1–4. */
  visits: readonly [number, number, number, number];
}

export type TemplateId =
  | 'tailor'
  | 'vet'
  | 'pharmacist'
  | 'muralist'
  | 'baker'
  | 'barber'
  | 'yoga'
  | 'reporter'
  | 'fruit'
  | 'electrician'
  | 'guide'
  | 'carpenter'
  | 'preschool'
  | 'guitarist'
  | 'student'
  | 'postman';

interface ProfessionTemplate {
  id: TemplateId;
  form: RegularForm;
  female: boolean;
  favorite: MenuItemId;
}

/**
 * Alternating female/male, so the k-th generated regular is female for even
 * k % 16. Their texts (job, workplace, favourite dish, the first sentence of
 * each beat) are the `regulars.gen.<id>.*` keys; regularStory in
 * src/ui/core/regularNames.ts composes them in the current locale.
 */
const TEMPLATES: readonly ProfessionTemplate[] = [
  { id: 'tailor', form: 'chi', female: true, favorite: 'cappuccino' },
  { id: 'vet', form: 'anh', female: false, favorite: 'americano' },
  { id: 'pharmacist', form: 'chi', female: true, favorite: 'lemon_tea' },
  { id: 'muralist', form: 'anh', female: false, favorite: 'cold_brew' },
  { id: 'baker', form: 'co', female: true, favorite: 'latte' },
  { id: 'barber', form: 'chu', female: false, favorite: 'espresso' },
  { id: 'yoga', form: 'chi', female: true, favorite: 'orange_juice' },
  { id: 'reporter', form: 'anh', female: false, favorite: 'americano' },
  { id: 'fruit', form: 'co', female: true, favorite: 'orange_juice' },
  { id: 'electrician', form: 'anh', female: false, favorite: 'frappe' },
  { id: 'guide', form: 'chi', female: true, favorite: 'cappuccino' },
  { id: 'carpenter', form: 'chu', female: false, favorite: 'mocha' },
  { id: 'preschool', form: 'co', female: true, favorite: 'milk_tea' },
  { id: 'guitarist', form: 'anh', female: false, favorite: 'mocha' },
  { id: 'student', form: 'em', female: true, favorite: 'milk_tea' },
  { id: 'postman', form: 'chu', female: false, favorite: 'latte' },
];

/** Profession templates in order, for the UI and tests. */
export const TEMPLATE_IDS: readonly TemplateId[] = TEMPLATES.map((t) => t.id);

/** Beat variants per milestone: the k-th regular uses variant (k + beat) % BEAT_VARIANTS, so neighbours in a season differ. */
export const BEAT_VARIANTS = 3;

/**
 * The n-th given name of a pool: the pool once, then middle + given, then
 * family + middle + given. Distinct for n < pool·(1 + middle·(1 + family)),
 * 3,330 per gender, about 830 seasons.
 */
function givenName(n: number, pool: readonly string[], middle: readonly string[]): string {
  const given = pool[n % pool.length]!;
  const round = Math.floor(n / pool.length);
  if (round === 0) return given;
  const m = middle[(round - 1) % middle.length]!;
  const f = Math.floor((round - 1) / middle.length);
  return f === 0 ? `${m} ${given}` : `${FAMILY[(f - 1) % FAMILY.length]!} ${m} ${given}`;
}

/**
 * Spacing rule (E-32, the one data-only rule): a chain keeps E-27's season-2
 * rhythm forever. Counting visits along the chain from the season-2 regular's
 * first, chain milestone M (0, 1, 2, ...) is reached at
 * chainVisits(i, M) = 50 + 40·M + OFFSETS[(i + 3·M) % 8], which for M = 0..3 is
 * exactly NEW_REGULARS[i]'s MILESTONE_VISITS. Generated regular k = 8·(g - 1) + i
 * (g = 1, 2, ... after season 2) holds chain milestones 4g..4g+3, so their own
 * thresholds are those minus the chain visits at their predecessor's
 * milestone 4. The slot pattern E-27 measured (at most 3 a week) thus repeats
 * every 40 visits instead of drifting with each successor's own offsets.
 */
const OFFSETS = [1, 2, 3, 4, 6, 7, 8, 9] as const;
/** Slots per season: one chain per first-eight regular. */
const CHAIN_SLOTS = 8;

export function chainVisits(i: number, m: number): number {
  return 50 + 40 * m + OFFSETS[(i + 3 * m) % 8]!;
}

/** Visits of milestones 1–4 of the k-th generated regular, counted from their own first visit. */
export function generatedVisits(k: number): readonly [number, number, number, number] {
  const i = k % CHAIN_SLOTS;
  const first = 4 * (Math.floor(k / CHAIN_SLOTS) + 1);
  const before = chainVisits(i, first - 1);
  const v = (m: number): number => chainVisits(i, first + m) - before;
  return [v(0), v(1), v(2), v(3)];
}

const ID_PREFIX = 'gen_';

export function generatedId(k: number): string {
  return `${ID_PREFIX}${k}`;
}

/** Index of a generated id, or -1 for any other string. */
export function generatedIndex(id: string): number {
  if (!id.startsWith(ID_PREFIX)) return -1;
  const digits = id.slice(ID_PREFIX.length);
  if (!/^(0|[1-9]\d{0,8})$/.test(digits)) return -1;
  return Number(digits);
}

/** Season 3+ regular k (k >= 0): ids, indices and numbers only; the UI composes the texts. */
export function generatedProfile(k: number): GeneratedProfile {
  const t = TEMPLATES[k % TEMPLATES.length]!;
  const round = Math.floor(k / TEMPLATES.length);
  // Templates alternate female/male, so each gender's n-th regular is k / 2.
  const n = Math.floor(k / 2);
  const given = t.female ? givenName(n, FEMALE_NAMES, FEMALE_MIDDLE) : givenName(n, MALE_NAMES, MALE_MIDDLE);
  return {
    id: generatedId(k),
    index: k,
    template: t.id,
    form: t.form,
    female: t.female,
    given,
    name: `${FORM_WORDS[t.form]} ${given}`,
    round,
    favorite: t.favorite,
    look: 8 + (k % 8),
    visits: generatedVisits(k),
  };
}
