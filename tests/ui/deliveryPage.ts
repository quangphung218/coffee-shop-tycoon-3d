import { vi } from 'vitest';
import type { SaveSlot } from '../../src/save/save';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { step } from '../../src/sim';
import type { GameState } from '../../src/sim/types';
import type { SceneGate } from '../../src/ui/core/sceneGate';
import { CARD_GUARD_MS } from '../../src/ui/screens/delivery';
import { mountGame } from '../../src/ui/screens/game';
import { createMenuShell, type Morning, type ShellOptions } from '../../src/ui/screens/menuShell';

/** One load of the page in jsdom, for the tests of a newer build that waits (#265). Needs fake timers. */
export function openPage(storage: StorageLike = createMemoryStorage(), extra: { returnTo?: SaveSlot | null; returnMorning?: Morning | null; returnPaused?: boolean; scene?: SceneGate; transfer?: string; onGameStart?: ShellOptions['onGameStart']; attach?: boolean } = {}) {
  const root = document.createElement('div');
  document.body.append(root);
  const { attach = true, ...rest } = extra;
  const mocks = {
    applyUpdate: vi.fn(),
    onLeaveForUpdate: vi.fn(),
    reload: vi.fn(),
    onNewerSave: vi.fn(),
    keepTransfer: vi.fn(),
    onNight: vi.fn(),
    onMorning: vi.fn(),
    updateNotes: vi.fn((): Promise<unknown> => Promise.resolve(undefined)),
    updateKept: vi.fn((): Promise<boolean | undefined> => Promise.resolve(true)),
    updateReachable: vi.fn((): Promise<boolean> => Promise.resolve(true)),
  };
  const options = { root, storage, settings: { ...DEFAULT_SETTINGS }, seed: () => 7, ...mocks, ...rest };
  const menu = createMenuShell(options);
  const seen: (string | null)[] = [menu.screens.current];
  menu.screens.onChange((name) => seen.push(name));
  const game = mountGame(menu, options);
  if (attach) menu.attachGame(game);

  const find = (sel: string): HTMLElement | null => root.querySelector<HTMLElement>(sel);
  const card = (): HTMLElement | null => {
    const el = find('.w-delivery')!;
    return el.hidden || el.closest<HTMLElement>('.ui-screen')!.hidden ? null : el;
  };
  /** The next frame: the UI, then the events of the last command. */
  const frame = (): void => {
    const state = game.state!;
    game.update();
    game.handleEvents(state.events);
    state.events = [];
  };
  return {
    root,
    storage,
    menu,
    game,
    seen,
    ...mocks,
    find,
    card,
    frame,
    click: (sel: string): void => find(sel)!.click(),
    /** What the card says, without its buttons. */
    says: (): string[] => [...(card()?.querySelectorAll<HTMLElement>('h2, li, .delivery-line') ?? [])].filter((el) => !el.closest('[hidden]') && el.textContent !== '').map((el) => el.textContent!),
    /** Texts of the buttons of the card. */
    buttons: (): string[] => [...(card()?.querySelectorAll<HTMLButtonElement>('button:not([hidden])') ?? [])].map((b) => b.textContent!),
    press: async (action: 'update' | 'update-later'): Promise<void> => {
      card()!.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!.click();
      await vi.advanceTimersByTimeAsync(0);
    },
    /** Plays the day to its report; `each` runs after every minute. */
    toReport(each: () => void = () => undefined): void {
      if (game.state!.phase === 'preparation') game.dispatch({ type: 'start_day' });
      for (let i = 0; game.state!.phase !== 'report'; i++) {
        if (i > 3000) throw new Error('the day does not end');
        step(game.state!, 1);
        frame();
        each();
      }
    },
    /** "Sang ngày mới", or on day 7 the button of the week summary; the card is up and takes presses after it. */
    async endDay(): Promise<void> {
      const week = find('.rpt-layer [data-action="week-end"]');
      if (week) {
        week.click();
        find('[data-action="next-week"]')!.click();
      } else find('.rpt-layer [data-action="next-day"]')!.click();
      if (game.state!.phase === 'preparation') frame();
      await vi.advanceTimersByTimeAsync(CARD_GUARD_MS);
    },
    close(): void {
      menu.dispose();
      root.remove();
    },
  };
}
export type Page = ReturnType<typeof openPage>;

/** What the player has; without the ids of the line and the run, and the page's own clock. */
export function shopOf(state: GameState): unknown {
  const { branchId: _b, runId: _r, speed: _s, paused: _p, events: _e, tickAccumulator: _t, ...rest } = JSON.parse(JSON.stringify(state)) as GameState;
  return rest;
}
