// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatMessage } from '../../src/i18n/format';
import type { MessageKey } from '../../src/i18n/vi';
import { SAVE_VERSION, listSlots } from '../../src/save/save';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { createMemoryStorage, defaultStorage, isPersistentStorage, type StorageLike } from '../../src/save/storage';
import { encodeTransfer } from '../../src/save/transfer';
import { step } from '../../src/sim';
import { createNewGame } from '../../src/sim/state';
import { ASK_MS, CHECK_EVERY_MS, createAppUpdate, TAKE_OVER_MS, workerContainer, type AppUpdate } from '../../src/ui/core/appUpdate';
import { setLocale } from '../../src/ui/core/i18n';
import { ONE_LINE_MEDIA } from '../../src/ui/core/toast';
import { mountGame, UPDATE_TOAST_MS } from '../../src/ui/screens/game';
import { createMenuShell } from '../../src/ui/screens/menuShell';

// #193: the page's side of the Service Worker, and the "Có bản mới" notice.

const vt = (key: MessageKey, params?: Record<string, number | string>): string => formatMessage('vi', key, params);

/** Delivers at once, so the tests need no real macrotask. */
class FakeChannel {
  port1 = { onmessage: null as ((e: { data: unknown }) => void) | null, close: vi.fn() };
  port2 = { postMessage: (data: unknown) => this.port1.onmessage?.({ data }) };
}
class FakeWorker extends EventTarget {
  state = 'installing';
  /** Its answer to "does this page run your build?"; undefined: it never answers, as the kill switch. */
  runs: boolean | undefined = false;
  /** Its answer to NOTES; undefined: an older worker. */
  notes: unknown;
  postMessage = vi.fn((data: { type: string }, ports?: { postMessage(d: unknown): void }[]) => {
    if (data.type === 'RUNS' && this.runs !== undefined) ports![0]!.postMessage(this.runs);
    if (data.type === 'NOTES' && this.notes !== undefined) ports![0]!.postMessage(this.notes);
  });
  /** What the page told it: what build it runs (CLEAN), and the rest; questions aside. */
  heard = () => this.postMessage.mock.calls.map(([data]) => data).filter((d) => d.type === 'CLEAN');
  told = () => this.postMessage.mock.calls.map(([data]) => data).filter((d) => d.type !== 'RUNS' && d.type !== 'CLEAN');
  become(state: string): void {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}
class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  active: FakeWorker | null = null;
  update = vi.fn(() => Promise.resolve());
  unregister = vi.fn(() => Promise.resolve(true));
  /** A new sw.js was found and is being installed. */
  found(): FakeWorker {
    this.installing = new FakeWorker();
    this.dispatchEvent(new Event('updatefound'));
    return this.installing;
  }
  /** …and has installed: it waits. */
  installed(w: FakeWorker): void {
    this.installing = null;
    this.waiting = w;
    w.become('installed');
  }
}
class FakeContainer extends EventTarget {
  controller: FakeWorker | null = null;
  constructor(readonly registration: FakeRegistration | undefined) {
    super();
  }
  register = vi.fn(async (_url: string) => this.registration);
  getRegistration = vi.fn(async () => this.registration);
  take(w: FakeWorker): void {
    this.controller = w;
    this.dispatchEvent(new Event('controllerchange'));
  }
}

function page(container: FakeContainer | undefined, ran: () => boolean = () => true) {
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const reload = vi.fn();
  const onReady = vi.fn();
  const update: AppUpdate = createAppUpdate({ container: container as unknown as ServiceWorkerContainer | undefined, doc, entry: 'https://x/assets/index-1.js', ran, reload, onReady });
  return { doc, reload, onReady, update };
}
/** A page whose build a worker already serves. */
function returning(ran?: () => boolean) {
  const reg = new FakeRegistration();
  reg.active = new FakeWorker();
  const container = new FakeContainer(reg);
  container.controller = reg.active;
  return { reg, container, ...page(container, ran) };
}

