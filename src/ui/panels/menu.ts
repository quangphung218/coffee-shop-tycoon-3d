import { getIngredient } from '../../sim/data/ingredients';
import { menuUnlockLevel, upgradeUnlockLevel } from '../../sim/data/levels';
import { MENU } from '../../sim/data/menu';
import { dayUnlockDay } from '../../sim/data/week';
import { sellPrice } from '../../sim/customers';
import { stockOf } from '../../sim/inventory';
import { canChangePolicy, HIGH_PRICE_DAYS, HIGH_PRICE_WALKOUT, highPriceDaysLeft, highPriceJustEnded, policyLevel, PREMIUM_FROM_RATING, PRICE_POLICY } from '../../sim/policies';
import { isUnlocked, weekDay } from '../../sim/progression';
import type { GameState, MenuItemDef, MenuItemId, PolicyLevel, UpgradeId } from '../../sim/types';
import { MENU_REQUIRES, menuBlockedReason } from '../../sim/upgrades';
import { h, setAriaDisabled, setChildren, uid, Watcher } from '../core/dom';
import { formatMoney } from '../core/format';
import { fresh } from '../core/fresh';
import { MENU_ICONS } from '../core/iconMap';
import { icon } from '../core/icons';
import type { PanelContext, PanelHandle } from '../hud/panels';
import { openOtherPanel, reasonLine, segmented, sender, setIconText, setReason, toggle, withIcon } from './widgets';

const PRICE_OPTIONS: readonly { value: PolicyLevel; label: string }[] = [
  { value: 'low', label: 'Rẻ' },
  { value: 'standard', label: 'Chuẩn' },
  { value: 'high', label: 'Cao' },
];

const signedPct = (v: number): string => `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}%`;
const signedDec = (v: number): string => `${v > 0 ? '+' : '−'}${String(Math.round(Math.abs(v) * 100) / 100).replace('.', ',')}`;

/** "Cao: +15% tiền mỗi ly, khách khó tính hơn (−0,2 sao), ít khách hơn (−14%), 11% khách chê đắt bỏ về; …" */
export function pricePolicyHint(level: PolicyLevel): string {
  const p = PRICE_POLICY[level];
  if (level === 'standard') return 'Chuẩn: bán đúng giá gốc từng món, không đổi sao hay lượng khách.';
  const name = PRICE_OPTIONS.find((o) => o.value === level)!.label;
  const mood = p.stars > 0 ? 'khách dễ chịu hơn' : 'khách khó tính hơn';
  const crowd = p.arrivals > 1 ? 'đông khách hơn' : 'ít khách hơn';
  const base = `${name}: ${signedPct(p.priceMult - 1)} tiền mỗi ly, ${mood} (${signedDec(p.stars)} sao), ${crowd} (${signedPct(p.arrivals - 1)})`;
  if (level !== 'high') return `${base}.`;
  const walkout = Math.round(HIGH_PRICE_WALKOUT * 100);
  return `${base}, ${walkout}% khách chê đắt bỏ về; quán trên ${PREMIUM_FROM_RATING} sao hoặc có máy xịn thì đỡ hơn.`;
}

/** "Giá Cao còn N ngày." under Mức giá while the High price runs (today counted). */
export function highPriceLeftText(days: number): string {
  return `Giá Cao còn ${days} ngày.`;
}

/** The notice the day High ran out: only what the player can do. */
export const HIGH_PRICE_ENDED_TEXT = `Đặt lại giá Cao để giữ thêm ${HIGH_PRICE_DAYS} ngày.`;

/** The notice's button. */
export const HIGH_PRICE_RESET_TEXT = 'Đặt lại giá Cao';

/** Reason under a Mức giá / Mức lương choice that is locked for the day. */
export const POLICY_LOCKED_HINT = 'Đổi lúc chuẩn bị ngày mai.';

/**
 * Locks a Mức giá / Mức lương choice outside preparation (aria-disabled on the
 * group and its radios) with the reason under it; unlocks it while preparing.
 */
