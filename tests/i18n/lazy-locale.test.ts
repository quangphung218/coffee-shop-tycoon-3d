// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Shell } from '../../src/ui/screens/shell';

/**
 * #191: English is its own chunk. Each test starts from fresh modules, so the
 * catalogue tests/setup/locales.ts loaded is gone, and decides when (or
 * whether) the chunk arrives.
 */

const { en: enCatalogue } = await import('../../src/i18n/en');

/** The chunk of the current test: arrive() or fail() settles the import on its way. */
let chunk: { asked: number; arrive(): void; fail(): void };

async function fresh() {
  vi.resetModules();
  const waiting: { resolve(): void; reject(e: Error): void }[] = [];
  chunk = {
    asked: 0,
    arrive: () => waiting.splice(0).forEach((w) => w.resolve()),
    fail: () => waiting.splice(0).forEach((w) => w.reject(new Error('Failed to fetch dynamically imported module'))),
  };
  vi.doMock('../../src/i18n/en', async () => {
    chunk.asked++;
    await new Promise<void>((resolve, reject) => waiting.push({ resolve, reject }));
    return { en: enCatalogue };
  });
  const format = await import('../../src/i18n/format');
  const i18n = await import('../../src/ui/core/i18n');
  const { createShell } = await import('../../src/ui/screens/shell');
  const settings = await import('../../src/save/settings');
  const { createMemoryStorage } = await import('../../src/save/storage');
  return { format, i18n, createShell, settings, createMemoryStorage };
}
type Fresh = Awaited<ReturnType<typeof fresh>>;

const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 20));
/** The import has reached the mocked chunk. */
const asked = (n = 1): Promise<void> => vi.waitFor(() => expect(chunk.asked).toBe(n));

let m: Fresh;
let shell: Shell | null = null;
beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  m = await fresh();
});
afterEach(() => {
  shell?.dispose();
  shell = null;
  document.body.replaceChildren();
  document.documentElement.lang = '';
  vi.doUnmock('../../src/i18n/en');
  vi.restoreAllMocks();
});

const vt = (key: keyof typeof enCatalogue): string => m.format.formatMessage('vi', key);

