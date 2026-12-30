import { menuUnlockLevel, upgradeUnlockLevel } from '../../sim/data/levels';
import { MENU } from '../../sim/data/menu';
import { dayUnlockDay } from '../../sim/data/week';
import { sellPrice } from '../../sim/customers';
import { itemCost } from '../../sim/insights';
import { ITEM_PRICE_MAX_RATIO, ITEM_PRICE_MIN_RATIO, ITEM_PRICE_STEP, ITEM_WALKOUT_FROM_RATIO, itemPrice, itemPriceBand, itemPriceLock } from '../../sim/menuPrice';
import { stockOf } from '../../sim/inventory';
import { streetOf } from '../../sim';
import { bookedGroupItem, canChangePolicy, HIGH_PRICE_DAYS, HIGH_PRICE_WALKOUT, highPriceJustEnded, policyLevel, policyRefusal, PREMIUM_FROM_RATING, PRICE_POLICY } from '../../sim/policies';
import { isUnlocked, weekDay } from '../../sim/progression';
import type { Command, GameState, MenuItemDef, MenuItemId, PolicyId, PolicyLevel, UpgradeId } from '../../sim/types';
import { MENU_REQUIRES, menuBlockedMessage } from '../../sim/upgrades';
import { formatMessage, formatNumber, type Message } from '../../i18n/format';
import { h, isAriaDisabled, setAriaDisabled, setChildren, uid, Watcher } from '../core/dom';
import { currentLocale, t } from '../core/i18n';
import { ingredientName, ingredientUnit, itemName, messageLine } from '../core/names';
import { money } from '../core/l10n';
import { fresh } from '../core/fresh';
import { MENU_ICONS } from '../core/iconMap';
import { icon } from '../core/icons';
import type { PanelContext, PanelHandle } from '../hud/panels';
import { highDaysLeft, wayRow } from './street';
import { openOtherPanel, reasonLine, segmented, sender, setIconText, setReason, toggle, withIcon } from './widgets';

const PRICE_LEVELS: readonly PolicyLevel[] = ['low', 'standard', 'high'];

/** The Mức giá choices, labelled in the current locale. */
const priceOptions = (): { value: PolicyLevel; label: string }[] => PRICE_LEVELS.map((value) => ({ value, label: t(`panels.menu.price.${value}`) }));

/** A catalogue text of a sim Message (a blocked reason), its id params as names in the current locale, or null. */
export const messageText = (m: Message | null): string | null => messageLine(m);

const signedPct = (v: number): string => `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}%`;
const signedDec = (v: number): string => `${v > 0 ? '+' : '−'}${formatNumber(currentLocale(), Math.round(Math.abs(v) * 100) / 100)}`;

/** "Cao: +15% tiền mỗi ly, khách khó tính hơn (−0,2 sao), ít khách hơn (−14%), 11% khách chê đắt bỏ về; …" */
export function pricePolicyHint(level: PolicyLevel): string {
  const p = PRICE_POLICY[level];
  if (level === 'standard') return t('panels.menu.policyStandard');
  const params = {
    name: t(`panels.menu.price.${level}`),
    price: signedPct(p.priceMult - 1),
    mood: t(p.stars > 0 ? 'panels.menu.moodEasy' : 'panels.menu.moodHard'),
    stars: signedDec(p.stars),
    crowd: t(p.arrivals > 1 ? 'panels.menu.crowdMore' : 'panels.menu.crowdLess'),
    arrivals: signedPct(p.arrivals - 1),
  };
  if (level !== 'high') return t('panels.menu.policyHint', params);
  return t('panels.menu.policyHintHigh', { ...params, walkout: Math.round(HIGH_PRICE_WALKOUT * 100), premium: PREMIUM_FROM_RATING });
}

/** "Giá Cao còn N ngày." under Mức giá while the High price runs (today counted). */
export function highPriceLeftText(days: number): string {
  return t('panels.menu.highLeft', { days });
}

/** The notice the day High ran out: only what the player can do. */
export const highPriceEndedText = (): string => t('panels.menu.highEnded', { days: HIGH_PRICE_DAYS });

/** The notice's button. */
export const highPriceResetText = (): string => t('panels.menu.highReset');

/** highPriceEndedText and highPriceResetText in Vietnamese, for tests and callers outside the panels area. */
export const HIGH_PRICE_ENDED_TEXT = formatMessage('vi', 'panels.menu.highEnded', { days: HIGH_PRICE_DAYS });
export const HIGH_PRICE_RESET_TEXT = formatMessage('vi', 'panels.menu.highReset');

