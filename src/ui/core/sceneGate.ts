import { formatMessage } from '../../i18n/format';
import type { MessageKey } from '../../i18n/vi';
import { h } from './dom';
import { t } from './i18n';
import { icon, type IconId } from './icons';
import {
  componentsStatus,
  weightedProgress,
  type LoadComponent,
  type LoadComponentId,
  type LoadComponentStatus,
} from './loadProgress';

export type SceneStatus = 'loading' | 'ready' | 'error';

export interface SceneLoadState {
  status: SceneStatus;
  /** 0–1; with components, their weighted average (src/ui/core/loadProgress.ts). */
  progress: number;
  /** Still loading after a long wait: say the network is slow. */
  slow: boolean;
  /** What went wrong, shown when status is 'error'. */
  message?: string;
  /**
   * What is being loaded; a failed one gets a row on the status line. When not empty,
   * status and progress follow from it: ready only once every one is done,
   * error as soon as one failed.
   */
  components: LoadComponent[];
}

const READY: SceneLoadState = { status: 'ready', progress: 1, slow: false, components: [] };

/** Status icon of a component row (no emoji). */
const STATUS_ICON: Record<LoadComponentStatus, IconId> = {
  waiting: 'i-dot-empty',
  loading: 'i-busy',
  done: 'i-check',
  error: 'i-error',
};

const STATUS_TEXT: Record<LoadComponentStatus, MessageKey> = {
  waiting: 'screens.load.waiting',
  loading: 'screens.load.loading',
  done: 'screens.load.done',
  error: 'screens.load.error',
};

/** The status line's messages in Vietnamese, for tests; the line itself calls t(). */
export const SCENE_SLOW_TEXT = formatMessage('vi', 'screens.load.slow');
export const SCENE_ERROR_TEXT = formatMessage('vi', 'screens.load.sceneError');

/** Whole percent shown for `progress`; 100 only once ready, so a finished download never reads as done. */
export function progressPercent(state: SceneLoadInit): number {
  if (state.status === 'ready') return 100;
  return Math.min(99, Math.max(0, Math.floor(state.progress * 100)));
}

/** A whole state, or one without components (no list: status and progress are set directly). */
export type SceneLoadInit = Omit<SceneLoadState, 'components'> & { components?: LoadComponent[] };

/**
 * Whether the 3D scene is ready to play in. Buttons that enter the shop
 * (bind, enter) take a tap at any time: one before the scene is ready waits
 * for it (#263). Status lines (statusLine) show the slow-network note and one
 * row with "Thử lại" per component that failed. Starts ready, so a shell
 * without a loader (tests) is not gated.
 */
export class SceneGate {
  private s: SceneLoadState;
  private readonly buttons = new Set<HTMLButtonElement>();
  private readonly views = new Set<(s: SceneLoadState) => void>();
  /** The tap on a play button that waits for the scene. */
  private waiting: { btn: HTMLButtonElement; run: () => void } | null = null;
  /** Called by "Thử lại": with the failed component's id, or none from the line without components. */
  onRetry: ((id?: LoadComponentId) => void) | null = null;

  constructor(initial: SceneLoadInit = READY) {
    this.s = derive({ ...initial, components: copyComponents(initial.components ?? []) });
  }

  get state(): SceneLoadState {
    return { ...this.s, components: copyComponents(this.s.components) };
  }

  get ready(): boolean {
    return this.s.status === 'ready';
  }

  set(next: Partial<SceneLoadState>): void {
    const s = derive({ ...this.s, ...next, components: copyComponents(next.components ?? this.s.components) });
    if (s.status !== 'error') delete s.message;
    this.s = s;
    // Apart from this call, so an error of the game is not taken for one of the scene's loading.
    // A tap that waited: gone after a failure, run once when ready, if its button is still there to see.
    const tap = this.waiting;
    if (s.status !== 'loading') this.waiting = null;
    this.render();
    if (tap && s.status === 'ready' && tap.btn.isConnected && !tap.btn.closest('[hidden]')) queueMicrotask(tap.run);
  }

  /** Updates one component; status and overall progress follow. */
  setComponent(id: LoadComponentId, next: Partial<Pick<LoadComponent, 'status' | 'progress'>>): void {
    this.set({ components: this.s.components.map((c) => (c.id === id ? { ...c, ...next } : c)) });
  }

  /** Calls `fn` with the state now and after each change. */
  watch(fn: (s: SceneLoadState) => void): void {
    this.views.add(fn);
    fn(this.s);
  }

  /**
   * Shows the gate on a button that enters the shop. Its click handler goes
   * through enter(). `compact`: a button too small for "Đang mở cửa…" shows a
   * busy icon and only reads the text out.
   */
  bind(btn: HTMLButtonElement, compact = false): void {
    if (compact) btn.dataset.compact = '';
    this.buttons.add(btn);
    applyButton(btn, this.s, false);
  }

  /**
   * A tap on the bound button `btn`: `run` at once when the scene is ready. While it
   * loads the tap waits, the button says "Đang mở cửa…", and `run` is called
   * once when the scene is ready; a second tap, on it or on another button,
   * takes the place of the first. Nothing happens after a failure.
   */
  enter(btn: HTMLButtonElement, run: () => void): void {
    if (this.s.status === 'ready') return run();
    if (this.s.status === 'error') return;
    this.waiting = { btn, run };
    this.render();
  }

  /** A tap waits for the scene. */
  get held(): boolean {
    return this.waiting !== null;
  }

