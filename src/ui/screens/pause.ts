import { MANUAL_SLOTS, type ManualSlot } from '../../save/slots';
import { SANDBOX_MONEY } from '../../sim/custom';
import { assistRow } from '../core/assist';
import { copyText, seedCopyText } from '../core/clipboard';
import { createDeliveryLine, type Delivery } from '../core/deliveryLine';
import { h, setChildren, uid } from '../core/dom';
import { formatMessage } from '../../i18n/format';
import { t } from '../core/i18n';
import { icon } from '../core/icons';
import { keyHint } from '../core/keyHint';
import { overwriteBox, overwriteChanged, type Overwrite } from '../core/overwrite';
import { screenLayer, type Screen } from '../core/screens';

/** A save into Ô lưu N that writes over a game this line did not write there (ca 22). */
export type { Overwrite };

export interface PauseActions {
  onResume(): void;
  /** What saving into `slot` would write over; null when it may save at once (empty, or this line's own save). */
  overwrite(slot: ManualSlot): Overwrite | null;
  /** Saves into a manual slot; returns an error message or null on success. */
  onSave(slot: ManualSlot): string | null;
  onSettings(): void;
  /** "Khách kiên nhẫn hơn" of this game (#137). */
  assist(): boolean;
  setAssist(on: boolean): void;
  /**
   * Saves the run and goes back to the main menu (#84); returns null when it
   * left, or why the save failed (the run stays, the screen asks first).
   * `force` leaves without saving.
   */
  onMenu(force?: boolean): string | null;
  /** "Ngày 12 · 11:42 · Cao điểm" */
  subtitle(): string;
  /**
   * The running game's seed and kind ("Khó", "Chơi tự do"), shown so it can
   * be shared (#136) in Chơi tự do and a custom game only (UX-611); null
   * hides the line.
   */
  run?(): { seed: number; label: string; sandbox: boolean; custom: boolean } | null;
  /** Chơi tự do: adds SANDBOX_MONEY; false when the game refused it. */
  onAddMoney?(): boolean;
  /**
   * "Tua đến lúc đóng cửa" (#132) on the phone's pause screen (#162): null
   * while the shop is not open, else why the day cannot be skipped (null
   * when it can) and the reminder to hire a second Barista (null when none).
   */
  skip?(): { reason: string | null; warning?: string | null } | null;
  /** Leaves the pause screen and starts the skip. */
  onSkip?(): void;
  /** Brings the camera back to its home view (the HUD's camera menu on a wider screen). */
  onResetCamera?(): void;
  /** A newer build that waits: one quiet line, for a player who never ends a day (#265). */
  delivery?: Delivery;
}

export interface PauseScreen extends Screen {
  /** A newer build came in while the screen is up. */
  showUpdate(): void;
}

/** Label of the Chơi tự do money button, in Vietnamese for tests; the button calls t(). */
export const SANDBOX_MONEY_LABEL = formatMessage('vi', 'screens.pause.addMoney', { m: SANDBOX_MONEY / 1_000_000 });

