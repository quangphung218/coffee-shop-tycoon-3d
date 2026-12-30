import '../../i18n/viRegulars';
import { FORM_WORDS } from '../../i18n/personNames';
import { vi, type MessageKey } from '../../i18n/vi';
import { BEAT_VARIANTS, generatedIndex, generatedProfile } from '../../sim/data/regularChain';
import { regularById } from '../../sim/data/regulars';
import { currentLocale, t } from './i18n';
import { personName } from './personName';

/**
 * Regulars' names, dishes and stories in the current locale (#134). The sim
 * keeps ids, indices and numbers (src/sim/data/regularChain.ts,
 * regularMilestones.ts); the texts are the `regulars.*` keys of the catalogue.
 * Vietnamese shows a regular as stored, with the form of address ("Cô Lan");
 * English shows the given name without tone marks ("Lan", "Thanh Hang").
 */

function isKey(key: string): key is MessageKey {
  return Object.hasOwn(vi, key);
}

/** The catalogue text of `key`, or '' for a key the catalogue does not have. */
function text(key: string, params?: Record<string, number | string>): string {
  return isKey(key) ? t(key, params) : '';
}

/** A regular's name; an unknown id shows as itself. */
export function regularName(id: string): string {
  const r = regularById(id);
  if (!r) return id;
  return currentLocale() === 'vi' ? r.name : personName(r.given);
}

/** Dish the regular loves, shown in the book; '' for an unknown id. */
export function regularDish(id: string): string {
  const k = generatedIndex(id);
  if (k >= 0) return text(`regulars.gen.${generatedProfile(k).template}.dish`);
  return text(`regulars.${id}.dish`);
}

/** Workplace phrase of generated regular k: the template's place, then "<street> on Street No. n" in later rounds. */
function generatedPlace(k: number): string {
  const p = generatedProfile(k);
  if (p.round === 0) return text(`regulars.gen.${p.template}.place`);
  return text('regulars.gen.streetRound', { street: text(`regulars.gen.${p.template}.street`), n: p.round + 1 });
}

/** Job and workplace of a season 3+ regular (E-32), unique per regular; '' for the named regulars of seasons 1–2. */
export function regularProfession(id: string): string {
  const k = generatedIndex(id);
  if (k < 0) return '';
  return text('regulars.gen.profession', { job: text(`regulars.gen.${generatedProfile(k).template}.job`), place: generatedPlace(k) });
}

const BEAT_FIRST = ['intro', 'work', 'bring', 'turn'] as const;
const VARIANT = ['a', 'b', 'c'] as const;

/**
 * The story of milestone `milestone` (1–4), two sentences. A generated
 * regular's story is the template's first sentence of the beat, then a beat
 * sentence about the shop (variant (k + beat) % 3). '' for an unknown id or
 * milestone.
 */
export function regularStory(id: string, milestone: number): string {
  if (!Number.isInteger(milestone) || milestone < 1 || milestone > BEAT_FIRST.length) return '';
  const k = generatedIndex(id);
  if (k < 0) return text(`regulars.${id}.story${milestone}`);
  const p = generatedProfile(k);
  const beat = milestone - 1;
  const first = text(`regulars.gen.${p.template}.${BEAT_FIRST[beat]!}`, { N: regularName(id), P: generatedPlace(k) });
  const drink = text(`regulars.gen.drink.${p.favorite}`) || p.favorite;
  const second = text(`regulars.gen.beat${milestone}.${VARIANT[(k + beat) % BEAT_VARIANTS]!}`, {
    F: text(`regulars.gen.form.${p.form}`),
    f: text(`regulars.gen.formLower.${p.form}`),
    D: drink,
  });
  return `${first} ${second}`;
}

/**
 * A review's author as the current locale shows it. Reviews store the
 * Vietnamese name: a staff-pool name ("Lan") or a regular with the form of
 * address ("Chị Thảo"). English leaves out the form and the tone marks. Keep
 * passing the stored name to the avatar hash, so the avatar does not change
 * with the language.
 */
export function reviewAuthorName(author: string): string {
  if (currentLocale() === 'vi') return author;
  const form = Object.values(FORM_WORDS).find((w) => author.startsWith(`${w} `) && author.length > w.length + 1);
  return personName(form ? author.slice(form.length + 1) : author);
}
