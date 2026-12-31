import { appendPlayLog, type PlayLogAnswer, type PlayLogKind, type PlayLogPhase } from '../../save/playlog';
import { isAutosaveSlot, latestLineConsent, newRunId, openSave, saveGame, slotConsent, slotText, writeLine, type LineParent, type ManualSlot, type SaveError, type SaveSlot } from '../../save/save';
import { isValidState, lineSlot } from '../../save/slots';
import { isPersistentStorage } from '../../save/storage';
import type { GameSpeed, Settings } from '../../save/settings';
import { dispatch as simDispatch } from '../../sim';
import { isOpen } from '../../sim/clock';
import { skipBlockedMessage, skipFrame, skipWarningMessage } from '../../sim/skip';
import { isSandbox } from '../../sim/custom';
import { createNewGame as createGameState } from '../../sim/state';
import type { Command, GameEvent, GameState, NamedGuestId } from '../../sim/types';
import { setAnalyticsConsent, wireAnalytics } from '../analyticsEvents';
import { formatMessage } from '../../i18n/format';
import { h, isTyping } from '../core/dom';
import { tapWords } from '../core/keyHint';
import { currentLocale, t } from '../core/i18n';
import { newestLines } from '../core/playerNotes';
import { namedGuestName } from '../core/guestNames';
import { messageLine, runSetupName } from '../core/names';
import { objectIcon } from '../core/objectIcons';
import { objectInText } from '../core/objectNames';
import { icon } from '../core/icons';
import { formatClock } from '../core/format';
import type { Refusal } from '../core/deliveryLine';
import { Toasts, type ToastInput } from '../core/toast';
import { createHighExpiryWatch, highExpiryToast, isExpiryNotify } from '../highExpiry';
import { HIRED_STOCK_TOAST, hiredStockToast, moreStockHelps, resetRegularToasts, toastForEvent, uniformUnlockToast, weekChallengeToast } from '../hud/events';
import { createHud, HUD_SPEEDS, type Hud } from '../hud/hud';
import { phaseLabelAt } from '../core/phase';
import { createCarryHint } from '../hud/carryHint';
import { createGuestTags } from '../hud/guestTags';
import { createHireTip, HIRE_TOAST_MS } from '../hud/hireTip';
import { createServeHints } from '../hud/serveHints';
import { createServeNext, SERVE_NEXT_CODE } from '../hud/serveNext';
import { focusCandidates, revealHired } from '../panels/staff';
import { focusFriend, focusRegular, focusRestock, revealFriend, revealRegular } from '../panels/tasks';
import { registerPrepPanels } from '../panels';
import { createDailyReport, registerReviewsPanel, REVIEWS_PANEL_ID, type DailyReportView, type SaveStatus } from '../report';
import { listPanels } from '../hud/panels';
import { createBankrupt, latestPlayableSave } from './bankrupt';
import { createDelivery, type DeliveryScreen } from './delivery';
import { createLoadGame } from './loadGame';
import type { GameMount, MenuShell, Morning, ShellOptions, ShellScreen } from './menuShell';
import { createNewGame } from './newGame';
import { slotOverwrite } from '../core/overwrite';
import { createPause, type Overwrite } from './pause';
import { createWeekEnd } from './weekEnd';
import { APP_VERSION } from '../../version';

export interface Shell {
  /** Running game, or null on the main menu. */
  readonly state: GameState | null;
  readonly settings: Settings;
  /** Visible full-screen layer, or null during gameplay. */
  readonly screen: ShellScreen | null;
  readonly hud: Hud;
  /** Daily Report overlay, shown in the report phase when no other screen is up. */
  readonly report: DailyReportView;
  readonly toasts: Toasts;
  /** Single entry for player commands from the UI and scene picking. */
  dispatch(cmd: Command): boolean;
  /** Per-frame UI refresh. */
  update(): void;
  /** Toasts and autosave for this frame's events; the caller clears the queue. */
  handleEvents(events: readonly GameEvent[]): void;
  /**
   * `from` is the slot the game was loaded from (a new run has none), `text`
   * the exact bytes it was read from (read again from the slot when omitted).
   */
  startGame(state: GameState, from?: SaveSlot, text?: string): void;
  showMenu(): void;
  openPause(): void;
  dispose(): void;
  /** "Tua đến lúc đóng cửa" is running (#132): the frame loop calls skipFrame in place of step and leaves the 3D world alone. */
  readonly skipping: boolean;
  /** Starts a skip; when the day cannot be skipped, toasts why and returns false. */
  startSkip(): boolean;
  /** One frame of the skip, about SKIP_FRAME_MS of sim work; ends the skip once the shop has closed. */
  skipFrame(now?: () => number): void;
}

/** Sim work per frame during a skip, ms: leaves room for the HUD and the browser in a 16 ms frame on a slow phone. */
export const SKIP_FRAME_MS = 8;
// The exported texts below are Vietnamese, for tests; the game calls t() with their keys.
export const SKIP_OVERLAY_TEXT = formatMessage('vi', 'screens.game.skipping');

const SPEEDS: readonly GameSpeed[] = [1, 2, 4, 8];
/** Set once the day-2 speed hint was shown. */
export const SPEED_HINT_KEY = 'cst3d:hint:speed';
export const SPEED_HINT = formatMessage('vi', 'screens.game.speedHint');
/** The speed hint's button: switches to 2x at once. */
export const SPEED_HINT_ACTION = formatMessage('vi', 'screens.game.speedHintAction');
/** Key of the toast of an object a named guest gave (#257). */
const GUEST_GIFT_TOAST = 'guest-gift';
/** Added once per run to the first "Khách bỏ đi" toast. */
export const ANGRY_HINT = formatMessage('vi', 'screens.game.angryHint', tapWords());
/** The same line on day 1, which teaches self-service: no hiring yet (UX-501). */
export const ANGRY_HINT_DAY1 = formatMessage('vi', 'screens.game.angryHintDay1', tapWords());
/** Day 1: the "Khách bỏ đi" toast hides by itself after this long (UX-306). */
export const DAY1_WALKOUT_TOAST_MS = 6000;
/** A save refused because the running game holds values a save cannot (#86); the slot keeps its last good save. */
export const INVALID_SAVE = formatMessage('vi', 'screens.game.invalidSave');
/** An autosave the browser refused for lack of room (#120): every key stays as it was. */
export const QUOTA_SAVE = formatMessage('vi', 'screens.game.quotaSave');
/** The regular milestone toast's button (UX-310). */
export const MILESTONE_ACTION = formatMessage('vi', 'screens.game.milestoneAction');

