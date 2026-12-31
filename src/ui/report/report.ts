import { isSandbox } from '../../sim/custom';
import { levelDef } from '../../sim/data/levels';
import { getMenuItem } from '../../sim/data/menu';
import { NAMED_GUESTS } from '../../sim/data/namedGuests';
import { milestoneAt, regularBookEntry } from '../../sim/data/regularMilestones';
import { regularById } from '../../sim/data/regulars';
import { UNIFORMS } from '../../sim/data/uniforms';
import { DAY_EVENTS, WEEK_LENGTH } from '../../sim/data/week';
import { debtLimit } from '../../sim/economy';
import { FRIEND_VISITS } from '../../sim/namedGuests';
import { tomorrowUnlocks } from '../../sim/progression';
import { dayCompare, weekToDate, type StatDelta, type WeekToDate } from '../../sim/stats';
import type { Command, DailyReport, DayEventId, DayPlan, GameState, InsightPanel, MenuItemId, Mission, NamedGuestId, SuggestionKind, Unlocks, UpgradeId, Weather } from '../../sim/types';
import { tomorrowPlan } from '../../sim/week';
import { formatMessage, formatNumber } from '../../i18n/format';
import type { MessageKey } from '../../i18n/vi';
import { assistMark } from '../core/assist';
import { h, setChildren, trapFocus, Watcher, type Child } from '../core/dom';
import { formatSavedAt } from '../core/format';
import { namedGuestName } from '../core/guestNames';
import { currentLocale, t } from '../core/i18n';
import { money as moneyText, rating } from '../core/l10n';
import { itemName, levelName, runName, uniformName, upgradeName } from '../core/names';
import { objectInText } from '../core/objectNames';
import { regularName } from '../core/regularNames';
import { DAY_EVENT_ICONS, LEVEL_ICON, MENU_ICONS, MISSION_ICON, UPGRADE_ICONS, WEATHER_ICONS } from '../core/iconMap';
import { icon, type IconId } from '../core/icons';
import { DAY_EVENT_LABELS, debtHints, debtWarning, percent } from '../hud/hud';
import { MISSION_META, missionValueText } from '../panels/tasks';
import { dotJoin } from '../panels/widgets';
import { challengeStyleText, challengeView, weekGoalBlock, weekGoalView, type ChallengeView, type WeekGoalView } from '../weekGoal';
import { renderInsights } from './insights';
import { suggestionText } from './savedText';
import { fillReviews } from './reviews';

/** Newest reviews the summary once listed; reviews now live on the Đánh giá tab only. */
export const REPORT_RECENT_REVIEWS = 3;

/** Tips shown on the summary, one line each; the Chỉ số tab lists the rest. */
export const REPORT_TIPS = 1;

/** Best sellers named on the summary's goods line. */
export const REPORT_TOP_SELLERS = 3;

/** Why an autosave did not go through (#161): the footer names it, no toast does. */
export type SaveFault = 'invalid' | 'quota' | 'storage';

/** Result of a day's autosave, shown in the footer of that day's report; `fault` names why a failed one failed. */
export type SaveStatus = { day: number; ok: true; savedAt: number } | { day: number; ok: false; fault?: SaveFault };

/** The reason of a failed autosave as one sentence, in the current locale. */
export function saveFaultText(fault: SaveFault): string {
  if (fault === 'invalid') return `${t('screens.game.invalidSave')}.`;
  if (fault === 'quota') return t('screens.game.quotaSave');
  return t('screens.game.storageFault');
}

export type ReportTab = 'summary' | 'insights' | 'reviews';

/** Left-to-right tab order, for arrow-key navigation. */
const TAB_ORDER: readonly ReportTab[] = ['summary', 'insights', 'reviews'];

export interface DailyReportOptions {
  dispatch(cmd: Command): boolean;
  /** Tries the autosave again; the footer shows the returned status. */
  onRetrySave?(): SaveStatus;
  /** Opens a dock panel from an insight's action link or the "Ngày mai" card (the report closes first: next_day). */
  onOpenPanel?(panel: InsightPanel): void;
  /** The week is scored (state.week.result): the main button opens the week-end screen instead of next_day. */
  onWeekEnd?(): void;
  /** Anonymous counts (E-23): the day-1 report asks once, in its footer, while `ask()` is true. */
  consent?: ReportConsent;
}

/** The consent strip's hooks: whether to ask now, and the player's answer (applied and saved by the caller). */
export interface ReportConsent {
  ask(): boolean;
  choose(consent: 'yes' | 'no'): void;
}

/** The report day whose footer holds the consent strip. */
export const CONSENT_DAY = 1;
/** The strip's texts in Vietnamese, for tests; the strip reads report.consent.* with t(). */
export const CONSENT_QUESTION = formatMessage('vi', 'report.consent.question');
export const CONSENT_YES = formatMessage('vi', 'report.consent.yes');
export const CONSENT_NO = formatMessage('vi', 'report.consent.no');
/** UX-407: what is sent, under the question. Matches docs/reports/e23-goatcounter-optin.md (path and title of an event only). */
export const CONSENT_DETAIL = formatMessage('vi', 'report.consent.detail');
/** UX-407: the short status line that replaces the question once answered, and where to change it; read in the current locale. */
export const CONSENT_DONE: Readonly<Record<'yes' | 'no', string>> = labels({ yes: 'report.consent.doneYes', no: 'report.consent.doneNo' });

/** An object whose properties read catalogue `keys` in the current locale (#134). */
export function labels<K extends string>(keys: Readonly<Record<K, MessageKey>>): Readonly<Record<K, string>> {
  const out = {} as Record<K, string>;
  for (const k of Object.keys(keys) as K[]) Object.defineProperty(out, k, { enumerable: true, get: () => t(keys[k]) });
  return out;
}

export { suggestionText };

export interface DailyReportView {
  /** Full-screen overlay; append it to the #ui root. */
  readonly el: HTMLElement;
  /** Per-frame refresh. Shows the overlay while `visible` (needs a state); touches the DOM only when values change. */
  update(state: GameState | null, visible: boolean): void;
  /** null hides the save line (e.g. a game loaded straight into the report). */
  setSaveStatus(status: SaveStatus | null): void;
  showTab(tab: ReportTab): void;
  readonly tab: ReportTab;
  readonly visible: boolean;
  /** What this overlay holds that a rebuilt one (a new language, #134) must keep. */
  carry(): ReportCarry;
  /** Takes over `carry` of the overlay this one replaces: the save line, the open tab, the report already celebrated. */
  restore(carry: ReportCarry): void;
}

/** DailyReportView state that is not in the game state (#134 relocalize). */
export interface ReportCarry {
  tab: ReportTab;
  saveStatus: SaveStatus | null;
  /** The report whose level-up confetti already ran: it does not run again. */
  celebrated: DailyReport | null;
}

/** What the summary compares the day against (src/sim/stats.ts); null draws no comparison. */
export interface SummaryStats {
  deltas: readonly StatDelta[] | null;
  week: WeekToDate | null;
  /** Live week score (weekGoalView): the strip shows its three bars; absent or null keeps the revenue bar alone. */
  weekGoal?: WeekGoalView | null;
  /** Chơi tự do (#136): the week has no goal, so the strip keeps its label alone, with no bar, target or cups (#177). */
  sandbox?: boolean;
  /** The shop is counting down to bankruptcy (debtWarning); absent or null otherwise. */
  debt?: ReportDebt | null;
  /** The week's side challenge (challengeView); absent or null hides its line. */
  challenge?: ChallengeView | null;
  /** Regulars who reached a milestone of the Sổ khách quen on the report's day (reportMilestones). */
  milestones?: readonly ReportMilestone[];
  /** Named guests of the report's day (reportGuests). */
  guests?: readonly ReportGuest[];
  /** What the next day brings (reportTomorrow); absent or null leaves the "Ngày mai" card with its tip alone. */
  tomorrow?: ReportTomorrow | null;
}

/** The next day on the "Ngày mai" card (#213): what the week-1 calendar opens, its weather and event. */
export interface ReportTomorrow {
  unlocks: Unlocks;
  plan: DayPlan;
}

/** A regular who reached a milestone of the book on the report's day. */
export interface ReportMilestone {
  name: string;
  milestone: number;
  tickets: number;
}

