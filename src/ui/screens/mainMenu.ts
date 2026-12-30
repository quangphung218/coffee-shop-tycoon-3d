import { listSlotSummaries, slotMoment, type SaveSlot, type SlotInfo } from '../../save/slots';
import { isPersistentStorage, type StorageLike } from '../../save/storage';
import { VERSION_LABEL } from '../../version';
import { createDeliveryLine, type Delivery } from '../core/deliveryLine';
import { h, uid } from '../core/dom';
import { formatClock } from '../core/format';
import { t } from '../core/i18n';
import { icon } from '../core/icons';
import { keyHint } from '../core/keyHint';
import { SceneGate } from '../core/sceneGate';
import { screenLayer, type Screen } from '../core/screens';
import { OPENING } from '../core/openingSwitch';
import { SHOP_NAME_MAX, nameError, validateShopName } from '../core/shopName';
import { localDateKey } from '../core/today';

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
  /** "Mở cửa": a new game on Normal with this shop name (#263). */
  onOpen?(shopName: string): void;
  /** The name for the shop's sign: as the player types it, or the one of the save "Tiếp tục" opens. */
  onName?(name: string): void;
  onNewGame(): void;
  onLoad(): void;
  onSettings(): void;
  /** The newer build that waits, for the line "Có hàng mới về" (#193, #265). */
  delivery?: Delivery;
  /** Height of the card and that line together, px, while the line shows (#265). */
  onHeight?(px: number): void;
}

export interface MainMenu extends Screen {
  /** A newer build is ready (#193): says so by the card, with "Nhận hàng". */
  showUpdate(): void;
  /** The name typed on the card of a new player; null while the card shows a save. */
  draftName(): string | null;
  /** The name as it was changed on Ván mới. */
  setDraftName(name: string): void;
}

