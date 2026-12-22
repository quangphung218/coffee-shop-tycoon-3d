// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatMessage, type Locale } from '../../src/i18n/format';
import type { MessageKey } from '../../src/i18n/vi';
import { readPlayLog } from '../../src/save/playlog';
import { listSlots, loadGame, SAVE_VERSION } from '../../src/save/save';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { encodeTransfer } from '../../src/save/transfer';
import { TRANSFER_HASH } from '../../src/save/transferLink';
import { dispatch as simDispatch, step } from '../../src/sim';
import { createNewGame } from '../../src/sim/state';
import { setLocale } from '../../src/ui/core/i18n';
import { watchContextLoss } from '../../src/ui/core/startup';
import { mountGame, type Shell } from '../../src/ui/screens/game';
import { createMenuShell, type GameMount, type MenuShell } from '../../src/ui/screens/menuShell';

/**
 * #205: the browser takes the WebGL context away. A day in play pauses under
 * one notice that offers a reload (autosaving first); the context coming back
 * closes the notice and leaves the day paused.
 */

const vt = (key: MessageKey, params?: Record<string, number | string>, locale: Locale = 'vi'): string => formatMessage(locale, key, params);

interface Setup {
  root: HTMLElement;
  menu: MenuShell;
  game: Shell & GameMount;
  canvas: HTMLCanvasElement;
  reload: ReturnType<typeof vi.fn>;
  seed: ReturnType<typeof vi.fn<() => number>>;
  storage: StorageLike;
}

let cleanup: (() => void)[] = [];
afterEach(() => {
  for (const fn of cleanup.splice(0)) fn();
  cleanup = [];
  document.body.replaceChildren();
  document.documentElement.lang = '';
  setLocale('vi');
  vi.restoreAllMocks();
});

/** Wired as src/main.ts does: the canvas events reach the shell through watchContextLoss. */
function setup(storage: StorageLike = createMemoryStorage(), attach = true): Setup {
  const root = document.createElement('div');
  const canvas = document.createElement('canvas');
  document.body.append(canvas, root);
  const reload = vi.fn();
  const seed = vi.fn(() => 7);
  const options = { root, storage, settings: { ...DEFAULT_SETTINGS }, seed, reload };
  const menu = createMenuShell(options);
  const game = mountGame(menu, options);
  if (attach) menu.attachGame(game);
  const stop = watchContextLoss(canvas, { lost: () => menu.sceneLost(), restored: () => menu.sceneRestored() });
  cleanup.push(stop, () => menu.dispose());
  return { root, menu, game, canvas, reload, seed, storage };
}

function lose(canvas: HTMLCanvasElement): Event {
  const e = new Event('webglcontextlost', { cancelable: true });
  canvas.dispatchEvent(e);
  return e;
}
const restore = (canvas: HTMLCanvasElement): boolean => canvas.dispatchEvent(new Event('webglcontextrestored'));

/** A day in play, the clock a little past opening. */
function openDay(s: Setup): void {
  s.game.startGame(createNewGame('Quán Thử', 'normal', 7));
  expect(s.game.dispatch({ type: 'start_day' })).toBe(true);
  run(s, 30);
}

/** `n` frames of the main loop, one game minute each. */
function run(s: Setup, n: number): void {
  for (let i = 0; i < n; i++) {
    const state = s.game.state!;
    step(state, 1);
    s.game.update();
    s.game.handleEvents(state.events);
    state.events = [];
  }
}

/** Every modal dialog on screen. */
const dialogs = (root: HTMLElement): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('[role="dialog"]')].filter((d) => !d.closest('[hidden]'));
const notice = (root: HTMLElement): HTMLElement | null => root.querySelector<HTMLElement>('[data-screen="scene-lost"]:not([hidden])');
const reloadBtn = (root: HTMLElement): HTMLButtonElement => notice(root)!.querySelector<HTMLButtonElement>('[data-action="reload-page"]')!;