/**
 * Milestones reached on `day`: a regular comes at most once a day, so one
 * whose last visit is that day and whose count is exactly a milestone reached
 * it then (reachMilestone in src/sim/customers.ts).
 */
export function reportMilestones(state: Pick<GameState, 'regulars'>, day: number): ReportMilestone[] {
  const out: ReportMilestone[] = [];
  for (const [id, seen] of Object.entries(state.regulars ?? {})) {
    if (seen.lastDay !== day) continue;
    const milestone = milestoneAt(id, seen.visits, seen.keptMilestones);
    const def = milestone ? regularBookEntry(id)?.milestones[milestone - 1] : undefined;
    const name = regularById(id) ? regularName(id) : undefined;
    if (def && name) out.push({ name, milestone, tickets: def.tickets });
  }
  return out;
}

/** A named guest (#246) of the report's day, and what comes of the visit. */
export interface ReportGuest {
  id: NamedGuestId;
  item: MenuItemId;
  /** 'gift': gave the shop an object today, a friend to come next; 'gift_only': the same from a guest whose friend has been here already. */
  next: 'tomorrow' | 'soon' | 'friend' | 'gift' | 'gift_only' | 'wait' | 'sold_out';
}

/** Named guests who came on `day`. A visit that went badly says so gently: they come back too. The visit that makes a friend of the shop says that. */
export function reportGuests(state: Pick<GameState, 'namedGuests' | 'today'>, day: number): ReportGuest[] {
  return NAMED_GUESTS.flatMap(({ id }): ReportGuest[] => {
    const seen = state.namedGuests?.[id];
    if (!seen || seen.lastDay !== day) return [];
    if (seen.last !== 'good') return [{ id, item: seen.item, next: seen.last }];
    if (state.today.day === day && state.today.guestGift === id) return [{ id, item: seen.item, next: seen.broughtFriend ? 'gift_only' : 'gift' }];
    return [{ id, item: seen.item, next: seen.good === FRIEND_VISITS ? 'friend' : seen.nextDay === day + 1 ? 'tomorrow' : 'soon' }];
  });
}

/** What the debt block at the top of Tổng kết states. */
export interface ReportDebt {
  money: number;
  limit: number;
  daysLeft: number;
  hints: readonly string[];
}

const NO_STATS: SummaryStats = { deltas: null, week: null };

/** The debt block's figures for a state, or null while debtWarning(state) is null. */
export function reportDebt(state: GameState): ReportDebt | null {
  const warning = debtWarning(state);
  return warning ? { money: state.money, limit: debtLimit(state), daysLeft: warning.daysLeft, hints: debtHints(state) } : null;
}

/**
 * The next day's unlocks and plan, read from the live state and not kept in
 * the report, so a report saved before #213 shows them too. Null for a game
 * without a week.
 */
export function reportTomorrow(state: GameState): ReportTomorrow | null {
  const plan = tomorrowPlan(state);
  return plan ? { unlocks: tomorrowUnlocks(state), plan } : null;
}

export type ResultKind = 'profit' | 'loss' | 'even' | 'none';

/** Headline of the report: profit, loss, break-even, or no customers at all. */
export function reportResult(r: DailyReport): { kind: ResultKind; label: string; value: string } {
  const value = signedMoney(r.profit);
  if (r.customersArrived === 0) return { kind: 'none', label: t('report.result.none'), value };
  if (r.profit > 0) return { kind: 'profit', label: t('report.result.profit'), value };
  if (r.profit < 0) return { kind: 'loss', label: t('report.result.loss'), value };
  return { kind: 'even', label: t('report.result.even'), value };
}

const RESULT_CLASS: Record<ResultKind, string> = { profit: '', loss: ' is-loss', even: ' is-none', none: ' is-none' };

/** Shape as well as colour: triangle up/down, equals, or people for an empty day. */
const RESULT_ICON: Record<ResultKind, IconId> = { profit: 'i-trend-up', loss: 'i-trend-down', even: 'i-equal', none: 'i-people' };

const TIP_ICON: Record<SuggestionKind, IconId> = {
  restock: 'i-inventory',
  hire_barista: 'i-people',
  hire_server: 'i-people',
  hire_cleaner: 'i-role-cleaner',
  marketing: 'i-marketing',
  upgrade: 'i-upgrades',
};

/** The dock panel that acts on each tip (#164); a kind left out gets no button on the "Ngày mai" card. */
export const TIP_PANEL: Readonly<Partial<Record<SuggestionKind, InsightPanel>>> = {
  restock: 'inventory',
  hire_barista: 'staff',
  hire_server: 'staff',
  hire_cleaner: 'staff',
  marketing: 'marketing',
  upgrade: 'upgrades',
};

const PANEL_NAME: Record<InsightPanel, MessageKey> = {
  menu: 'report.panel.menu',
  staff: 'report.panel.staff',
  upgrades: 'report.panel.upgrades',
  inventory: 'report.panel.inventory',
  marketing: 'report.panel.marketing',
};

function signedMoney(amount: number): string {
  return amount > 0 ? `+${moneyText(amount)}` : moneyText(amount);
}

function statRow(label: string, value: string, tone: 'pos' | 'neg' | '' = '', total = false): HTMLElement {
  return h('div', { class: `rpt-stat${total ? ' is-total' : ''}` }, h('dt', { text: label }), h('dd', { class: tone, text: value }));
}

function cost(amount: number): string {
  return amount > 0 ? moneyText(-amount) : moneyText(0);
}

/** Small heading of a block in the flat summary. */
function cap(iconId: IconId, ...title: Child[]): HTMLElement {
  return h('h4', { class: 'rpt-cap' }, icon(iconId, { size: 16 }), ...title);
}

function muted(text: string): HTMLElement {
  return h('p', { class: 'rpt-muted', text });
}

/** Label with a leading icon, for buttons and tabs. */
function labelled(iconId: IconId, text: string): (Node | string)[] {
  return [icon(iconId), text];
}

/** A tab's icon and word; the word is its own element so a phone held landscape at a larger "Cỡ chữ" can draw the icon only (report.css). */
function tabLabel(iconId: IconId, text: string): Node[] {
  return [icon(iconId), h('span', { class: 'rpt-tab-text', text })];
}

/** Footer button label: icon + text, named by aria-label too, so the phone layout can show the secondary one as an icon only. */
function footLabel(btn: HTMLElement, iconId: IconId, text: string): void {
  btn.setAttribute('aria-label', text);
  setChildren(btn, icon(iconId), h('span', { class: 'rpt-btn-text', text }));
}

/**
 * A row that folds its block on a phone (#164): `head` is a button (title,
 * summary on the right, chevron) shown at ≤ 640 px only, `body` the block,
 * folded until the head is pressed. From 641 px report.css hides the head
 * and lays the body out as if it were not there (display: contents), so the
 * wide summary keeps its columns. The body stays in the DOM while folded.
 */
function foldParts(id: string, iconId: IconId, title: string, summary: Child): { head: HTMLElement; body: HTMLElement } {
  const bodyId = `rpt-fold-${id}`;
  const head = h(
    'button',
    { class: 'rpt-fold-head', attrs: { type: 'button', 'aria-expanded': 'false', 'aria-controls': bodyId, 'data-fold-head': id } },
    icon(iconId, { size: 16 }),
    h('span', { class: 'rpt-fold-title', text: title }),
    h('span', { class: 'rpt-fold-sum' }, summary),
    h('span', { class: 'rpt-fold-chev' }, icon('i-chevron-down', { size: 16 })),
  );
  const body = h('div', { class: 'rpt-fold-body', id: bodyId });
  head.addEventListener('click', () => head.setAttribute('aria-expanded', String(head.getAttribute('aria-expanded') !== 'true')));
  return { head, body };
}

/** foldParts around `children`, in a section of its own. */
function fold(id: string, iconId: IconId, title: string, summary: Child, ...children: Child[]): HTMLElement {
  const { head, body } = foldParts(id, iconId, title, summary);
  setChildren(body, ...children);
  return h('section', { class: 'rpt-fold', attrs: { 'data-fold': id } }, head, body);
}

// ── Figures: profit, revenue, customers, stars with their change ────────────

type FigureId = 'profit' | 'revenue' | 'customersServed' | 'stars';
type DeltaDir = 'up' | 'down' | 'flat';

const DELTA_ICON: Record<DeltaDir, IconId> = { up: 'i-trend-up', down: 'i-trend-down', flat: 'i-equal' };

