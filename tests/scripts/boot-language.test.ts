// @vitest-environment node
import { describe, expect, it } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import { browserLanguages, detectLanguage, SETTINGS_KEY, storedLanguage, type Language } from '../../src/save/settings';
import { bootTexts } from '../../src/ui/core/tips';

/**
 * #134: index.html's boot script picks the language before the game's code
 * runs, by the same rule as main.ts (storedLanguage, else detectLanguage of
 * the browser's languages). It runs here against small fakes of the page.
 */

const BOOT_SCRIPT = /<script>([\s\S]*?)<\/script>/.exec(INDEX_HTML)![1]!.replace('/*CST_BOOT*/ {}', JSON.stringify(bootTexts()));

interface FakeEl {
  textContent: string;
  hidden: boolean;
  isConnected: boolean;
  classList: { add(c: string): void; contains(c: string): boolean };
  style: { setProperty(): void };
  querySelector(sel: string): FakeEl;
  querySelectorAll(sel: string): FakeEl[];
  setAttribute(name: string, value: string): void;
  addEventListener(type: string, fn: () => void): void;
  click(): void;
  focus(): void;
}

function el(): FakeEl {
  const classes = new Set<string>();
  const kids = new Map<string, FakeEl>();
  const clicks: (() => void)[] = [];
  const e: FakeEl = {
    textContent: '',
    hidden: true,
    isConnected: true,
    classList: { add: (c) => void classes.add(c), contains: (c) => classes.has(c) },
    style: { setProperty: () => undefined },
    querySelector: (sel) => {
      if (!kids.has(sel)) kids.set(sel, el());
      return kids.get(sel)!;
    },
    querySelectorAll: () => [],
    setAttribute: () => undefined,
    addEventListener: (type, fn) => void (type === 'click' && clicks.push(fn)),
    click: () => clicks.forEach((fn) => fn()),
    focus: () => undefined,
  };
  return e;
}

type Storage = { getItem(key: string): string | null };

function runBoot(storage: Storage, nav: { languages?: string[]; language?: string }, reload = (): void => undefined): { lang: string; boot: FakeEl } {
  const boot = el();
  const documentElement = { lang: '' };
  const document = { getElementById: () => boot, documentElement };
  const window: Record<string, unknown> = { addEventListener: () => undefined };
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const run = new Function('window', 'document', 'localStorage', 'navigator', 'location', 'setTimeout', 'PerformanceObserver', BOOT_SCRIPT);
  run(window, document, storage, nav, { origin: 'http://x', reload }, () => 0, undefined);
  return { lang: documentElement.lang, boot };
}

const stored = (value: unknown): Storage => ({ getItem: (key) => (key === SETTINGS_KEY ? (typeof value === 'string' ? value : JSON.stringify(value)) : null) });
const STORAGES: Record<string, Storage> = {
  'saved vi': stored({ language: 'vi', textSize: 'small' }),
  'saved en': stored({ language: 'en' }),
  'unknown value': stored({ language: 'fr' }),
  'no language (a build before #134)': stored({ musicVolume: 0.5 }),
  'nothing saved': { getItem: () => null },
  'broken JSON': stored('{oops'),
  'storage throws (Safari, blocked storage)': {
    getItem: () => {
      throw new Error('SecurityError');
    },
  },
};
const NAVIGATORS: Record<string, { languages?: string[]; language?: string }> = {
  'vi-VN': { languages: ['vi-VN', 'en-US'], language: 'vi-VN' },
  'en-US': { languages: ['en-US', 'vi'], language: 'en-US' },
  'only navigator.language vi': { language: 'vi' },
  'no language at all': {},
};

/** The app's rule: main.ts. */
function appLanguage(storage: Storage, nav: { languages?: string[]; language?: string }): Language {
  const saved = storedLanguage({ getItem: (k: string) => storage.getItem(k) } as unknown as Parameters<typeof storedLanguage>[0]);
  return saved ?? detectLanguage(browserLanguages(nav));
}