function open(language: 'vi' | 'en') {
  const root = document.createElement('div');
  document.body.append(root);
  const storage = m.createMemoryStorage();
  const settings = { ...m.settings.DEFAULT_SETTINGS, language };
  m.settings.saveSettings(settings, storage);
  shell = m.createShell({ root, storage, settings, seed: () => 7 });
  return { root, storage, saved: () => m.settings.loadSettings(storage).language };
}
const visible = (root: HTMLElement): HTMLElement => root.querySelector<HTMLElement>('.ui-screen:not([hidden]):not([data-screen="report"])')!;
const status = (root: HTMLElement): HTMLElement => visible(root).querySelector<HTMLElement>('[role="status"]')!;
const radio = (root: HTMLElement, lang: string): HTMLInputElement => visible(root).querySelector<HTMLInputElement>(`input[data-setting="language"][value="${lang}"]`)!;
function pick(root: HTMLElement, lang: string): void {
  radio(root, lang).checked = true;
  radio(root, lang).dispatchEvent(new Event('change', { bubbles: true }));
}
/** Moves the music slider of Settings, open or not. */
function setMusic(root: HTMLElement, percent: number): void {
  const input = root.querySelector<HTMLInputElement>('input[name="musicVolume"]')!;
  input.value = String(percent);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
function click(root: HTMLElement, text: string): void {
  const b = [...visible(root).querySelectorAll('button')].find((x) => x.textContent?.includes(text) || x.getAttribute('aria-label') === text);
  if (!b) throw new Error(`no button "${text}"`);
  b.click();
}

describe('loadLocale (#191)', () => {
  it('has Vietnamese from the start and answers in Vietnamese, numbers too, until English is in', async () => {
    const { formatMessage, loadLocale, localeReady } = m.format;
    expect([localeReady('vi'), localeReady('en')]).toEqual([true, false]);
    await loadLocale('vi');
    expect(chunk.asked).toBe(0);
    expect(formatMessage('en', 'screens.settings.done')).toBe(vt('screens.settings.done'));
    const params = { item: 'Latte', min: 25000, max: 60000, step: 1000 };
    expect(formatMessage('en', 'price.offBand', params)).toBe(formatMessage('vi', 'price.offBand', params));
    const both = [loadLocale('en'), loadLocale('en')];
    await asked();
    chunk.arrive();
    await Promise.all(both);
    expect(chunk.asked).toBe(1);
    expect(localeReady('en')).toBe(true);
    expect(formatMessage('en', 'screens.settings.done')).toBe(enCatalogue['screens.settings.done']);
  });

  it('rejects when the chunk does not arrive and stays usable in Vietnamese', async () => {
    const load = m.format.loadLocale('en');
    const failed = expect(load).rejects.toThrow();
    await asked();
    chunk.fail();
    await failed;
    expect(m.format.localeReady('en')).toBe(false);
    // Not stuck on the failed promise: the next call is a new import.
    expect(m.format.loadLocale('en')).not.toBe(load);
    chunk.arrive();
    await settle();
  });

  it('bootTexts refuses to write Vietnamese under en', async () => {
    const { bootTexts } = await import('../../src/ui/core/tips');
    expect(() => bootTexts()).toThrow(/en is not loaded/);
  });
});

describe('Settings: vi → en while the chunk is on its way (#191)', () => {
  function inSettings() {
    const t = open('vi');
    click(t.root, vt('screens.menu.settings'));
    return t;
  }

  it('keeps the Vietnamese page, says it is loading, then swaps in one step', async () => {
    const { root, saved, storage } = inSettings();
    const sheet = visible(root);
    pick(root, 'en');
    expect(visible(root)).toBe(sheet);
    expect(status(root).textContent).toBe(vt('screens.settings.languageLoading'));
    expect([saved(), document.documentElement.lang]).toEqual(['vi', 'vi']);
    // A change of another setting meanwhile neither swaps nor drops the choice.
    setMusic(root, 10);
    expect(visible(root)).toBe(sheet);
    expect(radio(root, 'en').checked).toBe(true);
    // Every screen the swap puts on the page is English from its first moment.
    const added: string[] = [];
    const observer = new MutationObserver((list) => {
      for (const r of list) for (const n of r.addedNodes) if (n instanceof HTMLElement && n.classList.contains('ui-screen')) added.push(n.textContent ?? '');
    });
    observer.observe(root, { childList: true });
    await asked();
    chunk.arrive();
    await vi.waitFor(() => expect(saved()).toBe('en'));
    await settle();
    observer.disconnect();
    expect(added.length).toBeGreaterThan(1);
    for (const text of added) expect(text).not.toContain(vt('screens.settings.done'));
    expect(visible(root).querySelector('h2')!.textContent).toBe(enCatalogue['screens.menu.settings']);
    expect(status(root).textContent).toBe(enCatalogue['screens.settings.saved']);
    expect(document.documentElement.lang).toBe('en');
    expect(m.settings.loadSettings(storage).musicVolume).toBe(0.1);
  });

  it('a chunk that does not arrive leaves Vietnamese on, picked and saved, with an error', async () => {
    const { root, saved } = inSettings();
    pick(root, 'en');
    await asked();
    chunk.fail();
    await vi.waitFor(() => expect(status(root).textContent).toBe(vt('screens.settings.languageFailed')));
    expect(status(root).classList.contains('is-error')).toBe(true);
    expect(radio(root, 'vi').checked).toBe(true);
    expect([saved(), m.i18n.currentLocale(), document.documentElement.lang]).toEqual(['vi', 'vi', 'vi']);
    expect(visible(root).textContent).toContain(vt('screens.settings.done'));
  });

  for (const end of ['arrive', 'fail'] as const) {
    it(`picking Vietnamese again before the chunk settles (${end}) wins`, async () => {
      const { root, saved } = inSettings();
      pick(root, 'en');
      await asked();
      pick(root, 'vi');
      chunk[end]();
      await settle();
      expect([saved(), m.i18n.currentLocale()]).toEqual(['vi', 'vi']);
      expect(radio(root, 'vi').checked).toBe(true);
      expect(status(root).textContent).toBe(vt('screens.settings.saved'));
    });
  }

  it('leaving Settings meanwhile: the screen on the page turns English when the chunk is in', async () => {
    const { root, saved } = inSettings();
    pick(root, 'en');
    await asked();
    click(root, vt('screens.settings.done'));
    expect(visible(root).textContent).toContain(vt('screens.menu.difficulty'));
    chunk.arrive();
    await vi.waitFor(() => expect(saved()).toBe('en'));
    expect(visible(root).textContent).toContain(enCatalogue['screens.menu.difficulty']);
    expect(shell!.screen).toBe('menu');
  });
});

describe('the chunk arrives with another screen open (#191)', () => {
  function pickEnglishThenLeave() {
    const t = open('vi');
    click(t.root, vt('screens.menu.settings'));
    pick(t.root, 'en');
    return t;
  }
  async function arrive(saved: () => string): Promise<void> {
    await asked();
    chunk.arrive();
    await vi.waitFor(() => expect(saved()).toBe('en'));
    await settle();
  }

  it('Ván mới and Tải game stay as they are, then the Main Menu shows in English', async () => {
    for (const [button, screen] of [['screens.menu.difficulty', 'newGame'], ['screens.menu.openSaved', 'load']] as const) {
      m = await fresh();
      const { root, saved } = pickEnglishThenLeave();
      click(root, vt('screens.settings.done'));
      click(root, vt(button));
      const before = visible(root);
      const html = before.innerHTML;
      const input = before.querySelector<HTMLElement>('input[type="text"], button')!;
      input.focus();
      await arrive(saved);
      expect(visible(root)).toBe(before);
      expect(before.innerHTML).toBe(html);
      expect(document.activeElement).toBe(input);
      expect(shell!.screen).toBe(screen);
      before.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle();
      expect(shell!.screen).toBe('menu');
      expect(visible(root).textContent).toContain(enCatalogue['screens.menu.difficulty']);
      shell!.dispose();
      shell = null;
      document.body.replaceChildren();
    }
  });

  it('a name being typed keeps its field, and the click that ends it still opens the shop (#277)', async () => {
    const { root, saved } = pickEnglishThenLeave();
    click(root, vt('screens.settings.done'));
    const input = visible(root).querySelector<HTMLInputElement>('input[type="text"]')!;
    input.focus();
    input.value = 'Quán Mây';
    await arrive(saved);
    expect(document.activeElement).toBe(input);
    const btn = visible(root).querySelector<HTMLButtonElement>('[data-action="open-shop"]')!;
    btn.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    btn.focus();
    await settle();
    expect(btn.isConnected).toBe(true);
    btn.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
    btn.click();
    await settle();
    expect(shell!.screen).toBeNull();
    expect(shell!.state!.shopName).toBe('Quán Mây');
  });

  function inPause() {
    const t = open('vi');
    click(t.root, vt('screens.menu.difficulty'));
    visible(t.root).querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    shell!.openPause();
    click(t.root, vt('screens.menu.settings'));
    pick(t.root, 'en');
    click(t.root, vt('screens.settings.done'));
    expect(shell!.screen).toBe('pause');
    return t;
  }

  it('Tạm dừng turns English at once, filled in', async () => {
    const { root, saved } = inPause();
    const sub = visible(root).querySelector('.card-sub')!.textContent;
    await arrive(saved);
    expect(shell!.screen).toBe('pause');
    expect(visible(root).textContent).toContain(enCatalogue['screens.menu.continue']);
    expect(visible(root).querySelector('.card-sub')!.textContent).not.toBe('');
    expect(sub).not.toBe('');
  });

  it('under the lost-scene notice (#205) Settings waits, then comes back in English with its values', async () => {
    const { createMenuShell } = await import('../../src/ui/screens/menuShell');
    const root = document.createElement('div');
    document.body.append(root);
    const storage = m.createMemoryStorage();
    const menu = createMenuShell({ root, storage, settings: { ...m.settings.DEFAULT_SETTINGS, musicVolume: 0.3 } });
    menu.openSettings();
    pick(root, 'en');
    menu.sceneLost();
    const notice = visible(root);
    await arrive(() => m.settings.loadSettings(storage).language);
    expect(visible(root)).toBe(notice);
    menu.sceneRestored();
    expect(menu.screens.current).toBe('settings');
    expect(visible(root).querySelector('h2')!.textContent).toBe(enCatalogue['screens.menu.settings']);
    expect(radio(root, 'en').checked).toBe(true);
    expect(visible(root).querySelector<HTMLInputElement>('input[name="musicVolume"]')!.value).toBe('30');
    menu.dispose();
  });

  it('the shop keeps its HUD; the next Tạm dừng is in English', async () => {
    const { root, saved } = inPause();
    click(root, vt('screens.menu.continue'));
    const hud = shell!.hud.el;
    await arrive(saved);
    expect(shell!.hud.el).toBe(hud);
    shell!.openPause();
    await settle();
    expect(shell!.hud.el).not.toBe(hud);
    expect(visible(root).textContent).toContain(enCatalogue['screens.menu.continue']);
  });
});

describe('an English player whose chunk did not arrive at startup (#191)', () => {
  it('gets the Vietnamese menu with a line in both languages, and keeps English as the saved choice', async () => {
    const { root, saved } = open('en');
    const note = (): HTMLElement | null => visible(root).querySelector('[data-language-failed]');
    expect(note()!.textContent).toBe(vt('screens.menu.languageFailed'));
    expect(note()!.textContent).toContain('English did not load');
    expect(visible(root).textContent).toContain(vt('screens.menu.difficulty'));
    expect(document.documentElement.lang).toBe('vi');
    click(root, vt('screens.menu.settings'));
    setMusic(root, 20);
    expect(saved()).toBe('en');
    // Settings shows the language on the page, so English can be picked again.
    expect(radio(root, 'vi').checked).toBe(true);
    pick(root, 'en');
    await asked();
    chunk.arrive();
    await vi.waitFor(() => expect(m.i18n.currentLocale()).toBe('en'));
    expect(visible(root).querySelector('h2')!.textContent).toBe(enCatalogue['screens.menu.settings']);
    click(root, enCatalogue['screens.settings.done']);
    expect(note()).toBeNull();
  });

  it('Vietnamese, already checked, can be chosen for good', () => {
    const { root, saved } = open('en');
    click(root, vt('screens.menu.settings'));
    radio(root, 'vi').click();
    expect(saved()).toBe('vi');
    click(root, vt('screens.settings.done'));
    expect(visible(root).querySelector('[data-language-failed]')).toBeNull();
  });
});
