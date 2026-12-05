import { appendPlayLog, type PlayLogKind, type PlayLogPhase } from '../../save/playlog';
import { autosaveAtRisk, checkAutosave, loadGame, saveGame, slotConsent, slotText, type SaveError, type SaveSlot } from '../../save/save';
import { isPersistentStorage } from '../../save/storage';
import type { GameSpeed, Settings } from '../../save/settings';
import { dispatch as simDispatch } from '../../sim';
import { createNewGame as createGameState } from '../../sim/state';
import type { Command, GameEvent, GameState } from '../../sim/types';
import { setAnalyticsConsent, wireAnalytics } from '../analyticsEvents';
import { isTyping } from '../core/dom';
import { formatClock } from '../core/format';
import { MAX_TOASTS, Toasts } from '../core/toast';
import { createHighExpiryWatch, highExpiryToast, isExpiryNotify } from '../highExpiry';
import { resetRegularToasts, toastForEvent, uniformUnlockToast, weekChallengeToast } from '../hud/events';
import { createHud, HUD_SPEEDS, phaseLabel, type Hud } from '../hud/hud';
import { createCarryHint } from '../hud/carryHint';
import { createServeHints } from '../hud/serveHints';
import { createServeNext, SERVE_NEXT_CODE } from '../hud/serveNext';
import { focusRegular, revealRegular } from '../panels/tasks';
import { openOtherPanel } from '../panels/widgets';
import { createDailyReport, type DailyReportView, type SaveStatus } from '../report';
import { createBankrupt, latestPlayableSave } from './bankrupt';
import { createLoadGame, slotLabel } from './loadGame';
import type { GameMount, MenuShell, ShellOptions, ShellScreen } from './menuShell';
import { createNewGame } from './newGame';
import { createPause } from './pause';
import { createWeekEnd } from './weekEnd';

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
  /** `from` is the slot the game was loaded from; a new run has none. */
  startGame(state: GameState, from?: SaveSlot): void;
  showMenu(): void;
  openPause(): void;
  dispose(): void;
}

const SPEEDS: readonly GameSpeed[] = [1, 2, 4];
/** Set once the day-2 speed hint was shown. */
export const SPEED_HINT_KEY = 'cst3d:hint:speed';
export const SPEED_HINT = 'Bấm 2x để một ngày còn 3,5 phút';
/** The speed hint's button: switches to 2x at once. */
export const SPEED_HINT_ACTION = 'Chuyển 2x';
/** Added once per run to the first "Khách bỏ đi" toast. */
export const ANGRY_HINT = 'Chạm vào khách đang chờ, hoặc thuê pha chế.';
/** Day 1: the "Khách bỏ đi" toast hides by itself after this long (UX-306). */
export const DAY1_WALKOUT_TOAST_MS = 6000;
/** A save refused because the running game holds values a save cannot (#86); the slot keeps its last good save. */
export const INVALID_SAVE = 'Dữ liệu ván đang lỗi nên chưa lưu, bản lưu trước được giữ nguyên';
/** The regular milestone toast's button (UX-310). */
export const MILESTONE_ACTION = 'Xem chuyện';

/** Random id for a play-log run and, separately, a game run (state.runId); never tied to the player. */
function newRunId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/**
 * The game part of the overlay UI on top of the menu shell: new game, load,
 * pause, week end, HUD, Daily Report and toasts, plus the keyboard shortcuts
 * (Space, 1/2/3, Home, F to serve, Esc to pause). Builds its DOM now; call
 * `base.attachGame(game)` to route the menu's buttons and keys to it.
 */
