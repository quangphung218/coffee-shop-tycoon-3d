// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import { createMenuScene } from '../../src/game';
import { createLighting, lightingAt } from '../../src/render/street/layout';
import { saveGame } from '../../src/save/save';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { createMemoryStorage } from '../../src/save/storage';
import { createNewGame } from '../../src/sim/state';
import { BULB_COUNT, litBulbs, showOnBulbs } from '../../src/ui/core/bulbs';
import { LOAD_COMPONENTS, codeAssets, downloadedFraction, nunitoInShop } from '../../src/ui/core/loadProgress';
import { SceneGate } from '../../src/ui/core/sceneGate';
import { showOnSign } from '../../src/ui/core/shopName';
import { mountGame } from '../../src/ui/screens/game';
import { createMenuShell, LEAVE_MS, type MenuShell, type ShellOptions } from '../../src/ui/screens/menuShell';
import { menuButton } from './menuButton';

// The first seconds of the game (#263). What needs a layout or a network (layout
// shift, the picture, safe areas, offline) runs in scripts/check-opening.mjs.
const FS_MODULE = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, encoding: 'utf8'): string };
const css = (file: string): string => readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');


let menu: MenuShell | null = null;
afterEach(() => {
  vi.useRealTimers();
  menu?.dispose();
  menu = null;
  document.body.replaceChildren();
});

/** The menu over a save, with the game part in; `gate` is the 3D scene. */
function open(gate: SceneGate = new SceneGate()): { menu: MenuShell; started: ReturnType<typeof vi.fn>; button(text: string): HTMLButtonElement } {
  const root = document.createElement('div');
  document.body.append(root);
  const storage = createMemoryStorage();
  saveGame(createNewGame('Quán Mây', 'normal', 7), '1', storage);
  const started = vi.fn();
  const options: ShellOptions = { root, storage, settings: { ...DEFAULT_SETTINGS }, seed: () => 7, scene: gate, onGameStart: started };
  menu = createMenuShell(options);
  menu.attachGame(mountGame(menu, options));
  const button = (text: string): HTMLButtonElement => {
    const b = menuButton(root, text) ?? [...root.querySelectorAll<HTMLButtonElement>('.ui-screen:not([hidden]) button')].find((x) => x.textContent?.includes(text));
    if (!b) throw new Error(`no button "${text}"`);
    return b;
  };
  return { menu, started, button };
}

