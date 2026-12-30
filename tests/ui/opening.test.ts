// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveGame } from '../../src/save/save';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { createMemoryStorage } from '../../src/save/storage';
import { createNewGame } from '../../src/sim/state';
import { SceneGate } from '../../src/ui/core/sceneGate';
import { mountGame } from '../../src/ui/screens/game';
import { createMenuShell, LEAVE_MS, type MenuShell, type ShellOptions } from '../../src/ui/screens/menuShell';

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
    const b = [...root.querySelectorAll<HTMLButtonElement>('.ui-screen:not([hidden]) button')].find((x) => x.textContent?.includes(text));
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
    expect(css('src/ui/styles/tokens.css')).toMatch(/--font-family-base:\s*'Nunito', 'Nunito Fallback', 'Nunito Fallback Android'/);
    expect(readFileSync('src/main.ts', 'utf8')).not.toContain('@fontsource/nunito');
    expect(css('index.html')).not.toMatch(/font-family:[^;]*'Nunito'/);
  });

  it('holds the place of the lines under the buttons while they are hidden', () => {
    const { menu } = open();
    const status = menu.root.querySelector('.menu-status')!;
    const update = status.querySelector<HTMLElement>('[data-menu-line="update"]')!;
    expect(update.hidden).toBe(true);
    // The room of the text, while the status line has none to read out.
    expect(update.querySelector('[role="status"]')!.textContent).toBe('');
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


