import type { Command, GameState } from '../../sim/types';
import type { StorageLike } from '../../save/storage';
import { h } from '../core/dom';
import { t } from '../core/i18n';
import { keyHint } from '../core/keyHint';
import { SERVE_NEXT_KEY_LABEL } from './serveNext';

/**
 * First-minute serving hints (E-15, E-20): on day 1, staff or not (UX-501), a text
 * label over what to tap next, one step at a time: the first customer in
 * line, the coffee machine, the customer whose drink is ready, then a table
 * with money on it and a dirty table. Each step is done after its first
 * accepted tap and remembered per browser (not in the save), so a reload on
 * day 1 picks up at the next step, and day 2 and the next run show none.
 * Plain HTML over the canvas: no draw call, no modal, taps go through.
 *
 * When the player's last input was a key, the label adds the F key that
 * does the same job (serveNext.ts, #87).
 *
 * Also folds day-1 walkouts: the first "Khách bỏ đi" is a toast, the rest
 * only count up in a small label that says what to do (UX-510). Once the
 * order step is done, a customer left in line for LONG_QUEUE_MINUTES brings
 * the "Chạm để nhận order" label back, once per run, until the next order.
 */

export type ServeHintStep = 'order' | 'brew' | 'serve' | 'collect' | 'clean';
export const SERVE_HINT_STEPS: readonly ServeHintStep[] = ['order', 'brew', 'serve', 'collect', 'clean'];
/** Each step's label, read from the catalogue in the current locale (#134). */
export const SERVE_HINT_TEXT: Readonly<Record<ServeHintStep, string>> = {
  get order() {
    return t('hud.serveHint.order');
  },
  get brew() {
    return t('hud.serveHint.brew');
  },
  get serve() {
    return t('hud.serveHint.serve');
  },
  get collect() {
    return t('hud.serveHint.collect');
  },
  get clean() {
    return t('hud.serveHint.clean');
  },
};
/** Game minutes in line after which the order label comes back once (UX-510); half of BASE_PATIENCE (40). */
export const LONG_QUEUE_MINUTES = 20;
/** Steps done, comma separated (e.g. "order,brew"). */
export const SERVE_HINT_KEY = 'cst3d:hint:serve';
/** #184: least room, CSS px, between an anchored serve hint and the screen edge. */
export const HINT_EDGE = 8;

/** What a hint points at: a customer's head, the coffee machine or a table. */
export type ServeHintTarget = { kind: 'customer'; id: number } | { kind: 'machine' } | { kind: 'table'; id: number };
/** Screen point in CSS px of the overlay, or null when the target is not on screen. */
export type LocateHint = (target: ServeHintTarget) => { x: number; y: number } | null;

const STEP_FOR_COMMAND: Partial<Record<Command['type'], ServeHintStep>> = {
  take_order: 'order',
  brew: 'brew',
  deliver: 'serve',
  collect_cash: 'collect',
  clean_table: 'clean',
};

/** Where the hint of `step` points now, or null when there is nothing to tap for it yet. */
export function serveHintTarget(state: GameState, step: ServeHintStep): ServeHintTarget | null {
  if (step === 'order') {
    const first = state.customers.find((c) => c.state === 'queueing');
    return first ? { kind: 'customer', id: first.id } : null;
  }
  if (step === 'brew') return state.orders.some((o) => o.status === 'pending') ? { kind: 'machine' } : null;
  if (step === 'collect' || step === 'clean') {
    // A tap on a table with money collects first (picking.ts), so "dọn" waits for a table without any.
    const table = state.tables.find((t) => (step === 'collect' ? t.cash > 0 : t.trash > 0 && t.cash <= 0));
    return table ? { kind: 'table', id: table.id } : null;
  }
  const ready = state.orders.find((o) => o.status === 'ready' && state.customers.some((c) => c.id === o.customerId && c.state === 'waiting'));
  return ready ? { kind: 'customer', id: ready.customerId } : null;
}

/** The hints apply to this state: day 1, doors open. Hiring someone does not end them (UX-501). */
export function serveHintsApply(state: GameState): boolean {
  return state.day === 1 && (state.phase === 'opening' || state.phase === 'peak' || state.phase === 'closing');
}

export interface ServeHints {
  readonly el: HTMLElement;
  /** Shown step, or null. */
  readonly step: ServeHintStep | null;
  /** Day-1 walkout counter, shown after the first walkout's toast. */
  readonly walkoutEl: HTMLElement;
  /** A run starts, new or loaded: day 1 gets the steps not done yet. */
  start(state: GameState): void;
  /** Stops showing hints (back to the menu). */
  stop(): void;
  /** Writes the shown label and the walkout counter again in the current locale (#134). */
  relabel(): void;
  /** An accepted command: a matching tap finishes its step. */
  onCommand(cmd: Command): void;
  /** A customer left angry: true when it gets a toast, false when it only counts up the label (day 1 after the first). */
  onWalkout(state: GameState): boolean;
  /** Per frame: picks the step and moves the label; `covered` hides it under a screen. */
  update(state: GameState | null, covered: boolean): void;
}