/** Reason under a Mức giá / Mức lương choice that is locked for the day (Vietnamese; the panels call t()). */
export const POLICY_LOCKED_HINT = formatMessage('vi', 'panels.menu.policyLocked');

/**
 * Locks a Mức giá / Mức lương choice while the sim refuses it (policyRefusal:
 * outside preparation, or Mức giá once a group prepaid) with the reason under
 * it (aria-disabled on the group and its radios); unlocks it otherwise.
 */
export function lockPolicyChoice(seg: HTMLElement, why: HTMLElement, state: GameState, policy: PolicyId): void {
  const locked = policyRefusal(state, policy) !== null;
  setAriaDisabled(seg, locked);
  for (const radio of seg.querySelectorAll<HTMLElement>('input')) setAriaDisabled(radio, locked);
  const booked = canChangePolicy(state) ? bookedGroupItem(state) : null;
  setReason(why, seg, !locked ? null : booked ? t('panels.menu.policyBooked', { item: itemName(booked) }) : t('panels.menu.policyLocked'));
}

/**
 * Badge and reason for an item or upgrade that is not open yet: "Mở ngày N"
 * while the week's calendar will open it on a later day, else "Mở ở cấp N".
 * Reaching the level first opens it, so a still-locked item waits for the day.
 */
export function unlockHint(state: GameState, kind: 'menu' | 'upgrade', id: MenuItemId | UpgradeId): { badge: string; reason: string; byDay: boolean } {
  const day = state.week ? dayUnlockDay(kind, id) : Infinity;
  if (day !== Infinity && day > weekDay(state)) return { badge: t('panels.menu.unlockDayBadge', { day }), reason: t('panels.menu.unlockDayReason', { day }), byDay: true };
  const level = kind === 'menu' ? menuUnlockLevel(id as MenuItemId) : upgradeUnlockLevel(id as UpgradeId);
  return { badge: t('panels.menu.unlockLevelBadge', { level }), reason: t('panels.menu.unlockLevelReason', { level }), byDay: false };
}

/** Slot for the "Mới" label of a row opened this session (core/fresh); fill it with setFresh. */
export function freshBadge(): HTMLElement {
  return h('span', { class: 'badge badge-new', hidden: true, attrs: { 'data-fresh': '' } });
}

/** Shows "Mới" (sparkle + word) or empties the slot, so a hidden one adds no text to the row. */
export function setFresh(el: HTMLElement, on: boolean): void {
  el.hidden = !on;
  if (on) setIconText(el, 'i-sparkle', t('panels.menu.fresh'));
  else el.replaceChildren();
}

/** Ingredients the stock lacks for one cup of `item`. */
function missingFor(state: GameState, item: MenuItemDef): MenuItemDef['ingredients'] {
  return item.ingredients.filter((need) => stockOf(state, need.id) < need.qty);
}

/** Why an item cannot be made from the stock, or null when it can. */
export function lockReason(state: GameState, item: MenuItemDef): string | null {
  const missing = missingFor(state, item);
  if (missing.length === 0) return null;
  const parts = missing.map((need) => {
    // Quantities as String(), as before #134: never regrouped or re-rounded.
    return t('panels.menu.lackPart', { name: ingredientName(need.id), need: String(need.qty), unit: ingredientUnit(need.id), have: String(stockOf(state, need.id)) });
  });
  return t('panels.menu.lackReason', { parts: parts.join('; ') });
}

/**
 * Short status label for an item the stock cannot make: "Thiếu Cam", or
 * "Thiếu Sữa tươi +1" so a long list never squeezes the row; the switch's
 * description (lockReason) names every ingredient.
 */
export function missingLabel(state: GameState, item: MenuItemDef): string | null {
  const [first, ...rest] = missingFor(state, item);
  if (!first) return null;
  const name = ingredientName(first.id);
  return rest.length > 0 ? t('panels.menu.missingMore', { name, more: rest.length }) : t('panels.menu.missing', { name });
}

/** Intro of Giá từng món: the band, when it can change and how Mức giá applies on top. */
export const itemPriceIntro = (): string =>
  t('panels.menu.itemPriceIntro', { min: Math.round(ITEM_PRICE_MIN_RATIO * 100), max: Math.round(ITEM_PRICE_MAX_RATIO * 100), walkout: Math.round(ITEM_WALKOUT_FROM_RATIO * 100) });

