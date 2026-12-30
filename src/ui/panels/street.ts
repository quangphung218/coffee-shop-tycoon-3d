import { canSetSellWay, nextWeekStories, sellWayOptions, streetOf, type SellWayOption } from '../../sim';
import { planSource, restockedFor } from '../../sim/inventory';
import { isSandbox } from '../../sim/custom';
import { WEEK_LENGTH } from '../../sim/data/week';
import { bookedGroupItem, highPriceDaysLeft, highWageDaysLeft } from '../../sim/policies';
import { weekDay } from '../../sim/progression';
import { todayPlan } from '../../sim/week';
import type { Command, GameState, SellWay } from '../../sim/types';
import { h, isAriaDisabled, setAriaDisabled, setChildren, uid, type Watcher } from '../core/dom';
import { AVATAR_CELLS, icon } from '../core/icons';
import { t } from '../core/i18n';
import { itemName } from '../core/names';
import { storyLine, WAY_ICONS, wayEffect, wayName } from '../core/streetText';
import { linkBtn, withIcon } from './widgets';

/**
 * The week's way to sell (#268): the picture of the three ways on Việc and
 * the line that stands in for Mức giá and Mức lương. The numbers all come
 * from sellWayOptions; nothing here says which way is best.
 */

/** Columns of the picture, the one the door of the largest way stands at, and the tallest stack. */
export const WAY_COLUMNS = 16;
export const WAY_DOOR_COLUMN = 13;
export const WAY_COINS = 10;

/** One way as drawn: whole columns and whole coins, on the scale all three share. */
export interface WayRow {
  way: SellWay;
  /** Columns before the door: what the shop can serve. */
  door: number;
  /** Heads inside, each on a stack of `coins`. */
  inside: number;
  /** Gray heads past the door, up to the last column. */
  outside: number;
  /** Coins under each head inside, 0 to WAY_COINS, to a tenth: the last coin of a stack may be cut. */
  coins: number;
}

/**
 * The heads are whole, so the stacks take up the rounding: a stack is the money
 * of its way over the heads drawn, and heads times coins is that money on the
 * scale all three share. With the profit of a guest rounded to a whole coin,
 * a player who compared the blocks lost over 7% in one week of six in a small
 * shop (docs/reports/street-stories.md).
 */
export function wayRows(options: readonly SellWayOption[]): WayRow[] {
  const head = Math.max(0, ...options.map((o) => o.capacity)) / WAY_DOOR_COLUMN;
  const heads = (guests: number): number => (head > 0 ? Math.round(guests / head) : 0);
  const inside = (o: SellWayOption): number => Math.min(heads(o.guests), heads(o.capacity));
  // A way nobody comes in for has no stack, and must not set the height of the others.
  const stack = (o: SellWayOption): number => (inside(o) >= 1 ? (Math.min(o.guests, o.capacity) * o.profitPerGuest) / inside(o) : 0);
  const top = Math.max(0, ...options.map(stack));
  return options.map((o) => ({
    way: o.way as SellWay,
    door: heads(o.capacity),
    inside: inside(o),
    outside: Math.min(WAY_COLUMNS, heads(o.guests)) - inside(o),
    coins: top > 0 ? Math.max(0, Math.round((10 * WAY_COINS * stack(o)) / top) / 10) : 0,
  }));
}

/** The picture in words, on the same scale: "Giá mềm. Bán −10%. 9 nhóm khách vào, quán kín, có khách đứng ngoài. 7/10 xu mỗi khách." */
export function wayLabel(row: WayRow, effect: string): string {
  const room = row.inside === 0 ? 'none' : row.outside > 0 ? 'queue' : row.inside >= row.door ? 'full' : 'free';
  return [wayName(row.way), effect, t(`street.room.${room}`, { n: row.inside }), ...(row.inside > 0 ? [t('street.coins', { n: row.coins, max: WAY_COINS })] : [])].map((s) => `${s}.`).join(' ');
}

