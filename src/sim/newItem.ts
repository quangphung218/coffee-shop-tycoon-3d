import { isSandbox } from './custom';
import { dayUnlockDay, weekUnlockDay } from './data/week';
import { restockShort } from './inventory';
import { isUnlocked, weekDay, weekIndex } from './progression';
import type { GameState, MenuItemId } from './types';
import { menuBlockedMessage } from './upgrades';

/** The menu item the week-1 calendar opens this morning; null on day 1 (the starter menu), from week 2 and in Chơi tự do, where all is open. */
export function newItemToday(state: GameState): MenuItemId | null {
  if (!state.week || weekIndex(state) !== 1 || isSandbox(state)) return null;
  const day = weekDay(state);
  return day > 1 ? (weekUnlockDay(day)?.unlocks.menu[0] ?? null) : null;
}

/**
 * The new item "Bán thử" offers now (#214): today's, while preparing, still
 * off and not answered yet. Null too when the item needs a tool the shop does
 * not have, as set_menu_item would refuse it, and when the money does not
 * cover the whole restock suggestion with the item on: the tap would lock
 * "Nhập gợi ý", or leave it buying a cut list.
 */
export function newItemOffer(state: GameState): MenuItemId | null {
  const id = newItemToday(state);
  if (!id || state.phase !== 'preparation' || state.newItemsAnswered?.includes(id)) return null;
  if (state.menu.find((m) => m.id === id)?.enabled !== false) return null;
  if (!isUnlocked(state, 'menu', id) || menuBlockedMessage(state, id) !== null) return null;
  const withItem: GameState = { ...state, menu: state.menu.map((m) => (m.id === id ? { ...m, enabled: true } : m)) };
  return restockShort(withItem) === 0 ? id : null;
}

/**
 * Remembers that the player answered the offer for `id`, so it does not come
 * back: they turned the item on or off (Bán thử or Menu), or opened the shop
 * with the offer showing. Items the week-1 calendar never offers are not kept.
 */
export function answerNewItem(state: GameState, id: MenuItemId): void {
  const day = dayUnlockDay('menu', id);
  if (!state.week || weekIndex(state) !== 1 || isSandbox(state) || day === 1 || day === Infinity) return;
  if (!state.newItemsAnswered?.includes(id)) state.newItemsAnswered = [...(state.newItemsAnswered ?? []), id];
}
