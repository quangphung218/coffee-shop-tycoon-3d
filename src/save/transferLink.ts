/*
 * `#save=` at start (#176). No imports: main.ts runs it before the game chunk,
 * which holds the reading (transfer.ts decodeTransfer).
 */

/** The fragment key of a save link: `…/#save=<payload>`. */
export const TRANSFER_HASH = '#save=';

/**
 * The payload of a `#save=` link, or null when the address has none. Takes
 * the fragment off the address first, so a reload or a bookmark does not
 * offer the same game again.
 */
export function takeTransfer(loc: Pick<Location, 'hash' | 'pathname' | 'search'>, history: Pick<History, 'replaceState' | 'state'>): string | null {
  if (!loc.hash.startsWith(TRANSFER_HASH)) return null;
  const payload = loc.hash.slice(TRANSFER_HASH.length);
  history.replaceState(history.state, '', loc.pathname + loc.search);
  return payload;
}
