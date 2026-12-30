// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatMessage, type Locale } from '../../src/i18n/format';
import type { MessageKey } from '../../src/i18n/vi';
import { saveKey } from '../../src/save/save';
import { DEFAULT_SETTINGS, detectLanguage, loadSettings, saveSettings, SETTINGS_KEY, storedLanguage, type Settings } from '../../src/save/settings';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { currentLocale, setLocale } from '../../src/ui/core/i18n';
import { listPanels } from '../../src/ui/hud/panels';
import { registerPrepPanels } from '../../src/ui/panels';
import { registerReviewsPanel } from '../../src/ui/report';
import { createShell, type Shell } from '../../src/ui/screens/shell';
import { playDay } from '../integration/helpers';

/**
 * #134: "Ngôn ngữ / Language" in Settings. A change applies at once, without
 * a reload, to the open screen and to every screen and part of the game UI
 * shown after it; it is saved; <html lang> follows; the running game, its
 * line and what the report showed go on.
 */

const en = (key: MessageKey, params?: Record<string, number | string>): string => formatMessage('en', key, params);
const vt = (key: MessageKey, params?: Record<string, number | string>): string => formatMessage('vi', key, params);

const shells: Shell[] = [];
const offs: (() => void)[] = [];
afterEach(() => {
  for (const s of shells.splice(0)) s.dispose();
  for (const off of offs.splice(0)) off();
  document.body.replaceChildren();
  document.documentElement.lang = '';
  setLocale('vi');
  vi.restoreAllMocks();
});

function open(storage: StorageLike = createMemoryStorage(), settings: Partial<Settings> = {}): { root: HTMLElement; shell: Shell; storage: StorageLike } {
  const root = document.createElement('div');
  document.body.append(root);
  const shell = createShell({ root, storage, settings: { ...DEFAULT_SETTINGS, ...settings }, seed: () => 7 });
  shells.push(shell);
  return { root, shell, storage };
}

// The report overlay is a .ui-screen too; this is the screen the manager shows.
const visible = (root: HTMLElement): HTMLElement => root.querySelector<HTMLElement>('.ui-screen:not([hidden]):not([data-screen="report"])')!;
const langRadio = (root: HTMLElement, lang: Locale): HTMLInputElement => visible(root).querySelector<HTMLInputElement>(`input[data-setting="language"][value="${lang}"]`)!;

function pick(root: HTMLElement, lang: Locale): void {
  const radio = langRadio(root, lang);
  radio.checked = true;
  radio.dispatchEvent(new Event('change', { bubbles: true }));
}

function clickText(root: ParentNode, text: string): void {
  const b = [...root.querySelectorAll<HTMLButtonElement>('button')].find((x) => x.textContent?.includes(text) || x.getAttribute('aria-label') === text);
  if (!b) throw new Error(`no button "${text}"`);
  b.click();
}

