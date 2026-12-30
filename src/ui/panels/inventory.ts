import { INGREDIENTS, getIngredient } from '../../sim/data/ingredients';
import { getMenuItem } from '../../sim/data/menu';
import { canBuyOnCredit, ingredientPrice, planSource, restockPlan, restockShort, stockOutlook, type NeedSource, type StockLevel } from '../../sim/inventory';
import type { GameState, IngredientDef, IngredientId } from '../../sim/types';
import { h, isAriaDisabled, setAriaDisabled, uid, Watcher } from '../core/dom';
import { formatMessage } from '../../i18n/format';
import { t } from '../core/i18n';
import { ingredientName, ingredientUnit } from '../core/names';
import { money } from '../core/l10n';
import { INGREDIENT_ICONS } from '../core/iconMap';
import { icon, type IconId } from '../core/icons';
import type { PanelContext, PanelHandle } from '../hud/panels';
import { currentWayName, restockCovers } from './street';
import { setIconText, stepper, withIcon, type Stepper } from './widgets';

/** Most packs of one ingredient a single purchase can hold. */
export const MAX_PACKS = 99;

/** Shown in the foot hint while no pack is picked (Vietnamese, for tests; the panel calls t()). */
export const PICK_HINT = formatMessage('vi', 'panels.inventory.pickHint');

/** Hint when the suggestion is empty: "enough" only when the stock covers the guests expected (#195). */
const NOTHING_TO_BUY_KEY = {
  guests: 'panels.inventory.nothingToBuy',
  solo: 'panels.inventory.nothingToBuySolo',
  crew: 'panels.inventory.nothingToBuyCrew',
  campaign: 'panels.inventory.nothingToBuyCampaign',
  crew_campaign: 'panels.inventory.nothingToBuyCrewCampaign',
  sales: 'panels.inventory.nothingToBuySales',
  street: 'street.restock',
} as const;

/** The line under "Gợi ý nhập tự động": what the amounts are based on. */
const INTRO_KEY = {
  sales: 'panels.inventory.intro',
  crew: 'panels.inventory.introCrew',
  campaign: 'panels.inventory.introCampaign',
  crew_campaign: 'panels.inventory.introCrewCampaign',
  stall: 'panels.inventory.introStall',
  model: 'panels.inventory.introModel',
  solo: 'panels.inventory.introSolo',
} as const satisfies Record<NeedSource, string>;

/** Shown in the foot hint when "Gợi ý" finds nothing to buy (Vietnamese, for tests). */
export const NOTHING_TO_BUY = formatMessage('vi', 'panels.inventory.nothingToBuy');

/** Ingredients some dish on sale uses; the rest read "Chưa dùng" and stay out of the dock count (UX-506). */
export function ingredientsInUse(state: GameState): Set<IngredientId> {
  const used = new Set<IngredientId>();
  for (const m of state.menu) if (m.enabled) for (const need of getMenuItem(m.id).ingredients) used.add(need.id);
  return used;
}

/** An ingredient no dish on sale uses: grey, whatever the stock (UX-506). */
const UNUSED_BADGE = { cls: 'badge badge-neutral', icon: 'i-dot-empty' as IconId, text: 'panels.inventory.unused' } as const;

/** Icon + word, so the level never rests on colour alone. */
const BADGES = {
  ok: { cls: 'badge badge-ok', icon: 'i-ok', text: 'panels.inventory.ok' },
  low: { cls: 'badge badge-warn', icon: 'i-warning', text: 'panels.inventory.low' },
  out: { cls: 'badge badge-danger', icon: 'i-error', text: 'panels.inventory.out' },
} as const satisfies Record<StockLevel, { cls: string; icon: IconId; text: string }>;

interface Row {
  def: IngredientDef;
  li: HTMLElement;
  step: Stepper;
  sug: HTMLElement;
}

/**
 * Kho: one row per ingredient (icon | name + stock | Đủ/Sắp hết/Hết against
 * the demand left today | pack stepper), the order total and one "Nhập hàng"
 * button. "Gợi ý nhập tự động" fills the steppers from restockPlan (what
 * apply_restock buys, one pack on credit when the money is short) and tags
 * those rows "gợi ý", so the player sees the amounts before paying.
 * When the money does not cover the whole suggestion, the hint says how much
 * is missing, before the order and after it.
 * The buy button is dimmed while nothing is picked or money is short; the
 * hint under it always shows, so the foot never changes height. A purchase is
 * reported by the spend toast, never in the panel.
 */