export interface MainMenuNotes {
  languageFailed?: boolean;
  /** A name typed before the menu was built again in another language. */
  name?: string | null;
  /** The card of a return visit (#263), with the street view. */
  opening?: boolean;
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
 * Main Menu, one paper card under the shop front (#263). A new player names
 * the shop and presses "Mở cửa": a game on Normal; "Chọn độ khó" goes on to
 * Ván mới with that name. With a save the card has Tiếp tục (with "Quà ngày N
 * đang chờ" under it while that save's daily gift is unclaimed today), Tải
 * game, Ván mới and Cài đặt. "Tải game" always opens (#172): with no save it
 * says that Nhập file is there. ↑ ↓ move between the buttons.
 */
export function createMainMenu(storage: StorageLike, actions: MainMenuActions, scene: SceneGate = new SceneGate(), notes: MainMenuNotes = {}): MainMenu {
  const reasonId = uid('r-noload');
  const titleId = uid('menu-title');
  const errId = uid('menu-name-err');
  let continueSlot: SaveSlot | null = null;
  const returnCard = notes.opening ?? OPENING;
  /** No save to go on with: the card asks for a name. */
  let isNew = true;

  const title = h('h2', { class: 'menu-title', id: titleId });
  const line = h('p', { class: 'card-sub menu-line' });
  const small = (text: string, action: string, run: () => void): HTMLButtonElement =>
    h('button', { class: 'btn btn-secondary', attrs: { type: 'button', 'data-action': action }, on: { click: run } }, menuLabel(text));

  const continueDetail = h('span', { class: 'btn-sm-text' });
  const continueBtn = h(
    'button',
    {
      class: 'btn btn-primary btn-lg btn-block',
      attrs: { type: 'button', 'data-action': 'continue' },
      on: { click: () => scene.enter(continueBtn, () => continueSlot && actions.onContinue(continueSlot)) },
    },
    icon('i-speed-1'),
    menuLabel(t(returnCard ? 'screens.menu.enter' : 'screens.menu.continue')),
    continueDetail,
  );
  // Continuing drops straight into the shop, so the tap waits for the 3D scene.
  scene.bind(continueBtn);
  const giftId = uid('r-gift');
  const giftLine = h('p', { class: 'card-sub', id: giftId, attrs: { 'data-menu-line': 'gift' } });
  const continueRow = h('div', {}, continueBtn, giftLine);

  const nameInput = h('input', {
    class: 'input',
    attrs: { type: 'text', name: 'menu-shop-name', maxlength: SHOP_NAME_MAX, autocomplete: 'off', enterkeyhint: 'go', 'aria-labelledby': titleId },
    props: { value: notes.name ?? t('screens.newGame.defaultName') },
  });
  const nameErr = h('span', { class: 'error-msg', id: errId, hidden: true }, icon('i-error', { size: 16 }), t('screens.newGame.error', { message: nameError() }));
  const setNameError = (bad: boolean): void => {
    nameErr.hidden = !bad;
    if (bad) {
      nameInput.setAttribute('aria-invalid', 'true');
      nameInput.setAttribute('aria-describedby', errId);
    } else {
      nameInput.removeAttribute('aria-invalid');
      nameInput.removeAttribute('aria-describedby');
    }
  };
  nameInput.addEventListener('input', () => {
    if (!nameErr.hidden && validateShopName(nameInput.value) === null) setNameError(false);
    actions.onName?.(nameInput.value);
  });
  /** The name as it may go on the sign; null, with the error shown, when it may not. */
  function goodName(): string | null {
    const bad = validateShopName(nameInput.value) !== null;
    setNameError(bad);
    if (bad) nameInput.focus();
    return bad ? null : nameInput.value.trim();
  }
  const openBtn = h(
    'button',
    {
      class: 'btn btn-primary btn-lg btn-block',
      attrs: { type: 'button', 'data-action': 'open-shop' },
      on: {
        click: () => {
          if (scene.state.status === 'error' || goodName() === null) return;
          // Read again when the door opens: the player may have typed on.
          scene.enter(openBtn, () => {
            const name = goodName();
            if (name !== null) actions.onOpen?.(name);
          });
        },
      },
    },
    menuLabel(t('screens.menu.open')),
  );
  scene.bind(openBtn);
  nameInput.addEventListener('keydown', (e) => {
    // Not the Enter that ends a word in an input method (Telex, VNI).
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    openBtn.click();
  });
  const nameRow = h('div', { class: 'menu-name' }, nameInput, nameErr, openBtn);

  const difficultyBtn = small(t('screens.menu.difficulty'), 'difficulty', () => actions.onNewGame());
  const loadBtn = small(t('screens.menu.load'), 'load', () => actions.onLoad());
  const loadLabel = loadBtn.querySelector('.btn-label')!;
  const newBtn = small(t(returnCard ? 'screens.menu.newShop' : 'screens.menu.newGame'), 'new-game', () => actions.onNewGame());
  const settingsBtn = small(t('screens.menu.settings'), 'settings', () => actions.onSettings());
  const settingsIcon = h(
    'button',
    { class: 'icon-btn', attrs: { type: 'button', 'data-action': 'settings', 'aria-label': t('screens.menu.settings'), title: t('screens.menu.settings') }, on: { click: () => actions.onSettings() } },
    icon('i-settings'),
  );
  // #172: never locked, so a browser with no save still reaches Nhập file; read out with the button.
  const loadReason = h('p', { class: 'sr-only', id: reasonId, text: t('screens.menu.noSaves') });

  const list = h('div', { class: 'menu-list' }, continueRow, nameRow, h('div', { class: 'menu-small' }, difficultyBtn, loadBtn, newBtn, settingsBtn), loadReason);
  list.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const buttons = [...list.querySelectorAll<HTMLButtonElement>('button')].filter((b) => !b.closest('[hidden]'));
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = buttons[(i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length];
    e.preventDefault();
    next?.focus();
  });

  // #193: over the card (under the buttons on a wide screen), so it pushes none away from a tap when it comes in.
  // Outside `list`: ↑ ↓ keep to the menu's buttons, Tab reaches this one.
  const delivery = actions.delivery ?? { ready: () => false, take: () => Promise.resolve(null) };
  const update = createDeliveryLine(delivery);
  // As high as the higher of its two lines, shown or not.
  const status = h('div', { class: 'menu-status' }, update.el, scene.statusLine());

  // Saves live in memory only: say so above the foot (#85).
  const persistent = isPersistentStorage(storage);
  const card = h(
    'nav',
    { class: 'card w-menu', attrs: { 'aria-label': t('screens.menu.title') } },
    h('h1', { class: 'sr-only', text: 'Coffee Shop Tycoon 3D' }),
    h('div', { class: 'menu-head' }, h('div', {}, title, line), settingsIcon),
    // Above the buttons: on a short phone the card's end is below the fold.
    notes.languageFailed ? languageFailedLine() : null,
    list,
    status,
    persistent ? null : storageBlockedLine(),
    h(
      'div',
      { class: 'menu-foot' },
      keyHint(h('span', {}, h('kbd', { text: '↑' }), ' ', h('kbd', { text: '↓' }), ` ${t('screens.menu.keyMove')} · `, h('kbd', { text: 'Enter' }), ` ${t('screens.menu.keySelect')}`)),
      h('span', { class: 'app-version', text: VERSION_LABEL }),
    ),
  );
  const el = screenLayer(card, { variant: 'menu', label: t('screens.menu.title') });

  /** Says how high the card reaches with "Có hàng mới về" over it (#265): the street keeps its box in view. On a screen held upright the line is over the card, offsetTop below 0. A hidden menu says nothing. */
  const measure = (): void => {
    if (delivery.ready() && card.offsetHeight > 0) actions.onHeight?.(card.offsetHeight + Math.max(0, -status.offsetTop));
  };
  if (typeof ResizeObserver === 'function') {
    const seen = new ResizeObserver(measure);
    seen.observe(card);
    seen.observe(status);
  }

  function refresh(): void {
    update.sync();
    const slots = listSlotSummaries(storage);
    const latest = latestSave(slots);
    isNew = !latest;
    continueSlot = latest?.slot ?? null;
    const moment = latest ? slotMoment(latest.slot, storage) : null;
    const open = moment !== null && OPEN_PHASES.has(moment.phase);
    if (!latest) title.textContent = t('screens.menu.nameTitle');
    else if (!returnCard) title.textContent = 'Coffee Shop Tycoon 3D';
    else title.textContent = [t('screens.common.day', { day: latest.day ?? 1 }), ...(open ? [formatClock(moment.minute)] : [])].join(', ');
    // Outside opening hours nobody waits: the name of the shop.
    line.textContent = !latest ? '' : !returnCard ? t('screens.menu.tagline') : open ? t('screens.menu.guestsWait') : (latest.shopName ?? '');
    if (returnCard && open) line.append(h('span', { class: 'menu-line-shop', text: ` · ${latest!.shopName ?? ''}` }));
    line.hidden = isNew;
    continueBtn.hidden = continueRow.hidden = isNew;
    nameRow.hidden = openBtn.hidden = settingsIcon.hidden = difficultyBtn.hidden = !isNew;
    newBtn.hidden = settingsBtn.hidden = isNew;
    loadLabel.textContent = t(isNew ? 'screens.menu.openSaved' : returnCard ? 'screens.menu.otherShops' : 'screens.menu.load');
    setNameError(false);
    continueDetail.textContent = latest && !returnCard ? continueDetailText(latest, moment) : '';
    continueDetail.hidden = continueDetail.textContent === '';
    const gift = latest ? pendingGiftDay(latest, localDateKey()) : null;
    giftLine.textContent = gift === null ? '' : t('screens.menu.gift', { day: gift });
    giftLine.hidden = gift === null;
    if (gift === null) continueBtn.removeAttribute('aria-describedby');
    else continueBtn.setAttribute('aria-describedby', giftId);
    const hasAny = slots.some((s) => !s.empty);
    if (hasAny) loadBtn.removeAttribute('aria-describedby');
    else loadBtn.setAttribute('aria-describedby', reasonId);
    loadReason.hidden = hasAny;
    actions.onName?.(latest ? (latest.shopName ?? '') : nameInput.value);
  }

  return {
    el,
    onShow: refresh,
    showUpdate: () => {
      update.sync();
      // Its room was kept, so no size changes.
      measure();
    },
    setDraftName: (name) => {
      if (!isNew) return;
      nameInput.value = name;
      actions.onName?.(name);
    },
    draftName: () => (isNew ? nameInput.value : null),
    // Not the name field: it would bring up the keyboard of a phone over the shop.
    initialFocus: () => (isNew ? openBtn : continueBtn),
  };
}
