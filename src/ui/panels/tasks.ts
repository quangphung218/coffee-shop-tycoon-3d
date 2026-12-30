import { isSandbox } from '../../sim/custom';
import { isDecisionEvent, weekUnlockDay } from '../../sim/data/week';
import { GROUP_FROM_MINUTE, GROUP_SIZE, GROUP_UNTIL_MINUTE, RECENT_DAYS, STALL_FEE_SHARE, bulkOfferIngredient, bulkOfferPrice, bulkOfferServings, groupOfferItem, groupRefund, groupUnitPrice, stallCups, stallFee, stallOfferItem, stallWorker } from '../../sim/dayEvents';
import { autoRestockSuggestion, canMake, restockPlan } from '../../sim/inventory';
import { sellPrice } from '../../sim/customers';
import { getMenuItem } from '../../sim/data/menu';
import { newItemOffer, newItemToday } from '../../sim/newItem';
import { ACHIEVEMENTS } from '../../sim/data/retention';
import { missionProgress } from '../../sim/progression';
import { achievementProgress, giftPreview, parseDateKey, type AchievementProgress } from '../../sim/retention';
import { isVipDay, SPECIAL_ORDER_FROM_DAY } from '../../sim/specialOrders';
import { shopObjects, type ShopObject } from '../../sim/data/shopObjects';
import { namedGuestById } from '../../sim/data/namedGuests';
import { bookRegulars, movedInRegulars, regularBook, type RegularBookPage } from '../../sim/data/regularMilestones';
import type { DayEventDecision, DayEventId, GameState, MenuItemId, Mission, MissionId, NamedGuestId, SpecialOrder, SuggestionKind } from '../../sim/types';
import { todayPlan } from '../../sim/week';
import { h, isAriaDisabled, setAriaDisabled, setChildren, uid, Watcher } from '../core/dom';
import { currentLocale, t } from '../core/i18n';
import { achievementName, campaignName, dayEventDesc, ingredientName, ingredientUnit, itemName, messageLine, roleName, sandboxRulesText } from '../core/names';
import type { MessageKey } from '../../i18n/vi';
import { money, moneyShort, rating } from '../core/l10n';
import { DAY_EVENT_ICONS, MENU_ICONS, MISSION_ICON, UPGRADE_ICONS, WEATHER_ICONS } from '../core/iconMap';
import { icon, type IconId } from '../core/icons';
import { namedGuestName } from '../core/guestNames';
import { objectIcon } from '../core/objectIcons';
import { objectAction, objectName, objectStory } from '../core/objectNames';
import { personName } from '../core/personName';
import { regularDish, regularName, regularStory } from '../core/regularNames';
import { localDateKey } from '../core/today';
import { unlockNames } from '../hud/events';
import { DAY_EVENT_LABELS, WEATHER_LABELS, dayEventEffect, weatherEffect, weekDayLabel } from '../hud/hud';
import type { PanelContext, PanelHandle } from '../hud/panels';
import { challengeBlock, challengeView, weekGoalBlock, weekGoalView, type ChallengeView } from '../weekGoal';
import { focusEventDecision, guardStartDay, unansweredEvent } from '../openGuard';
import { highEndedNow } from '../highExpiry';
import { suggestionText } from '../report/savedText';
import { highPriceEndedText } from './menu';
import { highWageEndedText } from './staff';
import { currentWayName, groupFirstText, restockCovers, streetBox, wayMissing } from './street';
import { dotJoin, linkBtn, openOtherPanel, reasonLine, sender, setReason, withIcon } from './widgets';

export interface DayTask {
  id: 'menu' | 'restock' | 'staff' | 'marketing' | 'price-ended' | 'wage-ended' | 'event';
  title: string;
  done: boolean;
  /** Something is wrong, not just unfinished (locked items, empty stock). */
  warn: boolean;
  detail: string;
  panel: string;
  link: string;
  /** Listed but never counted: not in the Việc badge, "Đã xong x/y" or "Còn N việc nên làm" (UX-505). */
  optional?: boolean;
  /** #214: today's new item, off and not answered yet; the menu step then offers "Bán thử" instead of "Sửa". */
  tryItem?: MenuItemId;
}

export { stockMakesNoDish } from '../openGuard';

/** Text of the restock step once done: "enough" only when the stock covers the guests expected (#195). */
const RESTOCK_DONE = {
  guests: 'panels.tasks.restockDone',
  solo: 'panels.tasks.restockDoneSolo',
  crew: 'panels.tasks.restockDoneCrew',
  campaign: 'panels.tasks.restockDoneCampaign',
  crew_campaign: 'panels.tasks.restockDoneCrewCampaign',
  sales: 'panels.tasks.restockDoneSales',
  street: 'street.restockDone',
} as const;

/** Today's checklist, read from the state. Unfinished tasks never block opening. */
export function dayTasks(state: GameState): DayTask[] {
  const enabled = state.menu.filter((m) => m.enabled);
  const locked = enabled.filter((m) => !canMake(state, m.id));
  const restock = autoRestockSuggestion(state).items;
  const unassigned = state.staff.filter((m) => m.role === 'none');
  const campaigns = state.campaigns.filter((c) => c.daysLeft > 0);
  const names = (ids: string[]): string => (ids.length > 3 ? `${ids.slice(0, 3).join(', ')}…` : ids.join(', '));
  // A cut list already ends in "…": no "." after it (UX-520).
  const sentence = (text: string): string => (text.endsWith('…') ? text : `${text}.`);
  // UX-501: day 1 is self-service; hiring is a task from day 2.
  const selfServe = state.staff.length === 0 && state.day === 1;
  // #214: step 1 offers today's new item. Once it is on sale the menu is chosen; what it lacks is the restock step's to buy.
  // An empty menu keeps its own warning.
  const offer = enabled.length > 0 ? newItemOffer(state) : null;
  const today = state.phase === 'preparation' ? newItemToday(state) : null;
  const tried = restock.length > 0 ? (enabled.find((m) => m.id === today)?.id ?? null) : null;

  // #133: an unanswered decision is a task (and +1 on the Việc badge): opening without an answer declines it.
  const event = unansweredEvent(state);
  return [
    ...(event
      ? [{ id: 'event' as const, title: t('panels.tasks.eventTitle', { event }), done: false, warn: false, detail: t('panels.tasks.eventDetail'), panel: 'tasks', link: t('panels.tasks.eventLink') }]
      : []),
    {
      id: 'menu',
      title: t('panels.tasks.menuTitle'),
      done: !offer && (tried !== null || (enabled.length > 0 && locked.length === 0)),
      warn: !offer && !tried && (enabled.length === 0 || locked.length > 0),
      ...(offer ? { tryItem: offer } : {}),
      detail: offer
        ? t(getMenuItem(offer).category === 'food' ? 'panels.tasks.menuNewFood' : 'panels.tasks.menuNew', { name: itemName(offer), price: sellPrice(state, offer) })
        : tried
          ? t('panels.tasks.menuDoneNew', { n: enabled.length, name: itemName(tried) })
          : enabled.length === 0
            ? t('panels.tasks.menuNone')
            : locked.length > 0
              ? t('panels.tasks.menuLocked', { names: names(locked.map((m) => itemName(m.id))) })
              : t('panels.tasks.menuDone', { n: enabled.length }),
      panel: 'menu',
      link: t('panels.tasks.openMenu'),
    },
    {
      id: 'restock',
      title: t('panels.tasks.restockTitle'),
      done: restock.length === 0,
      warn: locked.length > 0,
      detail:
        restock.length === 0
          ? t(RESTOCK_DONE[restockCovers(state)], { way: currentWayName(state) })
          : sentence(t('panels.tasks.restockNeed', { names: names(restock.map((l) => ingredientName(l.id))) })),
      panel: 'inventory',
      link: t('panels.tasks.openInventory'),
    },
    {
      id: 'staff',
      title: t('panels.tasks.staffTitle'),
      done: selfServe || (state.staff.length > 0 && unassigned.length === 0),
      warn: false,
      // #165: Chơi tự do opens hiring on day 1, so its line does not say "from day 2".
      detail: selfServe
        ? t(isSandbox(state) ? 'panels.tasks.staffSelfServeSandbox' : 'panels.tasks.staffSelfServe')
        : state.staff.length === 0
          ? t('panels.tasks.staffNone')
          : unassigned.length > 0
            ? t('panels.tasks.staffUnassigned', { names: names(unassigned.map((m) => personName(m.name))) })
            : state.autoAssign
              ? t('panels.tasks.staffAuto', { n: state.staff.length })
              : t('panels.tasks.staffDone', { n: state.staff.length }),
      panel: 'staff',
      link: t('panels.tasks.openStaff'),
    },
    {
      id: 'marketing',
      title: t('panels.tasks.marketingTitle'),
      optional: true,
      done: campaigns.length > 0,
      warn: false,
      detail:
        campaigns.length > 0
          ? t('panels.tasks.marketingRunning', { list: campaigns.map((c) => t('panels.tasks.marketingItem', { name: campaignName(c.id), days: c.daysLeft })).join(', ') })
          : t('panels.tasks.marketingIdle'),
      panel: 'marketing',
      link: t('panels.tasks.openMarketing'),
    },
    // E-30: the day High ran out, while it can still be set again (preparation).
    ...(highEndedNow(state, 'price')
      ? [{ id: 'price-ended' as const, title: t('screens.high.priceTask'), done: false, warn: false, detail: highPriceEndedText(), panel: 'menu', link: t('panels.tasks.openMenu') }]
      : []),
    ...(highEndedNow(state, 'wage')
      ? [{ id: 'wage-ended' as const, title: t('screens.high.wageTask'), done: false, warn: false, detail: highWageEndedText(), panel: 'staff', link: t('panels.tasks.openStaff') }]
      : []),
  ];
}

