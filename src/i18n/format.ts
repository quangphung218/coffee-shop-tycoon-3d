import { formatClock, formatMoney } from '../ui/core/format';
import { vi, type MessageKey } from './vi';

/**
 * Fills catalogue strings (#134). Pure: no DOM and no state, so the sim can
 * call it for the Vietnamese `text` it still writes into notify events.
 */

export type Locale = 'vi' | 'en';

export const LOCALES: readonly Locale[] = ['vi', 'en'];

export type MessageParams = Readonly<Record<string, number | string>>;

type Trim<S extends string> = S extends ` ${infer T}` ? Trim<T> : S extends `${infer T} ` ? Trim<T> : S;
/** `name`, `name:money`, `name, plural, …` → 'name'. */
type NameOf<Inner extends string> = Inner extends `${infer N},${string}` ? Trim<N> : Inner extends `${infer N}:${string}` ? Trim<N> : Trim<Inner>;
/** A plural branch's text (`# days`) is not a name. */
type ValidName<N extends string> = N extends '' | `${string}${' ' | '#' | '{'}${string}` ? never : N;

/**
 * Placeholder names of a catalogue string, as a type:
 * 'Giá {item} từ {min:money}' → 'item' | 'min'. Like placeholders(), at the
 * type level. A placeholder nested in a plural branch is not seen: the
 * Vietnamese strings (the source of the names) use no plural today.
 */
export type PlaceholderNames<S extends string> = S extends `${string}{${infer Inner}}${infer Rest}` ? ValidName<NameOf<Inner>> | PlaceholderNames<Rest> : never;

/**
 * The params `key` takes: exactly the placeholders of its Vietnamese string
 * (#152 review 🟠1). A misspelt or missing name is a type error at msg().
 */
export type ParamsOf<K extends MessageKey> = { readonly [P in PlaceholderNames<(typeof vi)[K]>]: number | string };

/** msg()'s rest argument: none for a string with no placeholder, else its ParamsOf. */
export type ParamsArg<K extends MessageKey> = [PlaceholderNames<(typeof vi)[K]>] extends [never] ? [] : [params: ParamsOf<K>];

/** A catalogue key and its values; what the sim sends instead of prose. */
export interface Message {
  key: MessageKey;
  params?: MessageParams;
}

type Catalogue = Readonly<Record<MessageKey, string>>;

const catalogues: { vi: Catalogue } & Partial<Record<Locale, Catalogue>> = { vi };

/** The catalogues in memory: `vi` always, `en` once loadLocale('en') is done (#191). */
export const CATALOGUES: Readonly<typeof catalogues> = catalogues;

export function localeReady(locale: Locale): boolean {
  return catalogues[locale] !== undefined;
}

let loadingEn: Promise<void> | null = null;

/**
 * Loads the catalogue of `locale` when it is not in memory yet. English is its
 * own chunk (#191), so a Vietnamese player never downloads it. Rejects when the
 * chunk does not arrive; the next call asks for it again.
 */
export function loadLocale(locale: Locale): Promise<void> {
  if (localeReady(locale)) return Promise.resolve();
  loadingEn ??= import('./en')
    .then((m) => {
      catalogues.en = m.en;
    })
    .finally(() => {
      loadingEn = null;
    });
  return loadingEn;
}

const INTL_TAG: Record<Locale, string> = { vi: 'vi-VN', en: 'en-US' };

// One formatter per locale: building Intl objects costs more than using them,
// and panel selectors format reasons on every update.
const numberFormats = new Map<Locale, Intl.NumberFormat>();
const groupedFormats = new Map<Locale, Intl.NumberFormat>();
const pluralRules = new Map<Locale, Intl.PluralRules>();

function numberFormat(locale: Locale): Intl.NumberFormat {
  let f = numberFormats.get(locale);
  if (!f) numberFormats.set(locale, (f = new Intl.NumberFormat(INTL_TAG[locale], { useGrouping: false, maximumFractionDigits: 2 })));
  return f;
}

function groupedFormat(locale: Locale): Intl.NumberFormat {
  let f = groupedFormats.get(locale);
  if (!f) groupedFormats.set(locale, (f = new Intl.NumberFormat(INTL_TAG[locale], { maximumFractionDigits: 0 })));
  return f;
}

function pluralRule(locale: Locale): Intl.PluralRules {
  let r = pluralRules.get(locale);
  if (!r) pluralRules.set(locale, (r = new Intl.PluralRules(INTL_TAG[locale])));
  return r;
}