function newRun(root: HTMLElement, name: string, label = vt('screens.menu.difficulty')): void {
  clickText(visible(root), label);
  const input = visible(root).querySelector<HTMLInputElement>('input[type="text"]')!;
  input.value = name;
  visible(root).querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

describe('#134 language setting: storage and first run', () => {
  it('a first run follows the browser: Vietnamese for vi*, English for anything else', () => {
    expect(detectLanguage(['vi-VN', 'en'])).toBe('vi');
    expect(detectLanguage(['vi'])).toBe('vi');
    expect(detectLanguage(['en-US', 'vi'])).toBe('en');
    expect(detectLanguage(['fr-FR'])).toBe('en');
    expect(detectLanguage(['', 'vi-VN'])).toBe('vi');
    expect(detectLanguage([])).toBe('en');
    expect(detectLanguage(['video'])).toBe('en');
  });

  it('storedLanguage is null until a language is saved, so loadSettings of nothing still equals the defaults', () => {
    const storage = createMemoryStorage();
    expect(storedLanguage(storage)).toBeNull();
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
    storage.setItem(SETTINGS_KEY, JSON.stringify({ musicVolume: 0.3 }));
    expect(storedLanguage(storage)).toBeNull();
    storage.setItem(SETTINGS_KEY, JSON.stringify({ language: 'de' }));
    expect(storedLanguage(storage)).toBeNull();
    expect(loadSettings(storage).language).toBe('vi');
    storage.setItem(SETTINGS_KEY, '{oops');
    expect(storedLanguage(storage)).toBeNull();
    saveSettings({ ...DEFAULT_SETTINGS, language: 'en' }, storage);
    expect(storedLanguage(storage)).toBe('en');
    expect(loadSettings(storage).language).toBe('en');
  });

  it('the shell applies the language before the first screen shows: locale and <html lang>', () => {
    const { root } = open(createMemoryStorage(), { language: 'en' });
    expect(currentLocale()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(visible(root).textContent).toContain(en('screens.menu.difficulty'));
    expect(visible(root).textContent).not.toContain(vt('screens.menu.difficulty'));
  });
});

describe('#134 language setting: Settings screen', () => {
  it('shows "Ngôn ngữ / Language" first, each option named in its own language', () => {
    const { root } = open();
    clickText(visible(root), vt('screens.menu.settings'));
    const group = visible(root).querySelector<HTMLElement>('.settings-body > .set-group')!;
    expect(group.dataset.group).toBe('language');
    expect(group.querySelector('.section-title')!.textContent).toBe('Ngôn ngữ / Language');
    const labels = [...group.querySelectorAll<HTMLElement>('.seg-opt span')].map((s) => [s.textContent, s.lang]);
    expect(labels).toEqual([['Tiếng Việt', 'vi'], ['English', 'en']]);
    expect(langRadio(root, 'vi').checked).toBe(true);
  });

  it('switching to English rebuilds the open Settings at once, saves it, sets <html lang> and keeps focus on English', () => {
    const { root, storage } = open();
    clickText(visible(root), vt('screens.menu.settings'));
    const before = visible(root);
    pick(root, 'en');
    const now = visible(root);
    expect(now).not.toBe(before);
    expect(before.isConnected).toBe(false);
    expect(now.querySelector('h2')!.textContent).toBe(en('screens.menu.settings'));
    expect(now.textContent).toContain(en('screens.settings.sound'));
    expect(now.textContent).not.toContain(vt('screens.settings.sound'));
    expect(now.querySelector('[role="status"]')!.textContent).toBe(en('screens.settings.saved'));
    expect(document.documentElement.lang).toBe('en');
    expect(loadSettings(storage).language).toBe('en');
    expect(document.activeElement).toBe(langRadio(root, 'en'));
    expect(langRadio(root, 'en').checked).toBe(true);
    // Back on the main menu, in English, with one copy of each screen.
    clickText(now, en('screens.settings.done'));
    expect(visible(root).textContent).toContain(en('screens.menu.difficulty'));
    expect(root.querySelectorAll('.settings-sheet')).toHaveLength(1);
    expect(root.querySelectorAll('.w-menu')).toHaveLength(1);
  });

  /** Menu → Chơi mới, types into the form (#134 review 🔴1: a language change rebuilt it empty), then back to the menu. */
  function typeNewGame(root: HTMLElement, typed: { name?: string; seed?: string }): HTMLElement {
    clickText(visible(root), vt('screens.menu.difficulty'));
    const form = visible(root);
    const set = (sel: string, value: string): void => {
      const el = form.querySelector<HTMLInputElement | HTMLSelectElement>(sel)!;
      el.value = value;
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    };
    if (typed.name !== undefined) set('input[name="shop-name"]', typed.name);
    if (typed.seed !== undefined) set('input[name="seed"]', typed.seed);
    const hard = form.querySelector<HTMLInputElement>('input[name="difficulty"][value="hard"]')!;
    hard.checked = true;
    hard.dispatchEvent(new Event('change', { bubbles: true }));
    set('select[name="start-money"]', form.querySelector<HTMLSelectElement>('select[name="start-money"]')!.options[2]!.value);
    set('select[name="customerMult"]', '1.5');
    set('select[name="patienceMult"]', '0.5');
    form.querySelector<HTMLDetailsElement>('details.ng-custom')!.open = true;
    form.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return form;
  }

  it('a language change keeps what the player typed in Chơi mới: name, seed, difficulty and Tuỳ chỉnh', () => {
    const { root } = open();
    const old = typeNewGame(root, { name: 'Quán Mây Của Tôi', seed: '424242' });
    const money = old.querySelector<HTMLSelectElement>('select[name="start-money"]')!.value;
    clickText(visible(root), vt('screens.menu.settings'));
    pick(root, 'en');
    clickText(visible(root), en('screens.settings.done'));
    clickText(visible(root), en('screens.menu.difficulty'));
    const form = visible(root);
    expect(form).not.toBe(old);
    expect(form.querySelector('h2')!.textContent).toContain(en('screens.menu.newGame'));
    expect(form.querySelector<HTMLInputElement>('input[name="shop-name"]')!.value).toBe('Quán Mây Của Tôi');
    expect(form.querySelector<HTMLInputElement>('input[name="seed"]')!.value).toBe('424242');
    expect(form.querySelector<HTMLInputElement>('input[name="difficulty"]:checked')!.value).toBe('hard');
    expect(form.querySelector<HTMLSelectElement>('select[name="start-money"]')!.value).toBe(money);
    expect(form.querySelector<HTMLSelectElement>('select[name="customerMult"]')!.value).toBe('1.5');
    expect(form.querySelector<HTMLSelectElement>('select[name="patienceMult"]')!.value).toBe('0.5');
    expect(form.querySelector<HTMLDetailsElement>('details.ng-custom')!.open).toBe(true);
    expect(root.querySelectorAll('input[name="shop-name"]')).toHaveLength(1);
  });

  it('an untouched Chơi mới follows the language: the default name and a fresh random seed', () => {
    const { root } = open();
    clickText(visible(root), vt('screens.menu.difficulty'));
    expect(visible(root).querySelector<HTMLInputElement>('input[name="shop-name"]')!.value).toBe(vt('screens.newGame.defaultName'));
    visible(root).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    clickText(visible(root), vt('screens.menu.settings'));
    pick(root, 'en');
    clickText(visible(root), en('screens.settings.done'));
    clickText(visible(root), en('screens.menu.difficulty'));
    expect(visible(root).querySelector<HTMLInputElement>('input[name="shop-name"]')!.value).toBe(en('screens.newGame.defaultName'));
    expect(visible(root).querySelector<HTMLInputElement>('input[name="seed"]')!.value).toBe('7');
  });

  it('keeps the screens in their order under the root after a rebuild', () => {
    const { root } = open();
    const order = (): string[] => [...root.children].filter((el) => el.classList.contains('ui-screen')).map((el) => el.getAttribute('aria-label') ?? '');
    // Cài đặt joins the others when it first opens.
    clickText(visible(root), vt('screens.menu.settings'));
    const viOrder = order();
    pick(root, 'en');
    const enOrder = order();
    expect(enOrder).toHaveLength(viOrder.length);
    pick(root, 'vi');
    expect(order()).toEqual(viOrder);
  });

  it('the language persists: a new page opens in the saved one', () => {
    const storage = createMemoryStorage();
    const first = open(storage);
    clickText(visible(first.root), vt('screens.menu.settings'));
    pick(first.root, 'en');
    shells.splice(0).forEach((s) => s.dispose());
    document.body.replaceChildren();
    setLocale('vi');
    const second = open(storage, loadSettings(storage));
    expect(visible(second.root).textContent).toContain(en('screens.menu.difficulty'));
    expect(document.documentElement.lang).toBe('en');
  });

  it('"Về mặc định" keeps the language (an English player is not sent to Vietnamese)', () => {
    const { root, storage } = open(createMemoryStorage(), { language: 'en', musicVolume: 0.1 });
    clickText(visible(root), en('screens.menu.settings'));
    const reset = (): void => clickText(visible(root), en('screens.settings.reset'));
    reset();
    clickText(visible(root), en('screens.settings.resetArmed'));
    expect(loadSettings(storage)).toEqual({ ...DEFAULT_SETTINGS, language: 'en' });
    expect(currentLocale()).toBe('en');
    expect(langRadio(root, 'en').checked).toBe(true);
  });
});

describe('#134 language setting: during a game', () => {
  function inGame(storage: StorageLike = createMemoryStorage()): { root: HTMLElement; shell: Shell; storage: StorageLike } {
    if (!listPanels().some((p) => p.id === 'tasks')) offs.push(registerPrepPanels(), registerReviewsPanel());
    const t = open(storage);
    newRun(t.root, 'Quán Đổi Chữ');
    return t;
  }

  function settingsFromPause(root: HTMLElement, shell: Shell, label = vt('screens.menu.settings')): void {
    shell.openPause();
    clickText(visible(root), label);
  }

  it('rebuilds the HUD, the dock labels, Pause and the hints in English; the dock stays inert under Settings', () => {
    const { root, shell } = inGame();
    const oldHud = shell.hud.el;
    settingsFromPause(root, shell);
    pick(root, 'en');
    expect(oldHud.isConnected).toBe(false);
    expect(shell.hud.el.isConnected).toBe(true);
    expect(shell.hud.el.querySelector('.dock')!.hasAttribute('inert')).toBe(true);
    const dock = shell.hud.el.querySelector('.dock')!.textContent!;
    expect(dock).toContain(en('panels.index.inventory'));
    expect(dock).not.toContain(vt('panels.index.inventory'));
    clickText(visible(root), en('screens.settings.done'));
    // Back where Settings was opened from: Pause, in English, the game still paused.
    expect(shell.screen).toBe('pause');
    expect(shell.state!.paused).toBe(true);
    expect(visible(root).textContent).toContain(en('screens.menu.continue'));
    expect(visible(root).textContent).toContain('Quán Đổi Chữ');
    clickText(visible(root), en('screens.menu.continue'));
    expect(shell.hud.el.querySelector('.dock')!.hasAttribute('inert')).toBe(false);
    expect(root.querySelectorAll('.hud')).toHaveLength(1);
    expect(root.querySelector('[data-skip-overlay] .skip-card')!.textContent).toContain(en('screens.game.skipping'));
    expect(root.querySelector('.serve-next-btn')!.textContent).toContain(en('hud.serveNext.button'));
  });

  it('the running game, its line and its slot go on: the next autosave writes the same key, nothing else', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 9, 10) });
    const { root, shell, storage } = inGame();
    const state = shell.state!;
    const { runId, branchId } = state;
    shell.handleEvents([{ type: 'dayEnded', day: 1 }]);
    const keys = (): string[] => Array.from({ length: storage.length }, (_, i) => storage.key(i)!).filter((k) => k !== SETTINGS_KEY).sort();
    const before = keys();
    settingsFromPause(root, shell);
    pick(root, 'en');
    clickText(visible(root), en('screens.settings.done'));
    expect(shell.state).toBe(state);
    expect(state.runId).toBe(runId);
    expect(state.branchId).toBe(branchId);
    state.day = 2;
    vi.setSystemTime(Date.now() + 60_000);
    shell.handleEvents([{ type: 'dayEnded', day: 2 }]);
    expect(keys()).toEqual(before);
    vi.useRealTimers();
  });

  it('the report keeps a failed autosave line with its retry button, its tab, and does not celebrate twice', () => {
    const storage = createMemoryStorage();
    const { root, shell } = inGame(storage);
    playDay(shell.state!);
    shell.state!.events = [];
    const setItem = storage.setItem.bind(storage);
    storage.setItem = (key, value) => {
      if (key.startsWith(saveKey('line:').slice(0, -1))) throw new DOMException('full', 'QuotaExceededError');
      setItem(key, value);
    };
    shell.handleEvents([{ type: 'dayEnded', day: shell.state!.day }]);
    shell.update();
    expect(shell.report.visible).toBe(true);
    expect(shell.report.el.querySelector('[data-action="retry-save"]')).not.toBeNull();
    shell.report.showTab('insights');
    const carried = shell.report.carry();
    storage.setItem = setItem;
    // Settings over the report (the HUD's button), then English.
    settingsFromPause(root, shell);
    pick(root, 'en');
    clickText(visible(root), en('screens.settings.done'));
    clickText(visible(root), en('screens.menu.continue'));
    shell.update();
    expect(shell.report.visible).toBe(true);
    const retry = shell.report.el.querySelector<HTMLButtonElement>('[data-action="retry-save"]');
    expect(retry).not.toBeNull();
    // #161: the reason is carried as a kind, so it is said again in English.
    expect(shell.report.el.querySelector('[data-save]')!.textContent).toContain(en('report.saveFailedWhy', { day: shell.state!.day, reason: en('screens.game.quotaSave') }));
    expect(shell.report.tab).toBe('insights');
    expect(shell.report.carry().celebrated).toBe(carried.celebrated);
    expect(shell.report.carry().saveStatus).toEqual(carried.saveStatus);
    expect(root.querySelectorAll('[data-screen="report"]')).toHaveLength(1);
    // The retry still writes this line's autosave.
    retry!.click();
    expect(shell.report.carry().saveStatus?.ok).toBe(true);
  });

  it('a level-up report already celebrated is not celebrated again by the rebuilt report', () => {
    const { root, shell } = inGame();
    playDay(shell.state!);
    shell.state!.events = [];
    shell.state!.lastReport = { ...shell.state!.lastReport!, levelUp: { level: 2, unlocks: { menu: [], upgrades: [], tools: [] } } };
    shell.update();
    const celebrated = shell.report.carry().celebrated;
    expect(celebrated).toBe(shell.state!.lastReport);
    settingsFromPause(root, shell);
    pick(root, 'en');
    expect(shell.report.carry().celebrated).toBe(celebrated);
  });

  it('switching back to Vietnamese gives the Vietnamese UI again', () => {
    const { root, shell } = inGame();
    settingsFromPause(root, shell);
    pick(root, 'en');
    pick(root, 'vi');
    expect(document.documentElement.lang).toBe('vi');
    expect(shell.hud.el.querySelector('.dock')!.textContent).toContain(vt('panels.index.inventory'));
    expect(visible(root).querySelector('h2')!.textContent).toBe(vt('screens.menu.settings'));
  });
});
