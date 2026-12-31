import type { NotifyLevel } from '../../sim/types';
import { h } from './dom';
import { t } from './i18n';
import { icon, type IconId } from './icons';

/** design/tokens.json duration.toast-visible. */
export const TOAST_VISIBLE_MS = 4000;
export const MAX_TOASTS = 3;
/**
 * #162: on a phone held upright a toast is one 40 px line over the dock's
 * rail (ui.css), and only one shows at a time, so the stack never climbs
 * into the shop or the serve hint.
 */
export const ONE_LINE_MEDIA = '(max-width: 640px) and (min-height: 501px)';
/** Most toasts a phone held upright keeps waiting behind the one it shows. */
export const MAX_WAITING = 5;

const ICONS: Record<NotifyLevel, IconId> = { info: 'i-info', success: 'i-ok', warning: 'i-warning', error: 'i-error' };

export interface ToastInput {
  level: NotifyLevel;
  title: string;
  text?: string;
  /** Replaces the level's icon (e.g. the angry face, an ingredient). */
  icon?: IconId;
  /** Draws the picture in place of an icon (an object a guest gave, #257). */
  art?: () => Element;
  /** Toasts with the same key merge into one with a "×n" counter, or by `merge` when given. */
  key?: string;
  /** Spend toast: a live toast with the same key adds the amount and the label instead of "×n". Overrides title and text. */
  merge?: MergeSpend;
  /** A live toast with the same key takes this title and text in place, without "×n". */
  replace?: boolean;
  /** One button in the toast ("Chuyển 2x"): runs `run`, then closes the toast. */
  action?: ToastAction;
  /** Answers what the player just did (a pasted link): shows at once, also while the others are held. */
  now?: boolean;
  /** Hides after this many ms, at any level (an error too); default TOAST_VISIBLE_MS for info and success only. */
  visibleMs?: number;
}

export interface ToastAction {
  label: string;
  /** The button's data-action; default "toast-action". */
  name?: string;
  run(): void;
}

export interface MergeSpend {
  /** "Đã nhập" — the title is the verb and the names. */
  verb: string;
  label: string;
  amount: number;
  moneyLeft: number;
}

/** Names shown in a merged title before "và N mặt hàng khác". */
export const MERGE_NAMES = 3;

interface Merged {
  verb: string;
  labels: string[];
  amount: number;
  moneyLeft: number;
}

interface Live {
  input: ToastInput;
  el: HTMLElement;
  title: HTMLElement;
  text: HTMLElement | null;
  key: string;
  base: string;
  count: number;
  merged: Merged | null;
  timer: ReturnType<typeof setTimeout> | null;
  hold: boolean;
  /** #162: the detail is shown under the title on the phone's one line (tap or ⌄). */
  open: boolean;
  more: HTMLButtonElement;
  level: NotifyLevel;
  visibleMs?: number;
}

const keyOf = (input: ToastInput): string => input.key ?? `${input.level}:${input.title}:${input.text ?? ''}`;

/** What `t` says now, to show again later. */
const asShown = (t: Live): ToastInput => (t.merged ? { ...t.input, merge: undefined, title: t.title.textContent ?? t.base, text: t.text?.textContent ?? undefined } : t.input);

/** "Đã nhập Cam, Bột bánh" and "−819.375đ · Còn 19.062.724đ". */
function mergedLines(m: Merged): { title: string; text: string } {
  const shown = m.labels.slice(0, MERGE_NAMES).join(', ');
  const rest = m.labels.length - MERGE_NAMES;
  return {
    title: rest > 0 ? t('screens.toast.mergedMore', { verb: m.verb, names: shown, n: rest }) : `${m.verb} ${shown}`,
    text: t('screens.toast.spent', { amount: -m.amount, left: m.moneyLeft }),
  };
}

/**
 * Toast stack in the bottom-left corner, above the dock; toasts never take
 * focus, so they cannot move it off what the player is doing. Info and success hide after 4 s
 * (the countdown stops while hovered or focused); warning and error stay
 * until closed. At most 3 are shown; the oldest goes first. While the day is
 * over (`hold`) they wait and come up with the next morning, except one that
 * answers the player (`now`).
 */
