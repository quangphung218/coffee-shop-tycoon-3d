// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, SETTINGS_KEY, TEXT_SCALES, loadSettings, type Settings } from '../../src/save/settings';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { dispatch as simDispatch } from '../../src/sim/index';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { ASSIST_BADGE, ASSIST_HINT, ASSIST_LABEL } from '../../src/ui/core/assist';
import { createDailyReport } from '../../src/ui/report/report';
import { createMenuShell } from '../../src/ui/screens/menuShell';
import { createSettings } from '../../src/ui/screens/settings';
import { createShell, type Shell } from '../../src/ui/screens/shell';
import { playDay } from '../integration/helpers';

const FS_MODULE = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, enc: 'utf8'): string };
const readCss = (rel: string): string => readFileSync(decodeURIComponent(new URL(rel, import.meta.url).pathname), 'utf8');

function q<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`missing ${selector}`);
  return el;
}

function pick(input: HTMLInputElement): void {
  input.checked = true;
  input.dispatchEvent(new Event('change'));
}

const html = (): HTMLElement => document.documentElement;

function menuButton(root: ParentNode, text: string): HTMLButtonElement {
  const b = [...root.querySelectorAll<HTMLButtonElement>('[data-screen="menu"] button, .ui-screen button')].find((x) => !x.closest('[hidden]') && (x.textContent?.includes(text) || x.getAttribute('aria-label') === text));
  if (!b) throw new Error(`no button "${text}"`);
  return b;
}

let shell: Shell | null = null;
afterEach(() => {
  shell?.dispose();
  shell = null;
  document.body.replaceChildren();
  html().style.removeProperty('--font-scale');
  html().removeAttribute('data-text-size');
  vi.useRealTimers();
});

function boot(storage: StorageLike = createMemoryStorage(), settings?: Settings): { root: HTMLElement; shell: Shell } {
  const root = document.createElement('div');
  document.body.append(root);
  shell = createShell({ root, storage, ...(settings ? { settings } : {}), seed: () => 7 });
  return { root, shell };
}

function game(): GameState {
  return createNewGame('Quán Trợ Năng', 'normal', 11);
}

