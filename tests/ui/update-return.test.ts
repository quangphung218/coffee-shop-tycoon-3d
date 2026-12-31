// @vitest-environment jsdom
// #265: the way back after "Nhận hàng": the same save, without the menu, on the next day.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatMessage } from '../../src/i18n/format';
import { SAVE_VERSION, saveKey, type SaveSlot } from '../../src/save/save';
import type { StorageLike } from '../../src/save/storage';
import { encodeTransfer } from '../../src/save/transfer';
import { createNewGame as createGameState } from '../../src/sim/state';
import { CHALLENGE_FIRST_WEEK } from '../../src/sim/data/challenges';
import type { GameState } from '../../src/sim/types';
import { initialComponents } from '../../src/ui/core/loadProgress';
import { createOpening, watchSkip } from '../../src/ui/core/opening';
import { SceneGate } from '../../src/ui/core/sceneGate';
import { registerPrepPanels } from '../../src/ui/panels';
import { openPage, shopOf, type Page } from './deliveryPage';

const vt = (key: Parameters<typeof formatMessage>[1]): string => formatMessage('vi', key);

let pages: Page[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});
afterEach(() => {
  for (const p of pages.splice(0)) p.close();
  pages = [];
  document.body.replaceChildren();
  sessionStorage.clear();
  vi.useRealTimers();
});
/** One load of the page. `scene` starts ready unless given. */
function load(...args: Parameters<typeof openPage>): Page {
  const p = openPage(...args);
  pages.push(p);
  return p;
}

const WEEK_BEFORE_CHALLENGE = (CHALLENGE_FIRST_WEEK - 1) * 7;
const CUSTOM = { startMoney: 7_000_000, customerMult: 1.25 };
const games: [string, () => GameState, number][] = [
  ['a normal game', () => createGameState('Quán Thử', 'normal', 7), 1],
  ['Chơi tự do', () => createGameState('Quán Thử', 'normal', 7, { sandbox: true }), 1],
  ['a custom game', () => createGameState('Quán Thử', 'normal', 7, { custom: CUSTOM }), 1],
  ['day 7, over the week summary', () => createGameState('Quán Thử', 'easy', 7), 7],
  ['the week summary before the first challenge', () => createGameState('Quán Thử', 'easy', 7), WEEK_BEFORE_CHALLENGE],
];
/** The shop at the end of its `days`-th day: rich, with a barista. */
async function played(create: () => GameState, days: number, update: boolean): Promise<Page> {
  const p = load();
  p.game.startGame(create());
  p.game.state!.money += 40_000_000;
  p.game.dispatch({ type: 'hire_staff', candidateId: p.game.state!.candidates[0]!.id, role: 'barista' });
  for (let day = 1; day <= days; day++) {
    if (update && day === days) p.menu.updateReady();
    p.toReport();
    await p.endDay();
  }
  return p;
}

