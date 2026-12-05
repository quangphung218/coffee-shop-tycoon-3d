import { deleteSave, isAutosaveSlot, listSlots, openSave, type SaveErrorKind, type SaveSlot, type SlotInfo } from '../../save/save';
import type { StorageLike } from '../../save/storage';
import type { GameState } from '../../sim/types';
import { h, isAriaDisabled, setChildren, uid } from '../core/dom';
import { formatMoneyShort, formatSavedAt, fullMoneyTitle } from '../core/format';
import { icon } from '../core/icons';
import { SceneGate } from '../core/sceneGate';
import { screenLayer, type Screen } from '../core/screens';

export interface LoadGameActions {
  /** `text` is the exact bytes the game was read from. */
  onLoaded(state: GameState, slot: SaveSlot, text: string): void;
  onBack(): void;
}

export function slotLabel(slot: SaveSlot): string {
  return isAutosaveSlot(slot) ? 'Tự lưu' : `Ô lưu ${slot}`;
}

/**
 * What a button of a readable entry is called by a screen reader (UX-507):
 * "Tải Quán Q, ngày 4, tự lưu" / "…, Ô lưu 2", so two autosaves of one shop
 * still differ by day. Starts with the drawn word (`verb`), WCAG 2.5.3.
 */
export function slotActionName(verb: string, info: SlotInfo): string {
  const label = slotLabel(info.slot);
  return `${verb} ${info.shopName ?? label}, ngày ${info.day ?? 1}, ${isAutosaveSlot(info.slot) ? label.toLowerCase() : label}`;
}

const BROKEN_TEXT: Record<SaveErrorKind, string> = {
  not_found: 'Ô lưu này đang trống.',
  corrupt: 'Dữ liệu bị ghi dở hoặc hỏng.',
  invalid: 'Dữ liệu thiếu thông tin cần thiết.',
  version_unsupported: 'Bản lưu từ phiên bản game mới hơn.',
  storage: 'Trình duyệt không cho đọc bộ nhớ.',
  quota: 'Bộ nhớ trình duyệt đã đầy.',
};

/**
 * Load Game: every line's autosave, newest first (no limit, #120), then slots
 * 1–3. Loading never overwrites another game, so it never asks. A broken
 * slot says what is wrong and keeps its data; deleting any entry is a
 * separate, confirmed action done in place (focus lands on "Huỷ" first).
 */
