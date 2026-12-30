// @vitest-environment jsdom
// #265: a newer build is a delivery at the door when the day is over.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatMessage } from '../../src/i18n/format';
import type { MessageKey } from '../../src/i18n/vi';
import { DRAFT_KEY } from '../../src/save/returnMark';
import { SAVE_VERSION, listSlots, saveGame } from '../../src/save/save';
import { createMemoryStorage, defaultStorage, isPersistentStorage, type StorageLike } from '../../src/save/storage';
import { encodeTransfer } from '../../src/save/transfer';
import { createNewGame } from '../../src/sim/state';
import { setLocale } from '../../src/ui/core/i18n';
import { CARD_GUARD_MS } from '../../src/ui/screens/delivery';
import { openPage, type Page } from './deliveryPage';

const vt = (key: MessageKey, params?: Record<string, number | string>): string => formatMessage('vi', key, params);
const OFFER = [vt('screens.update.take'), vt('screens.update.later')];

let pages: Page[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});
afterEach(() => {
  for (const p of pages.splice(0)) p.close();
  pages = [];
  document.body.replaceChildren();
  sessionStorage.clear();
  setLocale('vi');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function open(storage?: StorageLike, extra?: Parameters<typeof openPage>[1]): Page {
  const p = openPage(storage, extra);
  pages.push(p);
  return p;
}
/** A page with a shop in play and a newer build that waits; `night`: with its day over and the card up. */
async function shop(night = true, storage?: StorageLike): Promise<Page> {
  const p = open(storage);
  p.game.startGame(createNewGame('Quán Thử', 'normal', 7));
  p.menu.updateReady();
  if (night) {
    p.toReport();
    await p.endDay();
    expect(p.card()).not.toBeNull();
  }
  return p;
}
const saves = (storage: StorageLike) => listSlots(storage).filter((x) => !x.empty);
const full = (): never => {
  throw new DOMException('full', 'QuotaExceededError');
};
const settle = () => vi.advanceTimersByTimeAsync(0);
/** The quiet line of the open screen. */
const line = (p: Page): HTMLElement => [...p.root.querySelectorAll<HTMLElement>('[data-menu-line="update"]')].find((el) => !el.closest('.ui-screen')!.hasAttribute('hidden'))!;
/** Nothing of a newer build is on the screen. */
function quiet(p: Page): void {
  expect(p.card()).toBeNull();
  const shown = [...p.root.querySelectorAll<HTMLElement>('*')].filter((el) => el.children.length === 0 && el.textContent!.includes(vt('screens.update.ready')) && !el.closest('[hidden]'));
  expect(shown).toEqual([]);
  expect(p.root.querySelectorAll('.toast [data-action^="update"]')).toHaveLength(0);
}

describe('the night (#265)', () => {
  it.each([420, 600, 765, 1000, 1190, 'report'] as const)('a build that comes in at %s shows nothing until the day is over', async (at) => {
    const p = open();
    p.game.startGame(createNewGame('Quán Thử', 'normal', 7));
    let told = false;
    p.toReport(() => {
      const { phase, minute } = p.game.state!;
      if (!told && (at === 'report' ? phase === 'report' : minute >= at)) {
        told = true;
        p.menu.updateReady();
      }
      quiet(p);
    });
    expect(told).toBe(true);
    await p.endDay();
    expect(p.says()).toEqual([vt('screens.update.ready'), vt('screens.update.noNotes')]);
    expect(p.buttons()).toEqual(OFFER);
    expect(p.onNight).toHaveBeenCalledOnce();
    // The day is not left yet: a page closed now comes back to its report.
    expect(p.game.state).toMatchObject({ phase: 'report', day: 1 });
    expect(p.applyUpdate).not.toHaveBeenCalled();
    expect(p.reload).not.toHaveBeenCalled();
  });

  it('Để mai: the next day starts at once with nothing about the build in it; the box is back the evening after', async () => {
    const p = await shop();
    await p.press('update-later');
    expect(p.game.state).toMatchObject({ phase: 'preparation', day: 2 });
    expect(p.menu.screens.current).toBeNull();
    expect(p.onMorning).toHaveBeenCalledOnce();
    expect(document.activeElement?.getAttribute('data-action')).toBe('open');
    p.frame();
    quiet(p);
    p.toReport(() => quiet(p));
    await p.endDay();
    expect(p.buttons()).toEqual(OFFER);
    expect(p.applyUpdate).not.toHaveBeenCalled();
  });

  it('"Sang ngày mới" of the HUD, under the report, passes the night too', async () => {
    const p = await shop(false);
    p.toReport();
    p.root.querySelector<HTMLElement>('.hud [data-action="next-day"]')!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(p.card()).not.toBeNull();
    expect(p.game.state).toMatchObject({ day: 1, phase: 'report' });
  });

  it('Esc is Để mai', async () => {
    const p = await shop();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(p.game.state!.day).toBe(2);
    expect(p.menu.screens.current).toBeNull();
  });

  it('shows the lines of every version missed, asked again each evening', async () => {
    const p = open();
    p.game.startGame(createNewGame('Quán Thử', 'normal', 7));
    p.updateNotes.mockResolvedValue([{ version: '998.0.0', vi: ['Một'], en: ['One'] }]);
    p.menu.updateReady();
    p.toReport();
    await p.endDay();
    expect(p.says().slice(1)).toEqual(['Một']);
    await p.press('update-later');
    p.updateNotes.mockResolvedValue([
      { version: '999.0.0', vi: ['Hai', 'Ba'], en: ['Two', 'Three'] },
      { version: '998.0.0', vi: ['Một', 'Không'], en: ['One', 'No'] },
    ]);
    p.menu.updateReady();
    p.toReport();
    await p.endDay();
    expect(p.says().slice(1)).toEqual(['Hai', 'Ba', 'Một']);
  });

  it('a build that comes in over the open report brings its notes too', async () => {
    const p = open();
    p.game.startGame(createNewGame('Quán Thử', 'normal', 7));
    p.toReport();
    p.updateNotes.mockResolvedValue([{ version: '999.0.0', vi: ['Một'], en: ['One'] }]);
    p.menu.updateReady();
    await p.endDay();
    expect(p.says().slice(1)).toEqual(['Một']);
  });

  it('a worker slow to answer: the street shows at once, the card once it knows its lines', async () => {
    const p = open();
    p.game.startGame(createNewGame('Quán Thử', 'normal', 7));
    let answer: (v: unknown) => void = () => undefined;
    p.updateNotes.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    p.menu.updateReady();
    p.toReport();
    await p.endDay();
    expect(p.menu.screens.current).toBe('delivery');
    expect(p.card()).toBeNull();
    // Nothing to answer yet: Esc does not skip the offer.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(p.game.state!.day).toBe(1);
    answer([{ version: '999.0.0', vi: ['Một'], en: ['One'] }]);
    await settle();
    expect(p.says()).toEqual([vt('screens.update.ready'), 'Một']);
    expect(document.activeElement?.getAttribute('data-action')).toBe('update');
  });

  it.each([
    [true, false],
    [undefined, false],
    [false, true],
  ])('its own cache: %s; says that the next start needs a network: %s', async (kept, says) => {
    const p = open();
    p.game.startGame(createNewGame('Quán Thử', 'normal', 7));
    p.updateKept.mockResolvedValue(kept);
    p.menu.updateReady();
    p.toReport();
    await p.endDay();
    expect(p.says().includes(vt('screens.update.full'))).toBe(says);
    await p.press('update');
    expect(p.applyUpdate).toHaveBeenCalledOnce();
  });

  it('the second tap of a double tap on "Sang ngày mới", or an Enter still held, takes nothing', async () => {
    const p = open();
    p.game.startGame(createNewGame('Quán Thử', 'normal', 7));
    p.menu.updateReady();
    p.toReport();
    p.click('.rpt-layer [data-action="next-day"]');
    await settle();
    expect(p.card()).not.toBeNull();
    vi.advanceTimersByTime(CARD_GUARD_MS - 1);
    await p.press('update');
    await p.press('update-later');
    expect(p.updateReachable).not.toHaveBeenCalled();
    expect(p.game.state!.day).toBe(1);
    vi.advanceTimersByTime(1);
    const held = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true });
    document.activeElement!.dispatchEvent(held);
    expect(held.defaultPrevented).toBe(true);
    await p.press('update');
    expect(p.applyUpdate).toHaveBeenCalledOnce();
  });

  it('a link of the report to a panel passes the night too; the panel opens in the morning', async () => {
    const p = open();
    const { registerPrepPanels } = await import('../../src/ui/panels');
    registerPrepPanels();
    p.game.startGame(createNewGame('Quán Thử', 'normal', 7));
    p.menu.updateReady();
    p.toReport();
    const link = p.find('.rpt-layer [data-goto]')!;
    const panel = link.dataset.goto!;
    link.click();
    await vi.advanceTimersByTimeAsync(CARD_GUARD_MS);
    expect(p.buttons()).toEqual(OFFER);
    await p.press('update');
    expect(p.onLeaveForUpdate).toHaveBeenCalledWith(expect.stringMatching(/^line:/), { panel });
  });

  it('a newer build that comes in over the report brings its own notes, not those asked for when the day ended', async () => {
    const p = open();
    p.game.startGame(createNewGame('Quán Thử', 'normal', 7));
    p.updateNotes.mockResolvedValue([{ version: '998.0.0', vi: ['Một'], en: ['One'] }]);
    p.menu.updateReady();
    p.toReport();
    p.updateNotes.mockResolvedValue([{ version: '999.0.0', vi: ['Hai'], en: ['Two'] }]);
    p.menu.updateReady();
    await p.endDay();
    expect(p.says().slice(1)).toEqual(['Hai']);
  });

  it('after a change of language the card is in the new one', async () => {
    const p = await shop(false);
    p.game.openPause();
    p.menu.openSettings();
    p.root.querySelector<HTMLInputElement>('input[data-setting="language"][value="en"]')!.click();
    const en = (key: MessageKey): string => formatMessage('en', key);
    await vi.waitFor(() => expect(line(p).textContent).toContain(en('screens.update.ready')));
    p.menu.screens.show('pause');
    p.click('.w-pause .btn-primary');
    p.toReport();
    await p.endDay();
    expect(p.buttons()).toEqual([en('screens.update.take'), en('screens.update.later')]);
    expect(p.says()[0]).toBe(en('screens.update.ready'));
  });

  it('a bankrupt shop has no night: its screen stays, and the menu after it has the line', async () => {
    const p = await shop(false);
    p.toReport();
    p.game.state!.bankrupt = true;
    p.game.update();
    expect(p.menu.screens.current).toBe('bankrupt');
    quiet(p);
    // The report is still there under it: its button leads to no night either.
    p.click('.rpt-layer [data-action="next-day"]');
    expect(p.onNight).not.toHaveBeenCalled();
    expect(p.menu.screens.current).toBe('bankrupt');
    p.game.showMenu();
    expect(p.find('nav.w-menu [data-menu-line="update"]')!.hidden).toBe(false);
  });

  it('without a newer build "Sang ngày mới" goes straight on', async () => {
    const p = open();
    p.game.startGame(createNewGame('Quán Thử', 'normal', 7));
    p.toReport();
    await p.endDay();
    expect(p.game.state!.day).toBe(2);
    expect(p.onNight).not.toHaveBeenCalled();
    quiet(p);
  });

  it('with the 3D scene gone the notice covers the card, which is back as it was', async () => {
    const p = await shop();
    p.menu.sceneLost();
    expect(p.card()).toBeNull();
    p.menu.sceneRestored();
    expect(p.buttons()).toEqual(OFFER);
  });
});

