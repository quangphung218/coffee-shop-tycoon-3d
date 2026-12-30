import { showBusy } from '../core/busy';
import type { Refusal } from '../core/deliveryLine';
import { h, setChildren, uid } from '../core/dom';
import { t } from '../core/i18n';
import { icon } from '../core/icons';
import { screenLayer, type Screen } from '../core/screens';

/**
 * The card comes up where the finger just pressed "Sang ngày mới": presses in this
 * long are the rest of that one (a double tap), and must not accept anything, ms.
 */
export const CARD_GUARD_MS = 400;

export interface DeliveryActions {
  /** Saves and moves to the newer build; resolves to why not, or to null once the page is about to reload. */
  take(): Promise<Refusal | null>;
  /** "Để mai", also Esc: the next day starts in this build. */
  later(): void;
  /** Height of the card in px whenever it changes: the street makes room for it. */
  onHeight?(px: number): void;
}

export interface DeliveryNews {
  /** Player notes of the versions to come, at most NOTES_SHOWN. */
  lines: readonly string[];
  /** The newer build had no room for a cache of its own (#235). */
  full: boolean;
}

export interface DeliveryScreen extends Screen {
  /** Brings the card up; null: not yet, only the street shows. */
  offer(news: DeliveryNews | null): void;
}

/** The night between two days when a newer build waits (#265): the street with a box at the door, and this paper card. */
export function createDelivery(actions: DeliveryActions): DeliveryScreen {
  const titleId = uid('delivery-t');
  const title = h('h2', { class: 'menu-title', id: titleId });
  const notes = h('ul', { class: 'delivery-notes' });
  const line = h('p', { class: 'delivery-line' });
  const main = h('button', { class: 'btn btn-primary btn-lg btn-block', attrs: { type: 'button', 'data-action': 'update' } });
  const later = h('button', { class: 'btn btn-ghost btn-block delivery-later', attrs: { type: 'button', 'data-action': 'update-later' } }, t('screens.update.later'));
  const card = h('div', { class: 'card w-delivery' }, title, notes, line, main, later);
  const el = screenLayer(card, { variant: 'menu', modal: true, label: t('screens.update.ready') });
  el.setAttribute('aria-labelledby', titleId);
  el.removeAttribute('aria-label');

  let guard: ReturnType<typeof setTimeout> | null = null;
  let busy = false;

  function show(state: { title: string; lines?: readonly string[]; note?: { text: string; alert: boolean }; button: string | null }): void {
    title.textContent = state.title;
    setChildren(notes, ...(state.lines ?? []).map((text) => h('li', { text })));
    notes.hidden = !state.lines;
    setChildren(line, ...(state.note ? [icon('i-warning', { size: 16 }), h('span', { text: state.note.text })] : []));
    line.hidden = !state.note;
    if (state.note?.alert) line.setAttribute('role', 'alert');
    else line.removeAttribute('role');
    main.textContent = state.button ?? '';
    main.hidden = state.button === null;
    later.classList.toggle('is-alone', main.hidden);
  }

  function takeIt(): void {
    if (busy || guard !== null) return;
    busy = true;
    const free = showBusy(main, t('screens.update.reloading'));
    later.disabled = true;
    void actions.take().then((no) => {
      if (!no) return;
      busy = false;
      free();
      later.disabled = false;
      if (no.kind === 'save') show({ title: t('screens.update.notSaved'), note: { text: no.text, alert: true }, button: t('screens.update.retry') });
      else if (no.kind === 'late') show({ title: no.text, button: null });
      if (!el.hidden) (main.hidden ? later : main).focus();
    });
  }
  function goOn(): void {
    if (!busy && guard === null) actions.later();
  }
  main.addEventListener('click', takeIt);
  later.addEventListener('click', goOn);
  // Enter still held from "Sang ngày mới" would press the button that takes the focus.
  card.addEventListener('keydown', (e) => {
    if (e.repeat && e.key === 'Enter') e.preventDefault();
  });

  // Not getBoundingClientRect: the card may still be on its way up.
  const measure = (): void => {
    if (card.offsetHeight > 0) actions.onHeight?.(card.offsetHeight);
  };
  if (typeof ResizeObserver === 'function') new ResizeObserver(measure).observe(card);

  return {
    el,
    offer(news) {
      if (guard !== null) clearTimeout(guard);
      guard = null;
      card.hidden = news === null;
      if (!news) return;
      show({
        title: t('screens.update.ready'),
        lines: news.lines.length > 0 ? news.lines : [t('screens.update.noNotes')],
        note: news.full ? { text: t('screens.update.full'), alert: false } : undefined,
        button: t('screens.update.take'),
      });
      guard = setTimeout(() => (guard = null), CARD_GUARD_MS);
      if (!el.hidden) main.focus();
    },
    initialFocus: () => (card.hidden ? null : main.hidden ? later : main),
    onEscape: () => {
      if (!card.hidden) goOn();
      return true;
    },
  };
}
