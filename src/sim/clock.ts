import { isSandbox } from './custom';
import { challengeSize, rollWeekChallenge } from './challenges';
import { rollWeather } from './customers';
import { weekUnlockDay } from './data/week';
import { crewOnFloor } from './dayEvents';
import { recordRevenue } from './economy';
import { campaignMultiplier } from './marketing';
import { clearPolicies, expireHighPrice, expireHighWage } from './policies';
import { refreshStreetGoal } from './streetWeek';
import { rollMissions, weekDay, weekIndex } from './progression';
import { closeDay } from './report';
import { DAY_START_MINUTE, createDayStats } from './state';
import { grantUpgradeLevel, upgradeLevel } from './upgrades';
import { msg, notify } from './notify';
import type { GameState, Phase, WeekState } from './types';
import { nextWeekGoal, rollWeekPlan, todayPlan } from './week';

/** Finished days kept in `state.history`; older weeks are summed up in `state.week.archive`. */
export const HISTORY_DAYS = 28;

/** Peak windows [start, end) in game minutes: 11:00–13:00 and 17:00–19:00. */
export const PEAK_WINDOWS: readonly (readonly [number, number])[] = [
  [11 * 60, 13 * 60],
  [17 * 60, 19 * 60],
];
/** 20:00: no new customers from here on. */
export const CLOSING_MINUTE = 20 * 60;

export function isPeakMinute(minute: number): boolean {
  return PEAK_WINDOWS.some(([start, end]) => minute >= start && minute < end);
}

/** Phase for an open shop at the given minute. */
export function openPhaseAt(minute: number): Phase {
  if (minute >= CLOSING_MINUTE) return 'closing';
  return isPeakMinute(minute) ? 'peak' : 'opening';
}

export function isOpen(state: GameState): boolean {
  return state.phase === 'opening' || state.phase === 'peak' || state.phase === 'closing';
}

function setPhase(state: GameState, phase: Phase): void {
  if (state.phase === phase) return;
  state.phase = phase;
  state.events.push({ type: 'phase', phase });
}

/** Leaves preparation and opens the doors at 07:00. Returns false outside preparation. */
export function openShop(state: GameState): boolean {
  if (state.phase !== 'preparation') return false;
  state.minute = DAY_START_MINUTE;
  state.tickAccumulator = 0;
  state.today.crew = crewOnFloor(state);
  state.today.campaignMult = campaignMultiplier(state);
  refreshStreetGoal(state);
  setPhase(state, openPhaseAt(state.minute));
  notify(state, 'info', msg('shop.opened'));
  return true;
}

/** Advances the clock by one game minute and updates the open phase. Every hour the week's goal looks at the crew (#268). */
export function advanceClock(state: GameState): void {
  state.minute += 1;
  setPhase(state, openPhaseAt(state.minute));
  if (state.minute % 60 === 0) refreshStreetGoal(state);
}

/** End-of-day cleanup once the last customer is gone: pocket table cash and clear tables. */
export function closeUp(state: GameState): void {
  for (const table of state.tables) {
    if (table.cash > 0) {
      state.money += table.cash;
      recordRevenue(state, table.cash);
      state.events.push({ type: 'cash', amount: table.cash, pos: { ...table.pos } });
      table.cash = 0;
    }
    if (table.trash > 0) {
      table.trash = 0;
      state.events.push({ type: 'cleaned', tableId: table.id });
    }
    table.occupants = [];
  }
  state.orders = [];
  state.playerTasks = [];
  state.spawnAccumulator = 0;
}

/**
 * Hook run when the shop is empty after closing: pays wages, updates the
 * rating, stores the daily report in `state.lastReport`, moves to 'report'
 * and emits 'dayEnded' (the UI autosaves on it).
 */
export function endOfDay(state: GameState): void {
  const scored = state.week?.result;
  closeDay(state);
  setPhase(state, 'report');
  notify(state, 'info', msg('day.ended', { day: state.day }));
  state.events.push({ type: 'dayEnded', day: state.day });
  const result = state.week?.result;
  if (result && result !== scored) state.events.push({ type: 'week_ended', result });
}

/**
 * Leaves the report and starts the next day in preparation; after a scored
 * week the new day opens the next week. Returns false outside 'report'.
 */
export function startNextDay(state: GameState): boolean {
  if (state.phase !== 'report') return false;
  state.history.push(state.today);
  if (state.history.length > HISTORY_DAYS) state.history.splice(0, state.history.length - HISTORY_DAYS);
  state.day += 1;
  if (state.week?.result) startNextWeek(state, state.week);
  state.minute = DAY_START_MINUTE;
  state.tickAccumulator = 0;
  // Always roll, so the RNG sequence stays the same; the week plan then sets the weather.
  state.weather = rollWeather(state);
  const plan = todayPlan(state);
  if (plan) state.weather = plan.weather;
  expireHighPrice(state);
  expireHighWage(state);
  state.today = createDayStats(state.day, state.rating, state.money);
  state.missions = rollMissions(state.seed, state.day, state.shopLevel);
  setPhase(state, 'preparation');
  openWeekDay(state);
  return true;
}

/**
 * Replaces the scored week with the next one, starting today: plan comes from
 * the seed and the new index, goal from nextWeekGoal (the difficulty, the index
 * and, from shop level 10, the recent weeks' revenue), and the side challenge
 * from CHALLENGE_FIRST_WEEK from the seed, the index, the day history (weeks
 * before CHALLENGE_ANCHOR_FIRST_WEEK) and the shop's SIZE_GOAL row
 * (challengeSize, from it); the archive carries over.
 */
function startNextWeek(state: GameState, week: WeekState): void {
  const index = weekIndex(state) + 1;
  const { goal, scaled, street } = nextWeekGoal(state);
  state.week = {
    length: week.length,
    index,
    startedDay: state.day,
    plan: rollWeekPlan(state.seed, index),
    goal,
    ...(scaled ? { goalScaled: true as const } : {}),
    ...(street ? { street } : {}),
    ...(week.archive ? { archive: week.archive } : {}),
  };
  if (street) clearPolicies(state);
  // Chơi tự do has no weekly challenge (#136).
  const challenge = isSandbox(state) ? null : rollWeekChallenge(state.seed, index, state.history, challengeSize(state, index));
  if (challenge) state.week.challenge = challenge;
}

/**
 * Morning of a week-1 day: announces what the calendar opens today and, on the
 * expansion day, gives the shop its side room (expand_area level 1) for free.
 */
function openWeekDay(state: GameState): void {
  if (!state.week || weekIndex(state) !== 1) return;
  const entry = weekUnlockDay(weekDay(state));
  if (!entry) return;
  const { menu, upgrades, tools } = entry.unlocks;
  if (menu.length + upgrades.length + tools.length > 0) {
    state.events.push({ type: 'week_unlocks', day: entry.day, unlocks: entry.unlocks });
  }
  if (entry.expandShop && upgradeLevel(state, 'expand_area') < 1) {
    grantUpgradeLevel(state, 'expand_area');
    notify(state, 'success', msg('shop.expanded'));
  }
}