/** A change rounded to what the cell shows (whole đồng and customers, a tenth of a star), signed. */
function deltaView(id: FigureId, delta: number): { dir: DeltaDir; text: string } {
  const shown = id === 'stars' ? Math.round(delta * 10) / 10 : Math.round(delta);
  if (shown === 0) return { dir: 'flat', text: '0' };
  const dir: DeltaDir = shown > 0 ? 'up' : 'down';
  const sign = shown > 0 ? '+' : '−';
  if (id === 'profit' || id === 'revenue') return { dir, text: signedMoney(shown) };
  if (id === 'stars') return { dir, text: `${sign}${rating(Math.abs(shown))}` };
  return { dir, text: `${sign}${Math.abs(shown)}` };
}

/** "▲ +120.000đ so hôm qua" as icon + number + label; higher is better for every figure shown. */
function deltaLine(id: FigureId, delta: number | null, vs: 'yesterday' | 'week'): HTMLElement | null {
  if (delta === null) return null;
  const { dir, text } = deltaView(id, delta);
  return h(
    'span',
    { class: `rpt-fig-delta is-${dir}`, attrs: { 'data-vs': vs, 'data-delta': dir } },
    icon(DELTA_ICON[dir], { size: 16 }),
    h('b', { text }),
    // The phone result card shows the change only (report.css): the words go.
    h('span', { class: 'rpt-fig-vs', text: ` ${t(vs === 'yesterday' ? 'report.vs.yesterday' : 'report.vs.week')}` }),
  );
}

/** Days of the week so far (today included) before the change against the week average shows. */
export const WEEK_AVG_MIN_DAYS = 3;

function figure(
  id: FigureId,
  label: (Node | string)[],
  value: string,
  sub: string | null,
  stats: SummaryStats,
  attrs: Record<string, string> = {},
  tone = '',
): HTMLElement {
  const d = stats.deltas?.find((s) => s.id === id);
  // Before week day 3 the week average is at most yesterday again: no "so TB tuần" then.
  const weekAvg = stats.week && stats.week.days < WEEK_AVG_MIN_DAYS ? null : (d?.vsWeekAvg ?? null);
  // Every cell keeps the sub row (empty for Lãi and Doanh thu) so the changes of all four start on one line.
  return h(
    'div',
    { class: `rpt-fig${tone}`, attrs: { 'data-fig': id, ...attrs } },
    h('span', { class: 'rpt-fig-label' }, ...label),
    h('span', { class: 'rpt-fig-value', text: value }),
    sub ? h('span', { class: 'rpt-fig-sub', text: sub }) : h('span', { class: 'rpt-fig-sub', attrs: { 'aria-hidden': 'true', 'data-empty': '' } }),
    h('span', { class: 'rpt-fig-deltas' }, deltaLine(id, d?.vsYesterday ?? null, 'yesterday'), deltaLine(id, weekAvg, 'week')),
  );
}

/**
 * Figures that went the wrong way (#164), painted red on the phone result
 * card: customers who left, stars below the start of the day (as shown, to a
 * tenth), revenue below yesterday's.
 */
export function badFigures(r: DailyReport, stats: SummaryStats): ReadonlySet<FigureId> {
  const bad = new Set<FigureId>();
  if (r.customersLost > 0) bad.add('customersServed');
  if (Math.round(r.ratingEnd * 10) < Math.round(r.ratingStart * 10)) bad.add('stars');
  const revenue = stats.deltas?.find((d) => d.id === 'revenue')?.vsYesterday ?? null;
  if (revenue !== null && Math.round(revenue) < 0) bad.add('revenue');
  return bad;
}

function figures(r: DailyReport, stats: SummaryStats): HTMLElement {
  const result = reportResult(r);
  // A day's profit is no good news while the till is below zero: no green cell then.
  const tone = result.kind === 'profit' && r.money < 0 ? RESULT_CLASS.even : RESULT_CLASS[result.kind];
  const lost = r.customersLost > 0 ? t('report.fig.lost', { n: r.customersLost }) : '';
  const bad = badFigures(r, stats);
  const mark = (id: FigureId): Record<string, string> => (bad.has(id) ? { 'data-bad': '' } : {});
  // The tone is on the block too: on a phone the four cells are one result card in the profit's colour (#164).
  return h(
    'div',
    { class: `rpt-figs${tone}`, attrs: { 'data-block': 'figures' } },
    figure('profit', [icon(RESULT_ICON[result.kind], { size: 16 }), result.label], result.value, null, stats, { 'data-result': result.kind }, ` is-result${tone}`),
    figure('revenue', [icon('i-coin', { size: 16 }), t('report.fig.revenue')], moneyText(r.revenue), null, stats, mark('revenue')),
    figure('customersServed', [icon('i-people', { size: 16 }), t('report.fig.customers')], `${r.customersServed}/${r.customersArrived}`, `${t('report.fig.customersSub')}${lost}`, stats, { 'data-block': 'customers', ...mark('customersServed') }),
    figure('stars', [icon('i-star', { size: 16 }), t('report.fig.stars')], rating(r.ratingEnd), t('report.fig.starsStart', { stars: rating(r.ratingStart) }), stats, { 'data-block': 'rating', ...mark('stars') }),
  );
}

// ── Debt: money past the limit, days left, what to cut ──────────────────────

function debtBlock(d: ReportDebt): HTMLElement {
  return h(
    'section',
    { class: 'rpt-debt', attrs: { 'data-block': 'debt', role: 'alert' } },
    h('p', { class: 'rpt-debt-head' }, icon('i-warning'), h('b', { text: t('report.debt.daysLeft', { n: d.daysLeft }) })),
    h(
      'p',
      { class: 'rpt-debt-figs' },
      t('report.debt.money'),
      h('b', { attrs: { 'data-debt': 'money' }, text: moneyText(d.money) }),
      t('report.debt.limit'),
      h('b', { attrs: { 'data-debt': 'limit' }, text: moneyText(-d.limit) }),
    ),
    d.hints.length ? h('ul', { class: 'rpt-debt-hints' }, ...d.hints.map((t) => h('li', { text: t }))) : null,
  );
}

// ── Week progress ───────────────────────────────────────────────────────────

/** The week day and, with a live goal, its revenue, profit and stars bars; otherwise the revenue bar alone. */
function weekStrip(w: WeekToDate, goal?: WeekGoalView | null, sandbox = false): HTMLElement {
  const label = () => h('span', { class: 'rpt-week-label' }, icon('i-trophy', { size: 16 }), h('b', { text: t('report.week.label', { n: w.index }) }), t('report.week.day', { day: w.days, days: WEEK_LENGTH }));
  if (sandbox) return h('div', { class: 'rpt-week', attrs: { 'data-block': 'week' } }, label());
  if (goal) {
    // On a phone the three bars fold under one line: "Tuần 1 · ngày 1/7", the revenue so far / its goal and a thin bar (#164).
    const revenue = goal.bars.find((b) => b.id === 'revenue');
    const { head, body } = foldParts(
      'week',
      'i-trophy',
      `${t('report.week.label', { n: w.index })}${t('report.week.day', { day: w.days, days: WEEK_LENGTH })}`,
      revenue ? `${moneyText(revenue.value)} / ${moneyText(revenue.target)}` : null,
    );
    if (revenue) {
      const fill = h('span', { class: 'rpt-bar-fill' });
      fill.setAttribute('style', `width:${Math.min(100, revenue.pct)}%`);
      head.append(h('span', { class: 'rpt-bar-track rpt-week-thin', attrs: { 'aria-hidden': 'true' } }, fill));
    }
    setChildren(body, weekGoalBlock(goal));
    return h(
      'div',
      { class: 'rpt-week is-goal', attrs: { 'data-block': 'week' } },
      head,
      h('span', { class: 'rpt-week-label' }, icon('i-trophy', { size: 16 }), h('b', { text: t('report.week.label', { n: w.index }) }), t('report.week.day', { day: w.days, days: WEEK_LENGTH })),
      body,
    );
  }
  const pct = Math.round(w.revenueProgress * 100);
  const fill = h('span', { class: 'rpt-bar-fill' });
  fill.setAttribute('style', `width:${Math.min(100, pct)}%`);
  return h(
    'div',
    { class: `rpt-week${pct >= 100 ? ' is-done' : ''}`, attrs: { 'data-block': 'week' } },
    h('span', { class: 'rpt-week-label' }, icon('i-trophy', { size: 16 }), h('b', { text: t('report.week.label', { n: w.index }) }), t('report.week.day', { day: w.days, days: WEEK_LENGTH })),
    h(
      'span',
      {
        class: 'rpt-bar-track rpt-week-track',
        attrs: { role: 'progressbar', 'aria-label': t('report.week.bar'), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.min(100, pct)) },
      },
      fill,
    ),
    h('span', { class: 'rpt-week-num' }, h('b', { text: moneyText(w.totals.revenue) }), t('report.week.goal', { goal: moneyText(w.goal.revenue), pct })),
  );
}

