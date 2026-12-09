import { isSandbox } from './custom';
import {
  CHALLENGE_FIRST_WEEK,
  CHALLENGE_ANCHOR_FIRST_WEEK,
  CHALLENGE_SCALE_FIRST_WEEK,
  CHALLENGE_SCALE_WEEKS,
  CHALLENGE_STYLE_ORDER,
  WEEK_CHALLENGES,
  WEEK_CHALLENGE_IDS,
  anchoredChallengeTarget,
  challengeStandard,
  isScaledChallenge,
  scaledChallengeTarget,
} from './data/challenges';
import { MENU } from './data/menu';
import { viName, viText } from './messageNames';
import { WEEK_LENGTH, dayUnlockDay } from './data/week';
import { weekDay, weekIndex } from './progression';
import { addTickets } from './retention';
import { isStyleUnlocked, unlockStyle } from './styles';
import type { DailyReport, DayStats, Difficulty, GameState, MenuItemId, WeekChallenge } from './types';
import { sizeGoalRowOf } from './week';

/** Keeps challenge draws apart from the week plans and daily missions, which hash the same seed. */
const CHALLENGE_SALT = 0x27d4eb2f;

/** A stable 32-bit hash of the seed and an index, independent of the game RNG (same mix as planHash). */
function challengeHash(seed: number, index: number): number {
  let h = ((seed >>> 0) ^ CHALLENGE_SALT ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (index + 0x85ebca6b), 0xc2b2ae35) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h | 1, 0x27d4eb2f) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}

/** Menu items sell_item can ask for: every item the week-1 calendar opens, so all are open by week 5. */
const SELL_ITEMS: readonly MenuItemId[] = MENU.map((m) => m.id).filter((id) => dayUnlockDay('menu', id) <= WEEK_LENGTH);

/**
 * Template index of week `index`: the first challenge week hashes one of all
 * templates; every later week hashes one of the others, so no template comes
 * twice in a row. Walks the weeks from the first, which is a few steps at most.
 */
function templateIndex(seed: number, index: number): number {
  const n = WEEK_CHALLENGE_IDS.length;
  let t = challengeHash(seed, CHALLENGE_FIRST_WEEK) % n;
  for (let w = CHALLENGE_FIRST_WEEK + 1; w <= index; w++) t = (t + 1 + (challengeHash(seed, w) % (n - 1))) % n;
  return t;
}

/** Where a week's scaled challenge reads its standard: the difficulty and the week's SIZE_GOAL row (sizeGoalRowIndex). */
export interface ChallengeSize {
  difficulty: Difficulty;
  row: number;
}

/**
 * Side challenge of week `index` (from 1): null before CHALLENGE_FIRST_WEEK,
 * then a template and, for sell_item, a menu item hashed from the seed and the
 * week, never drawn from `state.rngState`. Same seed, same sequence.
 * From CHALLENGE_SCALE_FIRST_WEEK a counting template's number scales: before
 * CHALLENGE_ANCHOR_FIRST_WEEK with `past`, the finished days before the week
 * (oldest first; scaleChallenge), from it with `size`, the CHALLENGE_STANDARD
 * row of the week's SIZE_GOAL row (anchorChallenge). Without them it keeps
 * the template's.
 */
export function rollWeekChallenge(seed: number, index: number, past: readonly DayStats[] = [], size?: ChallengeSize): WeekChallenge | null {
  if (index < CHALLENGE_FIRST_WEEK) return null;
  const def = WEEK_CHALLENGES[WEEK_CHALLENGE_IDS[templateIndex(seed, index)]!];
  const challenge: WeekChallenge = {
    id: def.id,
    target: def.target,
    reward: { ...def.reward },
    progress: 0,
    settledDay: 0,
    status: 'active',
  };
  if (def.id === 'sell_item') {
    // Negative indices never collide with the template hashes above.
    challenge.itemId = SELL_ITEMS[challengeHash(seed, -index) % SELL_ITEMS.length]!;
  }
  if (index >= CHALLENGE_ANCHOR_FIRST_WEEK) {
    if (size) anchorChallenge(challenge, size);
  } else if (index >= CHALLENGE_SCALE_FIRST_WEEK) scaleChallenge(challenge, past);
  return challenge;
}