export class Toasts {
  readonly el: HTMLElement;
  private readonly live: Live[] = [];
  /** Toasts of the time since `hold` was set, oldest first; null when they show at once. */
  private held: ToastInput[] | null = null;
  /**
   * A toast with a button ("Đặt lại lương Cao", "Xem ứng viên") that a newer
   * one pushes out waits here and comes back, newest first, when there is
   * room, on every screen (#239). On a phone held upright, where one line
   * shows at a time (#162), a warning or an error waits too. Others are dropped.
   */
  private readonly waiting: ToastInput[] = [];
  private readonly oneLine = typeof matchMedia === 'function' ? matchMedia(ONE_LINE_MEDIA) : null;

  constructor() {
    this.el = h('div', { class: 'toasts', attrs: { 'aria-live': 'polite' } });
    // Turning the phone upright drops the older toasts at once.
    this.oneLine?.addEventListener?.('change', () => this.trim());
    // #178: --toasts-h on the host is the stack's height (0px when empty), so
    // ui.css can keep a phone panel's last row scrollable above the toast.
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(() => {
        this.el.parentElement?.style.setProperty('--toasts-h', `${Math.ceil(this.el.getBoundingClientRect().height)}px`);
      }).observe(this.el);
    }
  }

  /** Toasts shown at once now: the limit, or one on a phone held upright. */
  private get cap(): number {
    return this.oneLine?.matches ? 1 : MAX_TOASTS;
  }

  private trim(): void {
    while (this.live.length > this.cap) this.evict(this.live[0]!);
  }

  /** Makes room for a newer toast: one the player must act on waits (see `waiting`). */
  private evict(t: Live): void {
    // A button (such as "Đặt lại lương Cao") always waits; a warning or an error waits unless it closes by itself.
    if (t.input.action || (this.oneLine?.matches && t.input.visibleMs === undefined && (t.level === 'warning' || t.level === 'error'))) {
      this.waiting.push(asShown(t));
      if (this.waiting.length > MAX_WAITING) this.waiting.shift();
    }
    this.close(t, false);
  }

  get count(): number {
    return this.live.length;
  }

  /** While true every toast but a `now` one, the ones on the screen too, waits; then they come up, the oldest first (QA-004). */
  get hold(): boolean {
    return this.held !== null;
  }

  set hold(on: boolean) {
    if (on === this.hold) return;
    if (on) {
      const off = this.live.filter((t) => !t.input.now);
      this.held = off.map(asShown);
      for (const t of off) this.close(t, false);
      return;
    }
    const held = this.held ?? [];
    this.held = null;
    // What does not fit comes up as the ones before it close: `waiting` gives its last first.
    this.waiting.push(...held.reverse());
    while (this.waiting.length > 0 && this.live.length < this.cap) this.show(this.waiting.pop()!);
  }

  show(input: ToastInput): void {
    const key = keyOf(input);
    // A newer toast of a waiting key takes its place.
    const at = this.waiting.findIndex((w) => keyOf(w) === key);
    if (at >= 0) this.waiting.splice(at, 1);
    if (this.held && !input.now) {
      const same = this.held.findIndex((w) => keyOf(w) === key);
      if (same >= 0) this.held.splice(same, 1);
      this.held.push(input);
      return;
    }
    const same = this.live.find((t) => t.key === key);
    if (same) {
      if (same.merged && input.merge) {
        const m = same.merged;
        m.amount += input.merge.amount;
        m.moneyLeft = input.merge.moneyLeft;
        if (!m.labels.includes(input.merge.label)) m.labels.push(input.merge.label);
        const lines = mergedLines(m);
        same.title.textContent = lines.title;
        if (same.text) same.text.textContent = lines.text;
      } else if (input.replace) {
        same.base = input.title;
        same.count = 1;
        same.title.textContent = input.title;
        if (input.text && !same.text) {
          same.text = h('p', { class: 'toast-text' });
          same.title.after(same.text);
        }
        if (same.text) {
          same.text.textContent = input.text ?? '';
          same.text.hidden = !input.text;
        }
        same.more.hidden = !input.text;
        if (!input.text) this.setOpen(same, false);
      } else {
        same.count += 1;
        same.title.textContent = `${same.base} ×${same.count}`;
      }
      this.arm(same);
      return;
    }
    while (this.live.length >= this.cap) this.evict(this.live[0]!);

    const merged: Merged | null = input.merge
      ? { verb: input.merge.verb, labels: [input.merge.label], amount: input.merge.amount, moneyLeft: input.merge.moneyLeft }
      : null;
    const lines = merged ? mergedLines(merged) : { title: input.title, text: input.text };
    const title = h('p', { class: 'toast-title', text: lines.title });
    const text = lines.text ? h('p', { class: 'toast-text', text: lines.text }) : null;
    const close = h('button', { class: 'icon-btn toast-close', attrs: { type: 'button', 'aria-label': t('screens.toast.closeLabel') } }, icon('i-close', { size: 16 }), t('screens.common.close'));
    // #162: on a phone held upright the line shows the title only; ⌄ (or a tap on the line) shows the detail.
    const more = h(
      'button',
      { class: 'icon-btn toast-more', attrs: { type: 'button', 'aria-expanded': 'false', 'aria-label': t('screens.toast.moreLabel') } },
      icon('i-chevron-down', { size: 16 }),
    ) as HTMLButtonElement;
    more.hidden = !text;
    const action = input.action
      ? h('button', { class: 'btn btn-secondary toast-action', attrs: { type: 'button', 'data-action': input.action.name ?? 'toast-action' }, text: input.action.label })
      : null;
    const body = h('div', { class: 'toast-body' }, title, text, action);
    const el = h(
      'div',
      { class: `toast toast-${input.level}`, attrs: { role: input.level === 'error' ? 'alert' : 'status' } },
      h('span', { class: 'toast-icon' }, input.art?.() ?? icon(input.icon ?? ICONS[input.level])),
      body,
      more,
      close,
    );
    const toast: Live = { input, el, title, text, key, base: lines.title, count: 1, merged, timer: null, hold: false, open: false, more, level: input.level, visibleMs: input.visibleMs };
    close.addEventListener('click', () => this.close(toast));
    more.addEventListener('click', () => this.setOpen(toast, !toast.open));
    body.addEventListener('click', (e) => {
      if (!this.oneLine?.matches || more.hidden || (e.target as Element).closest('button')) return;
      this.setOpen(toast, !toast.open);
    });
    action?.addEventListener('click', () => {
      input.action!.run();
      this.close(toast);
    });
    const hold = (on: boolean) => () => {
      toast.hold = on;
      this.arm(toast);
    };
    el.addEventListener('pointerenter', hold(true));
    el.addEventListener('pointerleave', hold(false));
    el.addEventListener('focusin', hold(true));
    el.addEventListener('focusout', hold(false));
    this.live.push(toast);
    this.el.append(el);
    // An error says how to fix it ("Về màn hình chính, xoá bớt bản trong Quán khác"): its detail shows at once.
    if (this.oneLine?.matches && input.level === 'error' && text) this.setOpen(toast, true);
    this.arm(toast);
  }

  /** Shows or hides the detail line of `t`; an open one does not close by itself. */
  private setOpen(t: Live, on: boolean): void {
    t.open = on;
    t.el.classList.toggle('is-open', on);
    t.more.setAttribute('aria-expanded', String(on));
    this.arm(t);
  }

  /** A toast with this key is on the screen now (not one that waits). */
  shows(key: string): boolean {
    return this.live.some((t) => t.key === key);
  }

  clear(): void {
    this.waiting.length = 0;
    if (this.held) this.held.length = 0;
    for (const t of [...this.live]) this.close(t, false);
  }

  /** Closes the live toast with this key, if any. */
  dismiss(key: string): void {
    for (const list of [this.waiting, this.held ?? []]) for (let i = list.length - 1; i >= 0; i--) if (keyOf(list[i]!) === key) list.splice(i, 1);
    const t = this.live.find((x) => x.key === key);
    if (t) this.close(t);
  }

  private arm(t: Live): void {
    if (t.timer) clearTimeout(t.timer);
    t.timer = null;
    if (t.hold || t.open || (t.visibleMs === undefined && (t.level === 'warning' || t.level === 'error'))) return;
    t.timer = setTimeout(() => this.close(t), t.visibleMs ?? TOAST_VISIBLE_MS);
  }

  /** Removes `t`; `next` brings back the newest waiting toast when the line is free. */
  private close(t: Live, next = true): void {
    if (t.timer) clearTimeout(t.timer);
    const i = this.live.indexOf(t);
    if (i >= 0) this.live.splice(i, 1);
    t.el.remove();
    if (next && !this.held && this.waiting.length > 0 && this.live.length < this.cap) this.show(this.waiting.pop()!);
  }
}
