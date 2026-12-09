import { h, uid } from './dom';
import { icon } from './icons';

/** The assist row (#137), the same in Settings and on the pause screen. */
export const ASSIST_LABEL = 'Khách kiên nhẫn hơn';
/** States the choice made in #137: the assist never changes how the week is scored. */
export const ASSIST_HINT = 'Khách vào sau khi bật chờ lâu gấp rưỡi. Điểm, cúp và thưởng vẫn tính như thường.';
/** The mark on the Daily Report and the week-end screen of a day or week played with the assist. */
export const ASSIST_BADGE = 'Có hỗ trợ';

const OPTIONS: readonly { value: boolean; label: string }[] = [
  { value: false, label: 'Tắt' },
  { value: true, label: 'Bật' },
];

export interface AssistRow {
  row: HTMLElement;
  /** Checks the option matching `on`. */
  sync(on: boolean): void;
}

/**
 * "Khách kiên nhẫn hơn": a labelled radio pair Tắt / Bật (keyboard: Tab into
 * the group, arrows or Space to pick), laid out like the Settings rows.
 */
export function assistRow(set: (on: boolean) => void): AssistRow {
  const labelId = uid('assist');
  const hintId = uid('assist-hint');
  const group = uid('assist');
  const radios = OPTIONS.map((o) =>
    h('input', { attrs: { type: 'radio', name: group, value: o.value ? 'on' : 'off', 'data-setting': 'assistPatience' }, on: { change: () => set(o.value) } }),
  );
  const row = h(
    'div',
    { class: 'set-row assist-row' },
    h('div', { class: 'field' }, h('span', { class: 'label', id: labelId }, icon('i-clock'), ASSIST_LABEL), h('span', { class: 'hint', id: hintId, text: ASSIST_HINT })),
    h(
      'div',
      { class: 'seg', attrs: { role: 'radiogroup', 'aria-labelledby': labelId, 'aria-describedby': hintId } },
      ...OPTIONS.map((o, i) => h('label', { class: 'seg-opt' }, radios[i]!, h('span', { text: o.label }))),
    ),
  );
  return {
    row,
    sync(on) {
      radios.forEach((r, i) => (r.checked = OPTIONS[i]!.value === on));
    },
  };
}

/**
 * "Có hỗ trợ" under a report title (Daily Report, week end), hidden until
 * `show(true)`. Its own line, not inside .rpt-sub, which a phone held
 * landscape hides (report.css).
 */
export function assistMark(): { el: HTMLElement; show(on: boolean): void } {
  const el = h('p', { class: 'rpt-assist', attrs: { 'data-assist': '' } }, h('span', { class: 'badge badge-neutral' }, icon('i-clock', { size: 16 }), ASSIST_BADGE));
  el.hidden = true;
  return {
    el,
    show(on) {
      el.hidden = !on;
    },
  };
}
