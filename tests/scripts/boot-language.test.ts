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
  addEventListener(): void;
  focus(): void;
}

function el(): FakeEl {
  const classes = new Set<string>();
  const kids = new Map<string, FakeEl>();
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
    addEventListener: () => undefined,
    focus: () => undefined,
  };
  return e;
}

type Storage = { getItem(key: string): string | null };

function runBoot(storage: Storage, nav: { languages?: string[]; language?: string }): { lang: string; boot: FakeEl } {
  const boot = el();
  const documentElement = { lang: '' };
  const document = { getElementById: () => boot, documentElement };
  const window: Record<string, unknown> = { addEventListener: () => undefined };
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const run = new Function('window', 'document', 'localStorage', 'navigator', 'location', 'setTimeout', 'PerformanceObserver', BOOT_SCRIPT);
  run(window, document, storage, nav, { origin: 'http://x', reload: () => undefined }, () => 0, undefined);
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