/**
 * "Thử thách: name · 150/400 · Thưởng +7 Tem · Mở kiểu Biển neon" under the
 * week strip. The words are one flex item that wraps inside, each "·" kept on
 * the line of the word before it (dotJoin), so no line starts with "·" (UX-612).
 */
function challengeLine(v: ChallengeView): HTMLElement {
  const status = v.done ? t('report.challenge.done') : v.failed ? t('report.challenge.failed') : t('report.challenge.reward', { n: v.tickets });
  const style = challengeStyleText(v);
  const name = t('report.challenge.name', { name: v.name });
  const cut = name.lastIndexOf(' ') + 1;
  return h(
    'p',
    { class: 'rpt-line rpt-challenge', attrs: { 'data-block': 'challenge', 'data-state': v.done ? 'done' : v.failed ? 'failed' : 'active' } },
    icon('i-sparkle', { size: 16 }),
    h(
      'span',
      { class: 'rpt-challenge-text' },
      cut > 0 ? h('b', { text: name.slice(0, cut) }) : null,
      h('span', { class: 'dot-keep' }, h('b', { text: name.slice(cut) }), ' ·'),
      ' ',
      ...dotJoin([`${v.value}/${v.target}`, status, ...(style ? [style] : [])]),
    ),
  );
}

// ── Money | missions, sellers, stock-outs ───────────────────────────────────

/** Cash rewards of the missions reached today, paid at the close on top of the profit (UX-509). */
function missionCash(r: DailyReport): number {
  return (r.missions ?? []).reduce((sum, m) => sum + (m.status === 'completed' ? m.rewardMoney : 0), 0);
}

/**
 * "Tiền: A → B" when the report knows the money the day began with, and the
 * part of the change that profit and mission rewards do not explain (stock
 * bought or used from before, upgrades, other rewards), named with its amount,
 * so the numbers on screen add up (UX-509). Old reports keep "Tiền hiện có".
 */
function cashLines(r: DailyReport, reward: number): HTMLElement[] {
  if (typeof r.moneyStart !== 'number' || !Number.isFinite(r.moneyStart)) {
    return [h('p', { class: 'rpt-muted rpt-cash' }, t('report.money.now'), h('b', { text: moneyText(r.money) }))];
  }
  const rest = r.money - r.moneyStart - r.profit - reward;
  // What the "chênh" on the money line is made of (UX-509).
  const why = t('report.money.restWhy');
  return [
    h(
      'p',
      { class: 'rpt-muted rpt-cash' },
      t('report.money.change'),
      h('b', { text: `${moneyText(r.moneyStart)} → ${moneyText(r.money)}` }),
      // One line with the cash, so a level-up day still fits 1280×720.
      rest === 0
        ? null
        : h(
            'span',
            { attrs: { 'data-block': 'money-rest', title: why } },
            t('report.money.rest', { amount: signedMoney(rest) }),
            // The sources show on a phone, where the summary scrolls; from 1024 px they are the title (report.css).
            h('span', { class: 'rpt-rest-why', text: ` (${why})` }),
          ),
    ),
  ];
}

function money(r: DailyReport): HTMLElement {
  const reward = missionCash(r);
  // Folded on a phone: "Thu chi" with the money the day ended on (#164).
  return fold(
    'money',
    'i-coin',
    t('report.money.title'),
    t('report.fold.money', { money: r.money }),
    h(
    'div',
    { class: 'rpt-col' },
    cap('i-coin', t('report.money.title')),
    h(
      'dl',
      { class: 'rpt-stats', attrs: { 'data-block': 'money' } },
      statRow(t('report.money.revenue'), `+${moneyText(r.revenue)}`, 'pos'),
      // A cost of 0 adds nothing to the sum: its row is left out, so the reward row fits (UX-509).
      r.ingredientCost > 0 ? statRow(t('report.money.ingredients'), cost(r.ingredientCost), 'neg') : null,
      r.wages > 0 ? statRow(t('report.money.wages'), cost(r.wages), 'neg') : null,
      r.marketingCost > 0 ? statRow(t('report.money.marketing'), cost(r.marketingCost), 'neg') : null,
      // Reports saved before rent existed have no rent line.
      typeof r.rent === 'number' && r.rent > 0 ? statRow(t('report.money.rent'), cost(r.rent), 'neg') : null,
      statRow(t('report.money.profit'), signedMoney(r.profit), r.profit > 0 ? 'pos' : r.profit < 0 ? 'neg' : '', true),
      reward > 0 ? statRow(t('report.money.missionReward'), `+${moneyText(reward)}`, 'pos') : null,
    ),
    ...cashLines(r, reward),
    typeof r.rentNext === 'number'
      ? h('p', { class: 'rpt-muted rpt-rent', attrs: { 'data-block': 'rent-next' } }, t('report.money.rentNext'), h('b', { text: moneyText(r.rentNext) }))
      : null,
    ),
  );
}

const MISSION_RESULT: Record<Mission['status'], { label: MessageKey; badge: string; icon: IconId }> = {
  completed: { label: 'report.mission.completed', badge: 'badge-ok', icon: 'i-ok' },
  failed: { label: 'report.mission.failed', badge: 'badge-warn', icon: 'i-warning' },
  active: { label: 'report.mission.active', badge: 'badge-neutral', icon: 'i-clock' },
};

/** "1/3 đạt · +208 KN": the folded Nhiệm vụ row's summary (#164), the "·" kept off a line start (UX-409); empty for a save without either. */
function missionsSummary(r: DailyReport): HTMLElement {
  const parts: string[] = [];
  if (r.missions?.length) parts.push(t('report.fold.missions', { done: r.missions.filter((m) => m.status === 'completed').length, n: r.missions.length }));
  if (typeof r.xpGained === 'number') parts.push(t('report.xp.gained', { n: r.xpGained }));
  return h('span', {}, ...dotJoin(parts));
}

/** Today's missions in a row that folds on a phone (#164). */
function missions(r: DailyReport): HTMLElement {
  return fold('missions', MISSION_ICON, t('report.missions.title'), missionsSummary(r), ...missionsBlock(r));
}

/** Today's missions, reached or missed, with their rewards, plus the XP earned. Old saves lack both. */
function missionsBlock(r: DailyReport): HTMLElement[] {
  const missions = r.missions;
  // UX-520: "KN" spelled out once here, with the part beyond the missions, so the numbers add up.
  const rest = xpBeyondMissions(r, missions ?? []);
  const xp =
    typeof r.xpGained === 'number'
      ? h(
          'span',
          { class: 'rpt-xp', attrs: { 'data-block': 'xp' } },
          ' · ',
          h('b', { text: t('report.xp.gained', { n: r.xpGained }) }),
          t('report.xp.open'),
          rest > 0 ? h('span', { attrs: { 'data-block': 'xp-rest' }, text: t('report.xp.rest', { n: rest }) }) : null,
          ')',
        )
      : null;
  if (!missions) return [cap(MISSION_ICON, t('report.missions.title'), xp), muted(t('report.missions.old'))];
  if (missions.length === 0) return [cap(MISSION_ICON, t('report.missions.title'), xp), muted(t('report.missions.none'))];
  return [
    cap(MISSION_ICON, t('report.missions.count', { done: missions.filter((m) => m.status === 'completed').length, n: missions.length }), xp),
    h(
      'ul',
      { class: 'rpt-list rpt-missions', attrs: { 'data-block': 'missions' } },
      ...missions.map((m) => {
        const meta = MISSION_META[m.id];
        const st = MISSION_RESULT[m.status];
        return h(
          'li',
          { class: 'rpt-mission', attrs: { 'data-mission': m.id, 'data-status': m.status } },
          h('span', { class: `badge ${st.badge}` }, icon(st.icon, { size: 16 }), t(st.label)),
          h('span', { class: 'rpt-strong rpt-mission-name', text: meta.title }),
          h('span', { class: `rpt-mission-reward${m.status === 'completed' ? '' : ' rpt-muted'}`, text: t('report.missions.reward', { xp: m.rewardXp, money: m.rewardMoney }) }),
          h('span', { class: 'rpt-muted rpt-mission-goal' }, ...(m.status === 'active' ? [meta.goal(m.target)] : dotJoin([missionValueText(m.id, m.progress), meta.goal(m.target)]))),
        );
      }),
    ),
  ];
}