describe('Nhận hàng, then the page of the new build (#265)', () => {
  it.each(games)('%s: the next day is the one "Sang ngày mới" gives with no newer build, without the menu', async (_name, create, days) => {
    const plain = await played(create, days, false);
    const before = shopOf(plain.game.state!);
    expect(plain.game.state).toMatchObject({ day: days + 1, phase: 'preparation' });
    expect(plain.game.state!.staff).toHaveLength(1);
    const toasts = plain.root.querySelector('.toasts')!.textContent;

    const a = await played(create, days, true);
    expect(a.game.state!.day).toBe(days);
    await a.press('update');
    expect(a.applyUpdate).toHaveBeenCalledOnce();
    const [slot, morning] = a.onLeaveForUpdate.mock.calls[0]! as [SaveSlot, object];
    expect(morning).toEqual({});
    a.close();

    const b = load(a.storage, { returnTo: slot, returnMorning: morning });
    await Promise.resolve();
    b.frame();
    expect(b.seen).not.toContain('menu');
    expect(b.seen).not.toContain('weekEnd');
    expect(b.menu.screens.current).toBeNull();
    expect(b.find('.rpt-layer')!.hidden).toBe(true);
    // Enter opens the shop, as after "Để mai".
    expect(document.activeElement?.getAttribute('data-action')).toBe('open');
    expect(shopOf(b.game.state!)).toEqual(before);
    // The challenge of the new week is told as well.
    if (days === WEEK_BEFORE_CHALLENGE) expect(toasts).not.toBe('');
    if (days >= 7) expect(b.root.querySelector('.toasts')!.textContent).toBe(toasts);
  });

  it.each(['pause', 'settings'] as const)('taken on %s, the new page opens Tạm dừng over the same minute; Tiếp tục goes on', async (screen) => {
    const a = load();
    a.game.startGame(createGameState('Quán Thử', 'normal', 7));
    a.game.dispatch({ type: 'start_day' });
    a.game.state!.minute = 700;
    a.menu.updateReady();
    a.game.openPause();
    if (screen === 'settings') a.menu.openSettings();
    a.root.querySelector<HTMLElement>('.ui-screen:not([hidden]) [data-menu-line="update"] button')!.click();
    await vi.advanceTimersByTimeAsync(0);
    const [slot, morning] = a.onLeaveForUpdate.mock.calls[0]! as [SaveSlot, null];
    expect(morning).toBeNull();
    a.close();

    const b = load(a.storage, { returnTo: slot, returnMorning: null, returnPaused: true });
    await Promise.resolve();
    expect(b.menu.screens.current).toBe('pause');
    expect(b.game.state).toMatchObject({ minute: 700, phase: 'opening', paused: true });
    expect(document.activeElement?.closest('.w-pause')).not.toBeNull();
    b.click('.w-pause .btn-primary');
    expect(b.menu.screens.current).toBeNull();
    expect(b.game.state!.paused).toBe(false);
  });

  it('taken in Tạm dừng over the day report, the new page has the report under Tạm dừng, of the same day', async () => {
    const a = load();
    a.game.startGame(createGameState('Quán Thử', 'normal', 7));
    a.toReport();
    expect(a.game.state!.phase).toBe('report');
    a.menu.updateReady();
    a.game.openPause();
    a.root.querySelector<HTMLElement>('.ui-screen:not([hidden]) [data-menu-line="update"] button')!.click();
    await vi.advanceTimersByTimeAsync(0);
    const [slot] = a.onLeaveForUpdate.mock.calls[0]! as [SaveSlot, null];
    a.close();
    const b = load(a.storage, { returnTo: slot, returnMorning: null, returnPaused: true });
    await Promise.resolve();
    expect(b.menu.screens.current).toBe('pause');
    b.click('.w-pause .btn-primary');
    expect(b.find('.rpt-layer')!.hidden).toBe(false);
    expect(b.game.state).toMatchObject({ day: 1, phase: 'report' });
  });

  /** A save left by "Nhận hàng" at the end of day 1, and its slot. */
  async function saved(): Promise<{ storage: StorageLike; slot: SaveSlot }> {
    const a = await played(() => createGameState('Quán Thử', 'normal', 7), 1, true);
    await a.press('update');
    const slot = a.onLeaveForUpdate.mock.calls[0]![0] as SaveSlot;
    a.close();
    return { storage: a.storage, slot };
  }
  const NEXT = { returnMorning: {} };

  it.each([false, true])('a panel asked for in the report is open in the morning, also with the camera on its way in (less motion: %s)', async (still) => {
    registerPrepPanels();
    const { storage, slot } = await saved();
    let html!: HTMLElement;
    const opening = createOpening({ html: (html = document.createElement('html')), show: () => undefined, settled: () => true, still: () => still, fade: () => undefined, ring: () => true, arrived: () => undefined });
    opening.street();
    const off = watchSkip(window, opening);
    const b = load(storage, { returnTo: slot, returnMorning: { panel: 'staff' }, onGameStart: (_s, loaded) => void opening.enter(loaded) });
    await Promise.resolve();
    expect(b.game.state!.day).toBe(2);
    expect(opening.moving).toBe(!still);
    expect(html.classList.contains('is-opening')).toBe(!still);
    expect(b.find('#ui > .panel, .panel')!.hidden).toBe(false);
    expect(b.find('.dock [data-panel="staff"]')!.getAttribute('aria-pressed') ?? b.find('.dock [data-panel="staff"]')!.getAttribute('aria-expanded')).toBe('true');
    off();
  });

  const loading = (): SceneGate => new SceneGate({ status: 'loading', progress: 0, slow: false, components: initialComponents() });
  const finish = (scene: SceneGate): void => scene.set({ components: scene.state.components.map((c) => ({ ...c, status: 'done' as const })) });

  it('waits for the game part and the scene, over no menu; whichever comes last', async () => {
    const { storage, slot } = await saved();
    const scene = loading();
    const b = load(storage, { returnTo: slot, ...NEXT, scene, attach: false });
    expect(b.menu.screens.current).toBeNull();
    expect(b.root.querySelector<HTMLElement>('nav.w-menu')!.closest('[hidden]')).not.toBeNull();
    finish(scene);
    await Promise.resolve();
    expect(b.game.state).toBeNull();
    b.menu.attachGame(b.game);
    await Promise.resolve();
    expect(b.game.state!.day).toBe(2);
    // Once: a later change of the scene does not open it again.
    b.game.showMenu();
    scene.set({ slow: false });
    await Promise.resolve();
    expect(b.game.state).toBeNull();
  });

  it.each([
    ['fails', { components: initialComponents().map((c) => (c.id === 'world' ? { ...c, status: 'error' as const } : c)) }],
    ['is slow', { slow: true }],
  ])('a scene that %s shows the menu, with Tiếp tục for the same save', async (_name, change) => {
    const { storage, slot } = await saved();
    const scene = loading();
    const b = load(storage, { returnTo: slot, ...NEXT, scene });
    scene.set(change);
    expect(b.menu.screens.current).toBe('menu');
    finish(scene);
    await Promise.resolve();
    expect(b.game.state).toBeNull();
    b.click('nav.w-menu .btn-primary');
    // As for any save of a day that is over: its report.
    expect(b.game.state).toMatchObject({ day: 1, phase: 'report' });
  });

  it.each([
    ['no mark', (_s: StorageLike, _slot: SaveSlot) => null],
    ['a mark of a save that is gone', () => 'line:nothing' as SaveSlot],
    [
      'a mark of a save that is broken',
      (s: StorageLike, slot: SaveSlot) => {
        s.setItem(saveKey(slot), '{');
        return slot;
      },
    ],
    [
      'a mark of a save of a newer build',
      (s: StorageLike, slot: SaveSlot) => {
        s.setItem(saveKey(slot), JSON.stringify({ ...JSON.parse(s.getItem(saveKey(slot))!), version: SAVE_VERSION + 1 }));
        return slot;
      },
    ],
  ])('%s: the menu opens as usual', async (_name, returnTo) => {
    const { storage, slot } = await saved();
    const b = load(storage, { returnTo: returnTo(storage, slot), ...NEXT });
    await Promise.resolve();
    expect(b.menu.screens.current).toBe('menu');
    expect(b.game.state).toBeNull();
  });

  it('a save link that came along waits for the Main Menu, and the shop says so', async () => {
    const { storage, slot } = await saved();
    const b = load(storage, { returnTo: slot, ...NEXT, transfer: 'xyz' });
    await Promise.resolve();
    expect(b.menu.screens.current).toBeNull();
    expect(b.game.state!.day).toBe(2);
    expect(b.root.querySelector('.toasts')!.textContent).toContain(vt('loadGame.link.waiting'));
    b.game.showMenu();
    await Promise.resolve();
    expect(b.menu.screens.current).toBe('load');
  });

  it('a save link pasted while the scene is still loading waits too: nothing opens over the way back', async () => {
    const { storage, slot } = await saved();
    const link = await encodeTransfer(JSON.stringify({ version: SAVE_VERSION, savedAt: 1, state: createGameState('Quán Link', 'normal', 7) }));
    const scene = loading();
    const b = load(storage, { returnTo: slot, ...NEXT, scene });
    location.hash = `#save=${link}`;
    window.dispatchEvent(new Event('hashchange'));
    await Promise.resolve();
    expect(b.menu.screens.current).toBeNull();
    // Not yet: it would be under the picture, and gone by the time the shop is up.
    expect(b.root.querySelector('.toasts')!.textContent).not.toContain(vt('loadGame.link.waiting'));
    finish(scene);
    await Promise.resolve();
    expect(b.game.state!.day).toBe(2);
    expect(b.root.querySelector('.toasts')!.textContent).toContain(vt('loadGame.link.waiting'));
    history.replaceState(null, '', location.pathname);
  });

  it('from the Main Menu there is nothing to go back to', async () => {
    const a = load();
    a.menu.updateReady();
    a.click('nav.w-menu [data-menu-line="update"] button');
    await vi.advanceTimersByTimeAsync(0);
    expect(a.applyUpdate).toHaveBeenCalledOnce();
    expect(a.onLeaveForUpdate).not.toHaveBeenCalled();
  });
});
