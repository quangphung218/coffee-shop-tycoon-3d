import {
  DEFAULT_SETTINGS,
  saveSettings,
  type CameraKeys,
  type CameraRotateSpeed,
  type GameSpeed,
  type Language,
  type Quality,
  type ReducedMotion,
  type Settings,
  type TextSize,
} from '../../save/settings';
import { clearPlayLog, exportPlayLog, readPlayLogStatus, type PlayLogPhase } from '../../save/playlog';
import type { AnalyticsConsent } from '../../save/save';
import type { StorageLike } from '../../save/storage';
import { formatMessage, loadLocale, localeReady } from '../../i18n/format';
import { VERSION_LABEL } from '../../version';
import { assistRow } from '../core/assist';
import { createDeliveryLine, type Delivery } from '../core/deliveryLine';
import { h, setChildren, uid } from '../core/dom';
import { dateStamp, downloadText } from '../core/download';
import { formatClock, formatSavedAt } from '../core/format';
import { currentLocale, t } from '../core/i18n';
import { icon, type IconId } from '../core/icons';
import { keyHint } from '../core/keyHint';
import { screenLayer, type Screen } from '../core/screens';
import { phaseLabelAt } from '../core/phase';

export interface SettingsActions {
  /** Called after every change, already saved; apply it to audio, renderer and game. */
  onChange(settings: Settings): void;
  onBack(): void;
  /** Anonymous counts (E-23): the current choice and a change made here (applied and saved by the caller). */
  consent?: {
    get(): AnalyticsConsent;
    set(consent: 'yes' | 'no'): void;
  };
  /**
   * "Khách kiên nhẫn hơn" of the running game (#137): `get` is null when no game
   * is running, and the row hides. Not a setting: it is saved with the game,
   * and "Về mặc định" leaves it alone.
   */
  assist?: {
    get(): boolean | null;
    set(on: boolean): void;
  };
  /** A newer build that waits: one quiet line by the version (#265). */
  delivery?: Delivery;
}

export interface SettingsScreen extends Screen {
  /** Current values shown by the form. */
  readonly value: Settings;
  /** Saves a change made outside the form (the HUD speed buttons) and reports it like one made here. */
  apply(patch: Partial<Settings>): void;
  /** Whether the last change made here was kept (null: none yet), for a form built again in a new language. */
  readonly lastSaved: boolean | null;
  /** Shows the status line of a change (saved, or kept for this session only); null clears it. */
  showSaved(saved: boolean | null): void;
  /** A newer build came in while the screen is up. */
  showUpdate(): void;
}

