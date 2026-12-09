import { formatMessage, type Message, type MessageParams } from '../i18n/format';
import { vi, type MessageKey } from '../i18n/vi';
import { styleById } from './data/styles';

/**
 * Message params that carry data-table ids instead of names (#134), so the
 * UI can show each name in the player's language. The sim fills the
 * Vietnamese names in for the `text` it still stores; the UI fills its own
 * (src/ui/core/names.ts). A list param holds ids joined by ','.
 * A `person` param is not here: it holds a made-up Vietnamese name as stored
 * (staff), and the UI writes it with personName.
 */
export const NAME_PARAMS = {
  /** One menu item id. */
  item: 'menu',
  /** Menu item ids. */
  items: 'menu',
  /** One ingredient id. */
  ingredient: 'ingredient',
  /** Ingredient ids. */
  ingredients: 'ingredient',
  /** An ingredient id, shown as its unit ("g", "quả"). */
  unit: 'unit',
  /** One upgrade id. */
  upgrade: 'upgrade',
  /** The upgrade id needed first. */
  need: 'upgrade',
  /** A shop style id, seasonal colour variants included. */
  style: 'style',
  /** A marketing campaign id. */
  campaign: 'campaign',
  /** A uniform id. */
  uniform: 'uniform',
  /** A staff role. */
  role: 'role',
  /** Staff roles. */
  roles: 'role',
  /** A day event id. */
  event: 'event',
} as const;

export type NameTable = (typeof NAME_PARAMS)[keyof typeof NAME_PARAMS];

const LISTS: ReadonlySet<string> = new Set(['items', 'ingredients', 'roles']);

/** Joins the names of a list param. */
export const NAME_LIST_SEPARATOR = ', ';

/**
 * `params` with each id param replaced by its name from `nameOf`; null when
 * `nameOf` does not know an id (a row gone from the tables since the message
 * was stored), so the caller keeps the stored text.
 */
export function nameParams(params: MessageParams | undefined, nameOf: (table: NameTable, id: string) => string | undefined): MessageParams | null {
  if (!params) return {};
  const out: Record<string, number | string> = {};
  for (const [name, value] of Object.entries(params)) {
    const table = (NAME_PARAMS as Record<string, NameTable | undefined>)[name];
    if (table === undefined || typeof value !== 'string') {
      out[name] = value;
      continue;
    }
    const ids = LISTS.has(name) ? value.split(',').filter(Boolean) : [value];
    const names: string[] = [];
    for (const id of ids) {
      const shown = nameOf(table, id);
      if (shown === undefined) return null;
      names.push(shown);
    }
    out[name] = names.join(NAME_LIST_SEPARATOR);
  }
  return out;
}

/** True when the catalogue has `key`. */
export function isMessageKey(key: string): key is MessageKey {
  return Object.hasOwn(vi, key);
}

/**
 * The Vietnamese catalogue text of `key` (a `data.*` key built from an id),
 * placeholders filled from `params`; undefined when the catalogue has no such
 * key (an id the tables do not know).
 */
export function viText(key: string, params?: MessageParams): string | undefined {
  return isMessageKey(key) ? formatMessage('vi', key, params) : undefined;
}

/** The catalogue key of a table row's name: `data.<table>.<id>.name` (a unit: `.unit`, a role: `data.role.<id>`). */
export function nameKey(table: NameTable, id: string): string {
  if (table === 'unit') return `data.ingredient.${id}.unit`;
  if (table === 'role') return `data.role.${id}`;
  return `data.${table}.${id}.name`;
}

/** The Vietnamese name of a table row, from the vi catalogue; undefined for an unknown id. */
export function viNameOf(table: NameTable, id: string): string | undefined {
  if (table === 'style') {
    const def = styleById(id);
    if (def?.baseId !== undefined && def.cycle !== undefined) {
      const base = viNameOf('style', def.baseId);
      return base === undefined ? undefined : formatMessage('vi', 'data.style.variant', { name: base, n: String(def.cycle + 1) });
    }
  }
  return viText(nameKey(table, id));
}

/** viNameOf, else the id itself: for sim text that must not be empty. */
export function viName(table: NameTable, id: string): string {
  return viNameOf(table, id) ?? id;
}

/** The Vietnamese text of a message whose params may hold ids (NAME_PARAMS). */
export function namedText(m: Message): string {
  return formatMessage('vi', m.key, nameParams(m.params, viNameOf) ?? m.params);
}

/** The catalogue key of a review sentence id (Review.textId, src/sim/reviews.ts). */
export function reviewTextKey(textId: string): string {
  return `data.review.${textId}`;
}

/**
 * The review sentence id whose Vietnamese text is `text` (a review saved
 * before `textId`, #134), or undefined when no sentence matches.
 */
export function reviewTextIdOf(text: string): string | undefined {
  const prefix = 'data.review.';
  for (const [key, line] of Object.entries(vi as Readonly<Record<string, string>>)) {
    if (key.startsWith(prefix) && !key.startsWith(`${prefix}neutral.`) && line === text) return key.slice(prefix.length);
  }
  return undefined;
}
