import { challengeProgress, nextChallengeStyle } from '../sim/challenges';
import { WEEK_CHALLENGES } from '../sim/data/challenges';
import { styleById } from '../sim/data/styles';
import { MISSIONS_PER_DAY, weekIndex } from '../sim/progression';
import { streetOf } from '../sim';
import type { GameState, WeekChallenge } from '../sim/types';
import { WEEK_REWARD_MIN_CUPS } from '../sim/data/week';
import { isWeekGoalScaled, scoreWeek, totalUpgradeLevels, weekCups, weekUpgradeCharge } from '../sim/week';
import { formatMessage } from '../i18n/format';
import type { MessageKey } from '../i18n/vi';
import { h } from './core/dom';
import { t } from './core/i18n';
import { challengeText, styleName } from './core/names';
import { icon, type IconId } from './core/icons';
import { money, rating } from './core/l10n';
import { highDaysLeft, wayMissing } from './panels/street';

export type WeekGoalId = 'revenue' | 'profit' | 'stars';

/** One criterion of the week score against its target. */
export interface WeekGoalBar {
  id: WeekGoalId;
  label: string;
  value: number;
  target: number;
  /** value / target in whole percent, 0 for a loss; may pass 100. */
  pct: number;
}

/** The live week goal: the three scored criteria, the cups they lead to and the upgrade share the profit pays. */
export interface WeekGoalView {
  bars: WeekGoalBar[];
  score: number;
  cups: number;
  /** Upgrade spending this week's profit counts (weekUpgradeCharge); 0 when nothing was bought. */
  upgradeCharge: number;
  /** True when the week's goal follows the shop's recent revenue (isWeekGoalScaled, shop level 10+). */
  scaled?: boolean;
  /**
   * True in a week with stories (#268): the goal counts the week's weather, fairs and ingredient prices, and moves with the size and the stars of the shop only.
   * Not while the way is still to pick: the box of the three ways on the same panel says what its numbers count.
   */
  moves?: true;
  /** Set when the week's goal is a SIZE_GOAL row (goal.profit, E-21): its total upgrade levels, profit target and the shop's hint (sizeGoalHint; null when nothing is left to change). */
  size?: { levels: number; profit: number; hint: SizeGoalHint | null };
}

/** The one name of the upgrade share a week's profit pays (weekUpgradeCharge), on Việc and the week end (UX-511). */
export const UPGRADE_CHARGE_LABEL = formatMessage('vi', 'screens.weekGoal.charge');

/** Shown under the bars when the week's goal is scaled. Vietnamese, for tests: the block calls t(). */
export const SCALED_GOAL_TEXT = formatMessage('vi', 'screens.weekGoal.scaled');

/** Shown under the bars, in place of SCALED_GOAL_TEXT, when the goal is a SIZE_GOAL row (no level count, E-24 UX-302). */
export const SIZE_GOAL_TEXT = formatMessage('vi', 'screens.weekGoal.size');

/**
 * A SIZE_GOAL row's profit target over what standard play (two staff,
 * standard prices) makes at that size: PROFIT_RATIO in scripts/gen-size-goal.mjs.
 * Rows clamped to PROFIT_CAP x revenue ask a little less, so the usual level
 * read back from it is "khoảng" (about).
 */
const SIZE_GOAL_PROFIT_RATIO = 1.5;

/** What a shop of this size usually makes in a week, read back from its profit target, rounded to 100.000 đồng. */
export function sizeGoalUsualProfit(profit: number): number {
  return Math.round(profit / SIZE_GOAL_PROFIT_RATIO / 100_000) * 100_000;
}

/** "Mục tiêu lãi X, quán cỡ này thường đạt khoảng Y.": X is the goal, Y the usual level (the goal is never called "thường lãi"). */
export function sizeGoalNumberText(profit: number): string {
  return t('screens.weekGoal.sizeNumber', { goal: profit, usual: sizeGoalUsualProfit(profit) });
}

/** The week-end line: "Mục tiêu theo cỡ quán: lãi X, quán cỡ này thường đạt khoảng Y." */
export function sizeGoalLineText(profit: number): string {
  return t('screens.weekGoal.sizeLine', { goal: profit, usual: sizeGoalUsualProfit(profit) });
}

/** The size goal's hint and, when it asks for a change, the dock panel that makes it. */
export interface SizeGoalHint {
  text: string;
  panel?: 'menu' | 'staff';
}

/** "Mở Menu", "Mở Nhân viên": the link of a hint that asks for a change. */
const SIZE_GOAL_HINT_LINKS: Readonly<Record<NonNullable<SizeGoalHint['panel']>, MessageKey>> = { menu: 'screens.open.openMenu', staff: 'screens.open.openStaff' };

