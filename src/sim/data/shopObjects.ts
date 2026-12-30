import type { GameState, NamedGuestId } from '../types';
import { NAMED_GUESTS } from './namedGuests';
import { milestonesReached } from './regularMilestones';

/**
 * Objects that guests gave the shop (#257): one from each named guest and
 * three from the regulars whose stories name them. They stand in the 3D shop
 * and change no number of the game. This file says which ones exist; the
 * scene draws objectsOnShow().
 */

/** Regulars whose story names an object: daisies, a wall clock, a card. */
export type GivingRegularId = 'chi_hoa' | 'bac_hung' | 'co_lan';

/** An object is known by who gave it. */
export type ShopObjectId = NamedGuestId | GivingRegularId;

/** 1 as given; 2 after the second touch (longer vines, new paint, small lights, …; the daisies move to a vase). */
export type ShopObjectStage = 1 | 2;

export interface ShopObject {
  id: ShopObjectId;
  stage: ShopObjectStage;
  /** The player put it away. */
  away: boolean;
}

/** Milestone (1–4) of the Sổ khách quen at which each stage of a regular's object comes. */
const REGULAR_STAGES: Record<GivingRegularId, readonly number[]> = { chi_hoa: [1, 3], bac_hung: [3], co_lan: [3] };

/** Every object the shop was given, put away or not, always in the same order. */
export function shopObjects(state: Pick<GameState, 'namedGuests' | 'regulars'>): ShopObject[] {
  const out: ShopObject[] = [];
  for (const { id } of NAMED_GUESTS) {
    const seen = state.namedGuests?.[id];
    if (seen?.gift) out.push({ id, stage: seen.gift, away: seen.away === true });
  }
  for (const id of Object.keys(REGULAR_STAGES) as GivingRegularId[]) {
    const seen = state.regulars?.[id];
    if (!seen) continue;
    const reached = milestonesReached(id, seen.visits, seen.keptMilestones);
    const stage = REGULAR_STAGES[id].filter((m) => reached >= m).length;
    if (stage > 0) out.push({ id, stage: stage as ShopObjectStage, away: seen.away === true });
  }
  return out;
}

/** The objects that stand in the shop now. */
export function objectsOnShow(state: Pick<GameState, 'namedGuests' | 'regulars'>): ShopObject[] {
  return shopObjects(state).filter((o) => !o.away);
}
