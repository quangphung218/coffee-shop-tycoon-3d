// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import { vi as viCatalogue } from '../../src/i18n/vi';
import { saveGame } from '../../src/save/save';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { createMemoryStorage } from '../../src/save/storage';
import { dispatch as simDispatch, step } from '../../src/sim';
import { createNewGame as createGameState } from '../../src/sim/state';
import { setLocale } from '../../src/ui/core/i18n';
import { SceneGate } from '../../src/ui/core/sceneGate';
import * as tips from '../../src/ui/core/tips';
import { createServeNext } from '../../src/ui/hud/serveNext';
import { createServeHints } from '../../src/ui/hud/serveHints';
import { createLoadGame } from '../../src/ui/screens/loadGame';
import { createMainMenu } from '../../src/ui/screens/mainMenu';
import { createNewGame } from '../../src/ui/screens/newGame';
import { createPause } from '../../src/ui/screens/pause';
import { createSettings } from '../../src/ui/screens/settings';
import { VERSION_LABEL } from '../../src/version';

// #202 (UX-412, UX-517, #201): a touch screen shows no keyboard hint, on any
// screen. Each screen's text is walked; a keycap or a text that names a key
// must sit in an element the touch block of ui.css hides (keyHint()).

const FS_MODULE = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, encoding: 'utf8'): string };
const UI_CSS = readFileSync('src/ui/styles/ui.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const TOUCH_MEDIA = '(hover: none), (pointer: coarse)';
/** The regex of #202, plus the arrow keys, the mouse, "bấm F" and the English texts; "Enter a shop name" is not the key. */
const KEY_TEXT = /\bphím\b|\bSpace\b|\bEsc\b|\bEnter\b(?! a )|WASD|Nhấn 1|[1-4] \/ [1-4]|\bkeys?\b|\bW A S D\b|\bmũi tên\b|\bchuột\b|\bHome:|\bQ [AE]\b|(?:bấm|nhấn|press) [a-z\d](?![\p{L}\d])/iu;

/** Selectors `display: none` inside the touch block. */
function touchHidden(): string[] {
  const block = UI_CSS.split(`@media ${TOUCH_MEDIA} {`)[1]!.split('\n}')[0]!;
  return [...block.matchAll(/([^{}]+)\{[^}]*display:\s*none[^}]*\}/g)].flatMap((m) => m[1]!.split(',').map((s) => s.trim()));
}

/** Keyboard hints under `root` a touch screen would show, as "screen: text". */
function shownKeyHints(screen: string, root: Element): string[] {
  const hidden = touchHidden().join(',');
  const found: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent!.trim();
    if (!text || !(n.parentElement!.closest('kbd') || KEY_TEXT.test(text))) continue;
    if (!n.parentElement!.closest(hidden)) found.push(`${screen}: ${text}`);
  }
  return found;
}

/** matchMedia of a phone or tablet (`touch`), or of a computer with a mouse. */
function stubInput(touch: boolean): void {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: touch && q === TOUCH_MEDIA, addEventListener() {}, removeEventListener() {} }));
}

const game = () => createGameState('Quán Thử', 'normal', 5);

const SCREENS: Record<string, () => HTMLElement> = {
  'Main Menu': () => {
    const storage = createMemoryStorage();
    saveGame(game(), '1', storage, 1000);
    const scene = new SceneGate({ status: 'loading', progress: 0.5, slow: false });
    const screen = createMainMenu(storage, { onContinue: vi.fn(), onNewGame: vi.fn(), onLoad: vi.fn(), onSettings: vi.fn() }, scene);
    screen.onShow?.();
    return screen.el;
  },
  'New Game': () => {
    const screen = createNewGame({ onStart: vi.fn(), onBack: vi.fn() });
    screen.onShow?.();
    return screen.el;
  },
  'Load Game': () => {
    const storage = createMemoryStorage();
    saveGame(game(), '1', storage, 1000);
    const screen = createLoadGame(storage, { onLoaded: vi.fn(), onBack: vi.fn() });
    screen.onShow?.();
    return screen.el;
  },
  Settings: () => {
    const screen = createSettings(createMemoryStorage(), { ...DEFAULT_SETTINGS }, {
      onChange: vi.fn(),
      onBack: vi.fn(),
      consent: { get: () => 'unasked', set: vi.fn() },
      assist: { get: () => false, set: vi.fn() },
    });
    screen.onShow?.();
    return screen.el;
  },
  Pause: () => {
    const screen = createPause({
      onResume: vi.fn(),
      overwrite: () => null,
      onSave: () => null,
      onSettings: vi.fn(),
      assist: () => false,
      setAssist: vi.fn(),
      onMenu: () => null,
      subtitle: () => '',
      run: () => ({ seed: 42, label: 'Chơi tự do', sandbox: true, custom: false }),
      skip: () => ({ reason: null }),
      onSkip: vi.fn(),
      onResetCamera: vi.fn(),
    });
    screen.onShow?.();
    return screen.el;
  },
  'HUD serve button': () => createServeNext(() => null, () => true).el,
  'HUD serve hint': () => {
    // The day-1 label after a key press, when it adds "hoặc bấm F".
    const hints = createServeHints(createMemoryStorage(), undefined, document);
    const state = game();
    expect(simDispatch(state, { type: 'start_day' })).toBe(true);
    hints.start(state);
    document.dispatchEvent(new KeyboardEvent('keydown'));
    for (let i = 0; i < 400 && hints.step === null; i++) {
      step(state, 0.25);
      hints.update(state, false);
    }
    expect(hints.step).not.toBeNull();
    hints.stop();
    return hints.el;
  },
};