/** The same in a week with stories (#268): the week's way applies on top, and a guest who finds an item dear does not come in. */
const streetItemPriceIntro = (): string =>
  t('street.itemPriceIntro', { min: Math.round(ITEM_PRICE_MIN_RATIO * 100), max: Math.round(ITEM_PRICE_MAX_RATIO * 100), walkout: Math.round(ITEM_WALKOUT_FROM_RATIO * 100) });

/** Reason under Giá từng món outside preparation (Vietnamese, for tests; the panel calls t()). */
export const ITEM_PRICE_LOCKED_HINT = formatMessage('vi', 'panels.menu.itemPriceLocked');

/** "Đắt" label of an item priced past ITEM_WALKOUT_FROM_RATIO (some customers walk out); Vietnamese, for tests. */
export const ITEM_PRICE_DEAR_TEXT = formatMessage('vi', 'panels.menu.dear');

/** Meta line of a Giá từng món row: "Vốn 6.900đ · lãi 18.100đ/ly · hôm qua 14 ly"; each part keeps its number whole. */
export function itemPriceMetaParts(cost: number, sell: number, yesterday: number | null): string[] {
  return [
    t('panels.menu.metaCost', { cost }),
    t('panels.menu.metaProfit', { profit: sell - cost }),
    yesterday === null ? t('panels.menu.metaNotSold') : t('panels.menu.metaSold', { n: yesterday }),
  ];
}

/**
 * Giá từng món (#131): one row per item on sale (icon | name + "Vốn · lãi/ly ·
 * hôm qua" | "Đắt" label | − price + stepper). The stepper shows the menu
 * price the player sets; the lãi is on what a cup sells for (sellPrice, with
 * Mức giá and upgrades). The buttons step ITEM_PRICE_STEP inside the item's
 * band and are aria-disabled at its ends, outside preparation and for the
 * drink a group prepaid today (itemPriceLock), with the reason under the
 * section title.
 */