describe('#137 Cỡ chữ', () => {
  it('maps Nhỏ / Vừa / Lớn to 100 / 115 / 130 %', () => {
    expect(TEXT_SCALES).toEqual({ small: 1, medium: 1.15, large: 1.3 });
  });

  it('scales every font size token by --font-scale (100 % without it)', () => {
    const tokens = readCss('../../src/ui/styles/tokens.css');
    const sizes = [...tokens.matchAll(/(--font-size-[\w-]+):\s*([^;]+);/g)];
    // 13, and those again that a large screen scales too (--px, QA-007), aliases included for the HUD and the reports.
    expect(sizes.length).toBe(26);
    for (const [, name, value] of sizes) {
      if (/^var\(--font-size-/.test(value!)) continue;
      expect(value, name).toMatch(/^calc\((\d+px|\d+ \* var\(--px\)) \* var\(--font-scale, 1\)\)$/);
    }
  });

  it('sets the saved size on <html> before the main menu is first shown, from the stored settings', () => {
    const storage = createMemoryStorage();
    storage.setItem(SETTINGS_KEY, JSON.stringify({ ...DEFAULT_SETTINGS, textSize: 'large' }));
    const root = document.createElement('div');
    document.body.append(root);
    let atMenu: string | null = null;
    const menu = createMenuShell({ root, storage, onMenu: () => (atMenu = html().style.getPropertyValue('--font-scale')) });
    expect(atMenu).toBe('1.3');
    expect(menu.screens.current).toBe('menu');
    menu.dispose();
  });

  it('applies a change at once, saves it, and Nhỏ clears the property', () => {
    const storage = createMemoryStorage();
    const { root } = boot(storage);
    expect(html().style.getPropertyValue('--font-scale')).toBe('');
    menuButton(root, 'Cài đặt').click();
    expect(shell!.screen).toBe('settings');
    pick(q<HTMLInputElement>(root, 'input[data-setting="textSize"][value="medium"]'));
    expect(html().style.getPropertyValue('--font-scale')).toBe('1.15');
    // The attribute the larger-size layouts key on (panels.css, report.css).
    expect(html().dataset.textSize).toBe('medium');
    expect(loadSettings(storage).textSize).toBe('medium');
    pick(q<HTMLInputElement>(root, 'input[data-setting="textSize"][value="small"]'));
    expect(html().style.getPropertyValue('--font-scale')).toBe('');
    expect(html().hasAttribute('data-text-size')).toBe(false);
    // A reload reads it back.
    pick(q<HTMLInputElement>(root, 'input[data-setting="textSize"][value="large"]'));
    shell!.dispose();
    shell = null;
    html().style.removeProperty('--font-scale');
    html().removeAttribute('data-text-size');
    boot(storage);
    expect(html().style.getPropertyValue('--font-scale')).toBe('1.3');
    expect(html().dataset.textSize).toBe('large');
  });
});

describe('#137 Trợ năng group in Settings', () => {
  function open(assist?: { get(): boolean | null; set(on: boolean): void }) {
    const changes: Settings[] = [];
    const screen = createSettings(createMemoryStorage(), { ...DEFAULT_SETTINGS }, { onChange: (s) => changes.push(s), onBack: vi.fn(), ...(assist ? { assist } : {}) });
    document.body.append(screen.el);
    screen.el.hidden = false;
    screen.onShow?.();
    return { screen, changes };
  }

  it('holds Cỡ chữ (labelled radios Nhỏ Vừa Lớn) and Khách kiên nhẫn hơn with its hint', () => {
    let on: boolean | null = false;
    const { screen } = open({ get: () => on, set: (v) => (on = v) });
    const group = [...screen.el.querySelectorAll<HTMLElement>('.set-group')].find((g) => g.querySelector('.section-title')?.textContent === 'Trợ năng')!;
    expect(group).toBeTruthy();
    const size = q(group, 'input[data-setting="textSize"]').closest('[role="radiogroup"]')!;
    expect(document.getElementById(size.getAttribute('aria-labelledby')!)?.textContent).toBe('Cỡ chữ');
    expect(size.textContent).toBe('NhỏVừaLớn');
    expect(q<HTMLInputElement>(size, 'input[value="small"]').checked).toBe(true);
    const assist = q(group, '.assist-row');
    expect(assist.hidden).toBe(false);
    const radios = q(assist, '[role="radiogroup"]');
    expect(document.getElementById(radios.getAttribute('aria-labelledby')!)?.textContent).toBe(ASSIST_LABEL);
    expect(document.getElementById(radios.getAttribute('aria-describedby')!)?.textContent).toBe(ASSIST_HINT);
    // The hint states the choice made for #137.
    expect(ASSIST_HINT).toContain('Điểm, cúp và thưởng vẫn tính như thường');
    expect(q<HTMLInputElement>(radios, 'input[value="off"]').checked).toBe(true);
    pick(q<HTMLInputElement>(radios, 'input[value="on"]'));
    expect(on).toBe(true);
  });

  it('hides the assist row while no game runs, and reads the game again on every open', () => {
    let on: boolean | null = null;
    const { screen } = open({ get: () => on, set: vi.fn() });
    expect(q(screen.el, '.assist-row').hidden).toBe(true);
    on = true;
    screen.onShow?.();
    expect(q(screen.el, '.assist-row').hidden).toBe(false);
    expect(q<HTMLInputElement>(screen.el, '.assist-row input[value="on"]').checked).toBe(true);
    on = null;
    screen.onShow?.();
    expect(q(screen.el, '.assist-row').hidden).toBe(true);
  });

  it('"Về mặc định" puts the text size back to Nhỏ and leaves the assist alone', () => {
    vi.useFakeTimers();
    const set = vi.fn();
    const { screen, changes } = open({ get: () => true, set });
    pick(q<HTMLInputElement>(screen.el, 'input[data-setting="textSize"][value="large"]'));
    const reset = [...screen.el.querySelectorAll('button')].find((b) => b.textContent?.includes('Về mặc định'))!;
    reset.click();
    reset.click();
    expect(changes.at(-1)?.textSize).toBe('small');
    expect(set).not.toHaveBeenCalled();
  });
});

describe('#137 assist in a running game', () => {
  it('shows the row in Settings while playing, sends set_assist, and hides it back on the menu', () => {
    const { root } = boot();
    // From the main menu before any game: no row.
    menuButton(root, 'Cài đặt').click();
    const row = q(root, '.settings-sheet .assist-row');
    expect(shell!.screen).toBe('settings');
    expect(row.hidden).toBe(true);
    shell!.startGame(game());
    q<HTMLButtonElement>(shell!.hud.el, 'button[aria-label="Cài đặt"]').click();
    expect(shell!.screen).toBe('settings');
    expect(row.hidden).toBe(false);
    expect(q<HTMLInputElement>(row, 'input[value="off"]').checked).toBe(true);
    pick(q<HTMLInputElement>(row, 'input[value="on"]'));
    expect(shell!.state?.assist).toEqual({ patience: true });
    shell!.showMenu();
    menuButton(root, 'Cài đặt').click();
    expect(shell!.screen).toBe('settings');
    expect(row.hidden).toBe(true);
  });

  it('names the next mark in the pause subtitle while open (UX-606)', () => {
    const { root } = boot();
    const state = game();
    state.phase = 'opening';
    state.minute = 14 * 60;
    shell!.startGame(state);
    shell!.openPause();
    const sub = q(q(root, '.w-pause'), '.card-sub').textContent ?? '';
    expect(sub).toContain('14:00\u00a0· Mở cửa\u00a0· cao điểm lúc 17:00');
    expect(sub).not.toMatch(/sáng/);
  });

  it('switches from the pause screen, and Space on its radios picks instead of resuming', () => {
    const { root } = boot();
    shell!.startGame(game());
    shell!.openPause();
    expect(shell!.screen).toBe('pause');
    const pause = q(root, '.w-pause');
    // A larger size wraps the subtitle: a no-break space keeps each "·" off a line start.
    const sub = q(pause, '.card-sub').textContent ?? '';
    expect(sub).toContain('\u00a0· Ngày 1\u00a0· ');
    expect(sub).not.toMatch(/ ·/);
    const on = q<HTMLInputElement>(pause, '.assist-row input[value="on"]');
    expect(q<HTMLInputElement>(pause, '.assist-row input[value="off"]').checked).toBe(true);
    on.focus();
    const space = new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true });
    on.dispatchEvent(space);
    expect(space.defaultPrevented).toBe(false);
    expect(shell!.screen).toBe('pause');
    pick(on);
    expect(shell!.state?.assist).toEqual({ patience: true });
    expect(q(pause, '[role="status"]').textContent).toContain('Đã bật khách kiên nhẫn hơn');
    // Space on a button still resumes.
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }));
    expect(shell!.screen).toBeNull();
    // Shown again with the game's value.
    shell!.openPause();
    expect(q<HTMLInputElement>(pause, '.assist-row input[value="on"]').checked).toBe(true);
  });
});