describe('small fixes (#263, slice 1)', () => {
  it('keeps the first font for the whole visit: every Nunito face is optional, with a fallback of the same metrics', () => {
    const faces = css('src/ui/styles/fonts.css').match(/@font-face\s*\{[^}]*\}/g) ?? [];
    const nunito = faces.filter((f) => /font-family:\s*'Nunito';/.test(f));
    expect(nunito).toHaveLength(4);
    for (const f of nunito) expect(f).toMatch(/font-display:\s*optional;/);
    const fallback = faces.filter((f) => f.includes('Nunito Fallback'));
    expect(fallback).toHaveLength(4);
    for (const f of fallback) for (const prop of ['size-adjust', 'ascent-override', 'descent-override', 'line-gap-override']) expect(f).toContain(prop);
    expect(css('src/ui/styles/tokens.css')).toMatch(/--font-family-base:\s*'Nunito Fallback', 'Nunito Fallback Android'[\s\S]*:root\.has-nunito \{\s*--font-family-base:\s*'Nunito', 'Nunito Fallback'/);
    // Canvases draw later, with a family that is not optional.
    const canvas = faces.filter((f) => f.includes("'Nunito Canvas'"));
    expect(canvas).toHaveLength(4);
    for (const f of canvas) expect(f).toMatch(/font-display:\s*swap;/);
    for (const file of ['src/render/scene/facade.ts', 'src/render/actors/fx.ts', 'src/ui/share/weekCard.ts']) expect(readFileSync(file, 'utf8'), file).not.toMatch(/px '?Nunito'?,/);
    expect(readFileSync('src/main.ts', 'utf8')).not.toContain('@fontsource/nunito');
    expect(css('index.html')).not.toMatch(/font-family:[^;]*'Nunito'/);
  });

  it('changes a first visit to Nunito once the player is in the shop, and only when both weights are there', async () => {
    const html = document.createElement('html');
    const load = vi.fn((font: string) => Promise.resolve([font]));
    const fonts = { load } as unknown as FontFaceSet;
    await nunitoInShop(html, () => true, { load: () => Promise.reject(new Error('offline')) } as unknown as FontFaceSet);
    expect(html.className).toBe('');
    // Back on the menu before the files came: its font stays.
    await nunitoInShop(html, () => false, fonts);
    expect(html.className).toBe('');
    load.mockClear();
    await nunitoInShop(html, () => true, fonts);
    expect(html.className).toBe('nunito-late');
    expect(load.mock.calls.map(([font]) => font)).toEqual(["400 1em 'Nunito Canvas'", "700 1em 'Nunito Canvas'"]);
    // A page that has Nunito from its first paint keeps it.
    html.className = 'has-nunito';
    await nunitoInShop(html, () => true, fonts);
    expect(html.className).toBe('has-nunito');
    expect(css('src/ui/styles/tokens.css')).toMatch(/:root\.nunito-late \{\s*--font-family-base:\s*'Nunito Canvas', 'Nunito Fallback'/);
  });

  it('holds the place of the lines under the buttons while they are hidden', () => {
    const { menu } = open();
    const status = menu.root.querySelector('.menu-status')!;
    const update = status.querySelector<HTMLElement>('[data-menu-line="update"]')!;
    expect(update.hidden).toBe(true);
    // The room of the text, while the status line has none to read out.
    expect(update.querySelector('[aria-live]')!.textContent).toBe('');
    expect(update.querySelector<HTMLElement>('[data-text]')!.dataset.text).not.toBe('');
    menu.updateReady();
    expect(update.hidden).toBe(false);
    expect(css('src/ui/styles/ui.css')).toMatch(/\.menu-status > \.menu-update \{[^}]*visibility: hidden/);
  });

  it('puts the focus on Tiếp tục and shows the ring only once a key is pressed', () => {
    const { button } = open();
    const html = document.documentElement;
    expect(document.activeElement).toBe(button('Tiếp tục'));
    expect(html.classList.contains('has-keys')).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    expect(html.classList.contains('has-keys')).toBe(true);
    window.dispatchEvent(new Event('pointerdown'));
    expect(html.classList.contains('has-keys')).toBe(false);
  });

  it('fades the menu out over the shop, hidden from the start, and not a pause', () => {
    vi.useFakeTimers();
    const { menu, button } = open();
    const layer = menu.root.querySelector<HTMLElement>('.ui-screen.is-menu')!;
    button('Tiếp tục').click();
    expect(menu.screens.current).toBeNull();
    expect(layer.hidden).toBe(true);
    expect(layer.classList.contains('is-leaving')).toBe(true);
    vi.advanceTimersByTime(LEAVE_MS);
    expect(layer.classList.contains('is-leaving')).toBe(false);
    menu.screens.show('pause');
    menu.screens.show(null);
    expect(menu.root.querySelector('.is-leaving')).toBeNull();
  });

  it('stays inside the safe area, and the page neither reloads on a pull nor bounces', () => {
    const page = css('index.html');
    expect(page).toContain('viewport-fit=cover');
    expect(page).toContain('overscroll-behavior: none');
    for (const side of ['top', 'right', 'bottom', 'left']) expect(page).toContain(`--safe-${side}: env(safe-area-inset-${side}, 0px)`);
    expect(page).toContain('inset: var(--safe-top) var(--safe-right) var(--safe-bottom) var(--safe-left)');
  });
});

describe('bulbs (#263, slice 3)', () => {
  const page = new DOMParser().parseFromString(INDEX_HTML, 'text/html');

  it('are 18, the one progress display of the page, and all lit only at 100 %', () => {
    expect(page.querySelectorAll('#bulbs circle')).toHaveLength(BULB_COUNT);
    expect(litBulbs(0)).toBe(0);
    expect(litBulbs(50)).toBe(9);
    expect(litBulbs(99)).toBe(BULB_COUNT - 1);
    expect(litBulbs(100)).toBe(BULB_COUNT);
    const { menu } = open(new SceneGate({ status: 'loading', progress: 0.5, slow: true }));
    expect(menu.root.querySelector('.is-menu [role="progressbar"]')).toBeNull();
    expect(menu.root.querySelector('.is-menu')!.textContent).not.toContain('%');
  });

  it('go from the boot script to the gate at the same count, and say the percent', () => {
    document.body.append(document.importNode(page.getElementById('street')!, true), document.importNode(page.getElementById('boot')!, true));
    const files = { boot: [['assets/index.js', 300], ['assets/index.css', 100]], scene: [['assets/three.js', 400]] } as const;
    const script = [...page.querySelectorAll('script:not([src])')][0]!.textContent!.replace('/*CST_ASSETS*/ { boot: [], scene: [], en: [], fonts: [] }', JSON.stringify({ ...files, en: [] }));
    let entries: (list: { getEntries(): { name: string }[] }) => void = () => undefined;
    const win: Record<string, unknown> = { addEventListener: () => undefined, PerformanceObserver: true };
    class Observer {
      constructor(fn: typeof entries) {
        entries = fn;
      }
      observe(): void {}
      disconnect(): void {}
    }
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    new Function('window', 'setTimeout', 'PerformanceObserver', script)(win, () => 0, Observer);
    const bulbs = document.getElementById('bulbs')!;
    const lit = (): number => bulbs.querySelectorAll('.is-lit').length;
    expect(lit()).toBe(0);
    entries({ getEntries: () => [...files.boot].map(([f]) => ({ name: `http://x/${f}` })) });
    const atMenu = lit();
    expect(atMenu).toBe(litBulbs(27));
    expect(bulbs.getAttribute('aria-valuenow')).toBe('27');

    // The gate's share of the same files, with the weight the script has written out.
    vi.stubGlobal('__cstBulbs', win.__cstBulbs);
    const share = downloadedFraction(codeAssets(files), new Set(files.boot.map(([f]) => f)))!;
    const components = LOAD_COMPONENTS.map((c) => ({ ...c, status: 'waiting' as const, progress: c.id === 'code' ? share : 0 }));
    const gate = new SceneGate({ status: 'loading', progress: 0, slow: false, components });
    gate.watch(showOnBulbs);
    expect(lit()).toBe(atMenu);
    // A failure stops them where they are.
    gate.setComponent('code', { progress: 1 });
    const stopped = lit();
    expect(stopped).toBeGreaterThan(atMenu);
    gate.setComponent('code', { status: 'error', progress: 0 });
    expect(lit()).toBe(stopped);
    for (const c of LOAD_COMPONENTS) gate.setComponent(c.id, { status: 'done' });
    expect(lit()).toBe(BULB_COUNT);
    vi.unstubAllGlobals();
  });
});

describe('a tap before the scene is ready (#263, rule 3)', () => {
  const loading = (): SceneGate => new SceneGate({ status: 'loading', progress: 0.3, slow: false });

  it('waits, says so to the eye and to a screen reader, and starts exactly one game', async () => {
    const gate = loading();
    const { menu, started, button } = open(gate);
    const btn = button('Tiếp tục');
    btn.click();
    btn.click();
    btn.click();
    expect(started).not.toHaveBeenCalled();
    expect(btn.querySelector('.btn-prep')!.textContent).toBe('Đang mở cửa…');
    expect(btn.getAttribute('aria-busy')).toBe('true');
    expect([...menu.root.querySelectorAll('.is-menu [role="status"]')].map((e) => e.textContent)).toContain('Đang mở cửa…');
    gate.set({ status: 'ready' });
    await Promise.resolve();
    expect(started).toHaveBeenCalledTimes(1);
    gate.set({ status: 'loading' });
    gate.set({ status: 'ready' });
    await Promise.resolve();
    expect(started).toHaveBeenCalledTimes(1);
  });

  it('is cancelled when the scene fails, and the button works again after Thử lại', async () => {
    const gate = loading();
    const { started, button } = open(gate);
    const btn = button('Tiếp tục');
    btn.click();
    gate.set({ status: 'error' });
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    btn.click();
    gate.set({ status: 'loading' });
    expect(btn.hasAttribute('aria-busy')).toBe(false);
    gate.set({ status: 'ready' });
    await Promise.resolve();
    expect(started).not.toHaveBeenCalled();
    btn.click();
    expect(started).toHaveBeenCalledTimes(1);
  });

  it('is dropped when the player goes to another screen', async () => {
    const gate = loading();
    const { menu, started, button } = open(gate);
    button('Tiếp tục').click();
    button('Cài đặt').click();
    menu.screens.show('menu');
    gate.set({ status: 'ready' });
    await Promise.resolve();
    expect(started).not.toHaveBeenCalled();
    expect(menu.screens.current).toBe('menu');
  });

  it('on Ván mới: a wrong name shows at once, a good one waits and is read when the shop opens', async () => {
    const gate = loading();
    const { started, button, menu } = open(gate);
    button('Ván mới').click();
    const form = menu.root.querySelector('form')!;
    const name = form.querySelector<HTMLInputElement>('[name="shop-name"]')!;
    const submit = (): boolean => form.dispatchEvent(new Event('submit', { cancelable: true }));
    name.value = '';
    submit();
    expect(form.querySelector('.error-summary')!.hasAttribute('hidden')).toBe(false);
    expect(form.querySelector('[aria-busy]')).toBeNull();
    name.value = 'Quán A';
    submit();
    name.value = 'Quán B';
    gate.set({ status: 'ready' });
    await Promise.resolve();
    expect(started).toHaveBeenCalledTimes(1);
    expect(started.mock.calls[0]![0].shopName).toBe('Quán B');
  });

  it('a tap on another button takes the place of the first', async () => {
    const gate = loading();
    const [a, b] = [document.createElement('button'), document.createElement('button')];
    document.body.append(a, b);
    gate.bind(a);
    gate.bind(b);
    const runs: string[] = [];
    gate.enter(a, () => runs.push('a'));
    gate.enter(b, () => runs.push('b'));
    expect(a.hasAttribute('aria-busy')).toBe(false);
    gate.set({ status: 'ready' });
    await Promise.resolve();
    expect(runs).toEqual(['b']);
  });

  it.each([
    ['the scene last', ['icons', 'fonts', 'labels']],
    ['font and icons last', ['labels', 'fonts', 'icons']],
  ] as const)('runs once whichever part comes last, and its errors are not the scene\'s: %s', async (_, last) => {
    const components = LOAD_COMPONENTS.map((c) => ({ ...c, status: (last as readonly string[]).includes(c.id) ? ('loading' as const) : ('done' as const), progress: 0 }));
    const gate = new SceneGate({ status: 'loading', progress: 0, slow: false, components });
    const btn = document.createElement('button');
    document.body.append(btn);
    gate.bind(btn);
    const run = vi.fn();
    gate.enter(btn, run);
    for (const id of last) {
      expect(run).not.toHaveBeenCalled();
      gate.setComponent(id, { status: 'done' });
    }
    // Not inside setComponent(): main.ts calls that in the promise that reports a failed scene.
    expect(run).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('on Tải game a save deleted while its tap waits does not open', async () => {
    const gate = loading();
    const btn = document.createElement('button');
    document.body.append(btn);
    gate.bind(btn);
    const run = vi.fn();
    gate.enter(btn, run);
    btn.remove();
    gate.set({ status: 'ready' });
    await Promise.resolve();
    expect(run).not.toHaveBeenCalled();
  });
});

describe('the live scene goes on from the picture (#263)', () => {
  it.each([
    ['evening', true, 18 * 60 + 30],
    ['day', false, 11 * 60],
  ] as const)('%s picture', (_, evening, minute) => {
    const scene = createMenuScene(evening);
    expect(scene.minute).toBe(minute);
    expect(scene.phase).not.toBe('preparation');
    // The same side of dusk as the picture, as the scene's light sees it.
    expect(lightingAt(scene.minute, 'sunny', createLighting()).lamps > 0).toBe(evening);
  });

  it('main.ts reads the choice from the page, for the first scene and for each later one', () => {
    const main = readFileSync('src/main.ts', 'utf8');
    expect(main).toContain("getElementById('street')?.classList.contains('is-evening')");
    expect(main.match(/createMenuScene\(/g)).toEqual(main.match(/createMenuScene\(evening\)/g)!.map(() => 'createMenuScene('));
    expect(main.match(/createStreetScene\(/g)).toHaveLength(1);
    // By day behind the picture of the night an update came in (#265).
    expect(main).toContain('createStreetScene(evening && !mark?.next, storage)');
  });
});

describe('guards of the page start (#263)', () => {
  const main = readFileSync('src/main.ts', 'utf8');

  it('the menu that fades out over the shop takes no tap and no focus', () => {
    vi.useFakeTimers();
    const { menu, button } = open();
    const layer = menu.root.querySelector<HTMLElement>('.is-menu')!;
    button('Tiếp tục').click();
    expect(layer.classList.contains('is-leaving')).toBe(true);
    expect(layer.inert).toBe(true);
    vi.advanceTimersByTime(LEAVE_MS);
    expect(layer.inert).toBeFalsy();
  });

  it('a tap that waits on a screen put away does not run', async () => {
    const gate = new SceneGate({ status: 'loading', progress: 0, slow: false });
    const screen = document.createElement('div');
    const btn = document.createElement('button');
    screen.append(btn);
    document.body.append(screen);
    gate.bind(btn);
    const run = vi.fn();
    gate.enter(btn, run);
    screen.setAttribute('hidden', '');
    gate.set({ status: 'ready' });
    await Promise.resolve();
    expect(run).not.toHaveBeenCalled();
  });

  it('main.ts ends the last part of the load after cst:world, so a tap that waited opens a drawn shop', () => {
    const world = main.indexOf("mark('cst:world')");
    const labels = main.indexOf("setComponent('labels', { status: 'done' })");
    expect(world).toBeGreaterThan(0);
    expect(labels).toBeGreaterThan(world);
    // prepare() reports it too, before the scene is on the page: that is not the end.
    expect(main).toContain("fraction >= 1 && id !== 'labels' ? 'done'");
    expect(main.match(/setComponent\('labels', \{ status: 'done' \}\)/g)).toHaveLength(1);
  });

  it('main.ts places HUD bubbles inside the safe area, takes the picture away and counts the slow mark from the page start', () => {
    expect(main).toContain('x: p.x - ui.offsetLeft, y: p.y - ui.offsetTop');
    expect(main).toMatch(/setTimeout\(\(\) => \{\s*if \(scene\.ready\) clearBulbs\(\);\s*clearStreet\(\);\s*\}, STREET_GONE_MS\)/);
    expect(main).toMatch(/SCENE_SLOW_MS - performance\.now\(\)/);
  });

  it('a preload of a font or of English that fails is no failed start', () => {
    const made = INDEX_HTML.match(/link\.rel = '(?:modulepreload|preload)';[\s\S]*?appendChild\(link\)/g)!;
    expect(made).toHaveLength(2);
    for (const m of made) expect(m).toContain("setAttribute('data-optional', '')");
    expect(INDEX_HTML).toContain("!t.hasAttribute('data-optional')");
  });

  it('the forms leave the bulbs a strip while the scene loads, not after', () => {
    const gate = new SceneGate({ status: 'loading', progress: 0.3, slow: false });
    const { menu } = open(gate);
    const room = (): boolean => document.documentElement.classList.contains('bulb-room');
    expect(room()).toBe(false);
    menu.screens.show('newGame');
    expect(room()).toBe(true);
    menu.screens.show('load');
    expect(room()).toBe(true);
    menu.screens.show('menu');
    expect(room()).toBe(false);
    gate.set({ status: 'ready' });
    menu.screens.show('load');
    expect(room()).toBe(false);
  });

  it('a small button says it waits with an icon, its words for a screen reader only', () => {
    const gate = new SceneGate({ status: 'loading', progress: 0, slow: false });
    const btn = document.createElement('button');
    document.body.append(btn);
    gate.bind(btn, true);
    gate.enter(btn, () => undefined);
    const note = btn.querySelector('.btn-prep')!;
    expect(note.querySelector('.ic')).not.toBeNull();
    expect(note.querySelector('.sr-only')!.textContent).toBe('Đang mở cửa…');
    gate.set({ status: 'error' });
    expect(note.querySelector('.sr-only')!.textContent).toBe('Chưa tải được');
  });

  it('with less motion the menu still fades for 200 ms, by the setting and by the system', () => {
    const ui = css('src/ui/styles/ui.css');
    expect(ui).toMatch(/html\.reduce-motion #ui > \.ui-screen\.is-leaving[^{]*\{\s*animation-duration: 200ms !important/);
    expect(ui).toMatch(/prefers-reduced-motion: reduce\) \{\s*#ui > \.ui-screen\.is-leaving \{\s*animation-duration: 200ms !important/);
  });
});

describe('the paper card (#263, slice 4)', () => {
  it('its small buttons take a second row where they do not fit one', () => {
    const ui = css('src/ui/styles/ui.css');
    expect(ui).toMatch(/\.menu-small \{[^}]*flex-wrap: wrap/);
    expect(/\.menu-small \.btn \{[^}]*\}/.exec(ui)![0]).not.toContain('min-width: 0');
  });

  it('a long name is smaller on the sign of the picture', () => {
    const sign = document.createElement('div');
    sign.id = 'street-name';
    document.body.append(sign);
    showOnSign('Quán Mây');
    expect(sign.style.getPropertyValue('--fit')).toBe('1');
    showOnSign('Quán Cà Phê Nguyễn Hương');
    expect(Number(sign.style.getPropertyValue('--fit'))).toBeLessThan(0.7);
    expect(INDEX_HTML).toContain('* var(--fit, 1)');
  });

  function newPlayer(gate = new SceneGate()) {
    const root = document.createElement('div');
    document.body.append(root);
    const started = vi.fn();
    const names: string[] = [];
    const options: ShellOptions = { root, storage: createMemoryStorage(), settings: { ...DEFAULT_SETTINGS }, seed: () => 7, scene: gate, onGameStart: started, onShopName: (n) => void names.push(n) };
    menu = createMenuShell(options);
    menu.attachGame(mountGame(menu, options));
    const act = (a: string): HTMLButtonElement => root.querySelector<HTMLButtonElement>(`.w-menu [data-action="${a}"]`)!;
    const input = root.querySelector<HTMLInputElement>('.w-menu input')!;
    const type = (v: string): void => {
      input.value = v;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    return { menu, root, started, names, act, input, type };
  }

  it('opens one Normal game with the name typed, which goes on the sign as it is typed', () => {
    const { started, names, act, type } = newPlayer();
    expect(names.at(-1)).toBe('Cà Phê Gió Mùa');
    type('  Quán Mưa ');
    expect(names.at(-1)).toBe('  Quán Mưa ');
    act('open-shop').click();
    expect(started).toHaveBeenCalledTimes(1);
    expect(started.mock.calls[0]![0]).toMatchObject({ shopName: 'Quán Mưa', difficulty: 'normal' });
    expect(started.mock.calls[0]![1]).toBe(false);
  });

  it('an empty name opens nothing and says so; Enter opens, but not one that ends a word of an input method', () => {
    const { root, started, act, input, type } = newPlayer();
    type('   ');
    act('open-shop').click();
    expect(started).not.toHaveBeenCalled();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(input);
    type('A');
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));
    expect(started).not.toHaveBeenCalled();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(started).toHaveBeenCalledTimes(1);
    expect(root.querySelector('.ui-screen:not([hidden]):not(.is-leaving)')).toBeNull();
  });

  it('a tap before the scene is ready reads the name when the door opens', async () => {
    const gate = new SceneGate({ status: 'loading', progress: 0, slow: false });
    const { started, act, type } = newPlayer(gate);
    type('Quán A');
    act('open-shop').click();
    type('Quán B');
    gate.set({ status: 'ready' });
    await Promise.resolve();
    expect(started).toHaveBeenCalledTimes(1);
    expect(started.mock.calls[0]![0].shopName).toBe('Quán B');
  });

  it('the name goes to Ván mới and comes back changed; Tải game and Cài đặt are one tap away', () => {
    const { menu, root, act, input, type } = newPlayer();
    type('Quán Đi');
    act('difficulty').click();
    const form = root.querySelector<HTMLInputElement>('[name="shop-name"]')!;
    expect(form.value).toBe('Quán Đi');
    form.value = 'Quán Về';
    menu.screens.show('menu');
    expect(input.value).toBe('Quán Về');
    act('difficulty').click();
    expect(form.value).toBe('Quán Về');
    // Back to the default name too (#277).
    form.value = 'Cà Phê Gió Mùa';
    menu.screens.show('menu');
    expect(input.value).toBe('Cà Phê Gió Mùa');
    act('load').click();
    expect(menu.screens.current).toBe('load');
    menu.screens.show('menu');
    [...root.querySelectorAll<HTMLButtonElement>('.w-menu [data-action="settings"]')].find((b) => !b.closest('[hidden]'))!.click();
    expect(menu.screens.current).toBe('settings');
  });
});