/** "Bộ nhớ…" → "bộ nhớ…", for a reason placed after a colon. */
const lowerFirst = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * The game part of the overlay UI on top of the menu shell: new game, load,
 * pause, week end, HUD, Daily Report and toasts, plus the keyboard shortcuts
 * (Space, 1/2/3/4, Home, F to serve, Esc to pause). Builds its DOM now; call
 * `base.attachGame(game)` to route the menu's buttons and keys to it.
 */
export function mountGame(base: MenuShell, options: ShellOptions): Shell & GameMount {
  const { root, storage, scene, screens } = base;
  let state: GameState | null = null;
  const toasts = new Toasts();
  // #193: set once a newer build is ready. The shop offers it only between two days (#265, leaveReport).
  let takeUpdate: ((morning: Morning | null) => Promise<Refusal | null>) | null = null;
  /** What that build says about itself, asked for while the player reads the report: its worker may take a second. */
  let news: Promise<{ notes: unknown; kept: boolean | undefined }> | null = null;
  async function askNews(): Promise<{ notes: unknown; kept: boolean | undefined }> {
    const [notes, kept] = await Promise.all([options.updateNotes?.().catch(() => undefined), options.updateKept?.().catch(() => undefined)]);
    return { notes, kept };
  }
  const serveHints = createServeHints(storage, options.locateHint);
  // #246: name tags and the line of guests who come back.
  // #257: the toast of an object a guest gave comes once the guest's line has gone.
  const guestTags = createGuestTags(options.locateGuest, undefined, {
    onGiven: (guest) =>
      toasts.show({
        key: GUEST_GIFT_TOAST,
        level: 'success',
        art: () => objectIcon(guest),
        title: t('hud.toast.guestGift', { name: namedGuestName(guest), gift: objectInText(guest) }),
        action: { label: t('screens.game.milestoneAction'), name: 'guest-story', run: () => showFriend(guest) },
      }),
    toastUp: () => toasts.shows(GUEST_GIFT_TOAST),
  });
  // Up to this width an open panel covers the shop from side to side (ui.css, `#ui > .panel`).
  const phone = typeof matchMedia === 'function' ? matchMedia('(max-width: 640px)') : null;
  // #239: after the first four lessons, one toast that a Barista can be hired today.
  const hireTip = createHireTip(storage, toasts, () => {
    hud.openPanel('staff');
    if (hud.openPanelId === 'staff') focusCandidates(hud.panelEl);
  });
  /** Cash when the "Nhập thêm hàng" toast (#239) was last checked; null with no such toast. */
  let stockToastCash: number | null = null;
  /** Closes that toast, shown or waiting its turn, once the player stocked up another way or guests stop coming. */
  function checkStockToast(s: GameState): void {
    if (stockToastCash === null) return;
    // Buying takes cash, so the restock sum is worked out only then.
    const open = s.phase === 'opening' || s.phase === 'peak';
    if (open && (s.money >= stockToastCash || moreStockHelps(s))) {
      stockToastCash = s.money;
      return;
    }
    toasts.dismiss(HIRED_STOCK_TOAST);
    stockToastCash = null;
  }
  function showRestock(): void {
    hud.openPanel('tasks');
    if (hud.openPanelId === 'tasks') focusRestock(hud.panelEl);
  }
  // E-30: one pill a day for a brewed drink nobody carries (tap carries it).
  const carryHint = createCarryHint((cmd) => dispatch(cmd));
  // #87: the next serving job by keyboard (F, or a button that shows on focus).
  const serveNext = createServeNext(() => state, (cmd) => dispatch(cmd));
  let angryHinted = false;
  // T-117: which High ran out comes from highPriceEndedDay / highWageEndedDay, not the notify text.
  const highExpiry = createHighExpiryWatch();
  // Anonymous counts (E-23): consent comes from the save; until the player
  // chose this session, the newest autosave's choice applies.
  const tracking = wireAnalytics(options.analytics);
  if (tracking.analytics.consent() === 'unasked') tracking.setConsent(latestLineConsent(storage));
  // Set once the player answered this session (report strip, Settings): a loaded slot no longer overrides it.
  let consentChosen = false;

  function dispatch(cmd: Command): boolean {
    if (!state || !simDispatch(state, cmd)) return false;
    tracking.onCommand(cmd, state);
    serveHints.onCommand(cmd);
    // The speed picked on the HUD (buttons or 1/2/3/4) is the next run's speed too.
    if (cmd.type === 'set_speed' && SPEEDS.includes(cmd.speed as GameSpeed) && cmd.speed !== base.settings.gameSpeed) {
      base.changeSettings({ gameSpeed: cmd.speed as GameSpeed });
    }
    return true;
  }

  // Day 2, once per browser: the day at 1x is long on a phone.
  function hintSpeed(): void {
    if (!state || state.day !== 2 || state.speed !== 1) return;
    try {
      if (storage.getItem(SPEED_HINT_KEY) !== null) return;
      storage.setItem(SPEED_HINT_KEY, '1');
    } catch {
      return;
    }
    toasts.show({ level: 'info', icon: 'i-speed-2', title: t('screens.game.speedHint'), action: { label: t('screens.game.speedHintAction'), run: () => dispatch({ type: 'set_speed', speed: 2 }) } });
  }

  // UX-310: Việc panel with the regular's book page open, focus on its row (which scrolls it into view).
  function showRegular(regularId: string, milestone = 0): void {
    revealRegular(regularId, milestone);
    hud.openPanel('tasks');
    if (hud.openPanelId === 'tasks') focusRegular(hud.panelEl, regularId);
    else revealRegular(null);
  }

  /** #257: Việc panel with the story of the object this guest gave open, focus on its row. */
  function showFriend(guest: NamedGuestId): void {
    revealFriend(guest);
    hud.openPanel('tasks');
    if (hud.openPanelId === 'tasks') focusFriend(hud.panelEl, guest);
    else revealFriend(null);
  }

  // Anonymous play log (save/playlog.ts): one random id per run, and only the
  // running game's day, phase and minute plus the real time.
  let runId: string | null = null;
  function logPlay(kind: PlayLogKind, phase?: PlayLogPhase, answer?: PlayLogAnswer): void {
    if (!state || runId === null) return;
    appendPlayLog({ v: 1, run: runId, kind, day: state.day, phase: phase ?? state.phase, minute: state.minute, at: Date.now(), ...(answer ? { answer } : {}) }, storage);
  }
  // Leaving from the week-end screen is logged as 'week_end', not the day's last phase.
  function leavePhase(): PlayLogPhase | undefined {
    return screens.covered === 'weekEnd' ? 'week_end' : undefined;
  }

  const buildHud = (): Hud => createHud({
    dispatch: (cmd) => (cmd.type === 'next_day' ? leaveReport() : dispatch(cmd)),
    getState: () => state,
    onPause: () => openPause(),
    onSettings: () => base.openSettings(),
    onResetCamera: () => options.onResetCamera?.(),
    previewStyle: (slot, id) => options.previewStyle?.(slot, id),
    onSkip: () => startSkip(),
  });
  let hud = buildHud();
  // Skip to closing (#132). The overlay covers the canvas, HUD and toasts so no
  // click reaches the day while it runs; it sits under the screens, so Pause
  // (Esc, Space, a hidden tab, Settings) still shows and the skip goes on after Tiếp tục.
  let skipping = false;
  const skipClock = h('span', { class: 'skip-clock' });
  const skipText = h('span', { text: t('screens.game.skipping') });
  const skipOverlay = h(
    'div',
    { class: 'skip-overlay', attrs: { 'data-skip-overlay': '', role: 'status', 'aria-live': 'polite' } },
    h('div', { class: 'skip-card' }, icon('i-forward', { size: 32 }), skipText, skipClock),
  );
  skipOverlay.hidden = true;
  function startSkip(): boolean {
    if (!state || skipping) return false;
    const reason = messageLine(skipBlockedMessage(state));
    if (reason) {
      toasts.show({ key: 'skip', replace: true, level: 'info', icon: 'i-forward', title: reason });
      return false;
    }
    hud.closePanel();
    skipping = true;
    tracking.onSkip();
    skipOverlay.hidden = false;
    skipClock.textContent = formatClock(state.minute);
    return true;
  }
  function endSkip(): void {
    skipping = false;
    skipOverlay.hidden = true;
  }
  // The autosave this line was opened from (Tiếp tục, a Tự lưu entry of Tải
  // game, the bankrupt screen's load) with its bytes then; dropped after the
  // line's first write, which retires it while it still holds those bytes
  // (save.ts writeLine, #120). Every line writes only its own slot, so no
  // autosave overwrites another game.
  let parent: LineParent | undefined;
  // The bytes this line last wrote into each Ô lưu (ca 22): saving there again
  // asks nothing while the slot still holds them. Cleared by every start, so a
  // slot written by another tab, another line or another game is named first.
  const manualWrites = new Map<ManualSlot, string>();
  /** Why the last autosave failed: 'invalid' (the run's data went bad), 'quota' (storage full), 'memory' (storage does not last), else storage. */
  let autosaveFault: SaveError['kind'] | 'memory' | null = null;
  /**
   * Autosaves the running line into its own slot. `written` is whether the
   * slot now holds this moment, even if only in memory (#85): leaving to the
   * menu then needs no confirm, though the status says it was not kept.
   */
  function writeAutosave(game: GameState, day: number): { status: SaveStatus; written: boolean } {
    autosaveFault = null;
    const r = writeLine(game, parent, storage, Date.now(), tracking.saveConsent());
    if (!r.ok) {
      autosaveFault = r.error.kind;
      return { status: { day, ok: false }, written: false };
    }
    // One try per line: a parent that changed since it was opened stays for good.
    parent = undefined;
    // Written to memory only: the report footer says it is not kept (its "not saved" line).
    if (!isPersistentStorage(storage)) {
      autosaveFault = 'memory';
      return { status: { day, ok: false }, written: true };
    }
    return { status: { day, ok: true, savedAt: r.value.file.savedAt }, written: true };
  }
  /**
   * The day's autosave as the report and the week end show it. A failure
   * names its reason there (#161: no toast over the report); memory-only
   * storage keeps the footer's own "not kept" line (#85).
   */
  function runAutosave(game: GameState, day: number): SaveStatus {
    const status = writeAutosave(game, day).status;
    if (status.ok || autosaveFault === null || autosaveFault === 'memory') return status;
    return { ...status, fault: autosaveFault === 'invalid' || autosaveFault === 'quota' ? autosaveFault : 'storage' };
  }
  // "Thử lưu lại" on the Daily Report and "Thử lại" on the week end save the same day;
  // each tells the other screen the new result.
  function retryAutosave(): SaveStatus {
    return state ? runAutosave(state, state.lastReport?.day ?? state.day) : { day: 0, ok: false };
  }
  // The player's answer applies now and is written at once into the running
  // game's autosave (a bankrupt run is not saved); on the menu it is written
  // at the next save.
  function chooseConsent(consent: 'yes' | 'no'): void {
    consentChosen = true;
    setAnalyticsConsent(consent, tracking.analytics);
    if (!state || state.bankrupt) return;
    const inReport = state.phase === 'report';
    const r = runAutosave(state, inReport ? (state.lastReport?.day ?? state.day) : state.day);
    if (inReport) {
      lastSaveStatus = r;
      report.setSaveStatus(r);
      weekEnd.setSaveStatus(r);
    }
  }
  // The last autosave result shown by the report and the week end, for screens built again in a new language (#134).
  let lastSaveStatus: SaveStatus | null = null;
  const buildReport = (): DailyReportView => createDailyReport({
    consent: {
      ask: () => !consentChosen && tracking.analytics.consent() === 'unasked',
      choose: chooseConsent,
    },
    dispatch: (cmd) => {
      if (cmd.type === 'next_day') return leaveReport();
      const ok = dispatch(cmd);
      if (state) hud.update(state);
      syncReport();
      return ok;
    },
    onRetrySave: () => {
      const r = retryAutosave();
      lastSaveStatus = r;
      weekEnd.setSaveStatus(r);
      return r;
    },
    // An insight's action link leaves the report (next day) and opens the dock panel to act on.
    // The "Ngày mai" card's button (#164) too: the panel opens on the new day only, never over a report next_day left up.
    onOpenPanel: (panel) => void leaveReport(panel),
    // "Xem tổng kết tuần": the week summary, whose "Sang tuần N+1" starts the next week.
    onWeekEnd: () => {
      const result = state?.week?.result;
      if (!result) return;
      screens.show('weekEnd');
      options.onWeekShown?.(result.cups);
      syncReport();
    },
  });
  let report = buildReport();
  // Under the screens, as when the whole shell was built at once: they share
  // a stacking level and the later element paints on top. The serving label
  // comes after the HUD bar, so a target near the top of a zoomed-in
  // landscape view (UX-502) keeps its label over the clusters; the side panel,
  // report and toasts still cover it.
  const firstScreen = screens.get('menu')?.el ?? null;
  for (const el of [...guestTags.els, carryHint.el, serveNext.el, hud.el, serveHints.el, serveHints.walkoutEl, hud.panelEl, report.el, toasts.el, skipOverlay]) root.insertBefore(el, firstScreen);

  // UX-406: under an open screen (Settings, Tạm dừng, ...) or the report the
  // dock is inert: no focus, no clicks, out of the accessibility tree. CSS
  // also hides it there, so its badges never show over the modal.
  let dockEl = hud.el.querySelector<HTMLElement>('.dock');
  function syncDock(): void {
    const covered = screens.current !== null || report.visible;
    if (dockEl && dockEl.hasAttribute('inert') !== covered) dockEl.toggleAttribute('inert', covered);
  }
  screens.onChange(syncDock);

  function syncReport(): void {
    // A bankrupt run is over: its screen covers everything and nothing goes on. Only the lost-scene notice (#205) goes over it.
    if (state?.bankrupt && screens.current !== 'bankrupt' && screens.current !== 'sceneLost') {
      hud.closePanel();
      screens.show('bankrupt');
    }
    report.update(state, state?.phase === 'report' && screens.current === null);
    // None over the report, the week summary or the night after them; the footer already says the day was saved.
    // They are lost with the page (Nhận hàng, a closed tab), so the report itself says what the evening opened (levelUpBand).
    // A bankrupt run has no morning to wait for: its screen says at once why a save did not load.
    toasts.hold = state?.phase === 'report' && !state.bankrupt;
    syncDock();
  }

  /**
   * The one way of the UI from a report, or the week summary, to the next day.
   * With a newer build waiting the night comes first (#265): the street, with
   * the box at the door and its card. `panel` opens on the new day.
   */
  function leaveReport(panel?: string): boolean {
    if (!state || state.phase !== 'report' || state.bankrupt || !takeUpdate) return goToMorning(panel);
    const closing = state;
    const take = takeUpdate;
    const said = (news ??= askNews());
    news = null;
    night = {
      take: async () => {
        const no = await take(panel === undefined ? {} : { panel });
        // The card has no way to Tải game: say how to get there.
        return no?.kind === 'save' && autosaveFault === 'quota' ? { ...no, text: t('screens.update.quota') } : no;
      },
      later: () => {
        night = null;
        goToMorning(panel);
        options.onMorning?.();
        focusShop();
      },
    };
    delivery.offer(null);
    screens.show('delivery');
    syncReport();
    options.onNight?.();
    void said.then(({ notes, kept }) => {
      if (state === closing && night) delivery.offer({ lines: newestLines(notes, APP_VERSION, currentLocale()), full: kept === false });
    });
    return true;
  }
  /** What the card of this night does; null by day. */
  let night: { take(): Promise<Refusal | null>; later(): void } | null = null;
  /** Starts the next day, with what the new week brings. */
  function nextDay(): boolean {
    const weekly = Boolean(state?.week?.result);
    if (!state || !dispatch({ type: 'next_day' })) return false;
    const challenge = weekly ? weekChallengeToast(state) : null;
    if (challenge) toasts.show(challenge);
    return true;
  }
  function goToMorning(panel?: string): boolean {
    if (!nextDay()) return false;
    if (screens.current === 'weekEnd' || screens.current === 'delivery') screens.show(null);
    hud.update(state!);
    syncReport();
    // The report, or the week summary, had the focus.
    if (panel === undefined) focusShop();
    else hud.openPanel(panel);
    return true;
  }

  /** `then` runs before anything of the game shows. */
  function startGame(next: GameState, from?: SaveSlot, text?: string, then?: () => void): void {
    // A new run (Ván mới, Chơi lại) gets its id here; a loaded one keeps its own.
    next.runId ??= newRunId();
    // Every start plays on as a new line with a slot of its own (#120).
    next.branchId = newRunId();
    state = next;
    // A loaded slot brings its choice; a slot never asked keeps this session's.
    const consent = from && !consentChosen ? slotConsent(from, storage) : 'unasked';
    tracking.setConsent(consent === 'unasked' ? tracking.analytics.consent() : consent);
    // Opened from an autosave: the first write of this line retires it (Ô 1–3 never).
    const opened = from !== undefined && isAutosaveSlot(from) ? (text ?? slotText(from, storage)) : null;
    parent = from !== undefined && isAutosaveSlot(from) && opened !== null ? { slot: from, text: opened } : undefined;
    manualWrites.clear();
    endSkip();
    state.speed = base.settings.gameSpeed;
    state.paused = false;
    state.events = [];
    runId = newRunId();
    logPlay('run_start');
    serveHints.start(state);
    guestTags.reset();
    hireTip.start(state, serveHints.mainStepsDone);
    stockToastCash = null;
    carryHint.reset();
    angryHinted = false;
    highExpiry.reset(state);
    hud.closePanel();
    toasts.clear();
    resetRegularToasts();
    hud.el.hidden = false;
    screens.show(null);
    hud.update(state);
    lastSaveStatus = null;
    report.setSaveStatus(null);
    weekEnd.setSaveStatus(null);
    then?.();
    // The next day has its own buttons, and focusShop() needs the one that shows.
    if (then) hud.update(state);
    syncReport();
    options.onGameStart?.(state, from !== undefined);
    focusShop();
  }

  /** Focus on the HUD's main button, or in the open panel, unless the day report or a screen lies over it. */
  function focusShop(): void {
    if (report.visible || screens.current !== null) return;
    if (hud.openPanelId !== null) hud.panelEl.querySelector<HTMLElement>('button, input')?.focus();
    else hud.el.querySelector<HTMLElement>('.hud-btn-cta:not([hidden])')?.focus();
  }

  function showMenu(): void {
    logPlay('quit_to_menu', leavePhase());
    endSkip();
    state = null;
    runId = null;
    serveHints.stop();
    guestTags.reset();
    carryHint.reset();
    hud.closePanel();
    toasts.clear();
    hud.el.hidden = true;
    screens.show('menu');
    syncReport();
    options.onMenu?.();
  }

  function openPause(): void {
    if (!state) return;
    hud.closePanel();
    simDispatch(state, { type: 'set_paused', paused: true });
    screens.show('pause');
  }

  function resume(): void {
    if (!state) return;
    simDispatch(state, { type: 'set_paused', paused: false });
    screens.show(null);
    hud.el.querySelector<HTMLElement>('[data-action="pause"]')?.focus();
  }

  /** Seed of a new run when the player picks none: the test hook, else the clock. */
  const randomSeed = (): number => options.seed?.() ?? (Date.now() >>> 0);
  // Same screen order as before the split (menu, new game, load, settings…):
  // lookups such as the first form under the root depend on it.
  const settingsEl = screens.get('settings')?.el ?? null;
  const buildNewGame = (): ReturnType<typeof createNewGame> => createNewGame({
    // The seed comes from the form: the random one it showed, or the one typed in Tuỳ chỉnh (#136).
    onStart: (name, difficulty, start) => startGame(createGameState(name, difficulty, start.seed, { sandbox: start.sandbox, custom: start.custom })),
    onBack: () => screens.show('menu'),
    storageBlocked: () => !isPersistentStorage(storage),
    randomSeed,
    onName: (name) => options.onShopName?.(name),
  }, scene);
  let newGame = buildNewGame();
  screens.add('newGame', newGame);
  root.insertBefore(newGame.el, settingsEl);
  const buildLoad = (): ReturnType<typeof createLoadGame> => createLoadGame(storage, {
    onLoaded: (loaded, slot, text) => startGame(loaded, slot, text),
    onBack: () => screens.show('menu'),
    onNewerSave: (link) => {
      if (link !== null) options.keepTransfer?.(link);
      options.onNewerSave?.();
    },
  }, scene);
  let load = buildLoad();
  screens.add('load', load);
  root.insertBefore(load.el, settingsEl);
  const buildPause = (): ReturnType<typeof createPause> =>
    createPause({
      delivery: { ready: () => takeUpdate !== null, take: () => takeUpdate!(null) },
      onResume: resume,
      overwrite,
      onSave: saveToSlot,
      onSettings: () => base.openSettings(),
      assist: () => state?.assist?.patience === true,
      setAssist,
      onMenu: quitToMenu,
      // A no-break space before each "·" keeps it at the end of a line, never the start of the next (a larger "Cỡ chữ" wraps it, #137).
      subtitle: () => (state ? [state.shopName, t('screens.common.day', { day: state.day }), formatClock(state.minute), phaseLabelAt(state.phase, state.minute)].join('\u00a0· ') : ''),
      run: () => (state ? { seed: state.seed, label: runSetupName(state), sandbox: isSandbox(state), custom: Boolean(state.custom) } : null),
      skip: () => {
        if (!state || !(state.phase === 'opening' || state.phase === 'peak' || state.phase === 'closing')) return null;
        return { reason: messageLine(skipBlockedMessage(state)), warning: messageLine(skipWarningMessage(state)) };
      },
      onSkip: () => {
        resume();
        startSkip();
      },
      onResetCamera: options.onResetCamera ? () => options.onResetCamera?.() : undefined,
      onAddMoney: () => {
        if (!state || !dispatch({ type: 'sandbox_money' })) return false;
        hud.update(state);
        return true;
      },
    });
  let pause = buildPause();
  screens.add('pause', pause);
  /**
   * What "Lưu vào Ô lưu N" would write over (ca 22): null when it may save at
   * once (the slot is empty, or holds what this line last wrote there), else
   * the question naming the game there, or saying it does not load (storage
   * that cannot be read too). A state saveGame refuses asks nothing: the save
   * fails and says why (#86).
   */
  /** "Khách kiên nhẫn hơn" (#137), from the pause screen or Settings: a command like any other. */
  function setAssist(on: boolean): void {
    dispatch({ type: 'set_assist', patience: on });
  }
  function overwrite(slot: ManualSlot): Overwrite | null {
    if (!state || !isValidState(state)) return null;
    const asked = slotOverwrite(slot, storage);
    if (asked === null || (asked.text !== null && asked.text === manualWrites.get(slot))) return null;
    return asked;
  }
  /** Lưu vào Ô lưu N; null on success, else why it was not kept. */
  function saveToSlot(slot: ManualSlot): string | null {
    if (!state) return t('screens.game.noGame');
    const r = saveGame(state, slot, storage, Date.now(), tracking.saveConsent());
    if (!r.ok) return r.error.kind === 'invalid' ? t('screens.game.invalidSave') : t('screens.game.notKept');
    // The bytes saveGame wrote; set before the #85 check, as the slot holds this line even in memory.
    manualWrites.set(slot, JSON.stringify(r.value));
    // The in-memory fallback "saves" but loses it with the tab (#85).
    return isPersistentStorage(storage) ? null : t('screens.game.notKept');
  }
  // A new game for the same shop name, difficulty, mode and custom values (#136), on a fresh seed.
  function replay(): void {
    if (!state) return;
    const finished = state;
    logPlay('replay');
    options.onReplay?.(finished);
    startGame(createGameState(finished.shopName, finished.difficulty, randomSeed(), { sandbox: isSandbox(finished), custom: finished.custom ?? null }));
  }
  const buildWeekEnd = (): ReturnType<typeof createWeekEnd> => createWeekEnd({
    getState: () => state,
    // Leaves the scored week's report into day 1 of the next week, in preparation.
    onNextWeek: () => void leaveReport(),
    onReplay: replay,
    onMenu: () => {
      saveOnLeave();
      showMenu();
    },
    onRetrySave: () => {
      const r = retryAutosave();
      lastSaveStatus = r;
      report.setSaveStatus(r);
      return r;
    },
  });
  let weekEnd = buildWeekEnd();
  screens.add('weekEnd', weekEnd);
  const buildDelivery = (): DeliveryScreen => createDelivery({ take: () => night?.take() ?? Promise.resolve(null), later: () => night?.later(), onHeight: options.onNightCard });
  let delivery = buildDelivery();
  screens.add('delivery', delivery);
  const buildBankrupt = (): ReturnType<typeof createBankrupt> =>
    createBankrupt({
      getState: () => state,
      latestSave: () => latestPlayableSave(storage),
      onRestart: replay,
      onLoadLatest: (slot) => {
        const r = openSave(slot, storage);
        if (r.ok) startGame(r.value.state, slot, r.value.text);
        else toasts.show({ level: 'error', icon: 'i-load', title: t('screens.game.loadFailed'), text: t('screens.game.loadFailedText') });
      },
    });
  screens.add('bankrupt', buildBankrupt());

  /**
   * A new language (#134): every part of the game UI is built again in the new
   * locale and put where the old one was. Only the DOM changes: the running
   * game, its slot and line (parent, manualWrites, runId), the hints and the
   * skip go on. What the old report and week end showed is carried over (the
   * save line, the open tab, the confetti already thrown); an open side panel
   * closes and toasts are dropped.
   */
  function relocalize(): void {
    // The dock reads its labels when the HUD is built: re-register the panels the game has (main.ts registers them once).
    const ids = new Set(listPanels().map((p) => p.id));
    if (ids.has('tasks')) registerPrepPanels();
    if (ids.has(REVIEWS_PANEL_ID)) registerReviewsPanel();
    hud.closePanel();
    const oldHud = hud;
    hud = buildHud();
    oldHud.el.replaceWith(hud.el);
    oldHud.panelEl.replaceWith(hud.panelEl);
    oldHud.dispose();
    hud.el.hidden = oldHud.el.hidden;
    dockEl = hud.el.querySelector<HTMLElement>('.dock');
    const carry = report.carry();
    const oldReport = report;
    report = buildReport();
    oldReport.update(null, false);
    oldReport.el.replaceWith(report.el);
    report.restore(carry);
    toasts.clear();
    skipText.textContent = t('screens.game.skipping');
    tracking.onLanguage();
    carryHint.relabel();
    serveNext.relabel();
    serveHints.relabel();
    guestTags.relabel();
    // The form keeps what the player typed between visits (name, seed, Tuỳ chỉnh): carry it into the rebuilt one.
    const typed = newGame.carry();
    newGame = buildNewGame();
    newGame.restore(typed);
    screens.replace('newGame', newGame);
    // A link's save still on offer (#176) stays offered in the new language.
    const link = load.linkPending();
    load = buildLoad();
    screens.replace('load', load);
    if (link !== null) load.receive(link);
    pause = buildPause();
    screens.replace('pause', pause);
    delivery = buildDelivery();
    screens.replace('delivery', delivery);
    weekEnd = buildWeekEnd();
    screens.replace('weekEnd', weekEnd);
    weekEnd.setSaveStatus(lastSaveStatus);
    screens.replace('bankrupt', buildBankrupt());
    if (state) hud.update(state);
    syncReport();
  }

  // Esc reaches here only when no screen took it (menuShell.ts).
  function onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      if (state && screens.current === null) {
        e.preventDefault();
        if (hud.openPanelId !== null) hud.closePanel();
        else openPause();
      }
      return;
    }
    if (!state || isTyping(e.target)) return;
    if (e.code === 'Space' && spaceTogglesPause(e.target)) {
      // Space always toggles pause, even with a button focused.
      e.preventDefault();
      if (screens.current === 'pause') resume();
      else openPause();
      return;
    }
    if (screens.current !== null) return;
    // The overlay takes the clicks during a skip; the speed, camera and serve keys wait too.
    if (skipping) return;
    const speedIndex = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
    if (speedIndex >= 0) {
      dispatch({ type: 'set_speed', speed: HUD_SPEEDS[speedIndex]! });
      return;
    }
    if (e.code === 'Home') {
      e.preventDefault();
      options.onResetCamera?.();
      return;
    }
    if (e.code === SERVE_NEXT_CODE && !e.repeat) {
      e.preventDefault();
      serveNext.run();
    }
  }
  // Stops the browser from also "clicking" a focused button on Space key-up.
  function onKeyUp(e: KeyboardEvent): void {
    if (e.code === 'Space' && state && !isTyping(e.target) && spaceTogglesPause(e.target)) e.preventDefault();
  }
  // Space keeps its usual meaning (press the focused control) on Settings and other screens,
  // and on a radio or checkbox anywhere (the pause screen's "Khách kiên nhẫn hơn", #137).
  function spaceTogglesPause(target: EventTarget | null): boolean {
    if (target instanceof HTMLInputElement) return false;
    if (target instanceof Node && (hud.panelEl.contains(target) || report.el.contains(target))) return false;
    return screens.current === null || screens.current === 'pause';
  }
  // A phone may drop a background tab without notice: save the run where it
  // stands, mid-day too, into its line's slot as at the end of a day.
  // A bankrupt run is not saved, so the slot keeps its last playable day.
  function saveOnLeave(): { written: boolean } {
    if (!state || state.bankrupt || screens.current === 'bankrupt') return { written: true };
    const r = writeAutosave(state, state.day);
    // Seen when the player comes back to the tab: storage is full, so they know what to free.
    if (autosaveFault === 'quota') toasts.show({ level: 'error', icon: 'i-save', title: t('screens.game.autosaveFailed'), text: t('screens.game.quotaSave') });
    return r;
  }
  // "Về Main Menu" on the pause screen (#84): save the run where it stands, as
  // when the tab closes, then leave. When that save fails, the pause screen
  // asks first (`force` is its "leave anyway").
  function quitToMenu(force = false): string | null {
    if (!force && !saveOnLeave().written) return notSavedReason();
    showMenu();
    return null;
  }
  /** Why the last autosave was not kept, for the question before leaving without it. */
  function notSavedReason(): string {
    if (autosaveFault === 'invalid') return t('screens.game.notSavedBecause', { reason: `${lowerFirst(t('screens.game.invalidSave'))}.` });
    if (autosaveFault === 'quota') return t('screens.game.notSavedBecause', { reason: lowerFirst(t('screens.game.quotaSave')) });
    return t('screens.game.notSavedBecause', { reason: t('screens.game.storageFull') });
  }
  // A bankrupt run is not saved, as in saveOnLeave.
  const savesOnReload = (): boolean => state !== null && !state.bankrupt;
  // "Tải lại trang" while the 3D scene is gone (#205). Unlike leaving to the
  // menu, a save kept only in memory (#85) does not survive a reload, so it
  // counts as not saved here.
  function saveForReload(): string | null {
    if (!state || !savesOnReload()) return null;
    return writeAutosave(state, state.day).status.ok ? null : notSavedReason();
  }
  function onVisibility(): void {
    logPlay(document.hidden ? 'hidden' : 'visible', leavePhase());
    if (!document.hidden) return;
    tracking.onHidden(state);
    saveOnLeave();
    if (state && screens.current === null) openPause();
  }
  // Closing the tab or navigating away may skip visibilitychange on some browsers.
  function onPageHide(): void {
    logPlay('hidden', leavePhase());
    saveOnLeave();
  }
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onPageHide);

  // The menu shell is already on the main menu; no game is running yet.
  hud.el.hidden = true;
  syncReport();

  return {
    get state() {
      return state;
    },
    get settings() {
      return base.settings;
    },
    get screen() {
      return screens.current;
    },
    get hud() {
      return hud;
    },
    get report() {
      return report;
    },
    toasts,
    dispatch,
    get skipping() {
      return skipping;
    },
    startSkip,
    skipFrame(now = () => performance.now()) {
      if (!state || !skipping) return;
      if (skipFrame(state, now, SKIP_FRAME_MS) || !isOpen(state)) endSkip();
      else skipClock.textContent = formatClock(state.minute);
    },
    update() {
      if (skipping && (!state || !isOpen(state))) endSkip();
      if (state) hud.update(state);
      syncReport();
      serveHints.update(state, screens.current !== null || report.visible);
      // On a phone an open panel covers the shop: the line at the door waits for it to close.
      guestTags.update(state, skipping || screens.current !== null || report.visible || (hud.openPanelId !== null && phone?.matches === true));
      hireTip.update(state, serveHints.mainStepsDone, screens.current !== null || report.visible || hud.openPanelId !== null);
      if (state) checkStockToast(state);
      // The pill also says "hire a server": not on day 1 before the four main lessons, whose own label points at the drink (UX-501, #239).
      carryHint.update(state, screens.current !== null || report.visible || (state?.day === 1 && !serveHints.mainStepsDone));
      serveNext.update(state, screens.current !== null || report.visible);
    },
    handleEvents(events) {
      if (!state) return;
      tracking.onEvents(events, state);
      // A regular who reaches a milestone gets that toast, not a second "ghé quán" one.
      const milestone = events.some((e) => e.type === 'regular_milestone');
      const expired = highExpiry.take(state);
      let prepSeen = false;
      // #161: the day's toasts close when its report or the week end comes up, so none lies over their numbers.
      let reportUp = false;
      // A uniform unlocked by a level-up on the day's last tick shows after that clear, as the High expiry does (#166).
      const unlocked: ToastInput[] = [];
      for (const event of events) {
        let toast = event.type === 'regular_arrived' && milestone ? null : toastForEvent(event, state);
        // Day 1: one toast that hides by itself, then the walkouts only count up next to the HUD;
        // the toast closes as the counter shows, so the two never say it twice (UX-306).
        if (toast && event.type === 'angry' && !serveHints.onWalkout(state)) {
          toast = null;
          toasts.dismiss('angry');
        }
        if (toast && event.type === 'angry' && state.day === 1) toast = { ...toast, visibleMs: DAY1_WALKOUT_TOAST_MS };
        // UX-501: day 1 gets the tap line without hiring; the hire line waits for a later day.
        if (toast && event.type === 'angry' && state.day === 1) toast = { ...toast, text: `${toast.text ?? ''} ${t('screens.game.angryHintDay1', tapWords())}`.trim() };
        else if (toast && event.type === 'angry' && !angryHinted) {
          angryHinted = true;
          toast = { ...toast, text: `${toast.text ?? ''} ${t('screens.game.angryHint', tapWords())}`.trim() };
        }
        // #239: more guests come after a day-1 hire, so its toast says so and leads to the stock step.
        const hired = hiredStockToast(event, state);
        if (hired) {
          toast = { ...hired, action: { label: t('hud.toast.hiredStockAction'), name: 'hire-stock', run: showRestock }, visibleMs: HIRE_TOAST_MS };
          stockToastCash = state.money;
        }
        // UX-310: the milestone toast opens the Việc panel at that regular's row.
        if (toast && event.type === 'regular_milestone') {
          const { regularId, milestone: reached } = event;
          // UX-414: with the just-reached milestone's cell open, so its story shows.
          toast = { ...toast, action: { label: t('screens.game.milestoneAction'), run: () => showRegular(regularId, reached) } };
        }
        // E-30: the High price / wage expiry notify gets a button that sets High again (same one toast).
        if (event.type === 'phase' && event.phase === 'preparation') prepSeen = true;
        if (toast && expired.length > 0 && isExpiryNotify(event, prepSeen)) toast = highExpiryToast(expired.shift()!, dispatch);
        if (toast) toasts.show(toast);
        // Its place is known only once it shows.
        if (hired && hud.openPanelId === 'staff') revealHired(hud.panelEl, toasts.el);
        const uniform = uniformUnlockToast(event);
        if (uniform) {
          toasts.show(uniform);
          unlocked.push(uniform);
        }
        if (event.type === 'phase') {
          logPlay('phase', event.phase);
          if (event.phase === 'opening') hintSpeed();
        }
        else if (event.type === 'week_ended') {
          logPlay('week_end');
          reportUp = true;
        }
        else if (event.type === 'event_answered') logPlay('event_answer', undefined, event.answer);
        if (event.type === 'named_guest_arrived') guestTags.onArrive(event);
        if (event.type === 'named_guest_gift') guestTags.onGift(event);
        if (event.type === 'dayEnded') {
          guestTags.reset();
          logPlay('day_end');
          // The bankrupt day is not autosaved: the slot keeps the last day the run could still be saved.
          if (state.bankrupt) {
            syncReport();
            continue;
          }
          reportUp = true;
          if (takeUpdate) news = askNews();
          const r = runAutosave(state, event.day);
          lastSaveStatus = r;
          report.setSaveStatus(r);
          weekEnd.setSaveStatus(r);
          // "Đã tự lưu", and a failure with its reason (#161), are the report footer's line, not a toast.
        }
      }
      if (reportUp) {
        toasts.clear();
        for (const u of unlocked) toasts.show(u);
      }
      // Should the sim's notifies move, the button still shows.
      for (const policy of expired) toasts.show(highExpiryToast(policy, dispatch));
    },
    startGame,
    showMenu,
    openPause,
    dispose: () => base.dispose(),
    openTransfer(payload) {
      screens.show('load');
      load.receive(payload);
    },
    transferWaiting: () => toasts.show({ key: 'transfer', now: true, replace: true, level: 'info', icon: 'i-load', title: t('loadGame.link.waiting'), text: t('loadGame.link.waitingText'), visibleMs: 8000 }),
    linkPending: () => load.linkPending(),
    updateReady(take) {
      takeUpdate = take;
      pause.showUpdate();
      // Those of a build before this one do not count any more.
      news = state?.phase === 'report' ? askNews() : null;
    },
    continueGame(slot, morning, paused = false) {
      const r = openSave(slot, storage);
      // The load screen explains what is wrong with the slot.
      if (!r.ok) return screens.show('load');
      startGame(r.value.state, slot, r.value.text, morning ? () => {
        // The panel goes up before the way in starts: from then on every click is a skip (watchSkip).
        if (nextDay() && morning.panel !== undefined) hud.openPanel(morning.panel);
      } : undefined);
      if (paused) openPause();
    },
    // The player's own shop on Normal, on a fresh seed, as Ván mới gives with nothing else changed.
    openShop: (name) => startGame(createGameState(name, 'normal', randomSeed())),
    nameNewGame: (name) => newGame.setName(name),
    newGameName: () => newGame.getName(),
    focusShop,
    beforeSettings() {
      if (!state) return 'menu';
      simDispatch(state, { type: 'set_paused', paused: true });
      return 'pause';
    },
    beforeSceneLost() {
      if (state && screens.current === null) openPause();
    },
    savesOnReload,
    savedSlot: () => (state && savesOnReload() && state.branchId ? lineSlot(state.branchId) : null),
    saveForReload,
    setConsent: chooseConsent,
    assist: () => (state ? state.assist?.patience === true : null),
    setAssist,
    onSettingsChange(next) {
      if (state) state.speed = next.gameSpeed;
    },
    relocalize,
    onKeyDown,
    onKeyUp,
    teardown() {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      hud.dispose();
      toasts.clear();
    },
  };
}