export function createServeHints(
  storage: StorageLike,
  locate?: LocateHint,
  input: EventTarget | null = typeof window === 'undefined' ? null : window,
): ServeHints {
  const el = h('div', { class: 'serve-hint', hidden: true, attrs: { role: 'status', 'aria-live': 'polite' } });
  const text = h('span');
  const keyText = keyHint(h('span', { class: 'serve-hint-key' }));
  // #160: while the label shows, the day-1 walkout count joins it ("· 2 đã
  // bỏ đi") in place of its own box, so the two never cover each other.
  const walkText = h('span', { class: 'serve-hint-walkouts', hidden: true });
  el.append(text, keyText, walkText);
  /** The last input during a run was a key, not a pointer. */
  let keyboard = false;
  const onKey = (): void => void (keyboard = true);
  const onPointer = (): void => void (keyboard = false);
  function listen(on: boolean): void {
    for (const [type, fn] of [['keydown', onKey], ['pointerdown', onPointer]] as const) {
      if (on) input?.addEventListener(type, fn, true);
      else input?.removeEventListener(type, fn, true);
    }
  }
  let active = false;
  let shown: ServeHintStep | null = null;
  const done = new Set<ServeHintStep>();
  const walkoutEl = h('div', { class: 'walkout-count', hidden: true, attrs: { role: 'status' } });
  /** Day-1 walkouts this run; the first had a toast. */
  let walkouts = 0;
  /** UX-510 order reminder: 'idle' until a long wait shows it, 'shown' until the next order, then 'spent'. */
  let reminder: 'idle' | 'shown' | 'spent' = 'idle';

  function readDone(): void {
    done.clear();
    try {
      for (const s of (storage.getItem(SERVE_HINT_KEY) ?? '').split(',')) {
        if ((SERVE_HINT_STEPS as readonly string[]).includes(s)) done.add(s as ServeHintStep);
      }
    } catch {
      // Storage blocked: the hints still run for this page.
    }
  }

  function hide(): void {
    shown = null;
    el.hidden = true;
  }

  // #184: a long label (English at Lớn, with the walkout count) anchored near
  // the edge ran past the screen. The centre stays HINT_EDGE inside each side.
  // The width is read again only when the label or the text size changes.
  let widthKey = '';
  let width = 0;
  const clampX = (x: number): number => {
    const key = `${el.textContent}|${document.documentElement.dataset.textSize ?? ''}`;
    if (key !== widthKey) {
      widthKey = key;
      width = el.offsetWidth;
    }
    const room = el.parentElement?.clientWidth ?? 0;
    if (!room || !width) return x;
    const half = width / 2 + HINT_EDGE;
    return half * 2 >= room ? room / 2 : Math.min(Math.max(x, half), room - half);
  };
  return {
    el,
    get step() {
      return shown;
    },
    walkoutEl,
    start(state) {
      readDone();
      walkouts = 0;
      reminder = 'idle';
      walkoutEl.hidden = true;
      active = state.day === 1 && done.size < SERVE_HINT_STEPS.length;
      keyboard = false;
      listen(active);
      hide();
    },
    stop() {
      active = false;
      listen(false);
      walkouts = 0;
      walkoutEl.hidden = true;
      hide();
    },
    onCommand(cmd) {
      if (cmd.type === 'take_order' && reminder === 'shown') {
        reminder = 'spent';
        hide();
      }
      const step = STEP_FOR_COMMAND[cmd.type];
      if (!active || !step || done.has(step)) return;
      done.add(step);
      try {
        storage.setItem(SERVE_HINT_KEY, SERVE_HINT_STEPS.filter((s) => done.has(s)).join(','));
      } catch {
        // Not remembered past this page.
      }
      if (done.size === SERVE_HINT_STEPS.length) {
        active = false;
        listen(false);
      }
      if (shown === step) hide();
    },
    onWalkout(state) {
      if (state.day !== 1) return true;
      walkouts += 1;
      if (walkouts === 1) return true;
      walkoutEl.textContent = t('hud.serveHint.walkouts', { n: walkouts });
      return false;
    },
    relabel() {
      // The next update writes the label again, in the new language (#134).
      if (shown !== null) text.textContent = SERVE_HINT_TEXT[shown];
      if (walkouts >= 2) walkoutEl.textContent = t('hud.serveHint.walkouts', { n: walkouts });
    },
    update(state, covered) {
      const counted = walkouts >= 2 && !!state && !covered && state.day === 1;
      walkoutEl.hidden = !counted;
      if (!state || covered || !serveHintsApply(state)) return hide();
      let step = active ? SERVE_HINT_STEPS.find((s) => !done.has(s)) : undefined;
      let target = step ? serveHintTarget(state, step) : null;
      if (!target && done.has('order') && reminder !== 'spent') {
        // UX-510: the lessons are over (or wait for a target) and someone has been in line too long.
        const waiting = state.customers.find((c) => c.state === 'queueing' && c.maxPatience - c.patience >= LONG_QUEUE_MINUTES);
        if (waiting) {
          if (reminder === 'idle') listen(true);
          reminder = 'shown';
          step = 'order';
          target = { kind: 'customer', id: waiting.id };
        }
      }
      if (!step || !target) return hide();
      if (shown !== step) text.textContent = SERVE_HINT_TEXT[step];
      // Added to the label when the last input was a key (#87).
      const key = keyboard ? ` · ${t('hud.serveHint.key', { key: SERVE_NEXT_KEY_LABEL })}` : '';
      if (keyText.textContent !== key) keyText.textContent = key;
      // The count rides on the label (#160): its own box steps out.
      const walked = counted ? ` · ${t('hud.serveHint.walkedOut', { n: walkouts })}` : '';
      if (walkText.textContent !== walked) walkText.textContent = walked;
      walkText.hidden = !walked;
      walkoutEl.hidden = true;
      shown = step;
      el.setAttribute('data-step', step);
      // Without a 3D view (or the target off screen) it waits mid-screen.
      const at = locate?.(target) ?? null;
      el.classList.toggle('is-anchored', at !== null);
      // Never under the phone's one-line notice band (#162, --hint-floor in ui.css; 0 elsewhere).
      el.style.top = at ? `min(${Math.round(at.y)}px, calc(100% - var(--hint-floor, 0px)))` : '';
      el.hidden = false;
      el.style.left = at ? `${Math.round(clampX(at.x))}px` : '';
    },
  };
}