const SUGGESTION_PANEL: Record<SuggestionKind, { panel: string; link: MessageKey }> = {
  restock: { panel: 'inventory', link: 'panels.tasks.openInventory' },
  hire_barista: { panel: 'staff', link: 'panels.tasks.openStaff' },
  hire_server: { panel: 'staff', link: 'panels.tasks.openStaff' },
  hire_cleaner: { panel: 'staff', link: 'panels.tasks.openStaff' },
  marketing: { panel: 'marketing', link: 'panels.tasks.openMarketing' },
  upgrade: { panel: 'upgrades', link: 'panels.tasks.openUpgrades' },
};

/** Display name and goal phrasing for each daily mission (design/p20 §5). */
// The title is a getter so it follows the locale (#134).
export const MISSION_META: Record<MissionId, { readonly title: string; dir: 'gte' | 'lte'; goal: (t: number) => string; short: (t: number) => string; measure: (v: number) => string }> = {
  serve_customers: {
    get title() { return t('panels.tasks.mission.serve_customers'); },
    dir: 'gte',
    goal: (n) => t('panels.tasks.mission.serve_customers.goal', { t: n }),
    short: (n) => t('panels.tasks.mission.serve_customers.short', { t: n }),
    measure: (v) => t('panels.tasks.mission.serve_customers.measure', { v }),
  },
  no_stockout_loss: {
    get title() { return t('panels.tasks.mission.no_stockout_loss'); },
    dir: 'lte',
    goal: () => t('panels.tasks.mission.no_stockout_loss.goal'),
    short: () => t('panels.tasks.mission.no_stockout_loss.short'),
    measure: (v) => t('panels.tasks.mission.no_stockout_loss.measure', { v }),
  },
  food_cost: {
    get title() { return t('panels.tasks.mission.food_cost'); },
    dir: 'lte',
    goal: (n) => t('panels.tasks.mission.food_cost.goal', { t: n }),
    short: (n) => t('panels.tasks.mission.food_cost.short', { t: n }),
    measure: (v) => `${v}%`,
  },
  sell_food: {
    get title() { return t('panels.tasks.mission.sell_food'); },
    dir: 'gte',
    goal: (n) => t('panels.tasks.mission.sell_food.goal', { t: n }),
    short: (n) => t('panels.tasks.mission.sell_food.short', { t: n }),
    measure: (v) => t('panels.tasks.mission.sell_food.measure', { v }),
  },
  end_rating: {
    get title() { return t('panels.tasks.mission.end_rating'); },
    dir: 'gte',
    goal: (n) => t('panels.tasks.mission.end_rating.goal', { t: rating(n) }),
    short: (n) => t('panels.tasks.mission.end_rating.short', { t: rating(n) }),
    measure: (v) => t('panels.tasks.mission.end_rating.measure', { v: rating(v) }),
  },
  low_abandon: {
    get title() { return t('panels.tasks.mission.low_abandon'); },
    dir: 'lte',
    goal: (n) => t('panels.tasks.mission.low_abandon.goal', { t: n }),
    short: (n) => t('panels.tasks.mission.low_abandon.short', { t: n }),
    measure: (v) => `${v}%`,
  },
};

/** A mission's measured value as shown; "—" while there is none (food cost on a day without revenue), never 0. */
export function missionValueText(id: MissionId, value: number | null): string {
  return value === null ? '—' : MISSION_META[id].measure(value);
}

const MISSION_STATE: Record<Mission['status'], { label: MessageKey; badge: string; icon: IconId }> = {
  active: { label: 'panels.tasks.stateTracking', badge: 'badge-neutral', icon: 'i-clock' },
  completed: { label: 'panels.tasks.stateDone', badge: 'badge-ok', icon: 'i-ok' },
  failed: { label: 'panels.tasks.stateMissed', badge: 'badge-warn', icon: 'i-warning' },
};

/**
 * 0..1 bar fill: today's live progress while active (missionProgress), full
 * when won, how close for a missed "reach" goal, else empty.
 */
function missionFill(state: GameState, m: Mission): number {
  if (m.status === 'active') return missionProgress(state, m).ratio;
  if (m.status === 'completed') return 1;
  if (MISSION_META[m.id].dir === 'gte' && m.progress !== null) return m.target > 0 ? Math.min(1, m.progress / m.target) : 0;
  return 0;
}

/** Bar percent and value text of a card; also the key that tells when to redraw it. */
function missionView(state: GameState, m: Mission): { now: number; valueText: string } {
  const meta = MISSION_META[m.id];
  const now = Math.round(missionFill(state, m) * 100);
  const value = m.status === 'active' ? missionProgress(state, m).value : m.progress;
  return { now, valueText: `${missionValueText(m.id, value)} · ${meta.goal(m.target)}` };
}

/** One mission row: icon | name + value and goal | status label, then a progressbar and the XP/cash reward. */
function missionCard(state: GameState, m: Mission): HTMLElement {
  const meta = MISSION_META[m.id];
  const st = MISSION_STATE[m.status];
  const { now, valueText } = missionView(state, m);
  return h(
    'li',
    { class: 'item item-row', attrs: { 'data-mission': m.id, 'data-status': m.status } },
    h('span', { class: 'item-icon' }, icon(MISSION_ICON, { size: 32 })),
    h('div', { class: 'item-text' }, h('p', { class: 'item-title', text: meta.title }), h('p', { class: 'item-meta', text: valueText })),
    h('span', { class: 'item-status' }, h('span', { class: `badge ${st.badge}` }, ...withIcon(st.icon, t(st.label)))),
    h(
      'div',
      { class: 'item-actions' },
      h(
        'div',
        { class: 'progress', attrs: { role: 'progressbar', 'aria-label': meta.title, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(now), 'aria-valuetext': valueText } },
        h('span', { attrs: { style: `width:${now}%` } }),
      ),
      h('p', { class: 'item-meta mission-reward' }, ...withIcon('i-sparkle', t('panels.tasks.missionXp', { xp: m.rewardXp })), ' · ', ...withIcon('i-coin', `+${money(m.rewardMoney)}`)),
    ),
  );
}

export type GiftStatus = 'ready' | 'claimed' | 'reset' | 'blocked';

export interface GiftView {
  status: GiftStatus;
  /** Days of the 7-day row that show a tick. */
  claimed: number;
  /** Streak day lit as the next gift; null when nothing can be claimed today. */
  next: number | null;
  /** Gift the button claims, e.g. "+50.000đ · +1 Tem". */
  reward: string;
  /** Line under the button; null when the gift is simply ready. */
  note: string | null;
}

/**
 * The "Quà hằng ngày" card for the machine's day `dateKey`, read from
 * giftPreview: ready, already claimed today, streak broken (back to day 1),
 * or blocked (clock moved back, bad date) with the sim's reason.
 */
export function giftView(state: GameState, dateKey: string): GiftView {
  const preview = giftPreview(state, dateKey);
  const login = state.retention?.login ?? { lastDate: null, streak: 0 };
  const reward = t('panels.tasks.reward', { money: preview.reward.money, tickets: preview.reward.tickets });
  const today = parseDateKey(dateKey);
  const last = login.lastDate === null ? null : parseDateKey(login.lastDate);
  if (!preview.canClaim) {
    const claimedToday = today !== null && today === last;
    return {
      status: claimedToday ? 'claimed' : 'blocked',
      claimed: login.streak,
      next: null,
      reward,
      note: claimedToday ? t('panels.tasks.giftTomorrow') : (messageLine(preview.reasonMessage) ?? preview.reason!),
    };
  }
  const broken = last !== null && login.streak > 0 && today !== last + 1;
  return {
    status: broken ? 'reset' : 'ready',
    claimed: preview.nextStreak - 1,
    next: preview.nextStreak,
    reward,
    note: broken ? t('panels.tasks.giftReset') : null,
  };
}

export type SpecialOrderLineId = 'order' | 'hint' | 'vip';

/**
 * Lines of the "Đơn đặc biệt" block: today's order (running, done or
 * missed), the day-1 hint while there is none, and the VIP of the day.
 * Empty (block hidden) from day 2 while there is no order and no VIP.
 */
export function specialOrderLines(state: GameState): SpecialOrderLineId[] {
  const lines: SpecialOrderLineId[] = [];
  if (state.specialOrder) lines.push('order');
  else if (state.day < SPECIAL_ORDER_FROM_DAY) lines.push('hint');
  if (isVipDay(state.seed, state.day)) lines.push('vip');
  return lines;
}

const ORDER_STATE: Record<SpecialOrder['status'], { label: MessageKey; badge: string; icon: IconId }> = {
  active: { label: 'panels.tasks.stateDoing', badge: 'badge-neutral', icon: 'i-clock' },
  completed: { label: 'panels.tasks.stateDone', badge: 'badge-ok', icon: 'i-ok' },
  failed: { label: 'panels.tasks.stateMissed', badge: 'badge-warn', icon: 'i-warning' },
};

