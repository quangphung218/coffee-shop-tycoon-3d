import { CLOSING_MINUTE, PEAK_WINDOWS } from '../../sim/clock';
import { WEATHER_ARRIVALS } from '../../sim/customers';
import { DAY_START_MINUTE } from '../../sim/state';
import { MAX_SHOP_LEVEL, levelDef, xpToReach } from '../../sim/data/levels';
import { BANKRUPT_DAYS, debtDaysLeft, debtLimit, isOverDebtLimit } from '../../sim/economy';
import { isSandbox } from '../../sim/custom';
import { DAY_EVENTS } from '../../sim/data/week';
import * as names from '../core/names';
import { skipBlockedMessage, skipWarningMessage } from '../../sim/skip';
import { weekDay, weekIndex } from '../../sim/progression';
import type { Command, DayEventId, GameState, Phase, StyleSlot, Weather } from '../../sim/types';
import { todayPlan } from '../../sim/week';
import { h, setChildren, uid, Watcher, type Child } from '../core/dom';
import { formatClock } from '../core/format';
import { t } from '../core/i18n';
import { money as moneyText, moneyShort, moneyTight, rating as ratingText } from '../core/l10n';
import { fresh } from '../core/fresh';
import { openingNext, PHASE_STEPS, phaseLabel } from '../core/phase';
import { DAY_EVENT_ICONS, LEVEL_ICON, PHASE_ICONS, WEATHER_ICONS } from '../core/iconMap';
import { icon, type IconId } from '../core/icons';
import { guardStartDay } from '../openGuard';
import { listPanels, onPanelsChanged, type PanelDef, type PanelHandle } from './panels';
import type { MessageKey } from '../../i18n/vi';

export interface HudActions {
  dispatch(cmd: Command): boolean;
  getState(): GameState | null;
  onPause(): void;
  onSettings(): void;
  onResetCamera(): void;
  /** Style preview on the 3D shop (Phong cách quán); see PanelContext.previewStyle. */
  previewStyle?(slot: StyleSlot, id: string | null): void;
  /** "Tua đến lúc đóng cửa" (#132); the button shows only when this is given. */
  onSkip?(): void;
}

/** The skip button's name in the locale of the page load (Vietnamese); createHud reads the catalogue when it builds the button. */
export const SKIP_LABEL = t('hud.skip.title');

export interface Hud {
  /** The HUD layer: status bar on top and the panel dock at the bottom. */
  readonly el: HTMLElement;
  /** Side panel host. */
  readonly panelEl: HTMLElement;
  /** Updates the bar and the open panel; touches the DOM only where values changed. */
  update(state: GameState): void;
  openPanel(id: string): void;
  closePanel(): void;
  readonly openPanelId: string | null;
  dispose(): void;
}

export const HUD_SPEEDS = [1, 2, 4, 8] as const;

/** Dock group whose panels make the phone's rail (#162); the others open from Thêm. */
export const RAIL_GROUP = 'ops';
/** Where the phone's status bar and rail apply (ui.css, toast.ts ONE_LINE_MEDIA). */
export const RAIL_MEDIA = '(max-width: 640px) and (min-height: 501px)';

// 8x shares the 4x arrows (the icon atlas has no 8x art yet); the "8x" label beside it tells them apart.
const SPEED_ICONS: Record<(typeof HUD_SPEEDS)[number], IconId> = { 1: 'i-speed-1', 2: 'i-speed-2', 4: 'i-speed-4', 8: 'i-speed-4' };

/** The speed after `speed` in HUD_SPEEDS, back to 1x after 8x (and from an unknown speed). */
export function nextSpeed(speed: number): number {
  const i = HUD_SPEEDS.findIndex((v) => v === speed);
  return HUD_SPEEDS[(i + 1) % HUD_SPEEDS.length]!;
}

/** Count-up length when money rises, if --duration-count cannot be read. */
const COUNT_FALLBACK_MS = 400;
/** gesturestart (iOS Safari only): stops a pinch from zooming the page, except on a text field. */
function blockPagePinch(e: Event): void {
  if (e.target instanceof Element && e.target.closest('input, textarea, select')) return;
  e.preventDefault();
}
/** What Tab reaches inside a panel body (as panels/widgets.ts FOCUS_TARGET). */
const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])';
/**
 * Money bounce on a rise (scale 1 → 1.12 → 1): length and easing come from
 * --duration-base and --easing-out; these are used if those cannot be read.
 * MONEY_BOUNCE_GAP_MS is the least gap between two bounces.
 */
export const MONEY_BOUNCE_MS = 200;
export const MONEY_BOUNCE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
export const MONEY_BOUNCE_GAP_MS = 300;

/**
 * Minute of the next phase change while open and before closing (the end or
 * start of a peak window, or closing time), from the sim clock; null otherwise.
 */
export function nextPhaseMinute(phase: Phase, minute: number): number | null {
  if (phase !== 'opening' && phase !== 'peak') return null;
  const marks = [...PEAK_WINDOWS.flat(), CLOSING_MINUTE].filter((m) => m > minute);
  return marks.length ? Math.min(...marks) : null;
}

const range = ([start, end]: readonly [number, number]): string => `${formatClock(start)}–${formatClock(end)}`;

/**
 * When each of the four day phases runs, from the sim clock: "11:00–13:00,
 * 17:00–19:00" for the peak, the gaps between the peaks for opening.
 */
export function phaseHours(phase: Phase): string {
  switch (phase) {
    case 'preparation':
      return t('hud.phase.preparationHours', { at: DAY_START_MINUTE });
    case 'opening': {
      const open: [number, number][] = [];
      let from = DAY_START_MINUTE;
      for (const [start, end] of PEAK_WINDOWS) {
        if (start > from) open.push([from, start]);
        from = end;
      }
      if (CLOSING_MINUTE > from) open.push([from, CLOSING_MINUTE]);
      return open.map(range).join(', ');
    }
    case 'peak':
      return PEAK_WINDOWS.map(range).join(', ');
    case 'closing':
      return t('hud.phase.closingHours', { at: CLOSING_MINUTE });
    default:
      return '';
  }
}

export { phaseLabel };

/** An object whose properties read catalogue `keys` in the current locale (#134). */
function labels<K extends string>(keys: Readonly<Record<K, MessageKey>>): Readonly<Record<K, string>> {
  const out = {} as Record<K, string>;
  for (const k of Object.keys(keys) as K[]) Object.defineProperty(out, k, { enumerable: true, get: () => t(keys[k]) });
  return out;
}

export const WEATHER_LABELS: Readonly<Record<Weather, string>> = labels({ sunny: 'hud.weather.sunny', rainy: 'hud.weather.rainy', hot: 'hud.weather.hot' });

/** Short event names for the HUD chip and the Task Board; DAY_EVENTS holds the long ones. */
export const DAY_EVENT_LABELS: Readonly<Record<DayEventId, string>> = labels({
  none: 'hud.event.none',
  grand_opening: 'hud.event.grand_opening',
  fair: 'hud.event.fair',
  supplier_hike: 'hud.event.supplier_hike',
  power_cut: 'hud.event.power_cut',
  influencer: 'hud.event.influencer',
  health_inspection: 'hud.event.health_inspection',
  group_booking: 'hud.event.group_booking',
  street_festival_stall: 'hud.event.street_festival_stall',
  bulk_offer: 'hud.event.bulk_offer',
});

