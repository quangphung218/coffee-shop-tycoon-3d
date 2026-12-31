import { staffOnFloor } from '../../sim/dayEvents';
import { isClaimed } from '../../sim/orders';
import { ROLE_JOBS } from '../../sim/staff';
import type { Command, GameState, Staff, StaffTaskKind } from '../../sim/types';
import type { StorageLike } from '../../save/storage';
import { h } from '../core/dom';
import { t } from '../core/i18n';
import { keyHint, tapWords } from '../core/keyHint';
import { SERVE_NEXT_KEY_LABEL } from './serveNext';

/**
 * First-minute serving hints (E-15, E-20): on day 1, staff or not (UX-501), a text
 * label over what to tap next, one step at a time: the first customer in
 * line, the coffee machine, the customer whose drink is ready, then a table
 * with money on it and a dirty table. Each step is done after its first
 * accepted tap and remembered per browser (not in the save), so a reload on
 * day 1 picks up at the next step, and day 2 and the next run show none.
 * With staff who serve, the label shows a step that is left for the player,
 * not the next one in the list (#238, nextServeLesson).
 * Plain HTML over the canvas: no draw call, no modal, taps go through.
 *
 * When the player's last input was a key, the label adds the F key that
 * does the same job (serveNext.ts, #87).
 *
 * Also folds day-1 walkouts: the first "Khách bỏ đi" is a toast, the rest
 * only count up in a small label that says what to do (UX-510). Once the
 * order step is done, a customer left in line for LONG_QUEUE_MINUTES brings
 * the "Bấm để nhận order" label back, once per run, until the next order.
 */

export type ServeHintStep = 'order' | 'brew' | 'serve' | 'collect' | 'clean';
export const SERVE_HINT_STEPS: readonly ServeHintStep[] = ['order', 'brew', 'serve', 'collect', 'clean'];
const MAIN_STEPS: readonly ServeHintStep[] = ['order', 'brew', 'serve', 'collect'];
/** Each step's label, read from the catalogue in the current locale (#134). */
export const SERVE_HINT_TEXT: Readonly<Record<ServeHintStep, string>> = {
  get order() {
    return t('hud.serveHint.order', tapWords());
  },
  get brew() {
    return t('hud.serveHint.brew', tapWords());
  },
  get serve() {
    return t('hud.serveHint.serve', tapWords());
  },
  get collect() {
    return t('hud.serveHint.collect', tapWords());
  },
  get clean() {
    return t('hud.serveHint.clean', tapWords());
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

/** The sim's job behind each step. */
const JOB_OF_STEP: Readonly<Record<ServeHintStep, StaffTaskKind>> = { order: 'take_order', brew: 'brew', serve: 'serve', collect: 'collect', clean: 'clean' };

/** Where the hint of `step` points now, or null when there is nothing to tap for it yet. Jobs a staff member is on are not the player's. */
export function serveHintTarget(state: GameState, step: ServeHintStep): ServeHintTarget | null {
  const free = (id: number): boolean => !isClaimed(state, JOB_OF_STEP[step], id, null);
  if (step === 'order') {
    const first = state.customers.find((c) => c.state === 'queueing' && free(c.id));
    return first ? { kind: 'customer', id: first.id } : null;
  }
  if (step === 'brew') return state.orders.some((o) => o.status === 'pending' && free(o.id)) ? { kind: 'machine' } : null;
  if (step === 'collect' || step === 'clean') {
    // A tap on a table with money collects first (picking.ts), so "dọn" waits for a table without any.
    const table = state.tables.find((t) => (step === 'collect' ? t.cash > 0 : t.trash > 0 && t.cash <= 0) && free(t.id));
    return table ? { kind: 'table', id: table.id } : null;
  }
  const ready = state.orders.find((o) => o.status === 'ready' && free(o.id) && state.customers.some((c) => c.id === o.customerId && c.state === 'waiting'));
  return ready ? { kind: 'customer', id: ready.customerId } : null;
}

/**
 * Staff who do `step` as soon as they are free. A barista carries a drink only
 * after BARISTA_CARRY_WAIT, so "Chạm để mang ra" stays the player's (staff.ts).
 */
function staffDoing(floor: readonly Staff[], step: ServeHintStep): Staff[] {
  return floor.filter((m) => ROLE_JOBS[m.role].includes(JOB_OF_STEP[step]) && !(step === 'serve' && m.role === 'barista'));
}

/**
 * The lesson to show now and what it points at, or null while there is none.
 *
 * Nobody on the floor serves: the first step not done, and it waits for its
 * target, so the 5 lessons keep their order. With staff who serve, waiting for
 * one step could take hours (#238): the first step not done with a job left for
 * the player shows. Steps the staff do come after the others, and only while
 * all who do them are busy: a free one takes the job within the minute.
 */
export function nextServeLesson(state: GameState, done: ReadonlySet<ServeHintStep>): { step: ServeHintStep; target: ServeHintTarget } | null {
  const left = SERVE_HINT_STEPS.filter((s) => !done.has(s));
  const floor = staffOnFloor(state);
  const helped = (step: ServeHintStep): boolean => staffDoing(floor, step).length > 0;
  const open = SERVE_HINT_STEPS.some(helped)
    ? [...left.filter((s) => !helped(s)), ...left.filter((s) => helped(s) && staffDoing(floor, s).every((m) => m.task !== null))]
    : left.slice(0, 1);
  for (const step of open) {
    const target = serveHintTarget(state, step);
    if (target) return { step, target };
  }
  return null;
}

/** The hints apply to this state: day 1, doors open. Hiring someone does not end them (UX-501). */
export function serveHintsApply(state: GameState): boolean {
  return state.day === 1 && (state.phase === 'opening' || state.phase === 'peak' || state.phase === 'closing');
}

export interface ServeHints {
  readonly el: HTMLElement;
  /** Shown step, or null. */
  readonly step: ServeHintStep | null;
  /** The four main jobs (order, brew, serve, collect) are learned; "clean" may still be open (#239). */
  readonly mainStepsDone: boolean;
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
  // The width is read again only when the label, the text size or
  // the font (a class of <html>, as in guestTags.ts) changes.
  let widthKey = '';
  let width = 0;
  const clampX = (x: number): number => {
    const key = `${el.textContent}|${document.documentElement.dataset.textSize ?? ''}|${document.documentElement.className}`;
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
    get mainStepsDone() {
      return MAIN_STEPS.every((s) => done.has(s));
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
      walkoutEl.textContent = t('hud.serveHint.walkouts', { n: walkouts, ...tapWords() });
      return false;
    },
    relabel() {
      // The next update writes the label again, in the new language (#134).
      if (shown !== null) text.textContent = SERVE_HINT_TEXT[shown];
      if (walkouts >= 2) walkoutEl.textContent = t('hud.serveHint.walkouts', { n: walkouts, ...tapWords() });
    },
    update(state, covered) {
      const counted = walkouts >= 2 && !!state && !covered && state.day === 1;
      walkoutEl.hidden = !counted;
      if (!state || covered || !serveHintsApply(state)) return hide();
      const lesson = active ? nextServeLesson(state, done) : null;
      let step = lesson?.step;
      let target = lesson?.target ?? null;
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