/** Special order row: item icon | "3 Latte trước 13:00 · 1/3" + result | status, then the bar and the reward. */
function specialOrderCard(order: SpecialOrder): HTMLElement {
  const name = itemName(order.itemId);
  const st = ORDER_STATE[order.status];
  const now = order.target > 0 ? Math.round(Math.min(1, order.progress / order.target) * 100) : 0;
  const title = t('panels.tasks.orderTitle', { target: order.target, name, by: order.byMinute, progress: order.progress });
  const reward = t('panels.tasks.reward', { money: order.rewardMoney, tickets: order.rewardTickets });
  const result =
    order.status === 'completed'
      ? t('panels.tasks.orderDone', { reward })
      : order.status === 'failed'
        ? t('panels.tasks.orderFailed', { progress: order.progress, target: order.target, name })
        : null;
  return h(
    'li',
    { class: 'item item-row', attrs: { 'data-special-order': order.itemId, 'data-status': order.status } },
    h('span', { class: 'item-icon' }, icon(MENU_ICONS[order.itemId], { size: 32 })),
    h('div', { class: 'item-text' }, h('p', { class: 'item-title', text: title }), result ? h('p', { class: 'item-meta', text: result }) : null),
    h('span', { class: 'item-status' }, h('span', { class: `badge ${st.badge}` }, ...withIcon(st.icon, t(st.label)))),
    h(
      'div',
      { class: 'item-actions' },
      h(
        'div',
        { class: 'progress', attrs: { role: 'progressbar', 'aria-label': t('panels.tasks.specialOrder'), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(now), 'aria-valuetext': t('panels.tasks.orderValue', { progress: order.progress, target: order.target, name }) } },
        h('span', { attrs: { style: `width:${now}%` } }),
      ),
      order.status === 'active' ? h('p', { class: 'item-meta mission-reward' }, ...withIcon('i-coin', t('panels.tasks.orderReward', { reward }))) : null,
    ),
  );
}

export interface RegularRow {
  id: string;
  name: string;
  visits: number;
  /** Menu id of the drink they are known for. */
  favorite: MenuItemId;
  lastDay: number;
}

/**
 * The "Khách quen" card: named regulars met so far (state.regulars), latest
 * visit first; same day keeps the book order (REGULARS, then season 2). Unknown ids
 * are skipped. Empty before the first regular comes in and on older saves.
 */
export function regularRows(state: GameState): RegularRow[] {
  const seen = state.regulars ?? {};
  return bookRegulars(state).flatMap((r) => {
    const v = seen[r.id];
    return v && v.visits > 0 ? [{ id: r.id, name: regularName(r.id), visits: v.visits, favorite: r.favorite, lastDay: v.lastDay }] : [];
  }).sort((a, b) => b.lastDay - a.lastDay);
}

/** Open cell of the Sổ khách quen: regular id and milestone index (0–3). */
export interface BookOpen {
  regularId: string;
  index: number;
}

/**
 * Khách quen list order (UX-207): regulars met so far, latest visit first (same
 * day keeps the book order), then the ones not met yet in book order.
 */
export function regularListPages(state: GameState): RegularBookPage[] {
  const seen = state.regulars ?? {};
  const pages = regularBook(state);
  const met = pages.filter((p) => p.visits > 0).sort((a, b) => (seen[b.regular.id]?.lastDay ?? 0) - (seen[a.regular.id]?.lastDay ?? 0));
  // UX-408: a season-2 regular who just moved in leads the list (latest move-in first) for NEW_REGULAR_DAYS.
  const fresh = met.filter((p) => isNewRegular(state, p.regular.id)).sort((a, b) => (seen[b.regular.id]?.firstDay ?? 0) - (seen[a.regular.id]?.firstDay ?? 0));
  return [...fresh, ...met.filter((p) => !fresh.includes(p)), ...pages.filter((p) => p.visits === 0)];
}

/** Rows of seasons 1–2 (8 + 8); a longer Khách quen list (season 3+, E-32) collapses its finished books (T-121). */
export const REGULAR_LIST_FULL = 16;

/**
 * T-121: with endless regulars the list grows by 8 a season. Past
 * REGULAR_LIST_FULL rows, regulars whose four milestones are all reached
 * (their successor has moved in) go to a collapsed group below, in the same
 * order; `keep` ids (the open page, "Mới" rows) always stay in the main list.
 */
export function splitRegularPages(pages: RegularBookPage[], keep: ReadonlySet<string> = new Set()): { shown: RegularBookPage[]; older: RegularBookPage[] } {
  if (pages.length <= REGULAR_LIST_FULL) return { shown: pages, older: [] };
  const done = (p: RegularBookPage): boolean => p.reached >= p.milestones.length && !keep.has(p.regular.id);
  return { shown: pages.filter((p) => !done(p)), older: pages.filter(done) };
}

/** Days a season-2 regular keeps the "Mới" label and the top of the Khách quen list after moving in (UX-408). */
export const NEW_REGULAR_DAYS = 7;

/** UX-408: a season-2 regular (moved in for a first-eight one) within NEW_REGULAR_DAYS of their first visit. */
export function isNewRegular(state: GameState, regularId: string): boolean {
  const seen = state.regulars?.[regularId];
  if (!seen || seen.visits === 0 || !movedInRegulars(state).some((r) => r.id === regularId)) return false;
  return state.day - seen.firstDay < NEW_REGULAR_DAYS;
}

/** Regular whose book page the next Việc panel render opens (UX-310); taken by that render. */
let pendingRegular: string | null = null;
/** Milestone (1–4) cell that render opens too (UX-414); 0 for none. */
let pendingMilestone = 0;

/**
 * The next render of the Việc panel opens this regular's page in the Khách
 * quen list and, with `milestone` (1–4), that milestone's cell (UX-414).
 */
export function revealRegular(regularId: string | null, milestone = 0): void {
  pendingRegular = regularId;
  pendingMilestone = regularId ? milestone : 0;
}

/** Named guest whose story the next Việc panel render opens (#257); taken by that render. */
let pendingFriend: NamedGuestId | null = null;

/** The next render of the Việc panel opens this guest's row under "Bạn của quán" (the gift toast's "Xem chuyện"). */
export function revealFriend(guest: NamedGuestId | null): void {
  pendingFriend = guest;
}

/** Focuses (and so scrolls to) a regular's row head in a rendered Việc panel; false when it is not there. */
export function focusRegular(container: ParentNode, regularId: string): boolean {
  return focusRow(container, `[data-book="${regularId}"]`);
}

/** The same for a row of "Bạn của quán" (#257). */
export function focusFriend(container: ParentNode, guest: NamedGuestId): boolean {
  return focusRow(container, `[data-friend="${guest}"]`);
}

function focusRow(container: ParentNode, row: string): boolean {
  const head = container.querySelector<HTMLElement>(`${row} .regular-head`);
  // The list sits in the folded "Marketing, khách quen" row (#163): open it first, or the row cannot take focus.
  const fold = head?.closest<HTMLElement>('.fold-body');
  if (fold?.hidden) openFold(fold);
  head?.focus();
  return head !== null;
}

/** Shows the stock step of a rendered Việc panel, focus on Nhập gợi ý (#239, the hire toast's "Nhập thêm hàng"). */
export function focusRestock(container: ParentNode): void {
  const apply = container.querySelector<HTMLElement>('[data-task="restock"] [data-action="apply-restock"]');
  // Not "nearest": that would leave it under the sticky foot on a phone held landscape.
  apply?.scrollIntoView?.({ block: 'center' });
  apply?.focus({ preventScroll: true });
}

/** The button of an object: "Cất đi" while it is on show, "Bày ra" while it is put away (#257). */
function objectButton(object: ShopObject, onToggle: (object: ShopObject) => void): HTMLElement {
  const label = objectAction(object.away);
  const btn = h('button', { class: 'btn btn-secondary', attrs: { type: 'button', 'data-action': 'object-away', 'aria-label': `${label}: ${objectName(object)}` }, text: label });
  btn.addEventListener('click', () => onToggle(object));
  return btn;
}

/** "Chậu trầu bà", and "Đang cất" while the object is put away. */
const objectLine = (object: ShopObject): string[] => [objectName(object), ...(object.away ? [t('panels.tasks.objectAway')] : [])];

/** One row of "Bạn của quán" (#257): the object | who gave it and what it is; a tap opens its story and button in place, as in Khách quen. */
function friendRow(object: ShopObject, guest: NamedGuestId, open: boolean, onOpen: () => void, onToggle: (object: ShopObject) => void): HTMLElement {
  const pageId = uid('friend');
  const head = h(
    'button',
    { class: 'regular-head', attrs: { type: 'button', 'data-action': 'friend-page', 'aria-expanded': String(open), 'aria-controls': pageId } },
    namedGuestName(guest),
    icon('i-chevron-down', { size: 16, class: 'regular-chevron' }),
  );
  head.addEventListener('click', onOpen);
  return h(
    'li',
    { class: `item item-row regular-row friend-row${open ? ' is-open' : ''}${object.away ? ' is-away' : ''}`, attrs: { 'data-friend': guest } },
    h('span', { class: 'item-icon' }, objectIcon(guest)),
    h('div', { class: 'item-text' }, h('p', { class: 'item-title' }, head), h('p', { class: 'item-meta' }, ...dotJoin(objectLine(object)))),
    h('div', { id: pageId, class: 'item-actions book-page', hidden: !open }, h('p', { class: 'friend-story', text: objectStory(guest) }), objectButton(object, onToggle)),
  );
}

/**
 * One row of the merged Khách quen list (UX-207/213): favourite drink | name +
 * "Ghé 3 lần · Hay gọi Latte" | four milestone dots. The row is a disclosure;
 * tapping it opens the regular's book page in place under it (no modal): the
 * progress line, four milestone cells and the line the open cell fills in:
 * story and favourite dish once reached, the visits still needed if not.
 * `object` closes the page of a regular who gave the shop something (#257).
 */