/** A multiplier as a signed percent: 1.4 → "+40%", 0.75 → "-25%". */
export function percent(mult: number): string {
  const p = Math.round((mult - 1) * 100);
  return p > 0 ? `+${p}%` : `${p}%`;
}

/** What the weather does to the day: "khách -25%, đồ nóng bán chạy". */
export function weatherEffect(weather: Weather): string {
  const mult = WEATHER_ARRIVALS[weather];
  const arrivals = mult === 1 ? t('hud.effect.usual') : t('hud.effect.customers', { pct: percent(mult) });
  if (weather === 'rainy') return t('hud.effect.hotSells', { arrivals });
  if (weather === 'hot') return t('hud.effect.coldSells', { arrivals });
  return arrivals;
}

/**
 * What a day event does: "lượt ghé tăng tới +40%", "giá nhập và giá vốn +25%";
 * '' for none. A boost raises walk-ins, not served customers (seats and
 * patience cap those), hence "tới".
 */
export function dayEventEffect(event: DayEventId): string {
  const def = DAY_EVENTS[event];
  const own = names.dayEventEffect(event);
  if (own) return own;
  const parts: string[] = [];
  if (def.arrivalMult > 1) parts.push(t('hud.effect.walkIns', { pct: percent(def.arrivalMult) }));
  else if (def.arrivalMult < 1) parts.push(t('hud.effect.customers', { pct: percent(def.arrivalMult) }));
  if (def.ingredientPriceMult !== 1) parts.push(t('hud.effect.costs', { pct: percent(def.ingredientPriceMult) }));
  return parts.join(', ');
}

/** "3/7" while the game plays a week day; null for older saves and after the week. */
export function weekDayLabel(state: GameState): string | null {
  const day = weekDay(state);
  if (!state.week || day < 1 || day > state.week.length) return null;
  return `${day}/${state.week.length}`;
}

/** "Tuần 2 · 5/7" under the day number; null for older saves without a week. */
export function weekLineLabel(state: GameState): string | null {
  const day = weekDayLabel(state);
  return day ? t('hud.weekLine', { week: weekIndex(state), day }) : null;
}


interface Note {
  icon: IconId;
  text: string;
}

function noteFor(state: GameState): Note | null {
  // Preparation has no note: the clock at 07:00 and "Mở cửa" (its title says why) tell it.
  switch (state.phase) {
    case 'closing':
      return { icon: 'i-error', text: t('hud.note.closing', { n: state.customers.length }) };
    case 'report': {
      const r = state.lastReport;
      if (!r) return { icon: 'i-chart', text: t('hud.note.dayOver', { day: state.day }) };
      const result = t(r.profit >= 0 ? 'hud.note.profit' : 'hud.note.loss', { amount: r.profit });
      return { icon: r.profit >= 0 ? 'i-trend-up' : 'i-trend-down', text: t('hud.note.report', { day: r.day, result, served: r.customersServed, arrived: r.customersArrived }) };
    }
    default:
      return null;
  }
}

/**
 * Days left before bankruptcy while the shop is past the debt limit, or has
 * closed a day past it (sim/economy.ts); null when it is not in debt or the
 * run is already over.
 */
export function debtWarning(state: GameState): { daysLeft: number; text: string } | null {
  if (state.bankrupt || (!isOverDebtLimit(state) && !(state.debtDays > 0))) return null;
  const daysLeft = debtDaysLeft(state);
  return { daysLeft, text: t('hud.debt.warning', { limit: -debtLimit(state), days: daysLeft }) };
}

/**
 * Up to three cuts the player can make now, read from the shop: staff wages,
 * a wage or price policy that costs money, marketing spent today and stock
 * still on the shelves. Empty when there is nothing left to cut.
 */
export function debtHints(state: GameState): string[] {
  const hints: string[] = [];
  const wages = state.staff.reduce((s, m) => s + m.wagePerDay, 0);
  if (state.staff.length > 0) hints.push(t('hud.debt.hintStaff', { n: state.staff.length, wages }));
  if (state.policies?.wage === 'high') hints.push(t('hud.debt.hintWage'));
  if (state.policies?.price === 'low') hints.push(t('hud.debt.hintPrice'));
  const marketing = state.lastReport?.marketingCost ?? 0;
  if (marketing > 0) hints.push(t('hud.debt.hintMarketing', { cost: marketing }));
  if (state.inventory.some((i) => i.qty > 0)) hints.push(t('hud.debt.hintStock'));
  return hints.slice(0, 3);
}

