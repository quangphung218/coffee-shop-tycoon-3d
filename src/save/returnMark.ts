import { isLineSlot, isObject, type LineSlot } from './slots';
import type { StorageLike } from './storage';

/*
 * The way back after a reload for an update (#265). The old page leaves a
 * mark once its save is written; the new page takes it and opens that save
 * without the menu. It works one time: taking it removes it.
 */

/** In sessionStorage: this tab only, gone with it. */
export const RETURN_KEY = 'cst3d:return';

export interface ReturnMark {
  /** The autosave the game was written to. */
  slot: LineSlot;
  /** Version of the page that left the mark. */
  from: string;
  /** The save is of a day that is over: the new page goes on with the next one. */
  next?: boolean;
  /** The player was in Tạm dừng, or in Cài đặt over it: the new page opens the save there. */
  paused?: boolean;
  /** Panel to open on that next day: the player left the report by a link to it. */
  panel?: string;
  /** The shop's name and the height of the card (px) of that night: index.html paints the same street with them. */
  name?: string;
  card?: number;
}

type Session = Pick<StorageLike, 'getItem' | 'setItem' | 'removeItem'>;

/** sessionStorage, or null where the page may not use it. */
export function sessionStore(): Session | null {
  try {
    return (globalThis as { sessionStorage?: Session }).sessionStorage ?? null;
  } catch {
    return null;
  }
}

/** Without room for the mark the new page opens its menu. */
export function leaveMark(mark: ReturnMark, session: Session | null = sessionStore()): void {
  try {
    session?.setItem(RETURN_KEY, JSON.stringify(mark));
  } catch {
    // The save is written: "Tiếp tục" opens it.
  }
}

/** Reads the mark and removes it; null when there is none, it is broken, or it cannot be removed. */
export function takeMark(session: Session | null = sessionStore()): ReturnMark | null {
  try {
    const text = session?.getItem(RETURN_KEY) ?? null;
    if (text === null) return null;
    session!.removeItem(RETURN_KEY);
    const mark: unknown = JSON.parse(text);
    if (!isObject(mark) || typeof mark.slot !== 'string' || !isLineSlot(mark.slot) || typeof mark.from !== 'string') return null;
    return { slot: mark.slot, from: mark.from, ...(mark.next === true ? { next: true } : {}), ...(mark.paused === true ? { paused: true } : {}), ...(typeof mark.panel === 'string' ? { panel: mark.panel } : {}), ...(typeof mark.name === 'string' ? { name: mark.name } : {}), ...(typeof mark.card === 'number' ? { card: mark.card } : {}) };
  } catch {
    return null;
  }
}

/** In sessionStorage: the shop name typed on the menu or Ván mới when the page reloaded itself. */
export const DRAFT_KEY = 'cst3d:draft';

export function leaveDraft(name: string, session: Session | null = sessionStore()): void {
  try {
    session?.setItem(DRAFT_KEY, name);
  } catch {
    // No room: the field starts with the default name.
  }
}

/** Reads that name and removes it; null when there is none. */
export function takeDraft(session: Session | null = sessionStore()): string | null {
  try {
    const name = session?.getItem(DRAFT_KEY) ?? null;
    session?.removeItem(DRAFT_KEY);
    return name;
  } catch {
    return null;
  }
}
