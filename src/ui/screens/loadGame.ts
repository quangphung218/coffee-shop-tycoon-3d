import { MANUAL_SLOTS, deleteSave, isAutosaveSlot, listSlots, openSave, type ManualSlot, type SaveErrorKind, type SaveFile, type SaveSlot, type SlotInfo } from '../../save/save';
import { isPersistentStorage, type StorageLike } from '../../save/storage';
import { transferUrl } from '../../save/transferLink';
import { IMPORT_MAX_BYTES, decodeTransfer, encodeTransfer, importSave, readImport, type ImportErrorKind, type TransferErrorKind } from '../../save/transfer';
import type { GameState } from '../../sim/types';
import { h, isAriaDisabled, setChildren, uid } from '../core/dom';
import { downloadText, saveFileName } from '../core/download';
import type { MessageKey } from '../../i18n/vi';
import { formatSavedAt } from '../core/format';
import { t } from '../core/i18n';
import { icon } from '../core/icons';
import { moneyShort, moneyTitle } from '../core/l10n';
import { encodeQr, qrSvg } from '../core/qr';
import { overwriteBox, overwriteChanged, slotOverwrite, type Overwrite } from '../core/overwrite';
import { SceneGate } from '../core/sceneGate';
import { screenLayer, type Screen } from '../core/screens';

export interface LoadGameActions {
  /** `text` is the exact bytes the game was read from. */
  onLoaded(state: GameState, slot: SaveSlot, text: string): void;
  onBack(): void;
  /** A file, or the link with this payload, holds a save of a newer build than this one (#193). */
  onNewerSave?(link: string | null): void;
}

export function slotLabel(slot: SaveSlot): string {
  return isAutosaveSlot(slot) ? t('screens.load.autosave') : t('screens.load.slot', { n: slot });
}

/** slotLabel inside a sentence: "tự lưu", "ô lưu 2". */
function slotLabelInline(slot: SaveSlot): string {
  return isAutosaveSlot(slot) ? t('screens.load.autosaveInline') : t('screens.load.slotInline', { n: slot });
}

/**
 * What a button of a readable entry is called by a screen reader (UX-507):
 * "Tải Quán Q, ngày 4, tự lưu" / "…, Ô lưu 2", so two autosaves of one shop
 * still differ by day. Starts with the drawn word (`verb`), WCAG 2.5.3.
 */
export function slotActionName(verb: string, info: SlotInfo): string {
  const label = slotLabel(info.slot);
  return t('screens.load.actionName', { verb, name: info.shopName ?? label, day: info.day ?? 1, where: isAutosaveSlot(info.slot) ? slotLabelInline(info.slot) : label });
}

const BROKEN_TEXT: Record<SaveErrorKind, MessageKey> = {
  not_found: 'screens.load.brokenNotFound',
  corrupt: 'screens.load.brokenCorrupt',
  invalid: 'screens.load.brokenInvalid',
  version_unsupported: 'screens.load.brokenNewer',
  storage: 'screens.load.brokenStorage',
  quota: 'screens.load.brokenQuota',
};

/** Why Nhập file took no file (#130); no slot changed. */
const IMPORT_TEXT: Record<ImportErrorKind | TransferErrorKind | 'too_large' | 'read', MessageKey> = {
  not_json: 'screens.import.notSave',
  not_save: 'screens.import.notSave',
  newer: 'screens.import.newer',
  broken: 'screens.import.broken',
  too_large: 'screens.import.tooLarge',
  read: 'screens.import.read',
  bad_link: 'screens.transfer.badLink',
  unsupported: 'screens.transfer.unsupported',
};

/** Where an imported save came from: a picked file (#130) or a `#save=` link (#176). */
type ImportSource = 'file' | 'link';

/** Where an import from one source asks for a slot and says what went wrong. */
interface ImportArea {
  body: HTMLElement;
  status: HTMLElement;
}

/** Tải game, plus the save of a `#save=` link to offer (#176). */
export interface LoadGameScreen extends Screen {
  /** Reads a `#save=` payload, then asks which of Ô lưu 1–3 it goes into, as Nhập file does. */
  receive(payload: string): void;
  /** The payload still on offer: not yet written, cancelled, refused or replaced by a picked file. */
  linkPending(): string | null;
}

/**
 * Load Game: every line's autosave, newest first (no limit, #120), then slots
 * 1–3. Loading never overwrites another game, so it never asks. A broken
 * slot says what is wrong and keeps its data; deleting any entry is a
 * separate, confirmed action done in place (focus lands on "Huỷ" first).
 */
