import { CHALLENGE_FIRST_WEEK } from '../../sim/data/challenges';
import { isSandbox } from '../../sim/custom';
import { LEVELS, MAX_SHOP_LEVEL, xpToReach } from '../../sim/data/levels';
import { UPGRADES } from '../../sim/data/upgrades';
import { goalProfitTarget, upgradeAmortizeWeeks, WEEK_REWARD_MIN_CUPS, weekGoal, weekReward } from '../../sim/data/week';
import { profit as dayProfit } from '../../sim/economy';
import { isUnlocked, levelUnlocks, weekIndex } from '../../sim/progression';
import { nextWeekStories } from '../../sim';
import { bestDay, weekCompare, type StatId, type WeekCompare } from '../../sim/stats';
import { nextUpgradeCost, nextUpgradeTicketCost, upgradeBlockedReason } from '../../sim/upgrades';
import { nextWeekGoal, SCORE_PROFIT, SCORE_REVENUE, SCORE_STARS, weekCups } from '../../sim/week';
import type { Difficulty, GameState, StreetResult, UpgradeId, WeekResult } from '../../sim/types';
import type { MessageKey } from '../../i18n/vi';
import { assistMark } from '../core/assist';
import { downloadBlob, slug } from '../core/download';
import { h, setChildren, uid } from '../core/dom';
import { formatSavedAt } from '../core/format';
import { currentLocale, t } from '../core/i18n';
import { money as formatMoney, rating as formatRating } from '../core/l10n';
import { levelName, runName, sandboxRulesText, upgradeName } from '../core/names';
import { DAY_EVENT_ICONS, WEATHER_ICONS } from '../core/iconMap';
import { icon, type IconId } from '../core/icons';
import { screenLayer, type Screen } from '../core/screens';
import { reasonText, storyLine, wayName } from '../core/streetText';
import { challengeStyleName, unlockNames } from '../hud/events';
import { DAY_EVENT_LABELS, WEATHER_LABELS } from '../hud/hud';
import type { SaveStatus } from '../report';
import { starsEl } from '../report/reviews';
import { highEndsNextWeekLines } from '../highExpiry';
import { seasonWeekEndLine } from '../seasonHints';
import type { WeekCardData, WeekCardGoal } from '../share/weekCard';
import { challengeBlock, challengeView, sizeGoalHint, sizeGoalLineText } from '../weekGoal';

export interface WeekEndActions {
  /** Game whose finished week is shown; read each time the screen opens. */
  getState(): GameState | null;
  /** "Sang tuần N+1": day 1 of the next week, in preparation. */
  onNextWeek(): void;
  /** "Chơi lại": a new game with the same shop name and difficulty. */
  onReplay(): void;
  /** "Về màn hình chính", also Esc. */
  onMenu(): void;
  /** "Thử lại" when the last week day's autosave failed, like the Daily Report's. */
  onRetrySave?(): SaveStatus;
}

export interface WeekEndScreen extends Screen {
  /** Autosave result of the last week day; null clears it. */
  setSaveStatus(status: SaveStatus | null): void;
}

/** Cups a week can earn (weekCups in src/sim/week.ts). */
const MAX_CUPS = 3;

/** How long "Chơi lại" stays armed waiting for a second click, ms (as "Gỡ" in Nâng cấp). */
export const REPLAY_CONFIRM_MS = 3000;

function section(iconId: IconId, title: string, ...children: (HTMLElement | null)[]): HTMLElement {
  return h('section', { class: 'rpt-section' }, h('h4', { class: 'rpt-h4' }, icon(iconId), title), ...children);
}

function goalBadge(reached: boolean): HTMLElement {
  return reached
    ? h('span', { class: 'badge badge-ok' }, icon('i-ok', { size: 16 }), t('report.wk.reached'))
    : h('span', { class: 'badge badge-warn' }, icon('i-warning', { size: 16 }), t('report.wk.notReached'));
}

/** One criterion of the score: the points it gave out of the most it can give. */
export interface ScoreRow {
  id: 'revenue' | 'profit' | 'stars';
  label: string;
  points: number;
  max: number;
}

/**
 * Points each criterion gave (weekScore's shares), split so they add up to the
 * stored score: rounded down, then the largest remainders get the points left.
 * Null for weeks scored before profit counted, whose score had other parts.
 */
export function scoreRows(r: WeekResult): ScoreRow[] | null {
  if (r.profit === undefined || r.profitTarget === undefined) return null;
  const share = (value: number, target: number) => (target > 0 ? Math.min(1, Math.max(0, value) / target) : 1);
  const raw = [
    { id: 'revenue' as const, label: t('report.wk.revenue'), max: SCORE_REVENUE, exact: SCORE_REVENUE * share(r.revenue, r.revenueTarget) },
    { id: 'profit' as const, label: t('report.wk.profit'), max: SCORE_PROFIT, exact: SCORE_PROFIT * share(r.profit, r.profitTarget) },
    { id: 'stars' as const, label: t('report.wk.stars'), max: SCORE_STARS, exact: SCORE_STARS * share(r.stars, r.starsTarget) },
  ];
  const rows = raw.map((x) => ({ id: x.id, label: x.label, max: x.max, points: Math.floor(x.exact), rest: x.exact - Math.floor(x.exact) }));
  let left = r.score - rows.reduce((s, x) => s + x.points, 0);
  for (const x of [...rows].sort((a, b) => b.rest - a.rest)) {
    if (left <= 0) break;
    if (x.points < x.max) {
      x.points++;
      left--;
    }
  }
  return rows.map(({ id, label, points, max }) => ({ id, label, points, max }));
}

/** Lowest score that earns `cups` cups (weekCups). */
function cupMinScore(cups: number): number {
  for (let s = 0; s <= 100; s++) if (weekCups(s) >= cups) return s;
  return 100;
}

