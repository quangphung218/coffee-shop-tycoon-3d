import { isDecisionEvent } from '../sim/data/week';
import { canMake } from '../sim/inventory';
import type { GameState } from '../sim/types';
import { todayPlan } from '../sim/week';
import { h } from './core/dom';
import { t } from './core/i18n';
import { dayEventName } from './core/names';
import { inlineConfirm, openOtherPanel } from './panels/widgets';

export interface OpenWarning {
  id: 'stock' | 'staff' | 'event';
  text: string;
  panel: string;
  link: string;
}

/** True when the menu has dishes on but the stock cannot make even one serving of any. */
export function stockMakesNoDish(state: GameState): boolean {
  const enabled = state.menu.filter((m) => m.enabled);
  return enabled.length > 0 && !enabled.some((m) => canMake(state, m.id));
}

/**
 * What the "Mở cửa" confirmation asks about (UX-004); empty means open at once.
 * Day 1 is self-service (the serving lessons only teach it then), so no staff
 * is not a warning that day (UX-501).
 */
/**
 * Today's decision event (#133) while preparation still waits for an answer,
 * else null. Read from the sim, not from the Việc panel, which imports this file.
 */
export function unansweredEvent(state: GameState): string | null {
  const plan = todayPlan(state);
  if (state.phase !== 'preparation' || !plan || !isDecisionEvent(plan.event) || plan.decision) return null;
  return dayEventName(plan.event);
}

/** The Nhận button of today's decision, in the Việc panel: opens the panel first when it is not open. */
export function focusEventDecision(): void {
  const selector = '[data-block="event-decision"] [data-action="event-accept"]';
  if (!document.querySelector(selector)) openOtherPanel('tasks');
  document.querySelector<HTMLElement>(selector)?.focus();
}

export function openWarnings(state: GameState): OpenWarning[] {
  const out: OpenWarning[] = [];
  const event = unansweredEvent(state);
  if (event) out.push({ id: 'event', text: t('screens.open.event', { event }), panel: 'tasks', link: t('screens.open.answer') });
  if (stockMakesNoDish(state)) out.push({ id: 'stock', text: t('screens.open.noStock'), panel: 'inventory', link: t('screens.open.openStock') });
  if (state.staff.length === 0 && state.day > 1) out.push({ id: 'staff', text: t('screens.open.noStaff'), panel: 'staff', link: t('screens.open.openStaff') });
  return out;
}

export interface StartDayGuard {
  /** Where the confirmation row goes, inserted before `before` (or appended). */
  host: HTMLElement;
  before?: Node | null;
  /** Extra classes on the row, e.g. to fit the HUD bar. */
  className?: string;
  getState(): GameState | null;
  /** Sends start_day. */
  start(): void;
  /** Focus target after Cancel. */
  back: HTMLElement;
}

/**
 * The one guard every "Mở cửa" button goes through (UX-004): with nothing
 * to warn about it sends start_day at once; else it shows one confirmation
 * row listing each warning with a link to fix it. It only asks: "Vẫn mở cửa"
 * still opens the shop.
 */
export function guardStartDay(g: StartDayGuard): void {
  if (g.host.querySelector(':scope > .confirm')) return;
  const s = g.getState();
  const warnings = s ? openWarnings(s) : [];
  if (warnings.length === 0) {
    g.start();
    return;
  }
  const ask = inlineConfirm(
    warnings.map((w) => w.text).join('. '),
    t('screens.open.anyway'),
    'btn-accent',
    () => g.start(),
    () => g.back.focus(),
  );
  if (g.className) ask.classList.add(...g.className.split(' '));
  ask.querySelector('p')!.replaceWith(...warnings.map((w) => h('p', { attrs: { 'data-warn': w.id }, text: w.text })));
  const ok = ask.querySelector('[data-action="confirm"]')!;
  for (const w of warnings) {
    const link = h('button', { class: 'btn btn-primary btn-sm', attrs: { type: 'button', 'data-goto': w.panel }, text: w.link });
    link.addEventListener('click', () => {
      ask.remove();
      // The decision sits in the Việc panel, which may be the one asking: go to its button, never toggle the panel shut.
      if (w.id === 'event') focusEventDecision();
      else openOtherPanel(w.panel);
    });
    ok.before(link);
  }
  g.host.insertBefore(ask, g.before ?? null);
}
