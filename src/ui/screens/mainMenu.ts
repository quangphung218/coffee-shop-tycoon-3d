import { listSlotSummaries, slotMoment, type SaveSlot, type SlotInfo } from '../../save/slots';
import { isPersistentStorage, type StorageLike } from '../../save/storage';
import { VERSION_LABEL } from '../../version';
import { showBusy } from '../core/busy';
import { h, uid } from '../core/dom';
import { formatClock } from '../core/format';
import { t } from '../core/i18n';
import { icon } from '../core/icons';
import { keyHint } from '../core/keyHint';
import { SceneGate } from '../core/sceneGate';
import { screenLayer, type Screen } from '../core/screens';
import { localDateKey } from '../core/today';

/** Cup mascot from design/t237-cartoon (#mascot); the #boot screen in index.html draws the same cup. */
const MASCOT_SVG =
  '<svg class="logo-mark" viewBox="0 0 96 96" aria-hidden="true" focusable="false">' +
  '<path class="m-ln m-steam" d="M34 24c-5-5 5-8 0-14M48 22c-5-5 5-8 0-14M62 24c-5-5 5-8 0-14"/>' +
  '<ellipse class="m-saucer m-o" cx="46" cy="84" rx="38" ry="8"/>' +
  '<path class="m-ln" d="M72 44h6a10 10 0 0 1 0 20h-8"/>' +
  '<path class="m-cup m-o" d="M18 36h56v20a28 28 0 0 1-56 0z"/>' +
  '<ellipse class="m-coffee m-o" cx="46" cy="36" rx="28" ry="7"/>' +
  '<circle class="m-ink" cx="36" cy="55" r="4"/><circle class="m-ink" cx="56" cy="55" r="4"/>' +
  '<circle class="m-cheek" cx="28" cy="63" r="4.5"/><circle class="m-cheek" cx="64" cy="63" r="4.5"/>' +
  '<path class="m-ln" d="M40 63q6 7 12 0"/>' +
  '</svg>';

/** Decorative cup mascot for the logo. */
export function mascot(): SVGSVGElement {
  const t = document.createElement('template');
  t.innerHTML = MASCOT_SVG;
  return t.content.firstElementChild as SVGSVGElement;
}

/** Shown on the Main Menu and Ván mới when the browser blocks storage and saves live in memory only (#85). */
/** The storage warning line: a warning icon and the blocked-storage text. */
export function storageBlockedLine(): HTMLElement {
  return h('p', { class: 'hint', attrs: { role: 'note', 'data-storage-warning': '' } }, icon('i-warning', { size: 16 }), t('screens.menu.storageBlocked'));
}

/** The player's language did not load (#191): the menu is in Vietnamese, this line in both languages. */
function languageFailedLine(): HTMLElement {
  return h('p', { class: 'hint', attrs: { role: 'alert', 'data-language-failed': '' } }, icon('i-warning', { size: 16 }), t('screens.menu.languageFailed'));
}

export interface MainMenuActions {
  onContinue(slot: SaveSlot): void;
  onNewGame(): void;
  onLoad(): void;
  onSettings(): void;
  /** "Tải lại" on the line about a newer build (#193). */
  onUpdate?(): void;
}

export interface MainMenu extends Screen {
  /** A newer build is ready (#193): says so under the buttons, with "Tải lại". */
  showUpdate(): void;
}

/** Most recently saved slot that loads cleanly, or null. */
export function latestSave(slots: readonly SlotInfo[]): SlotInfo | null {
  let best: SlotInfo | null = null;
  for (const s of slots) {
    if (s.empty || s.error) continue;
    if (!best || (s.savedAt ?? 0) > (best.savedAt ?? 0)) best = s;
  }
  return best;
}

/** Days in the daily gift cycle (GIFT_REWARDS in src/sim/data/retention.ts, not imported to keep the sim out of the main chunk). */
const GIFT_DAYS = 7;

/** Days since 1970-01-01 of a 'YYYY-MM-DD' key; NaN when it is not one. */
function dayNumber(key: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000 : NaN;
}