export function createLoadGame(storage: StorageLike, actions: LoadGameActions, scene: SceneGate = new SceneGate()): Screen {
  const titleId = uid('load-title');
  // UX-507: two groups, every line's autosave then Ô lưu 1–3, each under its heading.
  const autoList = h('ul', { class: 'slots stack' });
  const manualList = h('ul', { class: 'slots stack' });
  const autoGroup = h('section', { class: 'slot-group', attrs: { 'data-group': 'autosave' } }, h('h3', { class: 'section-title', text: 'Tự lưu' }), autoList);
  const list = h(
    'div',
    { class: 'slot-groups' },
    autoGroup,
    h('section', { class: 'slot-group', attrs: { 'data-group': 'manual' } }, h('h3', { class: 'section-title', text: 'Ô lưu' }), manualList),
  );
  const back = h('button', { class: 'btn btn-secondary', attrs: { type: 'button' }, on: { click: () => actions.onBack() } }, icon('i-back'), 'Quay lại');
  const card = h(
    'div',
    { class: 'card w-wide', attrs: { role: 'region', 'aria-labelledby': titleId } },
    h('h2', { id: titleId }, icon('i-load', { size: 32 }), 'Tải game'),
    h('p', { class: 'card-sub', text: 'Dữ liệu lưu trong trình duyệt này (localStorage). Xoá dữ liệu trình duyệt sẽ mất bản lưu.' }),
    list,
    scene.statusLine(),
    h('div', { class: 'foot' }, back),
  );

  function load(info: SlotInfo, item: HTMLElement): void {
    const r = openSave(info.slot, storage);
    if (r.ok) {
      actions.onLoaded(r.value.state, info.slot, r.value.text);
      return;
    }
    // Loading failed after the list was built: say so in the slot, keep the data.
    item.className = 'slot slot-broken';
    const msg = h('div', { class: 'reason reason-danger', attrs: { role: 'alert' } }, icon('i-error', { size: 16 }), `Không mở được bản lưu. ${BROKEN_TEXT[r.error.kind]}`);
    item.querySelector('.slot-detail')?.replaceWith(msg);
  }

  function confirmDelete(info: SlotInfo, actionsRow: HTMLElement): void {
    const label = info.shopName && !info.error ? `${info.shopName} (${slotLabel(info.slot)})` : slotLabel(info.slot);
    const cancel = h('button', { class: 'btn btn-secondary', attrs: { type: 'button' } }, 'Huỷ');
    const confirm = h('button', { class: 'btn btn-danger', attrs: { type: 'button' } }, icon('i-delete'), 'Xoá vĩnh viễn');
    const box = h(
      'div',
      { class: 'confirm', attrs: { role: 'group', 'aria-label': `Xác nhận xoá ${label}` } },
      h('p', {}, icon('i-delete'), `Xoá ${label}? Không hoàn tác được.`),
      cancel,
      confirm,
    );
    cancel.addEventListener('click', () => {
      box.replaceWith(actionsRow);
      actionsRow.querySelector<HTMLElement>('[data-action="delete"]')?.focus();
    });
    confirm.addEventListener('click', () => {
      deleteSave(info.slot, storage);
      render();
      list.querySelector<HTMLElement>('button')?.focus();
    });
    actionsRow.replaceWith(box);
    cancel.focus();
  }

  function slotItem(info: SlotInfo, newest: boolean): HTMLElement {
    const label = slotLabel(info.slot);
    const item = h('li', { class: 'slot', attrs: { 'data-slot': info.slot } });
    const actionsRow = h('div', { class: 'slot-actions' });
    if (info.empty) {
      item.classList.add('slot-empty');
      item.append(
        h('div', { class: 'slot-thumb', attrs: { 'aria-hidden': 'true' } }, icon('i-dot-empty', { size: 32 })),
        h('div', {}, h('div', { class: 'slot-title' }, label, h('span', { class: 'badge badge-neutral', text: 'Trống' })), h('div', { class: 'slot-meta', text: 'Chưa có ván nào ở đây.' })),
      );
      return item;
    }
    // A plain text button (UX-507): the confirm it opens holds the red one.
    const del = h(
      'button',
      {
        class: 'btn btn-ghost',
        attrs: { type: 'button', 'data-action': 'delete', 'aria-label': info.error ? `Xoá ${label.toLowerCase()} hỏng` : slotActionName('Xoá', info) },
        on: { click: () => confirmDelete(info, actionsRow) },
      },
      icon('i-delete'),
      'Xoá',
    );
    if (info.error) {
      const reasonId = uid('r-broken');
      item.classList.add('slot-broken');
      item.append(
        h('div', { class: 'slot-thumb', attrs: { 'aria-hidden': 'true' } }, icon('i-warning', { size: 32 })),
        h(
          'div',
          {},
          h('div', { class: 'slot-title' }, label, h('span', { class: 'badge badge-danger' }, icon('i-error', { size: 16 }), 'Hỏng')),
          h('div', { text: `Không đọc được dữ liệu của ô lưu này. ${BROKEN_TEXT[info.error]}` }),
          h('div', { class: 'slot-meta', text: 'Dữ liệu vẫn được giữ nguyên; ô lưu khác vẫn dùng được.' }),
        ),
      );
      actionsRow.append(
        h(
          'button',
          { class: 'btn btn-secondary', attrs: { type: 'button', 'data-action': 'load', 'aria-disabled': 'true', 'aria-describedby': reasonId, 'aria-label': `Tải ${label.toLowerCase()} hỏng` } },
          icon('i-lock'),
          'Tải',
        ),
        del,
      );
      item.append(
        actionsRow,
        h('p', { class: 'reason reason-danger', id: reasonId, attrs: { style: 'grid-column:1/-1' } }, icon('i-lock', { size: 16 }), 'Không tải được vì dữ liệu hỏng.'),
      );
      return item;
    }
    item.append(
      h('div', { class: 'slot-thumb', attrs: { 'aria-hidden': 'true' } }, icon('i-cup-hot', { size: 32 })),
      h(
        'div',
        { class: 'slot-detail' },
        h('div', { class: 'slot-title' }, info.shopName ?? label, newest ? h('span', { class: 'badge badge-ok' }, icon('i-ok', { size: 16 }), 'Mới nhất') : null),
        h('div', { text: `${label} · Ngày ${info.day ?? 1}` }),
        h(
          'div',
          { class: 'slot-meta', attrs: fullMoneyTitle(info.money) ? { title: `Tiền: ${fullMoneyTitle(info.money)}` } : {} },
          icon('i-coin', { size: 16 }),
          `${formatMoneyShort(info.money ?? 0)}${info.savedAt ? ` · Lưu ${formatSavedAt(info.savedAt)}` : ''}`,
        ),
      ),
    );
    const loadBtn = h(
      'button',
      {
        class: 'btn btn-primary',
        attrs: { type: 'button', 'data-action': 'load', 'aria-label': slotActionName('Tải', info) },
        on: {
          click: () => {
            if (isAriaDisabled(loadBtn)) return;
            load(info, item);
          },
        },
      },
      icon('i-speed-1'),
      'Tải',
    );
    // Loading drops straight into the shop, so it waits for the 3D scene.
    scene.bind(loadBtn);
    actionsRow.append(loadBtn, del);
    item.append(actionsRow);
    return item;
  }

  function render(): void {
    const slots = listSlots(storage);
    let newest: SaveSlot | null = null;
    let newestAt = -1;
    for (const s of slots) {
      if (!s.empty && !s.error && (s.savedAt ?? 0) > newestAt) {
        newest = s.slot;
        newestAt = s.savedAt ?? 0;
      }
    }
    const auto = slots.filter((s) => isAutosaveSlot(s.slot));
    setChildren(autoList, ...auto.map((s) => slotItem(s, s.slot === newest)));
    setChildren(manualList, ...slots.filter((s) => !isAutosaveSlot(s.slot)).map((s) => slotItem(s, s.slot === newest)));
    autoGroup.hidden = auto.length === 0;
  }

  const el = screenLayer(card, { label: 'Tải game' });
  return {
    el,
    onShow: render,
    initialFocus: () => list.querySelector<HTMLElement>('.btn-primary') ?? back,
    onEscape: () => {
      actions.onBack();
      return true;
    },
  };
}
