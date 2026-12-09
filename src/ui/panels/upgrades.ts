import { isSandbox } from '../../sim/custom';
import { LEVELS, maxLevelBonus, upgradeUnlockLevel } from '../../sim/data/levels';
import { getUpgrade, levelEffect, totalUpgradeEffect, UPGRADES, upgradeTier } from '../../sim/data/upgrades';
import { ratingBonusAppeal } from '../../sim/policies';
import { isUnlocked, weekDay } from '../../sim/progression';
import {
  DECOR_REFUND_SHARE,
  isRemovableDecor,
  maxUpgradeLevel,
  nextTicketUpgrade,
  nextUpgradeCost,
  nextUpgradeTicketCost,
  ownedPriceBonus,
  upgradeBlockedMessage,
  upgradeLevel,
  upgradeLevelPrice,
} from '../../sim/upgrades';
import type { GameState, UpgradeDef, UpgradeEffect, UpgradeId } from '../../sim/types';
import { h, isAriaDisabled, setAriaDisabled, uid, Watcher } from '../core/dom';
import { formatNumber } from '../../i18n/format';
import { currentLocale, t } from '../core/i18n';
import { upgradeName } from '../core/names';
import { moneyShort, moneyTitle } from '../core/l10n';
import { fresh } from '../core/fresh';
import { UPGRADE_ICONS } from '../core/iconMap';
import { type IconId, loadTierAtlas, tierIcon } from '../core/icons';
import type { PanelContext, PanelHandle } from '../hud/panels';
import { freshBadge, messageText, setFresh, unlockHint } from './menu';
import { STYLES_PANEL_ID } from './styles';
import { inlineConfirm, keepFocus, linkBtn, reasonLine, sender, setIconText, setReason, shortOfMoney, temSourcesText, withIcon } from './widgets';

/** Heading per upgrade `category` (design/p20 §4): equipment / space / decor. */
const GROUP_ORDER: readonly { icon: IconId; category: UpgradeDef['category'] }[] = [
  { icon: UPGRADE_ICONS.better_machine, category: 'equipment' },
  { icon: UPGRADE_ICONS.tables, category: 'space' },
  { icon: UPGRADE_ICONS.plants, category: 'decor' },
];

/** The three category groups, each listing its upgrades by unlock level then data order; `title` reads the current locale. */
export const UPGRADE_GROUPS: readonly { readonly title: string; icon: IconId; ids: readonly UpgradeId[] }[] = GROUP_ORDER.map((g) => ({
  get title() {
    return t(`panels.upgrades.group.${g.category}`);
  },
  icon: g.icon,
  ids: UPGRADES.filter((u) => u.category === g.category)
    .map((u, i) => ({ id: u.id, level: upgradeUnlockLevel(u.id), i }))
    .sort((a, b) => a.level - b.level || a.i - b.i)
    .map((u) => u.id),
}));

const pct = (v: number): string => `${Math.round(v * 100)}%`;
const dec = (v: number): string => formatNumber(currentLocale(), Math.round(v * 100) / 100);
/** "6,5%": a percent kept to one decimal, for price bonuses. */
const pctDec = (v: number): string => `${formatNumber(currentLocale(), Math.round(v * 1000) / 10)}%`;

/** Label of a row (or its next level) waiting on the shop level. */
export const needShopLevel = (level: number): string => t('panels.upgrades.needLevel', { level });

/** Summary of the collapsed group holding the rows a later shop level opens. */
export const laterGroupTitle = (n: number): string => t('panels.upgrades.later', { n });

/** Summary of the collapsed group holding the rows at their cap for good (UX-503). */
export const maxedGroupTitle = (n: number): string => t('panels.upgrades.maxedGroup', { n });

/** At its cap and no later shop level raises it: the row shows "Tối đa" and goes to "Đã tối đa" (UX-503). */
export function isMaxedForGood(state: GameState, id: UpgradeId): boolean {
  return nextUpgradeCost(state, id) === null && nextBonusShopLevel(state, id) === null && (upgradeLevel(state, id) > 0 || isUnlocked(state, 'upgrade', id));
}

/** A next level is on sale now (open, not at its cap), whatever money or Tem it needs: such rows lead their group (UX-503). */
function onSale(state: GameState, id: UpgradeId): boolean {
  return nextUpgradeCost(state, id) !== null && (upgradeLevel(state, id) > 0 || isUnlocked(state, 'upgrade', id));
}

/**
 * The line over the groups once a row is maxed (UX-503): how many rows can
 * still go up and how many are done; with every row maxed, that it is all
 * done and the Tem left go to Phong cách. Empty (line hidden) while none is maxed.
 */