describe('#205 WebGL context lost during a day', () => {
  it('lets the browser restore the context (preventDefault)', () => {
    const { canvas } = setup();
    expect(lose(canvas).defaultPrevented).toBe(true);
  });

  it('stops the clock and shows one notice with a reload button', () => {
    const s = setup();
    openDay(s);
    s.game.hud.openPanel('tasks');
    const minute = s.game.state!.minute;
    lose(s.canvas);
    run(s, 20);
    expect(s.game.state!.paused).toBe(true);
    expect(s.game.state!.minute).toBe(minute);
    expect(dialogs(s.root)).toEqual([notice(s.root)]);
    expect(notice(s.root)!.textContent).toContain(vt('screens.sceneLost.title'));
    expect(notice(s.root)!.textContent).toContain(vt('screens.sceneLost.saves'));
    expect(reloadBtn(s.root).textContent).toBe(vt('screens.sceneLost.reload'));
    expect(s.game.hud.openPanelId).toBeNull();
  });

  it('closes when the context is back and leaves the day paused until Tiếp tục', () => {
    const s = setup();
    openDay(s);
    lose(s.canvas);
    restore(s.canvas);
    const minute = s.game.state!.minute;
    run(s, 20);
    expect(notice(s.root)).toBeNull();
    expect(s.menu.screens.current).toBe('pause');
    expect(dialogs(s.root)).toHaveLength(1);
    expect(s.game.state!.paused).toBe(true);
    expect(s.game.state!.minute).toBe(minute);
    [...dialogs(s.root)[0]!.querySelectorAll('button')].find((b) => b.textContent!.includes(vt('screens.menu.continue')))!.click();
    run(s, 1);
    expect(s.game.state!.minute).toBeGreaterThan(minute);
  });

  it('a skip to closing (#132) waits under the notice and goes on after Tiếp tục', () => {
    const s = setup();
    const state = createNewGame('Quán Tua', 'normal', 9);
    state.money = 1e9;
    for (const role of ['barista', 'server', 'cleaner'] as const) expect(simDispatch(state, { type: 'hire_staff', candidateId: state.candidates[0]!.id, role })).toBe(true);
    s.game.startGame(state);
    expect(s.game.dispatch({ type: 'start_day' })).toBe(true);
    expect(s.game.startSkip()).toBe(true);
    const skip = (): void => {
      let ms = 0;
      s.game.skipFrame(() => ms++);
      s.game.update();
    };
    skip();
    const minute = state.minute;
    lose(s.canvas);
    skip();
    restore(s.canvas);
    skip();
    expect(state.minute).toBe(minute);
    expect(s.menu.screens.current).toBe('pause');
    [...dialogs(s.root)[0]!.querySelectorAll('button')].find((b) => b.textContent!.includes(vt('screens.menu.continue')))!.click();
    expect(s.game.skipping).toBe(true);
    skip();
    expect(state.minute).toBeGreaterThan(minute);
  });

  it('keeps the return screen when the context is lost twice before it comes back', () => {
    const s = setup();
    openDay(s);
    lose(s.canvas);
    lose(s.canvas);
    restore(s.canvas);
    expect(s.menu.screens.current).toBe('pause');
    // A stray restore changes nothing.
    s.menu.screens.show('settings');
    restore(s.canvas);
    expect(s.menu.screens.current).toBe('settings');
  });

  it('Esc and Space neither close the notice, resume the day nor reload', () => {
    const s = setup();
    openDay(s);
    lose(s.canvas);
    expect(document.activeElement?.closest('button')).toBeNull();
    expect(notice(s.root)!.contains(document.activeElement)).toBe(true);
    for (const init of [{ key: 'Escape', code: 'Escape' }, { key: ' ', code: 'Space' }]) {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true }));
      document.activeElement!.dispatchEvent(new KeyboardEvent('keyup', { ...init, bubbles: true, cancelable: true }));
    }
    expect(notice(s.root)).not.toBeNull();
    expect(s.game.state!.paused).toBe(true);
    expect(s.reload).not.toHaveBeenCalled();
  });

  it('Shift+Tab from the title stays in the notice', () => {
    const s = setup();
    openDay(s);
    lose(s.canvas);
    const e = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    document.activeElement!.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(reloadBtn(s.root));
  });

  it('a tab hidden and shown under the notice still shows only the notice', () => {
    const s = setup();
    openDay(s);
    lose(s.canvas);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(dialogs(s.root)).toEqual([notice(s.root)]);
  });
});

