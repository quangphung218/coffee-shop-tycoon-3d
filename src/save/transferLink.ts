/*
 * `#save=` at start (#176). No imports: main.ts runs it before the game chunk,
 * which holds the reading (transfer.ts decodeTransfer).
 */

/** The fragment key of a save link: `…/#save=<payload>`. */
export const TRANSFER_HASH = '#save=';

/** The payload of a `#save=` address, or null when the address has none. */
export function readTransfer(loc: Pick<Location, 'hash'>): string | null {
  return loc.hash.startsWith(TRANSFER_HASH) ? loc.hash.slice(TRANSFER_HASH.length) : null;
}

/**
 * Takes a `#save=` fragment off the address once Tải game holds the save, so
 * a reload or a bookmark does not offer the same game again. Until then a
 * reload (the game chunk failed to load) still has it. Any other fragment stays.
 */
export function clearTransfer(loc: Pick<Location, 'hash' | 'pathname' | 'search'>, history: Pick<History, 'replaceState' | 'state'>): void {
  if (readTransfer(loc) === null) return;
  history.replaceState(history.state, '', loc.pathname + loc.search);
}

/** Puts a payload back on the address, so the page still has it after a reload (#193: a newer build is about to load). */
export function keepTransfer(loc: Pick<Location, 'pathname' | 'search'>, history: Pick<History, 'replaceState' | 'state'>, payload: string): void {
  history.replaceState(history.state, '', loc.pathname + loc.search + TRANSFER_HASH + payload);
}

/** The link that opens this game on a `#save=` payload: same page, no query, no other fragment. */
export function transferUrl(loc: Pick<Location, 'origin' | 'pathname'>, payload: string): string {
  return `${loc.origin}${loc.pathname}${TRANSFER_HASH}${payload}`;
}
