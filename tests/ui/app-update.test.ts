// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ASK_MS, CHECK_EVERY_MS, createAppUpdate, REACH_MS, TAKE_OVER_MS, workerContainer, type AppUpdate } from '../../src/ui/core/appUpdate';

// #193: the page's side of the Service Worker. What the player sees of it: delivery.test.ts.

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
  /** Its answer to KEPT; undefined: an older worker. */
  kept: boolean | undefined;
  postMessage = vi.fn((data: { type: string }, ports?: { postMessage(d: unknown): void }[]) => {
    if (data.type === 'RUNS' && this.runs !== undefined) ports![0]!.postMessage(this.runs);
    if (data.type === 'KEPT' && this.kept !== undefined) ports![0]!.postMessage(this.kept);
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
  const online = vi.fn((_signal: AbortSignal): Promise<boolean> => Promise.resolve(true));
  const update: AppUpdate = createAppUpdate({ container: container as unknown as ServiceWorkerContainer | undefined, doc, entry: 'https://x/assets/index-1.js', ran, reload, online, onReady });
  return { doc, reload, online, onReady, update };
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

describe('a reload that opens the newer build (#265)', () => {
  it('kept() asks the build that waits whether it has its own cache; undefined when it does not say', async () => {
    const p = returning();
    p.reg.waiting = new FakeWorker();
    await p.update.start();
    for (const answer of [true, false]) {
      p.reg.waiting.kept = answer;
      await expect(p.update.kept()).resolves.toBe(answer);
    }
    p.reg.waiting.kept = undefined;
    const none = p.update.kept();
    await vi.advanceTimersByTimeAsync(ASK_MS);
    await expect(none).resolves.toBeUndefined();
  });

  it.each([
    ['says no', () => Promise.resolve(false)],
    ['does not answer', () => new Promise<boolean>(() => undefined)],
  ])('with a cache it is reachable at once, though the site %s', async (_, site) => {
    const p = returning();
    p.reg.waiting = new FakeWorker();
    p.reg.waiting.kept = true;
    p.online.mockImplementation(site);
    await p.update.start();
    await expect(p.update.reachable()).resolves.toBe(true);
  });

  // The build that waits says whether it has its cache, or does not answer; the site answers, is out of reach, or does not answer.
  describe.each(['worker', 'site'])('every pair of answers, the %s first', (first) => {
    it.each([
      [true, true, true],
      [true, false, true],
      [true, undefined, true],
      [false, true, true],
      [false, false, false],
      [false, undefined, false],
      [undefined, true, true],
      [undefined, false, false],
      [undefined, undefined, false],
    ])('cache %s, site %s: %s, in REACH_MS at most', async (kept, site, expected) => {
      const p = returning();
      const w = (p.reg.waiting = new FakeWorker());
      await p.update.start();
      const [late, soon] = [200, 100];
      const post = w.postMessage.getMockImplementation()!;
      w.postMessage.mockImplementation((data, ports) => {
        if (data.type !== 'KEPT') post(data, ports);
        else if (kept !== undefined) setTimeout(() => ports![0]!.postMessage(kept), first === 'worker' ? soon : late);
      });
      p.online.mockImplementation(() => new Promise((resolve) => {
        if (site !== undefined) setTimeout(resolve, first === 'site' ? soon : late, site);
      }));
      let got: boolean | null = null;
      void p.update.reachable().then((r) => (got = r));
      await vi.advanceTimersByTimeAsync(REACH_MS);
      expect(got).toBe(expected);
    });
  });

  it('a silent worker is not waited for when the site answers, and the two together take REACH_MS at most', async () => {
    const p = returning();
    p.reg.waiting = new FakeWorker();
    p.online.mockResolvedValue(true);
    await p.update.start();
    await expect(p.update.reachable()).resolves.toBe(true);
    p.online.mockImplementation(() => new Promise(() => undefined));
    let got: boolean | null = null;
    void p.update.reachable().then((r) => (got = r));
    await vi.advanceTimersByTimeAsync(REACH_MS);
    expect(got).toBe(false);
  });

  it.each([true, false])('without one the site decides: it answers %s', async (answers) => {
    const p = returning();
    p.reg.waiting = new FakeWorker();
    p.reg.waiting.kept = false;
    p.online.mockResolvedValue(answers);
    await p.update.start();
    await expect(p.update.reachable()).resolves.toBe(answers);
  });

  it('a site that does not answer in REACH_MS counts as gone, and is asked no longer', async () => {
    const p = returning();
    p.reg.waiting = new FakeWorker();
    p.reg.waiting.kept = false;
    let signal: AbortSignal | undefined;
    p.online.mockImplementation((s) => {
      signal = s;
      return new Promise(() => undefined);
    });
    await p.update.start();
    let got: boolean | null = null;
    void p.update.reachable().then((r) => (got = r));
    await vi.advanceTimersByTimeAsync(REACH_MS - 1);
    expect(got).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(got).toBe(false);
    expect(signal!.aborted).toBe(true);
  });
});