/**
 * Streak day of the daily gift the slot can claim on `today` ('YYYY-MM-DD'),
 * or null when it was claimed today or the clock went back (as giftPreview in
 * src/sim/retention.ts): the next day of the streak after yesterday's gift, else 1.
 */
export function pendingGiftDay(slot: SlotInfo, today: string): number | null {
  const now = dayNumber(today);
  if (Number.isNaN(now)) return null;
  const last = slot.giftLastDate ? dayNumber(slot.giftLastDate) : NaN;
  if (Number.isNaN(last)) return 1;
  if (now <= last) return null;
  return now === last + 1 ? ((slot.giftStreak ?? 0) % GIFT_DAYS) + 1 : 1;
}

/** A Main Menu button label: one line at every width (UX-309), the detail beside it wraps instead. */
function menuLabel(text: string): HTMLElement {
  return h('span', { class: 'btn-label', text });
}

/** Phases with the doors open (clock.ts isOpen), kept here so the menu loads without the sim. */
const OPEN_PHASES: ReadonlySet<string> = new Set(['opening', 'peak', 'closing']);

/**
 * Under "Tiếp tục": "Quán · Ngày 3", or "Quán · Ngày 3 · 12:30 · đang mở cửa"
 * for a save made with the doors open, so the player knows they land mid-day (UX-215).
 * A no-break space goes before each "·", so a wrapped line never starts with
 * it (the column is narrow on a phone, #140).
 */
export function continueDetailText(slot: Pick<SlotInfo, 'shopName' | 'day'>, moment: { phase: string; minute: number } | null = null): string {
  const parts = [slot.shopName ?? '', t('screens.common.day', { day: slot.day ?? 1 })];
  if (moment && OPEN_PHASES.has(moment.phase)) parts.push(formatClock(moment.minute), t('screens.menu.openNow'));
  return parts.join('\u00a0· ');
}

/**
 * Main Menu: Tiếp tục (only with a save, with "Quà ngày N đang chờ" under it
 * while that save's daily gift is unclaimed today), Ván mới, Tải game, Cài đặt.
 * "Tải game" always opens (#172): with no save, a line under it says that
 * Nhập file is there. ↑ ↓ move between the buttons.
 */