export function upgradeProgressText(state: GameState): string {
  const maxed = UPGRADES.filter((u) => isMaxedForGood(state, u.id)).length;
  if (maxed === 0) return '';
  if (maxed < UPGRADES.length) return t('panels.upgrades.progress', { left: UPGRADES.length - maxed, maxed });
  const tem = state.retention?.tickets ?? 0;
  return tem > 0 ? t('panels.upgrades.allDoneTem', { n: UPGRADES.length, tem }) : t('panels.upgrades.allDone', { n: UPGRADES.length });
}

/** Every upgrade is at its cap for good (upgradeProgressText's last line). */
function allMaxed(state: GameState): boolean {
  return UPGRADES.every((u) => isMaxedForGood(state, u.id));
}

/**
 * Not bought and not open yet (isUnlocked: shop level, week day, Chơi tự do):
 * the row goes to "Mở ở cấp sau".
 */
export function waitsForLevel(state: GameState, id: UpgradeId): boolean {
  return upgradeLevel(state, id) === 0 && !isUnlocked(state, 'upgrade', id);
}

/** "mỗi cấp …", or "cấp N: …" when the next level (`canBuy`) is an extra one with its own effect. */
export function levelEffectText(def: UpgradeDef, level: number, canBuy: boolean): string {
  const next = level + 1;
  return canBuy && next > def.maxLevel && def.extraLevels?.[next - def.maxLevel - 1] ? t('panels.upgrades.levelNext', { level: next, effect: effectText(levelEffect(def, next)) })
    : t('panels.upgrades.perLevel', { effect: effectText(def.effectPerLevel) });
}

/** "+2 chỗ ngồi · +0,05 sao mỗi đơn · +4% khách · pha nhanh hơn 20%" per level. */
export function effectText(e: UpgradeEffect): string {
  const parts: string[] = [];
  if (e.capacity) parts.push(t('panels.upgrades.effect.capacity', { n: e.capacity }));
  if (e.ratingBonus) parts.push(t('panels.upgrades.effect.rating', { n: dec(e.ratingBonus) }));
  if (e.appeal) parts.push(t('panels.upgrades.effect.appeal', { pct: pct(e.appeal) }));
  if (e.brewSpeed) parts.push(t('panels.upgrades.effect.brew', { pct: pct(e.brewSpeed) }));
  if (e.coffeeBrewSpeed) parts.push(t('panels.upgrades.effect.coffeeBrew', { pct: pct(e.coffeeBrewSpeed) }));
  if (e.coldBrewSpeed) parts.push(t('panels.upgrades.effect.coldBrew', { pct: pct(e.coldBrewSpeed) }));
  if (e.foodBrewSpeed) parts.push(t('panels.upgrades.effect.foodBrew', { pct: pct(e.foodBrewSpeed) }));
  if (e.foodAppeal) parts.push(t('panels.upgrades.effect.foodAppeal', { pct: pct(e.foodAppeal) }));
  if (e.cleanSpeed) parts.push(t('panels.upgrades.effect.clean', { pct: pct(e.cleanSpeed) }));
  if (e.iceCostReduction) parts.push(t('panels.upgrades.effect.ice', { pct: pct(e.iceCostReduction) }));
  if (e.priceBonus) parts.push(t('panels.upgrades.effect.price', { pct: pctDec(e.priceBonus) }));
  return parts.join(' · ');
}

/**
 * Next shop level (4..10) that raises the upgrade's cap, or null when none is
 * left; always null in Chơi tự do, whose cap is already the top level's (maxUpgradeLevel).
 */
export function nextBonusShopLevel(state: GameState, id: UpgradeId): number | null {
  if (isSandbox(state)) return null;
  const now = maxLevelBonus(state.shopLevel, id);
  return LEVELS.find((def) => def.level > state.shopLevel && maxLevelBonus(def.level, id) > now)?.level ?? null;
}

/** "50.000đ" or "50.000đ + 5 Tem" for the next level's price. */
function priceText(cost: number, tickets: number): string {
  return tickets > 0 ? t('panels.upgrades.priceTem', { money: moneyShort(cost), tickets }) : moneyShort(cost);
}

/** "Tem: 3 · Cây xanh cần 15 · kiếm Tem từ …" (TEM_SOURCES_TEXT) toward the next level that costs Tem, or "Tem: 3 · …" when none does; never "3/15", read as a fraction (UX-504). */
export function ticketGoalText(state: GameState): string {
  const have = state.retention?.tickets ?? 0;
  const next = nextTicketUpgrade(state);
  return next
    ? t('panels.upgrades.ticketGoalNext', { have, name: upgradeName(next.id), need: next.tickets, sources: temSourcesText() })
    : t('panels.upgrades.ticketGoal', { have, sources: temSourcesText() });
}

