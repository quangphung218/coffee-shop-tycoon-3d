import { challengesToUnlock } from '../../sim/challenges';
import { CHALLENGE_FIRST_WEEK } from '../../sim/data/challenges';
import { SEASONAL_STYLES, seasonFor, seasonalVariantsFor } from '../../sim/data/seasons';
import { STYLE_SLOTS, stylesOf, styleById, type StyleDef } from '../../sim/data/styles';
import { isStyleUnlocked, ownsStyle, styleBlockedMessage, styleOf, styleTickets } from '../../sim/styles';
import type { GameState, StyleSlot } from '../../sim/types';
import { h, isAriaDisabled, setAriaDisabled, uid, Watcher } from '../core/dom';
import { t } from '../core/i18n';
import { seasonSetName, styleName } from '../core/names';
import { moneyShort, moneyTitle } from '../core/l10n';
import type { PanelContext, PanelHandle } from '../hud/panels';
import { messageText } from './menu';
import { inlineConfirm, reasonLine, segmented, sender, setIconText, setReason, shortfallFormat, shortOfMoney, temSourcesSentence, temSourcesText } from './widgets';

export const STYLES_PANEL_ID = 'styles';

/** Tab label per slot, in STYLE_SLOTS order; each read gives the current locale's word. */
export const SLOT_LABELS: Readonly<Record<StyleSlot, string>> = {
  get wall() {
    return t('panels.styles.slot.wall');
  },
  get floor() {
    return t('panels.styles.slot.floor');
  },
  get sign() {
    return t('panels.styles.slot.sign');
  },
  get awning() {
    return t('panels.styles.slot.awning');
  },
};

/** "3.000.000đ + 5 Tem", the money alone for a style without Tem, or "70 Tem" alone for a Tem-only style (UX-404). */
export function stylePriceText(style: StyleDef, fmt: (n: number) => string = moneyShort): string {
  if (style.tickets <= 0) return fmt(style.price);
  return style.price > 0 ? t('panels.styles.priceTem', { money: fmt(style.price), tickets: style.tickets }) : t('panels.styles.temOnly', { tickets: style.tickets });
}

/** The style at this game's price: no Tem in Chơi tự do (#136, styleTickets). */
function pricedFor(state: Pick<GameState, 'mode'>, style: StyleDef): StyleDef {
  const tickets = styleTickets(state, style);
  return tickets === style.tickets ? style : { ...style, tickets };
}

/** Purchase confirm: the price and what is left after it, Tem and money each when the style costs them (UX-404). */
export function styleConfirmText(state: Pick<GameState, 'money' | 'retention' | 'mode'>, base: StyleDef): string {
  const style = pricedFor(state, base);
  const cash = style.price > 0 || style.tickets <= 0 ? moneyShort(state.money - style.price) : null;
  const tem = style.tickets > 0 ? t('panels.styles.temOnly', { tickets: (state.retention?.tickets ?? 0) - style.tickets }) : null;
  const left = cash !== null && tem !== null ? t('panels.styles.leftBoth', { money: cash, tem }) : (cash ?? tem ?? '');
  return t('panels.styles.confirm', { name: styleName(style.id), price: stylePriceText(style), left });
}

/**
 * Badge of a challenge-gated style still locked, by what stands in the way
 * (UX-305): before CHALLENGE_FIRST_WEEK the week ("Từ tuần 5"), after it the
 * weekly challenges still to complete ("Xong thêm 2 thử thách tuần": what to do, UX-518).
 */
export function lockedStyleBadge(state: Pick<GameState, 'styles' | 'week'>, id: string): string {
  if ((state.week?.index ?? 1) < CHALLENGE_FIRST_WEEK) return t('panels.styles.badgeWeek', { week: CHALLENGE_FIRST_WEEK });
  return t('panels.styles.badgeChallenges', { n: Math.max(1, challengesToUnlock(state, id)) });
}

/** What the player does to open a challenge-gated style: how many more weekly challenges, any of them (CHALLENGE_STYLE_ORDER). */
export function lockedStyleText(state: Pick<GameState, 'styles'>, id: string): string {
  const n = Math.max(1, challengesToUnlock(state, id));
  return t('panels.styles.lockedText', { n, week: CHALLENGE_FIRST_WEEK });
}