/**
 * The KN of the day beyond the missions reached (served customers, good
 * reviews), so the mission rewards and it add up to the total (UX-520); 0
 * without a total or when the missions account for all of it.
 */
function xpBeyondMissions(r: DailyReport, missions: readonly Mission[]): number {
  if (typeof r.xpGained !== 'number') return 0;
  return Math.max(0, r.xpGained - missions.reduce((sum, m) => sum + (m.status === 'completed' ? m.rewardXp : 0), 0));
}

function topSellers(r: DailyReport): Child[] {
  const top = r.topSellers.slice(0, REPORT_TOP_SELLERS);
  if (top.length === 0) return [h('b', { text: t('report.top.label') }), h('span', { class: 'rpt-muted', text: t('report.top.none') })];
  return [
    h('b', { text: t('report.top.label') }),
    h(
      'ol',
      { class: 'rpt-inline', attrs: { 'data-block': 'top' } },
      ...top.map((seller) => {
        const item = getMenuItem(seller.id);
        return h(
          'li',
          { attrs: { 'data-item': seller.id } },
          icon(MENU_ICONS[seller.id], { size: 16 }),
          `${itemName(seller.id)} `,
          h('b', { text: t(item.category === 'food' ? 'report.top.pieces' : 'report.top.cups', { n: seller.qty }) }),
        );
      }),
    ),
  ];
}

function outOfStock(r: DailyReport): HTMLElement {
  if (r.outOfStock.length === 0) return h('span', { class: 'rpt-goods-out' }, h('b', { text: t('report.out.label') }), h('span', { class: 'rpt-muted', text: t('report.out.none') }));
  return h(
    'span',
    { class: 'rpt-goods-out is-warn' },
    icon('i-error', { size: 16 }),
    h('b', { text: t('report.out.label') }),
    h(
      'ul',
      { class: 'rpt-inline', attrs: { 'data-block': 'out' } },
      ...r.outOfStock.map((id) => h('li', { class: 'rpt-out', attrs: { 'data-item': id } }, icon(MENU_ICONS[id], { size: 16 }), itemName(id))),
    ),
  );
}

/** "Chị Sương thích Latte, mai quay lại." (#246), one line per guest, right under the figures. */
/** The icon of a line that is not about the drink. */
const GUEST_ICONS: Partial<Record<ReportGuest['next'], IconId>> = { friend: 'i-thumb-up', gift: 'i-thumb-up', gift_only: 'i-thumb-up', wait: 'i-clock' };

/** One line per named guest; every text starts with the name, which stands bold. */
function guestsBand(list: readonly ReportGuest[]): HTMLElement {
  return h(
    'div',
    { class: 'rpt-guests', attrs: { 'data-block': 'guests' } },
    ...list.map((g) => {
      const name = namedGuestName(g.id);
      const text = t(`report.guests.${g.next}`, { name, item: itemName(g.item), gift: objectInText(g.id) });
      return h('p', { attrs: { 'data-guest': g.id } }, icon(GUEST_ICONS[g.next] ?? MENU_ICONS[g.item], { size: 16 }), h('span', {}, h('b', { text: name }), text.slice(name.length)));
    }),
  );
}

/** "Sổ khách quen: Cô Lan mốc 1 +1 Tem, …": the day's milestones as one line of text. */
function milestonesLine(list: readonly ReportMilestone[]): HTMLElement {
  return h(
    'p',
    { class: 'rpt-line rpt-milestones', attrs: { 'data-block': 'milestones' } },
    h('b', { text: t('report.milestones.label') }),
    h(
      'ul',
      { class: 'rpt-inline' },
      ...list.map((m) => h('li', { attrs: { 'data-milestone': String(m.milestone) } }, icon('i-face-happy', { size: 16 }), t('report.milestones.item', { name: m.name, n: m.milestone }), h('b', { text: t('report.tickets', { n: m.tickets }) }))),
    ),
  );
}

/**
 * #133: "Sự kiện: Khách đoàn (Đã nhận) → khoảng +320.000 đ so với Bỏ qua" for
 * today's new day event. An accepted decision always reads as about how much
 * more profit the day made than declining (closeDayEvent's estimate), never a
 * fee or takings on their own; a declined one moved nothing. A passive event
 * shows its day-score stars and any Tem, joined by " / ".
 */
export function eventResultText(e: NonNullable<DailyReport['event']>): string {
  if (e.decision === 'accepted') return t('report.event.money', { amount: signedMoney(e.money) });
  const parts: string[] = [];
  // The minus sign of formatMoney (U+2212), so money and stars read alike.
  if (e.stars !== 0) parts.push(`${e.stars > 0 ? '+' : '\u2212'}${formatNumber(currentLocale(), Math.abs(e.stars))}★`);
  if (e.tickets) parts.push(t('report.tickets', { n: e.tickets }));
  return parts.length > 0 ? parts.join(' / ') : t('report.event.none');
}

const DECISION_TEXT = labels({ accepted: 'report.event.accepted', declined: 'report.event.declined' });

function eventLine(e: NonNullable<DailyReport['event']>): HTMLElement {
  const name = e.decision ? `${DAY_EVENT_LABELS[e.id]} (${DECISION_TEXT[e.decision]})` : DAY_EVENT_LABELS[e.id];
  return h(
    'p',
    { class: 'rpt-line', attrs: { 'data-block': 'event', 'data-event': e.id } },
    icon(DAY_EVENT_ICONS[e.id], { size: 16 }),
    h('b', { text: t('report.event.label') }),
    `${name} → ${eventResultText(e)}`,
  );
}

/** "Latte 13 ly": the best seller, the folded Bán chạy row's summary (#164). */
function goodsSummary(r: DailyReport): string {
  const top = r.topSellers[0];
  if (!top) return t('report.top.none');
  return `${itemName(top.id)} ${t(getMenuItem(top.id).category === 'food' ? 'report.top.pieces' : 'report.top.cups', { n: top.qty })}`;
}

/** Best sellers, then stock-outs, as two items with no "·" between them to be left at a line end (UX-514); folded on a phone (#164). */
function goodsLine(r: DailyReport): HTMLElement {
  return fold(
    'goods',
    'i-cup',
    t('report.fold.goods'),
    goodsSummary(r),
    h(
      'div',
      { class: 'rpt-goods', attrs: { 'data-block': 'goods' } },
      h('p', { class: 'rpt-line' }, ...topSellers(r)),
      h('p', { class: 'rpt-line' }, outOfStock(r)),
    ),
  );
}

const WEATHER_TEXT: Readonly<Record<Weather, string>> = labels({ sunny: 'report.tips.weather.sunny', rainy: 'report.tips.weather.rainy', hot: 'report.tips.weather.hot' });

const EVENT_TEXT: Readonly<Record<Exclude<DayEventId, 'none'>, MessageKey>> = {
  grand_opening: 'report.tips.event.grand_opening',
  fair: 'report.tips.event.fair',
  supplier_hike: 'report.tips.event.supplier_hike',
  power_cut: 'report.tips.event.power_cut',
  influencer: 'report.tips.event.influencer',
  health_inspection: 'report.tips.event.health_inspection',
  group_booking: 'report.tips.event.group_booking',
  street_festival_stall: 'report.tips.event.street_festival_stall',
  bulk_offer: 'report.tips.event.bulk_offer',
};

/** "Trời nóng, giá nhập +25%": the weather, then the event unless it is a plain day. The percent comes from DAY_EVENTS. */
export function dayPlanText({ weather, event }: Pick<DayPlan, 'weather' | 'event'>): string {
  if (event === 'none') return WEATHER_TEXT[weather];
  const { arrivalMult, ingredientPriceMult } = DAY_EVENTS[event];
  return `${WEATHER_TEXT[weather]}, ${t(EVENT_TEXT[event], { pct: percent(event === 'supplier_hike' ? ingredientPriceMult : arrivalMult) })}`;
}