export function mountGame(base: MenuShell, options: ShellOptions): Shell & GameMount {
  const { root, storage, scene, screens } = base;
  let state: GameState | null = null;
  const toasts = new Toasts();
  const serveHints = createServeHints(storage, options.locateHint);
  // E-30: one pill a day for a brewed drink nobody carries (tap carries it).
  const carryHint = createCarryHint((cmd) => dispatch(cmd));
  // #87: the next serving job by keyboard (F, or a button that shows on focus).
  const serveNext = createServeNext(() => state, (cmd) => dispatch(cmd));
  let angryHinted = false;
  // T-117: which High ran out comes from highPriceEndedDay / highWageEndedDay, not the notify text.
  const highExpiry = createHighExpiryWatch();
  // Anonymous counts (E-23): consent comes from the save; until the player
  // chose this session, the autosave slot's choice applies.
  const tracking = wireAnalytics(options.analytics);
  if (tracking.analytics.consent() === 'unasked') tracking.setConsent(slotConsent('auto', storage));
  // Set once the player answered this session (report strip, Settings): a loaded slot no longer overrides it.
  let consentChosen = false;

  function dispatch(cmd: Command): boolean {
    if (!state || !simDispatch(state, cmd)) return false;
    tracking.onCommand(cmd, state);
    serveHints.onCommand(cmd);
    // The speed picked on the HUD (buttons or 1/2/3) is the next run's speed too.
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
    toasts.show({ level: 'info', icon: 'i-speed-2', title: SPEED_HINT, action: { label: SPEED_HINT_ACTION, run: () => dispatch({ type: 'set_speed', speed: 2 }) } });
  }

  // UX-310: Việc panel with the regular's book page open, focus on its row (which scrolls it into view).
  function showRegular(regularId: string, milestone = 0): void {
    revealRegular(regularId, milestone);
    hud.openPanel('tasks');
    if (hud.openPanelId === 'tasks') focusRegular(hud.panelEl, regularId);
    else revealRegular(null);
  }

  // Anonymous play log (save/playlog.ts): one random id per run, and only the
  // running game's day, phase and minute plus the real time.
  let runId: string | null = null;
  function logPlay(kind: PlayLogKind, phase?: PlayLogPhase): void {
    if (!state || runId === null) return;
    appendPlayLog({ v: 1, run: runId, kind, day: state.day, phase: phase ?? state.phase, minute: state.minute, at: Date.now() }, storage);
  }
  // Leaving from the week-end screen is logged as 'week_end', not the day's last phase.
  function leavePhase(): PlayLogPhase | undefined {
    return screens.current === 'weekEnd' ? 'week_end' : undefined;
  }

  const hud = createHud({
    dispatch,
    getState: () => state,
    onPause: () => openPause(),
    onSettings: () => base.openSettings(),
    onResetCamera: () => options.onResetCamera?.(),
    previewStyle: (slot, id) => options.previewStyle?.(slot, id),
  });
  // The 'auto' slot's text as this tab last wrote or loaded it, or null when
  // this run never held the slot. Checked before every autosave (#83), so a
  // run another tab wrote there in the meantime is kept or the save is held,
  // never overwritten in silence. A new run (or one loaded from a manual slot)
  // first keeps what is there in a manual slot (save.ts rescuePlan: one
  // rescue slot per run, never a slot the player saved). With no slot free it is
  // replaced only when the player was warned first (Ván mới, the load
  // confirm, Chơi lại); "Tiếp tục" into slot 1–3 was not, so that run skips
  // autosaving until a slot is free.
  let autoSeen: string | null = null;
  let mayReplaceAutosave = true;
  /** Why the last autosave was held back to keep another run, or null. */
  let autosaveHeld: string | null = null;
  /** Why the last autosave failed: 'invalid' (the run's data went bad), 'memory' (storage does not last), else storage. */
  let autosaveFault: SaveError['kind'] | 'memory' | null = null;
  /**
   * Autosaves the running game under the rule above. `written` is whether the
   * slot now holds this moment, even if only in memory (#85): leaving to the
   * menu then needs no confirm, though the status says it was not kept.
   */
  function writeAutosave(game: GameState, day: number): { status: SaveStatus; written: boolean } {
    autosaveHeld = null;
    autosaveFault = null;
    const held = (why: string) => {
      autosaveHeld = why;
      return { status: { day, ok: false } as SaveStatus, written: false };
    };
    const check = checkAutosave(storage, game, autoSeen);
    if (check.kind === 'failed') return held('Không chép được bản tự lưu của ván trước sang ô lưu trống. Lưu tay ván này trong Tạm dừng.');
    if (check.kind === 'newer') return held('Ô Tự lưu đang giữ ván này ở thời điểm sau (chơi tiếp ở tab khác hoặc trước khi tải bản cũ), nên chưa ghi đè. Muốn giữ bản đang chơi thì lưu tay trong Tạm dừng.');
    if (check.kind === 'no_room' && (autoSeen !== null || !mayReplaceAutosave)) {
      return held(
        autoSeen !== null
          ? 'Một tab khác vừa tự lưu ván khác vào ô Tự lưu và Ô lưu 1–3 đã đầy. Xoá một ô lưu trong Tải game, hoặc lưu tay trong Tạm dừng.'
          : 'Ô Tự lưu đang giữ ván khác và Ô lưu 1–3 đã đầy. Xoá một ô lưu trong Tải game, hoặc lưu tay trong Tạm dừng.',
      );
    }
    // Only a copy that takes an empty slot is news: updating a rescue copy (the
    // same run's older copy, or this run's own) happens at every tab switch (#112).
    if (check.kind === 'write' && check.kept?.copied && !check.kept.replaced) {
      toasts.show(
        autoSeen !== null
          ? { level: 'info', icon: 'i-save', title: `Một tab khác vừa tự lưu, đã chép bản đó sang ${slotLabel(check.kept.slot)}`, text: 'Mở lại trong Tải game.' }
          : { level: 'info', icon: 'i-save', title: `Đã chép bản tự lưu cũ sang ${slotLabel(check.kept.slot)}`, text: 'Mở lại trong Tải game.' },
      );
    }
    const r = saveGame(game, 'auto', storage, Date.now(), tracking.saveConsent());
    if (!r.ok) {
      autosaveFault = r.error.kind;
      return { status: { day, ok: false }, written: false };
    }
    autoSeen = slotText('auto', storage);
    // Written to memory only: the report footer says it is not kept (its "not saved" line).
    if (!isPersistentStorage(storage)) {
      autosaveFault = 'memory';
      return { status: { day, ok: false }, written: true };
    }
    return { status: { day, ok: true, savedAt: r.value.savedAt }, written: true };
  }
  function runAutosave(game: GameState, day: number): SaveStatus {
    return writeAutosave(game, day).status;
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
      report.setSaveStatus(r);
      weekEnd.setSaveStatus(r);
    }
  }
  const report = createDailyReport({
    consent: {
      ask: () => !consentChosen && tracking.analytics.consent() === 'unasked',
      choose: chooseConsent,
    },
    dispatch: (cmd) => {
      const ok = dispatch(cmd);
      if (state) hud.update(state);
      syncReport();
      // "Ngày tiếp theo" closes the report; keep focus on the HUD's next step ("Mở cửa").
      if (!report.visible) hud.el.querySelector<HTMLElement>('.hud-btn-cta:not([hidden])')?.focus();
      return ok;
    },
    onRetrySave: () => {
      const r = retryAutosave();
      weekEnd.setSaveStatus(r);
      return r;
    },
    // An insight's action link leaves the report (next day) and opens the dock panel to act on.
    onOpenPanel: (panel) => {
      dispatch({ type: 'next_day' });
      if (state) hud.update(state);
      syncReport();
      openOtherPanel(panel);
    },
    // "Xem tổng kết tuần": the week summary, whose "Sang tuần N+1" starts the next week.
    onWeekEnd: () => {
      if (!state?.week?.result) return;
      screens.show('weekEnd');
      syncReport();
    },
  });
  // Under the screens, as when the whole shell was built at once: they share
  // a stacking level and the later element paints on top.
  const firstScreen = screens.get('menu')?.el ?? null;
  for (const el of [serveHints.el, serveHints.walkoutEl, carryHint.el, serveNext.el, hud.el, hud.panelEl, report.el, toasts.el]) root.insertBefore(el, firstScreen);

  // UX-406: under an open screen (Settings, Tạm dừng, ...) or the report the
  // dock is inert: no focus, no clicks, out of the accessibility tree. CSS
  // also hides it there, so its badges never show over the modal.
  const dockEl = hud.el.querySelector<HTMLElement>('.dock');
  function syncDock(): void {
    const covered = screens.current !== null || report.visible;
    if (dockEl && dockEl.hasAttribute('inert') !== covered) dockEl.toggleAttribute('inert', covered);
  }
  screens.onChange(syncDock);

  function syncReport(): void {
    // A bankrupt run is over: its screen covers everything and nothing goes on.
    if (state?.bankrupt && screens.current !== 'bankrupt') {
      hud.closePanel();
      screens.show('bankrupt');
    }
    report.update(state, state?.phase === 'report' && screens.current === null);
    // Over the report one toast at most; its footer already says the day was saved.
    toasts.limit = report.visible ? 1 : MAX_TOASTS;
    syncDock();
  }

  function startGame(next: GameState, from?: SaveSlot): void {
    state = next;
    // A new run (Ván mới, Chơi lại) gets its id here; a loaded one keeps its own.
    state.runId ??= newRunId();
    // A loaded slot brings its choice; a slot never asked keeps this session's.
    const consent = from && !consentChosen ? slotConsent(from, storage) : 'unasked';
    tracking.setConsent(consent === 'unasked' ? tracking.analytics.consent() : consent);
    autoSeen = from === 'auto' ? slotText('auto', storage) : null;
    mayReplaceAutosave = true;
    state.speed = base.settings.gameSpeed;
    state.paused = false;
    state.events = [];
    runId = newRunId();
    logPlay('run_start');
    serveHints.start(state);
    carryHint.reset();
    angryHinted = false;
    highExpiry.reset(state);
    hud.closePanel();
    toasts.clear();
    resetRegularToasts();
    hud.el.hidden = false;
    screens.show(null);
    hud.update(state);
    report.setSaveStatus(null);
    weekEnd.setSaveStatus(null);
    syncReport();
    options.onGameStart?.(state);
    if (!report.visible && screens.current === null) hud.el.querySelector<HTMLElement>('.hud-btn-cta:not([hidden])')?.focus();
  }

  function showMenu(): void {
    logPlay('quit_to_menu', leavePhase());
    state = null;
    runId = null;
    serveHints.stop();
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

  // Same screen order as before the split (menu, new game, load, settings…):
  // lookups such as the first form under the root depend on it.
  const settingsEl = screens.get('settings')?.el ?? null;
  const newGame = createNewGame({
    onStart: (name, difficulty) => startGame(createGameState(name, difficulty, options.seed?.() ?? (Date.now() >>> 0))),
    onBack: () => screens.show('menu'),
    autosaveAtRisk: () => autosaveAtRisk(storage),
    storageBlocked: () => !isPersistentStorage(storage),
  }, scene);
  screens.add('newGame', newGame);
  root.insertBefore(newGame.el, settingsEl);
  const load = createLoadGame(storage, {
    onLoaded: (loaded, slot) => startGame(loaded, slot),
    onBack: () => screens.show('menu'),
  }, scene);
  screens.add('load', load);
  root.insertBefore(load.el, settingsEl);
  screens.add(
    'pause',
    createPause({
      onResume: resume,
      onSave: (slot: SaveSlot) => {
        if (!state) return 'Chưa có ván nào đang chơi';
        const r = saveGame(state, slot, storage, Date.now(), tracking.saveConsent());
        if (!r.ok) return r.error.kind === 'invalid' ? INVALID_SAVE : 'Không lưu được: bộ nhớ trình duyệt đầy hoặc bị chặn';
        // The in-memory fallback "saves" but loses it with the tab (#85).
        return isPersistentStorage(storage) ? null : 'Không lưu được: bộ nhớ trình duyệt đầy hoặc bị chặn';
      },
      onSettings: () => base.openSettings(),
      onMenu: quitToMenu,
      subtitle: () => (state ? `${state.shopName} · Ngày ${state.day} · ${formatClock(state.minute)} · ${phaseLabel(state.phase)}` : ''),
    }),
  );
  // A new game for the same shop name and difficulty, on a fresh seed.
  function replay(): void {
    if (!state) return;
    const finished = state;
    logPlay('replay');
    options.onReplay?.(finished);
    startGame(createGameState(finished.shopName, finished.difficulty, options.seed?.() ?? (Date.now() >>> 0)));
  }
  const weekEnd = createWeekEnd({
    getState: () => state,
    // Leaves the scored week's report into day 1 of the next week, in preparation.
    onNextWeek: () => {
      if (!state || !dispatch({ type: 'next_day' })) return;
      screens.show(null);
      hud.update(state);
      syncReport();
      const challenge = weekChallengeToast(state);
      if (challenge) toasts.show(challenge);
      hud.el.querySelector<HTMLElement>('.hud-btn-cta:not([hidden])')?.focus();
    },
    onReplay: replay,
    onMenu: () => {
      saveOnLeave();
      showMenu();
    },
    onRetrySave: () => {
      const r = retryAutosave();
      report.setSaveStatus(r);
      return r;
    },
  });
  screens.add('weekEnd', weekEnd);
  screens.add(
    'bankrupt',
    createBankrupt({
      getState: () => state,
      latestSave: () => latestPlayableSave(storage),
      onRestart: replay,
      onLoadLatest: (slot) => {
        const r = loadGame(slot, storage);
        if (r.ok) startGame(r.value, slot);
        else toasts.show({ level: 'error', icon: 'i-load', title: 'Không tải được bản lưu', text: 'Bản lưu bị hỏng hoặc trình duyệt chặn bộ nhớ.' });
      },
    }),
  );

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
    const speedIndex = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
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
  // Space keeps its usual meaning (press the focused control) on Settings and other screens.
  function spaceTogglesPause(target: EventTarget | null): boolean {
    if (target instanceof Node && (hud.panelEl.contains(target) || report.el.contains(target))) return false;
    return screens.current === null || screens.current === 'pause';
  }
  // A phone may drop a background tab without notice: save the run where it
  // stands, mid-day too, under the same keepAutosave rule as the end of a day.
  // A bankrupt run is not saved, so the slot keeps its last playable day.
  function saveOnLeave(): { written: boolean } {
    if (!state || state.bankrupt || screens.current === 'bankrupt') return { written: true };
    const r = writeAutosave(state, state.day);
    // Seen when the player comes back to the tab: the save was held to keep another tab's run.
    if (autosaveHeld) toasts.show({ level: 'error', icon: 'i-save', title: 'Chưa tự lưu, để giữ ván trước', text: autosaveHeld });
    return r;
  }
  // "Về Main Menu" on the pause screen (#84): save the run where it stands, as
  // when the tab closes, then leave. When that save fails, the pause screen
  // asks first (`force` is its "leave anyway").
  function quitToMenu(force = false): string | null {
    if (!force && !saveOnLeave().written) {
      if (autosaveHeld) return `Chưa lưu được ván này: ${autosaveHeld}`;
      if (autosaveFault === 'invalid') return `Chưa lưu được ván này: ${INVALID_SAVE.toLowerCase()}.`;
      return 'Chưa lưu được ván này: bộ nhớ trình duyệt đầy hoặc bị chặn.';
    }
    showMenu();
    return null;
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
    hud,
    report,
    toasts,
    dispatch,
    update() {
      if (state) hud.update(state);
      syncReport();
      serveHints.update(state, screens.current !== null || report.visible);
      carryHint.update(state, screens.current !== null || report.visible);
      serveNext.update(state, screens.current !== null || report.visible);
    },
    handleEvents(events) {
      if (!state) return;
      tracking.onEvents(events, state);
      // A regular who reaches a milestone gets that toast, not a second "ghé quán" one.
      const milestone = events.some((e) => e.type === 'regular_milestone');
      const expired = highExpiry.take(state);
      let prepSeen = false;
      for (const event of events) {
        let toast = event.type === 'regular_arrived' && milestone ? null : toastForEvent(event, state);
        // Day 1: one toast that hides by itself, then the walkouts only count up next to the HUD;
        // the toast closes as the counter shows, so the two never say it twice (UX-306).
        if (toast && event.type === 'angry' && !serveHints.onWalkout(state)) {
          toast = null;
          toasts.dismiss('angry');
        }
        if (toast && event.type === 'angry' && state.day === 1) toast = { ...toast, visibleMs: DAY1_WALKOUT_TOAST_MS };
        if (toast && event.type === 'angry' && !angryHinted) {
          angryHinted = true;
          toast = { ...toast, text: `${toast.text ?? ''} ${ANGRY_HINT}`.trim() };
        }
        // UX-310: the milestone toast opens the Việc panel at that regular's row.
        if (toast && event.type === 'regular_milestone') {
          const { regularId, milestone: reached } = event;
          // UX-414: with the just-reached milestone's cell open, so its story shows.
          toast = { ...toast, action: { label: MILESTONE_ACTION, run: () => showRegular(regularId, reached) } };
        }
        // E-30: the High price / wage expiry notify gets a button that sets High again (same one toast).
        if (event.type === 'phase' && event.phase === 'preparation') prepSeen = true;
        if (toast && expired.length > 0 && isExpiryNotify(event, prepSeen)) toast = highExpiryToast(expired.shift()!, dispatch);
        if (toast) toasts.show(toast);
        const uniform = uniformUnlockToast(event);
        if (uniform) toasts.show(uniform);
        if (event.type === 'phase') {
          logPlay('phase', event.phase);
          if (event.phase === 'opening') hintSpeed();
        }
        else if (event.type === 'week_ended') logPlay('week_end');
        if (event.type === 'dayEnded') {
          logPlay('day_end');
          // The bankrupt day is not autosaved: the slot keeps the last day the run could still be saved.
          if (state.bankrupt) {
            syncReport();
            continue;
          }
          const r = runAutosave(state, event.day);
          report.setSaveStatus(r);
          weekEnd.setSaveStatus(r);
          // "Đã tự lưu" is a line in the report's footer, not a toast.
          // Memory-only storage: the footer says the day is not kept, and saving by hand would not help (#85).
          if (!r.ok && autosaveFault !== 'memory') {
            toasts.show(
              autosaveHeld
                ? { level: 'error', icon: 'i-save', title: 'Chưa tự lưu, để giữ ván trước', text: autosaveHeld }
                : autosaveFault === 'invalid'
                  ? { level: 'error', icon: 'i-save', title: 'Không tự lưu được', text: `${INVALID_SAVE}.` }
                  : { level: 'error', icon: 'i-save', title: 'Không tự lưu được', text: 'Bộ nhớ trình duyệt đầy hoặc bị chặn. Thử lưu tay trong Tạm dừng.' },
            );
          }
        }
      }
      // Should the sim's notifies move, the button still shows.
      for (const policy of expired) toasts.show(highExpiryToast(policy, dispatch));
    },
    startGame,
    showMenu,
    openPause,
    dispose: () => base.dispose(),
    continueGame(slot) {
      const r = loadGame(slot, storage);
      if (r.ok) {
        startGame(r.value, slot);
        // Tiếp tục opens the newest slot without the load screen's warning.
        mayReplaceAutosave = false;
      }
      // The load screen explains what is wrong with the slot.
      else screens.show('load');
    },
    beforeSettings() {
      if (!state) return 'menu';
      simDispatch(state, { type: 'set_paused', paused: true });
      return 'pause';
    },
    setConsent: chooseConsent,
    onSettingsChange(next) {
      if (state) state.speed = next.gameSpeed;
    },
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