function regularRow(page: RegularBookPage, pageOpen: boolean, open: BookOpen | null, onPage: () => void, toggle: (index: number) => void, fresh = false, object: HTMLElement | null = null): HTMLElement {
  const name = regularName(page.regular.id);
  const pageId = uid('book');
  const detailId = uid('book');
  const openIndex = open?.regularId === page.regular.id ? open.index : -1;
  const total = page.milestones.length;
  const meta = page.visits === 0 ? [t('panels.tasks.regularNotYet')] : [t('panels.tasks.regularVisits', { n: page.visits }), t('panels.tasks.regularFavorite', { item: itemName(page.regular.favorite) })];
  const progress =
    page.visits === 0
      ? t('panels.tasks.regularFirstAt', { n: page.milestones[0]?.visits ?? 0 })
      : page.nextVisits === null
        ? t('panels.tasks.regularAllOpen', { n: total })
        : t('panels.tasks.regularToNext', { visits: page.visits, next: page.nextVisits, m: page.reached + 1 });
  // The name is the disclosure; its ::after stretches over the row so the whole row is the tap target.
  const head = h(
    'button',
    { class: 'regular-head', attrs: { type: 'button', 'data-action': 'regular-page', 'aria-expanded': String(pageOpen), 'aria-controls': pageId } },
    name,
    h('span', { class: 'sr-only', text: t('panels.tasks.regularBookSr', { reached: page.reached, total }) }),
    // Turns up with aria-expanded (UX-304), like the Thành tựu toggle.
    icon('i-chevron-down', { size: 16, class: 'regular-chevron' }),
  );
  head.addEventListener('click', onPage);
  const cells = page.milestones.map((m, i) =>
    h(
      'button',
      {
        class: `book-cell${m.reached ? ' is-reached' : ''}`,
        attrs: {
          type: 'button',
          'data-milestone': String(i + 1),
          'data-reached': String(m.reached),
          'aria-expanded': String(i === openIndex),
          'aria-controls': detailId,
          'aria-label': t(m.reached ? 'panels.tasks.cellOpen' : 'panels.tasks.cellLocked', { name, i: i + 1, visits: m.visits }),
        },
      },
      icon(m.reached ? 'i-star' : 'i-lock', { size: 16 }),
      h('span', { attrs: { 'aria-hidden': 'true' }, text: t('panels.tasks.cellVisits', { n: m.visits }) }),
    ),
  );
  cells.forEach((c, i) => c.addEventListener('click', () => toggle(i)));
  const m = openIndex >= 0 ? page.milestones[openIndex] : undefined;
  const detail = h(
    'div',
    { id: detailId, class: 'book-detail', hidden: !m, attrs: { 'data-book-detail': '' } },
    m?.reached ? h('p', { class: 'item-meta', text: regularStory(page.regular.id, openIndex + 1) }) : null,
    m?.reached ? h('p', { class: 'item-meta book-line book-dish' }, ...withIcon('i-cup-hot', t('panels.tasks.bookDish', { dish: regularDish(page.regular.id) }))) : null,
    m && !m.reached ? h('p', { class: 'item-meta book-line' }, ...withIcon('i-lock', t('panels.tasks.bookLocked', { name, n: m.visits, visits: page.visits }))) : null,
    // Tem uses the HUD's Tem icon (i-sparkle), not the money coin.
    m?.reached ? h('p', { class: 'item-meta book-line' }, ...withIcon('i-sparkle', t('panels.tasks.bookTickets', { n: m.tickets }))) : null,
  );
  return h(
    'li',
    { class: `item item-row regular-row${pageOpen ? ' is-open' : ''}`, attrs: { 'data-regular': page.regular.id, 'data-book': page.regular.id, 'data-reached': String(page.reached) } },
    h('span', { class: 'item-icon' }, icon(MENU_ICONS[page.regular.favorite], { size: 32 })),
    h(
      'div',
      { class: 'item-text' },
      // UX-408: "Mới" for a regular who just moved in (same label as a row opened this session).
      h('p', { class: 'item-title' }, head, fresh ? h('span', { class: 'badge badge-new regular-new', attrs: { 'data-new-regular': '' } }, t('panels.tasks.regularNew')) : null),
      h('p', { class: 'item-meta' }, ...dotJoin(meta)),
    ),
    h(
      'span',
      { class: 'item-status book-dots', attrs: { 'aria-hidden': 'true', 'data-book-dots': '' } },
      ...page.milestones.map((m) => h('span', { class: `book-dot${m.reached ? ' is-reached' : ''}`, attrs: { 'data-reached': String(m.reached) } })),
    ),
    h(
      'div',
      { id: pageId, class: 'item-actions book-page', hidden: !pageOpen, attrs: { 'data-book-page': '' } },
      h('p', { class: 'item-meta book-progress', text: progress }),
      h('div', { class: 'book-cells', attrs: { role: 'group', 'aria-label': t('panels.tasks.regularCells', { name }) } }, ...cells),
      detail,
      object,
    ),
  );
}

/** "1.200.000đ" / "121 tr" (formatMoneyShort from 10 triệu, UX-513) for the revenue achievement, plain counts for the others. */
function achievementAmount(a: AchievementProgress, n: number): string {
  return a.id === 'revenue' ? moneyShort(n) : String(n);
}

/** Achievement row: trophy | name + "Mốc 1/3 · 120/500" | bar toward the next tier. */
function achievementCard(a: AchievementProgress): HTMLElement {
  const tiers = ACHIEVEMENTS[a.id].tiers.length;
  const now = a.next === null ? 100 : a.next > 0 ? Math.round(Math.min(1, a.value / a.next) * 100) : 0;
  const meta =
    a.next === null
      ? t('panels.tasks.achAll', { tier: a.tier, tiers })
      : t('panels.tasks.achNext', { tier: a.tier, tiers, value: achievementAmount(a, a.value), next: achievementAmount(a, a.next) });
  return h(
    'li',
    { class: 'item item-row', attrs: { 'data-achievement': a.id, 'data-tier': String(a.tier) } },
    h('span', { class: 'item-icon' }, icon('i-trophy', { size: 32 })),
    h('div', { class: 'item-text' }, h('p', { class: 'item-title', text: achievementName(a.id) }), h('p', { class: 'item-meta', text: meta })),
    h(
      'div',
      { class: 'item-actions' },
      h(
        'div',
        { class: 'progress', attrs: { role: 'progressbar', 'aria-label': achievementName(a.id), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(now), 'aria-valuetext': meta } },
        h('span', { attrs: { style: `width:${now}%` } }),
      ),
    ),
  );
}

export interface WeekTodayLine {
  id: 'weather' | 'event' | 'unlocks' | 'expand' | 'tomorrow';
  icon: IconId;
  text: string;
}

/**
 * The "Hôm nay" block of a week day: weather and event with what they do,
 * what the calendar opened today, the expansion on its day, and tomorrow's
 * plan. Empty when the game has no week or today is past it.
 */
export function weekTodayLines(state: GameState): WeekTodayLine[] {
  const plan = todayPlan(state);
  if (!plan || !weekDayLabel(state)) return [];
  const lines: WeekTodayLine[] = [
    { id: 'weather', icon: WEATHER_ICONS[state.weather], text: `${WEATHER_LABELS[state.weather]}: ${weatherEffect(state.weather)}.` },
  ];
  if (plan.event !== 'none') {
    lines.push({ id: 'event', icon: DAY_EVENT_ICONS[plan.event], text: `${DAY_EVENT_LABELS[plan.event]}: ${dayEventDesc(plan.event)} (${dayEventEffect(plan.event)}).` });
  }
  const entry = weekUnlockDay(plan.day);
  const names = entry ? unlockNames(entry.unlocks) : '';
  if (names) lines.push({ id: 'unlocks', icon: 'i-sparkle', text: t(plan.day === 1 ? 'panels.tasks.weekStart' : 'panels.tasks.weekUnlocked', { names }) });
  if (entry?.expandShop) lines.push({ id: 'expand', icon: UPGRADE_ICONS.expand_area, text: t('panels.tasks.weekExpanded') });
  const next = state.week?.plan.find((p) => p.day === plan.day + 1);
  if (next) {
    const event = next.event === 'none' ? t('panels.tasks.noEvent') : DAY_EVENT_LABELS[next.event];
    lines.push({ id: 'tomorrow', icon: 'i-next-day', text: t('panels.tasks.tomorrow', { weather: WEATHER_LABELS[next.weather], event }) });
  }
  return lines;
}

/** A decision event of today (#133): what accepting costs or brings, and the answer so far. */
export interface EventDecisionView {
  id: DayEventId;
  title: string;
  offer: string;
  /** 'ask' while the player can still answer (preparation, no answer yet). */
  status: 'ask' | DayEventDecision;
}

/** What the group, the stall or the bulk offer is today, in numbers. */
function eventOffer(state: GameState, id: DayEventId): string {
  if (id === 'group_booking') {
    const item = groupOfferItem(state);
    if (!item) return t('panels.tasks.groupNoDrink');
    const unit = groupUnitPrice(state, item);
    const offer = t('panels.tasks.groupOffer', { size: GROUP_SIZE, item: itemName(item), prepaid: GROUP_SIZE * unit, from: GROUP_FROM_MINUTE, until: GROUP_UNTIL_MINUTE, refund: groupRefund(unit) });
    const first = groupFirstText(state);
    return first ? `${first} ${offer}` : offer;
  }
  if (id === 'street_festival_stall') {
    const item = stallOfferItem(state);
    const worker = stallWorker(state);
    if (!item) return t('panels.tasks.stallNoDrink');
    if (!worker) return t('panels.tasks.stallNoWorker');
    // Without auto-assign nobody takes over the worker's role: say so when they hold it alone.
    const alone = !state.autoAssign && worker.role !== 'none' && !state.staff.some((m) => m.id !== worker.id && m.role === worker.role);
    const gap = alone ? t('panels.tasks.stallGap', { role: roleName(worker.role) }) : '';
    return t('panels.tasks.stallOffer', {
      cups: stallCups(state),
      item: itemName(item),
      name: personName(worker.name),
      role: roleName(worker.role),
      gap,
      fee: stallFee(state),
      share: Math.round(STALL_FEE_SHARE * 100),
      days: RECENT_DAYS,
    });
  }
  const ingredient = bulkOfferIngredient(state);
  if (!ingredient) return t('event.bulkNoItem');
  const { qty, full, price } = bulkOfferPrice(state, ingredient);
  // Grouped like the locale writes it ("1.200" in vi), as before #134.
  const amount = qty.toLocaleString(currentLocale() === 'vi' ? 'vi-VN' : 'en-US');
  return t('panels.tasks.bulkOffer', { qty: amount, unit: ingredientUnit(ingredient), name: ingredientName(ingredient), servings: bulkOfferServings(state), price, full });
}