/**
 * A plain number: no grouping, the locale's decimal mark ("0,3" in vi, "0.3" in en).
 * A whole one needs no Intl: the first NumberFormat takes about 8 ms on a
 * phone, and the Main Menu has whole numbers only (#277).
 */
export function formatNumber(locale: Locale, n: number): string {
  if (Number.isSafeInteger(n)) return String(n);
  return numberFormat(locale).format(n);
}

/** Đồng in the locale: "25.000đ" (formatMoney) in vi, "25,000 ₫" in en; "−" for a debt. */
export function formatLocaleMoney(locale: Locale, dong: number): string {
  if (locale === 'vi') return formatMoney(dong);
  return `${dong < 0 ? '−' : ''}${groupedFormat(locale).format(Math.abs(Math.round(dong)))} ₫`;
}

function formatValue(locale: Locale, value: number | string, spec: string): string {
  if (typeof value === 'string') return value;
  if (spec === 'money') return formatLocaleMoney(locale, value);
  if (spec === 'clock') return formatClock(value);
  return formatNumber(locale, value);
}

/** Index of the `}` closing the `{` at `open`, or -1. */
function closing(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}' && --depth === 0) return i;
  }
  return -1;
}

/** `one {# day} other {# days}` → { one: '# day', other: '# days' }. */
function pluralBranches(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  while (i < body.length) {
    const open = body.indexOf('{', i);
    if (open < 0) break;
    const end = closing(body, open);
    if (end < 0) break;
    out[body.slice(i, open).trim()] = body.slice(open + 1, end);
    i = end + 1;
  }
  return out;
}

function fill(locale: Locale, template: string, params: MessageParams): string {
  let out = '';
  let i = 0;
  while (i < template.length) {
    const open = template.indexOf('{', i);
    if (open < 0) break;
    const end = closing(template, open);
    if (end < 0) break;
    out += template.slice(i, open);
    const inner = template.slice(open + 1, end);
    const plural = /^\s*(\w+)\s*,\s*plural\s*,(.*)$/s.exec(inner);
    if (plural) {
      const value = params[plural[1]!];
      const n = typeof value === 'number' ? value : Number(value);
      const branches = pluralBranches(plural[2]!);
      const branch = branches[`=${n}`] ?? branches[pluralRule(locale).select(n)] ?? branches.other ?? '';
      // '#' before filling, so a '#' inside a filled name stays as it is.
      out += fill(locale, branch.replace(/#/g, formatNumber(locale, n)), params);
    } else {
      const [name = '', spec = ''] = inner.split(':').map((p) => p.trim());
      const value = params[name];
      out += value === undefined ? template.slice(open, end + 1) : formatValue(locale, value, spec);
    }
    i = end + 1;
  }
  return out + template.slice(i);
}

/**
 * The catalogue string of `key` in `locale`, its placeholders filled from
 * `params`. All Vietnamese, numbers too, while the catalogue of `locale` is not loaded.
 */
export function formatMessage(locale: Locale, key: MessageKey, params: MessageParams = {}): string {
  const catalogue = catalogues[locale];
  return catalogue ? fill(locale, catalogue[key], params) : fill('vi', vi[key], params);
}

/**
 * Placeholder names of a catalogue string, plural branches included, sorted:
 * 'Giá {item} từ {min:money}' → ['item', 'min'].
 */
export function placeholders(template: string): string[] {
  const names = new Set<string>();
  let i = 0;
  while (i < template.length) {
    const open = template.indexOf('{', i);
    if (open < 0) break;
    const end = closing(template, open);
    if (end < 0) break;
    const inner = template.slice(open + 1, end);
    const plural = /^\s*(\w+)\s*,\s*plural\s*,(.*)$/s.exec(inner);
    if (plural) {
      names.add(plural[1]!);
      for (const b of Object.values(pluralBranches(plural[2]!))) for (const n of placeholders(b)) names.add(n);
    } else names.add(inner.split(':')[0]!.trim());
    i = end + 1;
  }
  return [...names].sort();
}

/**
 * Vietnamese text without its tone marks: "Tuấn" → "Tuan", "Đức" → "Duc".
 * How the English UI writes the Vietnamese proper names the game makes up
 * (staff, regulars, review authors), so an en screen shows no Vietnamese
 * letter; the player's own shop name is shown as typed.
 */
export function latinize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').normalize('NFC');
}