  /** Forgets the tap that waits: the player went to another screen. */
  cancel(): void {
    if (!this.waiting) return;
    this.waiting = null;
    this.render();
  }

  private render(): void {
    for (const btn of this.buttons) {
      // Screens rebuild some buttons (load slots); drop the ones no longer on the page.
      if (btn.isConnected) applyButton(btn, this.s, this.waiting?.btn === btn);
      else this.buttons.delete(btn);
    }
    for (const view of this.views) view(this.s);
  }

  /**
   * What the player must know while the scene loads: that the network is slow,
   * or what failed, with one row per failed component (status icon, label,
   * "Thử lại"); hidden otherwise. The progress is on the bulbs only (bulbs.ts).
   * A tap that waits is read out here, as the button shows it.
   */
  statusLine(): HTMLElement {
    const msg = h('span', { class: 'scene-load-msg', attrs: { role: 'status', 'data-text': t('screens.load.slow') } });
    const said = h('span', { class: 'sr-only', attrs: { role: 'status' } });
    const list = h('ul', { class: 'scene-load-list', attrs: { 'aria-label': t('screens.load.list') } });
    // Without components (a bare error) the line keeps one Thử lại of its own.
    const retry = h('button', { class: 'btn btn-secondary', attrs: { type: 'button' }, on: { click: () => this.onRetry?.() } }, icon('i-retry'), t('screens.common.retry'));
    const line = h('div', { class: 'scene-load' }, msg, list, retry);
    const rows = new Map<LoadComponentId, (c: LoadComponent) => void>();
    this.watch((s) => {
      const failed = s.status === 'error';
      line.hidden = !failed && !(s.slow && s.status === 'loading');
      line.classList.toggle('is-failed', failed);
      line.classList.toggle('is-slow', s.slow && !failed);
      const text = line.hidden ? '' : failed ? (s.message ?? t('screens.load.sceneError')) : t('screens.load.slow');
      if (msg.textContent !== text) msg.textContent = text;
      const waits = this.waiting ? t('screens.load.entering') : '';
      if (said.textContent !== waits) said.textContent = waits;
      if (s.components.map((c) => c.id).join() !== [...rows.keys()].join()) {
        rows.clear();
        list.replaceChildren(...s.components.map((c) => this.componentRow(c, rows)));
      }
      for (const c of s.components) rows.get(c.id)?.(c);
      list.hidden = !s.components.some((c) => c.status === 'error');
      retry.hidden = !failed || s.components.length > 0;
    });
    return h('div', { class: 'scene-status' }, line, said);
  }

  /** One `<li>` of the list; registers its update in `rows`. */
  private componentRow(c: LoadComponent, rows: Map<LoadComponentId, (c: LoadComponent) => void>): HTMLElement {
    const mark = h('span', { class: 'scene-load-mark' });
    const state = h('span', { class: 'sr-only' });
    const retry = h(
      'button',
      { class: 'btn btn-secondary scene-load-retry', attrs: { type: 'button' }, on: { click: () => this.onRetry?.(c.id) } },
      icon('i-retry', { size: 16 }),
      t('screens.common.retry'),
    );
    const row = h('li', { class: 'scene-load-item', attrs: { 'data-component': c.id } }, mark, h('span', { class: 'scene-load-label' }, t(c.label)), state, retry);
    let shown: LoadComponentStatus | null = null;
    rows.set(c.id, (next) => {
      if (shown !== next.status) {
        shown = next.status;
        row.dataset.status = next.status;
        mark.replaceChildren(icon(STATUS_ICON[next.status], { size: 16 }));
        state.textContent = `: ${t(STATUS_TEXT[next.status])}`;
        // Only a failed component gets a row (#179): its name and Thử lại.
        row.hidden = next.status !== 'error';
        retry.hidden = row.hidden;
      }
    });
    return row;
  }
}

function copyComponents(list: readonly LoadComponent[]): LoadComponent[] {
  return list.map((c) => ({ ...c }));
}

/** Clamps progress; with components, status and progress come from them. */
function derive(s: SceneLoadState): SceneLoadState {
  if (s.components.length > 0) {
    s.status = componentsStatus(s.components);
    s.progress = weightedProgress(s.components);
  }
  s.progress = Math.min(1, Math.max(0, s.progress));
  return s;
}

/**
 * A button of the gate. Loading: as when ready, or "Đang mở cửa…" over its own
 * texts once tapped, at the same size. Failed: locked, with "Chưa tải được".
 */
function applyButton(btn: HTMLButtonElement, s: SceneLoadState, waits: boolean): void {
  const failed = s.status === 'error';
  btn.classList.toggle('is-entering', waits);
  btn.classList.toggle('is-failed', failed);
  if (waits) btn.setAttribute('aria-busy', 'true');
  else btn.removeAttribute('aria-busy');
  let note = btn.querySelector<HTMLElement>(':scope > .btn-prep');
  if (!waits && !failed) {
    note?.remove();
    btn.removeAttribute('aria-disabled');
    return;
  }
  if (failed) btn.setAttribute('aria-disabled', 'true');
  else btn.removeAttribute('aria-disabled');
  if (!note) {
    note = h('span', { class: 'btn-prep' });
    btn.append(note);
  }
  const text = t(failed ? 'screens.load.notLoaded' : 'screens.load.entering');
  if (note.textContent === text) return;
  if (btn.dataset.compact !== undefined) note.replaceChildren(icon(failed ? 'i-error' : 'i-busy'), h('span', { class: 'sr-only', text }));
  else note.textContent = text;
}
