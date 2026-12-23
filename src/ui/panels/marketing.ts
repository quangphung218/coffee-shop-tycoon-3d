import { MARKETING } from '../../sim/data/marketing';
import { campaignMultiplier } from '../../sim/marketing';
import type { GameState, MarketingId } from '../../sim/types';
import { h, isAriaDisabled, setAriaDisabled, Watcher } from '../core/dom';
import { t } from '../core/i18n';
import { campaignName } from '../core/names';
import { money } from '../core/l10n';
import { MARKETING_ICONS } from '../core/iconMap';
import { icon } from '../core/icons';
import type { PanelContext, PanelHandle } from '../hud/panels';
import { keepFocus, reasonLine, sender, setIconText, setReason, shortOfMoney } from './widgets';

/** A multiplier as whole percent of extra guests: 1.25 → 25. */
const extraPct = (mult: number): number => Math.round((mult - 1) * 100);

/** What starting `id` changes while another campaign runs, or null when none does. */
export function campaignOverlapText(state: GameState, id: MarketingId): string | null {
  const now = campaignMultiplier(state);
  if (now <= 1) return null;
  const next = campaignMultiplier(state, id);
  return next > now ? t('panels.marketing.stronger', { now: extraPct(now), next: extraPct(next) }) : t('panels.marketing.weaker', { now: extraPct(now) });
}

/**
 * Marketing: one row per campaign (icon | name + price, effect (+% khách)
 * and length | "Đang chạy" while it runs | "Chạy hôm nay"). Running
 * campaigns show the days left; the run button is dimmed with a reason
 * outside preparation or when money is short. While another campaign runs, the
 * line says what this one would change before it is paid: only the strongest counts.
 */
export function renderMarketingPanel(body: HTMLElement, ctx: PanelContext): PanelHandle {
  const w = new Watcher<GameState>();
  const send = sender(ctx, (s) => w.run(s));

  const rows = MARKETING.map((def) => {
    const run = h('button', { class: 'btn btn-primary btn-sm', attrs: { type: 'button', 'data-action': 'run' }, text: t('panels.marketing.run') });
    const why = reasonLine();
    const badge = h('span', { class: 'badge badge-ok', hidden: true });
    run.addEventListener('click', () => {
      // A started campaign hides its button, so focus moves on to the next row.
      if (!isAriaDisabled(run)) keepFocus(li, body, () => send({ type: 'start_campaign', campaignId: def.id }));
    });
    const days = t('panels.marketing.days', { n: def.days });
    w.watch(
      (s) => {
        const active = s.campaigns.find((c) => c.id === def.id && c.daysLeft > 0);
        return `${active?.daysLeft ?? 0}|${s.phase === 'preparation' ? 1 : 0}|${s.money >= def.cost ? 1 : 0}|${s.money}|${campaignMultiplier(s)}`;
      },
      (_, s) => {
        const active = s.campaigns.find((c) => c.id === def.id && c.daysLeft > 0);
        badge.hidden = !active;
        if (active) setIconText(badge, 'i-ok', t('panels.marketing.running'));
        run.hidden = !!active;
        let reason: string | null = null;
        if (active) reason = t('panels.marketing.daysLeft', { n: active.daysLeft });
        else if (s.phase !== 'preparation') reason = t('panels.marketing.prepOnly');
        else if (s.money < def.cost) reason = shortOfMoney(def.cost, s.money, money);
        const blocked = !active && reason !== null;
        setAriaDisabled(run, blocked);
        why.classList.toggle('reason-danger', blocked);
        const overlap = active || blocked ? null : campaignOverlapText(s, def.id);
        setReason(why, run, reason ?? overlap, active ? 'i-clock' : blocked ? 'i-lock' : 'i-info');
      },
    );
    const li = h(
      'li',
      { class: 'item item-row', attrs: { 'data-campaign': def.id } },
      h('span', { class: 'item-icon' }, icon(MARKETING_ICONS[def.id], { size: 32 })),
      h(
        'div',
        { class: 'item-text' },
        h('p', { class: 'item-title', text: campaignName(def.id) }),
        h('p', { class: 'item-meta', text: t('panels.marketing.meta', { cost: money(def.cost), pct: extraPct(def.customerMult), days }) }),
      ),
      h('span', { class: 'item-status' }, badge),
      run,
      h('div', { class: 'item-actions' }, why),
    );
    return li;
  });

  body.append(h('div', { class: 'prep' }, h('p', { class: 'intro', text: t('panels.marketing.intro') }), h('ul', { class: 'stack' }, ...rows)));
  const state = ctx.getState();
  if (state) w.run(state);
  return { update: (s) => w.run(s) };
}