describe('Nhận hàng', () => {
  it('answers the press at once, writes the save, then moves to the new build', async () => {
    const p = await shop();
    const order: string[] = [];
    const setItem = p.storage.setItem.bind(p.storage);
    p.storage.setItem = (key, value) => {
      setItem(key, value);
      if (key.startsWith('cst3d:save:')) order.push('saved');
    };
    p.onLeaveForUpdate.mockImplementation(() => order.push('mark'));
    p.applyUpdate.mockImplementation(() => order.push('apply'));
    const button = p.card()!.querySelector<HTMLButtonElement>('[data-action="update"]')!;
    button.click();
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.textContent).toBe(vt('screens.update.reloading'));
    await settle();
    expect(order).toEqual(['saved', 'mark', 'apply']);
    // It says so until the page is gone; nothing else is to be pressed.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(p.card()!.querySelectorAll('button:not(:disabled)')).toHaveLength(0);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(p.game.state!.day).toBe(1);
    expect(p.root.inert).toBe(true);
  });

  it('Esc while the site is asked does not start the next day under a reload', async () => {
    const p = await shop();
    let answer: (v: boolean) => void = () => undefined;
    p.updateReachable.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    await p.press('update');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(p.game.state!.day).toBe(1);
    answer(true);
    await settle();
    expect(p.applyUpdate).toHaveBeenCalledOnce();
  });

  it('a storage that fails: no reload, however often it is tried; the next try that saves goes on', async () => {
    const p = await shop();
    const setItem = p.storage.setItem;
    p.storage.setItem = full;
    for (let i = 0; i < 3; i++) {
      await p.press('update');
      const [title, why] = p.says();
      expect(title).toBe(vt('screens.update.notSaved'));
      // Its way to the saves to delete goes through the buttons that are there.
      expect(why).toBe(vt('screens.update.quota'));
      for (const label of ['screens.update.later', 'screens.menu.otherShops'] as const) expect(why).toContain(vt(label));
      expect(p.card()!.querySelector('[role="alert"]')!.textContent).toBe(why);
      expect(p.buttons()).toEqual([vt('screens.update.retry'), vt('screens.update.later')]);
    }
    expect(p.applyUpdate).toHaveBeenCalledTimes(0);
    expect(p.onLeaveForUpdate).toHaveBeenCalledTimes(0);
    p.storage.setItem = setItem;
    await p.press('update');
    expect(p.applyUpdate).toHaveBeenCalledOnce();
  });

  it('a save that fails, then Để mai: the old build goes on with the next day', async () => {
    const p = await shop();
    p.storage.setItem = full;
    await p.press('update');
    await p.press('update-later');
    expect(p.game.state).toMatchObject({ phase: 'preparation', day: 2 });
    expect(p.applyUpdate).not.toHaveBeenCalled();
  });

  it('storage that does not last (#85) counts as a failed save', async () => {
    vi.stubGlobal('localStorage', undefined);
    const storage = defaultStorage();
    vi.unstubAllGlobals();
    expect(isPersistentStorage(storage)).toBe(false);
    const p = await shop(true, storage);
    await p.press('update');
    expect(p.applyUpdate).not.toHaveBeenCalled();
    expect(p.says()[0]).toBe(vt('screens.update.notSaved'));
  });

  it('a build that would not open (no cache, no network) is not reloaded: it comes tomorrow', async () => {
    const p = await shop();
    p.updateReachable.mockResolvedValue(false);
    await p.press('update');
    expect(p.applyUpdate).not.toHaveBeenCalled();
    expect(p.onLeaveForUpdate).not.toHaveBeenCalled();
    expect(p.says()).toEqual([vt('screens.update.late')]);
    expect(p.buttons()).toEqual([vt('screens.update.later')]);
    await p.press('update-later');
    expect(p.game.state!.day).toBe(2);
    p.updateReachable.mockResolvedValue(true);
    p.toReport();
    await p.endDay();
    expect(p.buttons()).toEqual(OFFER);
  });
});

