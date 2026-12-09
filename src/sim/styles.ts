import { isSandbox, ticketPrice } from './custom';
import { nextStyleSaleWeek, styleOnSale } from './data/seasons';
import { STYLE_SLOTS, defaultStyle, styleById, type StyleDef } from './data/styles';
import { weekIndex } from './progression';
import { ensureRetention } from './retention';
import { msg, notify, reasonText, type Message } from './notify';
import type { GameState, ShopStyles, StyleSlot } from './types';

/**
 * Shop styles (E-17): a look per slot bought once with money and Tem. Nothing
 * here touches the rating, customers, day stats or week score; buying only
 * takes the money and Tem, and is refused rather than going into debt.
 */

/** The save's style state, created empty (all defaults) for an older save. */
export function ensureStyles(state: GameState): ShopStyles {
  state.styles ??= { chosen: {}, owned: [], unlocked: [] };
  return state.styles;
}

/** The style a slot wears; saves without one, or with an id this build does not know, wear the default. */
export function styleOf(state: Pick<GameState, 'styles'>, slot: StyleSlot): StyleDef {
  const style = styleById(state.styles?.chosen[slot] ?? '');
  return style && style.slot === slot ? style : defaultStyle(slot);
}

/** The style worn on every slot. */
export function chosenStyles(state: Pick<GameState, 'styles'>): Record<StyleSlot, StyleDef> {
  return Object.fromEntries(STYLE_SLOTS.map((slot) => [slot, styleOf(state, slot)])) as Record<StyleSlot, StyleDef>;
}

/** True for a default or a bought style. */
export function ownsStyle(state: Pick<GameState, 'styles'>, id: string): boolean {
  const style = styleById(id);
  if (!style) return false;
  return style.price === 0 && style.tickets === 0 ? true : (state.styles?.owned.includes(id) ?? false);
}

/** Tem a style costs in this game: its own price, none in Chơi tự do (#136). */
export function styleTickets(state: Pick<GameState, 'mode'>, style: { tickets: number }): number {
  return ticketPrice(state, style.tickets);
}

/** False only for a challenge-gated style no completed challenge unlocked yet; Chơi tự do, which has no challenge, opens them all (#136). */
export function isStyleUnlocked(state: Pick<GameState, 'styles' | 'mode'>, id: string): boolean {
  const style = styleById(id);
  if (!style) return false;
  return !style.challenge || isSandbox(state) || (state.styles?.unlocked.includes(id) ?? false);
}

/** Why the style cannot be bought now, or null when it can. */
export function styleBlockedMessage(state: GameState, id: string): Message | null {
  const style = styleById(id);
  if (!style) return msg('style.unknown');
  if (ownsStyle(state, id)) return msg('style.owned', { name: style.name });
  if (!isStyleUnlocked(state, id)) return msg('style.locked', { name: style.name });
  if (!styleOnSale(style, weekIndex(state))) return msg('style.notOnSale', { name: style.name, week: nextStyleSaleWeek(style, weekIndex(state)) });
  if (state.money < style.price) return msg('buy.noMoney', { name: style.name });
  const tickets = state.retention?.tickets ?? 0;
  const need = styleTickets(state, style);
  if (tickets < need) return msg('tickets.short', { n: need - tickets });
  return null;
}

/** styleBlockedMessage as Vietnamese text. */
export function styleBlockedReason(state: GameState, id: string): string | null {
  return reasonText(styleBlockedMessage(state, id));
}

/** True when buyStyle would succeed now. */
export function canAffordStyle(state: GameState, id: string): boolean {
  return styleBlockedMessage(state, id) === null;
}

function refuse(state: GameState, reason: Message): false {
  notify(state, 'error', reason);
  return false;
}

/** Wears a style already owned on its slot; refused for unknown or unowned styles. */
export function selectStyle(state: GameState, id: string): boolean {
  const style = styleById(id);
  if (!style) return refuse(state, msg('style.unknown'));
  if (!ownsStyle(state, id)) return refuse(state, msg('style.notOwned', { name: style.name }));
  if (styleOf(state, style.slot).id === id) return true;
  ensureStyles(state).chosen[style.slot] = id;
  state.events.push({ type: 'style_changed', slot: style.slot, styleId: id });
  return true;
}

/** Pays a style's money and Tem once, owns it and wears it. Not counted in the day's stats. */
export function buyStyle(state: GameState, id: string): boolean {
  const reason = styleBlockedMessage(state, id);
  if (reason) return refuse(state, reason);
  const style = styleById(id)!;
  const tickets = styleTickets(state, style);
  if (tickets > 0) ensureRetention(state).tickets -= tickets;
  state.money -= style.price;
  ensureStyles(state).owned.push(id);
  state.events.push({ type: 'style_bought', styleId: id, slot: style.slot, money: style.price, tickets });
  return selectStyle(state, id);
}

/** Unlocks a challenge-gated style (from a completed challenge's reward); unknown or already open ids do nothing. */
export function unlockStyle(state: GameState, id: string): void {
  const style = styleById(id);
  if (!style?.challenge || isStyleUnlocked(state, id)) return;
  ensureStyles(state).unlocked.push(id);
  state.events.push({ type: 'style_unlocked', styleId: id, slot: style.slot });
}