describe('#137 "Có hỗ trợ" on the reports', () => {
  it('marks the Daily Report of an assisted day, outside .rpt-sub', () => {
    const s = game();
    simDispatch(s, { type: 'set_assist', patience: true });
    playDay(s);
    const view = createDailyReport({ dispatch: () => true });
    document.body.append(view.el);
    view.update(s, true);
    const mark = q(view.el, '.rpt-head-text [data-assist]');
    expect(mark.hidden).toBe(false);
    expect(mark.textContent).toBe(ASSIST_BADGE);
    expect(mark.closest('.rpt-sub')).toBeNull();

    const plain = game();
    playDay(plain);
    view.update(plain, true);
    expect(q(view.el, '[data-assist]').hidden).toBe(true);
  });

  it('marks the week-end screen of an assisted week', () => {
    const { root } = boot();
    const s = game();
    simDispatch(s, { type: 'set_assist', patience: true });
    for (let d = 1; d <= 7; d++) {
      if (d > 1) simDispatch(s, { type: 'next_day' });
      playDay(s);
    }
    expect(s.week?.result?.assisted).toBe(true);
    shell!.startGame(s);
    q<HTMLButtonElement>(shell!.report.el, '.rpt-foot .btn-primary').click();
    const week = q(root, '[data-screen="weekEnd"]');
    const mark = q(week, '.rpt-head-text [data-assist]');
    expect(mark.hidden).toBe(false);
    expect(mark.textContent).toBe(ASSIST_BADGE);
  });

  it('keeps the mark visible on a phone held landscape, where .rpt-sub hides', () => {
    const css = readCss('../../src/ui/report/report.css').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (/display:\s*none/.test(m[2]!)) expect(m[1], m[1]).not.toMatch(/\.rpt-assist(?!\[hidden\])/);
    }
  });
});