/** Why "Mua" is dimmed, as something the player can do; null when the style can be bought now. */
export function styleBuyReason(state: GameState, base: StyleDef): string | null {
  const style = pricedFor(state, base);
  if (!isStyleUnlocked(state, style.id)) return lockedStyleText(state, style.id);
  const have = state.retention?.tickets ?? 0;
  const noMoney = state.money < style.price;
  const noTem = have < style.tickets;
  // Short of both: one line names both gaps, so buying more Tem alone is not mistaken for enough (UX-212).
  // Full sums when the compact ones would read "cần 300 tr, có 300 tr" (shortfallFormat).
  if (noMoney && noTem) {
    const f = shortfallFormat(style.price, state.money, moneyShort);
    return t('panels.styles.shortBoth', {
      gap: f(style.price - state.money),
      tem: style.tickets - have,
      need: stylePriceText(style, f),
      have: f(state.money),
      haveTem: have,
      sources: temSourcesSentence(),
    });
  }
  if (noMoney) return shortOfMoney(style.price, state.money, moneyShort);
  if (noTem) return t('panels.styles.shortTem', { tem: style.tickets - have, need: style.tickets, have, sources: temSourcesSentence() });
  return messageText(styleBlockedMessage(state, style.id));
}

/** Two-tone block of a style: its main colour with the accent as a band. */
function swatch(style: StyleDef): HTMLElement {
  const el = h('span', { class: 'style-swatch', attrs: { 'aria-hidden': 'true', 'data-slot': style.slot } }, h('span', { class: 'style-accent' }));
  el.style.setProperty('--sw-main', `#${style.color.toString(16).padStart(6, '0')}`);
  el.style.setProperty('--sw-accent', `#${style.accent.toString(16).padStart(6, '0')}`);
  return el;
}

/** Widths where the panel spans the phone and would hide the previewed part: the preview collapses into a bar (UX-201). */
export const PREVIEW_BAR_MEDIA = '(max-width: 480px)';

/** The row's price line: what the style costs, or that it is owned. */
function styleMetaText(state: GameState, base: StyleDef): string {
  const style = pricedFor(state, base);
  if (styleOf(state, style.slot).id === style.id) return t(style.price > 0 || style.tickets > 0 ? 'panels.styles.owned' : 'panels.styles.default');
  return ownsStyle(state, style.id) ? t('panels.styles.ownedFree') : t('panels.styles.price', { price: stylePriceText(style) });
}

/** styleMetaText shows the price: the style is neither worn nor owned. */
function showsPrice(state: GameState, style: StyleDef): boolean {
  return styleOf(state, style.slot).id !== style.id && !ownsStyle(state, style.id);
}

/**
 * Phong cách quán: four slot tabs (Tường, Sàn, Biển hiệu, Mái hiên) over the
 * slot's styles. Tapping a style shows it on the shop (ctx.previewStyle) and
 * opens its actions in the row: "Dùng kiểu này" for an owned one, "Mua" for
 * the rest, which asks for an in-place confirm before buy_style. A locked or
 * unaffordable style keeps "Mua" dimmed with what to do. One preview at a
 * time; switching tab, buying, using and closing the panel end it.
 *
 * At PREVIEW_BAR_MEDIA a preview collapses the panel into a bar over the dock
 * (name, price, "Bỏ xem thử", "Mua") and the camera goes back to its home
 * view, so the previewed part is in sight; tapping the bar opens the list again.
 * The bar shows why "Mua" is dimmed and asks the purchase confirm in place.
 */
