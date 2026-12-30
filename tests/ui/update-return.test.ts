// @vitest-environment jsdom
// #265: the way back after "Tải lại" for a new build: the same save, without the menu.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatMessage } from '../../src/i18n/format';
import { SAVE_VERSION, saveKey, type SaveSlot } from '../../src/save/save';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { step } from '../../src/sim';
import { createNewGame as createGameState } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { initialComponents } from '../../src/ui/core/loadProgress';
import { SceneGate } from '../../src/ui/core/sceneGate';
import { mountGame } from '../../src/ui/screens/game';
import { createMenuShell } from '../../src/ui/screens/menuShell';

const vt = (key: Parameters<typeof formatMessage>[1]): string => formatMessage('vi', key);

let dispose: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});
afterEach(() => {
  for (const fn of dispose.splice(0)) fn();
  dispose = [];
  document.body.replaceChildren();
  vi.useRealTimers();
});

/** One load of the page. `scene` starts ready unless given. */
function load(storage: StorageLike, extra: { returnTo?: SaveSlot | null; scene?: SceneGate; transfer?: string; attach?: boolean } = {}) {
  const root = document.createElement('div');
  document.body.append(root);
  const { attach = true, ...rest } = extra;
  const applyUpdate = vi.fn();
  const onLeaveForUpdate = vi.fn();
  const options = { root, storage, settings: { ...DEFAULT_SETTINGS }, seed: () => 7, applyUpdate, onLeaveForUpdate, ...rest };
  const menu = createMenuShell(options);
  const seen: (string | null)[] = [menu.screens.current];
  menu.screens.onChange((name) => seen.push(name));
  const game = mountGame(menu, options);
  if (attach) menu.attachGame(game);
  const close = (): void => {
    menu.dispose();
    root.remove();
  };
  dispose.push(close);
  return { root, menu, game, applyUpdate, onLeaveForUpdate, seen, close };
}
type Page = ReturnType<typeof load>;

function flush(p: Page): void {
  const state = p.game.state!;
  p.game.handleEvents(state.events);
  state.events = [];
  p.game.update();
}
function playToReport(p: Page): void {
  expect(p.game.dispatch({ type: 'start_day' })).toBe(true);
  for (let i = 0; p.game.state!.phase !== 'report'; i++) {
    if (i > 3000) throw new Error('the day does not end');
    step(p.game.state!, 1);
    flush(p);
  }
}
const click = (p: Page, sel: string): void => p.root.querySelector<HTMLButtonElement>(sel)!.click();
/** What the player has; without the line's own id and the page's own clock. */
function shop(state: GameState): unknown {
  const { branchId: _b, speed: _s, paused: _p, events: _e, tickAccumulator: _t, ...rest } = JSON.parse(JSON.stringify(state)) as GameState;
  return rest;
}

const CUSTOM = { startMoney: 7_000_000, customerMult: 1.25 };
const games: [string, () => GameState, number][] = [
  ['a normal game', () => createGameState('Quán Thử', 'normal', 7), 1],
  ['Chơi tự do', () => createGameState('Quán Thử', 'normal', 7, { sandbox: true }), 1],
  ['a custom game', () => createGameState('Quán Thử', 'normal', 7, { custom: CUSTOM }), 1],
  ['day 7, over the week summary', () => createGameState('Quán Thử', 'easy', 7), 7],
];

