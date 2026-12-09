import { slotInfo, slotText } from '../../save/save';
import type { ManualSlot } from '../../save/slots';
import type { StorageLike } from '../../save/storage';
import { h } from './dom';
import { t } from './i18n';
import { icon } from './icons';

/** A write into Ô lưu N over a game already there (ca 22, #130). */
export interface Overwrite {
  /** "Ô lưu 2 đang giữ ván Quán Q (ngày 4). Ghi đè?" */
  question: string;
  /** The slot's bytes when asked (null when they cannot be read). */
  text: string | null;
}

/**
 * What writing into `slot` would write over: null when it is empty, else the
 * question naming the game there, or saying it does not load (storage that
 * cannot be read too), with the bytes asked about.
 */
export function slotOverwrite(slot: ManualSlot, storage: StorageLike): Overwrite | null {
  const info = slotInfo(slot, storage);
  if (info.empty) return null;
  const question = info.error
    ? t('screens.overwrite.broken', { n: slot })
    : t('screens.overwrite.game', { n: slot, shop: info.shopName ?? '', day: info.day ?? '' });
  return { question, text: slotText(slot, storage) };
}

/** Whether the slot changed since `asked` (another tab wrote or emptied it): then it is named anew before writing. */
export function overwriteChanged(asked: Overwrite, now: Overwrite | null): boolean {
  return now !== null && (now.text !== asked.text || now.question !== asked.question);
}

/**
 * The in-place "Ghi đè?" box (Tạm dừng, Nhập file): the question on its own
 * line, then "Huỷ" and the red "Ghi đè". The caller puts it in place and
 * focuses `cancel`; "Ghi đè" must check the slot again at the click.
 */
export function overwriteBox(slot: ManualSlot, asked: Overwrite, on: { cancel(): void; confirm(): void }): { box: HTMLElement; cancel: HTMLElement } {
  const cancel = h('button', { class: 'btn btn-secondary', attrs: { type: 'button' }, on: { click: () => on.cancel() } }, t('screens.common.cancel'));
  const confirm = h('button', { class: 'btn btn-danger', attrs: { type: 'button' }, on: { click: () => on.confirm() } }, icon('i-save'), t('screens.overwrite.confirm'));
  const box = h(
    'div',
    { class: 'confirm', attrs: { role: 'group', 'aria-label': t('screens.overwrite.label', { n: slot }) } },
    h('p', {}, icon('i-warning'), asked.question),
    cancel,
    confirm,
  );
  return { box, cancel };
}