/** "Từ 70 điểm được 2 cúp: thưởng …; từ 90 điểm được 3 cúp: thưởng …." */
export function cupRuleText(state: GameState): string {
  const parts: string[] = [];
  for (let c = WEEK_REWARD_MIN_CUPS; c <= MAX_CUPS; c++) parts.push(t('report.wk.cupRule', { score: cupMinScore(c), cups: c, reward: weekReward(state.difficulty, c) }));
  const text = parts.join('; ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

/** Sum of the daily profits of the scored week, before the upgrade charge; null without a week. */
function weekDaysProfit(state: GameState): number | null {
  const week = state.week;
  if (!week) return null;
  const lastDay = week.startedDay + week.length - 1;
  return [...state.history, state.today].filter((d) => d.day >= week.startedDay && d.day <= lastDay).reduce((s, d) => s + dayProfit(d), 0);
}

/** Money with "−" for a loss. */
function signed(dong: number): string {
  return dong < 0 ? `−${formatMoney(-dong)}` : formatMoney(dong);
}

/** Criterion → points, how the week profit was counted and the cups a score earns; null before profit counted. */
function scoreDetail(state: GameState, r: WeekResult): HTMLElement | null {
  const rows = scoreRows(r);
  if (!rows) return null;
  const days = weekDaysProfit(state);
  return h(
    'div',
    { class: 'wk-score-detail', attrs: { 'data-block': 'score-table' } },
    h(
      'table',
      { class: 'rpt-margins wk-points' },
      h('thead', {}, h('tr', {}, h('th', { text: t('report.wk.criterion') }), h('th', { class: 'is-num', text: t('report.wk.points') }))),
      h(
        'tbody',
        {},
        ...rows.map((row) =>
          h('tr', { attrs: { 'data-criterion': row.id } }, h('td', { class: 'rpt-strong', text: row.label }), h('td', { class: 'is-num', text: `${row.points}/${row.max}` })),
        ),
      ),
      h('tfoot', {}, h('tr', {}, h('td', { class: 'rpt-strong', text: t('report.wk.total') }), h('td', { class: 'is-num rpt-strong', text: `${r.score}/100` }))),
    ),
    // A week with stories takes no upgrades off its profit (#268): nothing to explain.
    days !== null && !r.street
      ? h('p', {
          attrs: { 'data-line': 'profit-formula' },
          text: t('report.wk.profitFormula', { days: signed(days), charge: lowerFirst(t('screens.weekGoal.charge')), amount: formatMoney(days - r.profit!), profit: signed(r.profit!) }),
        })
      : null,
    h('p', { class: 'rpt-muted', attrs: { 'data-line': 'cup-rule' }, text: cupRuleText(state) }),
  );
}

/**
 * The upgrade charge label inside a sentence. Vietnamese lowers the whole
 * label as before; other languages lower only its first letter, so a name in
 * it keeps its capital.
 */
function lowerFirst(label: string): string {
  return currentLocale() === 'vi' ? label.toLowerCase() : `${label.charAt(0).toLowerCase()}${label.slice(1)}`;
}

/** Whole percent of `target` that `value` reached (a loss counts as 0), as "92% mục tiêu". */
function goalPct(value: number, target: number): number {
  return target > 0 ? Math.round((Math.max(0, value) / target) * 100) : 100;
}

/** A goal bar and its share of the target in percent, as the revenue and profit cards show it. */
function goalBar(label: string, value: number, target: number): { bar: HTMLElement; pct: number } {
  const pct = goalPct(value, target);
  const fill = h('span', { class: 'rpt-bar-fill' });
  fill.setAttribute('style', `width:${Math.min(100, pct)}%`);
  const bar = h(
    'span',
    { class: 'rpt-bar-track wk-track', attrs: { role: 'progressbar', 'aria-label': t('report.wk.goalBar', { label }), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.min(100, pct)) } },
    fill,
  );
  return { bar, pct };
}

/** Score out of 100, the cups (unearned ones dimmed), the cup reward when there is one and "Chia sẻ" when given. */
function scoreBlock(r: WeekResult, reward: number, share: HTMLElement | null = null): HTMLElement {
  const cups = Math.max(0, Math.min(MAX_CUPS, r.cups));
  return h(
    'div',
    { class: 'rpt-result wk-score', attrs: { 'data-block': 'score' } },
    icon('i-trophy', { size: 48, class: 'rpt-result-icon' }),
    h('span', { class: 'rpt-result-label', text: t('report.wk.score') }),
    h('span', { class: 'rpt-result-value', text: `${r.score}/100` }),
    h(
      'span',
      { class: 'wk-score-foot' },
      h(
        'span',
        { class: 'wk-cups', attrs: { role: 'img', 'aria-label': t('report.wk.cups', { cups, max: MAX_CUPS }), 'data-block': 'cups', 'data-cups': String(cups) } },
        ...Array.from({ length: MAX_CUPS }, (_, i) => icon('i-trophy', { size: 32, class: i < cups ? 'wk-cup' : 'wk-cup is-off' })),
      ),
      reward > 0
        ? h('span', { class: 'wk-reward', attrs: { 'data-block': 'reward' } }, icon('i-coin', { size: 16 }), t('report.wk.reward'), h('b', { text: `+${formatMoney(reward)}` }))
        : null,
      share,
    ),
  );
}

function revenueBlock(r: WeekResult): HTMLElement {
  const { bar, pct } = goalBar(t('report.wk.revenue'), r.revenue, r.revenueTarget);
  return section(
    'i-coin',
    t('report.wk.revenueTitle'),
    h(
      'div',
      { class: 'wk-goal', attrs: { 'data-block': 'revenue' } },
      h('p', { class: 'wk-goal-num' }, h('b', { text: formatMoney(r.revenue) }), h('span', { class: 'rpt-muted', text: t('report.wk.ofGoal', { target: formatMoney(r.revenueTarget) }) })),
      bar,
      h('p', { class: 'wk-goal-foot' }, goalBadge(r.revenue >= r.revenueTarget), h('span', { class: 'rpt-muted', text: t('report.wk.goalPct', { pct }) })),
    ),
  );
}

/**
 * How the week profit of the score is counted (weekUpgradeCharge): every week,
 * week 1 included, spreads each upgrade over upgradeAmortizeWeeks(difficulty).
 */
export function weekProfitRule(difficulty: Difficulty): string {
  return t('report.wk.profitRule', { charge: lowerFirst(t('screens.weekGoal.charge')), weeks: upgradeAmortizeWeeks(difficulty) });
}

/** Week profit the score counts against its target, with the rule; null for weeks scored before profit counted. */
function profitBlock(r: WeekResult, difficulty: Difficulty): HTMLElement | null {
  if (r.profit === undefined || r.profitTarget === undefined) return null;
  const { bar, pct } = goalBar(t('report.wk.profit'), r.profit, r.profitTarget);
  return section(
    'i-trend-up',
    t('report.wk.profitTitle'),
    h(
      'div',
      { class: 'wk-goal', attrs: { 'data-block': 'profit' } },
      h('p', { class: 'wk-goal-num' }, h('b', { text: signed(r.profit) }), h('span', { class: 'rpt-muted', text: t('report.wk.ofGoal', { target: formatMoney(r.profitTarget) }) })),
      bar,
      h('p', { class: 'wk-goal-foot' }, goalBadge(r.profit >= r.profitTarget), h('span', { class: 'rpt-muted', text: t('report.wk.goalPct', { pct }) })),
      r.street ? null : h('p', { class: 'rpt-muted', attrs: { 'data-block': 'profit-rule' }, text: weekProfitRule(difficulty) }),
    ),
  );
}

function starsBlock(r: WeekResult): HTMLElement {
  return section(
    'i-star',
    t('report.wk.starsTitle'),
    h(
      'div',
      { class: 'wk-goal', attrs: { 'data-block': 'stars' } },
      h('p', { class: 'wk-goal-num' }, starsEl(r.stars, false, t('report.wk.starsPrefix')), h('span', { class: 'rpt-muted', text: t('report.wk.ofGoalStars', { stars: formatRating(r.starsTarget) }) })),
      h('p', { class: 'wk-goal-foot' }, goalBadge(r.stars >= r.starsTarget)),
    ),
  );
}

// ── The stories of the week (#268) ──────────────────────────────────────────

/** A figure of the story table: this week's, red with its arrow when it fell, and last week's. */
function streetRow(id: string, label: string, now: number, before: number | null, text: (n: number) => string): HTMLElement {
  const fell = before !== null && Math.round(now) < Math.round(before);
  return h(
    'tr',
    { attrs: { 'data-stat': id } },
    h('td', { text: label }),
    h('td', { class: `is-num rpt-strong${fell ? ' is-down' : ''}` }, fell ? icon('i-trend-down', { size: 16 }) : null, text(now)),
    before === null ? null : h('td', { class: 'is-num rpt-muted', text: text(before) }),
  );
}

/** The stories, the way the shop picked, the one reason of the result, and guests a day and profit a guest against last week. */
function streetSection(r: WeekResult, street: StreetResult, c: WeekCompare | null): HTMLElement {
  const days = Math.max(1, r.days.length);
  const last = (id: StatId): number | null => c?.rows.find((row) => row.id === id)?.previous ?? null;
  const guests = last('customersServed');
  const profit = last('profit');
  const profitEach = guests && profit !== null ? profit / guests : null;
  const eachMoney = (dong: number): string => signed(Math.round(dong / 1000) * 1000);
  return section(
    'i-tip',
    t('street.report.title'),
    h(
      'div',
      { class: 'wk-street', attrs: { 'data-block': 'street' } },
      ...street.stories.map((id) => storyLine(id)),
      h('p', { class: 'rpt-muted', attrs: { 'data-line': 'way' }, text: street.way ? t('street.report.way', { way: wayName(street.way) }) : t('street.report.noWay') }),
      h('p', { attrs: { 'data-line': 'reason', 'data-reason': street.reason }, text: reasonText(street, r) }),
      h(
        'table',
        { class: 'rpt-margins wk-street-table' },
        h('thead', {}, h('tr', {}, h('td'), h('th', { class: 'is-num', text: t('street.report.now') }), guests === null ? null : h('th', { class: 'is-num', text: t('street.report.before') }))),
        h(
          'tbody',
          {},
          streetRow('guests', t('street.report.guests'), street.served, guests === null ? null : guests / days, (n) => String(Math.round(n))),
          streetRow('profit-each', t('street.report.profit'), street.profitPerGuest, profitEach, eachMoney),
        ),
      ),
    ),
  );
}

// ── Against the week before ─────────────────────────────────────────────────

const COMPARE_LABELS: Record<StatId, MessageKey> = {
  profit: 'report.wk.stat.profit',
  revenue: 'report.wk.stat.revenue',
  customersServed: 'report.wk.stat.customersServed',
  abandonRate: 'report.wk.stat.abandonRate',
  stars: 'report.wk.stat.stars',
};

function compareValue(id: StatId, v: number | null): string {
  if (v === null) return '—';
  if (id === 'profit' || id === 'revenue') return formatMoney(Math.round(v));
  if (id === 'stars') return formatRating(v);
  if (id === 'abandonRate') return `${Math.round(v)}%`;
  return String(Math.round(v));
}

/**
 * Signed change as the cells show it; for the abandon rate a drop is the good
 * direction. The arrow and the sign tell which way the figure moved; the
 * colour tells better (green) or worse (red).
 */
function compareDelta(id: StatId, delta: number): { dir: 'up' | 'down' | 'flat'; tone: 'up' | 'down' | 'flat'; text: string; size: string } {
  const shown = id === 'stars' ? Math.round(delta * 10) / 10 : Math.round(delta);
  if (shown === 0) return { dir: 'flat', tone: 'flat', text: '0', size: '0' };
  const dir = shown > 0 ? 'up' : 'down';
  const better = id === 'abandonRate' ? shown < 0 : shown > 0;
  const sign = shown > 0 ? '+' : '−';
  const abs = Math.abs(shown);
  const size =
    id === 'profit' || id === 'revenue' ? formatMoney(abs) : id === 'stars' ? formatRating(abs) : id === 'abandonRate' ? t('report.wk.pctPoints', { n: abs }) : String(abs);
  return { dir, tone: better ? 'up' : 'down', text: `${sign}${size}`, size };
}

const DELTA_ICON = { up: 'i-trend-up', down: 'i-trend-down', flat: 'i-equal' } as const satisfies Record<string, IconId>;

/** "Giảm 3 điểm %, tốt hơn": the change read out with its meaning. */
function deltaLabel(d: ReturnType<typeof compareDelta>): string {
  if (d.dir === 'flat') return t('report.wk.flat');
  const key: MessageKey =
    d.dir === 'up' ? (d.tone === 'up' ? 'report.wk.deltaUpBetter' : 'report.wk.deltaUpWorse') : d.tone === 'up' ? 'report.wk.deltaDownBetter' : 'report.wk.deltaDownWorse';
  return t(key, { n: d.size });
}

/**
 * Each figure of this week next to last week's, with the change (arrow shape,
 * sign, then colour). Below 480 px each row becomes label, this week and the
 * change (ui.css), so nothing is cut or scrolls sideways.
 */
function compareBlock(c: WeekCompare): HTMLElement {
  return section(
    'i-chart',
    t('report.wk.compareTitle', { n: c.previous.index }),
    h(
      'div',
      { class: 'rpt-table-wrap wk-compare-wrap', attrs: { role: 'region', tabindex: '0', 'aria-label': t('report.wk.compareRegion', { n: c.previous.index }) } },
      h(
        'table',
        { class: 'rpt-margins wk-compare', attrs: { 'data-block': 'compare' } },
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            h('th', { text: t('report.wk.metric') }),
            h('th', { class: 'is-num', text: t('report.wk.weekN', { n: c.current.index }) }),
            h('th', { class: 'is-num wk-prev', text: t('report.wk.weekN', { n: c.previous.index }) }),
            h('th', { class: 'is-num', text: t('report.wk.change') }),
          ),
        ),
        h(
          'tbody',
          {},
          ...c.rows.map((row) => {
            const d = row.delta === null ? null : compareDelta(row.id, row.delta);
            return h(
              'tr',
              { attrs: { 'data-stat': row.id } },
              h('td', { class: 'rpt-strong', text: t(COMPARE_LABELS[row.id]) }),
              h('td', { class: 'is-num', text: compareValue(row.id, row.value) }),
              h('td', { class: 'is-num rpt-muted wk-prev', text: compareValue(row.id, row.previous) }),
              h(
                'td',
                { class: 'is-num' },
                d
                  ? h('span', { class: `rpt-fig-delta wk-delta is-${d.tone}`, attrs: { role: 'img', 'data-delta': d.dir, 'data-tone': d.tone, 'aria-label': deltaLabel(d) } }, icon(DELTA_ICON[d.dir], { size: 16 }), h('b', { text: d.text }))
                  : h('span', { class: 'rpt-muted', text: '—' }),
              ),
            );
          }),
        ),
      ),
    ),
  );
}

