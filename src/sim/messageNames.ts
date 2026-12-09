import { formatMessage, type Message, type MessageParams } from '../i18n/format';
import { INGREDIENTS } from './data/ingredients';
import { MENU } from './data/menu';
import { UPGRADES } from './data/upgrades';

/**
 * Message params that carry data-table ids instead of names (#134), so the
 * UI can show each name in the player's language. The sim fills the
 * Vietnamese names in for the `text` it still stores; the UI fills its own
 * (src/ui/core/names.ts). A list param holds ids joined by ','.
 */
export const NAME_PARAMS = {
  /** One menu item id. */
  item: 'menu',
  /** Menu item ids. */
  items: 'menu',
  /** Ingredient ids. */
  ingredients: 'ingredient',
  /** One upgrade id. */
  upgrade: 'upgrade',
} as const;

export type NameTable = (typeof NAME_PARAMS)[keyof typeof NAME_PARAMS];

const LISTS: ReadonlySet<string> = new Set(['items', 'ingredients']);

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

/** The Vietnamese name of a table row, from the table itself; undefined for an unknown id. */
export function viNameOf(table: NameTable, id: string): string | undefined {
  const rows: readonly { id: string; name: string }[] = table === 'menu' ? MENU : table === 'ingredient' ? INGREDIENTS : UPGRADES;
  return rows.find((r) => r.id === id)?.name;
}

/** The Vietnamese text of a message whose params may hold ids (NAME_PARAMS). */
export function namedText(m: Message): string {
  return formatMessage('vi', m.key, nameParams(m.params, viNameOf) ?? m.params);
}