/**
 * Weeks CHALLENGE_SCALE_FIRST_WEEK..CHALLENGE_ANCHOR_FIRST_WEEK - 1 (E-19):
 * raises a counting challenge's number to scaledChallengeTarget of the average
 * over the last CHALLENGE_SCALE_WEEKS weeks of `past`: per week (days summed,
 * times 7 over the days there are) for served_week, sell_item and
 * regular_visits; per day of customers served for calm_day's minServed. Left
 * as drawn without past days or below the template's number.
 */
function scaleChallenge(challenge: WeekChallenge, past: readonly DayStats[]): void {
  const id = challenge.id;
  if (!isScaledChallenge(id)) return;
  const days = past.slice(-CHALLENGE_SCALE_WEEKS * WEEK_LENGTH);
  if (days.length === 0) return;
  if (id === 'calm_day') {
    const minServed = scaledChallengeTarget(id, days.reduce((s, d) => s + d.customersServed, 0) / days.length);
    if (minServed > (WEEK_CHALLENGES.calm_day.minServed ?? 0)) challenge.minServed = minServed;
    return;
  }
  const total = days.reduce((s, d) => s + (dayAmount(challenge, d) ?? 0), 0);
  challenge.target = scaledChallengeTarget(id, (total * WEEK_LENGTH) / days.length);
}

/**
 * From CHALLENGE_ANCHOR_FIRST_WEEK (E-24): raises a counting challenge's
 * number to anchoredChallengeTarget of its CHALLENGE_STANDARD value at the
 * week's SIZE_GOAL row: per week for served_week (customers), sell_item (cups
 * of the drawn item) and regular_visits; customers per day (the week's /
 * WEEK_LENGTH) for calm_day's minServed. Never below the template's number.
 */
function anchorChallenge(challenge: WeekChallenge, size: ChallengeSize): void {
  const id = challenge.id;
  if (!isScaledChallenge(id)) return;
  const standard = challengeStandard(size.difficulty, size.row);
  if (id === 'calm_day') {
    const minServed = anchoredChallengeTarget(id, standard.served / WEEK_LENGTH);
    if (minServed > (WEEK_CHALLENGES.calm_day.minServed ?? 0)) challenge.minServed = minServed;
    return;
  }
  const value = id === 'served_week' ? standard.served : id === 'regular_visits' ? standard.regulars : (standard.sold[challenge.itemId!] ?? 0);
  challenge.target = anchoredChallengeTarget(id, value);
}

/** ChallengeSize of week `index` for the shop as it is now (the row its week goal reads, sizeGoalRowOf). */
export function challengeSize(state: GameState, index: number): ChallengeSize {
  return { difficulty: state.difficulty, row: sizeGoalRowOf(state, index) };
}

/**
 * Gives the current week its challenge when a save from before E-16 is loaded
 * on the morning of a week's first day, before anything was sold. A week
 * already under way keeps none; the next week draws its own (startNextWeek).
 */
export function ensureWeekChallenge(state: GameState): void {
  const week = state.week;
  if (!week || week.challenge || isSandbox(state) || state.phase !== 'preparation' || weekDay(state) !== 1) return;
  const index = weekIndex(state);
  const past = state.history.filter((d) => d.day < week.startedDay);
  const challenge = rollWeekChallenge(state.seed, index, past, challengeSize(state, index));
  if (challenge) week.challenge = challenge;
}

/** What the challenge text says: name and description with its numbers filled in. */
export function describeChallenge(challenge: WeekChallenge): { name: string; description: string } {
  const def = WEEK_CHALLENGES[challenge.id];
  const item = challenge.itemId ? viName('menu', challenge.itemId) : '';
  // The vi catalogue string with its placeholders left in (no params given).
  const description = (viText(`data.challenge.${challenge.id}.desc`) ?? '')
    .replace('{n}', String(challenge.target))
    .replace('{item}', item)
    .replace('{stars}', (def.minStars ?? 0).toLocaleString('vi-VN'))
    .replace('{min}', String(challenge.minServed ?? def.minServed ?? 0));
  return { name: viText(`data.challenge.${challenge.id}.name`) ?? challenge.id, description };
}