describe('the quiet line', () => {
  const take = async (p: Page): Promise<void> => {
    line(p).querySelector('button')!.click();
    await settle();
  };

  it('on the Main Menu it reloads at once: no game runs', async () => {
    const p = open();
    expect(line(p).hidden).toBe(true);
    p.menu.updateReady();
    expect(line(p).hidden).toBe(false);
    expect(line(p).textContent).toBe(`${vt('screens.update.ready')}${vt('screens.update.take')}`);
    expect(p.applyUpdate).not.toHaveBeenCalled();
    const button = line(p).querySelector('button')!;
    button.click();
    expect(button.getAttribute('aria-busy')).toBe('true');
    await settle();
    expect(p.applyUpdate).toHaveBeenCalledOnce();
    expect(saves(p.storage)).toHaveLength(0);
  });

  it('works before the game chunk is in, and stays through a change of language', async () => {
    const p = open(undefined, { attach: false });
    p.menu.updateReady();
    p.menu.attachGame(p.game);
    p.menu.openSettings();
    p.root.querySelector<HTMLInputElement>('input[data-setting="language"][value="en"]')!.click();
    await vi.waitFor(() => expect(line(p).textContent).toContain(formatMessage('en', 'screens.update.ready')));
    p.menu.screens.show('menu');
    expect(line(p).textContent).toContain(formatMessage('en', 'screens.update.ready'));
    expect(line(p).hidden).toBe(false);
  });

  it('a build told before the game chunk is in is offered in the shop too', async () => {
    const p = open(undefined, { attach: false });
    p.menu.updateReady();
    p.menu.attachGame(p.game);
    p.game.startGame(createNewGame('Quán Thử', 'normal', 7));
    p.toReport();
    await p.endDay();
    expect(p.buttons()).toEqual(OFFER);
  });

  it.each(['pause', 'settings'] as const)('on %s it saves the day at that minute, with no next day to start', async (screen) => {
    const p = await shop(false);
    p.game.dispatch({ type: 'start_day' });
    p.game.state!.minute = 700;
    p.game.openPause();
    if (screen === 'settings') p.menu.openSettings();
    expect(line(p).hidden).toBe(false);
    await take(p);
    expect(p.applyUpdate).toHaveBeenCalledOnce();
    const [slot, morning] = p.onLeaveForUpdate.mock.calls[0]!;
    expect(morning).toBeNull();
    const file = JSON.parse(p.storage.getItem(`cst3d:save:${slot}`)!) as { state: { minute: number; phase: string } };
    expect(file.state).toMatchObject({ minute: 700, phase: 'opening' });
  });

  it('once the page is about to reload, no tap or key takes the game up again', async () => {
    const canvas = document.createElement('canvas');
    canvas.id = 'scene';
    document.body.append(canvas);
    const p = await shop(false);
    p.game.openPause();
    expect(canvas.hasAttribute('inert')).toBe(false);
    await take(p);
    expect(p.root.inert).toBe(true);
    // Nor a tap that falls through to the scene.
    expect(canvas.hasAttribute('inert')).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(p.menu.screens.current).toBe('pause');
  });

  it('a game opened from the menu while the site is asked is not reloaded', async () => {
    const p = open();
    p.menu.updateReady();
    let answer: (v: boolean) => void = () => undefined;
    p.updateReachable.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    await take(p);
    p.click('nav.w-menu [data-action="open-shop"]');
    expect(p.game.state).not.toBeNull();
    answer(true);
    await settle();
    expect(p.applyUpdate).not.toHaveBeenCalled();
  });

  it.each(['pause', 'settings'] as const)('comes in on %s while it is open', async (screen) => {
    const p = open();
    p.game.startGame(createNewGame('Quán Thử', 'normal', 7));
    p.game.openPause();
    if (screen === 'settings') p.menu.openSettings();
    expect(line(p).hidden).toBe(true);
    p.menu.updateReady();
    expect(line(p).hidden).toBe(false);
  });

  /** Icon of the line and of its button, the words of the button, and whether it looks as an error. */
  const look = (p: Page): unknown[] => [...[...line(p).querySelectorAll('.icon, svg')].map((i) => i.getAttribute('data-icon') ?? i.outerHTML), line(p).querySelector('button')!.textContent, line(p).classList.contains('is-failed')];

  it.each(['pause', 'settings'] as const)('on %s says why it did not reload, a failed save as an error, and can be pressed again', async (screen) => {
    const p = await shop(false);
    p.game.openPause();
    if (screen === 'settings') p.menu.openSettings();
    const calm = look(p);
    expect(calm.slice(-2)).toEqual([vt('screens.update.take'), false]);
    const setItem = p.storage.setItem;
    p.storage.setItem = full;
    await take(p);
    expect(line(p).textContent).toContain('bộ nhớ trình duyệt đầy');
    const failed = look(p);
    expect(failed.slice(-2)).toEqual([vt('screens.update.retry'), true]);
    expect(failed[0]).not.toBe(calm[0]);
    // Opened again it starts anew.
    p.menu.screens.show(screen);
    expect(look(p)).toEqual(calm);
    p.storage.setItem = setItem;
    p.updateReachable.mockResolvedValueOnce(false);
    await take(p);
    expect(line(p).textContent).toBe(`${vt('screens.update.late')}${vt('screens.update.take')}`);
    expect(look(p)).toEqual(calm);
    expect(p.applyUpdate).not.toHaveBeenCalled();
    await take(p);
    expect(p.applyUpdate).toHaveBeenCalledOnce();
  });

  it('a player who goes on with the day while the site is asked is not pulled out of it', async () => {
    const p = await shop(false);
    p.game.openPause();
    let answer: (v: boolean) => void = () => undefined;
    p.updateReachable.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    await take(p);
    p.menu.screens.show(null);
    answer(true);
    await settle();
    expect(p.applyUpdate).not.toHaveBeenCalled();
    p.game.openPause();
    expect(line(p).querySelector('button')!.disabled).toBe(false);
    await take(p);
    expect(p.applyUpdate).toHaveBeenCalledOnce();
  });
});