// The option lists are built when the form is, so their labels follow the locale.
const QUALITY_OPTIONS = (): readonly { value: Quality; label: string }[] => [
  { value: 'low', label: t('screens.settings.low') },
  { value: 'medium', label: t('screens.settings.medium') },
  { value: 'high', label: t('screens.settings.high') },
];
const SPEED_OPTIONS: readonly { value: GameSpeed; label: string }[] = [
  { value: 1, label: '1x' },
  { value: 2, label: '2x' },
  { value: 4, label: '4x' },
  { value: 8, label: '8x' },
];
const ROTATE_OPTIONS = (): readonly { value: CameraRotateSpeed; label: string }[] => [
  { value: 'slow', label: t('screens.settings.slow') },
  { value: 'normal', label: t('screens.settings.medium') },
  { value: 'fast', label: t('screens.settings.fast') },
];
const MOTION_OPTIONS = (): readonly { value: ReducedMotion; label: string }[] => [
  { value: 'system', label: t('screens.settings.motionSystem') },
  { value: 'reduce', label: t('screens.settings.motionReduce') },
];
const TEXT_SIZE_OPTIONS = (): readonly { value: TextSize; label: string }[] => [
  { value: 'small', label: t('screens.settings.small') },
  { value: 'medium', label: t('screens.settings.medium') },
  { value: 'large', label: t('screens.settings.large') },
];
// Each language is named in itself, the same in every locale (#134).
const LANGUAGE_OPTIONS = (): readonly { value: Language; label: string }[] => [
  { value: 'vi', label: t('screens.settings.languageVi') },
  { value: 'en', label: t('screens.settings.languageEn') },
];
const CONSENT_OPTIONS = (): readonly { value: 'yes' | 'no'; label: string }[] => [
  { value: 'yes', label: t('screens.settings.consentYes') },
  { value: 'no', label: t('screens.settings.consentNo') },
];
/** The Settings row for anonymous counts (E-23), in Vietnamese for tests; the row calls t(). */
export const CONSENT_LABEL = formatMessage('vi', 'screens.settings.consent');
export const CONSENT_HINT = formatMessage('vi', 'screens.settings.consentHint');
/** UX-407: the status line after a change of the Số liệu ẩn danh row. */
export const CONSENT_SAVED: Record<'yes' | 'no', string> = {
  yes: formatMessage('vi', 'screens.settings.consentOn'),
  no: formatMessage('vi', 'screens.settings.consentOff'),
};
// A no-break space before "·" keeps the dot off the start of a wrapped line.
const CAMERA_KEY_OPTIONS = (): readonly { value: CameraKeys; label: string }[] => [
  { value: 'qe-wasd', label: t('screens.settings.keysWasd') },
  { value: 'qa-arrows', label: t('screens.settings.keysArrows') },
];

/** How long "Về mặc định" and "Xoá" stay armed waiting for a second click, ms. */
const RESET_CONFIRM_MS = 3000;

function playLogPhaseLabel(phase: PlayLogPhase, minute: number): string {
  if (phase === 'menu') return t('screens.menu.title');
  if (phase === 'week_end') return t('screens.settings.weekEnd');
  return phaseLabelAt(phase, minute);
}

/**
 * Settings grouped into Âm thanh, Hiển thị, Trợ năng, Điều khiển and Trò chơi, each item
 * with a one-line purpose, then Số liệu chơi (play log view, export, clear).
 * Every change applies at once and is saved; there is no Save button.
 * "Về mặc định" and "Xoá" confirm in place (no modal).
 */