/**
 * "Nâng cấp đang cộng: giá bán +6,5%, khách +12%" (UX-504): one line for what
 * every owned level adds, each total as the sim charges it: the sell price of
 * ownedPriceBonus and the arrivals of customers.ts (decor appeal plus the +sao
 * past RATING_BONUS_SATURATION, #89). A part at 0 is left out; empty (line hidden) when both are.
 */
export function upgradeBonusText(state: GameState): string {
  const effect = totalUpgradeEffect(state.upgrades ?? {});
  const price = ownedPriceBonus(state);
  const guests = effect.appeal + ratingBonusAppeal(effect.ratingBonus);
  const parts = [
    price > 0 ? t('panels.upgrades.effect.price', { pct: pctDec(price) }) : '',
    Math.round(guests * 100) > 0 ? t('panels.upgrades.bonusGuests', { pct: pct(guests) }) : '',
  ].filter(Boolean);
  return parts.length > 0 ? t('panels.upgrades.bonus', { parts: parts.join(', ') }) : '';
}

/** How long "Gỡ" stays armed waiting for a second click, ms (as "Về mặc định" in Cài đặt). */
export const REMOVE_CONFIRM_MS = 3000;

/** Money back for taking down the top level of a decor item (same rule as the sim's removeDecor). */
export function decorRefund(state: GameState, id: UpgradeId): number {
  const level = upgradeLevel(state, id);
  if (level <= 0) return 0;
  return Math.round(upgradeLevelPrice(state, id, level) * DECOR_REFUND_SHARE);
}

/**
 * Nâng cấp by group, one row per upgrade (icon of the current tier | name +
 * price of the next level (money, plus Tem when it has a ticketCost), current
 * level and the effect per level (or of the next extra level) | "Mở ngày N" /
 * "Cần cấp quán N" / "Tối đa" | Mua). Rows a later shop level opens sit in a
 * collapsed "Mở ở cấp sau (N)" group at the end, by unlock level. Icons come
 * from the atlas (UPGRADE_ICONS), never the emoji in the data's `icon` field. Mua is aria-disabled with the reason
 * (an upgrade it needs, money, then Tem) when it cannot be bought. "Mua" asks for an in-place confirm, then sends buy_upgrade.
 * Owned decor without seats has "Gỡ (+X)": the first click arms it for
 * REMOVE_CONFIRM_MS, a second click sends remove_decor.
 */