/** The bankruptcy rule for a debt limit, in the money title while money is below zero. */
export function debtRule(limit: number): string {
  return t('hud.debt.rule', { limit: -limit, days: BANKRUPT_DAYS });
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** --duration-count in ms; 0 under reduced motion (tokens.css also zeroes it there). */
function countDuration(el: Element): number {
  if (prefersReducedMotion() || typeof requestAnimationFrame !== 'function') return 0;
  return tokenMs(el, '--duration-count', COUNT_FALLBACK_MS);
}

/** A --duration-* token in ms ("200ms" or "0.2s"), or `fallback` if it is unset or not a number. */
function tokenMs(el: Element, name: string, fallback: number): number {
  const raw = getComputedStyle(el).getPropertyValue(name).trim();
  if (!raw) return fallback;
  const ms = raw.endsWith('ms') ? parseFloat(raw) : parseFloat(raw) * 1000;
  return Number.isFinite(ms) ? ms : fallback;
}

/** The money bounce timing from --duration-base and --easing-out, with MONEY_BOUNCE_* as fallback. */
function bounceTiming(el: Element): { duration: number; easing: string } {
  const easing = getComputedStyle(el).getPropertyValue('--easing-out').trim();
  return { duration: tokenMs(el, '--duration-base', MONEY_BOUNCE_MS), easing: easing || MONEY_BOUNCE_EASING };
}

/**
 * Steps fitRow adds one by one (and keeps) while the stacked HUD still runs
 * under Điều khiển. Exported for the guard that no step hides a chip
 * (tests/ui/text-size-layout.test.ts).
 */
export const STACKED_STEPS = ['is-tight', 'is-compact', 'is-narrow', 'is-narrowest'] as const;

/** Steps from 1920 px up, where the UI is larger (QA-007): the HUD at a smaller scale (tokens.css) before any word hides. */
export const WIDE_STEPS = ['is-snug', 'is-plain'] as const;

/**
 * Class sets fitRow can leave on the HUD bar: each prefix of STACKED_STEPS
 * (stacked), each prefix of WIDE_STEPS alone and before the next ones, and is-compact, is-compact is-tight, is-compact is-stacked (one row).
 */
export const HUD_STEP_SETS: readonly (readonly string[])[] = [
  ...STACKED_STEPS.map((_, i) => STACKED_STEPS.slice(0, i + 1)),
  ...WIDE_STEPS.map((_, i) => WIDE_STEPS.slice(0, i + 1)),
  ...[[], WIDE_STEPS].flatMap((wide) => [
    [...wide, 'is-compact'],
    [...wide, 'is-compact', 'is-tight'],
    [...wide, 'is-compact', 'is-stacked'],
  ]),
];

/**
 * HUD in three clusters over the scene (P23), each one cream frame:
 * Hôm nay (day, week line, weather and event, clock, phase pill), Tiến độ
 * (money, Tem, rating, level with its XP bar) and Điều khiển (the phase action
 * "Mở cửa" / "Sang ngày mới" or the speed group (one cycling button on a
 * phone), pause, and a menu with the
 * camera reset and settings). Values carry icons; their names are read from
 * sr-only words and titles. The panel buttons sit in a dock at the bottom centre.
 */
export function createHud(actions: HudActions): Hud {
  const w = new Watcher<GameState>();
  /** Phone held upright (#162): ui.css draws the one-row status bar, the rail and the Thêm sheet there. */
  const railMq = typeof matchMedia === 'function' ? matchMedia(RAIL_MEDIA) : null;

  // An icon and a value; the sr-only word names the value for a screen reader.
  const value = (id: IconId, word: string, b: HTMLElement): HTMLElement =>
    h('span', { class: 'hud-val', attrs: { title: word } }, icon(id), h('span', { class: 'sr-only', text: `${word} ` }), b);

  // "Ngày 12" over "Tuần 2 · 5/7"; older saves without a week show the day alone.
  const day = h('b', { attrs: { 'data-stat': 'day' } });
  const weekLine = h('small', { attrs: { 'data-stat': 'week' } });
  const clock = h('b', { attrs: { 'data-stat': 'clock' } });
  w.text(day, (s) => t('hud.day', { day: s.day })).text(clock, (s) => formatClock(s.minute));
  w.watch(
    (s) => weekLineLabel(s) ?? '',
    (line) => {
      weekLine.textContent = line;
      weekLine.hidden = !line;
    },
  );

  // Today's weather (an icon) and event (icon and word, only on a special
  // day), during a week. The title and accessible name say what they do;
  // below 1440 px, or when the row is full (.is-compact, fitRow), the event
  // shows its icon only (ui.css), as a word like "Tăng giá nhập" pushed
  // Điều khiển to a second row.
  const weatherChip = h('span', { class: 'week-chip', attrs: { role: 'img', 'data-chip': 'weather' } });
  const eventChip = h('span', { class: 'week-chip', attrs: { role: 'note', 'data-chip': 'event' } });
  const weekChips = h('span', { class: 'hud-week', hidden: true }, weatherChip, eventChip);
  const fillChip = (chip: HTMLElement, id: IconId, label: string, effect: string, word: boolean): void => {
    const desc = effect ? `${label}: ${effect}` : label;
    chip.title = desc;
    chip.setAttribute('aria-label', desc);
    setChildren(chip, icon(id), word ? h('span', { class: 'week-chip-label', text: label }) : null);
  };
  w.watch(
    (s) => {
      const plan = todayPlan(s);
      return plan && weekDayLabel(s) ? `${s.weather}|${plan.event}` : '';
    },
    (key, s) => {
      const plan = todayPlan(s);
      weekChips.hidden = !key || !plan;
      if (!key || !plan) return;
      fillChip(weatherChip, WEATHER_ICONS[s.weather], WEATHER_LABELS[s.weather], weatherEffect(s.weather), false);
      eventChip.hidden = plan.event === 'none';
      if (plan.event !== 'none') fillChip(eventChip, DAY_EVENT_ICONS[plan.event], DAY_EVENT_LABELS[plan.event], dayEventEffect(plan.event), true);
    },
  );

  // Shop level in the Tiến độ cluster (design/p20 §5): "Cấp N", a thin XP
  // bar and its count. The level's name ("Quán nhỏ") lives only in the
  // title and accessible name, so it stays short. The bar is a progressbar
  // reporting XP earned toward the next level; it flashes on a level-up
  // (muted when motion is reduced). Phones keep the number, not "Cấp".
  const levelName = h('b', { class: 'level-name' });
  const xpFill = h('span', { class: 'xp-fill' });
  const xpBar = h(
    'div',
    { class: 'xp', attrs: { role: 'progressbar', 'aria-label': t('hud.level.xpBar'), 'aria-valuemin': '0' } },
    xpFill,
  );
  // "320/500": XP into this level over the XP the level spans; the bar already says it to a screen reader.
  const xpNum = h('span', { class: 'xp-num', attrs: { 'aria-hidden': 'true', 'data-stat': 'xp' } });
  const levelChip = h(
    'div',
    { class: 'hud-level', attrs: { 'data-stat': 'level', role: 'group' } },
    icon(LEVEL_ICON),
    levelName,
    xpBar,
    xpNum,
  );
  let levelTimer: ReturnType<typeof setTimeout> | null = null;
  let shownLevel: number | null = null;
  function flashLevel(): void {
    if (prefersReducedMotion()) return;
    levelChip.classList.remove('is-level-up');
    void levelChip.offsetWidth; // restart the animation
    levelChip.classList.add('is-level-up');
    if (levelTimer) clearTimeout(levelTimer);
    levelTimer = setTimeout(() => levelChip.classList.remove('is-level-up'), 1200);
  }
  w.watch(
    (s) => `${s.shopLevel}|${s.xp}`,
    (_, s) => {
      const level = s.shopLevel;
      const def = levelDef(level);
      setChildren(levelName, h('span', { class: 'level-word', text: t('hud.level.word') }), String(level));
      const fullName = t('hud.level.full', { level, name: names.levelName(def.level) });
      levelChip.title = fullName;
      levelChip.setAttribute('aria-label', fullName);
      const atMax = level >= MAX_SHOP_LEVEL;
      const base = xpToReach(level);
      const span = atMax ? 1 : xpToReach(level + 1) - base;
      const into = Math.max(0, Math.min(span, s.xp - base));
      const frac = atMax ? 1 : span > 0 ? into / span : 1;
      xpFill.style.width = `${Math.round(frac * 100)}%`;
      // The phone's level ring (ui.css) fills by the same share.
      levelChip.style.setProperty('--xp-pct', `${Math.round(frac * 100)}%`);
      xpBar.setAttribute('aria-valuemax', String(atMax ? 1 : span));
      xpBar.setAttribute('aria-valuenow', String(atMax ? 1 : into));
      const xpText = atMax ? t('hud.level.maxFull') : t('hud.level.xpTo', { into, span, next: level + 1 });
      xpBar.setAttribute('aria-valuetext', xpText);
      xpBar.title = xpText;
      xpNum.textContent = atMax ? t('hud.level.max') : `${into}/${span}`;
      if (shownLevel !== null && level > shownLevel) flashLevel();
      shownLevel = level;
    },
  );

  // The current phase as one flat pill (icon and name) and, while open before
  // closing, "tới 13:00" for the next change. The pill is a disclosure
  // button: a press drops the four phases with their hours in place under it
  // (current one marked); Esc, a press outside or on the pill closes it.
  const PHASES_ID = uid('hud-phases');
  const phaseItems = PHASE_STEPS.map((step) => ({
    step,
    now: h('span', { class: 'ph-now', text: t('hud.phase.now'), hidden: true, attrs: { 'aria-hidden': 'true' } }),
    li: h('li', { attrs: { 'data-phase': step.phase } }),
  }));
  for (const { step, now, li } of phaseItems) {
    setChildren(
      li,
      icon(PHASE_ICONS[step.phase]),
      h('b', { class: 'ph-name' }, step.label, now),
      h('span', { class: 'ph-hours', text: phaseHours(step.phase) }),
    );
  }
  const phaseList = h(
    'ol',
    { class: 'phases', id: PHASES_ID, hidden: true, attrs: { 'aria-label': t('hud.phase.list') } },
    ...phaseItems.map((p) => p.li),
  );
  const phasePill = h('button', {
    class: 'phase-pill',
    attrs: { type: 'button', 'aria-expanded': 'false', 'aria-controls': PHASES_ID, 'data-action': 'phases' },
  });
  const phaseNext = h('small', { class: 'ph-next', attrs: { 'data-stat': 'phase-next' } });
  const phaseBox = h('span', { class: 'hud-phase' }, phasePill, phaseNext, phaseList);
  // #162: on a phone held upright the clock carries "Ngày 1 · Cao điểm" under
  // it in place of the day card and the phase word (ui.css shows it there
  // only). Hidden from a screen reader: the day and the phase pill name both.
  // Below 360 px the phase word steps out (ui.css): its icon stays beside the clock.
  const subDay = h('span');
  const subPhase = h('span', { class: 'hud-sub-phase' });
  const phoneSub = h('span', { class: 'hud-sub', attrs: { 'aria-hidden': 'true', 'data-stat': 'sub' } }, subDay, subPhase);
  // The phone's sub-line (max 9.5rem) keeps the phase name alone: it shows no clock time to misread (UX-606).
  w.text(subDay, (s) => t('hud.day', { day: s.day })).text(subPhase, (s) => t('hud.subPhase', { phase: phaseLabel(s.phase) }));
  w.watch(
    (s) => `${s.phase}|${nextPhaseMinute(s.phase, s.minute) ?? ''}`,
    (_, s) => {
      const phase = s.phase;
      for (const { step, now, li } of phaseItems) {
        const current = step.phase === phase;
        if (current) li.setAttribute('aria-current', 'step');
        else li.removeAttribute('aria-current');
        now.hidden = !current;
      }
      phasePill.dataset.phase = phase;
      setChildren(phasePill, icon(PHASE_ICONS[phase]), h('span', { class: 'ph-label', text: phaseLabel(phase) }));
      const next = nextPhaseMinute(phase, s.minute);
      // Open: the next named mark, "cao điểm lúc 11:00" (UX-606); the peak keeps "tới 13:00".
      const nextText = openingNext(phase, s.minute) ?? (next === null ? '' : t('hud.phase.until', { at: next }));
      phaseNext.textContent = nextText;
      phaseNext.hidden = !nextText;
      const label = nextText ? `${phaseLabel(phase)}, ${nextText}` : phaseLabel(phase);
      phasePill.setAttribute('aria-label', t('hud.phase.pill', { label }));
    },
  );

  function onPhasesOutside(e: PointerEvent): void {
    if (!(e.target instanceof Node) || !phaseBox.contains(e.target)) closePhases(false);
  }
  // Esc closes the list first, wherever focus is (Safari does not focus a
  // clicked button), and never reaches the shell's pause screen.
  function onPhasesKey(e: KeyboardEvent): void {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    e.preventDefault();
    const active = document.activeElement;
    closePhases(active === phasePill || active === document.body || active === null);
  }
  function openPhases(): void {
    if (!phaseList.hidden) return;
    phaseList.hidden = false;
    phasePill.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', onPhasesOutside, true);
    document.addEventListener('keydown', onPhasesKey, true);
  }
  function closePhases(refocus = true): void {
    if (phaseList.hidden) return;
    phaseList.hidden = true;
    phasePill.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', onPhasesOutside, true);
    document.removeEventListener('keydown', onPhasesKey, true);
    if (refocus) phasePill.focus();
  }
  const togglePhases = (): void => (phaseList.hidden ? openPhases() : closePhases());
  phasePill.addEventListener('click', togglePhases);
  // Enter toggles on keydown; preventDefault drops the click it would also fire.
  phasePill.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    togglePhases();
  });
  phaseBox.addEventListener('focusout', (e) => {
    const next = (e as FocusEvent).relatedTarget;
    if (next instanceof Node && !phaseBox.contains(next)) closePhases(false);
  });

  // Money counts up when it rises; drops and the first value are shown at once.
  // Large sums show compact at every width ("110 tr", UX-513), one way to read
  // money on every screen; the full sum is in the title and aria-label.
  // Below zero the sum is red and the title states the bankruptcy rule.
  const money = h('b', { attrs: { 'data-stat': 'money' } });
  let moneyLimit = 0;
  let shownMoney: number | null = null;
  let countFrame = 0;
  // The phone's bar shortens from 1 tr up ("3,1 tr", #162); elsewhere from 10 tr.
  const short = (value: number): string => (railMq?.matches ? moneyTight(value) : moneyShort(value));
  function labelMoney(value: number): void {
    const debt = value < 0;
    money.classList.toggle('hud-money-danger', debt);
    const compact = short(value) !== moneyText(value);
    if (compact) {
      money.setAttribute('role', 'img');
      money.setAttribute('aria-label', moneyText(value));
    } else {
      money.removeAttribute('role');
      money.removeAttribute('aria-label');
    }
    if (debt) money.setAttribute('title', t('hud.money.debtTitle', { money: value, rule: debtRule(moneyLimit) }));
    else if (compact) money.setAttribute('title', t('hud.money.title', { money: value }));
    else money.removeAttribute('title');
  }
  // A rise also bounces the sum (scale only), at most once per
  // MONEY_BOUNCE_GAP_MS so sales at 4x read as one beat. None under reduced motion.
  let lastBounce = -Infinity;
  function bounceMoney(): void {
    if (typeof money.animate !== 'function' || prefersReducedMotion()) return;
    if (money.ownerDocument.documentElement.classList.contains('reduce-motion')) return;
    const now = performance.now();
    if (now - lastBounce < MONEY_BOUNCE_GAP_MS) return;
    lastBounce = now;
    money.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], bounceTiming(money));
  }
  function showMoney(value: number): void {
    if (countFrame) cancelAnimationFrame(countFrame);
    countFrame = 0;
    const from = shownMoney;
    shownMoney = value;
    labelMoney(value);
    if (from !== null && value > from) bounceMoney();
    const duration = from === null || value <= from ? 0 : countDuration(money);
    if (duration <= 0 || from === null) {
      money.textContent = short(value);
      return;
    }
    let start: number | null = null;
    const tick = (now: number): void => {
      start ??= now;
      const done = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - done) ** 3;
      money.textContent = short(Math.round(from + (value - from) * eased));
      countFrame = done < 1 ? requestAnimationFrame(tick) : 0;
    };
    countFrame = requestAnimationFrame(tick);
  }
  w.watch(debtLimit, (limit) => {
    moneyLimit = limit;
    if (shownMoney !== null) labelMoney(shownMoney);
  });
  w.watch((s) => s.money, showMoney);
  // Turning the phone writes the sum again in the form of the new layout.
  const onRailChange = (): void => {
    if (shownMoney === null) return;
    if (countFrame) cancelAnimationFrame(countFrame);
    countFrame = 0;
    money.textContent = short(shownMoney);
    labelMoney(shownMoney);
  };
  railMq?.addEventListener?.('change', onRailChange);

  // Tem (tickets) beside the money; older saves without retention show 0.
  const tickets = h('b', { attrs: { 'data-stat': 'tickets' } });
  w.text(tickets, (s) => String(s.retention?.tickets ?? 0));
  // Chơi tự do has no Tem (#165): the value steps out at every width.
  const ticketsVal = value('i-sparkle', t('hud.value.tickets'), tickets);
  w.watch(isSandbox, (sandbox) => {
    ticketsVal.hidden = sandbox;
  });

  const ratingValue = h('b', { attrs: { role: 'img' } });
  w.watch(
    (s) => ratingText(s.rating),
    (r) => {
      ratingValue.textContent = r;
      ratingValue.setAttribute('aria-label', t('hud.rating.aria', { rating: r }));
    },
  );

  const speedButtons = HUD_SPEEDS.map((speed) =>
    h(
      'button',
      {
        attrs: { type: 'button', 'aria-pressed': 'false', 'aria-label': t('hud.speed.button', { speed }), 'data-speed': speed },
        on: { click: () => actions.dispatch({ type: 'set_speed', speed }) },
      },
      icon(SPEED_ICONS[speed]),
      h('span', { text: `${speed}x` }),
    ),
  );
  const speedGroup = h('div', { class: 'seg speed', attrs: { role: 'group', 'aria-label': t('hud.speed.group') } }, ...speedButtons);
  // Phones (ui.css, 640 px down) show one button in place of the group: the
  // current speed's icon and "2x"; a press steps 1x → 2x → 4x → 8x → 1x.
  let shownSpeed: number = HUD_SPEEDS[0];
  const speedCycle = h('button', {
    class: 'hud-btn speed-cycle',
    attrs: { type: 'button', 'data-action': 'speed-cycle' },
    on: { click: () => actions.dispatch({ type: 'set_speed', speed: nextSpeed(shownSpeed) }) },
  });
  w.watch(
    (s) => s.speed,
    (speed) => {
      shownSpeed = speed;
      speedButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(HUD_SPEEDS[i] === speed)));
      const known = HUD_SPEEDS.find((v) => v === speed) ?? HUD_SPEEDS[0];
      speedCycle.dataset.current = String(speed);
      speedCycle.setAttribute('aria-label', t('hud.speed.cycle', { speed, next: nextSpeed(speed) }));
      setChildren(speedCycle, icon(SPEED_ICONS[known]), h('span', { text: `${speed}x` }));
    },
  );
  const pauseBtn = h(
    'button',
    { class: 'hud-btn', attrs: { type: 'button', 'aria-label': t('hud.pause.aria'), 'data-action': 'pause' }, on: { click: () => actions.onPause() } },
    icon('i-pause'),
    h('span', { class: 'lbl-long', text: t('hud.pause.label') }),
  );
  // Skip to closing (#132): shown while the shop is open; when the day cannot
  // be skipped it stays visible but aria-disabled, with the reason as its
  // tooltip and name (a press then shows that reason, see game.ts startSkip).
  // With one Barista on the floor it stays live, marked "!" with the reminder
  // to hire a second one as its tooltip and name (skipWarningMessage).
  const skipLabel = t('hud.skip.title');
  const skipWarn = h('span', { class: 'hud-skip-warn', text: '!', hidden: true, attrs: { 'aria-hidden': 'true' } });
  const skipBtn = h(
    'button',
    {
      class: 'hud-btn hud-skip',
      attrs: { type: 'button', 'data-action': 'skip', 'aria-label': skipLabel, title: skipLabel },
      on: { click: () => actions.onSkip?.() },
    },
    icon('i-forward'),
    h('span', { class: 'lbl-long', text: t('hud.skip.label') }),
    skipWarn,
  );
  skipBtn.hidden = true;
  w.watch(
    (s) => (actions.onSkip ? `${names.messageLine(skipBlockedMessage(s)) ?? ''}\n${names.messageLine(skipWarningMessage(s)) ?? ''}` : '\n'),
    (key) => {
      const [reason = '', warning = ''] = key.split('\n');
      const note = reason || warning;
      const text = note ? `${skipLabel}: ${note}` : skipLabel;
      skipBtn.title = text;
      skipBtn.setAttribute('aria-label', text);
      if (reason) skipBtn.setAttribute('aria-disabled', 'true');
      else skipBtn.removeAttribute('aria-disabled');
      skipWarn.hidden = !warning;
      skipBtn.toggleAttribute('data-skip-warn', Boolean(warning));
    },
  );
  const openBtn = h(
    'button',
    {
      class: 'hud-btn hud-btn-cta is-mint',
      attrs: { type: 'button', 'data-action': 'open', title: t('hud.open.hint') },
      on: {
        click: () =>
          guardStartDay({ host: bar, before: note, className: 'hud-note hud-confirm', getState: actions.getState, start: () => actions.dispatch({ type: 'start_day' }), back: openBtn }),
      },
    },
    icon('i-open'),
    t('hud.open.label'),
  );
  const nextDayBtn = h(
    'button',
    { class: 'hud-btn hud-btn-cta is-honey', attrs: { type: 'button', 'data-action': 'next-day' }, on: { click: () => actions.dispatch({ type: 'next_day' }) } },
    icon('i-next-day'),
    h('span', { text: t('hud.nextDay.short') }),
    h('span', { class: 'lbl-long', text: t('hud.nextDay.long') }),
  );
  w.watch(
    (s) => s.phase,
    (phase) => {
      const open = phase === 'opening' || phase === 'peak' || phase === 'closing';
      speedGroup.hidden = !open;
      speedCycle.hidden = !open;
      skipBtn.hidden = !open || !actions.onSkip;
      openBtn.hidden = phase !== 'preparation';
      nextDayBtn.hidden = phase !== 'report';
    },
  );

  // Camera reset and settings share one menu button (APG menu button): the
  // menu drops down in place, ↑ ↓ Home End move, Esc or a click outside
  // closes it and focus goes back to the button.
  const MENU_ID = uid('hud-menu');
  const menuBtn = h(
    'button',
    {
      class: 'hud-btn hud-menu-btn',
      attrs: {
        type: 'button',
        'aria-label': t('hud.menu.aria'),
        'aria-haspopup': 'menu',
        'aria-expanded': 'false',
        'aria-controls': MENU_ID,
        'data-action': 'more',
      },
    },
    icon('i-settings'),
    icon('i-chevron-down', { size: 16 }),
  );
  const menuItem = (label: string, ariaLabel: string, id: IconId, run: () => void): HTMLButtonElement => {
    const item = h('button', {
      class: 'hud-menu-item',
      attrs: { type: 'button', role: 'menuitem', tabindex: '-1', 'aria-label': ariaLabel },
      on: { click: run },
    });
    setChildren(item, icon(id), h('span', { text: label }));
    return item;
  };

  // After a reset the item shows a tick and "Đã đặt lại" for a moment (the
  // menu stays open so it can be seen), and a polite live region says it in
  // words; both go back afterwards.
  let resetTimer: ReturnType<typeof setTimeout> | null = null;
  const resetLive = h('span', { class: 'sr-only', attrs: { 'aria-live': 'polite', 'data-live': 'camera' } });
  const resetBtn = menuItem(t('hud.menu.resetCamera'), t('hud.menu.resetCameraAria'), 'i-camera', () => {
    actions.onResetCamera();
    setChildren(resetBtn, icon('i-check'), h('span', { text: t('hud.menu.resetDone'), attrs: { 'aria-hidden': 'true' } }));
    resetLive.textContent = t('hud.menu.resetLive');
    if (resetTimer) clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
      setChildren(resetBtn, icon('i-camera'), h('span', { text: t('hud.menu.resetCamera') }));
      resetLive.textContent = '';
    }, 1500);
  });
  const settingsBtn = menuItem(t('hud.menu.settings'), t('hud.menu.settings'), 'i-settings', () => {
    closeMenu(false);
    actions.onSettings();
  });
  const menuItems = [resetBtn, settingsBtn];
  const menu = h('div', { class: 'hud-menu', id: MENU_ID, hidden: true, attrs: { role: 'menu', 'aria-label': t('hud.menu.aria') } }, ...menuItems);
  const menuWrap = h('div', { class: 'hud-menu-wrap' }, menuBtn, menu);

  function onOutside(e: PointerEvent): void {
    if (!(e.target instanceof Node) || !menuWrap.contains(e.target)) closeMenu(false);
  }
  function openMenu(focusIndex = 0): void {
    if (menu.hidden) {
      menu.hidden = false;
      menuBtn.setAttribute('aria-expanded', 'true');
      document.addEventListener('pointerdown', onOutside, true);
    }
    menuItems[(focusIndex + menuItems.length) % menuItems.length]!.focus();
  }
  function closeMenu(refocus = true): void {
    if (menu.hidden) return;
    menu.hidden = true;
    menuBtn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', onOutside, true);
    if (refocus) menuBtn.focus();
  }
  menuBtn.addEventListener('click', () => (menu.hidden ? openMenu() : closeMenu()));
  menuBtn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      openMenu(e.key === 'ArrowUp' ? -1 : 0);
    }
  });
  menu.addEventListener('keydown', (e) => {
    const at = menuItems.indexOf(document.activeElement as HTMLButtonElement);
    switch (e.key) {
      case 'ArrowDown':
        openMenu(at + 1);
        break;
      case 'ArrowUp':
        openMenu(at - 1);
        break;
      case 'Home':
        openMenu(0);
        break;
      case 'End':
        openMenu(-1);
        break;
      case 'Escape':
        // Close only the menu; the shell would open the pause screen.
        e.stopPropagation();
        closeMenu();
        break;
      case 'Tab':
        closeMenu(false);
        return;
      default:
        return;
    }
    e.preventDefault();
  });
  menuWrap.addEventListener('focusout', (e) => {
    const next = (e as FocusEvent).relatedTarget;
    if (next instanceof Node && !menuWrap.contains(next)) closeMenu(false);
  });

  const note = h('p', { class: 'hud-note', attrs: { 'aria-live': 'polite' } });
  w.watch(
    (s) => {
      const n = noteFor(s);
      return n ? `${n.icon}|${n.text}` : '';
    },
    (_, s) => {
      const n = noteFor(s);
      if (n) setChildren(note, icon(n.icon), h('span', { text: n.text }));
      else note.replaceChildren();
      note.hidden = !n;
    },
  );

  // Debt warning beside the note: days left before bankruptcy and the ways out.
  const debt = h('p', { class: 'hud-note hud-debt', hidden: true, attrs: { role: 'alert', 'data-stat': 'debt' } });
  w.watch(
    (s) => {
      const warning = debtWarning(s);
      return warning ? [warning.text, ...debtHints(s)].join('\n') : '';
    },
    (key) => {
      const [text, ...hints] = key.split('\n');
      if (!key) debt.replaceChildren();
      else if (hints.length === 0) setChildren(debt, icon('i-warning'), h('b', { text }));
      else setChildren(debt, icon('i-warning'), h('b', { text }), h('span', { class: 'hud-debt-hints', text: t('hud.debt.hints', { hints: hints.join(' · ') }) }));
      debt.hidden = !key;
    },
  );

  // Panels registered by other modules, as dock buttons.
  const dock = h('nav', { class: 'dock', attrs: { 'aria-label': t('hud.dock') } });
  // #162: on a phone held upright the dock is one rail of the 'ops' panels
  // and Thêm; Thêm opens the other panels as a sheet over the rail. The
  // other buttons stay in the DOM inside .dock-more: from 641 px, and on a
  // phone held landscape, it is display: contents (ui.css), so the dock
  // looks as before and Thêm is not drawn.
  const MORE_ID = uid('dock-more');
  const moreSheet = h('div', { class: 'dock-more', id: MORE_ID, attrs: { role: 'group' } });
  const moreSpoken = h('span', { class: 'sr-only' });
  const moreDot = h('span', { class: 'dock-new', hidden: true, attrs: { 'aria-hidden': 'true' } });
  const moreLabel = h('span');
  const moreBtn = h(
    'button',
    {
      class: 'dock-btn dock-more-btn',
      attrs: { type: 'button', 'aria-expanded': 'false', 'aria-controls': MORE_ID, 'data-action': 'dock-more' },
      on: { click: () => (dock.classList.contains('is-more-open') ? closeMore() : openMore()) },
    },
    h('span', { class: 'dock-dots', attrs: { 'aria-hidden': 'true' } }, h('i'), h('i'), h('i')),
    moreLabel,
    moreSpoken,
    moreDot,
  );
  function onMoreOutside(e: PointerEvent): void {
    if (!(e.target instanceof Node) || !dock.contains(e.target)) closeMore(false);
  }
  function openMore(): void {
    dock.classList.add('is-more-open');
    moreBtn.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', onMoreOutside, true);
    moreSheet.querySelector<HTMLElement>('[data-panel]')?.focus();
  }
  function closeMore(refocus = true): void {
    if (!dock.classList.contains('is-more-open')) return;
    dock.classList.remove('is-more-open');
    moreBtn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', onMoreOutside, true);
    if (refocus) moreBtn.focus();
  }
  // Esc closes the sheet first and never reaches the shell's pause screen.
  dock.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !dock.classList.contains('is-more-open')) return;
    e.stopPropagation();
    e.preventDefault();
    closeMore();
  });
  dock.addEventListener('focusout', (e) => {
    const next = (e as FocusEvent).relatedTarget;
    if (next instanceof Node && !dock.contains(next)) closeMore(false);
  });
  const panelIcon = h('span', { class: 'panel-head-icon' });
  const panelTitle = h('h2');
  const panelBody = h('div', { class: 'panel-body' });
  const panelHead = h(
    'div',
    { class: 'panel-head' },
    panelIcon,
    panelTitle,
    h('button', { class: 'icon-btn', attrs: { type: 'button', 'aria-label': t('hud.panel.closeAria') }, on: { click: () => closePanel() } }, icon('i-close'), t('hud.panel.close')),
  );
  const panelEl = h('aside', { class: 'panel', hidden: true, attrs: { 'aria-label': t('hud.dock') } }, panelHead, panelBody);
  // #141: a panel of plain text (Đánh giá) holds nothing Tab can reach, and
  // Safari never focuses a scroller by itself, so its body takes focus
  // instead, named after the panel; arrows and Page Down then scroll it.
  // Re-checked whenever the body's content changes.
  function syncBodyFocus(): void {
    const reachable = [...panelBody.querySelectorAll<HTMLElement>(FOCUSABLE)].some((el) => !el.closest('[hidden]'));
    const label = reachable || panelEl.hidden ? null : t('hud.panel.body', { title: panelTitle.textContent ?? '' }).trim();
    // The body keeps focus it already has until the panel closes.
    if (label === null && document.activeElement === panelBody && !panelEl.hidden) return;
    // A name on a plain div is not allowed (ARIA 1.2, axe aria-prohibited-attr): role, name and tabindex go on and off together.
    if (label === null) {
      panelBody.removeAttribute('tabindex');
      panelBody.removeAttribute('aria-label');
      panelBody.removeAttribute('role');
      return;
    }
    if (panelBody.getAttribute('tabindex') !== '0') panelBody.setAttribute('tabindex', '0');
    if (panelBody.getAttribute('role') !== 'region') panelBody.setAttribute('role', 'region');
    if (panelBody.getAttribute('aria-label') !== label) panelBody.setAttribute('aria-label', label);
  }
  const bodyWatch = typeof MutationObserver === 'function' ? new MutationObserver(() => syncBodyFocus()) : null;
  bodyWatch?.observe(panelBody, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'disabled', 'tabindex'] });
  panelEl.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closePanel();
    }
  });
  let openId: string | null = null;
  let handle: PanelHandle | null = null;
  let opener: HTMLElement | null = null;

  function dockButton(id: string): HTMLElement | null {
    return [...dock.querySelectorAll<HTMLElement>('[data-panel]')].find((b) => b.dataset.panel === id) ?? null;
  }

  // Badge counts per dock button; rebuilt with the dock, run every frame.
  let dockWatch = new Watcher<GameState>();
  function renderDock(): void {
    dockWatch = new Watcher<GameState>();
    const items: HTMLElement[] = [];
    const more: HTMLElement[] = [];
    const morePanels: PanelDef[] = [];
    let prevGroup: string | undefined;
    for (const p of listPanels()) {
      // The 'ops' panels make the phone's rail; the rest go behind Thêm.
      const list = p.group === RAIL_GROUP ? items : more;
      if (list === more) morePanels.push(p);
      // A thin divider marks where the group changes (Vận hành | Phát triển).
      if (items.length + more.length && p.group && prevGroup && p.group !== prevGroup) {
        list.push(h('span', { class: 'dock-sep', attrs: { role: 'separator', 'aria-orientation': 'vertical', 'aria-hidden': 'true' } }));
      }
      if (p.group) prevGroup = p.group;
      const btn = h(
        'button',
        {
          class: 'dock-btn',
          attrs: { type: 'button', 'aria-pressed': String(p.id === openId), 'aria-controls': 'ui-panel', 'data-panel': p.id },
          on: {
            click: (e) => {
              closeMore(false);
              if (openId === p.id) closePanel();
              else openPanel(p.id, e.currentTarget as HTMLElement);
            },
          },
        },
        icon(p.icon),
        h('span', { text: p.label }),
      );
      const count = p.badge;
      if (count) {
        // The number is drawn for the eye; the name says it in words.
        const spoken = h('span', { class: 'sr-only' });
        const badge = h('span', { class: 'dock-badge', hidden: true, attrs: { 'aria-hidden': 'true' } });
        btn.append(spoken, badge);
        dockWatch.watch(count, (n) => {
          badge.textContent = n > 0 ? String(n) : '';
          badge.hidden = n <= 0;
          spoken.textContent = n > 0 ? t('hud.dock.badge', { n }) : '';
        });
      }
      // "Mới": a small dot while the panel holds items opened this session (or its isNew says so) and is not open.
      const id = p.id;
      const newSpoken = h('span', { class: 'sr-only', attrs: { 'data-fresh-sr': '' } });
      const newDot = h('span', { class: 'dock-new', hidden: true, attrs: { 'aria-hidden': 'true' } });
      btn.append(newSpoken, newDot);
      dockWatch.watch(
        (s) => (fresh.count(id) > 0 || (p.isNew?.(s) ?? false)) && openId !== id,
        (on) => {
          newDot.hidden = !on;
          newSpoken.textContent = on ? t('hud.dock.new') : '';
        },
      );
      list.push(btn);
    }
    setChildren(moreSheet, ...more);
    moreSheet.setAttribute('aria-label', t('hud.dock.moreGroup'));
    moreLabel.textContent = t('hud.dock.more');
    moreBtn.hidden = more.length === 0;
    if (more.length === 0) closeMore(false);
    // Thêm shows a dot while a panel behind it has a count or new items.
    dockWatch.watch(
      (s) => morePanels.some((p) => (p.badge?.(s) ?? 0) > 0 || ((fresh.count(p.id) > 0 || (p.isNew?.(s) ?? false)) && openId !== p.id)),
      (on) => {
        moreDot.hidden = !on;
        moreSpoken.textContent = on ? t('hud.dock.moreDot') : '';
      },
    );
    setChildren(dock, ...items, moreSheet, moreBtn);
    syncPressed();
    const state = actions.getState();
    if (state) dockWatch.run(state);
  }
  // Buttons stay in place while panels open and close, so focus can return to them.
  function syncPressed(): void {
    for (const b of dock.querySelectorAll<HTMLElement>('[data-panel]')) b.setAttribute('aria-pressed', String(b.dataset.panel === openId));
    // Thêm looks pressed while one of its panels is open (not aria-pressed: it opens a sheet).
    const current = openId === null ? null : dockButton(openId);
    moreBtn.classList.toggle('is-current', current !== null && moreSheet.contains(current));
  }
  panelEl.id = 'ui-panel';

  function closePanel(): void {
    if (openId === null) return;
    const closed = openId;
    handle?.dispose?.();
    handle = null;
    openId = null;
    // The player has seen the tab's new items.
    fresh.clearTab(closed);
    panelBody.replaceChildren();
    panelEl.hidden = true;
    syncBodyFocus();
    syncPressed();
    watchFoot();
    // The dock may have been rebuilt while the panel was open; fall back to its current button.
    const back = opener?.isConnected ? opener : opener?.dataset.panel ? dockButton(closed) : null;
    // On the phone's rail a button behind Thêm is not drawn once the sheet closed: Thêm takes focus.
    if (back && railMq?.matches && moreSheet.contains(back) && !dock.classList.contains('is-more-open')) moreBtn.focus();
    else back?.focus();
    opener = null;
  }

  function openPanel(id: string, from?: HTMLElement): void {
    const def = listPanels().find((p) => p.id === id);
    if (!def) return;
    closeMore(false);
    if (openId !== null) {
      handle?.dispose?.();
      panelBody.replaceChildren();
      // Switching panels closes the old one: its new items were seen.
      if (openId !== id) fresh.clearTab(openId);
    }
    openId = id;
    opener = from ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setChildren(panelIcon, icon(def.icon, { size: 32 }));
    panelTitle.textContent = def.label;
    measureEdges();
    panelEl.hidden = false;
    handle = def.render(panelBody, { dispatch: actions.dispatch, getState: actions.getState, close: closePanel, previewStyle: actions.previewStyle, resetCamera: actions.onResetCamera }) ?? null;
    syncPressed();
    watchFoot();
    panelEl.scrollTop = 0;
    panelBody.scrollTop = 0;
    // The head stays in view: focusing the first control must not scroll it away.
    // Skip controls under [hidden] (e.g. the menu's "Đặt lại giá Cao" notice): they cannot take focus.
    const first = [...panelBody.querySelectorAll<HTMLElement>('button, input, select, [tabindex]')].find((el) => !el.closest('[hidden]'));
    first?.focus({ preventScroll: true });
    syncBodyFocus();
    if (!first && panelBody.hasAttribute('tabindex')) panelBody.focus({ preventScroll: true });
  }

  const offPanels = onPanelsChanged(() => {
    if (openId !== null && !listPanels().some((p) => p.id === openId)) closePanel();
    renderDock();
  });
  renderDock();
  // New items show on the dock at once, even before the next frame's update.
  const offFresh = fresh.subscribe(() => {
    const state = actions.getState();
    if (state) dockWatch.run(state);
  });

  const cluster = (name: string, label: string, ...children: Child[]): HTMLElement =>
    h('div', { class: `hud-cluster hud-${name}`, attrs: { role: 'group', 'aria-label': label, 'data-cluster': name } }, ...children);
  const bar = h(
    'header',
    { class: 'hud', attrs: { 'aria-label': t('hud.bar') } },
    cluster(
      'today',
      t('hud.cluster.today'),
      h('span', { class: 'hud-day' }, day, weekLine),
      weekChips,
      h(
        'span',
        { class: 'hud-time' },
        value('i-clock', t('hud.value.clock'), clock),
        phaseBox,
      ),
      phoneSub,
    ),
    cluster(
      'progress',
      t('hud.cluster.progress'),
      value('i-coin', t('hud.value.money'), money),
      ticketsVal,
      value('i-star', t('hud.value.rating'), ratingValue),
      levelChip,
    ),
    cluster('controls', t('hud.cluster.controls'), openBtn, nextDayBtn, speedGroup, speedCycle, skipBtn, pauseBtn, menuWrap),
    note,
    debt,
    resetLive,
  );
  const el = h('div', { class: 'hud-layer', hidden: true }, bar, dock);
  // #138: iOS Safari zooms the page on a pinch whatever touch-action says, so
  // a pinch that starts on the HUD, the dock or a panel head is cancelled
  // here (ui.css gives them touch-action: pan-x pan-y for other browsers).
  for (const part of [bar, dock, panelHead]) part.addEventListener('gesturestart', blockPagePinch);

  // The panel sits between the HUD and the dock (ui.css): --hud-h is the HUD's
  // bottom edge from the top of #ui, --dock-h the dock's top edge from its
  // bottom. Re-measured whenever either one changes size (wrapping, the note).
  // While they slide in (#263, hud-in in ui.css) their boxes are off their
  // places, and the end of a slide is no change of size: update() measures then.
  let unmeasured = false;
  const sliding = (): boolean => el.ownerDocument.documentElement.classList.contains('hud-in');
  function measureEdges(): void {
    const host = el.parentElement;
    if (!host || el.hidden) return;
    unmeasured = sliding();
    if (unmeasured) return;
    const box = host.getBoundingClientRect();
    const hudH = Math.max(0, Math.ceil(bar.getBoundingClientRect().bottom - box.top));
    const dockH = Math.max(0, Math.ceil(box.bottom - dock.getBoundingClientRect().top));
    host.style.setProperty('--hud-h', `${hudH}px`);
    host.style.setProperty('--dock-h', `${dockH}px`);
  }
  // A phone toast sits above the open panel's sticky foot ("Mở cửa", the
  // totals), not over it (WCAG 2.4.11): --panel-foot-h is the band from the
  // foot's top edge to the panel's bottom, 0px without a foot.
  let foot: HTMLElement | null = null;
  const footSize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => measureFoot()) : null;
  function measureFoot(): void {
    const host = el.parentElement;
    if (!host) return;
    const footH = foot ? Math.max(0, Math.ceil(panelEl.getBoundingClientRect().bottom - foot.getBoundingClientRect().top)) : 0;
    host.style.setProperty('--panel-foot-h', `${footH}px`);
  }
  // Panels re-render their body, so the foot element can change on any update.
  function watchFoot(): void {
    const next = panelEl.hidden ? null : panelBody.querySelector<HTMLElement>('.panel-foot');
    if (next === foot) return;
    if (foot) footSize?.unobserve(foot);
    foot = next;
    if (foot) footSize?.observe(foot);
    measureFoot();
  }
  // From 1024 px up the three clusters must share one row (ui.css). Their
  // widths follow the data (a nine-digit sum, Tem, an event's name), so no
  // breakpoint can promise that: lay them out in full, and while a cluster
  // starts below Hôm nay try a smaller scale on a large screen (WIDE_STEPS), then .is-compact (the short words), then .is-tight
  // (one speed button, #132), then .is-stacked (the tablet's two rows). Classes switch before paint, so nothing jumps.
  // Below 1024 px the grid of ui.css stacks Hôm nay over Tiến độ left of
  // Điều khiển; from 641 px the full speed group leaves that column too
  // narrow for some widths and sums (#106: 641–689 px), so while either runs
  // past Điều khiển's left edge .is-tight takes the phone's short forms.
  const clusters = [...bar.querySelectorAll<HTMLElement>(':scope > .hud-cluster')];
  const controls = clusters.find((c) => c.dataset.cluster === 'controls');
  /** Where tokens.css draws the UI larger than the design. */
  const wideMq = typeof matchMedia === 'function' ? matchMedia('(min-width: 1920px) and (min-height: 900px)') : null;
  const stackedMq = typeof matchMedia === 'function' ? matchMedia('(max-width: 1023px)') : null;
  // A larger "Cỡ chữ" (#137) needs more: the short words of .is-compact, then
  // tighter clusters (.is-narrow), then tighter padding, no coin and the phase
  // as its icon (.is-narrowest), taken one by one while Hôm nay or Tiến độ
  // still runs under Điều khiển. No step hides a chip (ui.css).
  function fitRow(): void {
    bar.classList.remove('is-stacked', ...WIDE_STEPS, ...STACKED_STEPS);
    if (el.hidden || !stackedMq) return;
    if (stackedMq.matches) {
      const runsUnder = (): boolean => {
        const left = controls?.offsetLeft ?? Infinity;
        // #162: offsets are whole pixels; the phone's one-row bar has no gap
        // before Điều khiển, so a cluster past it by less than a pixel shows
        // only in the fractional boxes (more than half a pixel, as check-layout).
        const edge = controls?.getBoundingClientRect();
        const past = (c: HTMLElement): boolean => !!edge && edge.width > 0 && c.getBoundingClientRect().right - edge.left > 0.5;
        // scrollWidth: a grid cell narrower than the values lets them run out of the frame.
        return clusters.some((c) => c !== controls && (c.offsetLeft + Math.max(c.offsetWidth, c.scrollWidth) > left || past(c)));
      };
      for (const step of STACKED_STEPS) {
        if (!runsUnder()) return;
        bar.classList.add(step);
      }
      return;
    }
    const oneRow = (): boolean => clusters.every((c) => Math.abs(c.offsetTop - clusters[0]!.offsetTop) < 1);
    if (oneRow()) return;
    if (wideMq?.matches)
      for (const step of WIDE_STEPS) {
        bar.classList.add(step);
        if (oneRow()) return;
      }
    bar.classList.add('is-compact');
    if (oneRow()) return;
    // With 8x and Tua (#132) the full speed group can be what overflows: try the one cycling button first.
    bar.classList.add('is-tight');
    if (oneRow()) return;
    bar.classList.remove('is-tight');
    bar.classList.add('is-stacked');
  }
  const edges =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
          fitRow();
          measureEdges();
        })
      : null;
  edges?.observe(bar);
  edges?.observe(dock);
  for (const c of clusters) edges?.observe(c);

  return {
    el,
    panelEl,
    update(state) {
      if (unmeasured && !sliding()) measureEdges();
      w.run(state);
      dockWatch.run(state);
      handle?.update?.(state);
      watchFoot();
    },
    openPanel: (id) => openPanel(id),
    closePanel,
    get openPanelId() {
      return openId;
    },
    dispose() {
      offPanels();
      offFresh();
      railMq?.removeEventListener?.('change', onRailChange);
      edges?.disconnect();
      footSize?.disconnect();
      bodyWatch?.disconnect();
      closeMenu(false);
      closePhases(false);
      closeMore(false);
      closePanel();
      if (resetTimer) clearTimeout(resetTimer);
      if (levelTimer) clearTimeout(levelTimer);
      if (countFrame) cancelAnimationFrame(countFrame);
    },
  };
}
