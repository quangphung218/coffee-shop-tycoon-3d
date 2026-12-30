import { showBusy } from './busy';
import { h } from './dom';
import { t } from './i18n';
import { icon } from './icons';

/** Why "Nhận hàng" did not reload the page (#265). `left`: the player went on to another screen meanwhile. */
export interface Refusal {
  kind: 'save' | 'late' | 'left';
  /** What to tell the player; empty for `left`. */
  text: string;
}

/** A newer build that waits, as the screens see it. */
export interface Delivery {
  ready(): boolean;
  /** Saves the running game and moves to that build; resolves to null once the page is about to reload. */
  take(): Promise<Refusal | null>;
}

export interface DeliveryLine {
  readonly el: HTMLElement;
  /** Shows the line when a newer build waits, with its first text. */
  sync(): void;
}

/** The quiet line "Có hàng mới về" + "Nhận hàng" on the Main Menu, Tạm dừng and Cài đặt (#265). */
export function createDeliveryLine(delivery: Delivery): DeliveryLine {
  const text = h('span', { attrs: { 'aria-live': 'polite', 'data-text': t('screens.update.ready') } });
  const button = h('button', { class: 'btn btn-secondary', attrs: { type: 'button', 'data-action': 'update' } }, icon('i-inventory'), t('screens.update.take'));
  const el = h('div', { class: 'menu-update', attrs: { 'data-menu-line': 'update' } }, icon('i-sparkle'), text, button);
  el.hidden = true;
  /** `failed`: the save was not kept, so it looks as on the card of the night (delivery.ts) and offers another try. */
  const say = (words: string, failed: boolean): void => {
    text.textContent = words;
    el.classList.toggle('is-failed', failed);
    el.firstElementChild!.replaceWith(icon(failed ? 'i-warning' : 'i-sparkle'));
    button.replaceChildren(icon(failed ? 'i-retry' : 'i-inventory'), t(failed ? 'screens.update.retry' : 'screens.update.take'));
  };
  let free: (() => void) | null = null;
  const release = (): void => {
    free?.();
    free = null;
  };
  button.addEventListener('click', () => {
    free = showBusy(button, t('screens.update.reloading'));
    void delivery.take().then((no) => {
      if (!no) return;
      release();
      say(no.text || t('screens.update.ready'), no.kind === 'save');
    });
  });
  return {
    el,
    sync() {
      const ready = delivery.ready();
      el.hidden = !ready;
      if (!ready) return;
      release();
      say(t('screens.update.ready'), false);
    },
  };
}