export function lockPolicyChoice(seg: HTMLElement, why: HTMLElement, state: GameState): void {
  const locked = !canChangePolicy(state);
  setAriaDisabled(seg, locked);
  for (const radio of seg.querySelectorAll<HTMLElement>('input')) setAriaDisabled(radio, locked);
  setReason(why, seg, locked ? POLICY_LOCKED_HINT : null);
}

/**
 * Badge and reason for an item or upgrade that is not open yet: "Mở ngày N"
 * while the week's calendar will open it on a later day, else "Mở ở cấp N".
 * Reaching the level first opens it, so a still-locked item waits for the day.
 */
export function unlockHint(state: GameState, kind: 'menu' | 'upgrade', id: MenuItemId | UpgradeId): { badge: string; reason: string } {
  const day = state.week ? dayUnlockDay(kind, id) : Infinity;
  if (day !== Infinity && day > weekDay(state)) return { badge: `Mở ngày ${day}`, reason: `Mở khoá vào ngày ${day} của tuần.` };
  const level = kind === 'menu' ? menuUnlockLevel(id as MenuItemId) : upgradeUnlockLevel(id as UpgradeId);
  return { badge: `Mở ở cấp ${level}`, reason: `Mở khoá ở Cấp ${level}.` };
}

/** Slot for the "Mới" label of a row opened this session (core/fresh); fill it with setFresh. */
export function freshBadge(): HTMLElement {
  return h('span', { class: 'badge badge-new', hidden: true, attrs: { 'data-fresh': '' } });
}

/** Shows "Mới" (sparkle + word) or empties the slot, so a hidden one adds no text to the row. */
export function setFresh(el: HTMLElement, on: boolean): void {
  el.hidden = !on;
  if (on) setIconText(el, 'i-sparkle', 'Mới');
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
    const def = getIngredient(need.id);
    return `${def.name}: cần ${need.qty} ${def.unit}/ly, còn ${stockOf(state, need.id)} ${def.unit}`;
  });
  return `Thiếu ${parts.join('; ')}.`;
}

/**
 * Short status label for an item the stock cannot make: "Thiếu Cam", or
 * "Thiếu Sữa tươi +1" so a long list never squeezes the row; the switch's
 * description (lockReason) names every ingredient.
 */
export function missingLabel(state: GameState, item: MenuItemDef): string | null {
  const [first, ...rest] = missingFor(state, item);
  if (!first) return null;
  return `Thiếu ${getIngredient(first.id).name}${rest.length > 0 ? ` +${rest.length}` : ''}`;
}