export function createMainMenu(storage: StorageLike, actions: MainMenuActions, scene: SceneGate = new SceneGate(), notes: { languageFailed?: boolean } = {}): MainMenu {
  const reasonId = uid('r-noload');
  let continueSlot: SaveSlot | null = null;

  const continueDetail = h('span', { class: 'btn-sm-text' });
  const continueBtn = h(
    'button',
    {
      class: 'btn btn-primary btn-lg btn-block',
      attrs: { type: 'button' },
      on: { click: () => scene.enter(continueBtn, () => continueSlot && actions.onContinue(continueSlot)) },
    },
    icon('i-speed-1'),
    menuLabel(t('screens.menu.continue')),
    continueDetail,
  );
  // Continuing drops straight into the shop, so the tap waits for the 3D scene.
  scene.bind(continueBtn);
  const giftId = uid('r-gift');
  const giftLine = h('p', { class: 'card-sub', id: giftId, attrs: { 'data-menu-line': 'gift' } });
  const continueRow = h('div', {}, continueBtn, giftLine);
  const newBtn = h('button', { class: 'btn btn-lg btn-block', attrs: { type: 'button' }, on: { click: () => actions.onNewGame() } }, icon('i-sparkle'), menuLabel(t('screens.menu.newGame')));
  const loadBtn = h(
    'button',
    {
      class: 'btn btn-secondary btn-lg btn-block',
      attrs: { type: 'button', 'data-action': 'load' },
      on: { click: () => actions.onLoad() },
    },
    icon('i-load'),
    menuLabel(t('screens.menu.load')),
  );
  // #172: never locked, so a browser with no save still reaches Nhập file; the line says so.
  const loadReason = h('p', { class: 'reason', id: reasonId }, icon('i-info', { size: 16 }), t('screens.menu.noSaves'));
  const settingsBtn = h(
    'button',
    { class: 'btn btn-secondary btn-lg btn-block', attrs: { type: 'button' }, on: { click: () => actions.onSettings() } },
    icon('i-settings'),
    menuLabel(t('screens.menu.settings')),
  );

  const list = h('div', { class: 'menu-list' }, continueRow, newBtn, h('div', {}, loadBtn, loadReason), settingsBtn);
  list.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const buttons = [...list.querySelectorAll<HTMLButtonElement>('button')].filter((b) => !b.hidden);
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = buttons[(i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length];
    e.preventDefault();
    next?.focus();
  });

  // #193: under the buttons, so it does not push one away from a tap when it comes in.
  // Outside `list`: ↑ ↓ keep to the four buttons, Tab reaches this one.
  const updateText = h('span', { attrs: { role: 'status', 'data-text': t('screens.update.ready') } });
  const updateLine = h(
    'div',
    { class: 'menu-update', attrs: { 'data-menu-line': 'update' } },
    icon('i-sparkle'),
    updateText,
    h('button', { class: 'btn btn-secondary', attrs: { type: 'button', 'data-action': 'update' }, on: { click: onUpdate } }, icon('i-retry'), t('screens.update.reload')),
  );
  function onUpdate(this: HTMLButtonElement): void {
    showBusy(this, t('screens.update.reloading'));
    actions.onUpdate?.();
  }
  updateLine.hidden = true;

  // Saves live in memory only: say so above the foot (#85).
  const persistent = isPersistentStorage(storage);
  const card = h(
    'nav',
    { class: 'card w-menu', attrs: { 'aria-label': t('screens.menu.title') } },
    h(
      'div',
      { class: 'logo' },
      mascot(),
      h('div', {}, h('h1', { class: 'logo-title', text: 'Coffee Shop Tycoon 3D' }), h('p', { class: 'card-sub', text: t('screens.menu.tagline') })),
    ),
    // Above the buttons: on a short phone the card's end is below the fold.
    notes.languageFailed ? languageFailedLine() : null,
    list,
    h('div', { class: 'menu-status' }, updateLine, scene.statusLine()),
    persistent ? null : storageBlockedLine(),
    h(
      'div',
      { class: 'menu-foot' },
      keyHint(h('span', {}, h('kbd', { text: '↑' }), ' ', h('kbd', { text: '↓' }), ` ${t('screens.menu.keyMove')} · `, h('kbd', { text: 'Enter' }), ` ${t('screens.menu.keySelect')}`)),
      h('span', { class: 'app-version', text: VERSION_LABEL }),
    ),
  );
  const el = screenLayer(card, { variant: 'menu', label: t('screens.menu.title') });

  function refresh(): void {
    const slots = listSlotSummaries(storage);
    const latest = latestSave(slots);
    continueSlot = latest?.slot ?? null;
    continueBtn.hidden = !latest;
    continueRow.hidden = !latest;
    continueDetail.textContent = latest ? continueDetailText(latest, slotMoment(latest.slot, storage)) : '';
    const gift = latest ? pendingGiftDay(latest, localDateKey()) : null;
    giftLine.textContent = gift === null ? '' : t('screens.menu.gift', { day: gift });
    giftLine.hidden = gift === null;
    if (gift === null) continueBtn.removeAttribute('aria-describedby');
    else continueBtn.setAttribute('aria-describedby', giftId);
    // "Ván mới" is the main action until there is something to continue.
    newBtn.className = `btn ${latest ? 'btn-secondary' : 'btn-primary'} btn-lg btn-block`;
    const hasAny = slots.some((s) => !s.empty);
    if (hasAny) loadBtn.removeAttribute('aria-describedby');
    else loadBtn.setAttribute('aria-describedby', reasonId);
    loadReason.hidden = hasAny;
  }

  return {
    el,
    onShow: refresh,
    showUpdate() {
      updateLine.hidden = false;
      updateText.textContent = t('screens.update.ready');
    },
    initialFocus: () => (continueBtn.hidden ? newBtn : continueBtn),
  };
}