/** Below SIZE_GOAL_HIRE_MAX_CUPS cups with under SIZE_GOAL_HIRE_MIN_STAFF staff the size goal asks for a hire, not the High price (PO v0.47.1 việc 2). */
const SIZE_GOAL_HIRE_MAX_CUPS = 2;
const SIZE_GOAL_HIRE_MIN_STAFF = 2;

/** "Thuê Pha chế để giữ 2 cúp." with nobody or no barista, else "Thuê người phục vụ để giữ 2 cúp.". */
export function sizeGoalHireText(state: GameState): string {
  const barista = state.staff.some((s) => s.role === 'barista');
  return t(barista ? 'screens.weekGoal.hireServer' : 'screens.weekGoal.hireBarista', { cups: SIZE_GOAL_HIRE_MAX_CUPS });
}

/** The size goal's hint when the price is not High: where to set it. */
export const SIZE_GOAL_PRICE_HINT = formatMessage('vi', 'screens.weekGoal.priceHint');

/** "Giá Cao còn N ngày, đặt lại ở Menu khi hết để giữ 3 cúp." */
export function sizeGoalHighLeftText(days: number): string {
  return t('screens.weekGoal.highLeft', { days });
}

/**
 * What to do for more cups under a size goal (UX-405): nothing once the week
 * has 3 cups; below 2 cups with under 2 staff, a hire (sizeGoalHireText) with
 * the Nhân viên panel, since the High price does not fix a missing hand; while
 * the High price runs, its days left (HIGH_PRICE_DAYS, E-28); else
 * SIZE_GOAL_PRICE_HINT with the Menu panel to open.
 */
export function sizeGoalHint(state: GameState): SizeGoalHint | null {
  // A scored week (week end) reads its result; a running one its score so far.
  const cups = state.week?.result?.cups ?? scoreWeek(state)?.cups ?? 0;
  if (cups >= MAX_CUPS) return null;
  if (cups < SIZE_GOAL_HIRE_MAX_CUPS && state.staff.length < SIZE_GOAL_HIRE_MIN_STAFF) return { text: sizeGoalHireText(state), panel: 'staff' };
  const left = highDaysLeft(state, 'price');
  if (left !== null) return { text: sizeGoalHighLeftText(left) };
  return { text: `${t('screens.weekGoal.priceHint')}.`, panel: 'menu' };
}

const BAR_META: Readonly<Record<WeekGoalId, { label: MessageKey; icon: IconId }>> = {
  revenue: { label: 'screens.weekGoal.revenue', icon: 'i-coin' },
  profit: { label: 'screens.weekGoal.profit', icon: 'i-chart' },
  stars: { label: 'screens.weekGoal.stars', icon: 'i-star' },
};

/** Cups a week can earn (weekCups). */
const MAX_CUPS = 3;

const percent = (value: number, target: number): number => (target > 0 ? Math.round((Math.max(0, value) / target) * 100) : 100);

/**
 * The week score read on the numbers so far (scoreWeek, read-only): revenue,
 * profit less this week's upgrade charge and stars, each against its target.
 * Null for saves without a week, so the blocks built from it hide.
 */
export function weekGoalView(state: GameState): WeekGoalView | null {
  const r = scoreWeek(state);
  if (!r) return null;
  const profitTarget = r.profitTarget ?? 0;
  const profit = r.profit ?? 0;
  const goal = state.week?.goal;
  const size =
    // Week 1 has a profit target of its own too (WEEK_GOALS), but no shop size to speak of.
    // Neither has a week with stories (#268): its goal follows the best way to sell, and High is not for sale there.
    goal && !streetOf(state) && weekIndex(state) > 1 && typeof goal.profit === 'number' && Number.isFinite(goal.profit)
      ? { levels: goal.levels ?? totalUpgradeLevels(state), profit: goal.profit, hint: sizeGoalHint(state) }
      : undefined;
  return {
    bars: [
      { id: 'revenue', label: t(BAR_META.revenue.label), value: r.revenue, target: r.revenueTarget, pct: percent(r.revenue, r.revenueTarget) },
      { id: 'profit', label: t(BAR_META.profit.label), value: profit, target: profitTarget, pct: percent(profit, profitTarget) },
      { id: 'stars', label: t(BAR_META.stars.label), value: r.stars, target: r.starsTarget, pct: percent(r.stars, r.starsTarget) },
    ],
    score: r.score,
    cups: r.cups,
    upgradeCharge: weekUpgradeCharge(state),
    scaled: isWeekGoalScaled(state),
    ...(streetOf(state) && !wayMissing(state) && !state.week?.result ? { moves: true as const } : {}),
    ...(size ? { size } : {}),
  };
}

