import { CLOSING_MINUTE, isPeakMinute } from './clock';
import { crewSpeedMult } from './crew';
import { PEAK_MULT, addOnChance, arrivalRate, orderWeight } from './customers';
import { getMenuItem } from './data/menu';
import { PERSONAS, PERSONA_IDS, personaWeights } from './data/personas';
import { staffOnFloor } from './dayEvents';
import { itemDemandMult } from './menuPrice';
import { TASK_MINUTES, brewMinutes } from './orders';
import { staffSpeedMult } from './policies';
import { growthSpeedMult } from './staffGrowth';
import { DAY_START_MINUTE } from './state';
import { playerSpeedMult } from './street';
import type { GameState, MenuItemId } from './types';

/**
 * Demand of a day with staff while no finished day tells what guests order (#195): the
 * guests the arrival model sends, capped by what the player and the staff
 * hired so far can serve. Other modules' constants are read inside functions:
 * src/sim has import cycles.
 */

const HOUR = 60;

/** Start minute of every open hour with its share of arrivals: 1 off peak, PEAK_MULT in one (peak windows start and end on the hour). */
export function openHours(): { minute: number; weight: number }[] {
  const out: { minute: number; weight: number }[] = [];
  for (let minute = DAY_START_MINUTE; minute < CLOSING_MINUTE; minute += HOUR) {
    out.push({ minute, weight: isPeakMinute(minute) ? PEAK_MULT : 1 });
  }
  return out;
}

/** Guests a whole open day brings at today's rating, event, prices, campaigns and staff. */
export function expectedArrivals(state: GameState): number {
  return openHours().reduce((s, h) => s + h.weight, 0) * HOUR * arrivalRate(state, false);
}

/** Servings of each enabled item per guest: one order as pickOrder draws it, plus the food maybeAddOn adds. */
export function servingsPerGuest(state: GameState): Partial<Record<MenuItemId, number>> {
  const enabled = state.menu.filter((m) => m.enabled).map((m) => m.id);
  const base = new Map(enabled.map((id) => [id, orderWeight(state, id)]));
  const personas = PERSONA_IDS.map(() => 0);
  let guests = 0;
  for (const { minute, weight } of openHours()) {
    const weights = personaWeights(minute, state.weather);
    const total = weights.reduce((s, w) => s + w, 0);
    weights.forEach((w, i) => (personas[i]! += (weight * w) / total));
    guests += weight;
  }
  const out: Partial<Record<MenuItemId, number>> = {};
  PERSONA_IDS.forEach((id, i) => {
    const persona = PERSONAS[id];
    const wants = enabled.map((item) => base.get(item)! * (persona.itemWeights[item] ?? 1));
    const total = wants.reduce((s, w) => s + w, 0);
    if (total <= 0) return;
    const share = personas[i]! / guests;
    enabled.forEach((item, k) => {
      const order = (share * wants[k]!) / total;
      out[item] = (out[item] ?? 0) + order;
      const foods = enabled.filter((f) => f !== item && getMenuItem(f).category === 'food');
      const pull = foods.reduce((s, f) => s + itemDemandMult(state, f), 0);
      if (pull <= 0) return;
      for (const f of foods) out[f] = (out[f] ?? 0) + (order * addOnChance(state, persona, foods) * itemDemandMult(state, f)) / pull;
    });
  });
  return out;
}

/**
 * Guests the shop can serve in an open day, at most. The player (speed 1, more
 * with the 'hands' way to sell, #268) and
 * the baristas take and make every order, and carry it too unless a server is
 * on the floor. Collecting and cleaning can wait for a quiet hour, so they
 * take nothing off.
 */
export function serviceCapacity(state: GameState, perGuest = servingsPerGuest(state)): number {
  const floor = staffOnFloor(state);
  let minutes = TASK_MINUTES.take_order + (floor.some((m) => m.role === 'server') ? 0 : TASK_MINUTES.serve);
  for (const [id, n] of Object.entries(perGuest) as [MenuItemId, number][]) minutes += n * brewMinutes(state, id);
  const hands = floor
    .filter((m) => m.role === 'barista')
    .reduce((s, m) => s + m.speed * staffSpeedMult(state) * growthSpeedMult(state, m, 'brew') * crewSpeedMult(state, m), playerSpeedMult(state));
  return ((CLOSING_MINUTE - DAY_START_MINUTE) * hands) / minutes;
}

/** Servings of each enabled item to plan a day for, with the staff hired so far. */
export function modelDemand(state: GameState): Partial<Record<MenuItemId, number>> {
  const perGuest = servingsPerGuest(state);
  const guests = Math.min(expectedArrivals(state), serviceCapacity(state, perGuest));
  const out: Partial<Record<MenuItemId, number>> = {};
  for (const [id, n] of Object.entries(perGuest) as [MenuItemId, number][]) out[id] = n * guests;
  return out;
}