describe('Tải lại for a new build (#265)', () => {
  it.each(games)('%s: opens again as it was, without the menu', async (_name, create, days) => {
    const storage = createMemoryStorage();
    const a = load(storage);
    a.game.startGame(create());
    a.game.state!.money += 40_000_000;
    a.game.dispatch({ type: 'hire_staff', candidateId: a.game.state!.candidates[0]!.id, role: 'barista' });
    a.menu.updateReady();
    for (let day = 1; day <= days; day++) {
      playToReport(a);
      if (day === 7) {
        click(a, '.rpt-layer [data-action="week-end"]');
        click(a, '[data-action="next-week"]');
      } else click(a, '.rpt-layer [data-action="next-day"]');
      flush(a);
    }
    await vi.advanceTimersByTimeAsync(0);
    const before = shop(a.game.state!);
    expect(a.game.state!.day).toBe(days + 1);
    expect(a.game.state!.staff).toHaveLength(1);
    click(a, '.toast [data-action="update"]');
    expect(a.applyUpdate).toHaveBeenCalledOnce();
    expect(a.onLeaveForUpdate).toHaveBeenCalledOnce();
    expect(a.onLeaveForUpdate.mock.invocationCallOrder[0]!).toBeLessThan(a.applyUpdate.mock.invocationCallOrder[0]!);
    const slot = a.onLeaveForUpdate.mock.calls[0]![0] as SaveSlot;
    expect(storage.getItem(saveKey(slot))).not.toBeNull();
    a.close();

    const b = load(storage, { returnTo: slot });
    await Promise.resolve();
    expect(b.seen).not.toContain('menu');
    expect(b.menu.screens.current).toBeNull();
    expect(b.game.state!.phase).toBe('preparation');
    expect(shop(b.game.state!)).toEqual(before);
  });

  /** A save made by a running game, and its slot. */
  async function saved(): Promise<{ storage: StorageLike; slot: SaveSlot }> {
    const storage = createMemoryStorage();
    const a = load(storage);
    a.game.startGame(createGameState('Quán Thử', 'normal', 7));
    a.menu.updateReady();
    playToReport(a);
    click(a, '.rpt-layer [data-action="next-day"]');
    flush(a);
    await vi.advanceTimersByTimeAsync(0);
    click(a, '.toast [data-action="update"]');
    const slot = a.onLeaveForUpdate.mock.calls[0]![0] as SaveSlot;
    a.close();
    return { storage, slot };
  }
  const loading = (): SceneGate => new SceneGate({ status: 'loading', progress: 0, slow: false, components: initialComponents() });
  const finish = (scene: SceneGate): void => scene.set({ components: scene.state.components.map((c) => ({ ...c, status: 'done' as const })) });

  it('waits for the game part and the scene, over no menu; whichever comes last', async () => {
    const { storage, slot } = await saved();
    const scene = loading();
    const b = load(storage, { returnTo: slot, scene, attach: false });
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
    const b = load(storage, { returnTo: slot, scene });
    scene.set(change);
    expect(b.menu.screens.current).toBe('menu');
    finish(scene);
    await Promise.resolve();
    expect(b.game.state).toBeNull();
    click(b, 'nav.w-menu .btn-primary');
    expect(b.game.state!.day).toBe(2);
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
    const b = load(storage, { returnTo: returnTo(storage, slot) });
    await Promise.resolve();
    expect(b.menu.screens.current).toBe('menu');
    expect(b.game.state).toBeNull();
  });

  it('a save link that came along waits for the Main Menu, and the shop says so', async () => {
    const { storage, slot } = await saved();
    const b = load(storage, { returnTo: slot, transfer: 'xyz' });
    await Promise.resolve();
    expect(b.menu.screens.current).toBeNull();
    expect(b.game.state!.day).toBe(2);
    expect(b.root.querySelector('.toasts')!.textContent).toContain(vt('loadGame.link.waiting'));
    b.game.showMenu();
    await Promise.resolve();
    expect(b.menu.screens.current).toBe('load');
  });

  it('from the Main Menu, or with a bankrupt game, there is nothing to go back to', async () => {
    const a = load(createMemoryStorage());
    a.menu.updateReady();
    click(a, '[data-menu-line="update"] button');
    expect(a.applyUpdate).toHaveBeenCalledOnce();
    a.game.startGame(createGameState('Quán Thử', 'normal', 7));
    playToReport(a);
    click(a, '.rpt-layer [data-action="next-day"]');
    flush(a);
    await vi.advanceTimersByTimeAsync(0);
    a.game.state!.bankrupt = true;
    click(a, '.toast [data-action="update"]');
    expect(a.applyUpdate).toHaveBeenCalledTimes(2);
    expect(a.onLeaveForUpdate).not.toHaveBeenCalled();
  });
});