export function renderInventoryPanel(body: HTMLElement, ctx: PanelContext): PanelHandle {
  const w = new Watcher<GameState>();

  const intro = h('p', { class: 'intro kho-note' });
  w.watch(planSource, (source) => {
    intro.textContent = t(INTRO_KEY[source]);
  });
  // Set when Gợi ý found nothing to buy, until the player picks packs or buys.
  let nothingToBuy = false;
  // When Gợi ý bought on credit: the lines neither money nor credit covers,
  // which the hint names to trim; same lifetime as nothingToBuy.
  let leftOut: IngredientId[] = [];
  const suggestBtn = h(
    'button',
    { class: 'btn btn-secondary btn-block', attrs: { type: 'button', 'data-action': 'suggest' } },
    icon('i-sparkle'),
    t('panels.inventory.suggest'),
  );
  const total = h('b');
  const after = h('span');
  const buyText = h('span');
  const hint = h('p', { class: 'reason foot-hint', id: uid('why') });
  const buyBtn = h(
    'button',
    { class: 'btn btn-primary btn-lg btn-block', attrs: { type: 'button', 'data-action': 'buy', 'aria-describedby': hint.id } },
    icon('i-inventory'),
    buyText,
  );

  const rows: Row[] = INGREDIENTS.map((def) => {
    const badge = h('span');
    const meta = h('p', { class: 'item-meta' });
    // Off by class, not `hidden`: the tag keeps its room so the row never reflows.
    const sug = h('span', { class: 'sug is-off' }, ...withIcon('i-sparkle', t('panels.inventory.suggested')));
    const step = stepper(
      t('panels.inventory.packs', { name: ingredientName(def.id) }),
      0,
      MAX_PACKS,
      () => {
        sug.classList.add('is-off');
        nothingToBuy = false;
        leftOut = [];
        const s = ctx.getState();
        if (s) refreshFoot(s);
      },
      ingredientName(def.id),
    );
    step.el.setAttribute('data-ingredient', def.id);
    const li = h(
      'li',
      { class: 'item item-row', attrs: { 'data-ingredient': def.id } },
      h('span', { class: 'item-icon' }, icon(INGREDIENT_ICONS[def.id], { size: 32 })),
      h('div', { class: 'item-text' }, h('p', { class: 'item-title' }, ingredientName(def.id), ' ', sug), meta),
      badge,
      step.el,
    );
    let shown: StockLevel | 'unused' | null = null;
    // stockOutlook is cached, so this is the same object until stock, menu or clock bucket change.
    w.watch(
      (s) => stockOutlook(s)[def.id],
      (o, s) => {
        const level = ingredientsInUse(s).has(def.id) ? o.level : 'unused';
        const b = level === 'unused' ? UNUSED_BADGE : BADGES[level];
        badge.className = b.cls;
        setIconText(badge, b.icon, t(b.text));
        if (shown !== null && shown !== level) {
          // Restart the pulse when levels change in quick succession.
          void badge.offsetWidth;
          badge.classList.add('is-level-changed');
        }
        shown = level;
        // qty as String(), as before #134: never regrouped or re-rounded.
        const params = { qty: String(o.qty), unit: ingredientUnit(def.id), price: ingredientPrice(s, def.id, def.packSize), pack: String(def.packSize) };
        meta.textContent = o.cups === null ? t('panels.inventory.meta', params) : t('panels.inventory.metaCups', { ...params, cups: o.cups });
      },
    );
    badge.addEventListener('animationend', () => badge.classList.remove('is-level-changed'));
    return { def, li, step, sug };
  });

  function order(s: GameState): { id: IngredientId; packs: number; cost: number }[] {
    return rows
      .filter((r) => r.step.value > 0)
      .map((r) => ({ id: r.def.id, packs: r.step.value, cost: ingredientPrice(s, r.def.id, r.step.value * r.def.packSize) }));
  }

  /**
   * Walks the lines in buy order as the sim pays them: cash while it lasts,
   * else on credit (canBuyOnCredit). Short when a line gets neither.
   */
  function payment(s: GameState, lines: ReturnType<typeof order>): { short: boolean; credit: boolean } {
    let money = s.money;
    let credit = false;
    for (const l of lines) {
      if (money < l.cost) {
        if (!canBuyOnCredit(s, l.id, l.packs * getIngredient(l.id).packSize)) return { short: true, credit };
        credit = true;
      }
      money -= l.cost;
    }
    return { short: false, credit };
  }

  let footKey = '';
  function refreshFoot(s: GameState): void {
    const lines = order(s);
    const sum = lines.reduce((a, l) => a + l.cost, 0);
    const { short, credit } = payment(s, lines);
    const covers = restockCovers(s);
    const missing = restockShort(s);
    const key = `${s.money}|${missing}|${nothingToBuy}|${covers}|${currentWayName(s)}|${leftOut.join(',')}|${short}|${credit}|${lines.map((l) => `${l.id}:${l.packs}`).join(',')}`;
    if (key === footKey) return;
    footKey = key;
    total.textContent = money(sum);
    after.textContent = money(s.money - sum);
    // The sum in its own span: a larger "Cỡ chữ" (#137) hides it (panels.css), "Tổng nhập" above shows it.
    buyText.replaceChildren(t('panels.inventory.buy'), ...(sum > 0 ? [h('span', { class: 'buy-sum', text: ` · ${money(sum)}` })] : []));
    setAriaDisabled(buyBtn, sum === 0 || short);
    // One slot for every message, at most two lines, so the foot keeps its height.
    hint.classList.toggle('reason-danger', short);
    if (sum === 0 && missing > 0) setIconText(hint, 'i-warning', t('panels.inventory.shortAll', { short: missing }));
    else if (sum === 0) setIconText(hint, nothingToBuy ? 'i-ok' : 'i-info', t(nothingToBuy ? NOTHING_TO_BUY_KEY[covers] : 'panels.inventory.pickHint', { way: currentWayName(s) }));
    else if (short && leftOut.length > 0) {
      const names = leftOut.map((id) => ingredientName(id)).join(', ');
      setIconText(hint, 'i-lock', t('panels.inventory.leftOut', { names }));
    }
    else if (short) {
      // Name the costliest line: trimming it frees the most money.
      const top = lines.reduce((a, l) => (l.cost > a.cost ? l : a));
      setIconText(hint, 'i-lock', t('panels.inventory.short', { short: sum - s.money, name: ingredientName(top.id) }));
    }
    else if (credit) setIconText(hint, 'i-warning', t('panels.inventory.credit', { left: s.money - sum }));
    else if (missing > 0) setIconText(hint, 'i-warning', t('panels.inventory.shortAll', { short: missing }));
    else setIconText(hint, 'i-info', t('panels.inventory.check'));
  }

  suggestBtn.addEventListener('click', () => {
    const s = ctx.getState();
    if (!s) return;
    // Lines as apply_restock buys them (one pack on credit when the money is
    // short); lines it skips stay at their full size so the hint says what is missing.
    const plan = restockPlan(s);
    const lines = [...plan.buy, ...plan.skipped];
    for (const r of rows) {
      const line = lines.find((l) => l.id === r.def.id);
      r.step.set(line ? Math.ceil(line.qty / r.def.packSize) : 0);
      r.sug.classList.toggle('is-off', !line);
    }
    const onCredit = plan.buy.reduce((a, l) => a + l.cost, 0) > s.money;
    leftOut = onCredit ? plan.skipped.map((l) => l.id) : [];
    nothingToBuy = lines.length === 0;
    refreshFoot(s);
  });

  buyBtn.addEventListener('click', () => {
    const s = ctx.getState();
    if (!s || isAriaDisabled(buyBtn)) return;
    // Each successful buy pushes a spend event; the HUD toasts it.
    for (const l of order(s)) {
      if (ctx.dispatch({ type: 'buy_ingredient', ingredientId: l.id, packs: l.packs })) {
        const row = rows.find((r) => r.def.id === l.id)!;
        row.step.set(0);
        row.sug.classList.add('is-off');
      }
    }
    nothingToBuy = false;
    leftOut = [];
    w.run(s);
    refreshFoot(s);
  });

  body.append(
    h(
      'div',
      { class: 'prep' },
      suggestBtn,
      intro,
      h('ul', { class: 'stack item-rows' }, ...rows.map((r) => r.li)),
      h(
        'div',
        { class: 'panel-foot' },
        h('div', { class: 'foot-sum' }, h('span', { text: t('panels.inventory.total') }), total),
        h('div', { class: 'foot-sum' }, h('span', { text: t('panels.inventory.after') }), after),
        buyBtn,
        hint,
      ),
    ),
  );
  const state = ctx.getState();
  if (state) {
    w.run(state);
    refreshFoot(state);
  }
  return {
    update(s) {
      w.run(s);
      refreshFoot(s);
    },
  };
}