export function createLoadGame(storage: StorageLike, actions: LoadGameActions, scene: SceneGate = new SceneGate()): LoadGameScreen {
  const titleId = uid('load-title');
  // UX-507: two groups, every line's autosave then Ô lưu 1–3, each under its heading.
  const autoList = h('ul', { class: 'slots stack' });
  const manualList = h('ul', { class: 'slots stack' });
  const autoGroup = h('section', { class: 'slot-group', attrs: { 'data-group': 'autosave' } }, h('h3', { class: 'section-title', text: t('screens.load.autosave') }), autoList);
  const list = h(
    'div',
    { class: 'slot-groups' },
    autoGroup,
    h('section', { class: 'slot-group', attrs: { 'data-group': 'manual' } }, h('h3', { class: 'section-title', text: t('screens.load.slots') }), manualList),
  );
  // #130 Nhập file: pick a file, check it like a slot is loaded, then write it into Ô lưu 1–3.
  const fileId = uid('import-file');
  const fileInput = h('input', { id: fileId, attrs: { type: 'file', accept: '.json,application/json' } }) as HTMLInputElement;
  fileInput.hidden = true;
  const pickBtn = h(
    'button',
    { class: 'btn btn-secondary', attrs: { type: 'button', 'data-action': 'import' }, on: { click: () => fileInput.click() } },
    icon('i-load'),
    t('screens.import.button'),
  );
  const importBody = h('div', { class: 'stack' });
  const importStatus = h('p', { class: 'status-line', attrs: { role: 'status' } });
  const importGroup = h(
    'section',
    { class: 'slot-group', attrs: { 'data-group': 'import', style: 'margin-top:var(--space-6)' } },
    h('h3', { class: 'section-title', text: t('screens.import.title') }),
    h('label', { class: 'sr-only', attrs: { for: fileId }, text: t('screens.import.pick') }),
    fileInput,
    importBody,
    importStatus,
  );
  // UX-608: the save of a `#save=` link is asked about at the top of the screen, under its own heading, not under Nhập từ file.
  const linkBody = h('div', { class: 'stack' });
  const linkStatus = h('p', { class: 'status-line', attrs: { role: 'status' } });
  const linkGroup = h('section', { class: 'slot-group', hidden: true, attrs: { 'data-group': 'link' } }, h('h3', { class: 'section-title', text: t('loadGame.link.title') }), linkBody, linkStatus);
  const areas: Record<ImportSource, ImportArea> = { file: { body: importBody, status: importStatus }, link: { body: linkBody, status: linkStatus } };
  const back = h('button', { class: 'btn btn-secondary', attrs: { type: 'button' }, on: { click: () => actions.onBack() } }, icon('i-back'), t('screens.common.back'));
  const card = h(
    'div',
    { class: 'card w-wide', attrs: { role: 'region', 'aria-labelledby': titleId } },
    h('h2', { id: titleId }, icon('i-load', { size: 32 }), t('screens.menu.load')),
    h('p', { class: 'card-sub', text: t('screens.load.sub') }),
    linkGroup,
    list,
    importGroup,
    scene.statusLine(),
    h('div', { class: 'foot' }, back),
  );

  /** The slot failed to open after the list was built: say so in it, keep the data. */
  function showBroken(item: HTMLElement, kind: SaveErrorKind): void {
    item.className = 'slot slot-broken';
    const msg = h('div', { class: 'reason reason-danger', attrs: { role: 'alert' } }, icon('i-error', { size: 16 }), t('screens.load.cannotOpen', { reason: t(BROKEN_TEXT[kind]) }));
    item.querySelector('.slot-detail')?.replaceWith(msg);
  }

  function load(info: SlotInfo, item: HTMLElement): void {
    const r = openSave(info.slot, storage);
    if (r.ok) actions.onLoaded(r.value.state, info.slot, r.value.text);
    else showBroken(item, r.error.kind);
  }

  /** Xuất file: the slot's bytes as they are at the click (openSave text), named after the game in them. */
  function exportSlot(info: SlotInfo, item: HTMLElement): void {
    const r = openSave(info.slot, storage);
    if (!r.ok) return showBroken(item, r.error.kind);
    const savedAt = (JSON.parse(r.value.text) as { savedAt?: unknown }).savedAt;
    const name = saveFileName({ shopName: r.value.state.shopName, day: r.value.state.day, savedAt: typeof savedAt === 'number' ? savedAt : 0 });
    item.querySelector('[data-note="export"]')?.remove();
    if (downloadText(r.value.text, name, item)) return;
    item.append(
      h(
        'p',
        { class: 'reason reason-danger', attrs: { role: 'alert', 'data-note': 'export', style: 'grid-column:1/-1' } },
        icon('i-warning', { size: 16 }),
        t('screens.load.exportBlocked'),
      ),
    );
  }

  /*
   * #176 Chuyển sang máy khác: the slot's bytes at the click as a `#save=`
   * link. Web Share opens the share sheet at once (and on "Chia sẻ link"),
   * else "Chép link". A QR code shows only when the link fits one code;
   * otherwise one line says to send the link by chat or use Xuất file.
   */
  let sends = 0;
  function closeTransfer(): void {
    list.querySelector('[data-note="transfer"]')?.remove();
  }
  function canShare(url: string): boolean {
    const nav = navigator as Navigator & { share?: unknown; canShare?: (d: ShareData) => boolean };
    return typeof nav.share === 'function' && (typeof nav.canShare !== 'function' || nav.canShare({ url }));
  }
  function share(shop: string, url: string): void {
    // Cancelled, or no user activation left: the button stays for another try.
    navigator.share({ title: shop, url }).catch(() => undefined);
  }
  function sendSlot(info: SlotInfo, item: HTMLElement, opener: HTMLElement): void {
    const r = openSave(info.slot, storage);
    if (!r.ok) return showBroken(item, r.error.kind);
    const send = ++sends;
    closeTransfer();
    const shop = r.value.state.shopName;
    encodeTransfer(r.value.text).then(
      (payload) => {
        if (send !== sends || !item.isConnected) return;
        const url = transferUrl(location, payload);
        const sharing = canShare(url);
        item.append(transferPanel(shop, url, sharing, opener));
        if (sharing) share(shop, url);
      },
      () => {
        if (send !== sends || !item.isConnected) return;
        item.append(
          h('p', { class: 'reason reason-danger', attrs: { role: 'alert', 'data-note': 'transfer', style: 'grid-column:1/-1' } }, icon('i-warning', { size: 16 }), t('screens.transfer.makeFailed')),
        );
      },
    );
  }
  function transferPanel(shop: string, url: string, sharing: boolean, opener: HTMLElement): HTMLElement {
    const qr = encodeQr(url);
    const status = h('p', { class: 'status-line', attrs: { role: 'status' } });
    const note = (ok: boolean, text: string): void => {
      status.classList.toggle('is-error', !ok);
      status.setAttribute('role', ok ? 'status' : 'alert');
      setChildren(status, icon(ok ? 'i-ok' : 'i-warning', { size: 16 }), text);
    };
    const send = sharing
      ? h('button', { class: 'btn btn-primary', attrs: { type: 'button', 'data-action': 'share-link' }, on: { click: () => share(shop, url) } }, icon('i-social'), t('screens.transfer.share'))
      : h(
          'button',
          {
            class: 'btn btn-primary',
            attrs: { type: 'button', 'data-action': 'copy-link' },
            on: {
              click: () => {
                const copy = navigator.clipboard?.writeText(url) ?? Promise.reject(new Error('no clipboard'));
                copy.then(
                  () => note(true, t('screens.transfer.copied')),
                  () => note(false, t('screens.transfer.copyFailed')),
                );
              },
            },
          },
          icon('i-save'),
          t('screens.transfer.copy'),
        );
    const close = h(
      'button',
      {
        class: 'btn btn-secondary',
        attrs: { type: 'button' },
        on: {
          click: () => {
            closeTransfer();
            opener.focus();
          },
        },
      },
      t('screens.common.close'),
    );
    const panel = h(
      'div',
      { class: 'stack', attrs: { role: 'group', 'aria-label': t('screens.transfer.panel', { shop }), 'data-note': 'transfer', 'data-link': qr ? 'qr' : 'long', style: 'grid-column:1/-1' } },
      qr ? qrSvg(qr, t('screens.transfer.qrLabel', { shop })) : null,
      h('p', { class: 'slot-meta', text: t(qr ? 'screens.transfer.scan' : 'screens.transfer.sendLink') }),
      h('div', { class: 'slot-actions' }, send, close),
      status,
    );
    queueMicrotask(() => send.focus());
    return panel;
  }

  // Only the last file picked is shown: an earlier one still being read is dropped.
  let picks = 0;
  // #176: the link's save stays on offer (Quay lại, Esc, another screen) until it is written, Huỷ drops it, it is refused or a file is picked.
  let link: string | null = null;
  function noteImport(source: ImportSource, ok: boolean, text: string): void {
    const status = areas[source].status;
    status.classList.toggle('is-error', !ok);
    status.setAttribute('role', ok ? 'status' : 'alert');
    setChildren(status, icon(ok ? 'i-ok' : 'i-warning', { size: 16 }), text);
  }
  function importIdle(): void {
    setChildren(importBody, h('p', { class: 'slot-meta', text: t('screens.import.hint') }), h('div', { class: 'slot-actions' }, pickBtn));
  }
  /** No link save on offer: its block hides. */
  function linkIdle(): void {
    linkGroup.hidden = true;
    setChildren(linkBody);
    linkStatus.textContent = '';
    linkStatus.classList.remove('is-error');
    linkStatus.setAttribute('role', 'status');
  }
  function importFailed(kind: keyof typeof IMPORT_TEXT): void {
    if (kind === 'newer') actions.onNewerSave?.(null);
    importIdle();
    noteImport('file', false, t('screens.import.failed', { reason: t(IMPORT_TEXT[kind]) }));
    pickBtn.focus();
  }
  /** #176: the save of a `#save=` link, read and checked like a picked file; a file picked meanwhile wins. */
  function receive(payload: string): void {
    link = payload;
    readLink();
  }
  function readLink(): void {
    const payload = link;
    if (payload === null) return;
    const pick = ++picks;
    linkIdle();
    linkGroup.hidden = false;
    linkStatus.textContent = t('screens.transfer.reading');
    decodeTransfer(payload)
      .then((r) => {
        if (pick !== picks) return;
        if (!r.ok) return refuseLink(r.kind);
        const file = readImport(r.text);
        if (file.ok) chooseSlot(file.value, '1', 'link');
        else refuseLink(file.kind);
      })
      .catch(() => {
        if (pick === picks) refuseLink('broken');
      });
  }
  /** The link's save cannot be read: its block says why, and Nhập file is the way left (focused without scrolling the reason away). */
  function refuseLink(kind: keyof typeof IMPORT_TEXT): void {
    if (kind === 'newer') actions.onNewerSave?.(link);
    link = null;
    importIdle();
    setChildren(linkBody);
    noteImport('link', false, t('screens.transfer.failed', { reason: t(IMPORT_TEXT[kind]) }));
    pickBtn.focus({ preventScroll: true });
    linkGroup.scrollIntoView?.({ block: 'nearest' });
  }
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    // Cleared so picking the same file again fires change again.
    fileInput.value = '';
    if (!file) return;
    link = null;
    linkIdle();
    const pick = ++picks;
    importStatus.textContent = '';
    if (file.size > IMPORT_MAX_BYTES) return importFailed('too_large');
    file.text().then(
      (text) => {
        if (pick !== picks) return;
        const r = readImport(text);
        if (r.ok) chooseSlot(r.value);
        else importFailed(r.kind);
      },
      () => {
        if (pick === picks) importFailed('read');
      },
    )
      // A throw inside the first callback skips the second one: say the file is broken, never nothing.
      .catch(() => {
        if (pick === picks) importFailed('broken');
      });
  });
  const slotPick = (source: ImportSource, slot: ManualSlot): HTMLElement | null => areas[source].body.querySelector<HTMLElement>(`[data-import-slot="${slot}"]`);
  /** The file reads as a save: which of Ô lưu 1–3 it goes into, or Huỷ. */
  function chooseSlot(file: SaveFile, focus: ManualSlot = '1', source: ImportSource = 'file'): void {
    const area = areas[source];
    area.status.textContent = '';
    const labelId = uid('import-l');
    const cancel = h(
      'button',
      {
        class: 'btn btn-secondary',
        attrs: { type: 'button' },
        on: {
          click: () => {
            if (source === 'link') {
              link = null;
              linkIdle();
            }
            importIdle();
            pickBtn.focus();
          },
        },
      },
      t('screens.common.cancel'),
    );
    setChildren(
      area.body,
      h(
        'div',
        { class: 'save-row', attrs: { role: 'group', 'aria-labelledby': labelId } },
        h(
          'span',
          { class: 'label', id: labelId },
          icon('i-save'),
          source === 'link'
            ? t('screens.transfer.which', { shop: file.state.shopName, day: file.state.day, money: moneyShort(file.state.money) })
            : t('screens.import.which', { shop: file.state.shopName, day: file.state.day }),
        ),
        ...MANUAL_SLOTS.map((slot) =>
          h(
            'button',
            { class: 'btn btn-secondary', attrs: { type: 'button', 'data-import-slot': slot, 'aria-label': t('screens.import.into', { n: slot }) }, on: { click: () => pickSlot(file, slot, source) } },
            t('screens.load.slot', { n: slot }),
          ),
        ),
      ),
      h('div', { class: 'slot-actions' }, cancel),
    );
    slotPick(source, focus)?.focus();
  }
  /** Writes at once into an empty slot; asks first over any game there, checked again at the click. */
  function pickSlot(file: SaveFile, slot: ManualSlot, source: ImportSource): void {
    const asked = slotOverwrite(slot, storage);
    if (asked) confirmImport(file, slot, asked, source);
    else writeImport(file, slot, source);
  }
  function confirmImport(file: SaveFile, slot: ManualSlot, asked: Overwrite, source: ImportSource): void {
    const { box, cancel } = overwriteBox(slot, asked, {
      cancel: () => chooseSlot(file, slot, source),
      confirm: () => {
        const now = slotOverwrite(slot, storage);
        if (overwriteChanged(asked, now)) confirmImport(file, slot, now!, source);
        else writeImport(file, slot, source);
      },
    });
    setChildren(areas[source].body, box);
    cancel.focus();
  }
  function writeImport(file: SaveFile, slot: ManualSlot, source: ImportSource): void {
    const r = importSave(file, slot, storage);
    if (!r.ok) {
      chooseSlot(file, slot, source);
      noteImport(source, false, r.error.kind === 'invalid' ? t('screens.import.failed', { reason: t(IMPORT_TEXT.broken) }) : t('screens.import.notKept'));
      return;
    }
    if (source === 'link') {
      link = null;
      linkIdle();
    }
    render();
    importIdle();
    importStatus.textContent = '';
    // UX-608: what happened is said under the slot just written, where focus lands, not at the foot of the screen.
    // The in-memory fallback holds it only until the tab closes (#85).
    const kept = isPersistentStorage(storage);
    const item = manualList.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
    const note = h(
      'p',
      { class: `status-line${kept ? '' : ' is-error'}`, attrs: { role: kept ? 'status' : 'alert', 'data-note': 'import', style: 'grid-column:1/-1' } },
      icon(kept ? 'i-ok' : 'i-warning', { size: 16 }),
      kept ? t('screens.import.done', { shop: file.state.shopName, n: slot }) : t('screens.import.notKept'),
    );
    item?.append(note);
    item?.querySelector<HTMLElement>('[data-action="load"]')?.focus();
    // Focus brings the Tải button on screen; the line under it must be too (360×640, Lớn).
    if (item) note.scrollIntoView?.({ block: 'nearest' });
  }

  function confirmDelete(info: SlotInfo, actionsRow: HTMLElement): void {
    const label = info.shopName && !info.error ? `${info.shopName} (${slotLabel(info.slot)})` : slotLabel(info.slot);
    const cancel = h('button', { class: 'btn btn-secondary', attrs: { type: 'button' } }, t('screens.common.cancel'));
    const confirm = h('button', { class: 'btn btn-danger', attrs: { type: 'button' } }, icon('i-delete'), t('screens.load.deleteForever'));
    const box = h(
      'div',
      { class: 'confirm', attrs: { role: 'group', 'aria-label': t('screens.load.deleteLabel', { label }) } },
      h('p', {}, icon('i-delete'), t('screens.load.deleteAsk', { label })),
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
        h('div', {}, h('div', { class: 'slot-title' }, label, h('span', { class: 'badge badge-neutral', text: t('screens.load.empty') })), h('div', { class: 'slot-meta', text: t('screens.load.emptyHint') })),
      );
      return item;
    }
    // A plain text button (UX-507): the confirm it opens holds the red one.
    const del = h(
      'button',
      {
        class: 'btn btn-ghost',
        attrs: { type: 'button', 'data-action': 'delete', 'aria-label': info.error ? t('screens.load.brokenAction', { verb: t('screens.load.delete'), where: slotLabelInline(info.slot) }) : slotActionName(t('screens.load.delete'), info) },
        on: { click: () => confirmDelete(info, actionsRow) },
      },
      icon('i-delete'),
      t('screens.load.delete'),
    );
    if (info.error) {
      const reasonId = uid('r-broken');
      item.classList.add('slot-broken');
      item.append(
        h('div', { class: 'slot-thumb', attrs: { 'aria-hidden': 'true' } }, icon('i-warning', { size: 32 })),
        h(
          'div',
          {},
          h('div', { class: 'slot-title' }, label, h('span', { class: 'badge badge-danger' }, icon('i-error', { size: 16 }), t('screens.load.broken'))),
          h('div', { text: t('screens.load.unreadable', { reason: t(BROKEN_TEXT[info.error]) }) }),
          h('div', { class: 'slot-meta', text: t('screens.load.kept') }),
        ),
      );
      actionsRow.append(
        h(
          'button',
          { class: 'btn btn-secondary', attrs: { type: 'button', 'data-action': 'load', 'aria-disabled': 'true', 'aria-describedby': reasonId, 'aria-label': t('screens.load.brokenAction', { verb: t('screens.load.loadVerb'), where: slotLabelInline(info.slot) }) } },
          icon('i-lock'),
          t('screens.load.loadVerb'),
        ),
        del,
      );
      item.append(
        actionsRow,
        h('p', { class: 'reason reason-danger', id: reasonId, attrs: { style: 'grid-column:1/-1' } }, icon('i-lock', { size: 16 }), t('screens.load.cannotLoad')),
      );
      return item;
    }
    item.append(
      h('div', { class: 'slot-thumb', attrs: { 'aria-hidden': 'true' } }, icon('i-cup-hot', { size: 32 })),
      h(
        'div',
        { class: 'slot-detail' },
        h('div', { class: 'slot-title' }, info.shopName ?? label, newest ? h('span', { class: 'badge badge-ok' }, icon('i-ok', { size: 16 }), t('screens.load.newest')) : null),
        h('div', { text: `${label}${info.sandbox ? `\u00a0· ${t('screens.newGame.sandbox')}` : ''} · ${t('screens.common.day', { day: info.day ?? 1 })}` }),
        h(
          'div',
          { class: 'slot-meta', attrs: moneyTitle(info.money) ? { title: t('screens.load.moneyTitle', { money: moneyTitle(info.money) }) } : {} },
          icon('i-coin', { size: 16 }),
          `${moneyShort(info.money ?? 0)}${info.savedAt ? ` · ${t('screens.load.savedAt', { at: formatSavedAt(info.savedAt) })}` : ''}`,
        ),
      ),
    );
    const loadBtn = h(
      'button',
      {
        class: 'btn btn-primary',
        attrs: { type: 'button', 'data-action': 'load', 'aria-label': slotActionName(t('screens.load.loadVerb'), info) },
        on: {
          click: () => {
            if (isAriaDisabled(loadBtn)) return;
            load(info, item);
          },
        },
      },
      icon('i-speed-1'),
      t('screens.load.loadVerb'),
    );
    // Loading drops straight into the shop, so it waits for the 3D scene.
    scene.bind(loadBtn);
    const exportBtn = h(
      'button',
      { class: 'btn btn-secondary', attrs: { type: 'button', 'data-action': 'export', 'aria-label': slotActionName(t('screens.load.export'), info) }, on: { click: () => exportSlot(info, item) } },
      icon('i-save'),
      t('screens.load.export'),
    );
    const sendBtn = h(
      'button',
      { class: 'btn btn-secondary', attrs: { type: 'button', 'data-action': 'transfer', 'aria-label': slotActionName(t('screens.transfer.button'), info) }, on: { click: () => sendSlot(info, item, sendBtn) } },
      icon('i-forward'),
      t('screens.transfer.button'),
    );
    actionsRow.append(loadBtn, exportBtn, sendBtn, del);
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

  const el = screenLayer(card, { label: t('screens.menu.load') });
  return {
    el,
    onShow: () => {
      render();
      importIdle();
      importStatus.textContent = '';
      linkIdle();
      picks++;
      readLink();
    },
    // #172: with nothing to load (a new browser), Nhập file is what the player came for.
    initialFocus: () => list.querySelector<HTMLElement>('.btn-primary') ?? pickBtn,
    onEscape: () => {
      actions.onBack();
      return true;
    },
    receive,
    linkPending: () => link,
  };
}