function itemPriceSection(w: Watcher<GameState>, send: (cmd: Command) => boolean, getState: () => GameState | null): HTMLElement {
  const why = reasonLine(false);
  const list = h('ul', { class: 'stack', attrs: { 'data-list': 'item-prices' } });
  const rows = MENU.map((item) => {
    const band = itemPriceBand(item.id);
    const meta = h('p', { class: 'item-meta' });
    const dear = h('span', { class: 'badge badge-warn', hidden: true, attrs: { 'data-badge': 'dear' } });
    const value = h('output', { class: 'step-input step-value', attrs: { 'aria-live': 'polite' } });
    const dec = h('button', { class: 'step-btn', attrs: { type: 'button', 'data-step': 'down', 'aria-label': t('panels.menu.priceDown', { item: itemName(item.id), step: ITEM_PRICE_STEP }) }, text: '−' });
    const inc = h('button', { class: 'step-btn', attrs: { type: 'button', 'data-step': 'up', 'aria-label': t('panels.menu.priceUp', { item: itemName(item.id), step: ITEM_PRICE_STEP }) }, text: '+' });
    const stepBy = (delta: number) => (e: Event) => {
      if (isAriaDisabled(e.currentTarget as HTMLElement)) return;
      const s = getState();
      if (s) send({ type: 'set_item_price', itemId: item.id, price: itemPrice(s, item.id) + delta });
    };
    dec.addEventListener('click', stepBy(-ITEM_PRICE_STEP));
    inc.addEventListener('click', stepBy(ITEM_PRICE_STEP));
    const stepper = h('div', { class: 'stepper price-step', attrs: { role: 'group', 'aria-label': t('panels.menu.priceGroup', { item: itemName(item.id) }) } }, dec, value, inc);
    const li = h(
      'li',
      // data-price-item, not data-item: the switch rows above own [data-item] (tests and scripts/check-layout.mjs select by it).
      { class: 'item item-row price-row', hidden: true, attrs: { 'data-price-item': item.id } },
      h('span', { class: 'item-icon' }, icon(MENU_ICONS[item.id], { size: 32 })),
      h('div', { class: 'item-text' }, h('p', { class: 'item-title', text: itemName(item.id) }), meta),
      h('span', { class: 'item-status' }, dear),
      stepper,
    );
    w.watch(
      (s) => {
        const enabled = !!s.menu.find((m) => m.id === item.id)?.enabled;
        if (!enabled) return '0';
        return `1|${itemPrice(s, item.id)}|${sellPrice(s, item.id)}|${itemCost(s, item.id)}|${s.history.at(-1)?.sold[item.id] ?? ''}|${s.history.length}|${itemPriceLock(s, item.id) !== null}`;
      },
      (key, s) => {
        li.hidden = key === '0';
        if (li.hidden) return;
        const price = itemPrice(s, item.id);
        const last = s.history.at(-1);
        const parts = itemPriceMetaParts(itemCost(s, item.id), sellPrice(s, item.id), last ? (last.sold[item.id] ?? 0) : null);
        // No-break space before the dot: the line may wrap after "·", never start with it.
        setChildren(meta, ...parts.flatMap((t, i) => [...(i > 0 ? ['\u00a0· '] : []), h('span', { class: 'meta-part', text: t })]));
        value.textContent = money(price);
        const locked = itemPriceLock(s, item.id) !== null;
        setAriaDisabled(dec, locked || price - ITEM_PRICE_STEP < band.min);
        setAriaDisabled(inc, locked || price + ITEM_PRICE_STEP > band.max);
        // While locked the reason under the section title describes both buttons.
        for (const btn of [dec, inc]) {
          if (locked) btn.setAttribute('aria-describedby', why.id);
          else btn.removeAttribute('aria-describedby');
        }
        dear.hidden = price / band.base <= ITEM_WALKOUT_FROM_RATIO;
        dear.textContent = dear.hidden ? '' : t('panels.menu.dear');
        li.title = t('panels.menu.priceTitle', { item: itemName(item.id), price, base: band.base, min: band.min, max: band.max, parts: parts.join(' · ') });
      },
    );
    return li;
  });
  list.append(...rows);
  const intro = h('p', { class: 'item-meta', attrs: { 'data-hint': 'item-price' } });
  w.text(intro, (s) => (streetOf(s) ? streetItemPriceIntro() : itemPriceIntro()));
  const empty = h('p', { class: 'item-meta', hidden: true, attrs: { 'data-hint': 'item-price-empty' }, text: t('panels.menu.itemPriceEmpty') });
  w.watch(
    (s) => `${canChangePolicy(s)}|${bookedGroupItem(s) ?? ''}|${s.menu.some((m) => m.enabled)}`,
    (_, s) => {
      const booked = bookedGroupItem(s);
      const reason = !canChangePolicy(s) ? t('panels.menu.itemPriceLocked') : booked ? t('panels.menu.itemPriceBooked', { item: itemName(booked) }) : '';
      why.hidden = !reason;
      setIconText(why, reason ? 'i-lock' : null, reason);
      empty.hidden = s.menu.some((m) => m.enabled);
    },
  );
  return h(
    'section',
    { class: 'stack', attrs: { 'aria-label': t('panels.menu.itemPrices'), 'data-section': 'item-prices' } },
    h('h3', { class: 'section-title' }, ...withIcon('i-coin', t('panels.menu.itemPrices'), 24)),
    intro,
    why,
    empty,
    list,
  );
}

/**
 * Menu hôm nay: the Mức giá choice (locked outside preparation and once a group prepaid), then one
 * compact row per item (icon | name + "[hot/cold] Giá · lãi %" with one status
 * label under it | small switch). The full line (margin per cup,
 * popularity) is the switch's description and the row's title. An item the
 * stock cannot make shows a "Thiếu Cam" button that opens Kho (the amounts
 * only in its description); an item not open yet shows "Mở ngày N" or "Mở ở
 * cấp N" (unlockHint) and stays off; an open item whose tool is not bought
 * (menuBlockedReason) shows a "Cần Tháp cold brew" button that opens Nâng cấp
 * and stays off. An item short of stock can still be switched on or off.
 */