/**
 * The decision of today's #133 event, or null on other days: the offer, and
 * whether the player can still answer. An answer is final; past preparation
 * without one it reads as declined (start_day records that).
 */
export function eventDecisionView(state: GameState): EventDecisionView | null {
  const plan = todayPlan(state);
  if (!plan || !weekDayLabel(state) || !isDecisionEvent(plan.event)) return null;
  const status = plan.decision ?? (state.phase === 'preparation' ? 'ask' : 'declined');
  return { id: plan.event, title: dayEventDesc(plan.event), offer: eventOffer(state, plan.event), status };
}

const DECISION_LABEL: Record<DayEventDecision, MessageKey> = { accepted: 'panels.tasks.accepted', declined: 'panels.tasks.declined' };

/** The event task's link: the decision is in this panel, so it goes to the Nhận button instead of opening a panel. */
function eventLink(text: string): HTMLButtonElement {
  return h('button', { class: 'link-btn', attrs: { type: 'button', 'data-goto': 'event-decision' }, on: { click: focusEventDecision } }, text, icon('i-forward', { size: 16 }));
}

/**
 * The line under the sheet's title (#163): today's weather and, on an event
 * day, the event and what it does ("Nắng · Khai trương: khách ghé thêm tới 15%");
 * without an event, what the weather does. Parts for dotJoin.
 */
export function prepTodayParts(state: GameState): string[] {
  const plan = todayPlan(state);
  const event = plan && weekDayLabel(state) && plan.event !== 'none' ? plan.event : null;
  if (!event) return [`${WEATHER_LABELS[state.weather]}: ${weatherEffect(state.weather)}`];
  return [WEATHER_LABELS[state.weather], `${DAY_EVENT_LABELS[event]}: ${dayEventEffect(event)}`];
}

/** What "Nhập gợi ý" buys (#163): Kho's restockPlan, its cost, and the money the whole suggestion still needs. */
export interface RestockAction {
  /** Spent by apply_restock: the lines restockPlan buys, on credit included. */
  cost: number;
  /** Money missing for the whole suggestion (RestockPlan.short). */
  short: number;
  /** A line is left out: the button is disabled, as Kho's "Nhập hàng" is with the same lines. A list only cut to fit still buys. */
  locked: boolean;
}

export function restockAction(state: GameState): RestockAction {
  const plan = restockPlan(state);
  const cost = plan.buy.reduce((s, l) => s + l.cost, 0);
  return { cost, short: plan.short, locked: plan.skipped.length > 0 };
}

/** Step numbers (1-based, in list order) of the required tasks not done yet. */
export function stepsLeft(tasks: readonly DayTask[]): number[] {
  return tasks.filter((t) => !t.optional).flatMap((t, i) => (t.done ? [] : [i + 1]));
}

/** Opens a folded row of the sheet: its body shows and its head says so. */
function openFold(body: HTMLElement): void {
  body.hidden = false;
  body.closest('.fold')?.querySelector('.fold-head')?.setAttribute('aria-expanded', 'true');
}

/**
 * Selector of the focused control in a list of guests' rows, or undefined: a
 * visit draws the rows again, and the focus must not fall to the page.
 */
function heldRow(...lists: readonly HTMLElement[]): string | undefined {
  const el = document.activeElement;
  const row = lists.some((list) => list.contains(el)) ? el?.closest<HTMLElement>('[data-book], [data-friend]') : null;
  if (!el || !row) return undefined;
  const at = row.dataset.book ? `[data-book="${row.dataset.book}"]` : `[data-friend="${row.dataset.friend}"]`;
  const milestone = el.getAttribute('data-milestone');
  return `${at} ${milestone ? `[data-milestone="${milestone}"]` : `[data-action="${el.getAttribute('data-action')}"]`}`;
}

interface Fold {
  el: HTMLElement;
  head: HTMLButtonElement;
  title: HTMLElement;
  sum: HTMLElement;
  body: HTMLElement;
}

/**
 * One folded row of the sheet (#163): icon, title and a summary on the right
 * in a disclosure button; `extra` (the gift's Nhận) sits beside it, outside
 * the button. The row opens `body` in place under it.
 */
function fold(id: string, ic: IconId, body: HTMLElement, extra: HTMLElement | null = null): Fold {
  if (!body.id) body.id = uid('fold');
  body.hidden = true;
  body.classList.add('fold-body');
  const title = h('span', { class: 'fold-title' });
  const sum = h('span', { class: 'fold-sum' });
  const head = h(
    'button',
    { class: 'fold-head', attrs: { type: 'button', 'aria-expanded': 'false', 'aria-controls': body.id, 'data-fold': id } },
    icon(ic, { size: 24 }),
    title,
    sum,
    icon('i-chevron-down', { size: 16, class: 'fold-chevron' }),
  );
  head.addEventListener('click', () => {
    const open = head.getAttribute('aria-expanded') !== 'true';
    head.setAttribute('aria-expanded', String(open));
    body.hidden = !open;
  });
  const el = h('div', { class: 'fold', attrs: { 'data-fold-row': id } }, h('div', { class: 'fold-row' }, head, extra), body);
  return { el, head, title, sum, body };
}

/**
 * Task Board, "Chuẩn bị ngày N" during preparation (#163), "Việc" after:
 * today's weather and event in one line, the stories of the week and the way
 * to sell (#268, only in a week with stories), the required tasks as numbered
 * steps with one action each (the first one not done is marked), today's
 * decision event, the missions as tiles that open their card, then folded
 * rows with a summary on the right (daily gift with its Nhận, the week goal,
 * the special order, Marketing and regulars, achievements, yesterday's
 * report tips) and the sticky "Mở cửa" foot that names the steps left.
 * Unfinished steps only remind.
 */