const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('MessageChannel', FakeChannel);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('createAppUpdate', () => {
  it('the first install is no update: no notice, no reload', async () => {
    const reg = new FakeRegistration();
    const container = new FakeContainer(reg);
    const p = page(container);
    const first = new FakeWorker();
    reg.installing = first;
    await p.update.start();
    reg.installed(first);
    reg.waiting = null;
    reg.active = first;
    container.take(first);
    await flush();
    expect(container.register).toHaveBeenCalledExactlyOnceWith('./sw.js');
    expect(p.onReady).not.toHaveBeenCalled();
    expect(p.reload).not.toHaveBeenCalled();
    // The next one is.
    reg.installed(reg.found());
    await flush();
    expect(p.onReady).toHaveBeenCalledOnce();
  });

  it('tells of a build that already waits and of one that comes in while the page is open, and reloads for neither', async () => {
    const waits = returning();
    waits.reg.waiting = new FakeWorker();
    await waits.update.start();
    await flush();
    expect(waits.onReady).toHaveBeenCalledOnce();
    const later = returning();
    await later.update.start();
    expect(later.onReady).not.toHaveBeenCalled();
    later.reg.installed(later.reg.found());
    await flush();
    expect(later.onReady).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(TAKE_OVER_MS * 10);
    expect(waits.reload).not.toHaveBeenCalled();
    expect(later.reload).not.toHaveBeenCalled();
  });

  it('says nothing of a build whose install failed, as when the network drops', async () => {
    const { reg, update, onReady } = returning();
    await update.start();
    const w = reg.found();
    reg.installing = null;
    w.become('redundant');
    await flush();
    expect(onReady).not.toHaveBeenCalled();
  });

  it('apply() lets the waiting build take over and reloads once it has', async () => {
    const { reg, container, update, reload } = returning();
    const next = (reg.waiting = new FakeWorker());
    await update.start();
    update.apply();
    expect(next.told()).toEqual([{ type: 'SKIP_WAITING' }]);
    expect(reload).not.toHaveBeenCalled();
    container.take(next);
    vi.advanceTimersByTime(TAKE_OVER_MS);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('apply() reloads anyway when the new build does not take over in time', async () => {
    const { reg, update, reload } = returning();
    reg.waiting = new FakeWorker();
    await update.start();
    update.apply();
    vi.advanceTimersByTime(TAKE_OVER_MS);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('a build another tab let in: this tab is told, not reloaded; apply() then reloads at once', async () => {
    const { container, update, reload, onReady } = returning();
    await update.start();
    container.take(new FakeWorker());
    await vi.advanceTimersByTimeAsync(TAKE_OVER_MS * 10);
    expect(onReady).toHaveBeenCalledOnce();
    expect(reload).not.toHaveBeenCalled();
    update.apply();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('tells the active worker which build it runs and whether its scene came up, so older caches can go', async () => {
    for (const ran of [true, false]) {
      const { reg, update } = returning(() => ran);
      await update.start();
      expect(reg.active!.heard()).toEqual([{ type: 'CLEAN', entry: 'https://x/assets/index-1.js', ran, waits: false }]);
    }
  });

  it('tells every other worker too: any of them may open the next page (#235)', async () => {
    // `waits`: a worker of Firefox cannot tell that it is the waiting one.
    const said = (waits: boolean) => [{ type: 'CLEAN', entry: 'https://x/assets/index-1.js', ran: true, waits }];
    const p = returning();
    const waits = (p.reg.waiting = new FakeWorker());
    await p.update.start();
    const comes = p.reg.found();
    p.reg.installed(comes);
    const taken = new FakeWorker();
    p.container.take(taken);
    await flush();
    for (const w of [waits, comes]) expect(w.heard()).toEqual(said(true));
    expect(taken.heard()).toEqual(said(false));
    // The first worker of this page: "Thử lại" may have left the cache of an older build.
    const reg = new FakeRegistration();
    const first = new FakeWorker();
    const container = new FakeContainer(reg);
    await page(container).update.start();
    container.take(first);
    expect(first.heard()).toEqual(said(false));
  });

  it('tells them again when the scene comes up after "Thử lại", and registers once', async () => {
    let ran = false;
    const p = returning(() => ran);
    p.reg.waiting = new FakeWorker();
    await p.update.start();
    await flush();
    ran = true;
    await p.update.start();
    for (const w of [p.reg.active!, p.reg.waiting]) expect(w.heard().map((d) => (d as { ran?: boolean }).ran)).toEqual([false, true]);
    expect(p.container.register).toHaveBeenCalledOnce();
    expect(p.onReady).toHaveBeenCalledOnce();
  });

  it('says nothing of a build this page already runs: waiting, just in, or let in by another tab (#235)', async () => {
    const same = (w: FakeWorker): FakeWorker => Object.assign(w, { runs: true });
    const waits = returning();
    waits.reg.waiting = same(new FakeWorker());
    await waits.update.start();
    const comes = returning();
    await comes.update.start();
    comes.reg.installed(same(comes.reg.found()));
    const taken = returning();
    await taken.update.start();
    taken.container.take(same(new FakeWorker()));
    await vi.advanceTimersByTimeAsync(ASK_MS * 2);
    for (const p of [waits, comes, taken]) expect(p.onReady).not.toHaveBeenCalled();
    // The build after that one is news again.
    comes.reg.installed(comes.reg.found());
    await flush();
    expect(comes.onReady).toHaveBeenCalledOnce();
  });

  it('a worker that does not answer, as the kill switch, is a newer build', async () => {
    const { reg, update, onReady } = returning();
    await update.start();
    reg.installed(Object.assign(reg.found(), { runs: undefined }));
    await vi.advanceTimersByTimeAsync(ASK_MS - 1);
    expect(onReady).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onReady).toHaveBeenCalledOnce();
  });

  it('an open tab checks every hour, and when it is shown again after an hour', async () => {
    const { reg, doc, update } = returning();
    reg.update.mockRejectedValue(new TypeError('offline'));
    await update.start();
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(reg.update).not.toHaveBeenCalled();
    vi.advanceTimersByTime(CHECK_EVERY_MS);
    expect(reg.update).toHaveBeenCalledTimes(1);
    // The timer of a sleeping phone does not run; showing the tab asks.
    vi.setSystemTime(Date.now() + CHECK_EVERY_MS);
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(reg.update).toHaveBeenCalledTimes(1);
    doc.hidden = false;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(reg.update).toHaveBeenCalledTimes(2);
  });

  it('takeLatest() lets a newer build in, waiting or still to come, and reloads nothing', async () => {
    const skip = { type: 'SKIP_WAITING' };
    const here = returning();
    here.reg.waiting = new FakeWorker();
    await here.update.start();
    expect(here.reg.waiting.told()).toEqual([]);
    here.update.takeLatest();
    expect(here.reg.waiting.postMessage).toHaveBeenCalledWith(skip);
    here.container.take(here.reg.waiting);
    expect(here.reload).not.toHaveBeenCalled();
    // Asked before the worker is even registered: the link opens before the 3D scene is up.
    const early = returning();
    early.update.takeLatest();
    await early.update.start();
    const w = early.reg.found();
    early.reg.installed(w);
    expect(w.postMessage).toHaveBeenCalledWith(skip);
    await flush();
    expect(early.onReady).toHaveBeenCalled();
    expect(early.reload).not.toHaveBeenCalled();
    // And after it: the open page asks for the new build at once.
    const later = returning();
    await later.update.start();
    later.update.takeLatest();
    expect(later.reg.update).toHaveBeenCalledOnce();
  });

  it('recover() drops the worker before the reload; without one it only reloads', async () => {
    const p = returning();
    p.reload.mockImplementation(() => expect(p.reg.unregister).toHaveBeenCalledOnce());
    await p.update.recover();
    expect(p.reload).toHaveBeenCalledOnce();
    const none = page(undefined);
    await none.update.recover();
    expect(none.reload).toHaveBeenCalledOnce();
  });

  it('plays on without a worker: no API, a refused registration, or one blocked by Playwright', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const none = page(undefined);
    await none.update.start();
    none.update.apply();
    expect(none.reload).toHaveBeenCalledOnce();
    const refused = new FakeContainer(undefined);
    refused.register.mockRejectedValue(new DOMException('no', 'SecurityError'));
    await expect(page(refused).update.start()).resolves.toBeUndefined();
    await expect(page(new FakeContainer(undefined)).update.start()).resolves.toBeUndefined();
    vi.restoreAllMocks();
  });
});

describe('workerContainer', () => {
  it('is undefined, not an error, in a sandboxed iframe', () => {
    const blocked = {
      get serviceWorker(): ServiceWorkerContainer {
        throw new DOMException('Service worker is disabled because the context is sandboxed', 'SecurityError');
      },
    };
    expect(workerContainer(blocked)).toBeUndefined();
    const container = {} as ServiceWorkerContainer;
    expect(workerContainer({ serviceWorker: container })).toBe(container);
  });

  it('is the only reader of navigator.serviceWorker in the game', () => {
    const files = import.meta.glob('../../src/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const readers = Object.keys(files).filter((f) => files[f]!.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '').includes('navigator.serviceWorker'));
    expect(Object.keys(files).length).toBeGreaterThan(50);
    expect(readers).toEqual([]);
  });
});

describe('notes() (#265)', () => {
  it('asks the build that waits, not the one in charge', async () => {
    const { reg, update } = returning();
    await update.start();
    reg.active!.notes = 'old';
    const w = reg.found();
    w.notes = ['new'];
    reg.installed(w);
    expect(await update.notes()).toEqual(['new']);
  });

  it('asks the worker in charge once another tab let the new build in', async () => {
    const { reg, container, update } = returning();
    await update.start();
    const w = new FakeWorker();
    w.notes = ['new'];
    reg.active = w;
    container.take(w);
    expect(await update.notes()).toEqual(['new']);
  });

  it('gives up after ASK_MS when nobody answers, at once without a worker', async () => {
    const { reg, update } = returning();
    await update.start();
    reg.installed(reg.found());
    const got = vi.fn();
    void update.notes().then(() => got('done'));
    await vi.advanceTimersByTimeAsync(ASK_MS - 1);
    expect(got).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(got).toHaveBeenCalledOnce();
    expect(await page(undefined).update.notes()).toBeUndefined();
  });
});

describe('"Có bản mới" in the UI', () => {
  let dispose: (() => void)[] = [];
  afterEach(() => {
    for (const fn of dispose.splice(0)) fn();
    dispose = [];
    document.body.replaceChildren();
    setLocale('vi');
  });

  function setup(storage: StorageLike = createMemoryStorage(), attach = true) {
    const root = document.createElement('div');
    document.body.append(root);
    const applyUpdate = vi.fn();
    const reload = vi.fn();
    const onNewerSave = vi.fn();
    const keep = vi.fn();
    const updateNotes = vi.fn((): Promise<unknown> => Promise.resolve(undefined));
    const options = { root, storage, settings: { ...DEFAULT_SETTINGS }, seed: () => 7, applyUpdate, reload, onNewerSave, keepTransfer: keep, updateNotes };
    const menu = createMenuShell(options);
    const game = mountGame(menu, options);
    if (attach) menu.attachGame(game);
    dispose.push(() => menu.dispose());
    const line = () => root.querySelector<HTMLElement>('[data-menu-line="update"]')!;
    const toast = (text = vt('screens.update.ready')) => [...root.querySelectorAll<HTMLElement>('.toast')].find((t) => t.textContent!.includes(text)) ?? null;
    return { root, storage, menu, game, applyUpdate, updateNotes, reload, onNewerSave, keep, line, toast };
  }
  /** A day in play, past opening. */
  function openDay(s: ReturnType<typeof setup>): void {
    s.game.startGame(createNewGame('Quán Thử', 'normal', 7));
    expect(s.game.dispatch({ type: 'start_day' })).toBe(true);
    run(s, 30);
  }
  function run(s: ReturnType<typeof setup>, n: number): void {
    for (let i = 0; i < n; i++) {
      const state = s.game.state!;
      step(state, 1);
      s.game.update();
      s.game.handleEvents(state.events);
      state.events = [];
    }
  }
  const saves = (storage: StorageLike) => listSlots(storage).filter((x) => !x.empty);

  it('the Main Menu says it under the buttons, with Tải lại; nothing before', () => {
    const s = setup();
    expect(s.line().hidden).toBe(true);
    s.menu.updateReady();
    expect(s.line().hidden).toBe(false);
    expect(s.line().textContent).toBe(`${vt('screens.update.ready')}${vt('screens.update.reload')}`);
    expect(s.applyUpdate).not.toHaveBeenCalled();
    const button = s.line().querySelector('button')!;
    button.click();
    expect(s.applyUpdate).toHaveBeenCalledOnce();
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(saves(s.storage)).toHaveLength(0);
  });

  it('works before the game chunk is in, and stays through a change of language', async () => {
    const s = setup(createMemoryStorage(), false);
    s.menu.updateReady();
    s.menu.attachGame(s.game);
    s.menu.openSettings();
    s.root.querySelector<HTMLInputElement>('input[data-setting="language"][value="en"]')!.click();
    await vi.waitFor(() => expect(s.line().textContent).toContain(formatMessage('en', 'screens.update.ready')));
    expect(s.line().hidden).toBe(false);
  });

  /** Plays until the day's report is up, then "Sang ngày mới". */
  async function nextDay(s: ReturnType<typeof setup>, each: () => void = () => undefined): Promise<void> {
    for (let i = 0; s.game.state!.phase !== 'report'; i++) {
      if (i > 3000) throw new Error('the day does not end');
      run(s, 1);
      each();
    }
    each();
    expect(s.game.dispatch({ type: 'next_day' })).toBe(true);
    events(s);
    // The toast waits for the notes of the new build.
    await vi.advanceTimersByTimeAsync(0);
  }
  /** Hands the UI the events of a command, as the next frame does. */
  function events(s: ReturnType<typeof setup>): void {
    const state = s.game.state!;
    // First, as in the frame loop: the report is gone, so more than one toast fits again.
    s.game.update();
    s.game.handleEvents(state.events);
    state.events = [];
  }
  const press = (el: HTMLElement | null, action: string): void => el!.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!.click();

  it.each([420, 600, 765, 1000, 1190, 'report'] as const)('a build that comes in at %s shows nothing until the day is over (#265)', async (at) => {
    const s = setup();
    s.game.startGame(createNewGame('Quán Thử', 'normal', 7));
    expect(s.game.dispatch({ type: 'start_day' })).toBe(true);
    let told = false;
    await nextDay(s, () => {
      const { phase, minute } = s.game.state!;
      if (!told && (at === 'report' ? phase === 'report' : minute >= at)) {
        told = true;
        s.menu.updateReady();
      }
      expect(s.toast()).toBeNull();
    });
    expect(told).toBe(true);
    expect(s.game.state!.phase).toBe('preparation');
    expect(s.toast()).not.toBeNull();
    expect(s.applyUpdate).not.toHaveBeenCalled();
    expect(s.reload).not.toHaveBeenCalled();
    // The doors open with the toast still up: it goes, and stays away for the day.
    expect(s.game.dispatch({ type: 'start_day' })).toBe(true);
    events(s);
    expect(s.toast()).toBeNull();
    await nextDay(s, () => expect(s.toast()).toBeNull());
    expect(s.toast()).not.toBeNull();
  });

  it('a phone held upright shows the notes at once, and the toast still closes by itself', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === ONE_LINE_MEDIA, addEventListener() {}, removeEventListener() {} }));
    dispose.push(() => vi.unstubAllGlobals());
    const s = setup();
    s.updateNotes.mockResolvedValue([{ version: 'next', vi: ['Dòng một', 'Dòng hai', 'Dòng ba'], en: ['One', 'Two', 'Three'] }]);
    openDay(s);
    s.menu.updateReady();
    await nextDay(s);
    expect(s.toast()!.classList.contains('is-open')).toBe(true);
    expect(s.toast()!.querySelector('.toast-text')!.textContent).toBe('Dòng một\nDòng hai\nDòng ba');
    await vi.advanceTimersByTimeAsync(UPDATE_TOAST_MS);
    expect(s.toast()).toBeNull();
  });

  it('a toast pushed aside by a newer one does not come back during the day', async () => {
    const s = setup();
    openDay(s);
    s.menu.updateReady();
    await nextDay(s);
    for (let i = 0; i < 4; i++) s.game.toasts.show({ level: 'warning', title: `W${i}` });
    expect(s.toast()).toBeNull();
    s.game.dispatch({ type: 'start_day' });
    events(s);
    // Each one closed makes room for the next that waits.
    for (let close; (close = s.root.querySelector<HTMLButtonElement>('.toast-close')); close.click()) expect(s.toast()).toBeNull();
  });

  it('Tải lại writes the save first, then moves to the new build, and answers the press at once', async () => {
    const s = setup();
    openDay(s);
    s.menu.updateReady();
    await nextDay(s);
    const order: string[] = [];
    const setItem = s.storage.setItem.bind(s.storage);
    s.storage.setItem = (key, value) => {
      setItem(key, value);
      if (key.startsWith('cst3d:save:')) order.push('saved');
    };
    s.applyUpdate.mockImplementation(() => order.push('apply'));
    const button = s.toast()!.querySelector<HTMLButtonElement>('[data-action="update"]')!;
    button.click();
    expect(order).toEqual(['saved', 'apply']);
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.textContent).toBe(vt('screens.update.reloading'));
    // It says so until the page is gone.
    vi.advanceTimersByTime(UPDATE_TOAST_MS * 2);
    expect(button.isConnected).toBe(true);
  });

  it('a storage that fails: no reload, however often it is tried; the next try that saves goes on', async () => {
    const storage = createMemoryStorage();
    const s = setup(storage);
    openDay(s);
    s.menu.updateReady();
    await nextDay(s);
    const setItem = storage.setItem;
    storage.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    press(s.toast(), 'update');
    const ask = (): HTMLElement | null => s.toast(vt('screens.update.notSaved'));
    expect(ask()!.getAttribute('role')).toBe('alert');
    expect(s.toast()).toBeNull();
    press(ask(), 'update-retry');
    press(ask(), 'update-retry');
    expect(s.root.querySelectorAll('[data-action="update-retry"]')).toHaveLength(1);
    expect(s.root.querySelector('[data-action="update-anyway"]')).toBeNull();
    expect(s.applyUpdate).toHaveBeenCalledTimes(0);
    storage.setItem = setItem;
    press(ask(), 'update-retry');
    expect(s.applyUpdate).toHaveBeenCalledOnce();
  });

  it('storage that does not last (#85) counts as a failed save', async () => {
    vi.stubGlobal('localStorage', undefined);
    const storage = defaultStorage();
    vi.unstubAllGlobals();
    expect(isPersistentStorage(storage)).toBe(false);
    const s = setup(storage);
    openDay(s);
    s.menu.updateReady();
    await nextDay(s);
    press(s.toast(), 'update');
    expect(s.applyUpdate).toHaveBeenCalledTimes(0);
    expect(s.toast(vt('screens.update.notSaved'))).not.toBeNull();
  });

  it('the morning toast leaves by itself; the Main Menu keeps its line', async () => {
    const s = setup();
    openDay(s);
    s.menu.updateReady();
    await nextDay(s);
    vi.advanceTimersByTime(UPDATE_TOAST_MS);
    expect(s.toast()).toBeNull();
    s.game.openPause();
    s.menu.screens.show(null);
    expect(s.toast()).toBeNull();
    s.game.showMenu();
    expect(s.line().hidden).toBe(false);
  });

  it('a game started after the notice came in on the menu starts without it', () => {
    const s = setup();
    s.menu.updateReady();
    s.game.startGame(createNewGame('Quán Thử', 'normal', 7));
    expect(s.toast()).toBeNull();
  });

  it('the toast shows the notes of the new build, else one line in their place', async () => {
    const s = setup();
    openDay(s);
    s.menu.updateReady();
    s.updateNotes.mockResolvedValueOnce([{ version: '999.0.0', vi: ['Một', 'Hai'], en: ['One', 'Two'] }]);
    await nextDay(s);
    expect(s.toast()!.querySelector('.toast-text')!.textContent).toBe('Một\nHai');
    for (const answer of [() => Promise.resolve(undefined), () => Promise.resolve([]), () => Promise.reject(new Error('x'))]) {
      s.updateNotes.mockImplementationOnce(answer);
      s.game.dispatch({ type: 'start_day' });
      await nextDay(s);
      expect(s.toast()!.querySelector('.toast-text')!.textContent).toBe('Quán chạy êm hơn.');
    }
  });

  it('notes that come after the doors opened, or after the player left, show nothing', async () => {
    const s = setup();
    openDay(s);
    s.menu.updateReady();
    let answer: (v: unknown) => void = () => undefined;
    s.updateNotes.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await nextDay(s);
    expect(s.toast()).toBeNull();
    s.game.dispatch({ type: 'start_day' });
    events(s);
    answer(undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(s.toast()).toBeNull();
    await nextDay(s);
    s.game.showMenu();
    answer(undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(s.toast()).toBeNull();
  });

  it('a morning without a newer build shows nothing', () => {
    const s = setup();
    openDay(s);
    s.game.handleEvents([{ type: 'phase', phase: 'preparation' }]);
    expect(s.toast()).toBeNull();
  });

  it('a #save= link of a newer build goes back on the address and asks for that build', async () => {
    vi.useRealTimers();
    const s = setup();
    const payload = await encodeTransfer(JSON.stringify({ version: SAVE_VERSION + 1, savedAt: 1, state: {} }));
    s.game.openTransfer(payload);
    await vi.waitFor(() => expect(s.onNewerSave).toHaveBeenCalledOnce());
    expect(s.keep).toHaveBeenCalledExactlyOnceWith(payload);
    expect(s.root.textContent).toContain(vt('screens.import.newer'));
    expect(s.applyUpdate).not.toHaveBeenCalled();
  });

  it('a link still waiting for a slot survives "Tải lại"', async () => {
    vi.useRealTimers();
    const storage = createMemoryStorage();
    const s = setup(storage);
    const payload = await encodeTransfer(JSON.stringify({ version: SAVE_VERSION, savedAt: 1, state: createNewGame('Quán Link', 'normal', 7) }));
    s.game.openTransfer(payload);
    await vi.waitFor(() => expect(s.root.querySelector('[data-group="link"] [data-import-slot="1"]')).not.toBeNull());
    expect(s.onNewerSave).not.toHaveBeenCalled();
    s.menu.updateReady();
    s.menu.screens.show('menu');
    s.line().querySelector('button')!.click();
    expect(s.applyUpdate).toHaveBeenCalledOnce();
    expect(s.keep).toHaveBeenCalledExactlyOnceWith(payload);
    expect(s.keep.mock.invocationCallOrder[0]!).toBeLessThan(s.applyUpdate.mock.invocationCallOrder[0]!);
  });

  it('a bankrupt game is not saved over its last playable day', async () => {
    const s = setup();
    openDay(s);
    s.menu.updateReady();
    await nextDay(s);
    const before = saves(s.storage).map((x) => x.savedAt);
    s.game.state!.bankrupt = true;
    vi.advanceTimersByTime(1000);
    press(s.toast(), 'update');
    expect(s.applyUpdate).toHaveBeenCalledOnce();
    expect(saves(s.storage).map((x) => x.savedAt)).toEqual(before);
  });
});