type TipWindow = { __cstTip?: unknown };
afterEach(() => {
  vi.unstubAllGlobals();
  setLocale('vi');
  delete (globalThis as TipWindow).__cstTip;
});

describe('#202 no keyboard hint on a touch screen', () => {
  for (const lang of ['vi', 'en'] as const) {
    for (const [name, open] of Object.entries(SCREENS)) {
      it(`${name} (${lang})`, () => {
        stubInput(true);
        setLocale(lang);
        expect(shownKeyHints(name, open())).toEqual([]);
      });
    }
  }

  it('leaves no words behind that only made sense beside a keycap', () => {
    stubInput(true);
    const drawn = (el: Element): string => {
      const copy = el.cloneNode(true) as Element;
      copy.querySelectorAll(touchHidden().join(',')).forEach((hint) => hint.remove());
      return copy.textContent!;
    };
    expect(drawn(SCREENS['Main Menu']!().querySelector('.menu-foot')!)).toBe(VERSION_LABEL);
    expect(drawn(SCREENS.Pause!().querySelector('.btn-primary')!)).toBe('Tiếp tục');
  });

  it('LOADING_TIPS, the tips for every device', () => {
    const line = document.createElement('div');
    line.append(...tips.LOADING_TIPS.map((tip) => Object.assign(document.createElement('p'), { textContent: tip })));
    expect(shownKeyHints('LOADING_TIPS', line)).toEqual([]);
  });

  it('the menu line never shows a key tip, whatever index the boot screen left', () => {
    stubInput(true);
    for (const lang of ['vi', 'en'] as const) {
      setLocale(lang);
      for (let i = 0; i < 10; i++) {
        (globalThis as TipWindow).__cstTip = i;
        const line = new SceneGate({ status: 'loading', progress: 0, slow: false }).statusLine();
        expect(shownKeyHints(`loading line, tip ${i}`, line)).toEqual([]);
        expect(line.querySelector('.scene-load-tip')!.textContent).toMatch(/: \S/);
      }
    }
  });

  it('every catalogue text that names a key is one known to be hidden on touch, or never drawn there', () => {
    // A new key hint fails here even on a screen the walk above does not open:
    // wrap it in keyHint(), then add its key.
    const known = [
      // keyHint(): the day-1 serving hint, Settings' Điều khiển group and speed hint.
      'hud.serveHint.key',
      'screens.settings.cameraKeys',
      'screens.settings.keyEsc',
      'screens.settings.keyHome',
      'screens.settings.keyMouse',
      'screens.settings.keyMoveArrows',
      'screens.settings.keyMoveWasd',
      'screens.settings.keyRotateQa',
      'screens.settings.keyRotateQe',
      'screens.settings.keySpace',
      'screens.settings.keysArrows',
      'screens.settings.keysWasd',
      'screens.settings.rotateHint',
      'screens.settings.shortcuts',
      'screens.settings.speedHint',
      // Picked for a keyboard only (KEYBOARD_TIPS).
      'screens.tip.keys',
      // aria-label only: not drawn.
      'hud.pause.aria',
      'hud.panel.closeAria',
      'hud.serveNext.aria',
      // The developers' /?preview=actors page.
      'screens.preview.hud',
    ];
    // KEY_TEXT also matches the placeholder of "hoặc bấm {key}".
    const named = Object.entries(viCatalogue).filter(([, text]) => KEY_TEXT.test(text));
    expect(named.map(([key]) => key).sort()).toEqual([...known].sort());
  });
});