describe('#205 context lost with no day in play', () => {
  it('Main Menu: the notice, no save line, then the menu again', () => {
    const s = setup();
    lose(s.canvas);
    expect(notice(s.root)).not.toBeNull();
    expect(notice(s.root)!.querySelector<HTMLElement>('[data-scene-lost="saves"]')!.hidden).toBe(true);
    expect(s.game.state).toBeNull();
    restore(s.canvas);
    expect(s.menu.screens.current).toBe('menu');
    expect(notice(s.root)).toBeNull();
  });

  it('Main Menu before the game chunk is in', () => {
    const s = setup(undefined, false);
    lose(s.canvas);
    expect(notice(s.root)).not.toBeNull();
    reloadBtn(s.root).click();
    expect(s.reload).toHaveBeenCalledTimes(1);
    restore(s.canvas);
    expect(s.menu.screens.current).toBe('menu');
  });

  it('a paused day stays paused, one dialog at a time', () => {
    const s = setup();
    openDay(s);
    s.game.openPause();
    lose(s.canvas);
    expect(dialogs(s.root)).toEqual([notice(s.root)]);
    expect(s.game.state!.paused).toBe(true);
    restore(s.canvas);
    expect(s.menu.screens.current).toBe('pause');
    expect(s.game.state!.paused).toBe(true);
  });

  it('Settings opened from a paused day comes back, and Back still goes to Tạm dừng', () => {
    const s = setup();
    openDay(s);
    s.game.openPause();
    s.menu.openSettings();
    lose(s.canvas);
    expect(dialogs(s.root)).toEqual([notice(s.root)]);
    restore(s.canvas);
    expect(s.menu.screens.current).toBe('settings');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(s.menu.screens.current).toBe('pause');
  });

  it('the new-game form keeps the shop name typed so far', () => {
    const s = setup();
    s.menu.screens.show('newGame');
    const input = s.root.querySelector<HTMLInputElement>('form input[type="text"]')!;
    input.value = 'Quán Gió';
    lose(s.canvas);
    restore(s.canvas);
    expect(s.menu.screens.current).toBe('newGame');
    expect(input.value).toBe('Quán Gió');
  });

  it('the new-game form keeps the seed it shows', () => {
    const s = setup();
    let seeds = 100;
    s.seed.mockImplementation(() => seeds++);
    s.menu.screens.show('newGame');
    const values = (): string[] => [...s.root.querySelectorAll<HTMLInputElement>('.ui-screen:not([hidden]) form input')].map((i) => i.value);
    const before = values();
    expect(before).toContain('100');
    lose(s.canvas);
    restore(s.canvas);
    expect(values()).toEqual(before);
  });

  it.each(['before the loss', 'under the notice'])('Tải game keeps a file picked %s', async (when) => {
    const s = setup();
    s.menu.screens.show('load');
    const text = JSON.stringify({ version: SAVE_VERSION, savedAt: 1, analyticsConsent: 'unasked', state: createNewGame('Quán File', 'normal', 5) });
    const input = s.root.querySelector<HTMLInputElement>('[data-group="import"] input[type="file"]')!;
    Object.defineProperty(input, 'files', { value: [{ name: 'x.json', size: text.length, text: () => Promise.resolve(text) }], configurable: true });
    const choose = async (): Promise<void> => {
      input.dispatchEvent(new Event('change'));
      await new Promise((r) => setTimeout(r, 0));
    };
    if (when === 'before the loss') await choose();
    lose(s.canvas);
    if (when === 'under the notice') await choose();
    restore(s.canvas);
    expect(s.menu.screens.current).toBe('load');
    expect(s.root.querySelectorAll('.ui-screen:not([hidden]) [data-group="import"] [data-import-slot]')).toHaveLength(3);
  });

  it('a #save= link pasted under the notice is offered back on Tải game', async () => {
    const s = setup();
    s.menu.screens.show('load');
    lose(s.canvas);
    const payload = await encodeTransfer(JSON.stringify({ version: SAVE_VERSION, savedAt: 1, analyticsConsent: 'unasked', state: createNewGame('Quán Link', 'normal', 5) }));
    cleanup.push(() => history.replaceState(null, '', '/'));
    history.replaceState(null, '', `/${TRANSFER_HASH}${payload}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(dialogs(s.root)).toEqual([notice(s.root)]);
    restore(s.canvas);
    await vi.waitFor(() => expect(s.root.querySelectorAll('.ui-screen:not([hidden]) [data-group="link"] [data-import-slot]')).toHaveLength(3));
  });

  it('over the week end: the play log still names it when the page goes', () => {
    const s = setup();
    openDay(s);
    s.menu.screens.show('weekEnd');
    lose(s.canvas);
    window.dispatchEvent(new Event('pagehide'));
    expect(readPlayLog(s.storage).at(-1)!.phase).toBe('week_end');
    restore(s.canvas);
    expect(s.menu.screens.current).toBe('weekEnd');
  });

  it('focus goes back to where it was', () => {
    const s = setup();
    openDay(s);
    s.game.openPause();
    const slot = s.root.querySelector<HTMLButtonElement>('.w-pause [data-save-slot="2"]')!;
    slot.focus();
    lose(s.canvas);
    restore(s.canvas);
    expect(document.activeElement).toBe(slot);
  });

  it('the bankruptcy screen does not take the place of the notice, and reloading saves nothing', () => {
    const s = setup();
    openDay(s);
    s.game.state!.bankrupt = true;
    s.game.update();
    expect(s.menu.screens.current).toBe('bankrupt');
    lose(s.canvas);
    s.game.update();
    expect(dialogs(s.root)).toEqual([notice(s.root)]);
    expect(notice(s.root)!.querySelector<HTMLElement>('[data-scene-lost="saves"]')!.hidden).toBe(true);
    reloadBtn(s.root).click();
    expect(s.reload).toHaveBeenCalledTimes(1);
    expect(listSlots(s.storage).filter((x) => !x.empty)).toEqual([]);
    restore(s.canvas);
    expect(s.menu.screens.current).toBe('bankrupt');
  });
});

describe('#205 Tải lại trang', () => {
  it('autosaves the day where it stands, then reloads', () => {
    const s = setup();
    openDay(s);
    lose(s.canvas);
    const { minute, money, branchId } = s.game.state!;
    s.reload.mockImplementation(() => {
      // Already written when the page goes.
      const kept = listSlots(s.storage).filter((x) => !x.empty);
      expect(kept).toHaveLength(1);
      const r = loadGame(kept[0]!.slot, s.storage);
      expect(r.ok && { minute: r.value.minute, money: r.value.money, branchId: r.value.branchId }).toEqual({ minute, money, branchId });
    });
    reloadBtn(s.root).click();
    expect(s.reload).toHaveBeenCalledTimes(1);
    expect(s.reload.mock.results[0]!.type).toBe('return');
  });

  it('asks first when the save fails; Huỷ stays, Vẫn tải lại reloads', () => {
    const s = setup();
    openDay(s);
    lose(s.canvas);
    vi.spyOn(s.storage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    reloadBtn(s.root).click();
    expect(s.reload).not.toHaveBeenCalled();
    const box = (): HTMLElement | null => notice(s.root)!.querySelector<HTMLElement>('.confirm');
    expect(box()!.textContent).toContain(vt('screens.game.notSavedBecause', { reason: '' }).trim());
    // Focus on Huỷ, as in every other question.
    expect(document.activeElement?.textContent).toBe(vt('screens.common.cancel'));
    (document.activeElement as HTMLButtonElement).click();
    expect(box()).toBeNull();
    expect(document.activeElement).toBe(reloadBtn(s.root));
    reloadBtn(s.root).click();
    box()!.querySelector<HTMLButtonElement>('[data-action="reload-anyway"]')!.click();
    expect(s.reload).toHaveBeenCalledTimes(1);
  });

  it('asks first when the save is only in memory (#85), which a reload loses', () => {
    const s = setup(createMemoryStorage({ persistent: false }));
    openDay(s);
    lose(s.canvas);
    reloadBtn(s.root).click();
    expect(s.reload).not.toHaveBeenCalled();
    expect(notice(s.root)!.querySelector('.confirm')).not.toBeNull();
  });

  it('opens without the old question after the context came back and went again', () => {
    const s = setup(createMemoryStorage({ persistent: false }));
    openDay(s);
    lose(s.canvas);
    reloadBtn(s.root).click();
    expect(notice(s.root)!.querySelector('.confirm')).not.toBeNull();
    restore(s.canvas);
    lose(s.canvas);
    expect(notice(s.root)!.querySelector('.confirm')).toBeNull();
    expect(reloadBtn(s.root)).not.toBeNull();
  });
});

it('#134: the notice follows a language change', () => {
  const s = setup();
  s.menu.openSettings();
  const en = s.root.querySelector<HTMLInputElement>('.ui-screen:not([hidden]) input[data-setting="language"][value="en"]')!;
  en.checked = true;
  en.dispatchEvent(new Event('change', { bubbles: true }));
  lose(s.canvas);
  expect(notice(s.root)!.textContent).toContain(vt('screens.sceneLost.title', undefined, 'en'));
  expect(reloadBtn(s.root).textContent).toBe(vt('screens.sceneLost.reload', undefined, 'en'));
  restore(s.canvas);
  expect(s.menu.screens.current).toBe('settings');
});

it('watchContextLoss stops listening', () => {
  const canvas = new EventTarget();
  const on = { lost: vi.fn(), restored: vi.fn() };
  watchContextLoss(canvas, on)();
  canvas.dispatchEvent(new Event('webglcontextlost'));
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  expect(on.lost).not.toHaveBeenCalled();
  expect(on.restored).not.toHaveBeenCalled();
});
