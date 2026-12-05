import { LEGACY_AUTO, MANUAL_SLOTS, isLineSlot, isObject, lineSlot, lineSlots, saveKey, type LineSlot, type SaveSlot } from './slots';
import type { StorageLike } from './storage';

/*
 * Lines and their autosaves (#120), without the game code so the menu shell
 * can run migrateLayout before the game chunk arrives.
 *
 * Every write into a `cst3d:save:*` key goes through one of five functions,
 * which tests/save/save-writes.test.ts holds to: saveGame and deleteSave
 * (save.ts), retire, copyBytes and dropMigrated (here).
 */

/** Random id for a run, a line of it, or a play-log run; never tied to the player. */
export function newRunId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** The autosave a line was opened from (Tiếp tục, a Tự lưu entry of Tải game), with its bytes at that moment. */
export interface LineParent {
  slot: LineSlot | typeof LEGACY_AUTO;
  text: string;
}

/** What retire did: dropped the parent, left it (changed since, or not an autosave), or storage threw. */
export type RetireResult = 'removed' | 'kept' | 'failed';

/**
 * Drops the autosave a line was opened from, called only once the line has
 * written a later moment of its own: its game then lives on in that line.
 * Only a line slot or the older builds' autosave, never Ô 1–3; and only while
 * it still holds the bytes the line opened, so a moment another tab wrote
 * there since is kept. The compare and the delete run in one task; a tab of
 * that line still open writes its key again at its next save.
 */
export function retire(storage: StorageLike, parent: LineParent): RetireResult {
  if (!isLineSlot(parent.slot) && parent.slot !== LEGACY_AUTO) return 'kept';
  try {
    if (storage.getItem(saveKey(parent.slot)) !== parent.text) return 'kept';
    storage.removeItem(saveKey(parent.slot));
    return 'removed';
  } catch {
    return 'failed';
  }
}

/** Writes `text` into `slot` as is; true only when reading it back gives the same bytes. Throws when storage does. */
function copyBytes(storage: StorageLike, slot: LineSlot, text: string): boolean {
  storage.setItem(saveKey(slot), text);
  return storage.getItem(saveKey(slot)) === text;
}

/** Removes a slot migrateLayout copied, only while it still holds the bytes copied (an older tab may have written it since). Throws when storage does. */
function dropMigrated(storage: StorageLike, from: SaveSlot, text: string): void {
  if (storage.getItem(saveKey(from)) === text) storage.removeItem(saveKey(from));
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** A line slot no key uses yet. */
function freshLine(storage: StorageLike): LineSlot {
  for (let i = 0; i < 8; i++) {
    const slot = lineSlot(newRunId());
    if (storage.getItem(saveKey(slot)) === null) return slot;
  }
  throw new Error('No free line id');
}

/**
 * Moves one save of the older layout to a line slot: the shared autosave, or a
 * rescue copy (#112) in Ô 1–3. A line that already holds the same bytes (a
 * move stopped between copy and delete) takes it; otherwise the save's own
 * line id while that key is free, else a new id. Copied byte for byte, data
 * that does not load too, and the source is removed only once the copy reads
 * back the same. Throws when storage does; the source then stays.
 */
function moveToLine(storage: StorageLike, from: SaveSlot): void {
  const text = storage.getItem(saveKey(from));
  if (text === null) return;
  const file = parse(text);
  if (from !== LEGACY_AUTO && !(isObject(file) && file.rescue === true)) return;
  let target = lineSlots(storage).find((slot) => storage.getItem(saveKey(slot)) === text);
  if (target === undefined) {
    const state = isObject(file) && isObject(file.state) ? file.state : null;
    const own = state && typeof state.branchId === 'string' && state.branchId !== '' ? lineSlot(state.branchId) : null;
    target = own !== null && storage.getItem(saveKey(own)) === null ? own : freshLine(storage);
    if (!copyBytes(storage, target, text)) return;
  }
  dropMigrated(storage, from, text);
}

/**
 * Brings storage from the older layout (one shared autosave, rescue copies in
 * Ô 1–3) to one autosave per line. Runs as the page opens, before the menu
 * reads any slot; running it again changes nothing. A tab of an older build
 * still open may write the shared autosave or a rescue copy again: the next
 * page open moves that too.
 */
export function migrateLayout(storage: StorageLike): void {
  for (const from of [LEGACY_AUTO, ...MANUAL_SLOTS] as const) {
    try {
      moveToLine(storage, from);
    } catch {
      // Storage threw: the source stays where it is, listed in Tải game, and the next page open tries again.
    }
  }
}
