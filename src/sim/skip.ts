import { isOpen } from './clock';
import { staffOnFloor } from './dayEvents';
import { step } from './index';
import { messageText, msg, type Message } from './notify';
import type { GameState, StaffRole } from './types';

/**
 * "Tua đến lúc đóng cửa" (#132): runs the rest of the open day at once while
 * the staff handle the floor. A skip is plain step() calls, so it gives the
 * same day as playing it at any speed with no player action.
 */

/** Roles that serve the floor; a skip needs someone on each. The marketer only brings guests, so it is not required. */
export const SKIP_ROLES: readonly StaffRole[] = ['barista', 'server', 'cleaner'];

/** Game minutes per step() call while skipping: small, so a frame can stop between calls when its time is up. */
export const SKIP_CHUNK_MINUTES = 4;

/** Why the day cannot be skipped now, or null when it can. */
export function skipBlockedMessage(state: GameState): Message | null {
  if (!isOpen(state)) return msg('skip.notOpen');
  // The festival stall worker (#133) is out of the shop: their role is not covered.
  const missing = SKIP_ROLES.filter((role) => !staffOnFloor(state).some((m) => m.role === role));
  if (missing.length > 0) return msg('skip.missingRoles', { roles: missing.join(',') });
  if (state.playerTasks.length > 0) return msg('skip.playerBusy');
  return null;
}

/** skipBlockedMessage as Vietnamese text, for old readers; the UI shows the message with localMessage. */
export function skipBlockedReason(state: GameState): string | null {
  const m = skipBlockedMessage(state);
  return m ? messageText(m) : null;
}

/**
 * One frame of a skip: steps the day in SKIP_CHUNK_MINUTES chunks until the
 * shop closes (report phase) or `budgetMs` of `now()` has passed, so a frame
 * stays short on a slow phone. Nothing runs while paused. Returns true once
 * the day is over.
 */
export function skipFrame(state: GameState, now: () => number, budgetMs: number): boolean {
  const start = now();
  while (isOpen(state) && !state.paused) {
    step(state, SKIP_CHUNK_MINUTES);
    if (now() - start >= budgetMs) break;
  }
  return !isOpen(state);
}
