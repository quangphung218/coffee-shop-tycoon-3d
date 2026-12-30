// E-30: High price / High wage run out after 7 days (E-28, E-29). Outside their
// panels the player sees it as: the sim's expiry notify turned into a toast with
// a button that sets High again, a dock badge on Menu / Nhân viên on the last
// day and the day it ran out, a Việc line the day it ran out, and a week-end
// line when it runs out on the first day of next week. Read-only on the state.
import { HIGH_PRICE_DAYS, HIGH_WAGE_DAYS, highPriceDaysLeft, highPriceJustEnded, highWageDaysLeft, highWageJustEnded, policyRefusal } from '../sim/policies';
import { nextWeekStories, streetOf } from '../sim';
import type { Command, GameEvent, GameState } from '../sim/types';
import { formatMessage } from '../i18n/format';
import { t } from './core/i18n';
import type { ToastInput } from './core/toast';
import { highPriceEndedText, highPriceResetText } from './panels/menu';
import { highWageEndedText, highWageResetText } from './panels/staff';

export type HighPolicy = 'price' | 'wage';

/** Toast title: the chooser's words ("Cao", "Chuẩn"). Vietnamese, for tests; the toast calls t(). */
export const HIGH_PRICE_TOAST_TITLE = formatMessage('vi', 'screens.high.priceToast', { days: HIGH_PRICE_DAYS });
export const HIGH_WAGE_TOAST_TITLE = formatMessage('vi', 'screens.high.wageToast', { days: HIGH_WAGE_DAYS });

/** data-action of the toast's button (the panels' notice buttons are price-high-again / wage-high-again). */
export const HIGH_PRICE_TOAST_ACTION = 'toast-price-high-again';
export const HIGH_WAGE_TOAST_ACTION = 'toast-wage-high-again';

/** Việc lines the day High ran out, in Vietnamese; the catalogue keys are screens.high.priceTask / wageTask. */
export const HIGH_PRICE_TASK_TITLE = formatMessage('vi', 'screens.high.priceTask');
export const HIGH_WAGE_TASK_TITLE = formatMessage('vi', 'screens.high.wageTask');

/**
 * UI-side watch on highPriceEndedDay / highWageEndedDay (T-117): says which
 * High ran out since it last looked, from the state alone, not the notify
 * text, so a reworded sim notify keeps the toast and its button.
 */
export interface HighExpiryWatch {
  /** Marks the state's current expiries as seen (new game, load: a save made on the expiry day does not toast again). */
  reset(state: GameState): void;
  /** High policies that ran out today and were not reported yet, price first. */
  take(state: GameState): HighPolicy[];
}

const endedDay = (state: GameState, policy: HighPolicy): number | undefined =>
  policy === 'price' ? state.highPriceEndedDay : state.highWageEndedDay;

const justEnded = (state: GameState, policy: HighPolicy): boolean =>
  // A week with stories has no High to set again: its way to sell replaces both (#268).
  streetOf(state) === null && (policy === 'price' ? highPriceJustEnded(state) : highWageJustEnded(state));

export function createHighExpiryWatch(): HighExpiryWatch {
  const seen: Record<HighPolicy, number | undefined> = { price: undefined, wage: undefined };
  return {
    reset(state) {
      seen.price = endedDay(state, 'price');
      seen.wage = endedDay(state, 'wage');
    },
    take(state) {
      const out: HighPolicy[] = [];
      for (const policy of ['price', 'wage'] as const) {
        const day = endedDay(state, policy);
        if (justEnded(state, policy) && day !== seen[policy]) out.push(policy);
        seen[policy] = day;
      }
      return out;
    },
  };
}

/**
 * Whether this event is the sim's expiry notify, told by its place, not its
 * text: startNextDay (src/sim/clock.ts) runs expireHighPrice then
 * expireHighWage before it sets the 'preparation' phase, and nothing else
 * there pushes an info notify. So while expiries are pending, the info
 * notifies before the batch's preparation phase event are theirs, price first.
 * If that order ever changes, the expiry toast still shows (game.ts shows any
 * left over), at worst next to the plain notify.
 */
export function isExpiryNotify(event: GameEvent, prepSeen: boolean): boolean {
  return event.type === 'notify' && event.level === 'info' && !prepSeen;
}

/**
 * The toast in place of the sim's expiry notify (one toast, as before), with a
 * button that sets High again. It stays a little longer than an info toast.
 */
export function highExpiryToast(policy: HighPolicy, send: (cmd: Command) => unknown): ToastInput {
  const price = policy === 'price';
  return {
    level: 'info',
    icon: price ? 'i-coin' : 'i-people',
    title: price ? t('screens.high.priceToast', { days: HIGH_PRICE_DAYS }) : t('screens.high.wageToast', { days: HIGH_WAGE_DAYS }),
    text: price ? highPriceEndedText() : highWageEndedText(),
    key: `high-ended:${policy}`,
    visibleMs: 8000,
    action: {
      label: price ? highPriceResetText() : highWageResetText(),
      name: price ? HIGH_PRICE_TOAST_ACTION : HIGH_WAGE_TOAST_ACTION,
      run: () => send({ type: 'set_policy', policy, level: 'high' }),
    },
  };
}

/** High ran out today and can be set again now (policyRefusal: preparation, and no group prepaid for the price). */
export function highEndedNow(state: GameState, policy: HighPolicy): boolean {
  return !policyRefusal(state, policy) && justEnded(state, policy);
}

/** Dock badge count (0 or 1) for Menu / Nhân viên: while it can be set, on High's last day and the day it ran out. */
export function highPolicyBadge(state: GameState, policy: HighPolicy): number {
  if (policyRefusal(state, policy) || streetOf(state)) return 0;
  const left = policy === 'price' ? highPriceDaysLeft(state) : highWageDaysLeft(state);
  // The Monday after ends High whatever is set today (#268): no last day to remind of.
  return (left === 1 && nextWeekStories(state).length === 0) || highEndedNow(state, policy) ? 1 : 0;
}

export const menuBadge = (state: GameState): number => highPolicyBadge(state, 'price');
export const staffBadge = (state: GameState): number => highPolicyBadge(state, 'wage');

/** "Giá Cao hết vào ngày đầu tuần N." for each High with one day left (the week's last day); empty otherwise, and before a week with stories (#268), where neither can be set again. */
export function highEndsNextWeekLines(state: GameState, nextWeek: number): { policy: HighPolicy; text: string }[] {
  const lines: { policy: HighPolicy; text: string }[] = [];
  if (nextWeekStories(state).length > 0) return lines;
  if (highPriceDaysLeft(state) === 1) lines.push({ policy: 'price', text: t('screens.high.priceNextWeek', { week: nextWeek }) });
  if (highWageDaysLeft(state) === 1) lines.push({ policy: 'wage', text: t('screens.high.wageNextWeek', { week: nextWeek }) });
  return lines;
}