export function renderTasksPanel(body: HTMLElement, ctx: PanelContext): PanelHandle {
  const w = new Watcher<GameState>();
  const send = sender(ctx, (s) => w.run(s));

  // The HUD writes the dock label into the panel head on open; during preparation the sheet names the day instead.
  const headTitle = body.closest('.panel')?.querySelector<HTMLElement>('.panel-head h2') ?? null;
  w.watch(
    (s) => `${s.phase}|${s.day}`,
    (_, s) => {
      if (headTitle) headTitle.textContent = s.phase === 'preparation' ? t('panels.tasks.prepTitle', { day: s.day }) : t('panels.index.tasks');
    },
  );

  const todayText = h('span');
  const todayIcon = h('span', { class: 'prep-today-icon' });
  const today = h('p', { class: 'intro intro-icon prep-today', attrs: { 'data-today-line': '' } }, todayIcon, todayText);
  w.watch(
    (s) => `${s.weather}|${prepTodayParts(s).join('|')}`,
    (_, s) => {
      setChildren(todayIcon, icon(WEATHER_ICONS[s.weather], { size: 16 }));
      // A " · " keeps to the word before it (UX-409).
      setChildren(todayText, ...dotJoin(prepTodayParts(s)));
    },
  );

  // The street's stories and the way to sell (#268); hidden in a week without them.
  const street = streetBox(w, send);

  // ---- Daily gift: a folded row with Nhận beside it; the 7-day card inside.
  const giftDays = h('div', { class: 'gift-days', attrs: { role: 'list', 'aria-label': t('panels.tasks.giftStreak') } });
  const giftReward = h('p', { class: 'item-meta' });
  const giftBtn = h('button', { class: 'btn btn-primary btn-block', attrs: { type: 'button', 'data-action': 'claim-gift' } });
  const giftWhy = reasonLine(false);
  const gift = h('div', { class: 'gift' }, giftDays, giftReward, giftBtn, giftWhy);
  const claim = (): void => {
    send({ type: 'claim_daily_gift', dateKey: localDateKey() });
  };
  giftBtn.addEventListener('click', () => {
    if (!isAriaDisabled(giftBtn)) claim();
  });
  const giftPill = h('button', { class: 'btn btn-primary btn-sm pill-btn', attrs: { type: 'button', 'data-action': 'claim-gift-now', 'aria-label': t('panels.tasks.giftNowSr') }, text: t('panels.tasks.giftNow') });
  giftPill.addEventListener('click', claim);
  const giftFold = fold('gift', 'i-trophy', h('div', {}, gift), giftPill);
  giftFold.title.textContent = t('panels.tasks.giftTitle');
  w.watch(
    (s) => JSON.stringify(giftView(s, localDateKey())),
    (key) => {
      const v = JSON.parse(key) as GiftView;
      gift.setAttribute('data-gift', v.status);
      setChildren(
        giftDays,
        ...Array.from({ length: 7 }, (_, i) => {
          const day = i + 1;
          const done = day <= v.claimed;
          const next = day === v.next;
          return h(
            'div',
            {
              class: `gift-day${done ? ' is-claimed' : ''}${next ? ' is-next' : ''}`,
              attrs: { role: 'listitem', 'data-day': String(day), 'aria-label': t(done ? 'panels.tasks.giftDayClaimed' : next ? 'panels.tasks.giftDayNext' : 'panels.tasks.giftDay', { day }) },
            },
            icon(done ? 'i-check' : day === 7 ? 'i-trophy' : 'i-coin', { size: 16 }),
            h('span', { attrs: { 'aria-hidden': 'true' }, text: String(day) }),
          );
        }),
      );
      giftReward.textContent = v.next === null ? t('panels.tasks.giftClaimedRun', { n: v.claimed }) : t('panels.tasks.giftNext', { day: v.next, reward: v.reward });
      setChildren(giftBtn, icon('i-sparkle'), v.next === null ? t('panels.tasks.giftClaimedToday') : t('panels.tasks.giftClaim', { day: v.next }));
      setAriaDisabled(giftBtn, v.next === null);
      setReason(giftWhy, giftBtn, v.note, v.status === 'claimed' ? 'i-ok' : v.status === 'reset' ? 'i-info' : 'i-lock');
      giftPill.hidden = v.next === null;
      giftFold.sum.textContent = v.next !== null ? '' : t(v.status === 'claimed' ? 'panels.tasks.giftDone' : 'panels.tasks.giftWait');
    },
  );

  // ---- Week: the "Hôm nay" lines, the live goal and the side challenge, in one folded row.
  const weekTitle = h('h3', { class: 'section-title' });
  const weekList = h('ul', { class: 'stack week-today', attrs: { 'aria-label': t('panels.tasks.today') } });
  w.watch(
    (s) => `${weekDayLabel(s) ?? ''}|${JSON.stringify(weekTodayLines(s))}`,
    (_, s) => {
      const lines = weekTodayLines(s);
      weekTitle.hidden = weekList.hidden = lines.length === 0;
      setChildren(weekTitle, ...withIcon('i-clock', t('panels.tasks.todayTitle', { day: weekDayLabel(s) ?? s.day }), 24));
      setChildren(
        weekList,
        // Plain lines, not framed rows: they only inform and have no action. A " · " keeps to the word before it (UX-409).
        ...lines.map((l) => h('li', { class: 'intro intro-icon', attrs: { 'data-week': l.id } }, icon(l.icon, { size: 16 }), h('span', {}, ...dotJoin(l.text.split(' · '))))),
      );
    },
  );
  const goalBox = h('div');
  // The week's side challenge under the goal, from CHALLENGE_FIRST_WEEK.
  const challengeBox = h('div', { hidden: true });
  w.watch(
    (s) => JSON.stringify(challengeView(s)),
    (key) => {
      const v = JSON.parse(key) as ChallengeView | null;
      challengeBox.hidden = v === null;
      setChildren(challengeBox, v ? challengeBlock(v) : null);
    },
  );
  const weekFold = fold('week', 'i-chart', h('div', { class: 'stack' }, weekTitle, weekList, goalBox, challengeBox));
  w.watch(
    (s) => `${s.week?.index ?? ''}|${isSandbox(s)}|${weekDayLabel(s) ?? ''}|${weekTodayLines(s).length}|${JSON.stringify(weekGoalView(s))}`,
    (_, s) => {
      // Chơi tự do (#136) has no week goal: the row keeps the week lines under "Hôm nay".
      const v = isSandbox(s) ? null : weekGoalView(s);
      goalBox.hidden = v === null;
      setChildren(goalBox, v ? weekGoalBlock(v, linkBtn) : null);
      weekFold.el.hidden = v === null && weekTodayLines(s).length === 0;
      weekFold.title.textContent = v ? t('panels.tasks.weekGoal', { n: s.week?.index ?? '' }) : t('panels.tasks.todayTitle', { day: weekDayLabel(s) ?? s.day });
      const revenue = v?.bars.find((b) => b.id === 'revenue');
      weekFold.sum.textContent = revenue ? `${moneyShort(revenue.value)} / ${moneyShort(revenue.target)}` : '';
    },
  );

  // Today's decision event (#133): Nhận / Bỏ qua in preparation, the answer after.
  const decisionBox = h('div', { class: 'event-decision', hidden: true, attrs: { 'data-block': 'event-decision' } });
  w.watch(
    (s) => JSON.stringify(eventDecisionView(s)),
    (_, s) => {
      const v = eventDecisionView(s);
      decisionBox.hidden = v === null;
      if (!v) return setChildren(decisionBox);
      const head = h('p', { class: 'intro intro-icon' }, icon(DAY_EVENT_ICONS[v.id], { size: 16 }), h('span', {}, h('b', { text: `${DAY_EVENT_LABELS[v.id]}: ` }), v.title));
      const offer = h('p', { class: 'item-meta', text: v.offer });
      if (v.status !== 'ask') {
        setChildren(decisionBox, head, offer, h('p', { class: 'item-meta', attrs: { 'data-decision': v.status } }, h('b', { text: t(DECISION_LABEL[v.status]) })));
        return;
      }
      const accept = h('button', { class: 'btn btn-primary', attrs: { type: 'button', 'data-action': 'event-accept' }, text: t('panels.tasks.accept') });
      const decline = h('button', { class: 'btn btn-secondary', attrs: { type: 'button', 'data-action': 'event-decline' }, text: t('panels.tasks.decline') });
      accept.addEventListener('click', () => send({ type: 'answer_event', accept: true }));
      decline.addEventListener('click', () => send({ type: 'answer_event', accept: false }));
      setChildren(decisionBox, head, offer, h('div', { class: 'event-decision-actions' }, accept, decline));
    },
  );

  // ---- The steps: required tasks, numbered, the first one not done marked; one action each.
  const list = h('ol', { class: 'prep-steps', attrs: { 'aria-label': t('panels.tasks.dayList') } });
  const openBtn = h('button', { class: 'btn btn-accent btn-lg btn-block', attrs: { type: 'button', 'data-action': 'open' } }, icon('i-open'), t('panels.tasks.open'));
  const why = reasonLine(false);
  // Empty stock or no staff only asks first (UX-004); it never blocks opening.
  const foot = h('div', { class: 'panel-foot' }, openBtn, why);
  openBtn.addEventListener('click', () => {
    if (isAriaDisabled(openBtn)) return;
    guardStartDay({ host: foot, before: why, getState: ctx.getState, start: () => send({ type: 'start_day' }), back: openBtn });
  });

  /** The step's one action: Bán thử (today's new item, #214), Sửa (Menu), Nhập gợi ý (Kho's suggestion), or the panel link. */
  const stepAction = (task: DayTask, s: GameState): HTMLElement[] => {
    const { tryItem } = task;
    if (tryItem) {
      const btn = h('button', { class: 'btn btn-primary btn-sm step-act', attrs: { type: 'button', 'data-action': 'try-item', 'aria-label': t('panels.tasks.tryItemSr', { name: itemName(tryItem) }) }, text: t('panels.tasks.tryItem') });
      btn.addEventListener('click', () => {
        send({ type: 'set_menu_item', itemId: tryItem, enabled: true });
        // The rebuilt list has no Bán thử: focus goes to the step marked now, or Sửa.
        (list.querySelector<HTMLElement>('.is-now > :is(.step-act, .link-btn)') ?? list.querySelector<HTMLElement>('[data-task="menu"] > .step-act'))?.focus();
      });
      return [btn];
    }
    if (task.id === 'menu') {
      return [h('button', { class: 'btn btn-secondary btn-sm step-act', attrs: { type: 'button', 'data-goto': 'menu' }, on: { click: () => openOtherPanel('menu') } }, t('panels.tasks.editMenu'))];
    }
    if (task.done) return [];
    if (task.id === 'event') return [eventLink(task.link)];
    if (task.id !== 'restock') return [linkBtn(task.link, task.panel)];
    const { cost, locked } = restockAction(s);
    const btn = h(
      'button',
      { class: 'btn btn-primary btn-sm step-act', attrs: { type: 'button', 'data-action': 'apply-restock', 'aria-label': t('panels.tasks.restockApplySr', { cost }) } },
      h('span', { class: 'step-act-text' }, h('span', { text: t('panels.tasks.restockApply') }), h('span', { class: 'step-act-sum', text: money(cost) })),
    );
    setAriaDisabled(btn, locked);
    btn.addEventListener('click', () => {
      if (!isAriaDisabled(btn)) send({ type: 'apply_restock' });
    });
    return [btn];
  };

  const noteId = uid('restock-note');
  w.watch(
    // The money and the restock sum matter only while preparing (the Nhập gợi ý step); in the open
    // shop they change every sale, and a rebuilt list would drop the focus and a press on Sửa (#168).
    // In the open shop the key keeps only the button's state (locked, on credit); the sum and the
    // credit line update in place below.
    (s) => {
      const r = restockAction(s);
      const state = `${r.locked}|${r.short > 0}|${r.cost > s.money}`;
      return `${s.phase}|${wayMissing(s)}|${JSON.stringify(dayTasks(s))}|${state}${s.phase === 'preparation' ? `|${s.money}|${JSON.stringify(r)}` : ''}`;
    },
    (_, s) => {
      const tasks = dayTasks(s);
      const required = tasks.filter((t) => !t.optional);
      const now = required.find((t) => !t.done);
      setChildren(
        list,
        ...required.map((task, i) => {
          const restock = task.id === 'restock' && !task.done ? restockAction(s) : null;
          const reason =
            restock && restock.locked
              ? h('p', { class: 'reason reason-danger step-why' }, ...withIcon('i-lock', t('panels.tasks.restockShort', { short: restock.short })), ' ', linkBtn(task.link, task.panel))
              : // Nhập gợi ý buys a pack on credit when the money is short: said here as Kho says it (#168).
                restock && restock.cost > s.money
                ? h('p', { id: noteId, class: 'reason step-why step-credit' }, ...withIcon('i-warning', t('panels.inventory.credit', { left: s.money - restock.cost })))
                : // The list was cut to fit the money: the button buys it, and this says what the rest needs.
                  restock && restock.short > 0
                  ? h('p', { id: noteId, class: 'reason step-why step-short' }, ...withIcon('i-warning', t('panels.tasks.restockShort', { short: restock.short })))
                  : null;
          return h(
            'li',
            { class: `prep-step${task.done ? ' is-done' : ''}${task === now ? ' is-now' : ''}`, attrs: { 'data-task': task.id, 'data-done': String(task.done), ...(task === now ? { 'aria-current': 'step' } : {}) } },
            h('span', { class: 'step-num', attrs: { 'aria-hidden': 'true' } }, task.done ? icon('i-check', { size: 16 }) : String(i + 1)),
            h(
              'div',
              { class: 'step-text' },
              h('p', { class: 'item-title' }, h('span', { class: 'sr-only', text: t(task.done ? 'panels.tasks.srDone' : 'panels.tasks.srNotDone') }), task.title),
              h('p', { class: 'item-meta', text: task.detail }),
              reason,
            ),
            !task.done && task.warn ? h('span', { class: 'item-status' }, h('span', { class: 'badge badge-warn' }, ...withIcon('i-warning', t('panels.tasks.attention')))) : null,
            ...stepAction(task, s),
          );
        }),
      );
      const apply = list.querySelector('[data-action="apply-restock"]');
      if (apply && list.querySelector(`#${noteId}`)) apply.setAttribute('aria-describedby', noteId);
      else apply?.removeAttribute('aria-describedby');
      const open = s.phase === 'preparation';
      const left = stepsLeft(tasks);
      setAriaDisabled(openBtn, !open);
      if (!open) setReason(why, openBtn, t('panels.tasks.alreadyOpen'));
      else if (left.length > 0) {
        const steps = t(left.length === 1 ? 'panels.tasks.leftStep' : 'panels.tasks.leftSteps', { steps: left.join(', ') });
        setReason(why, openBtn, wayMissing(s) ? `${t('street.notPicked')} ${steps}` : steps, 'i-info');
      } else if (wayMissing(s)) setReason(why, openBtn, t('street.notPickedOpen'), 'i-info');
      else setReason(why, openBtn, t('panels.tasks.allDone'), 'i-ok');
    },
  );

  // The Nhập gợi ý sum, its label and the line under it follow every sale without a rebuild.
  w.watch(
    (s) => {
      const r = restockAction(s);
      return `${r.cost}|${r.short}|${s.money}`;
    },
    (_, s) => {
      const apply = list.querySelector('[data-action="apply-restock"]');
      if (!apply) return;
      const { cost, short, locked } = restockAction(s);
      const sum = apply.querySelector('.step-act-sum');
      if (sum) sum.textContent = money(cost);
      apply.setAttribute('aria-label', t('panels.tasks.restockApplySr', { cost }));
      setAriaDisabled(apply as HTMLElement, locked);
      const note = list.querySelector(`#${noteId}`);
      if (note && cost > s.money) setChildren(note as HTMLElement, ...withIcon('i-warning', t('panels.inventory.credit', { left: s.money - cost })));
      else if (note && short > 0) setChildren(note as HTMLElement, ...withIcon('i-warning', t('panels.tasks.restockShort', { short })));
    },
  );

  // ---- Missions: compact tiles (goal and reward); a tile opens its full card under the tiles.
  const missionTitle = h('h3', { class: 'prep-label' }, t('panels.tasks.missions'));
  const missionTiles = h('div', { class: 'mission-tiles', attrs: { role: 'group', 'aria-label': t('panels.tasks.missions') } });
  const missionList = h('ul', { id: uid('missions'), class: 'stack', hidden: true, attrs: { 'aria-label': t('panels.tasks.missions') } });
  const missionEmpty = h('p', { class: 'item-meta mission-empty', text: t('panels.tasks.missionsNone'), hidden: true });
  let openMission: MissionId | null = null;
  const drawMissions = (s: GameState): void => {
    missionEmpty.hidden = s.missions.length > 0;
    missionTitle.hidden = missionTiles.hidden = s.missions.length === 0;
    if (openMission && !s.missions.some((m) => m.id === openMission)) openMission = null;
    setChildren(
      missionTiles,
      ...s.missions.map((m) => {
        const meta = MISSION_META[m.id];
        const reward = `+${moneyShort(m.rewardMoney)}`;
        const tile = h(
          'button',
          {
            class: `mission-tile${m.status === 'completed' ? ' is-done' : m.status === 'failed' ? ' is-missed' : ''}`,
            attrs: {
              type: 'button',
              'data-mission-tile': m.id,
              'data-status': m.status,
              'aria-expanded': String(openMission === m.id),
              'aria-controls': missionList.id,
              'aria-label': t('panels.tasks.missionTile', { title: meta.title, goal: meta.short(m.target), reward }),
            },
          },
          h('b', { class: 'mission-goal' }, m.status === 'completed' ? icon('i-check', { size: 16 }) : null, meta.short(m.target)),
          h('span', { class: 'mission-tile-reward', text: reward }),
        );
        tile.addEventListener('click', () => {
          openMission = openMission === m.id ? null : m.id;
          drawMissions(s);
          missionTiles.querySelector<HTMLElement>(`[data-mission-tile="${m.id}"]`)?.focus();
        });
        return tile;
      }),
    );
    missionList.hidden = openMission === null;
    setChildren(
      missionList,
      ...s.missions.map((m) => {
        const card = missionCard(s, m);
        card.hidden = m.id !== openMission;
        return card;
      }),
    );
  };
  w.watch((s) => `${JSON.stringify(s.missions)}|${s.missions.map((m) => JSON.stringify(missionView(s, m))).join('|')}`, (_, s) => drawMissions(s));

  // ---- Special order and the VIP: a folded row from day 2, when there is one (no "from day 2" line on day 1).
  const orderList = h('ul', { class: 'stack', attrs: { 'aria-label': t('panels.tasks.specialOrder') } });
  const vipLine = h('p', { class: 'intro intro-icon', attrs: { 'data-order-line': 'vip' } }, icon('i-star', { size: 16 }), h('span', { text: t('panels.tasks.vip') }));
  const orderFold = fold('order', 'i-cup-hot', h('div', { class: 'stack' }, vipLine, orderList));
  orderFold.title.textContent = t('panels.tasks.specialOrder');
  w.watch(
    (s) => `${specialOrderLines(s).join(',')}|${JSON.stringify(s.specialOrder ?? null)}`,
    (_, s) => {
      const lines = specialOrderLines(s).filter((l) => l !== 'hint');
      orderFold.el.hidden = lines.length === 0;
      orderList.hidden = !lines.includes('order');
      vipLine.hidden = !lines.includes('vip');
      setChildren(orderList, s.specialOrder ? specialOrderCard(s.specialOrder) : null);
      const order = s.specialOrder;
      orderFold.sum.textContent = order ? `${order.progress}/${order.target}` : lines.includes('vip') ? 'VIP' : '';
    },
  );

  // ---- Marketing (optional) and the regulars, one folded row.
  const marketingList = h('ul', { class: 'stack' });
  const regularTitle = h('h3', { class: 'section-title' }, ...withIcon('i-face-happy', t('panels.tasks.regulars'), 24));
  // Khách quen and Sổ khách quen in one list (UX-207): each row opens its book page in place, no modal.
  const regularSum = h('span');
  const regularIntro = h('p', { class: 'intro intro-icon', attrs: { 'data-book-sum': '' } }, icon('i-info', { size: 16 }), regularSum);
  const regularList = h('ul', { class: 'stack', attrs: { 'aria-label': t('panels.tasks.regulars') } });
  // A milestone toast's "Xem chuyện" (UX-310) opens the panel with that regular's page open.
  let pageOpen: string | null = pendingRegular;
  const revealed = pendingRegular;
  // UX-414: with the page, the milestone just reached has its cell open, so its story shows.
  let bookOpen: BookOpen | null = pendingRegular && pendingMilestone > 0 ? { regularId: pendingRegular, index: pendingMilestone - 1 } : null;
  pendingRegular = null;
  pendingMilestone = 0;
  let fresh = new Set<string>();
  // T-121: finished books of a long list, collapsed under the Thành tựu-style toggle.
  const olderId = uid('regular');
  const olderLabel = h('span');
  const olderBtn = h(
    'button',
    { class: 'btn btn-secondary btn-block ach-toggle', hidden: true, attrs: { type: 'button', 'aria-expanded': 'false', 'aria-controls': olderId, 'data-action': 'regulars-older' } },
    icon('i-face-happy'),
    olderLabel,
    icon('i-chevron-down', { size: 16, class: 'ach-chevron' }),
  );
  const olderList = h('ul', { id: olderId, class: 'stack', hidden: true, attrs: { 'aria-label': t('panels.tasks.regularsOlder') } });
  olderBtn.addEventListener('click', () => {
    const open = olderBtn.getAttribute('aria-expanded') !== 'true';
    olderBtn.setAttribute('aria-expanded', String(open));
    olderList.hidden = !open;
  });
  // #257: "Bạn của quán", one row per object a named guest gave; the whole section is absent before the first.
  let friendOpen: NamedGuestId | null = pendingFriend;
  const friendRevealed = pendingFriend !== null;
  pendingFriend = null;
  const friendList = h('ul', { class: 'stack', attrs: { 'aria-label': t('panels.tasks.friends') } });
  const friendBox = h('div', { class: 'stack', hidden: true, attrs: { 'data-friends': '' } }, h('h3', { class: 'section-title' }, ...withIcon('i-face-happy', t('panels.tasks.friends'), 24)), friendList);
  /** Puts the object away or out; the row is drawn again, so the focus goes back to its button. */
  const toggleObject = (object: ShopObject): void => {
    send({ type: 'set_object_away', objectId: object.id, away: !object.away });
    moreFold.body.querySelector<HTMLElement>(`:is([data-friend="${object.id}"], [data-book="${object.id}"]) [data-action="object-away"]`)?.focus();
  };
  const drawFriends = (objects: readonly ShopObject[], focus?: string): void => {
    setChildren(
      friendList,
      ...objects.flatMap((o) => {
        const guest = namedGuestById(o.id)?.id;
        if (!guest) return [];
        const onOpen = (): void => {
          friendOpen = friendOpen === guest ? null : guest;
          drawFriends(objects, `[data-friend="${guest}"] .regular-head`);
        };
        return [friendRow(o, guest, friendOpen === guest, onOpen, toggleObject)];
      }),
    );
    friendBox.hidden = friendList.childElementCount === 0;
    // No scroll: a guest who comes in draws the list again while the player reads another part.
    if (focus) friendList.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  };
  const regularBox = h('div', { class: 'stack', attrs: { 'data-regulars': '' } }, regularTitle, regularIntro, regularList, olderBtn, olderList);
  const moreFold = fold('more', 'i-marketing', h('div', { class: 'stack' }, marketingList, friendBox, regularBox));
  moreFold.title.textContent = t('panels.tasks.moreTitle');
  // A milestone toast's regular (UX-310): the row opens with the list.
  if (revealed || friendRevealed) openFold(moreFold.body);
  let objects: readonly ShopObject[] = [];
  /** Name, state and button of what this regular gave, for the end of the open page. */
  const regularObject = (id: string): HTMLElement | null => {
    const object = objects.find((o) => o.id === id);
    return object ? h('div', { class: 'book-object', attrs: { 'data-object': id } }, h('p', { class: 'item-meta' }, ...dotJoin(objectLine(object))), objectButton(object, toggleObject)) : null;
  };
  const drawRegulars = (pages: RegularBookPage[], focus?: string): void => {
    const reached = pages.reduce((n, p) => n + p.reached, 0);
    const total = pages.reduce((n, p) => n + p.milestones.length, 0);
    const met = pages.filter((p) => p.visits > 0).length;
    setChildren(regularSum, ...dotJoin([met === 0 ? t('panels.tasks.regularsNone') : t('panels.tasks.regularsMet', { met, total: pages.length }), t('panels.tasks.bookCount', { reached, total })]));
    // A toast's regular stays in the main list; a page opened by tap stays where it was.
    const keep = new Set(fresh);
    if (revealed) keep.add(revealed);
    const { shown, older } = splitRegularPages(pages, keep);
    olderBtn.hidden = older.length === 0;
    if (older.length === 0) olderList.hidden = true;
    else olderList.hidden = olderBtn.getAttribute('aria-expanded') !== 'true';
    olderLabel.textContent = t('panels.tasks.olderCount', { n: older.length });
    const rows = (list: RegularBookPage[]): HTMLElement[] =>
      list.map((p) =>
        regularRow(
          p,
          pageOpen === p.regular.id,
          bookOpen,
          () => {
            pageOpen = pageOpen === p.regular.id ? null : p.regular.id;
            drawRegulars(pages, `[data-book="${p.regular.id}"] [data-action="regular-page"]`);
          },
          (index) => {
            const same = bookOpen?.regularId === p.regular.id && bookOpen.index === index;
            bookOpen = same ? null : { regularId: p.regular.id, index };
            drawRegulars(pages, `[data-book="${p.regular.id}"] [data-milestone="${index + 1}"]`);
          },
          fresh.has(p.regular.id),
          regularObject(p.regular.id),
        ),
      );
    setChildren(regularList, ...rows(shown));
    setChildren(olderList, ...rows(older));
    if (focus) (regularList.querySelector<HTMLElement>(focus) ?? olderList.querySelector<HTMLElement>(focus))?.focus({ preventScroll: true });
  };
  w.watch(
    (s) => JSON.stringify(shopObjects(s).filter((o) => namedGuestById(o.id))),
    (_, s) => drawFriends(shopObjects(s), heldRow(friendList)),
  );
  w.watch(
    (s) => JSON.stringify([regularListPages(s).map((p) => [p.regular.id, p.visits, p.reached, isNewRegular(s, p.regular.id)]), shopObjects(s).filter((o) => !namedGuestById(o.id))]),
    (_, s) => {
      objects = shopObjects(s);
      const pages = regularListPages(s);
      fresh = new Set(pages.filter((p) => isNewRegular(s, p.regular.id)).map((p) => p.regular.id));
      drawRegulars(pages, heldRow(regularList, olderList));
    },
  );
  w.watch(
    (s) => `${s.day}|${JSON.stringify(dayTasks(s).find((t) => t.id === 'marketing') ?? null)}|${regularListPages(s).filter((p) => p.visits > 0).length}`,
    (_, s) => {
      const task = dayTasks(s).find((t) => t.id === 'marketing');
      setChildren(
        marketingList,
        task
          ? h(
              'li',
              { class: `item item-row${task.done ? ' is-done' : ''}`, attrs: { 'data-task': task.id, 'data-done': String(task.done) } },
              h('span', { class: 'item-icon' }, icon(task.done ? 'i-ok' : 'i-todo', { size: 32 })),
              h('div', { class: 'item-text' }, h('p', { class: 'item-title', text: task.title }), h('p', { class: 'item-meta', text: task.detail })),
              linkBtn(task.link, task.panel),
            )
          : null,
      );
      const pages = regularListPages(s);
      const met = pages.filter((p) => p.visits > 0).length;
      // Day 1 has no regulars yet: no list of eight "Chưa ghé quán" rows (#163); from day 2 the count shows.
      const regulars = s.day > 1 || met > 0;
      regularBox.hidden = !regulars;
      moreFold.sum.textContent = regulars ? t('panels.tasks.moreRegulars', { met, total: pages.length }) : task?.done ? t('panels.marketing.running') : t('panels.tasks.moreOptional');
    },
  );

  // ---- Achievements: a folded row once a tier is reached or from day 2.
  const achList = h('ul', { class: 'stack', attrs: { 'aria-label': t('panels.tasks.achievements') } });
  const achFold = fold('achievements', 'i-trophy', achList);
  const achBtn = achFold.head;
  achBtn.setAttribute('data-action', 'achievements');
  achFold.title.textContent = t('panels.tasks.achievements');
  w.watch(
    (s) => `${s.day}|${JSON.stringify(achievementProgress(s))}`,
    (_, s) => {
      const all = achievementProgress(s);
      const reached = all.reduce((n, a) => n + a.tier, 0);
      const total = all.reduce((n, a) => n + ACHIEVEMENTS[a.id].tiers.length, 0);
      achFold.sum.textContent = t('panels.tasks.achShort', { reached, total });
      achFold.el.hidden = s.day === 1 && reached === 0;
      setChildren(achList, ...all.map(achievementCard));
    },
  );

  // ---- Yesterday's report tips: a folded row with their count.
  const sugList = h('ul', { class: 'stack' });
  const sugFold = fold('tips', 'i-tip', sugList);
  sugFold.title.textContent = t('panels.tasks.suggestions');
  w.watch(
    (s) => s.lastReport ?? null,
    (report) => {
      const items = report?.suggestions ?? [];
      sugFold.el.hidden = items.length === 0;
      sugFold.sum.textContent = t('panels.tasks.sugCount', { n: items.length });
      setChildren(
        sugList,
        ...items.map((sug) =>
          h(
            'li',
            { class: 'item item-row' },
            h('span', { class: 'item-icon' }, icon('i-tip', { size: 32 })),
            h('div', { class: 'item-text' }, h('p', { class: 'item-title', text: suggestionText(sug) })),
            linkBtn(t(SUGGESTION_PANEL[sug.kind].link), SUGGESTION_PANEL[sug.kind].panel),
          ),
        ),
      );
    },
  );

  // Chơi tự do (#136): the gift, week goal, challenge and achievements give
  // nothing there, so they hide and one line says why.
  const sandboxNote = h('p', { class: 'intro intro-icon', hidden: true, attrs: { 'data-sandbox-note': '' } }, icon('i-info', { size: 16 }), h('span', { text: sandboxRulesText() }));
  const sandboxHidden = [giftFold.el, gift, goalBox, challengeBox, achFold.el, achBtn, achList];
  w.watch(
    (s) => isSandbox(s),
    (sandbox) => {
      sandboxNote.hidden = !sandbox;
      for (const el of sandboxHidden) el.classList.toggle('is-sandbox-off', sandbox);
    },
  );

  const folds = h('div', { class: 'prep-folds' }, giftFold.el, weekFold.el, orderFold.el, moreFold.el, achFold.el, sugFold.el);
  const prep = h(
    'div',
    { class: 'prep tasks-prep' },
    today,
    sandboxNote,
    street,
    list,
    decisionBox,
    missionTitle,
    missionEmpty,
    missionTiles,
    missionList,
    folds,
    foot,
  );
  body.append(prep);
  const state = ctx.getState();
  if (state) w.run(state);
  return { update: (s) => w.run(s) };
}