export function renderUpgradesPanel(body: HTMLElement, ctx: PanelContext): PanelHandle {
  // Before the rows, so the icons they draw switch to their tier look when it lands.
  void loadTierAtlas();
  const w = new Watcher<GameState>();
  const send = sender(ctx, (s) => w.run(s));

  /** In-place two-click "Gỡ" for one decor card. */
  function removeControl(id: UpgradeId, li: HTMLElement): HTMLElement {
    const btn = h('button', { class: 'btn btn-secondary btn-sm', attrs: { type: 'button', 'data-action': 'remove' } });
    let armed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let refund = 0;
    const paint = (): void => {
      btn.textContent = armed ? t('panels.upgrades.removeArmed') : t('panels.upgrades.remove', { refund: moneyShort(refund) });
    };
    const disarm = (): void => {
      armed = false;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      paint();
    };
    btn.addEventListener('click', () => {
      if (!armed) {
        armed = true;
        paint();
        timer = setTimeout(disarm, REMOVE_CONFIRM_MS);
        return;
      }
      disarm();
      keepFocus(li, body, () => send({ type: 'remove_decor', upgradeId: id }));
    });
    const row = h('span', { attrs: { 'data-remove': id } }, btn);
    w.watch(
      (s) => `${upgradeLevel(s, id)}|${decorRefund(s, id)}`,
      (_, s) => {
        refund = decorRefund(s, id);
        row.hidden = upgradeLevel(s, id) <= 0;
        disarm();
      },
    );
    return row;
  }

  function row(id: UpgradeId): HTMLElement {
    const def = getUpgrade(id);
    const badge = h('span', { class: 'badge', id: uid('lock'), hidden: true });
    const newBadge = freshBadge();
    const meta = h('p', { class: 'item-meta' });
    const iconBox = h('span', { class: 'item-icon' });
    const buy = h('button', { class: 'btn btn-primary btn-sm', attrs: { type: 'button', 'data-action': 'buy' }, text: t('panels.upgrades.buy') });
    const why = reasonLine();
    const more = h('div', { class: 'item-actions' }, why);
    const li = h(
      'li',
      { class: 'item item-row', attrs: { 'data-upgrade': id } },
      iconBox,
      h('div', { class: 'item-text' }, h('p', { class: 'item-title', text: upgradeName(def.id) }), meta),
      h('span', { class: 'item-status' }, badge, newBadge),
      buy,
      more,
    );
    if (isRemovableDecor(id)) more.append(removeControl(id, li));
    // While the in-place confirm is open it replaces Mua and its reason.
    const confirming = (): boolean => !!li.querySelector('.confirm');
    const showBuy = (shown: boolean): void => {
      buy.hidden = !shown;
      why.hidden = !shown || !why.textContent;
    };
    buy.addEventListener('click', () => {
      const s = ctx.getState();
      const cost = s ? nextUpgradeCost(s, id) : null;
      if (!s || cost === null || isAriaDisabled(buy)) return;
      showBuy(false);
      li.append(
        inlineConfirm(
          t('panels.upgrades.confirm', { name: upgradeName(def.id), level: upgradeLevel(s, id) + 1, price: priceText(cost, nextUpgradeTicketCost(s, id) ?? 0), left: moneyShort(s.money - cost) }),
          t('panels.upgrades.buy'),
          'btn-primary',
          () => {
            showBuy(true);
            keepFocus(li, body, () => send({ type: 'buy_upgrade', upgradeId: id }));
          },
          () => {
            showBuy(true);
            buy.focus();
          },
        ),
      );
    });
    w.watch(
      (s) => `${s.shopLevel}|${weekDay(s)}|${upgradeLevel(s, id)}|${nextUpgradeCost(s, id)}|${s.money}|${s.retention?.tickets ?? 0}|${messageText(upgradeBlockedMessage(s, id)) ?? ''}`,
      (_, s) => {
        const lv = upgradeLevel(s, id);
        const cost = nextUpgradeCost(s, id);
        const max = maxUpgradeLevel(s, id);
        const tickets = nextUpgradeTicketCost(s, id) ?? 0;
        // The level only; the look tier shows in the icon.
        const effect = levelEffectText(def, lv, cost !== null);
        meta.textContent =
          cost === null ? t('panels.upgrades.meta', { level: lv, max, effect }) : t('panels.upgrades.metaPrice', { price: priceText(cost, tickets), level: lv, max, effect });
        // The full price beside a shortened one (UX-513).
        const full = moneyTitle(cost);
        if (full) meta.title = t('panels.upgrades.priceFull', { price: full });
        else meta.removeAttribute('title');
        // Not open yet: a flat "Mở ngày N" / "Cần cấp quán N" label, Mua disabled with the reason.
        const locked = lv === 0 && !isUnlocked(s, 'upgrade', id);
        li.classList.toggle('is-locked', locked);
        badge.hidden = !locked && cost !== null;
        if (locked) {
          const opens = unlockHint(s, 'upgrade', id);
          const byLevel = !opens.byDay;
          const level = upgradeUnlockLevel(id);
          badge.className = 'badge badge-neutral';
          setIconText(badge, 'i-lock', byLevel ? needShopLevel(level) : opens.badge);
          setAriaDisabled(buy, true);
          // By level the label is the reason: Mua points at it, no second line.
          setReason(why, buy, byLevel ? null : opens.reason);
          if (byLevel) buy.setAttribute('aria-describedby', badge.id);
        } else if (cost === null) {
          // At the cap: a later shop level (4..10) may still raise it.
          const bonusAt = nextBonusShopLevel(s, id);
          badge.className = `badge ${bonusAt === null ? 'badge-ok' : 'badge-neutral'}`;
          setIconText(badge, bonusAt === null ? 'i-ok' : 'i-lock', bonusAt === null ? t('panels.upgrades.max') : needShopLevel(bonusAt));
          setReason(why, buy, null);
        } else {
          const have = s.retention?.tickets ?? 0;
          const short =
            messageText(upgradeBlockedMessage(s, id)) ??
            (s.money < cost ? shortOfMoney(cost, s.money, moneyShort) : null) ??
            (have < tickets ? t('panels.upgrades.shortTem', { n: tickets - have }) : null);
          setAriaDisabled(buy, short !== null);
          setReason(why, buy, short);
        }
        showBuy(cost !== null && !confirming());
      },
    );
    // Icon of the current look tier.
    w.watch(
      (s) => upgradeTier(id, upgradeLevel(s, id)),
      (tier) => iconBox.replaceChildren(tierIcon(UPGRADE_ICONS[id], tier, { size: 32 })),
    );
    // "Mới" only in an empty label slot (not over "Cần cấp quán N" or "Tối đa").
    w.watch(
      () => fresh.has('upgrades', id) && !!badge.hidden,
      (on) => setFresh(newBadge, on),
    );
    return li;
  }

  const rows = new Map<UpgradeId, HTMLElement>(UPGRADES.map((u) => [u.id, row(u.id)]));
  const groups = UPGRADE_GROUPS.map((g) => {
    const list = h('ul', { class: 'stack' });
    const section = h('section', { class: 'stack', attrs: { 'aria-label': g.title } }, h('h3', { class: 'section-title' }, ...withIcon(g.icon, g.title, 24)), list);
    return { ids: g.ids, list, section };
  });
  // Collapsed by default (a native disclosure, not a dialog); opening it is the player's choice.
  const laterSummary = h('summary', { class: 'section-title' });
  const laterList = h('ul', { class: 'stack' });
  const later = h('details', { class: 'stack later-group', attrs: { 'data-group': 'later' } }, laterSummary, laterList);
  const laterOrder = UPGRADE_GROUPS.flatMap((g) => g.ids)
    .map((id, i) => ({ id, i }))
    .sort((a, b) => upgradeUnlockLevel(a.id) - upgradeUnlockLevel(b.id) || a.i - b.i)
    .map((u) => u.id);
  // UX-503: rows at their cap for good, out of the way in one collapsed group at the end.
  const maxedSummary = h('summary', { class: 'section-title' });
  const maxedList = h('ul', { class: 'stack' });
  const maxedGroup = h('details', { class: 'stack later-group', attrs: { 'data-group': 'maxed' } }, maxedSummary, maxedList);
  /** Each row's place: L (Mở ở cấp sau), M (Đã tối đa), B (on sale, leads its group) or W (in its group after them). */
  const place = (s: GameState, id: UpgradeId): string => (waitsForLevel(s, id) ? 'L' : isMaxedForGood(s, id) ? 'M' : onSale(s, id) ? 'B' : 'W');
  w.watch(
    (s) => laterOrder.map((id) => place(s, id)).join(''),
    (key) => {
      const at = new Map(laterOrder.map((id, i) => [id, key[i]]));
      for (const g of groups) {
        const open = [...g.ids.filter((id) => at.get(id) === 'B'), ...g.ids.filter((id) => at.get(id) === 'W')];
        g.list.replaceChildren(...open.map((id) => rows.get(id)!));
        g.section.hidden = open.length === 0;
      }
      const waiting = laterOrder.filter((id) => at.get(id) === 'L');
      laterList.replaceChildren(...waiting.map((id) => rows.get(id)!));
      setIconText(laterSummary, 'i-lock', laterGroupTitle(waiting.length));
      later.hidden = waiting.length === 0;
      const maxed = UPGRADE_GROUPS.flatMap((g) => g.ids).filter((id) => at.get(id) === 'M');
      maxedList.replaceChildren(...maxed.map((id) => rows.get(id)!));
      setIconText(maxedSummary, 'i-ok', maxedGroupTitle(maxed.length));
      maxedGroup.hidden = maxed.length === 0;
    },
  );
  const progressText = h('span');
  const toStyles = linkBtn(t('panels.upgrades.toStyles'), STYLES_PANEL_ID);
  const progress = h('p', { attrs: { 'data-summary': 'progress' } }, progressText, toStyles);
  w.watch(upgradeProgressText, (text, s) => {
    progressText.textContent = text;
    progress.hidden = text === '';
    toStyles.hidden = !allMaxed(s) || (s.retention?.tickets ?? 0) === 0;
  });
  // Tem goal and what the owned levels add, above the groups.
  const ticketGoal = h('p', { attrs: { 'data-summary': 'tickets' } });
  const bonus = h('p', { attrs: { 'data-summary': 'bonus' } });
  w.watch(ticketGoalText, (text) => (ticketGoal.textContent = text));
  w.watch(upgradeBonusText, (text) => {
    bonus.textContent = text;
    bonus.hidden = text === '';
  });
  const summary = h('div', { class: 'intro' }, progress, bonus, ticketGoal);
  body.append(h('div', { class: 'prep' }, summary, ...groups.map((g) => g.section), later, maxedGroup));
  const state = ctx.getState();
  if (state) w.run(state);
  return { update: (s) => w.run(s) };
}