/** The floor up to the door, a head on a stack of coins per column, gray heads past the door. */
function wayPicture(row: WayRow): HTMLElement {
  const heads = Array.from({ length: row.inside + row.outside }, (_, i) => {
    const out = i >= row.inside;
    return h('span', { class: `way-head${out ? ' is-out' : ''}` }, icon(`i-avatar-${i % AVATAR_CELLS}`, { size: 32 }), out ? null : h('span', { class: 'way-coins' }));
  });
  const el = h('span', { class: 'way-pic', attrs: { 'aria-hidden': 'true' } }, h('span', { class: 'way-floor' }), ...heads);
  el.style.setProperty('--door', String(row.door));
  el.style.setProperty('--coins', String(row.coins));
  return el;
}

/**
 * The box at the top of Việc in a week with stories, hidden in any other: the
 * stories and, while the way can be picked, the three ways as buttons. Once
 * one is picked, or the pick is over, only its name stays, with "Đổi" while it
 * can still change. Picking nothing blocks nothing.
 */
export function streetBox(w: Watcher<GameState>, send: (cmd: Command) => boolean): HTMLElement {
  const el = h('section', { class: 'street-box', hidden: true, attrs: { 'data-block': 'street', 'aria-label': t('street.pick') } });
  const whyId = uid('street-why');
  let changing = false;
  let last: GameState | null = null;

  const pick = (way: SellWay): void => {
    const was = changing;
    changing = false;
    if (!send({ type: 'set_sell_way', way })) {
      changing = was;
      return;
    }
    // The way picked before, picked again: nothing in the state changed, the box still closes.
    if (last) draw(last);
    el.querySelector<HTMLElement>('[data-action="change-way"]')?.focus();
  };

  function draw(s: GameState): void {
    last = s;
    // Drawn again when the shop grows or the day opens: the focus stays on its button.
    const focused = el.contains(document.activeElement) ? document.activeElement : null;
    const held = focused?.hasAttribute('data-way') ? `[data-way="${focused.getAttribute('data-way')}"]` : focused ? '[data-action="change-way"]' : null;
    const refocus = (): void => {
      if (held) el.querySelector<HTMLElement>(held)?.focus({ preventScroll: true });
    };
    const street = streetOf(s);
    el.hidden = street === null;
    if (!street) return setChildren(el);
    const booked = bookedGroupItem(s);
    const open = canSetSellWay(s);
    if (!open || street.way === null || booked) changing = false;
    if (!open || (street.way !== null && !changing)) {
      const change = h('button', { class: 'link-btn', attrs: { type: 'button', 'data-action': 'change-way', 'aria-label': t('street.changeSr') }, text: t('street.change') });
      change.addEventListener('click', () => {
        changing = true;
        draw(last!);
        el.querySelector<HTMLElement>('[data-way][aria-pressed="true"]')?.focus();
      });
      const chosen = h('p', { class: 'street-story', attrs: { 'data-chosen': street.way ?? 'usual' } }, icon(street.way ? 'i-check' : WAY_ICONS.usual, { size: 16 }), h('span', { text: wayName(street.way ?? 'usual') }));
      setChildren(el, ...street.stories.map((id) => storyLine(id, 16)), h('div', { class: 'street-sum' }, chosen, open && !booked ? change : null));
      refocus();
      return;
    }
    const rows = wayRows(sellWayOptions(s)).map((row) => {
      const effect = wayEffect(row.way, street.stories);
      const btn = h(
        'button',
        { class: 'way-btn', attrs: { type: 'button', 'data-way': row.way, 'aria-pressed': String(street.way === row.way), 'aria-label': wayLabel(row, effect) } },
        h('span', { class: 'way-top' }, icon(WAY_ICONS[row.way]), h('span', { class: 'way-name', text: wayName(row.way) }), h('span', { class: 'way-effect', text: effect })),
        wayPicture(row),
      );
      if (booked) {
        setAriaDisabled(btn, true);
        btn.setAttribute('aria-describedby', whyId);
      }
      btn.addEventListener('click', () => {
        if (!isAriaDisabled(btn)) pick(row.way);
      });
      return btn;
    });
    setChildren(
      el,
      ...street.stories.map((id) => storyLine(id)),
      booked ? h('p', { class: 'reason', id: whyId }, ...withIcon('i-lock', t('street.booked', { item: itemName(booked) }))) : null,
      h('div', { class: 'way-list', attrs: { role: 'group', 'aria-label': t('street.pick') } }, ...rows),
      h('p', { class: 'item-meta street-ads' }, icon('i-marketing', { size: 16 }), h('span', { text: t('street.ads') })),
      // Once a way is picked the Mục tiêu tuần block says it (weekGoalView); Chơi tự do has no week goal.
      street.way === null && !isSandbox(s) ? h('p', { class: 'item-meta', attrs: { 'data-line': 'goal-moves' }, text: t('street.goalMoves') }) : null,
    );
    refocus();
  }

  w.watch(
    (s) => {
      const street = streetOf(s);
      if (!street) return '';
      const open = canSetSellWay(s);
      // The model is read only while the ways show.
      const rows = open && (street.way === null || changing) ? JSON.stringify(wayRows(sellWayOptions(s))) : '';
      return `${s.day}|${open}|${street.way}|${street.stories.join()}|${bookedGroupItem(s) ?? ''}|${rows}`;
    },
    (_, s) => draw(s),
  );
  return el;
}