/**
 * Menu hôm nay: the Mức giá choice (locked outside preparation), then one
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
  w.text(intro, (s) => `Đang bán ${s.menu.filter((m) => m.enabled).length}/${MENU.length} món; món thiếu hàng vẫn bật được để Kho gợi ý nhập.`);

  // Mức giá: a trade-off set in place; the hint names what it gains and costs.
  const priceTitleId = uid('price-policy');
  // Set while preparing only; once open the choice is locked with the reason under it.
  const priceSeg = segmented('Mức giá', 'price', PRICE_OPTIONS, (level) => {
    const s = ctx.getState();
    if (s && canChangePolicy(s)) send({ type: 'set_policy', policy: 'price', level });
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
    text: HIGH_PRICE_RESET_TEXT,
    on: { click: () => send({ type: 'set_policy', policy: 'price', level: 'high' }) },
  });
  const priceEnded = h('div', { class: 'reason', hidden: true, attrs: { 'data-notice': 'price-ended', role: 'status' } }, h('p', { text: HIGH_PRICE_ENDED_TEXT }), resetBtn);
  w.watch(
    (s) => `${highPriceDaysLeft(s) ?? ''}|${highPriceJustEnded(s)}|${canChangePolicy(s)}`,
    (_, s) => {
      const left = highPriceDaysLeft(s);
      priceLeft.hidden = left === null;
      priceLeft.textContent = left === null ? '' : highPriceLeftText(left);
      // Setting a price only works while preparing, so the notice shows then.
      priceEnded.hidden = !(highPriceJustEnded(s) && canChangePolicy(s));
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
    (s) => canChangePolicy(s),
    (_, s) => lockPolicyChoice(priceSeg.el, priceWhy, s),
  );
  const priceRow = h(
    'div',
    { class: 'setting', attrs: { 'data-policy': 'price' } },
    h('div', { class: 'setting-text' }, h('p', { class: 'item-title', id: priceTitleId }, ...withIcon('i-coin', 'Mức giá', 24)), priceHint, priceLeft, priceEnded, priceWhy),
    priceSeg.el,
  );

  const rows = MENU.map((item) => {
    const why = reasonLine();
    why.classList.add('sr-only');
    const sw = toggle(`Bán ${item.name}`, 'Bán', 'Không', (next) => send({ type: 'set_menu_item', itemId: item.id, enabled: next }), { compact: true });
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
    const temp = item.temperature === 'hot' ? 'Nóng' : 'Lạnh';
    const popular = Math.max(1, Math.min(5, Math.round(item.popularity * 5)));
    const li = h(
      'li',
      { class: 'item item-row menu-row', attrs: { 'data-item': item.id } },
      h('span', { class: 'item-icon' }, icon(MENU_ICONS[item.id], { size: 32 })),
      h('div', { class: 'item-text' }, h('p', { class: 'item-title', text: item.name }), meta, detail, why),
      h('span', { class: 'item-status' }, missBadge, levelBadge, toolBadge, newBadge),
      sw.el,
    );
    w.watch(
      (s) => {
        const entry = s.menu.find((m) => m.id === item.id);
        return `${entry?.enabled ? 1 : 0}|${sellPrice(s, item.id)}|${lockReason(s, item) ?? ''}|${isUnlocked(s, 'menu', item.id)}|${weekDay(s)}|${menuBlockedReason(s, item.id) ?? ''}`;
      },
      (_, s) => {
        const entry = s.menu.find((m) => m.id === item.id);
        const enabled = !!entry?.enabled;
        // What a cup sells for at the chosen Mức giá.
        const price = sellPrice(s, item.id);
        // An item already on sale (an old save's right) can still be switched off.
        const levelLocked = !isUnlocked(s, 'menu', item.id) && !enabled;
        // Label order: Mở ngày / Mở ở cấp, then Cần <công cụ>, then Thiếu <nguyên liệu>.
        const needs = levelLocked || enabled ? null : menuBlockedReason(s, item.id);
        const locked = levelLocked || needs ? null : lockReason(s, item);
        const margin = price > 0 ? Math.round(((price - item.cost) / price) * 100) : 0;
        // Each part keeps its number whole; the line may wrap between them.
        setChildren(
          meta,
          icon(item.temperature === 'hot' ? 'i-flame' : 'i-cold', { size: 16 }),
          h('span', { class: 'meta-part', text: `Giá ${formatMoney(price)}` }),
          ' · ',
          h('span', { class: 'meta-part', text: `lãi ${margin}%` }),
        );
        detail.textContent = `Giá ${formatMoney(price)} · lãi ${formatMoney(price - item.cost)}/ly (${margin}%) · ${temp} · phổ biến ${popular}/5`;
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
          toolBadge.setAttribute('aria-label', `${needs}, mở Nâng cấp`);
        } else toolBadge.replaceChildren();
        missBadge.hidden = !locked;
        if (locked) {
          const label = missingLabel(s, item)!;
          setChildren(missBadge, ...withIcon('i-warning', label), icon('i-forward', { size: 16 }));
          missBadge.setAttribute('aria-label', `${label}, mở Kho`);
        }
        // Short stock never locks the switch: on, it puts the item's ingredients in Gợi ý nhập.
        // The switch's description, off screen: the full line, then the reason (amounts, unlock day or level) when one applies.
        sw.set(enabled, levelLocked || !!needs, detail.id);
        const reason = opens ? opens.reason : needs ? `${needs} để bán món này; mua ở Nâng cấp.` : locked;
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

  body.append(h('div', { class: 'prep' }, intro, priceRow, h('ul', { class: 'stack' }, ...rows)));
  const state = ctx.getState();
  if (state) w.run(state);
  return { update: (s) => w.run(s) };
}