function barText(b: WeekGoalBar): string {
  return b.id === 'stars' ? `${rating(b.value)} / ${rating(b.target)}` : `${money(b.value)} / ${money(b.target)}`;
}

/** Lowest score that earns `cups` cups (weekCups). */
function cupMinScore(cups: number): number {
  for (let s = 0; s <= 100; s++) if (weekCups(s) >= cups) return s;
  return 100;
}

/**
 * "Hiện 52 điểm · cần 70 để 2 cúp": the score so far and the next cup that
 * pays a reward (at least WEEK_REWARD_MIN_CUPS), or "đủ 3 cúp" at the top.
 */
export function cupsLineText(v: Pick<WeekGoalView, 'score' | 'cups'>): string {
  if (v.cups >= MAX_CUPS) return t('screens.weekGoal.cupsFull', { score: v.score, cups: MAX_CUPS });
  const next = Math.max(v.cups + 1, WEEK_REWARD_MIN_CUPS);
  return t('screens.weekGoal.cupsNext', { score: v.score, need: cupMinScore(next), cups: next });
}

/**
 * Three bars (revenue, profit, stars), "Hiện X điểm · cần Y để N cúp", the
 * goal note (SIZE_GOAL line, its number and the shop's hint, else the E-19 scaled note from shop
 * level 10) and, after an upgrade, what it costs this week.
 */
export function weekGoalBlock(v: WeekGoalView, link?: (text: string, panel: string) => HTMLElement): HTMLElement {
  const hint = v.size?.hint;
  return h(
    'div',
    { class: 'week-goal', attrs: { 'data-block': 'week-goal' } },
    ...v.bars.map((b) => {
      const fill = h('span');
      fill.setAttribute('style', `width:${Math.min(100, b.pct)}%`);
      return h(
        'div',
        { class: `week-goal-row${b.pct >= 100 ? ' is-done' : ''}`, attrs: { 'data-goal': b.id } },
        h('span', { class: 'week-goal-label' }, icon(BAR_META[b.id].icon, { size: 16 }), b.label),
        h(
          'span',
          {
            class: 'progress',
            attrs: { role: 'progressbar', 'aria-label': t('screens.weekGoal.barLabel', { label: b.label }), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.min(100, b.pct)) },
          },
          fill,
        ),
        h('span', { class: 'week-goal-num', text: barText(b) }),
      );
    }),
    h('p', { class: 'week-goal-line', attrs: { 'data-goal': 'cups' } }, icon('i-trophy', { size: 16 }), h('span', { text: cupsLineText(v) })),
    v.size ? h('p', { class: 'week-goal-line', attrs: { 'data-goal': 'size' } }, t('screens.weekGoal.size')) : null,
    v.size ? h('p', { class: 'week-goal-line item-meta', attrs: { 'data-goal': 'size-num' } }, sizeGoalNumberText(v.size.profit)) : null,
    hint
      ? h(
          'p',
          { class: 'week-goal-line item-meta', attrs: { 'data-goal': 'size-hint' } },
          h('span', { text: hint.text }),
          hint.panel && link ? link(t(SIZE_GOAL_HINT_LINKS[hint.panel]), hint.panel) : null,
        )
      : null,
    !v.size && v.scaled ? h('p', { class: 'week-goal-line', attrs: { 'data-goal': 'scaled' } }, t('screens.weekGoal.scaled')) : null,
    v.moves ? h('p', { class: 'week-goal-line item-meta', attrs: { 'data-goal': 'moves' } }, t('street.goalMoves')) : null,
    v.upgradeCharge > 0
      ? h('p', { class: 'week-goal-line', attrs: { 'data-goal': 'charge' } }, t('screens.weekGoal.chargeWeek', { amount: v.upgradeCharge }))
      : null,
  );
}

/** The week's side challenge as the Mục tiêu tuần block shows it (challengeProgress). */
export interface ChallengeView {
  name: string;
  description: string;
  value: number;
  target: number;
  done: boolean;
  failed: boolean;
  /** Tem paid on completion. */
  tickets: number;
  /** Shop style it opens: the one it unlocked once done, else the next challenge-gated one; null once all are open. */
  style: string | null;
  /** "Ngày tốt nhất: …" for the challenges counted per day (calm_day, stars_week, perfect_days); null for the others. */
  best: string | null;
}

/** The challenges whose progress counts whole days, where a value like 0/1 says little on its own. */
const PER_DAY_CHALLENGES: ReadonlySet<WeekChallenge['id']> = new Set(['calm_day', 'stars_week', 'perfect_days']);