describe('what comes along over the reload', () => {
  it('a #save= link of a newer build goes back on the address and asks for that build', async () => {
    vi.useRealTimers();
    const p = open();
    const payload = await encodeTransfer(JSON.stringify({ version: SAVE_VERSION + 1, savedAt: 1, state: {} }));
    p.game.openTransfer(payload);
    await vi.waitFor(() => expect(p.onNewerSave).toHaveBeenCalledOnce());
    expect(p.keepTransfer).toHaveBeenCalledExactlyOnceWith(payload);
    expect(p.root.textContent).toContain(vt('screens.import.newer'));
    expect(p.applyUpdate).not.toHaveBeenCalled();
  });

  it('a link still waiting for a slot', async () => {
    vi.useRealTimers();
    const p = open();
    const payload = await encodeTransfer(JSON.stringify({ version: SAVE_VERSION, savedAt: 1, state: createNewGame('Quán Link', 'normal', 7) }));
    p.game.openTransfer(payload);
    await vi.waitFor(() => expect(p.find('[data-group="link"] [data-import-slot="1"]')).not.toBeNull());
    p.menu.updateReady();
    p.menu.screens.show('menu');
    p.click('nav.w-menu [data-menu-line="update"] button');
    await vi.waitFor(() => expect(p.applyUpdate).toHaveBeenCalledOnce());
    expect(p.keepTransfer).toHaveBeenCalledExactlyOnceWith(payload);
    expect(p.keepTransfer.mock.invocationCallOrder[0]!).toBeLessThan(p.applyUpdate.mock.invocationCallOrder[0]!);
  });

  const type = (p: Page, form: string, text: string): void => {
    const input = p.root.querySelector<HTMLInputElement>(`${form} input[type="text"]`)!;
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const typed = (p: Page): string => p.root.querySelector<HTMLInputElement>('input[name="menu-shop-name"]')!.value;

  it('the shop name typed on the menu: for a newer build, a retry of the page and a lost scene; read once', async () => {
    const roads: ((p: Page) => Promise<void> | void)[] = [
      async (p) => {
        p.menu.updateReady();
        p.click('nav.w-menu [data-menu-line="update"] button');
        await settle();
        expect(p.applyUpdate).toHaveBeenCalledOnce();
      },
      // Cài đặt over the menu: the name is on the screen under it.
      async (p) => {
        p.menu.updateReady();
        p.menu.openSettings();
        line(p).querySelector('button')!.click();
        await settle();
        expect(p.applyUpdate).toHaveBeenCalledOnce();
      },
      (p) => p.menu.keepDraft(),
      (p) => {
        p.menu.sceneLost();
        p.click('.w-lost button');
        expect(p.reload).toHaveBeenCalledOnce();
      },
    ];
    for (const leave of roads) {
      const a = open();
      type(a, '.w-menu', 'Quán Mây Trắng');
      await leave(a);
      a.close();
      const b = open();
      expect(typed(b)).toBe('Quán Mây Trắng');
      expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
      b.close();
      expect(typed(open())).toBe(vt('screens.newGame.defaultName'));
    }
  });

  it('the name typed on Ván mới, also with a save', () => {
    const storage = createMemoryStorage();
    saveGame(createNewGame('Quán Cũ', 'normal', 7), '1', storage);
    const a = open(storage);
    a.menu.screens.show('newGame');
    a.game.nameNewGame('Quán Hai');
    a.menu.keepDraft();
    a.close();
    expect(open(storage).game.newGameName()).toBe('Quán Hai');
  });

  it('a name nobody typed is not kept', () => {
    open().menu.keepDraft();
    expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
  });
});