export function renderStylesPanel(body: HTMLElement, ctx: PanelContext): PanelHandle {
  const w = new Watcher<GameState>();
  const send = sender(ctx, (s) => w.run(s));
  let slot: StyleSlot = STYLE_SLOTS[0]!;
  let preview: string | null = null;
  /** The list was opened again from the bar during this preview. */
  let expanded = false;
  const narrowMq = typeof matchMedia === 'function' ? matchMedia(PREVIEW_BAR_MEDIA) : null;
  const opts = new Map<string, HTMLElement>();
  const acts = new Map<string, HTMLElement>();

  function setPreview(id: string | null): void {
    const prev = preview ? styleById(preview) : undefined;
    if (prev && prev.slot !== (id ? styleById(id)?.slot : prev.slot)) ctx.previewStyle?.(prev.slot, null);
    preview = id;
    expanded = false;
    const style = id ? styleById(id) : prev;
    if (style) ctx.previewStyle?.(style.slot, id);
    if (id && narrowMq?.matches) ctx.resetCamera?.();
    const s = ctx.getState();
    if (s) w.run(s);
  }

  function reopen(): void {
    expanded = true;
    const s = ctx.getState();
    if (s) w.run(s);
  }

  function row(style: StyleDef): HTMLElement {
    const meta = h('span', { class: 'item-meta' });
    const badge = h('span', { class: 'badge badge-neutral', hidden: true });
    const opt = h(
      'button',
      { class: 'style-opt', attrs: { type: 'button', 'data-action': 'preview', 'aria-pressed': 'false' } },
      swatch(style),
      h('span', { class: 'style-text' }, h('span', { class: 'item-title', text: styleName(style.id) }), meta),
      badge,
    );
    const act = h('button', { class: 'btn btn-primary btn-sm', attrs: { type: 'button', 'data-action': 'buy' } });
    const back = h('button', { class: 'btn btn-secondary btn-sm', attrs: { type: 'button', 'data-action': 'unpreview' }, text: t('panels.styles.unpreview') });
    const why = reasonLine();
    const bar = h('div', { class: 'style-act' }, back, act);
    const more = h('div', { class: 'item-actions', hidden: true }, bar, why);
    const li = h('li', { class: 'item style-row', attrs: { 'data-style': style.id } }, opt, more);
    const confirming = (): boolean => !!li.querySelector('.confirm');
    opts.set(style.id, opt);
    acts.set(style.id, act);

    opt.addEventListener('click', () => {
      const s = ctx.getState();
      if (!s) return;
      li.querySelector('.confirm')?.remove();
      // The style already worn needs no preview; tapping the previewed one again ends it.
      setPreview(preview === style.id || styleOf(s, style.slot).id === style.id ? null : style.id);
    });
    back.addEventListener('click', () => {
      setPreview(null);
      opt.focus();
    });
    act.addEventListener('click', () => {
      const s = ctx.getState();
      if (!s || isAriaDisabled(act)) return;
      if (ownsStyle(s, style.id)) {
        if (send({ type: 'select_style', styleId: style.id })) setPreview(null);
        opt.focus();
        return;
      }
      bar.hidden = true;
      why.hidden = true;
      more.append(
        inlineConfirm(
          styleConfirmText(s, style),
          t('panels.styles.buy'),
          'btn-primary',
          () => {
            bar.hidden = false;
            if (send({ type: 'buy_style', styleId: style.id })) setPreview(null);
            opt.focus();
          },
          () => {
            bar.hidden = false;
            const st = ctx.getState();
            if (st) w.run(st);
            act.focus();
          },
        ),
      );
    });

    w.watch(
      (s) =>
        `${styleOf(s, style.slot).id}|${ownsStyle(s, style.id) ? 1 : 0}|${isStyleUnlocked(s, style.id) ? '' : lockedStyleBadge(s, style.id)}|${s.money >= style.price ? 1 : 0}|${s.retention?.tickets ?? 0}|${s.money}|${preview === style.id ? 1 : preview === null ? 0 : 2}`,
      (_, s) => {
        const worn = styleOf(s, style.slot).id === style.id;
        const owned = ownsStyle(s, style.id);
        const locked = !isStyleUnlocked(s, style.id);
        const shown = preview === style.id;
        opt.setAttribute('aria-pressed', String(shown || (preview === null && worn)));
        li.classList.toggle('is-worn', worn);
        li.classList.toggle('is-locked', locked);
        meta.textContent = styleMetaText(s, style);
        // The full price beside a shortened one, while the row shows a price (UX-513).
        const full = showsPrice(s, style) ? moneyTitle(style.price) : '';
        if (full) meta.title = t('panels.styles.price', { price: full });
        else meta.removeAttribute('title');
        badge.hidden = !locked && !worn;
        if (worn) {
          badge.className = 'badge badge-ok';
          setIconText(badge, 'i-ok', t('panels.styles.inUse'));
        } else if (locked) {
          badge.className = 'badge badge-neutral';
          setIconText(badge, 'i-lock', lockedStyleBadge(s, style.id));
        }
        more.hidden = !shown;
        if (!shown) {
          li.querySelector('.confirm')?.remove();
          bar.hidden = false;
        }
        if (owned) {
          act.textContent = t('panels.styles.use');
          setAriaDisabled(act, false);
          setReason(why, act, null);
        } else {
          act.textContent = t('panels.styles.buy');
          const reason = styleBuyReason(s, style);
          setAriaDisabled(act, reason !== null);
          setReason(why, act, reason);
        }
        if (confirming()) why.hidden = true;
      },
    );
    return li;
  }

  const lists = new Map<StyleSlot, HTMLElement>(STYLE_SLOTS.map((sl) => [sl, h('ul', { class: 'stack', attrs: { 'data-slot': sl } }, ...stylesOf(sl).map(row))]));
  const tabs = segmented(
    t('panels.styles.slotGroup'),
    'style-slot',
    STYLE_SLOTS.map((sl) => ({ value: sl, label: SLOT_LABELS[sl] })),
    (next) => {
      slot = next;
      setPreview(null);
      for (const [sl, list] of lists) list.hidden = sl !== slot;
    },
  );
  tabs.set(slot);
  for (const [sl, list] of lists) list.hidden = sl !== slot;

  // Mùa này (E-26): the running season's styles, same rows as the slot lists (preview, Mua, confirm); hidden before the first season.
  // From week 48 the season's colour variants (E-33, seasonalVariantsFor) follow, newest cycle first; their rows are made on first sight.
  const seasonRows = new Map(SEASONAL_STYLES.map((st) => [st.id, row(st)]));
  const variantRows = new Map<string, HTMLElement>();
  const seasonTitle = h('h3', { class: 'section-title' });
  const seasonLeft = h('span', { class: 'badge badge-neutral', attrs: { 'data-summary': 'season-weeks' } });
  const season = h(
    'section',
    { class: 'style-season', hidden: true, attrs: { 'data-block': 'season' } },
    h('div', { class: 'style-season-head' }, seasonTitle, seasonLeft),
    h('ul', { class: 'stack', attrs: { 'data-season': '' } }, ...seasonRows.values()),
  );
  const seasonList = season.querySelector('ul')!;
  w.watch(
    (s) => {
      const now = seasonFor(s.week?.index ?? 1);
      return now ? `${now.index}|${now.weeksLeft}|${now.set}` : '';
    },
    (_, s) => {
      const now = seasonFor(s.week?.index ?? 1);
      season.hidden = !now;
      if (!now) return;
      seasonTitle.textContent = t('panels.styles.seasonTitle', { name: seasonSetName(now.set) });
      seasonLeft.textContent = t('panels.styles.seasonLeft', { n: now.weeksLeft });
      for (const [id, li] of seasonRows) li.hidden = !now.ids.includes(id);
      const variants = seasonalVariantsFor(s.week?.index ?? 1);
      for (const v of variants) {
        let li = variantRows.get(v.id);
        if (!li) variantRows.set(v.id, (li = row(v)));
        seasonList.append(li);
      }
      const onSale = new Set(variants.map((v) => v.id));
      for (const [id, li] of variantRows) li.hidden = !onSale.has(id);
    },
  );

  const tem = h('p', { attrs: { 'data-summary': 'tickets' } });
  w.watch(
    (s) => s.retention?.tickets ?? 0,
    (n) => (tem.textContent = t('panels.styles.tickets', { n, sources: temSourcesText() })),
  );
  const list = h(
    'div',
    { class: 'style-list', id: uid('style-list') },
    h('div', { class: 'intro' }, h('p', { text: t('panels.styles.intro') }), tem),
    season,
    tabs.el,
    ...lists.values(),
  );

  // The collapsed preview: tapping anywhere but its two buttons opens the list again.
  const barSwatch = h('span', { class: 'style-bar-swatch' });
  const barName = h('span', { class: 'item-title' });
  const barPrice = h('span', { class: 'item-meta' });
  const barOpen = h(
    'button',
    { class: 'style-bar-open', attrs: { type: 'button', 'data-action': 'reopen', 'aria-expanded': 'false', 'aria-controls': list.id } },
    barSwatch,
    h('span', { class: 'style-text' }, barName, barPrice),
    h('span', { class: 'style-bar-hint', text: t('panels.styles.showList') }),
  );
  const barBack = h('button', { class: 'btn btn-secondary btn-sm', attrs: { type: 'button', 'data-action': 'unpreview' }, text: t('panels.styles.unpreview') });
  const barBuy = h('button', { class: 'btn btn-primary btn-sm', attrs: { type: 'button', 'data-action': 'buy' } });
  const barAct = h('div', { class: 'style-act' }, barBack, barBuy);
  // Why "Mua" is dimmed, in the bar itself (UX-305): the list is hidden while collapsed.
  const barWhy = reasonLine();
  const bar = h('div', { class: 'style-bar', hidden: true, attrs: { role: 'group', 'aria-label': t('panels.styles.previewing') } }, barOpen, barAct, barWhy);
  const barConfirm = (): HTMLElement | null => bar.querySelector<HTMLElement>('.confirm');
  const endBarConfirm = (): void => {
    barConfirm()?.remove();
    barAct.hidden = false;
  };
  bar.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('.style-act, .confirm')) return;
    endBarConfirm();
    reopen();
    if (preview) opts.get(preview)?.focus();
  });
  barBack.addEventListener('click', () => {
    const id = preview;
    setPreview(null);
    if (id) opts.get(id)?.focus();
  });
  // "Mua" asks its confirm inside the bar, so the previewed part stays in sight (UX-312); dimmed, it does nothing and the reason is already shown.
  barBuy.addEventListener('click', () => {
    const s = ctx.getState();
    const style = preview ? styleById(preview) : undefined;
    const act = style ? acts.get(style.id) : undefined;
    if (!s || !style || !act || isAriaDisabled(barBuy)) return;
    if (ownsStyle(s, style.id)) {
      act.click();
      return;
    }
    barAct.hidden = true;
    barWhy.hidden = true;
    bar.append(
      inlineConfirm(
        styleConfirmText(s, style),
        t('panels.styles.buy'),
        'btn-primary',
        () => {
          barAct.hidden = false;
          const id = style.id;
          if (send({ type: 'buy_style', styleId: id })) setPreview(null);
          opts.get(id)?.focus();
        },
        () => {
          barAct.hidden = false;
          const st = ctx.getState();
          if (st) w.run(st);
          barBuy.focus();
        },
      ),
    );
  });

  const root = h('div', { class: 'prep styles-panel' }, bar, list);
  w.watch(
    (s) => {
      const style = preview ? styleById(preview) : undefined;
      const collapsed = !!style && !expanded && !!narrowMq?.matches;
      return collapsed && style ? `${style.id}|${styleMetaText(s, style)}|${ownsStyle(s, style.id) ? 1 : 0}|${styleBuyReason(s, style) ?? ''}` : '';
    },
    (key, s) => {
      const style = key && preview ? styleById(preview) : undefined;
      const collapsed = !!style;
      root.classList.toggle('is-collapsed', collapsed);
      bar.hidden = !collapsed;
      list.hidden = collapsed;
      barOpen.setAttribute('aria-expanded', String(!collapsed));
      // Any change of style, price or affordability ends a confirm asked for the old one.
      endBarConfirm();
      if (!style) {
        setReason(barWhy, barBuy, null);
        return;
      }
      barSwatch.replaceChildren(swatch(style));
      barName.textContent = styleName(style.id);
      barPrice.textContent = styleMetaText(s, style);
      const owned = ownsStyle(s, style.id);
      barBuy.textContent = t(owned ? 'panels.styles.use' : 'panels.styles.buy');
      const reason = owned ? null : styleBuyReason(s, style);
      setAriaDisabled(barBuy, reason !== null);
      setReason(barWhy, barBuy, reason);
      // The tapped row is hidden now; keep focus in the panel.
      if (list.contains(document.activeElement)) barOpen.focus({ preventScroll: true });
    },
  );
  const onMedia = (): void => {
    const s = ctx.getState();
    if (s) w.run(s);
  };
  narrowMq?.addEventListener?.('change', onMedia);

  body.append(root);
  const state = ctx.getState();
  if (state) w.run(state);
  return {
    update: (s) => w.run(s),
    dispose: () => {
      narrowMq?.removeEventListener?.('change', onMedia);
      if (preview) setPreview(null);
    },
  };
}