/** "Ngày tốt nhất: 245/300 khách, không ai bỏ về", "… 4,8 sao", "… 2/3 nhiệm vụ"; null for additive challenges. */
export function challengeBestText(challenge: WeekChallenge): string | null {
  if (!PER_DAY_CHALLENGES.has(challenge.id)) return null;
  const best = challenge.best;
  if (challenge.id === 'calm_day') {
    const min = challenge.minServed ?? WEEK_CHALLENGES.calm_day.minServed ?? 0;
    return best === undefined ? t('screens.challenge.bestCalmNone') : t('screens.challenge.bestCalm', { best, min });
  }
  if (best === undefined) return t('screens.challenge.bestNone');
  if (challenge.id === 'stars_week') return t('screens.challenge.bestStars', { stars: rating(best) });
  return t('screens.challenge.bestMissions', { best, total: MISSIONS_PER_DAY });
}

/** The week's side challenge and its progress so far; null before CHALLENGE_FIRST_WEEK or without one, so its block hides. */
export function challengeView(state: GameState): ChallengeView | null {
  const challenge = state.week?.challenge;
  const p = challengeProgress(state);
  if (!challenge || !p) return null;
  const { name, description } = challengeText(challenge);
  const styleId = p.done ? challenge.reward.unlock?.id : nextChallengeStyle(state);
  const style = styleId && styleById(styleId) ? styleName(styleId) : null;
  const best = challengeBestText(challenge);
  return { name, description, value: p.value, target: p.target, done: p.done, failed: p.failed, tickets: challenge.reward.tickets, style, best };
}

/** "Mở kiểu Biển neon" while it can still be won, "Đã mở kiểu Biển neon" once done; null when failed or with no style left. */
export function challengeStyleText(v: Pick<ChallengeView, 'style' | 'done' | 'failed'>): string | null {
  if (!v.style || v.failed) return null;
  return t(v.done ? 'screens.challenge.styleOpened' : 'screens.challenge.styleOpens', { style: v.style });
}

function challengeStatus(v: ChallengeView): string {
  if (v.done) return t('screens.challenge.done');
  if (v.failed) return t('screens.challenge.failed');
  return t('screens.challenge.reward', { tickets: v.tickets });
}

/** "3/7 ngày" for a per-day challenge, "Đạt"/"Chưa đạt" for a one-day one (not "0/1"), else "value/target". */
function challengeValueText(v: ChallengeView): string {
  if (!v.best) return `${v.value}/${v.target}`;
  if (v.target === 1) return t(v.done ? 'screens.challenge.met' : 'screens.challenge.notMet');
  return t('screens.challenge.days', { value: v.value, target: v.target });
}

/** "Thử thách: name", what to do, one bar with "value/target" and the reward, or done/failed in its place, then the style it opens. */
export function challengeBlock(v: ChallengeView): HTMLElement {
  const style = challengeStyleText(v);
  const pct = v.done ? 100 : v.target > 0 ? Math.min(100, Math.round((v.value / v.target) * 100)) : 100;
  const fill = h('span');
  fill.setAttribute('style', `width:${pct}%`);
  return h(
    'div',
    { class: 'week-goal week-challenge', attrs: { 'data-block': 'challenge', 'data-state': v.done ? 'done' : v.failed ? 'failed' : 'active' } },
    h('p', { class: 'week-goal-line', attrs: { 'data-challenge': 'name' } }, icon('i-sparkle', { size: 16 }), h('span', { text: t('screens.challenge.name', { name: v.name }) })),
    h('p', { class: 'week-goal-line item-meta', attrs: { 'data-challenge': 'description' }, text: v.description }),
    h(
      'div',
      { class: `week-goal-row${v.done ? ' is-done' : ''}${v.failed ? ' is-failed' : ''}`, attrs: { 'data-challenge': 'bar' } },
      h('span', { class: 'week-goal-num', attrs: { 'data-challenge': 'value' }, text: challengeValueText(v) }),
      h(
        'span',
        {
          class: 'progress',
          attrs: { role: 'progressbar', 'aria-label': t('screens.challenge.barLabel', { name: v.name }), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct) },
        },
        fill,
      ),
      h('span', { class: 'week-goal-num', attrs: { 'data-challenge': 'reward' }, text: challengeStatus(v) }),
    ),
    v.best ? h('p', { class: 'week-goal-line item-meta', attrs: { 'data-challenge': 'best' }, text: v.best }) : null,
    style ? h('p', { class: 'week-goal-line item-meta', attrs: { 'data-challenge': 'style' }, text: style }) : null,
  );
}