// ── Seven days as columns ───────────────────────────────────────────────────

/** 2_350_000 → "2,4tr", 850_000 → "850k": a column label that fits 390 px. */
function shortMoney(dong: number): string {
  if (Math.abs(dong) >= 1_000_000) {
    const millions = (Math.round(dong / 100_000) / 10).toFixed(1);
    return t('report.wk.millions', { n: currentLocale() === 'vi' ? millions.replace('.', ',') : millions });
  }
  return t('report.wk.thousands', { n: String(Math.round(dong / 1_000)) });
}

/** One CSS column per week day, height by revenue, the best day marked; weather and event below. */
function daysBlock(r: WeekResult, best: number | null, startDay = 1): HTMLElement {
  const max = Math.max(0, ...r.days.map((d) => d.revenue));
  return section(
    'i-chart',
    t('report.wk.daysTitle'),
    h(
      'ol',
      { class: 'wk-chart', attrs: { 'data-block': 'days' } },
      ...r.days.map((d) => {
        const isBest = d.day === best;
        // d.day counts 1–7 inside the week; the player knows the run's day (Ngày 8–14 in week 2).
        const day = startDay + d.day - 1;
        const bar = h('span', { class: 'wk-bar' });
        bar.setAttribute('style', `height:${max > 0 ? Math.round((d.revenue / max) * 100) : 0}%`);
        const label = [
          t('report.wk.day', { n: day }),
          WEATHER_LABELS[d.weather],
          d.event === 'none' ? null : DAY_EVENT_LABELS[d.event],
          formatMoney(d.revenue),
          t('report.wk.dayCustomers', { n: d.customersServed }),
          isBest ? t('report.wk.bestDay') : null,
        ]
          .filter(Boolean)
          .join(' · ');
        return h(
          'li',
          { class: `wk-col${isBest ? ' is-best' : ''}`, attrs: { 'data-day': String(d.day), 'aria-label': label, title: label, ...(isBest ? { 'data-best': '' } : {}) } },
          h('span', { class: 'wk-col-value', attrs: { 'aria-hidden': 'true' } }, isBest ? icon('i-star', { size: 16 }) : null, shortMoney(d.revenue)),
          h('span', { class: 'wk-col-track', attrs: { 'aria-hidden': 'true' } }, bar),
          h(
            'span',
            { class: 'wk-col-day', attrs: { 'aria-hidden': 'true' } },
            icon(WEATHER_ICONS[d.weather], { size: 16 }),
            d.event === 'none' ? null : icon(DAY_EVENT_ICONS[d.event], { size: 16 }),
            h('b', { class: 'wk-col-date' }, h('small', { text: t('report.wk.dayWord') }), String(day)),
          ),
        );
      }),
    ),
  );
}