describe('#134 boot screen language', () => {
  for (const [sName, storage] of Object.entries(STORAGES)) {
    for (const [nName, nav] of Object.entries(NAVIGATORS)) {
      it(`${sName} × ${nName}: the same language as the app`, () => {
        const { lang, boot } = runBoot(storage, nav);
        const want = appLanguage(storage, nav);
        expect(lang).toBe(want);
        expect(boot.querySelector('.boot-text').textContent).toBe(bootTexts()[want].opening);
        expect(boot.querySelector('.boot-retry').textContent).toBe(bootTexts()[want].retry);
        expect([...bootTexts()[want].tips, ...bootTexts()[want].keyTips]).toContain(boot.querySelector('.boot-tip').textContent);
      });
    }
  }

  it('"Thử lại" still reloads in a sandboxed iframe, where reading navigator.serviceWorker throws (#193)', () => {
    const nav = {
      languages: ['vi'],
      get serviceWorker(): never {
        throw new Error('SecurityError');
      },
    };
    let reloads = 0;
    const { boot } = runBoot({ getItem: () => null }, nav, () => void reloads++);
    boot.querySelector('.boot-retry').click();
    expect(reloads).toBe(1);
  });

  // #191: the built page lists the English catalogue; the boot script asks for it early, for English only.
  function runBuilt(lang: Language) {
    const links: Record<string, string>[] = [];
    const errors: ((e: unknown) => void)[] = [];
    const boot = el();
    const document = {
      getElementById: () => boot,
      documentElement: { lang: '' },
      createElement: () => {
        const link: Record<string, unknown> = {};
        link.setAttribute = (k: string, v: string) => void (link[k] = v);
        return link;
      },
      head: { appendChild: (l: Record<string, string>) => links.push(l) },
    };
    const window: Record<string, unknown> = { addEventListener: (type: string, fn: (e: unknown) => void) => type === 'error' && errors.push(fn) };
    const script = BOOT_SCRIPT.replace('/*CST_ASSETS*/ { boot: [], scene: [], game: [], en: [], fonts: [] }', '{"boot":[["assets/index-x.js",10]],"scene":[],"en":[["assets/en-x.js",5]]}');
    new Function('window', 'document', 'localStorage', 'navigator', 'location', 'setTimeout', 'PerformanceObserver', script)(
      window, document, stored({ language: lang }), {}, { origin: 'http://x' }, () => 0, undefined,
    );
    /** The resource error of a <link>, as the capture listener sees it. */
    const linkError = (attrs: string[]): void => errors.forEach((fn) => fn({ target: { tagName: 'LINK', hasAttribute: (a: string) => attrs.includes(a) } }));
    return { links, boot, linkError, assets: window.__cstAssets as { boot: unknown[] } };
  }

  it('preloads the English catalogue and counts it in the percent for an English player only', () => {
    const en = runBuilt('en');
    expect(en.links.map((l) => [l.rel, l.href])).toEqual([['modulepreload', './assets/en-x.js']]);
    expect(en.assets.boot).toEqual([['assets/index-x.js', 10], ['assets/en-x.js', 5]]);
    const vn = runBuilt('vi');
    expect(vn.links).toEqual([]);
    expect(vn.assets.boot).toEqual([['assets/index-x.js', 10]]);
  });

  it('a failed preload of the catalogue does not end the boot; a failed stylesheet still does', () => {
    const { links, boot, linkError } = runBuilt('en');
    linkError(Object.keys(links[0]!));
    expect(boot.classList.contains('is-failed')).toBe(false);
    linkError([]);
    expect(boot.classList.contains('is-failed')).toBe(true);
  });

  it('reads the saved language first, then the browser', () => {
    expect(runBoot(stored({ language: 'vi' }), NAVIGATORS['en-US']!).lang).toBe('vi');
    expect(runBoot(stored({ language: 'en' }), NAVIGATORS['vi-VN']!).lang).toBe('en');
    expect(runBoot(stored({}), NAVIGATORS['vi-VN']!).lang).toBe('vi');
    expect(runBoot(stored({}), NAVIGATORS['en-US']!).lang).toBe('en');
  });

  it('writes English texts and tips with no Vietnamese letter in en', () => {
    const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
    const en = bootTexts().en;
    for (const text of [en.opening, en.retry, en.failed, en.slow, ...en.tips, ...en.keyTips]) expect(text).not.toMatch(VIETNAMESE);
    expect(en.tips.length).toBe(bootTexts().vi.tips.length);
    expect(en.keyTips.length).toBe(bootTexts().vi.keyTips.length);
  });
});