/** Pause overlay: resume, save into slot 1–3 in place, settings, the patience assist, back to the main menu. */
export function createPause(actions: PauseActions): PauseScreen {
  const titleId = uid('pause-t');
  const sub = h('p', { class: 'card-sub' });
  const status = h('p', { class: 'status-line', attrs: { role: 'status', style: 'margin-top:var(--space-3)' } });
  const resume = h(
    'button',
    { class: 'btn btn-primary btn-block', attrs: { type: 'button' }, on: { click: () => actions.onResume() } },
    icon('i-speed-1'),
    t('screens.menu.continue'),
    keyHint(h('kbd', { text: 'Space' })),
  );
  const saveLabelId = uid('save-l');
  const saveRow = h(
    'div',
    { class: 'save-row', attrs: { role: 'group', 'aria-labelledby': saveLabelId } },
    h('span', { class: 'label', id: saveLabelId }, icon('i-save'), t('screens.pause.saveTo')),
    ...MANUAL_SLOTS.map((slot) =>
      h(
        'button',
        {
          class: 'btn btn-secondary',
          attrs: { type: 'button', 'data-save-slot': slot, 'aria-label': t('screens.pause.saveInto', { n: slot }) },
          on: { click: () => trySave(slot) },
        },
        t('screens.load.slot', { n: slot }),
      ),
    ),
  );
  const saveArea = h('div', {}, saveRow);
  // Seed and kind of the game (#136): one text node, so no " · " can start a line.
  const runText = h('span', { attrs: { 'data-run': '' } });
  let runSeed: number | null = null;
  const copyBtn = h('button', { class: 'btn btn-secondary', attrs: { type: 'button', 'data-action': 'copy-seed', 'aria-label': t('screens.pause.copySeed') } }, t('screens.newGame.copy'));
  copyBtn.addEventListener('click', () => {
    const seed = runSeed;
    if (seed === null) return;
    void copyText(String(seed)).then((ok) => {
      status.classList.toggle('is-error', !ok);
      setChildren(status, icon(ok ? 'i-ok' : 'i-warning', { size: 16 }), seedCopyText(seed, ok));
    });
  });
  const runRow = h('div', { class: 'seed-row pause-run' }, runText, copyBtn);
  const moneyBtn = h(
    'button',
    { class: 'btn btn-secondary btn-block', attrs: { type: 'button', 'data-action': 'sandbox-money' }, hidden: true },
    icon('i-coin'),
    t('screens.pause.addMoney', { m: SANDBOX_MONEY / 1_000_000 }),
  );
  moneyBtn.addEventListener('click', () => {
    const ok = actions.onAddMoney?.() ?? false;
    status.classList.toggle('is-error', !ok);
    setChildren(status, icon(ok ? 'i-ok' : 'i-warning', { size: 16 }), ok ? t('screens.pause.added', { money: SANDBOX_MONEY }) : t('screens.pause.sandboxOnly'));
  });
  const slotButton = (slot: ManualSlot): HTMLElement | null => saveRow.querySelector<HTMLElement>(`[data-save-slot="${slot}"]`);
  /** Saves at once into an empty slot or this line's own; asks first over any other game. */
  function trySave(slot: ManualSlot): void {
    const asked = actions.overwrite(slot);
    if (asked) confirmOverwrite(slot, asked);
    else save(slot);
  }
  function save(slot: ManualSlot): void {
    const error = actions.onSave(slot);
    setChildren(saveArea, saveRow);
    status.classList.toggle('is-error', error !== null);
    setChildren(status, icon(error ? 'i-warning' : 'i-ok', { size: 16 }), error ?? t('screens.pause.saved', { n: slot }));
    slotButton(slot)?.focus();
  }
  /**
   * Asks in place (focus on "Huỷ") before writing over the game the slot
   * holds. "Ghi đè" writes only while the slot still holds the bytes asked
   * about: another tab that saved there meanwhile gets its game named anew.
   */
  function confirmOverwrite(slot: ManualSlot, asked: Overwrite): void {
    status.textContent = '';
    status.classList.remove('is-error');
    const { box, cancel } = overwriteBox(slot, asked, {
      cancel: () => {
        setChildren(saveArea, saveRow);
        slotButton(slot)?.focus();
      },
      confirm: () => {
        const now = actions.overwrite(slot);
        if (now && overwriteChanged(asked, now)) confirmOverwrite(slot, now);
        else save(slot);
      },
    });
    setChildren(saveArea, box);
    cancel.focus();
  }
  // #162: on a phone held upright the HUD has no Tua and no camera menu;
  // they are here, with the reason in words when the day cannot be skipped,
  // or the one-Barista reminder under a button that still skips.
  // ui.css draws this group on that screen only.
  const skipReasonId = uid('pause-skip');
  const skipReason = h('p', { class: 'pause-skip-reason', id: skipReasonId, attrs: { 'data-skip-reason': '' } });
  const skipWarnId = uid('pause-skip-warn');
  const skipWarn = h('p', { class: 'pause-skip-warn', id: skipWarnId, attrs: { 'data-skip-warn': '' } });
  const skipBtn = h(
    'button',
    { class: 'btn btn-secondary btn-block', attrs: { type: 'button', 'data-action': 'pause-skip' } },
    icon('i-forward'),
    t('hud.skip.title'),
  );
  skipBtn.addEventListener('click', () => {
    if (skipBtn.getAttribute('aria-disabled') === 'true') return;
    actions.onSkip?.();
  });
  const skipRow = h('div', { class: 'pause-skip' }, skipBtn, skipReason, skipWarn);
  const cameraBtn = h(
    'button',
    { class: 'btn btn-secondary btn-block', attrs: { type: 'button', 'data-action': 'pause-camera' } },
    icon('i-camera'),
    t('hud.menu.resetCamera'),
  );
  cameraBtn.addEventListener('click', () => {
    actions.onResetCamera?.();
    status.classList.remove('is-error');
    setChildren(status, icon('i-ok', { size: 16 }), t('hud.menu.resetLive'));
  });
  cameraBtn.hidden = !actions.onResetCamera;
  const phoneRow = h('div', { class: 'stack pause-phone' }, skipRow, cameraBtn);
  const assist = assistRow((on) => {
    actions.setAssist(on);
    status.classList.remove('is-error');
    setChildren(status, icon('i-ok', { size: 16 }), t(on ? 'screens.pause.assistOn' : 'screens.pause.assistOff'));
  });
  assist.row.classList.add('pause-assist');
  const menuBtn = h('button', { class: 'btn btn-secondary btn-block', attrs: { type: 'button' }, on: { click: () => leave() } }, icon('i-home'), t('screens.pause.home'));
  const menuRow = h('div', {}, menuBtn);
  function leave(): void {
    const error = actions.onMenu();
    if (error !== null) confirmLeave(error);
  }
  /** The save before leaving failed: ask in place (focus on "Hủy"), as the Load screen does. */
  function confirmLeave(error: string): void {
    const cancel = h('button', { class: 'btn btn-secondary', attrs: { type: 'button' } }, t('screens.common.cancel'));
    const anyway = h('button', { class: 'btn btn-danger', attrs: { type: 'button' } }, icon('i-home'), t('screens.pause.homeAnyway'));
    const box = h(
      'div',
      { class: 'confirm', attrs: { role: 'group', 'aria-label': t('screens.pause.homeConfirm') } },
      h('p', {}, icon('i-warning'), t('screens.pause.homeLoss', { error })),
      cancel,
      anyway,
    );
    cancel.addEventListener('click', () => {
      setChildren(menuRow, menuBtn);
      menuBtn.focus();
    });
    anyway.addEventListener('click', () => actions.onMenu(true));
    setChildren(menuRow, box);
    cancel.focus();
  }
  const update = createDeliveryLine(actions.delivery ?? { ready: () => false, take: () => Promise.resolve(null) });
  const card = h(
    'div',
    { class: 'card w-pause' },
    h('h2', { id: titleId }, icon('i-pause', { size: 32 }), t('screens.pause.title')),
    sub,
    runRow,
    h(
      'div',
      { class: 'stack', attrs: { style: 'margin-top:var(--space-6)' } },
      // Keep going in this game: resume, save, settings.
      resume,
      moneyBtn,
      saveArea,
      phoneRow,
      h('button', { class: 'btn btn-secondary btn-block', attrs: { type: 'button' }, on: { click: () => actions.onSettings() } }, icon('i-settings'), t('screens.menu.settings')),
      assist.row,
      update.el,
      // Leaving the game sits on its own below a rule, away from the rest.
      h('hr', { class: 'stack-rule' }),
      menuRow,
    ),
    status,
  );
  const el = screenLayer(card, { variant: 'scrim', modal: true, label: t('screens.pause.title') });
  el.setAttribute('aria-labelledby', titleId);
  el.removeAttribute('aria-label');
  return {
    el,
    showUpdate: () => update.sync(),
    onShow: () => {
      update.sync();
      sub.textContent = actions.subtitle();
      const run = actions.run?.() ?? null;
      runSeed = run?.seed ?? null;
      runRow.hidden = !run || !(run.sandbox || run.custom);
      // A no-break space before each "·", so a wrapped line never starts with it.
      runText.textContent = run ? t('screens.pause.run', { seed: String(run.seed), label: run.label }).replaceAll(' · ', '\u00a0· ') : '';
      moneyBtn.hidden = !run?.sandbox;
      const skip = actions.onSkip ? (actions.skip?.() ?? null) : null;
      skipRow.hidden = skip === null;
      skipReason.textContent = skip?.reason ?? '';
      skipReason.hidden = !skip?.reason;
      const warning = skip?.reason ? null : (skip?.warning ?? null);
      setChildren(skipWarn, ...(warning ? [icon('i-warning', { size: 16 }), warning] : []));
      skipWarn.hidden = !warning;
      if (skip?.reason) {
        skipBtn.setAttribute('aria-disabled', 'true');
        skipBtn.setAttribute('aria-describedby', skipReasonId);
      } else {
        skipBtn.removeAttribute('aria-disabled');
        if (warning) skipBtn.setAttribute('aria-describedby', skipWarnId);
        else skipBtn.removeAttribute('aria-describedby');
      }
      status.textContent = '';
      status.classList.remove('is-error');
      setChildren(saveArea, saveRow);
      setChildren(menuRow, menuBtn);
      assist.sync(actions.assist());
    },
    initialFocus: () => resume,
    onEscape: () => {
      actions.onResume();
      return true;
    },
  };
}