export function createSettings(storage: StorageLike, initial: Settings, actions: SettingsActions): SettingsScreen {
  let value: Settings = { ...initial };
  const titleId = uid('set-title');
  const status = h('span', { class: 'status-line', attrs: { role: 'status' } });
  let lastSaved: boolean | null = null;

  function showSaved(saved: boolean | null): void {
    lastSaved = saved;
    status.classList.toggle('is-error', saved === false);
    if (saved === null) setChildren(status);
    else setChildren(status, icon(saved ? 'i-ok' : 'i-warning', { size: 16 }), t(saved ? 'screens.settings.saved' : 'screens.settings.notSaved'));
  }

  function commit(patch: Partial<Settings>): void {
    value = { ...value, ...patch };
    showSaved(saveSettings(value, storage));
    actions.onChange({ ...value });
  }

  /** The language picked while its catalogue is still on its way (#191). */
  let loadingLanguage: Language | null = null;

  /**
   * Applies a language once its catalogue is in, so no frame shows the new
   * choice in the old words. If it does not load, the language stays as it is.
   */
  function pickLanguage(lang: Language): void {
    loadingLanguage = null;
    if (localeReady(lang)) {
      commit({ language: lang });
      return;
    }
    loadingLanguage = lang;
    status.classList.remove('is-error');
    setChildren(status, icon('i-info', { size: 16 }), t('screens.settings.languageLoading'));
    loadLocale(lang).then(
      () => {
        // Another choice since then wins.
        if (loadingLanguage !== lang) return;
        loadingLanguage = null;
        commit({ language: lang });
      },
      (err: unknown) => {
        console.error('Language failed to load', err);
        if (loadingLanguage !== lang) return;
        loadingLanguage = null;
        language.sync();
        status.classList.add('is-error');
        setChildren(status, icon('i-warning', { size: 16 }), t('screens.settings.languageFailed'));
      },
    );
  }

  function range(iconId: IconId, label: string, hint: string | null, key: 'musicVolume' | 'sfxVolume'): { row: HTMLElement; sync(): void } {
    const id = uid(key);
    const out = h('span', { class: 'range-val', attrs: { 'aria-hidden': 'true' } });
    const input = h('input', { class: 'range', id, attrs: { type: 'range', min: 0, max: 100, step: 5, name: key } });
    const sync = (): void => {
      const pct = Math.round(value[key] * 100);
      input.value = String(pct);
      input.setAttribute('aria-valuetext', t('screens.settings.percent', { pct }));
      out.textContent = `${pct}%`;
    };
    input.addEventListener('input', () => {
      commit({ [key]: Number(input.value) / 100 });
      sync();
    });
    const row = h(
      'div',
      { class: 'set-row' },
      h('div', { class: 'field' }, h('label', { class: 'label', attrs: { for: id } }, icon(iconId), label), hint ? h('span', { class: 'hint', text: hint }) : null),
      h('div', { class: 'range-wrap' }, input, out),
    );
    return { row, sync };
  }

  function seg<T extends string | number>(
    iconId: IconId,
    label: string,
    hint: string | null,
    name: string,
    options: readonly { value: T; label: string }[],
    get: () => T,
    set: (v: T) => void,
  ): { row: HTMLElement; sync(): void } {
    const labelId = uid(name);
    const group = uid(name);
    const radios = options.map((o) =>
      h('input', { attrs: { type: 'radio', name: group, value: String(o.value), 'data-setting': name }, on: { change: () => set(o.value) } }),
    );
    const sync = (): void => {
      radios.forEach((r, i) => (r.checked = options[i]!.value === get()));
    };
    const row = h(
      'div',
      { class: 'set-row' },
      h('div', { class: 'field' }, h('span', { class: 'label', id: labelId }, icon(iconId), label), hint ? h('span', { class: 'hint', text: hint }) : null),
      h(
        'div',
        { class: 'seg', attrs: { role: 'radiogroup', 'aria-labelledby': labelId } },
        ...options.map((o, i) => h('label', { class: 'seg-opt' }, radios[i]!, h('span', { text: o.label }))),
      ),
    );
    return { row, sync };
  }

  const language = seg(
    'i-social',
    t('screens.settings.language'),
    null,
    'language',
    LANGUAGE_OPTIONS(),
    // What the page shows: not value.language, whose catalogue may have failed to load (#191).
    () => loadingLanguage ?? currentLocale(),
    pickLanguage,
  );
  // English chosen but shown in Vietnamese (its catalogue failed, #191): Tiếng Việt is
  // already checked, so choosing it fires no change event, only a click.
  language.row.addEventListener('click', (e) => {
    const input = e.target;
    if (input instanceof HTMLInputElement && input.value === currentLocale() && input.value !== value.language) pickLanguage(input.value as Language);
  });
  // Each option is read in its own language (lang), whatever the page's is.
  language.row.querySelectorAll<HTMLElement>('.seg-opt span').forEach((span, i) => span.setAttribute('lang', LANGUAGE_OPTIONS()[i]!.value));
  const music = range('i-music', t('screens.settings.music'), null, 'musicVolume');
  const sfx = range('i-sound', t('screens.settings.sfx'), t('screens.settings.sfxHint'), 'sfxVolume');
  const quality = seg(
    'i-quality',
    t('screens.settings.quality'),
    t('screens.settings.qualityHint'),
    'quality',
    QUALITY_OPTIONS(),
    () => value.quality,
    (q) => commit({ quality: q }),
  );
  const motion = seg(
    'i-rest',
    t('screens.settings.motion'),
    t('screens.settings.motionHint'),
    'reducedMotion',
    MOTION_OPTIONS(),
    () => value.reducedMotion,
    (m) => commit({ reducedMotion: m }),
  );
  const textSize = seg(
    'i-expand',
    t('screens.settings.textSize'),
    t('screens.settings.textSizeHint'),
    'textSize',
    TEXT_SIZE_OPTIONS(),
    () => value.textSize,
    (size) => commit({ textSize: size }),
  );
  const assistActions = actions.assist;
  const assist = assistActions
    ? assistRow((on) => {
        assistActions.set(on);
        status.classList.remove('is-error');
        setChildren(status, icon('i-ok', { size: 16 }), t(on ? 'screens.pause.assistOn' : 'screens.pause.assistOff'));
      })
    : null;
  /** Shows the assist row only while a game runs, with that game's value. */
  function syncAssist(): void {
    if (!assist || !assistActions) return;
    const on = assistActions.get();
    assist.row.hidden = on === null;
    if (on !== null) assist.sync(on);
  }
  const cameraKeys = seg(
    'i-camera',
    t('screens.settings.cameraKeys'),
    null,
    'cameraKeys',
    CAMERA_KEY_OPTIONS(),
    () => value.cameraKeys,
    (k) => {
      commit({ cameraKeys: k });
      syncKeys();
    },
  );
  const rotate = seg(
    'i-camera',
    t('screens.settings.rotate'),
    t('screens.settings.rotateHint'),
    'cameraRotateSpeed',
    ROTATE_OPTIONS(),
    () => value.cameraRotateSpeed,
    (r) => commit({ cameraRotateSpeed: r }),
  );
  const speed = seg(
    'i-speed-2',
    t('screens.settings.speed'),
    t('screens.settings.speedHint'),
    'speed',
    SPEED_OPTIONS,
    () => value.gameSpeed,
    (s) => commit({ gameSpeed: s }),
  );
  // A touch screen has no number keys (UX-517).
  keyHint(speed.row.querySelector('.hint')!);

  // Neither option is checked until the player answers (consent 'unasked').
  const consentActions = actions.consent;
  const consent = consentActions
    ? seg(
        'i-chart',
        t('screens.settings.consent'),
        t('screens.settings.consentHint'),
        'analyticsConsent',
        CONSENT_OPTIONS(),
        () => consentActions.get() as 'yes' | 'no',
        (c) => {
          consentActions.set(c);
          status.classList.remove('is-error');
          setChildren(status, icon('i-ok', { size: 16 }), t(c === 'yes' ? 'screens.settings.consentOn' : 'screens.settings.consentOff'));
        },
      )
    : null;

  const keysList = h('div', { class: 'keys' });

  function syncKeys(): void {
    const wasd = value.cameraKeys === 'qe-wasd';
    keysList.replaceChildren(
      h('span', { text: t(wasd ? 'screens.settings.keyMoveWasd' : 'screens.settings.keyMoveArrows') }),
      h('span', { text: t(wasd ? 'screens.settings.keyRotateQe' : 'screens.settings.keyRotateQa') }),
      h('span', { text: t('screens.settings.keyMouse') }),
      h('span', { text: t('screens.settings.keySpace') }),
      h('span', { text: t('screens.settings.keyHome') }),
      h('span', { text: t('screens.settings.keyEsc') }),
    );
  }

  function syncAll(): void {
    language.sync();
    music.sync();
    sfx.sync();
    quality.sync();
    motion.sync();
    textSize.sync();
    syncAssist();
    cameraKeys.sync();
    rotate.sync();
    speed.sync();
    consent?.sync();
    syncKeys();
  }

  // "Về mặc định": first click arms it (label changes for RESET_CONFIRM_MS),
  // a second click within that window resets. One signal changes: the text.
  let resetArmed = false;
  let resetTimer: ReturnType<typeof setTimeout> | null = null;
  const resetBtn = h('button', { class: 'btn btn-secondary', attrs: { type: 'button' } });
  function paintReset(): void {
    setChildren(resetBtn, icon('i-reset'), t(resetArmed ? 'screens.settings.resetArmed' : 'screens.settings.reset'));
  }
  function disarmReset(): void {
    resetArmed = false;
    if (resetTimer !== null) clearTimeout(resetTimer);
    resetTimer = null;
    paintReset();
  }
  resetBtn.addEventListener('click', () => {
    if (!resetArmed) {
      resetArmed = true;
      paintReset();
      resetTimer = setTimeout(disarmReset, RESET_CONFIRM_MS);
      return;
    }
    disarmReset();
    // The language stays: a reset should not leave the player in one they cannot read (#134).
    commit({ ...DEFAULT_SETTINGS, language: value.language });
    syncAll();
  });
  paintReset();

  // Số liệu chơi: where the player last stopped, the raw JSON and its export.
  const playLogTitleId = uid('set-playlog');
  const playLogSummary = h('p', { class: 'playlog-summary' });
  const playLogPre = h('pre', { class: 'playlog-json' });
  // Export and "Xoá" report here, next to their buttons. aria-live rather than
  // role="status": the form's own status line stays the first one.
  const playLogNote = h('span', { class: 'status-line playlog-note', attrs: { 'aria-live': 'polite' } });
  function notePlayLog(ok: boolean, text: string): void {
    playLogNote.classList.toggle('is-error', !ok);
    setChildren(playLogNote, icon(ok ? 'i-ok' : 'i-warning', { size: 16 }), text);
  }
  function syncPlayLog(): void {
    const read = readPlayLogStatus(storage);
    playLogSummary.classList.toggle('is-error', !read.ok);
    if (!read.ok) {
      playLogSummary.setAttribute('role', 'alert');
      setChildren(
        playLogSummary,
        icon('i-warning', { size: 16 }),
        t('screens.settings.playLogUnreadable'),
      );
    } else {
      playLogSummary.removeAttribute('role');
      const last = read.entries.at(-1);
      playLogSummary.textContent = last
        ? t('screens.settings.playLogLast', { day: last.day, phase: playLogPhaseLabel(last.phase, last.minute), clock: formatClock(last.minute), at: formatSavedAt(last.at) })
        : t('screens.settings.playLogNone');
    }
    playLogPre.textContent = exportPlayLog(storage);
  }

  // Where blob URLs are missing or refuse the Blob (jsdom, locked-down browsers)
  // the JSON is still readable in "Xem chi tiết".
  function downloadPlayLog(): void {
    if (downloadText(exportPlayLog(storage), `playlog-${dateStamp(Date.now())}.json`, form)) setChildren(playLogNote);
    else notePlayLog(false, t('screens.settings.playLogNoDownload'));
  }
  const exportBtn = h(
    'button',
    { class: 'btn btn-secondary', attrs: { type: 'button' }, on: { click: downloadPlayLog } },
    icon('i-save'),
    t('screens.settings.exportJson'),
  );

  // "Xoá" confirms in place like "Về mặc định".
  let clearArmed = false;
  let clearTimer: ReturnType<typeof setTimeout> | null = null;
  const clearBtn = h('button', { class: 'btn btn-secondary', attrs: { type: 'button' } });
  function paintClear(): void {
    setChildren(clearBtn, icon('i-delete'), t(clearArmed ? 'screens.settings.clearArmed' : 'screens.load.delete'));
  }
  function disarmClear(): void {
    clearArmed = false;
    if (clearTimer !== null) clearTimeout(clearTimer);
    clearTimer = null;
    paintClear();
  }
  clearBtn.addEventListener('click', () => {
    if (!clearArmed) {
      clearArmed = true;
      paintClear();
      clearTimer = setTimeout(disarmClear, RESET_CONFIRM_MS);
      return;
    }
    disarmClear();
    const cleared = clearPlayLog(storage);
    notePlayLog(
      cleared,
      cleared
        ? t('screens.settings.playLogCleared')
        : t('screens.settings.playLogNotCleared'),
    );
    syncPlayLog();
  });
  paintClear();

  const playLogGroup = h(
    'section',
    { class: 'set-group playlog', attrs: { 'aria-labelledby': playLogTitleId } },
    h('p', { class: 'playlog-title', id: playLogTitleId, text: t('screens.settings.playLog') }),
    playLogSummary,
    h('details', { class: 'keys-details playlog-details' }, h('summary', {}, icon('i-chevron-down', { size: 16 }), t('screens.settings.viewJson')), playLogPre),
    h('div', { class: 'playlog-actions' }, exportBtn, clearBtn),
    playLogNote,
  );

  function group(title: string, ...rows: HTMLElement[]): HTMLElement {
    const id = uid('set-group');
    return h('section', { class: 'set-group', attrs: { 'aria-labelledby': id } }, h('p', { class: 'section-title', id, text: title }), ...rows);
  }
  function languageGroup(): HTMLElement {
    const id = uid('set-group');
    return h('section', { class: 'set-group', attrs: { 'aria-labelledby': id, 'data-group': 'language' } }, h('p', { class: 'section-title', id, text: t('screens.settings.language') }), language.row);
  }
  // UX-412: camera keys, mouse rotate speed and shortcuts mean nothing on a touch screen.
  const controls = keyHint(
    group(
      t('screens.settings.controls'),
      cameraKeys.row,
      rotate.row,
      h('details', { class: 'keys-details' }, h('summary', {}, icon('i-chevron-down', { size: 16 }), t('screens.settings.shortcuts')), keysList),
    ),
  );

  const update = createDeliveryLine(actions.delivery ?? { ready: () => false, take: () => Promise.resolve(null) });
  // Title and footer stay put; only .settings-body scrolls (see ui.css).
  const done = h('button', { class: 'btn btn-primary', attrs: { type: 'button' }, on: { click: () => actions.onBack() } }, t('screens.settings.done'));
  const form = h(
    'form',
    { class: 'card w-wide settings-sheet', attrs: { 'aria-labelledby': titleId } },
    h('div', { class: 'settings-head' }, h('h2', { id: titleId }, icon('i-settings', { size: 32 }), t('screens.menu.settings'))),
    h(
      'div',
      { class: 'settings-body' },
      // First, so a player who cannot read the current language still finds it.
      languageGroup(),
      group(t('screens.settings.sound'), music.row, sfx.row),
      group(t('screens.settings.display'), quality.row, motion.row),
      group(t('screens.settings.access'), textSize.row, ...(assist ? [assist.row] : [])),
      controls,
      group(t('screens.settings.game'), speed.row, ...(consent ? [consent.row] : [])),
      playLogGroup,
      update.el,
      h('p', { class: 'hint app-version', text: t('screens.settings.version', { version: VERSION_LABEL }) }),
    ),
    h('div', { class: 'foot settings-foot' }, status, resetBtn, done),
  );
  form.addEventListener('submit', (e) => e.preventDefault());

  const el = screenLayer(form, { variant: 'scrim', label: t('screens.menu.settings'), modal: true });
  el.classList.add('is-sheet');
  return {
    el,
    get value() {
      return { ...value };
    },
    apply(patch) {
      value = { ...value, ...patch };
      saveSettings(value, storage);
      syncAll();
      actions.onChange({ ...value });
    },
    get lastSaved() {
      return lastSaved;
    },
    showSaved,
    showUpdate: () => update.sync(),
    onShow: () => {
      update.sync();
      showSaved(null);
      setChildren(playLogNote);
      disarmReset();
      disarmClear();
      syncAll();
      syncPlayLog();
    },
    initialFocus: () => form.querySelector<HTMLElement>('input'),
    onEscape: () => {
      actions.onBack();
      return true;
    },
  };
}