/** Value a day adds to an additive challenge; null for the challenges counted per day at the close. */
function dayAmount(challenge: WeekChallenge, day: DayStats): number | null {
  switch (challenge.id) {
    case 'regular_visits':
      return day.regularsServed ?? 0;
    case 'sell_item':
      return challenge.itemId ? (day.sold[challenge.itemId] ?? 0) : 0;
    case 'served_week':
      return day.customersServed;
    default:
      return null;
  }
}

export interface ChallengeProgress {
  /** Value so far, today's open day included, capped at the target. */
  value: number;
  target: number;
  done: boolean;
  failed: boolean;
}

/** Progress of the week's challenge for the UI, today's sales included while the day is open; null without one. */
export function challengeProgress(state: GameState): ChallengeProgress | null {
  const challenge = state.week?.challenge;
  if (!challenge) return null;
  let value = challenge.progress;
  if (challenge.status === 'active' && state.today.day > challenge.settledDay) value += dayAmount(challenge, state.today) ?? 0;
  return {
    value: Math.min(challenge.target, value),
    target: challenge.target,
    done: challenge.status === 'completed',
    failed: challenge.status === 'failed',
  };
}

/** Raises the challenge's best day (WeekChallenge.best) to `value`. */
function keepBest(challenge: WeekChallenge, value: number): void {
  if (challenge.best === undefined || value > challenge.best) challenge.best = value;
}

/**
 * Folds the day just closed into the week's challenge; called from closeDay
 * with the day's report. Reaching the target marks it completed, pays its Tem,
 * unlocks the next locked style of CHALLENGE_STYLE_ORDER (kept in
 * `reward.unlock`) and emits 'challenge_completed', once. A day is never folded twice.
 */
export function endOfDayChallenge(state: GameState, report: DailyReport): void {
  const challenge = state.week?.challenge;
  if (!challenge || isSandbox(state) || challenge.status !== 'active' || state.today.day <= challenge.settledDay) return;
  const today = state.today;
  challenge.settledDay = today.day;
  const def = WEEK_CHALLENGES[challenge.id];
  const amount = dayAmount(challenge, today);
  if (amount !== null) {
    challenge.progress += amount;
  } else if (challenge.id === 'stars_week') {
    // Rounded to one decimal like the shown rating.
    const stars = Math.round(state.rating * 10) / 10;
    keepBest(challenge, stars);
    if (stars >= (def.minStars ?? 0)) challenge.progress += 1;
    else challenge.status = 'failed';
  } else if (challenge.id === 'calm_day') {
    if (today.customersLost === 0) keepBest(challenge, today.customersServed);
    if (today.customersLost === 0 && today.customersServed >= (challenge.minServed ?? def.minServed ?? 0)) challenge.progress += 1;
  } else if (challenge.id === 'perfect_days') {
    const missions = report.missions ?? [];
    keepBest(challenge, missions.filter((m) => m.status === 'completed').length);
    if (missions.length > 0 && missions.every((m) => m.status === 'completed')) challenge.progress += 1;
  }
  if (challenge.status !== 'active' || challenge.progress < challenge.target) return;
  challenge.status = 'completed';
  // Saves from before E-19 may hold a template's own style here; any challenge now opens the next in order.
  const style = nextChallengeStyle(state);
  if (style) challenge.reward.unlock = { kind: 'decor', id: style };
  else delete challenge.reward.unlock;
  state.events.push({ type: 'challenge_completed', challenge: { ...challenge, reward: { ...challenge.reward } } });
  addTickets(state, challenge.reward.tickets, 'challenge');
  if (style) unlockStyle(state, style);
}

/** First style of CHALLENGE_STYLE_ORDER still locked, which the next completed challenge unlocks; null once all are open. */
export function nextChallengeStyle(state: Pick<GameState, 'styles'>): string | null {
  return CHALLENGE_STYLE_ORDER.find((id) => !isStyleUnlocked(state, id)) ?? null;
}

/** Completed challenges still needed to unlock challenge-gated style `id` (1 for the next one); 0 when open or not gated. */
export function challengesToUnlock(state: Pick<GameState, 'styles'>, id: string): number {
  if (!CHALLENGE_STYLE_ORDER.includes(id) || isStyleUnlocked(state, id)) return 0;
  return CHALLENGE_STYLE_ORDER.slice(0, CHALLENGE_STYLE_ORDER.indexOf(id) + 1).filter((s) => !isStyleUnlocked(state, s)).length;
}