export function renderMenuPanel(body: HTMLElement, ctx: PanelContext): PanelHandle {
  const w = new Watcher<GameState>();
  const send = sender(ctx, (s) => w.run(s));
  const intro = h('p', { class: 'intro' });
  w.text(intro, (s) => t('panels.menu.intro', { on: s.menu.filter((m) => m.enabled).length, all: MENU.length }));

  // Mức giá: a trade-off set in place; the hint names what it gains and costs.
  const priceTitleId = uid('price-policy');
  // Set while preparing only; once open, or once a group prepaid, the choice is locked with the reason under it.
  const priceSeg = segmented(t('panels.menu.policyTitle'), 'price', priceOptions(), (level) => {
    const s = ctx.getState();
    if (s && !policyRefusal(s, 'price')) send({ type: 'set_policy', policy: 'price', level });
    else if (s) priceSeg.set(policyLevel(s, 'price'));
  });
  priceSeg.el.removeAttribute('aria-label');
  priceSeg.el.setAttribute('aria-labelledby', priceTitleId);
  const priceHint = h('p', { class: 'item-meta', attrs: { 'data-hint': 'price' } });
  const priceWhy = reasonLine(false);
  // E-28: days of High left while it runs; the day it ran out, a notice with a button that sets it again.
  const priceLeft = h('p', { class: 'item-meta', hidden: true, attrs: { 'data-hint': 'price-left' } });
  const resetBtn = h('button', {
    class: 'btn btn-secondary btn-sm',
    attrs: { type: 'button', 'data-action': 'price-high-again' },
    text: highPriceResetText(),
    on: { click: () => send({ type: 'set_policy', policy: 'price', level: 'high' }) },
  });
  const priceEnded = h('div', { class: 'reason', hidden: true, attrs: { 'data-notice': 'price-ended', role: 'status' } }, h('p', { text: highPriceEndedText() }), resetBtn);
  w.watch(
    (s) => `${highDaysLeft(s, 'price') ?? ''}|${highPriceJustEnded(s)}|${policyRefusal(s, 'price') === null}`,
    (_, s) => {
      const left = highDaysLeft(s, 'price');
      priceLeft.hidden = left === null;
      priceLeft.textContent = left === null ? '' : highPriceLeftText(left);
      // The notice shows only while its button works.
      priceEnded.hidden = !(highPriceJustEnded(s) && !policyRefusal(s, 'price'));
    },
  );
  w.watch(
    (s) => policyLevel(s, 'price'),
    (level) => {
      priceSeg.set(level);
      priceHint.textContent = pricePolicyHint(level);
    },
  );
  w.watch(
    (s) => `${canChangePolicy(s)}|${bookedGroupItem(s) ?? ''}`,
    (_, s) => lockPolicyChoice(priceSeg.el, priceWhy, s, 'price'),
  );
  const priceRow = h(
    'div',
    { class: 'setting', attrs: { 'data-policy': 'price' } },
    h('div', { class: 'setting-text' }, h('p', { class: 'item-title', id: priceTitleId }, ...withIcon('i-coin', t('panels.menu.policyTitle'), 24)), priceHint, priceLeft, priceEnded, priceWhy),
    priceSeg.el,
  );

  const rows = MENU.map((item) => {
    const why = reasonLine();
    why.classList.add('sr-only');
    const sw = toggle(t('panels.menu.sellItem', { item: itemName(item.id) }), t('panels.menu.sellOn'), t('panels.menu.sellOff'), (next) => send({ type: 'set_menu_item', itemId: item.id, enabled: next }), { compact: true });
    // One flat label slot (design/p20 §5): "Mở ngày N" / "Mở ở cấp N", "Cần <công cụ>" or "Thiếu Cam", never two; empty while sellable.
    // "Thiếu Cam" is itself the way to Kho, so the row needs no link line.
    const missBadge = h('button', {
      class: 'badge badge-danger badge-btn',
      hidden: true,
      attrs: { type: 'button', 'data-lock': 'stock', 'data-goto': 'inventory', 'aria-describedby': why.id },
      on: { click: () => openOtherPanel('inventory') },
    });
    const levelBadge = h('span', { class: 'badge badge-neutral', hidden: true, attrs: { 'data-lock': 'level' } });
    // "Cần Tháp cold brew": the item is open but its tool is not bought yet; the label opens Nâng cấp (the whole panel, not the tool's row).
    const tool = MENU_REQUIRES[item.id];
    const toolBadge = h('button', {
      class: 'badge badge-danger badge-btn',
      hidden: true,
      attrs: { type: 'button', 'data-lock': 'tool', 'data-goto': 'upgrades', 'aria-describedby': why.id },
      on: { click: () => openOtherPanel('upgrades') },
    });
    const newBadge = freshBadge();
    const meta = h('p', { class: 'item-meta' });
    // The full line for screen readers (the switch's description while nothing blocks it) and as the row's title.
    const detail = h('span', { class: 'sr-only', id: uid('menu-detail') });
    const temp = t(item.temperature === 'hot' ? 'panels.menu.hot' : 'panels.menu.cold');
    const popular = Math.max(1, Math.min(5, Math.round(item.popularity * 5)));
    const li = h(
      'li',
      { class: 'item item-row menu-row', attrs: { 'data-item': item.id } },
      h('span', { class: 'item-icon' }, icon(MENU_ICONS[item.id], { size: 32 })),
      h('div', { class: 'item-text' }, h('p', { class: 'item-title', text: itemName(item.id) }), meta, detail, why),
      h('span', { class: 'item-status' }, missBadge, levelBadge, toolBadge, newBadge),
      sw.el,
    );
    w.watch(
      (s) => {
        const entry = s.menu.find((m) => m.id === item.id);
        return `${entry?.enabled ? 1 : 0}|${sellPrice(s, item.id)}|${itemCost(s, item.id)}|${lockReason(s, item) ?? ''}|${isUnlocked(s, 'menu', item.id)}|${weekDay(s)}|${messageText(menuBlockedMessage(s, item.id)) ?? ''}`;
      },
      (_, s) => {
        const entry = s.menu.find((m) => m.id === item.id);
        const enabled = !!entry?.enabled;
        // What a cup sells for at the chosen Mức giá.
        const price = sellPrice(s, item.id);
        // An item already on sale (an old save's right) can still be switched off.
        const levelLocked = !isUnlocked(s, 'menu', item.id) && !enabled;
        // Label order: Mở ngày / Mở ở cấp, then Cần <công cụ>, then Thiếu <nguyên liệu>.
        const needs = levelLocked || enabled ? null : messageText(menuBlockedMessage(s, item.id));
        const locked = levelLocked || needs ? null : lockReason(s, item);
        // Same cost as the report's margin table (itemCost: today's ingredient prices and difficulty).
        const cost = itemCost(s, item.id);
        const margin = price > 0 ? Math.round(((price - cost) / price) * 100) : 0;
        // Each part keeps its number whole; the line may wrap between them.
        setChildren(
          meta,
          icon(item.temperature === 'hot' ? 'i-flame' : 'i-cold', { size: 16 }),
          h('span', { class: 'meta-part', text: t('panels.menu.metaPrice', { price }) }),
          ' · ',
          h('span', { class: 'meta-part', text: t('panels.menu.metaMargin', { pct: margin }) }),
        );
        detail.textContent = t('panels.menu.detail', { price, profit: price - cost, pct: margin, temp, popular });
        li.title = detail.textContent;
        // Dashed frame and lock icon mean "not open yet" only; missing stock is one warning label.
        li.classList.toggle('is-locked', levelLocked);
        const opens = levelLocked ? unlockHint(s, 'menu', item.id) : null;
        levelBadge.hidden = !opens;
        if (opens) setIconText(levelBadge, 'i-lock', opens.badge);
        toolBadge.hidden = !needs;
        if (needs && tool) {
          // Same build as "Thiếu …" below: only the words differ.
          setChildren(toolBadge, ...withIcon('i-warning', needs), icon('i-forward', { size: 16 }));
          toolBadge.setAttribute('aria-label', t('panels.menu.toolAria', { needs }));
        } else toolBadge.replaceChildren();
        missBadge.hidden = !locked;
        if (locked) {
          const label = missingLabel(s, item)!;
          setChildren(missBadge, ...withIcon('i-warning', label), icon('i-forward', { size: 16 }));
          missBadge.setAttribute('aria-label', t('panels.menu.missingAria', { label }));
        }
        // Short stock never locks the switch: on, it puts the item's ingredients in Gợi ý nhập.
        // The switch's description, off screen: the full line, then the reason (amounts, unlock day or level) when one applies.
        sw.set(enabled, levelLocked || !!needs, detail.id);
        const reason = opens ? opens.reason : needs ? t('panels.menu.toolReason', { needs }) : locked;
        setReason(why, sw.el, reason, opens || needs ? 'i-lock' : null);
      },
    );
    // "Mới" only in an empty label slot; runs after the labels above are set.
    w.watch(
      () => fresh.has('menu', item.id) && !!missBadge.hidden && !!levelBadge.hidden && !!toolBadge.hidden,
      (on) => setFresh(newBadge, on),
    );
    return li;
  });

  body.append(h('div', { class: 'prep' }, intro, priceRow, wayRow(w, priceRow), h('ul', { class: 'stack' }, ...rows), itemPriceSection(w, send, () => ctx.getState())));
  const state = ctx.getState();
  if (state) w.run(state);
  return { update: (s) => w.run(s) };
}