describe('#202 the hints stay where there is a keyboard and a mouse', () => {
  it('ui.css hides .key-hint and kbd in the touch block only', () => {
    expect(touchHidden()).toEqual(['.key-hint', 'kbd']);
    const elsewhere = UI_CSS.replace(/@media \(hover: none\), \(pointer: coarse\) \{[\s\S]*?\n\}/, '');
    expect(elsewhere).not.toContain('.key-hint');
    expect(elsewhere).not.toMatch(/kbd[^{}]*\{[^}]*display:/);
  });

  it('keycaps and key texts are still in the page', () => {
    stubInput(false);
    const text = (name: string): string => SCREENS[name]!().textContent!;
    expect(text('Main Menu')).toContain('↑ ↓ di chuyển · Enter chọn');
    expect(text('Pause')).toContain('Tiếp tụcSpace');
    expect(text('Settings')).toContain('Đổi nhanh bằng phím 1 / 2 / 3 / 4 trên HUD.');
    expect(text('Settings')).toContain('Phím tắt');
    expect(text('HUD serve hint')).toContain('hoặc bấm F');
    expect(SCREENS['HUD serve button']!().querySelector('kbd')!.textContent).toBe('F');
  });

  it('the menu line still shows the key tip the boot screen picked', () => {
    stubInput(false);
    const texts = tips.bootTexts();
    const all = [...texts.vi.tips, ...texts.vi.keyTips];
    expect(texts.vi.keyTips).toEqual(['Mẹo: Nhấn 1, 2, 3 để đổi tốc độ, Space để tạm dừng.']);
    expect(texts.en.keyTips).toEqual(['Tip: Press 1, 2, 3 to change speed and Space to pause.']);
    all.forEach((want, i) => {
      (globalThis as TipWindow).__cstTip = i;
      const line = new SceneGate({ status: 'loading', progress: 0, slow: false }).statusLine();
      expect(line.querySelector('.scene-load-tip')!.textContent).toBe(want);
    });
  });
});

describe('#201 the boot screen tip', () => {
  const SCRIPT = /<script>([\s\S]*?)<\/script>/.exec(INDEX_HTML)![1]!.replace('/*CST_BOOT*/ {}', JSON.stringify(tips.bootTexts()));

  /** Runs index.html's boot script with Math.random at `random`; the tip it writes and the index it leaves. */
  function boot(matchMedia: ((q: string) => { matches: boolean }) | undefined, random: number): { tip: string; index: unknown } {
    const page = document.createElement('div');
    page.innerHTML = '<div id="boot"><p class="boot-text"></p><p class="boot-pct"></p><p class="boot-tip"></p><button class="boot-retry"></button></div>';
    const win: Record<string, unknown> = { addEventListener: () => undefined, matchMedia };
    const doc = { getElementById: () => page.firstElementChild, documentElement: { lang: '' } };
    const math = Object.create(Math, { random: { value: () => random } }) as Math;
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    const run = new Function('window', 'document', 'localStorage', 'navigator', 'location', 'setTimeout', 'Math', SCRIPT);
    run(win, doc, createMemoryStorage(), { languages: ['vi'] }, { origin: 'http://x' }, () => 0, math);
    return { tip: page.querySelector('.boot-tip')!.textContent!, index: win.__cstTip };
  }
  const touch = (q: string) => ({ matches: q === TOUCH_MEDIA });
  const mouse = () => ({ matches: false });
  const rolls = Array.from({ length: 50 }, (_, i) => i / 50);

  it('never names a key on a touch screen, and the menu goes on with the same tip', () => {
    stubInput(true);
    for (const r of rolls) {
      const { tip, index } = boot(touch, r);
      expect(tip).toMatch(/^Mẹo: \S/);
      expect(tip).not.toMatch(KEY_TEXT);
      (globalThis as TipWindow).__cstTip = index;
      expect(`Mẹo: ${tips.loadingTip(tips.currentTipIndex())}`).toBe(tip);
    }
  });

  it('shows all tips with a keyboard, or where matchMedia is missing, and the menu goes on with the same tip', () => {
    stubInput(false);
    const { vi: texts } = tips.bootTexts();
    for (const media of [mouse, undefined]) {
      const seen = new Set<string>();
      for (const r of rolls) {
        const { tip, index } = boot(media, r);
        seen.add(tip);
        (globalThis as TipWindow).__cstTip = index;
        expect(`Mẹo: ${tips.loadingTip(tips.currentTipIndex())}`).toBe(tip);
      }
      expect([...seen].sort()).toEqual([...texts.tips, ...texts.keyTips].sort());
    }
  });
});