/** #213: the lines above the tip: what opens (left out when nothing does), then the weather and event. After the last week day the card is about next week, so the plan names its day. */
function tomorrowLines({ unlocks, plan }: ReportTomorrow, day: number, weekEnded: boolean): HTMLElement[] {
  const chips = [...unlocks.menu.map(menuChip), ...[...unlocks.tools, ...unlocks.upgrades].map(upgradeChip)];
  const text = dayPlanText(plan);
  return [
    ...(chips.length > 0
      ? [
          h(
            'div',
            { class: 'rpt-opens', attrs: { 'data-block': 'tomorrow-unlocks' } },
            h('b', { text: t('report.tips.unlocks') }),
            h('ul', { class: 'rpt-opens-list', attrs: { 'aria-label': t('report.tips.unlocks') } }, ...chips.map((c) => h('li', {}, chipEl(c)))),
          ),
        ]
      : []),
    h(
      'p',
      { class: 'rpt-tip', attrs: { 'data-block': 'tomorrow-plan', 'data-weather': plan.weather, 'data-event': plan.event } },
      icon(WEATHER_ICONS[plan.weather], { size: 16 }),
      h('span', { text: weekEnded ? t('report.tips.dayAhead', { day, plan: text }) : text }),
    ),
  ];
}

/**
 * The "Ngày mai" card: what opens tomorrow, its weather and event (#213),
 * then one tip, wrapped whole (UX-519); the Chỉ số tab has the rest. #164: second on a phone, under the result
 * card, with a button that starts the next day and opens the panel the tip
 * names. No button for a tip without a panel, or once the week is scored
 * (`onOpenPanel` null: the main button leads to the week end).
 */
function suggestions(r: DailyReport, weekEnded: boolean, tomorrow: ReportTomorrow | null, onOpenPanel: ((panel: InsightPanel) => void) | null = null): HTMLElement {
  const tips = r.suggestions.slice(0, REPORT_TIPS);
  const panel = tips[0] ? TIP_PANEL[tips[0].kind] : undefined;
  const go =
    panel && onOpenPanel && !weekEnded
      ? h(
          'button',
          { class: 'btn btn-secondary rpt-tip-go', attrs: { type: 'button', 'data-action': 'tip-panel', 'data-goto': panel }, on: { click: () => onOpenPanel(panel) } },
          icon(PANEL_ICON[panel]),
          h('span', { text: t('report.tips.go', { day: r.day + 1, panel: t(PANEL_NAME[panel]) }) }),
        )
      : null;
  return h(
    'div',
    { class: 'rpt-tips', attrs: { 'data-block': 'tomorrow' } },
    cap('i-tip', weekEnded ? t('report.tips.nextWeek') : t('report.tips.nextDay', { day: r.day + 1 })),
    h(
      'div',
      { class: 'rpt-tips-lines' },
      ...(tomorrow ? tomorrowLines(tomorrow, r.day + 1, weekEnded) : []),
      tips.length === 0
        ? muted(t('report.tips.none'))
        : h(
            'ol',
            { class: 'rpt-list', attrs: { 'data-block': 'tips' } },
            ...tips.map((s) => {
              const text = suggestionText(s);
              return h('li', { class: 'rpt-tip', attrs: { 'data-kind': s.kind, title: text } }, icon(TIP_ICON[s.kind], { size: 16 }), h('p', { text }));
            }),
          ),
    ),
    go,
  );
}

const PANEL_ICON: Record<InsightPanel, IconId> = { menu: 'i-menu', staff: 'i-people', upgrades: 'i-upgrades', inventory: 'i-inventory', marketing: 'i-marketing' };

/** Unlock chips the level-up card shows (one line from 1024 px); the rest is counted as "+N". */
export const LEVELUP_CHIPS = 3;
/** The badge's rpt-badge-pop length (report.css), then the one sideways shake (±BADGE_SHAKE_PX). */
export const BADGE_POP_MS = 400;
export const BADGE_SHAKE_MS = 300;
export const BADGE_SHAKE_PX = 3;
/** The shake's easing comes from --easing-standard; this is used if it cannot be read. */
export const BADGE_SHAKE_EASING = 'cubic-bezier(0.2, 0, 0, 1)';

type UnlockGroup = 'menu' | 'upgrades' | 'tools';
interface UnlockChip {
  id: string;
  name: string;
  icon: IconId;
}

const menuChip = (id: MenuItemId): UnlockChip => ({ id, name: itemName(id), icon: MENU_ICONS[id] });
const upgradeChip = (id: UpgradeId): UnlockChip => ({ id, name: upgradeName(id), icon: UPGRADE_ICONS[id] });

/** Icon and name of something that opens. The whole name shows (UX-519); the title keeps it too. */
function chipEl(c: UnlockChip): HTMLElement {
  return h('span', { class: 'rpt-unlock', attrs: { 'data-unlock': c.id, title: c.name } }, icon(c.icon, { size: 24 }), h('span', { class: 'rpt-unlock-name', text: c.name }));
}

/**
 * "Lên cấp N" card at the top of the summary: a level badge that pops in, the
 * new level's name, and what it unlocks as icon chips grouped Món mới /
 * Nâng cấp / Dụng cụ. A new uniform stands beside the
 * level's name: its toast waits for the morning and goes with the page (Nhận hàng, a closed tab). A status in place, not a modal. Null when the day
 * brought no level-up.
 */
export function levelUpBand(r: DailyReport): HTMLElement | null {
  const up = r.levelUp;
  if (!up) return null;
  const groups: [UnlockGroup, string, UnlockChip[]][] = [
    ['menu', t('report.levelUp.menu'), up.unlocks.menu.map(menuChip)],
    ['upgrades', t('report.levelUp.upgrades'), up.unlocks.upgrades.map(upgradeChip)],
    ['tools', t('report.levelUp.tools'), up.unlocks.tools.map(upgradeChip)],
  ];
  const total = groups.reduce((n, [, , chips]) => n + chips.length, 0);
  let room = LEVELUP_CHIPS;
  const items: HTMLElement[] = [];
  for (const [group, title, chips] of groups) {
    const shown = chips.slice(0, room);
    room -= shown.length;
    if (shown.length === 0) continue;
    items.push(
      h(
        'li',
        { class: 'rpt-unlock-group', attrs: { 'data-group': group } },
        h('b', { text: title }),
        ...shown.map(chipEl),
      ),
    );
  }
  const uniforms = UNIFORMS.filter((u) => u.unlockLevel === up.level).map((u) => uniformName(u.id));
  const hidden = total - (LEVELUP_CHIPS - room);
  if (hidden > 0) items.push(h('li', { class: 'rpt-unlock-more', attrs: { 'data-block': 'unlocks-more' }, text: `+${hidden}` }));
  return h(
    'div',
    { class: 'rpt-levelup', attrs: { role: 'status', 'data-block': 'level-up' } },
    h(
      'span',
      { class: 'rpt-levelup-badge', attrs: { 'aria-hidden': 'true', 'data-block': 'level-badge' } },
      icon(LEVEL_ICON, { size: 48 }),
      h('b', { class: 'rpt-levelup-num', text: String(up.level) }),
    ),
    h(
      'div',
      { class: 'rpt-levelup-text' },
      h('p', { class: 'rpt-levelup-title' }, h('b', { text: t('report.levelUp.title', { n: up.level }) }), `\u00a0· ${levelName(levelDef(up.level).level)}`, uniforms.length > 0 ? h('span', { attrs: { 'data-block': 'levelup-uniform' }, text: `\u00a0· ${t('report.levelUp.uniform', { names: uniforms.join(', ') })}` }) : null),
      items.length === 0
        ? h('span', { class: 'rpt-muted', text: t('report.levelUp.nothing') })
        : h('ul', { class: 'rpt-unlocks', attrs: { 'aria-label': t('report.levelUp.unlocks') } }, ...items),
    ),
  );
}