// ── Next week ───────────────────────────────────────────────────────────────

/** What the next shop level brings: items still locked (the calendar opened the others, #211), or one more level on a few upgrades. */
function nextLevelLine(state: GameState): HTMLElement {
  const level = state.shopLevel;
  if (level >= MAX_SHOP_LEVEL) return h('p', { attrs: { 'data-next': 'level' } }, icon('i-level', { size: 16 }), h('span', { text: t('report.wk.maxLevel') }));
  const def = LEVELS[level]!;
  const names = unlockNames(levelUnlocks(state, level + 1));
  const bonus = Object.keys(def.maxLevelBonus ?? {}).map((id) => upgradeName(id as UpgradeId)).join(', ');
  // "mở Mở rộng diện tích" reads twice: a name that itself starts with the verb of report.wk.opens takes report.wk.opensMore instead (UX-214).
  const opensWord = `${t('report.wk.opens', { names: '' }).trim()} `.toLocaleLowerCase();
  const doubled = `, ${names}`.toLocaleLowerCase().includes(`, ${opensWord}`);
  const verb: MessageKey = doubled ? 'report.wk.opensMore' : 'report.wk.opens';
  const opens = names ? t(verb, { names }) : bonus ? t('report.wk.bonusLevel', { names: bonus }) : t('report.wk.bigger');
  const xpLeft = Math.max(0, xpToReach(level + 1) - state.xp);
  return h(
    'p',
    { attrs: { 'data-next': 'level' } },
    icon('i-level', { size: 16 }),
    // The label and its colon never break apart.
    h('span', { class: 'wk-next-label' }, h('b', { text: t('report.wk.levelLabel', { level: level + 1, name: levelName(level + 1) }) }), ':'),
    t('report.wk.xpLeft', { opens, xp: xpLeft.toLocaleString(currentLocale() === 'vi' ? 'vi-VN' : 'en-US') }),
  );
}