/**
 * Stands in for Mức giá (Menu) and Mức lương (Nhân viên) in a week with
 * stories, whose way to sell replaces both: the way, what it changes and,
 * while it can be picked, the link to Việc. `policy` is hidden meanwhile.
 */
export function wayRow(w: Watcher<GameState>, policy: HTMLElement): HTMLElement {
  const line = h('p', { class: 'item-meta' });
  const link = linkBtn(t('street.openTasks'), 'tasks');
  const el = h(
    'div',
    { class: 'setting', hidden: true, attrs: { 'data-block': 'sell-way' } },
    h('div', { class: 'setting-text' }, h('p', { class: 'item-title' }, ...withIcon('i-coin', t('street.wayTitle'), 24)), line),
    link,
  );
  w.watch(
    (s) => {
      const street = streetOf(s);
      return street ? `${street.way}|${street.stories.join()}|${canSetSellWay(s)}` : '';
    },
    (key, s) => {
      const street = streetOf(s);
      el.hidden = key === '';
      policy.hidden = key !== '';
      if (!street) return;
      const way = street.way ?? 'usual';
      const effect = wayEffect(way, street.stories);
      line.textContent = effect ? `${wayName(way)}: ${effect}` : wayName(way);
      link.hidden = !canSetSellWay(s);
    },
  );
  return el;
}

/**
 * Days of High left to show; null while it is not on. The Monday of a week
 * with stories puts both back to Chuẩn, so in the week before it High never
 * lasts past the Sunday.
 */
export function highDaysLeft(state: GameState, policy: 'price' | 'wage'): number | null {
  const left = policy === 'price' ? highPriceDaysLeft(state) : highWageDaysLeft(state);
  return left === null || nextWeekStories(state).length === 0 ? left : Math.min(left, WEEK_LENGTH + 1 - weekDay(state));
}

/** Whether the week still waits for its way to sell. */
export const wayMissing = (state: GameState): boolean => canSetSellWay(state) && streetOf(state)?.way === null;

/** Before a group is answered while the week has no way yet: the prepaid price would lock the pick for the day. Empty otherwise. */
export const groupFirstText = (state: GameState): string => (wayMissing(state) && !todayPlan(state)?.decision ? t('street.groupFirst') : '');

/** What an empty restock suggestion covers (restockedFor); 'street' in a week with stories that plans by the guests of the way. */
export function restockCovers(state: GameState): ReturnType<typeof restockedFor> | 'street' {
  return streetOf(state) && planSource(state) === 'model' ? 'street' : restockedFor(state);
}

/** The way as the restock line names it. */
export const currentWayName = (state: GameState): string => wayName(streetOf(state)?.way ?? 'usual');