/** The OS asks for less motion, or the "Giảm chuyển động" setting forces it (html.reduce-motion). */
function reducedMotion(doc: Document): boolean {
  if (doc.documentElement.classList.contains('reduce-motion')) return true;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * The summary tab, rebuilt once per report: figures with their change, the
 * week so far and its side challenge, money | missions, a goods line and the
 * day's regular milestones, one tip. It fits a
 * 1280×720 window without scrolling. After the last week day the tip is for
 * next week.
 */
export function renderSummary(r: DailyReport, weekEnded = false, stats: SummaryStats = NO_STATS, onOpenPanel: ((panel: InsightPanel) => void) | null = null): HTMLElement[] {
  const band = levelUpBand(r);
  // #164: the "Ngày mai" card comes right after the figures, so a phone shows result, then tomorrow's fix; from 641 px report.css puts it last again.
  return [
    ...(stats.debt ? [debtBlock(stats.debt)] : []),
    ...(band ? [band] : []),
    figures(r, stats),
    suggestions(r, weekEnded, stats.tomorrow ?? null, onOpenPanel),
    // After "Ngày mai", which a phone must show without scrolling (#164); right under the figures from 641 px.
    ...(stats.guests?.length ? [guestsBand(stats.guests)] : []),
    ...(stats.week ? [weekStrip(stats.week, stats.weekGoal, stats.sandbox)] : []),
    ...(stats.challenge ? [challengeLine(stats.challenge)] : []),
    h(
      'div',
      { class: 'rpt-split' },
      money(r),
      h(
        'div',
        { class: 'rpt-col' },
        missions(r),
        goodsLine(r),
        ...(r.event ? [eventLine(r.event)] : []),
        ...(stats.milestones?.length ? [milestonesLine(stats.milestones)] : []),
      ),
    ),
  ];
}

/** Placeholder while the day's numbers are not in yet. */
function renderBusy(day: number): HTMLElement {
  return h(
    'div',
    { class: 'rpt-section rpt-busy', attrs: { role: 'status', 'data-block': 'busy' } },
    h('p', { class: 'rpt-busy-title' }, icon('i-busy'), h('b', { text: t('report.busy', { day }) })),
    h('span', { class: 'rpt-skel is-lg', attrs: { 'aria-hidden': 'true' } }),
    h('span', { class: 'rpt-skel', attrs: { 'aria-hidden': 'true' } }),
    h('span', { class: 'rpt-skel is-short', attrs: { 'aria-hidden': 'true' } }),
  );
}

/**
 * End-of-day overlay after the Daily Report of design/t237-cartoon: tabs
 * "Tổng kết", "Chỉ số" and "Đánh giá", the autosave status and "Sang ngày
 * mới" (next_day), or "Xem tổng kết tuần" once the week is scored. The
 * footer stays in view; only the tab body scrolls. UX-508: the footer holds
 * only the save line and the main button (the Đánh giá tab is the way to the
 * reviews); the day-1 consent strip sits at the end of Tổng kết.
 */
export function createDailyReport(options: DailyReportOptions): DailyReportView {
  const w = new Watcher<GameState>();
  let tab: ReportTab = 'summary';
  let shown = false;
  let saveStatus: SaveStatus | null = null;
  let day = 0;
  let weekEnded = false;
  let celebrated: DailyReport | null = null;
  let stopConfetti: (() => void) | null = null;
  let fxGen = 0;
  // A tab carried over from the overlay this one replaced; shown after the first render, which opens Tổng kết.
  let carriedTab: ReportTab | null = null;
  // #197: tabs still at the scroll offset of the report before this one (syncScroll).
  const stale = new Set<ReportTab>();

  const title = h('h3', { id: 'rpt-title' });
  const sub = h('p', { class: 'rpt-sub' });
  const assisted = assistMark();
  const summaryTab = h('button', { class: 'rpt-tab', id: 'rpt-tab-summary', attrs: { type: 'button', role: 'tab', 'aria-controls': 'rpt-summary', 'data-tab': 'summary' } }, ...tabLabel('i-chart', t('report.tab.summary')));
  const insightsTab = h('button', { class: 'rpt-tab', id: 'rpt-tab-insights', attrs: { type: 'button', role: 'tab', 'aria-controls': 'rpt-insights', 'data-tab': 'insights' } }, ...tabLabel('i-trend-up', t('report.tab.insights')));
  const reviewsTab = h('button', { class: 'rpt-tab', id: 'rpt-tab-reviews', attrs: { type: 'button', role: 'tab', 'aria-controls': 'rpt-reviews', 'data-tab': 'reviews' } });
  const summary = h('div', { class: 'rpt-body is-summary', id: 'rpt-summary', attrs: { role: 'tabpanel', 'aria-labelledby': 'rpt-tab-summary', tabindex: '0', 'aria-label': t('report.tab.summary') } });
  const insights = h('div', { class: 'rpt-body', id: 'rpt-insights', attrs: { role: 'tabpanel', 'aria-labelledby': 'rpt-tab-insights', tabindex: '0', 'aria-label': t('report.tab.insights') } });
  const reviews = h('div', { class: 'rpt-body', id: 'rpt-reviews', attrs: { role: 'tabpanel', 'aria-labelledby': 'rpt-tab-reviews', tabindex: '0', 'aria-label': t('report.tab.reviews') } });
  const tabButtons: Record<ReportTab, HTMLElement> = { summary: summaryTab, insights: insightsTab, reviews: reviewsTab };
  const tabPanels: Record<ReportTab, HTMLElement> = { summary, insights, reviews };

  const save = h('div', { class: 'rpt-save', attrs: { 'data-save': '' } });
  const nextBtn = h('button', { class: 'btn btn-primary btn-lg', attrs: { type: 'button', 'data-action': 'next-day' } });
  footLabel(nextBtn, 'i-next-day', t('report.nextDay'));
  // E-23 consent strip: a row at the end of Tổng kết (UX-508), not a dialog; "Sang ngày mới" works without an answer.
  const consentQuestionId = 'rpt-consent-q';
  const consentDetailId = 'rpt-consent-d';
  // UX-407: after an answer a one-line status (role=status, announced) says what was chosen and where to change it; it goes with the report.
  const consentStatus = h('p', { class: 'rpt-consent-status', hidden: true, attrs: { role: 'status', 'data-consent-status': '' } });
  const chooseConsent = (c: 'yes' | 'no'): void => {
    options.consent?.choose(c);
    consentStrip.hidden = true;
    setChildren(consentStatus, icon('i-ok', { size: 16 }), CONSENT_DONE[c]);
    consentStatus.hidden = false;
    nextBtn.focus();
  };
  const consentStrip = h(
    'div',
    {
      class: 'rpt-consent',
      hidden: true,
      attrs: { role: 'group', 'aria-labelledby': consentQuestionId, 'aria-describedby': consentDetailId, 'data-consent': '' },
    },
    h('div', { class: 'rpt-consent-text' }, h('p', { class: 'rpt-consent-q', id: consentQuestionId, text: t('report.consent.question') }), h('p', { class: 'rpt-consent-d', id: consentDetailId, text: t('report.consent.detail') })),
    h(
      'div',
      { class: 'rpt-consent-actions' },
      h('button', { class: 'btn btn-secondary', attrs: { type: 'button', 'data-action': 'consent-yes' }, on: { click: () => chooseConsent('yes') } }, t('report.consent.yes')),
      h('button', { class: 'btn btn-secondary', attrs: { type: 'button', 'data-action': 'consent-no' }, on: { click: () => chooseConsent('no') } }, t('report.consent.no')),
    ),
  );
  function syncConsent(): void {
    const want = shown && day === CONSENT_DAY && (options.consent?.ask() ?? false);
    if (consentStrip.hidden === want) consentStrip.hidden = !want;
    if (!shown && !consentStatus.hidden) consentStatus.hidden = true;
  }
  const backBtn = (): HTMLElement => h('button', { class: 'btn btn-secondary', attrs: { type: 'button' }, on: { click: () => showTab('summary') } }, ...labelled('i-chart', t('report.back')));

  summaryTab.addEventListener('click', () => showTab('summary'));
  insightsTab.addEventListener('click', () => showTab('insights'));
  reviewsTab.addEventListener('click', () => showTab('reviews'));
  nextBtn.addEventListener('click', () => (weekEnded ? options.onWeekEnd?.() : options.dispatch({ type: 'next_day' })));
  const tabs = h('div', { class: 'rpt-tabs', attrs: { role: 'tablist', 'aria-label': t('report.tabs') } }, summaryTab, insightsTab, reviewsTab);
  tabs.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const at = TAB_ORDER.indexOf(tab);
    const next = TAB_ORDER[(at + (e.key === 'ArrowRight' ? 1 : TAB_ORDER.length - 1)) % TAB_ORDER.length]!;
    showTab(next);
    tabButtons[next].focus();
  });

  const dialog = h(
    'div',
    { class: 'rpt-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'rpt-title' } },
    h('div', { class: 'rpt-head' }, h('span', { class: 'rpt-head-icon' }, icon('i-phase-close', { size: 32 })), h('div', { class: 'rpt-head-text' }, title, sub, assisted.el), tabs),
    summary,
    insights,
    reviews,
    h('div', { class: 'rpt-foot' }, save, h('div', { class: 'rpt-foot-actions' }, nextBtn)),
  );
  dialog.addEventListener('keydown', (e) => trapFocus(dialog, e));
  const el = h('div', { class: 'ui-screen is-scrim rpt-layer', hidden: true, attrs: { 'data-screen': 'report' } }, dialog);

  function showTab(next: ReportTab): void {
    tab = next;
    for (const name of TAB_ORDER) {
      tabButtons[name].setAttribute('aria-selected', String(name === next));
      tabButtons[name].tabIndex = name === next ? 0 : -1;
      tabPanels[name].hidden = name !== next;
    }
    syncScroll();
  }

  /**
   * A new report opens each tab at the top (#197). The browser ignores
   * scrollTop on a hidden element and gives the old offset back once it shows,
   * so a tab is reset when it is first seen, not when the report is filled.
   */
  function syncScroll(): void {
    if (!el.hidden && stale.delete(tab)) tabPanels[tab].scrollTop = 0;
  }

  function renderSave(): void {
    // A status from another day (or another game) is stale: say nothing rather than something wrong.
    if (saveStatus === null || saveStatus.day !== day) {
      setChildren(save);
      save.className = 'rpt-save';
      save.removeAttribute('role');
      save.removeAttribute('title');
      return;
    }
    if (saveStatus.ok) {
      save.className = 'rpt-save';
      save.setAttribute('role', 'status');
      // #164: a phone shows "Đã tự lưu ngày 1" only; the time is in the line's title and in Tải game.
      const at = t('report.savedAt', { at: formatSavedAt(saveStatus.savedAt) });
      // One flex item for the words and the time: a wrap breaks inside the words, so no line starts with " · " (#166).
      setChildren(save, icon('i-ok'), h('span', { class: 'rpt-save-text' }, t('report.saved', { day }), h('span', { class: 'rpt-save-at', text: at })));
      save.title = `${t('report.saved', { day })}${at}`;
      return;
    }
    save.className = 'rpt-save is-error';
    save.setAttribute('role', 'alert');
    save.removeAttribute('title');
    const retry = options.onRetrySave;
    // #161: the reason is said here, not in a toast over the report.
    const fault = saveStatus.fault;
    setChildren(
      save,
      h('p', {}, icon('i-warning'), fault ? t('report.saveFailedWhy', { day, reason: saveFaultText(fault) }) : t('report.saveFailed', { day })),
      retry
        ? h(
            'button',
            {
              class: 'btn btn-secondary',
              attrs: { type: 'button', 'data-action': 'retry-save' },
              on: {
                click: () => {
                  saveStatus = retry();
                  renderSave();
                  if (saveStatus.ok) nextBtn.focus();
                },
              },
            },
            ...labelled('i-retry', t('report.saveRetry')),
          )
        : null,
    );
  }

  const openPanel = options.onOpenPanel ? (panel: InsightPanel): void => options.onOpenPanel?.(panel) : null;
  // Once the week is scored there is no next day: tips are for next week and
  // the insight links and the "Ngày mai" button (which start the next day) are dropped.
  function renderBodies(s: GameState): void {
    const r = s.lastReport ?? null;
    const ended = s.week?.result !== undefined;
    setChildren(summary, ...(r ? renderSummary(r, ended, {
            deltas: dayCompare(s, r),
            week: weekToDate(s),
            // Chơi tự do (#136) has no week goal: no points, cups or targets, as the Việc sheet (#177).
            weekGoal: isSandbox(s) ? null : weekGoalView(s),
            sandbox: isSandbox(s),
            debt: reportDebt(s),
            challenge: challengeView(s),
            milestones: reportMilestones(s, r.day),
            guests: reportGuests(s, r.day),
            tomorrow: reportTomorrow(s),
          }, ended ? null : openPanel) : [renderBusy(day)]), consentStrip, consentStatus);
    setChildren(insights, ...(r ? renderInsights(r, ended ? null : openPanel) : [renderBusy(day)]));
  }

  // Confetti for a level-up: loaded on first use, thrown once per report over
  // the overlay (clicks pass through), stopped when the report closes.
  function celebrate(r: DailyReport | null): void {
    if (!r?.levelUp || r === celebrated) return;
    celebrated = r;
    if (reducedMotion(el.ownerDocument)) return;
    shakeBadge();
    const gen = ++fxGen;
    import('../fx/confetti')
      .then(({ burst }) => {
        if (gen === fxGen && shown) stopConfetti = burst(el);
      })
      .catch(() => {});
  }

  // Once the level badge has popped in (BADGE_POP_MS), it shakes sideways once.
  function shakeBadge(): void {
    const badge = summary.querySelector<HTMLElement>('.rpt-levelup-badge');
    if (!badge || typeof badge.animate !== 'function') return;
    const left = { transform: `translateX(-${BADGE_SHAKE_PX}px)` };
    const right = { transform: `translateX(${BADGE_SHAKE_PX}px)` };
    const easing = getComputedStyle(badge).getPropertyValue('--easing-standard').trim() || BADGE_SHAKE_EASING;
    badge.animate([{ transform: 'translateX(0)' }, left, right, left, right, { transform: 'translateX(0)' }], {
      duration: BADGE_SHAKE_MS,
      delay: BADGE_POP_MS,
      easing,
    });
  }

  function endConfetti(): void {
    fxGen++;
    stopConfetti?.();
    stopConfetti = null;
  }

  w.watch(
    (s) => s.lastReport ?? null,
    (r, s) => {
      endConfetti();
      day = r?.day ?? s.day;
      // The title attribute keeps the whole name where a phone held landscape cuts it to two lines (#204).
      title.title = title.textContent = t('report.title', { day, shop: s.shopName });
      // Opening hours never change, so the line names only the difficulty, or Chơi tự do / Ván tuỳ chỉnh (#136).
      sub.textContent = runName(s);
      assisted.show(r?.assisted === true);
      renderBodies(s);
      for (const name of TAB_ORDER) stale.add(name);
      showTab('summary');
      renderSave();
    },
  );
  // Reviews are only appended (oldest dropped), so the newest one tells when the list changed.
  w.watch(
    (s) => s.reviews[s.reviews.length - 1],
    (_, s) => {
      setChildren(reviewsTab, ...tabLabel('i-reviews', t('report.tab.reviewsCount', { n: s.reviews.length })));
      fillReviews(reviews, s.reviews, backBtn());
    },
  );
  // After the last week day the main button leads to the week summary, which starts the next week.
  w.watch(
    (s) => s.week?.result !== undefined,
    (ended, s) => {
      if (ended !== weekEnded) renderBodies(s);
      weekEnded = ended;
      nextBtn.setAttribute('data-action', ended ? 'week-end' : 'next-day');
      if (ended) footLabel(nextBtn, 'i-trophy', t('report.weekEnd'));
      else footLabel(nextBtn, 'i-next-day', t('report.nextDay'));
    },
  );
  showTab('summary');

  return {
    el,
    update(state, want) {
      const visible = want && state !== null;
      if (visible && state) w.run(state);
      if (visible && carriedTab !== null) {
        showTab(carriedTab);
        carriedTab = null;
      }
      if (visible !== shown) {
        shown = visible;
        el.hidden = !visible;
        syncScroll();
        if (visible) nextBtn.focus();
        else endConfetti();
      }
      if (visible && state) celebrate(state.lastReport ?? null);
      syncConsent();
    },
    setSaveStatus(status) {
      saveStatus = status;
      renderSave();
    },
    showTab,
    get tab() {
      return tab;
    },
    get visible() {
      return shown;
    },
    carry: () => ({ tab, saveStatus, celebrated }),
    restore(carry) {
      saveStatus = carry.saveStatus;
      celebrated = carry.celebrated;
      carriedTab = carry.tab;
      renderSave();
    },
  };
}