/** 1.9 → "1,9". */
function factorText(x: number): string {
  return (Math.round(x * 10) / 10).toLocaleString(currentLocale() === 'vi' ? 'vi-VN' : 'en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Next week's revenue (with its multiple of week 1), profit and stars targets as one sentence; scaled from shop level 10 (nextWeekGoal). */
export function nextWeekGoalText(state: GameState): string {
  const { goal } = nextWeekGoal(state);
  // A week 1 played against an older target is compared with that one.
  const base = (weekIndex(state) === 1 ? state.week?.goal : undefined)?.revenue ?? weekGoal(state.difficulty, 1).revenue;
  const profitTarget = goalProfitTarget(state.difficulty, goal);
  return t('report.wk.nextGoal', { revenue: goal.revenue, factor: factorText(base > 0 ? goal.revenue / base : 1), profit: profitTarget, stars: formatRating(goal.stars) });
}

/**
 * Under "Mục tiêu:" when next week's goal is a SIZE_GOAL row: the shop-size
 * line (the goal and the usual level) and what to do for more cups
 * (sizeGoalHint). Its hire hint is left out: lateHintsBlock, on the same
 * condition (under 2 cups, under 2 staff), already says whom to hire.
 * Each sentence is the last span of its line, so it wraps beside the icon.
 */
function nextSizeGoalLines(state: GameState): HTMLElement[] {
  const { goal, street } = nextWeekGoal(state);
  // The goal of a week with stories follows the best way to sell, and High price is not on offer there (#268).
  if (street || typeof goal.profit !== 'number' || !Number.isFinite(goal.profit)) return [];
  const sized = sizeGoalHint(state);
  const hint = sized?.panel === 'staff' ? null : sized;
  return [
    h('p', { attrs: { 'data-next': 'size' } }, icon('i-chart', { size: 16 }), h('span', { text: sizeGoalLineText(goal.profit) })),
    ...(hint ? [h('p', { class: 'item-meta', attrs: { 'data-next': 'size-hint' } }, icon('i-forward', { size: 16 }), h('span', { text: hint.text }))] : []),
  ];
}

function nextWeekBlock(state: GameState, index: number): HTMLElement {
  return section(
    'i-forward',
    t('report.wk.weekN', { n: index + 1 }),
    h(
      'div',
      { class: 'wk-next', attrs: { 'data-block': 'next-week' } },
      ...nextWeekStories(state).map((id) => storyLine(id, 16)),
      // One text node, so the line's flex gap never puts a space before the period.
      h('p', { attrs: { 'data-next': 'goal' } }, icon('i-trophy', { size: 16 }), h('span', { text: nextWeekGoalText(state) })),
      ...nextSizeGoalLines(state),
      nextLevelLine(state),
      nextChallengeLine(state, index + 1),
      // E-30: a High price / wage with one day left runs out on the next week's first day.
      ...highEndsNextWeekLines(state, index + 1).map(({ policy, text }) =>
        h('p', { attrs: { 'data-next': `${policy}-ends` } }, icon('i-clock', { size: 16 }), h('span', { text })),
      ),
      seasonLine(state, index + 1),
    ),
  );
}

/** E-30: next week starts a season or is its last week (seasonWeekEndLine); null otherwise. */
function seasonLine(state: GameState, next: number): HTMLElement | null {
  const line = seasonWeekEndLine(state, next);
  if (!line) return null;
  return h('p', { attrs: { 'data-next': `season-${line.kind}` } }, icon(line.kind === 'last' ? 'i-clock' : 'i-paintings', { size: 16 }), h('span', { text: line.text }));
}

/** Week `next` draws a side challenge (from CHALLENGE_FIRST_WEEK): say so and name the style it can open; null before. */
function nextChallengeLine(state: GameState, next: number): HTMLElement | null {
  if (next < CHALLENGE_FIRST_WEEK) return null;
  const style = challengeStyleName(state);
  return h(
    'p',
    { attrs: { 'data-next': 'challenge' } },
    icon('i-sparkle', { size: 16 }),
    h('span', { text: style ? t('report.wk.challengeNextStyle', { n: next, style }) : t('report.wk.challengeNext', { n: next }) }),
  );
}

/** The scored week's side challenge, done, failed or missed, and the style it opened; null for a week without one. */
function challengeSection(state: GameState): HTMLElement | null {
  const v = challengeView(state);
  // The week is over: a challenge still active was missed.
  return v ? section('i-sparkle', t('report.wk.challengeTitle'), challengeBlock({ ...v, failed: !v.done })) : null;
}

// ── Week 1 below 3 cups ─────────────────────────────────────────────────────

/** True when the money pays the next level of an upgrade or tool open now that needs no tickets and no other upgrade first. */
function canAffordUpgrade(state: GameState): boolean {
  return UPGRADES.some((u) => {
    if (!isUnlocked(state, 'upgrade', u.id) || upgradeBlockedReason(state, u.id)) return false;
    const cost = nextUpgradeCost(state, u.id);
    return cost !== null && (nextUpgradeTicketCost(state, u.id) ?? 0) === 0 && state.money >= cost;
  });
}

/**
 * Up to two things to do next week, read from the shop: hire when under
 * `minStaff` work (a barista first, then a server, or the barista a lone
 * server lacks), buy when the money pays an upgrade.
 */
export function weekOneHints(state: GameState, minStaff = 1): string[] {
  const hints: string[] = [];
  if (state.staff.length < minStaff) {
    const barista = state.staff.some((s) => s.role === 'barista');
    hints.push(state.staff.length === 0 || !barista ? t('report.wk.hireBarista') : t('report.wk.hireServer'));
  }
  if (canAffordUpgrade(state)) hints.push(t('report.wk.buyUpgrade'));
  return hints.slice(0, 2);
}

/**
 * Weeks from LATE_HINT_FIRST_WEEK that end below LATE_HINT_MAX_CUPS cups with
 * under LATE_HINT_MIN_STAFF staff get the hire hints (T-111); every such week,
 * since a 1-staff shop also drops to 1 cup under the size goal (week 9 on, PO
 * v0.47.1 việc 2). Week 1 has weekOneBlock.
 */
const LATE_HINT_FIRST_WEEK = 2;
const LATE_HINT_MAX_CUPS = 2;
const LATE_HINT_MIN_STAFF = 2;

/** Weeks 2 on below 2 cups with under 2 staff: the weekOneHints (hire first); null otherwise. */
function lateHintsBlock(state: GameState, r: WeekResult, index: number): HTMLElement | null {
  if (index < LATE_HINT_FIRST_WEEK) return null;
  if (r.cups >= LATE_HINT_MAX_CUPS || state.staff.length >= LATE_HINT_MIN_STAFF) return null;
  const hints = weekOneHints(state, LATE_HINT_MIN_STAFF);
  if (!hints.length) return null;
  return section(
    'i-forward',
    t('report.wk.prepare', { n: index + 1 }),
    h(
      'div',
      { class: 'wk-next', attrs: { 'data-block': 'week-hints' } },
      h('ul', { class: 'wk-hints', attrs: { 'data-block': 'hints' } }, ...hints.map((hint) => h('li', { attrs: { 'data-hint': '' }, text: t('report.wk.hint', { hint }) }))),
    ),
  );
}

/** Week 1 below 3 cups: revenue a day week 2 needs against this week's, and the hints; null otherwise. */
function weekOneBlock(state: GameState, r: WeekResult, index: number): HTMLElement | null {
  const week = state.week;
  if (!week || index !== 1 || r.cups >= MAX_CUPS) return null;
  const need = Math.round(weekGoal(state.difficulty, index + 1).revenue / week.length);
  const got = Math.round(r.revenue / (r.days.length || week.length));
  const hints = weekOneHints(state);
  return section(
    'i-forward',
    t('report.wk.prepare', { n: index + 1 }),
    h(
      'div',
      { class: 'wk-next', attrs: { 'data-block': 'week-one' } },
      h('p', { attrs: { 'data-next': 'per-day' } }, icon('i-coin', { size: 16 }), h('span', { text: t('report.wk.perDay', { n: index + 1, need, got }) })),
      hints.length ? h('ul', { class: 'wk-hints', attrs: { 'data-block': 'hints' } }, ...hints.map((hint) => h('li', { attrs: { 'data-hint': '' }, text: t('report.wk.hint', { hint }) }))) : null,
    ),
  );
}

// ── Share card (#135) ───────────────────────────────────────────────────────

/** The game's address from the page's og:url (index.html), else this page. */
export function gameUrl(doc: Document = document): string {
  const meta = doc.querySelector<HTMLMetaElement>('meta[property="og:url"]')?.content;
  return meta || `${doc.location?.origin ?? ''}${doc.location?.pathname ?? ''}`;
}

/**
 * What the share card shows for the scored week of `state`, formatted by the
 * same functions as the blocks of this screen, so the card and the screen
 * read the same figures. Null without a scored week.
 */
export function weekCardData(state: GameState, url: string = gameUrl()): WeekCardData | null {
  const week = state.week;
  const r = week?.result;
  if (!week || !r) return null;
  const index = weekIndex(state);
  const start = week.startedDay;
  const best = bestDay(state)?.weekDay ?? null;
  const goals: WeekCardGoal[] = [
    { id: 'revenue', label: t('report.wk.revenue'), value: formatMoney(r.revenue), target: formatMoney(r.revenueTarget), pct: goalPct(r.revenue, r.revenueTarget), reached: r.revenue >= r.revenueTarget },
  ];
  if (r.profit !== undefined && r.profitTarget !== undefined) {
    goals.push({ id: 'profit', label: t('report.wk.profit'), value: signed(r.profit), target: formatMoney(r.profitTarget), pct: goalPct(r.profit, r.profitTarget), reached: r.profit >= r.profitTarget });
  }
  const cups = Math.max(0, Math.min(MAX_CUPS, r.cups));
  const reward = r.reward ?? 0;
  const level = LEVELS[state.shopLevel - 1] ? levelName(state.shopLevel) : '';
  return {
    shopName: state.shopName,
    week: index,
    difficulty: runName(state),
    level: level ? t('report.wk.cardLevel', { level: state.shopLevel, name: level }) : t('report.wk.cardLevelOnly', { level: state.shopLevel }),
    dayRange: t('report.wk.cardDays', { from: start, to: start + week.length - 1 }),
    score: r.score,
    cups,
    maxCups: MAX_CUPS,
    reward: reward > 0 ? `+${formatMoney(reward)}` : null,
    goals,
    // As starsEl writes it: "4" for a whole rating, "4,4" otherwise.
    stars: { value: r.stars, text: Number.isInteger(r.stars) ? String(r.stars) : formatRating(r.stars), target: formatRating(r.starsTarget), reached: r.stars >= r.starsTarget },
    days: r.days.map((d) => ({ day: start + d.day - 1, revenue: d.revenue, short: shortMoney(d.revenue), weather: d.weather, best: d.day === best })),
    url: url.replace(/^https?:\/\//, '').replace(/\/$/, ''),
    fileName: t('report.wk.shareFile', { week: index, shop: slug(state.shopName) }),
    shareText: t('report.wk.shareText', { shop: state.shopName, week: index, score: r.score, cups, max: MAX_CUPS, url }),
  };
}

/** True where a canvas can encode an image; without it "Chia sẻ" is left out. */
function canEncodeCanvas(): boolean {
  return typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.toBlob === 'function';
}

/** Name of a rejected share() or import(): "AbortError", "NotAllowedError"… */
function errorName(err: unknown): string {
  return typeof err === 'object' && err !== null && 'name' in err ? String((err as { name: unknown }).name) : '';
}

/**
 * Week summary after the last week day: score, cups and cup reward, revenue
 * and stars against the goal, the figures against the week before (from week
 * 2), revenue per day with the best day marked, and next week's goal and shop
 * level. "Sang tuần N+1" (focused) starts the next week; "Ván mới" (two
 * clicks) and "Về màn hình chính" (also Esc) leave. A failed autosave adds one light line with
 * "Thử lại" above the buttons.
 */
export function createWeekEnd(actions: WeekEndActions): WeekEndScreen {
  const titleId = uid('week-t');
  const title = h('h3', { id: titleId, text: t('report.wk.title') });
  const sub = h('p', { class: 'rpt-sub' });
  const assisted = assistMark();
  const body = h('div', { class: 'rpt-body', attrs: { role: 'region', tabindex: '0', 'aria-label': t('report.wk.body') } });
  const save = h('div', { class: 'rpt-save wk-save', attrs: { 'data-save': '' } });
  let saveStatus: SaveStatus | null = null;
  // The ok line only answers a "Thử lại"; the Daily Report already said it was saved.
  let retried = false;
  const nextLabel = h('span', { text: t('report.wk.next') });
  const next = h('button', { class: 'btn btn-primary btn-lg', attrs: { type: 'button', 'data-action': 'next-week' }, on: { click: () => actions.onNextWeek() } }, icon('i-next-day'), nextLabel);
  // "Ván mới" drops the running game: the first click arms it for REPLAY_CONFIRM_MS and names the
  // game it drops, the second starts a new one. A ghost button the size of Về màn hình chính (UX-609).
  const replayLabel = h('span', { class: 'rpt-btn-text', text: t('report.wk.replay') });
  const replay = h('button', { class: 'btn btn-ghost', attrs: { type: 'button', 'data-action': 'replay', 'aria-label': t('report.wk.replay') } }, icon('i-retry'), replayLabel);
  let replayTimer: ReturnType<typeof setTimeout> | null = null;
  const disarmReplay = (): void => {
    if (replayTimer !== null) clearTimeout(replayTimer);
    replayTimer = null;
    replay.removeAttribute('data-armed');
    replayLabel.textContent = t('report.wk.replay');
    replay.setAttribute('aria-label', t('report.wk.replay'));
  };
  replay.addEventListener('click', () => {
    if (replayTimer === null) {
      replay.setAttribute('data-armed', '');
      const armed = t('report.wk.replayArmed', { shop: actions.getState()?.shopName ?? '' });
      replayLabel.textContent = armed;
      replay.setAttribute('aria-label', armed);
      replayTimer = setTimeout(disarmReplay, REPLAY_CONFIRM_MS);
      return;
    }
    disarmReplay();
    actions.onReplay();
  });
  // Named by aria-label too: a phone held landscape shows it as its icon only (report.css), so the row fits.
  const menu = h(
    'button',
    { class: 'btn btn-secondary', attrs: { type: 'button', 'data-action': 'menu', 'aria-label': t('report.wk.menu') }, on: { click: () => actions.onMenu() } },
    icon('i-home'),
    h('span', { class: 'rpt-btn-text', text: t('report.wk.menu') }),
  );
  // "Chia sẻ" (#135): the card module loads on the first click (its own chunk).
  // `shown` counts the openings, so a card that finishes after the screen
  // closed or moved to another week is dropped. `ready` keeps a drawn card
  // the browser would not share without a fresh click, for that same week.
  const shareNote = h('span', { class: 'wk-share-note', attrs: { role: 'status', 'data-line': 'share' } });
  const shareBtn = h(
    'button',
    { class: 'btn btn-secondary', attrs: { type: 'button', 'data-action': 'share', 'aria-label': t('report.wk.shareLabel') }, on: { click: () => void shareWeek() } },
    icon('i-social'),
    h('span', { text: t('report.wk.share') }),
  );
  const share = canEncodeCanvas() ? h('span', { class: 'wk-share', attrs: { 'data-block': 'share' } }, shareBtn, shareNote) : null;
  let shown = 0;
  let busy = false;
  let ready: { key: string; file: File } | null = null;
  const setBusy = (on: boolean): void => {
    busy = on;
    // aria-disabled, not disabled: the button keeps keyboard focus while the card is drawn.
    if (on) {
      shareBtn.setAttribute('aria-busy', 'true');
      shareBtn.setAttribute('aria-disabled', 'true');
    } else {
      shareBtn.removeAttribute('aria-busy');
      shareBtn.removeAttribute('aria-disabled');
    }
  };
  const note = (text: string, error = false): void => {
    shareNote.textContent = text;
    shareNote.classList.toggle('is-error', error);
  };
  /** Still the screen, and the week, that the click was on. */
  const current = (at: number): boolean => at === shown && !el.hidden;

  async function shareWeek(): Promise<void> {
    if (busy) return;
    const state = actions.getState();
    const data = state ? weekCardData(state) : null;
    if (!data) return;
    const key = JSON.stringify(data);
    const at = shown;
    if (ready?.key === key) {
      const file = ready.file;
      ready = null;
      await deliver(file, data, key, at, true);
      return;
    }
    ready = null;
    setBusy(true);
    note(t('report.wk.shareBusy'));
    let file: File;
    try {
      const { renderWeekCard } = await import('../share/weekCard');
      const blob = await renderWeekCard(data);
      file = new File([blob], data.fileName, { type: 'image/png' });
    } catch {
      setBusy(false);
      if (current(at)) note(t('report.wk.shareFailed'), true);
      return;
    }
    setBusy(false);
    if (!current(at)) return;
    await deliver(file, data, key, at, false);
  }

  /**
   * The share sheet where the browser takes image files (Web Share Level 2),
   * else a download. Cancelling the sheet says nothing. A share refused for
   * lack of a fresh click keeps the card for the next click; refused again,
   * or failing any other way, the card downloads instead.
   */
  async function deliver(file: File, data: WeekCardData, key: string, at: number, again: boolean): Promise<void> {
    const files = [file];
    let canShare = false;
    try {
      canShare = typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files });
    } catch {
      canShare = false;
    }
    if (canShare) {
      setBusy(true);
      try {
        await navigator.share({ files, text: data.shareText });
        if (current(at)) note('');
        return;
      } catch (err) {
        const name = errorName(err);
        if (name === 'AbortError') {
          if (current(at)) note('');
          return;
        }
        if (name === 'NotAllowedError' && !again) {
          if (!current(at)) return;
          ready = { key, file };
          note(t('report.wk.shareReady'));
          return;
        }
      } finally {
        setBusy(false);
      }
      if (!current(at)) return;
    }
    if (downloadBlob(file, data.fileName, dialog)) note(t('report.wk.shareSaved', { file: data.fileName }));
    else note(t('report.wk.shareNoDownload'), true);
  }

  const dialog = h(
    'div',
    { class: 'rpt-dialog' },
    h('div', { class: 'rpt-head' }, h('span', { class: 'rpt-head-icon' }, icon('i-trophy', { size: 32 })), h('div', { class: 'rpt-head-text' }, title, sub, assisted.el)),
    body,
    h('div', { class: 'rpt-foot' }, save, h('div', { class: 'rpt-foot-actions wk-foot-actions' }, menu, replay, next)),
  );

  function renderSave(): void {
    const state = actions.getState();
    // A status from another day (or another game) is stale: say nothing.
    const day = state ? (state.lastReport?.day ?? state.day) : null;
    if (saveStatus === null || saveStatus.day !== day || (saveStatus.ok && !retried)) {
      setChildren(save);
      save.className = 'rpt-save wk-save';
      save.removeAttribute('role');
      return;
    }
    if (saveStatus.ok) {
      save.className = 'rpt-save wk-save';
      save.setAttribute('role', 'status');
      setChildren(save, icon('i-ok'), t('report.wk.saved', { day: saveStatus.day, at: formatSavedAt(saveStatus.savedAt) }));
      return;
    }
    save.className = 'rpt-save wk-save is-error';
    save.setAttribute('role', 'alert');
    const retry = actions.onRetrySave;
    setChildren(
      save,
      h('p', {}, icon('i-warning'), t('report.wk.saveFailed', { day: saveStatus.day })),
      retry
        ? h(
            'button',
            {
              class: 'btn btn-secondary btn-sm',
              attrs: { type: 'button', 'data-action': 'retry-save' },
              on: {
                click: () => {
                  retried = true;
                  saveStatus = retry();
                  renderSave();
                  if (saveStatus.ok) next.focus();
                },
              },
            },
            icon('i-retry'),
            t('report.wk.saveRetry'),
          )
        : null,
    );
  }

  const el = screenLayer(dialog, { variant: 'scrim', modal: true, label: t('report.wk.title') });
  el.classList.add('rpt-layer');
  el.setAttribute('data-screen', 'weekEnd');
  el.setAttribute('aria-labelledby', titleId);
  el.removeAttribute('aria-label');
  return {
    el,
    onShow: () => {
      disarmReplay();
      shown++;
      note('');
      const state = actions.getState();
      const result = state?.week?.result;
      const index = state ? weekIndex(state) : 1;
      title.textContent = t('report.wk.titleN', { n: index });
      nextLabel.textContent = t('report.wk.nextN', { n: index + 1 });
      const start = state?.week?.startedDay;
      sub.textContent = state
        ? `${t('report.wk.sub', { shop: state.shopName, run: runName(state) })}${start !== undefined ? t('report.wk.days', { from: start, to: start + state.week!.length - 1 }) : ''}`
        : '';
      assisted.show(result?.assisted === true);
      if (!state || !result) {
        setChildren(body);
      } else if (isSandbox(state)) {
        // Chơi tự do (#136): no goal, cups or reward, only how the week went.
        const compare = weekCompare(state);
        setChildren(
          body,
          h('p', { class: 'intro intro-icon', attrs: { 'data-week-sandbox': '' } }, icon('i-info', { size: 16 }), h('span', { text: sandboxRulesText() })),
          compare && compare.current.index === index ? compareBlock(compare) : null,
          daysBlock(result, bestDay(state)?.weekDay ?? null, start),
        );
      } else {
        // The archive's last row is this week once it is scored; week 1 has nothing to compare with.
        const compare = weekCompare(state);
        setChildren(
          body,
          // Only what closeDay actually paid; v2 weeks have no reward and show none.
          scoreBlock(result, result.reward ?? 0, share),
          result.street ? streetSection(result, result.street, compare && compare.current.index === index ? compare : null) : null,
          scoreDetail(state, result),
          h('div', { class: 'rpt-grid wk-grid' }, revenueBlock(result), profitBlock(result, state.difficulty), starsBlock(result)),
          compare && compare.current.index === index ? compareBlock(compare) : null,
          daysBlock(result, bestDay(state)?.weekDay ?? null, start),
          challengeSection(state),
          nextWeekBlock(state, index),
          weekOneBlock(state, result, index),
          lateHintsBlock(state, result, index),
        );
      }
      renderSave();
    },
    setSaveStatus(status) {
      saveStatus = status;
      retried = false;
      renderSave();
    },
    initialFocus: () => next,
    onEscape: () => {
      actions.onMenu();
      return true;
    },
  };
}
