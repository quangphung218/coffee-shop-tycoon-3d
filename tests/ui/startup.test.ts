// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { initialComponents } from '../../src/ui/core/loadProgress';
import { SceneGate } from '../../src/ui/core/sceneGate';
import { gameFrame, guardFrame, MENU_SPIN, once, openInLanguage, prepareAudioWhenIdle, restartWorldLoad, retryModule, runEvents, spinMenuCamera, watchAudioUnlock, watchAudioVisibility, whenIdle } from '../../src/ui/core/startup';

// Vitest stubs .css imports; read src/main.ts through a dynamically named node:fs import (repo root is vitest's cwd).
const FS_MODULE = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, encoding: 'utf8'): string };

describe('whenIdle (#194)', () => {
  it('uses requestIdleCallback with a timeout, and setTimeout where Safari has none', () => {
    const fn = vi.fn();
    const requestIdleCallback = vi.fn((cb: () => void, _options: { timeout: number }) => cb());
    const setTimeout = vi.fn((cb: () => void, _ms: number) => cb());
    whenIdle(fn, { requestIdleCallback, setTimeout });
    expect(requestIdleCallback.mock.calls[0]![1].timeout).toBeGreaterThan(0);
    expect(setTimeout).not.toHaveBeenCalled();
    expect(fn).toHaveBeenCalledTimes(1);
    whenIdle(fn, { setTimeout });
    expect(setTimeout).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe('openInLanguage (#191)', () => {
  it('starts at once when the language is in', () => {
    const load = vi.fn(() => Promise.resolve());
    const go = vi.fn();
    openInLanguage(true, load, go);
    expect(go).toHaveBeenCalledTimes(1);
    expect(load).not.toHaveBeenCalled();
  });

  it('waits for the language, then starts once', async () => {
    let arrive = (): void => {};
    const go = vi.fn();
    openInLanguage(false, () => new Promise<void>((resolve) => { arrive = resolve; }), go);
    await Promise.resolve();
    expect(go).not.toHaveBeenCalled();
    arrive();
    await vi.waitFor(() => expect(go).toHaveBeenCalledTimes(1));
  });

  it('starts even when the language does not arrive', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const go = vi.fn();
    const raise = vi.fn();
    openInLanguage(false, () => Promise.reject(new Error('offline')), go, raise);
    await vi.waitFor(() => expect(go).toHaveBeenCalledTimes(1));
    expect(log).toHaveBeenCalled();
    expect(raise).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('an error while starting reaches the page, so the loading screen can offer Try again', async () => {
    const err = new Error('start');
    const raise = vi.fn();
    openInLanguage(false, () => Promise.resolve(), () => { throw err; }, raise);
    await vi.waitFor(() => expect(raise).toHaveBeenCalledWith(err));
  });

  it('main.ts opens the menu through openInLanguage and prepares the audio once the scene is in', () => {
    const src = readFileSync('src/main.ts', 'utf8');
    expect(src).toMatch(/openInLanguage\(localeReady\(settings\.language\), \(\) => loadLocale\(settings\.language\), \(\) => start\(/);
    expect(src.match(/\bstart\(canvas/g)).toHaveLength(2); // its declaration and the call above
    // Behind useGame(), which makes the audio: before it there is none to prepare.
    const [mark, made, asked] = ["performance.mark('cst:world')", 'useGame(await loadGame(importGame))', 'prepareAudioWhenIdle(document, () => audio)'].map((s) => src.indexOf(s));
    expect(mark).toBeGreaterThan(0);
    expect(made).toBeGreaterThan(mark!);
    expect(asked).toBeGreaterThan(made!);
  });

  // #193: npm run sw checks these in a real browser, but not in CI: without a GPU its update checks take 20 s and more.
  it('main.ts and index.html join the Service Worker to the UI', () => {
    const src = readFileSync('src/main.ts', 'utf8');
    expect(src).toMatch(/^ *applyUpdate: \(\) => appUpdate\.apply\(\),$/m);
    expect(src).toMatch(/^ *onNewerSave: \(\) => appUpdate\.takeLatest\(\),$/m);
    expect(src).toMatch(/^ *online,\s*onReady: \(\) => \{\s*boxAtDoor = true;\s*shell\.updateReady\(\);\s*\},$/m);
    expect(src).toMatch(/^ *updateKept: \(\) => appUpdate\.kept\(\),\s*updateReachable: \(\) => appUpdate\.reachable\(\),$/m);
    expect(src).toMatch(/^ *ran: \(\) => performance\.getEntriesByName\('cst:world'\)\.length > 0,$/m);
    expect(src).toMatch(/^ *container: import\.meta\.env\.PROD && __SERVICE_WORKER__ \? workerContainer\(\) : undefined,$/m);
    expect(src).toMatch(/^ *whenIdle\(\(\) => void appUpdate\.start\(\)\);$/m);
    expect(src).toMatch(/^ *if \(workerContainer\(\)\?\.controller\) void appUpdate\.start\(\);$/m);
    expect(src).toMatch(/const recover = \(\): void => \{[^}]*if \(mark && !game\?\.state\) leaveMark\(mark\);\s*shell\.keepDraft\(\);\s*void appUpdate\.recover\(\);\s*\};/);
    // #265: the mark of an update is taken once, and handed to the menu shell.
    expect(src.match(/takeMark\(/g)).toHaveLength(1);
    expect(src).toMatch(/^ *returnTo: mark\?\.slot,$/m);
    expect(src).toMatch(/^ *returnMorning: mark\?\.next \? \{ panel: mark\.panel \} : null,$/m);
    expect(src).toMatch(/^ *onLeaveForUpdate: \(slot, morning\) => leaveMark\(\{ slot, from: APP_VERSION, \.\.\.\(morning \? \{ next: true, \.\.\.morning, name: game\?\.state\?\.shopName, card: nightCard \?\? undefined \} : \{ paused: true \}\) \}\),$/m);
    expect(src.match(/retryModule\(\(\) => import\('[^']+'\), online, recover\)/g)).toHaveLength(3);
    const html = readFileSync('index.html', 'utf8');
    expect(html).toMatch(/if \(!sw \|\| !sw\.controller\) return reload\(\);[\s\S]*?fetch\('\.\/', \{ method: 'HEAD', cache: 'no-store' \}\)[\s\S]*?\.unregister\(\)/);
  });
});

describe('prepareAudioWhenIdle (#194)', () => {
  const page = (hidden: boolean): EventTarget & { hidden: boolean } => Object.assign(new EventTarget(), { hidden });

  it('starts the sound itself when the tap came before the audio was in (#263), and only then', () => {
    const now = (fn: () => void): void => fn();
    const audio = { prepare: vi.fn(), unlock: vi.fn(), running: vi.fn(() => false) };
    prepareAudioWhenIdle(page(false), () => audio, now, () => false);
    expect(audio.unlock).not.toHaveBeenCalled();
    prepareAudioWhenIdle(page(false), () => audio, now, () => true);
    expect(audio.unlock).toHaveBeenCalledTimes(1);
    audio.running.mockReturnValue(true);
    prepareAudioWhenIdle(page(false), () => audio, now, () => true);
    expect(audio.unlock).toHaveBeenCalledTimes(1);
  });

  it('prepares the audio in idle time, not at once', () => {
    const tasks: (() => void)[] = [];
    const prepare = vi.fn();
    prepareAudioWhenIdle(page(false), () => ({ prepare, unlock: vi.fn(), running: () => false }), (fn) => tasks.push(fn));
    expect(prepare).not.toHaveBeenCalled();
    tasks.shift()!();
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(tasks).toHaveLength(0);
  });

  it('a page hidden when the idle time comes prepares nothing until it is shown', () => {
    const doc = page(true);
    const tasks: (() => void)[] = [];
    const prepare = vi.fn();
    prepareAudioWhenIdle(doc, () => ({ prepare, unlock: vi.fn(), running: () => false }), (fn) => tasks.push(fn));
    tasks.shift()!();
    expect(prepare).not.toHaveBeenCalled();
    doc.hidden = false;
    doc.dispatchEvent(new Event('visibilitychange'));
    tasks.shift()!();
    expect(prepare).toHaveBeenCalledTimes(1);
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(tasks).toHaveLength(0);
  });
});

describe('watchAudioUnlock', () => {
  const tap = (target: EventTarget): void => void target.dispatchEvent(new Event('pointerdown'));
  /** Fake audio: `unlock()` makes it run until `suspend()` (an OS interruption). */
  function fakeAudio() {
    let on = false;
    const unlock = vi.fn((): void => {
      on = true;
    });
    return { unlock, running: () => on, suspend: () => void (on = false) };
  }

  it('keeps listening through a tap before the audio is in, then unlocks', () => {
    const target = new EventTarget();
    const fake = fakeAudio();
    let audio: ReturnType<typeof fakeAudio> | null = null;
    watchAudioUnlock(target, () => audio);

    expect(() => tap(target)).not.toThrow();
    expect(fake.unlock).not.toHaveBeenCalled();

    audio = fake;
    tap(target);
    expect(fake.unlock).toHaveBeenCalledTimes(1);

    // Running: later gestures leave it alone.
    tap(target);
    target.dispatchEvent(new Event('keydown'));
    expect(fake.unlock).toHaveBeenCalledTimes(1);
  });

  it('unlocks again on the next gesture once the context stopped running (#90)', () => {
    const target = new EventTarget();
    const fake = fakeAudio();
    watchAudioUnlock(target, () => fake);
    tap(target);
    fake.suspend();
    target.dispatchEvent(new Event('keydown'));
    expect(fake.unlock).toHaveBeenCalledTimes(2);
    fake.suspend();
    target.dispatchEvent(new Event('pointerup'));
    expect(fake.unlock).toHaveBeenCalledTimes(3);
  });

  it('unlocks on a key press too', () => {
    const target = new EventTarget();
    const fake = fakeAudio();
    watchAudioUnlock(target, () => fake);
    target.dispatchEvent(new Event('keydown'));
    tap(target);
    expect(fake.unlock).toHaveBeenCalledTimes(1);
  });

  it('listens in the capture phase, before handlers that stop the event', () => {
    const parent = document.createElement('div');
    const child = document.createElement('button');
    parent.append(child);
    child.addEventListener('pointerdown', (e) => e.stopPropagation());
    const fake = fakeAudio();
    watchAudioUnlock(parent, () => fake);
    child.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(fake.unlock).toHaveBeenCalledTimes(1);
  });

  it('stops listening when its return value is called', () => {
    const target = new EventTarget();
    const fake = fakeAudio();
    watchAudioUnlock(target, () => fake)();
    tap(target);
    target.dispatchEvent(new Event('pointerup'));
    target.dispatchEvent(new Event('keydown'));
    expect(fake.unlock).not.toHaveBeenCalled();
  });
});

describe('watchAudioVisibility (#80)', () => {
  function page(hidden: boolean): EventTarget & { hidden: boolean } {
    return Object.assign(new EventTarget(), { hidden });
  }

  it('tells the audio when the page hides and shows', () => {
    const doc = page(false);
    const setHidden = vi.fn();
    watchAudioVisibility(doc, () => ({ setHidden }));
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    doc.hidden = false;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(setHidden.mock.calls).toEqual([[true], [false]]);
  });

  it('does nothing before the audio is in, and stops when its return value is called', () => {
    const doc = page(false);
    const setHidden = vi.fn();
    let audio: { setHidden(h: boolean): void } | null = null;
    const stop = watchAudioVisibility(doc, () => audio);
    doc.dispatchEvent(new Event('visibilitychange'));
    audio = { setHidden };
    stop();
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(setHidden).not.toHaveBeenCalled();
  });
});

describe('spinMenuCamera (#79)', () => {
  it('turns the menu camera only without reduced motion', () => {
    const rotateCamera = vi.fn();
    let reduced = false;
    const world = { rotateCamera, reducedMotion: () => reduced };
    spinMenuCamera(world, 0.5);
    expect(rotateCamera).toHaveBeenCalledTimes(1);
    expect(rotateCamera.mock.calls[0]![0]).toBeCloseTo(MENU_SPIN * 0.5);
    reduced = true;
    for (let i = 0; i < 600; i++) spinMenuCamera(world, 1 / 60);
    expect(rotateCamera).toHaveBeenCalledTimes(1);
    spinMenuCamera(null, 1);
  });
});

describe('retryModule', () => {
  const failed = new Error('Failed to fetch dynamically imported module');

  it('reloads and still throws when the import fails but the site answers', async () => {
    const reload = vi.fn();
    await expect(retryModule(() => Promise.reject(failed), async () => true, reload)).rejects.toBe(failed);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('throws without reloading when offline', async () => {
    const reload = vi.fn();
    await expect(retryModule(() => Promise.reject(failed), async () => false, reload)).rejects.toBe(failed);
    expect(reload).not.toHaveBeenCalled();
  });

  it('returns the module when the import works, without asking whether online', async () => {
    const mod = { createWorld: () => null };
    const online = vi.fn(async () => true);
    const reload = vi.fn();
    const load = vi.fn().mockRejectedValueOnce(failed).mockResolvedValueOnce(mod);
    await expect(retryModule(load, async () => false, reload)).rejects.toBe(failed);
    await expect(retryModule(load, online, reload)).resolves.toBe(mod);
    expect(online).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('once (useGame)', () => {
  it('mounts the game once when the game chunk and loadWorld both hand it over', async () => {
    const mount = vi.fn((m: { id: number }) => ({ game: m.id }));
    const useGame = once(mount);
    const chunk = Promise.resolve({ id: 1 });
    const [a, b] = await Promise.all([chunk.then(useGame), chunk.then(useGame)]);
    expect(mount).toHaveBeenCalledTimes(1);
    expect(b).toBe(a);
  });

  it('keeps the first game after Thử lại brings a fresh module', () => {
    const mount = vi.fn((m: { id: number }) => ({ game: m.id }));
    const useGame = once(mount);
    const first = useGame({ id: 1 });
    expect(useGame({ id: 2 })).toBe(first);
    expect(mount).toHaveBeenCalledTimes(1);
  });

  it('runs again after a call that threw', () => {
    const mount = vi.fn().mockImplementationOnce(() => {
      throw new Error('mount failed');
    }).mockReturnValue('game');
    const useGame = once(mount);
    expect(() => useGame(1)).toThrow('mount failed');
    expect(useGame(1)).toBe('game');
    expect(useGame(1)).toBe('game');
    expect(mount).toHaveBeenCalledTimes(2);
  });
});

describe('Thử lại on the code item', () => {
  it('puts a failed code item back to loading and the world items to waiting', () => {
    const scene = new SceneGate({ status: 'loading', progress: 0, slow: false, components: initialComponents() });
    scene.setComponent('code', { status: 'error' });
    scene.set({ slow: true });
    scene.onRetry = (id) => {
      if (id === 'code') restartWorldLoad(scene);
    };
    const line = scene.statusLine();
    expect(scene.state.status).toBe('error');

    const retry = line.querySelector<HTMLButtonElement>('[data-component="code"] .scene-load-retry');
    expect(retry?.hidden).toBe(false);
    retry!.click();

    const byId = new Map(scene.state.components.map((c) => [c.id, c]));
    expect(byId.get('code')?.status).toBe('loading');
    for (const id of ['world', 'shaders', 'labels'] as const) expect(byId.get(id)).toMatchObject({ status: 'waiting', progress: 0 });
    expect(scene.state.status).toBe('loading');
    expect(scene.state.slow).toBe(false);
    expect(retry!.hidden).toBe(true);
  });
});

describe('guardFrame', () => {
  it('schedules the next frame even when the frame throws, and logs once per failing run', () => {
    const queue: ((now: number) => void)[] = [];
    const schedule = (cb: (now: number) => void): void => void queue.push(cb);
    const report = vi.fn();
    let fail = true;
    const body = vi.fn(() => {
      if (fail) throw new Error('boom');
    });
    schedule(guardFrame(body, schedule, report));

    for (let t = 0; t < 3; t++) queue.shift()!(t);
    expect(body).toHaveBeenCalledTimes(3);
    expect(queue).toHaveLength(1);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0]![0]).toEqual(new Error('boom'));

    fail = false;
    queue.shift()!(3);
    fail = true;
    queue.shift()!(4);
    expect(report).toHaveBeenCalledTimes(2);
    expect(queue).toHaveLength(1);
  });
});

describe('runEvents', () => {
  it('runs every step, empties the queue even when one throws, then rethrows the first error', () => {
    const queue = [1, 2];
    const seen: number[][] = [];
    const first = new Error('first');
    expect(() =>
      runEvents(queue, [
        () => seen.push([...queue]),
        () => {
          throw first;
        },
        () => {
          throw new Error('second');
        },
        () => seen.push([...queue]),
      ]),
    ).toThrow(first);
    expect(seen).toEqual([[1, 2], [1, 2]]);
    expect(queue).toEqual([]);
  });
});

describe('gameFrame (#132): one in-game frame of main.ts', () => {
  /** A frame's parts with a call log; `skipping` and what skipFrame does are set per test. */
  function parts(opts: { skipping?: boolean; skipEnds?: boolean; stepThrows?: boolean } = {}) {
    const calls: string[] = [];
    const state = { events: [] as string[] };
    let skipping = opts.skipping ?? false;
    const game = {
      get skipping() {
        calls.push('read skipping');
        return skipping;
      },
      skipFrame: vi.fn(() => {
        calls.push('skipFrame');
        state.events.push('served');
        if (opts.skipEnds) skipping = false;
      }),
      update: vi.fn(() => void calls.push('update')),
      handleEvents: vi.fn((e: readonly string[]) => void calls.push(`game:${e.join(',')}`)),
    };
    const step = vi.fn(() => {
      calls.push('step');
      state.events.push('doorbell');
      if (opts.stepThrows) throw new Error('step');
    });
    const drawWorld = vi.fn(() => void calls.push('world'));
    const audio = vi.fn((e: readonly string[]) => void calls.push(`audio:${e.join(',')}`));
    const fresh = vi.fn((e: readonly string[]) => void calls.push(`fresh:${e.join(',')}`));
    return { calls, state, game, step, drawWorld, audio, fresh, run: () => gameFrame({ state, game, step, drawWorld, handlers: [audio, fresh] }) };
  }

  it('plays the frame: step, world, game UI, then audio, "Mới" marks and the game get the events once', () => {
    const f = parts();
    f.run();
    expect(f.calls).toEqual(['read skipping', 'step', 'world', 'update', 'audio:doorbell', 'fresh:doorbell', 'game:doorbell']);
    expect(f.game.skipFrame).not.toHaveBeenCalled();
    expect(f.state.events).toEqual([]);
  });

  it('while skipping: skipFrame in place of step, no world, the rest as usual', () => {
    const f = parts({ skipping: true });
    f.run();
    expect(f.game.skipFrame).toHaveBeenCalledTimes(1);
    expect(f.step).not.toHaveBeenCalled();
    expect(f.drawWorld).not.toHaveBeenCalled();
    expect(f.calls).toEqual(['read skipping', 'skipFrame', 'update', 'audio:served', 'fresh:served', 'game:served']);
    expect(f.state.events).toEqual([]);
  });

  it('reads skipping once: the frame whose skipFrame ends the skip still draws no world', () => {
    const f = parts({ skipping: true, skipEnds: true });
    f.run();
    expect(f.calls.filter((c) => c === 'read skipping')).toHaveLength(1);
    expect(f.drawWorld).not.toHaveBeenCalled();
    expect(f.step).not.toHaveBeenCalled();
    // The next frame plays normally.
    f.run();
    expect(f.step).toHaveBeenCalledTimes(1);
    expect(f.drawWorld).toHaveBeenCalledTimes(1);
  });

  it('a step that throws mid-day: the rest still runs, its events go out once, then the error is thrown', () => {
    const f = parts({ stepThrows: true });
    expect(() => f.run()).toThrow('step');
    expect(f.calls).toEqual(['read skipping', 'step', 'world', 'update', 'audio:doorbell', 'fresh:doorbell', 'game:doorbell']);
    expect(f.state.events).toEqual([]);
  });

  it('main.ts runs its game frame through gameFrame', () => {
    const src = readFileSync('src/main.ts', 'utf8');
    expect(src).toMatch(/gameFrame\(\{\s*state,\s*game,/);
    expect(src).not.toMatch(/skipFrame/);
  });

  it('main.ts gives the audio the guests of the state in the frame, and the cups of the week (#276)', () => {
    const src = readFileSync('src/main.ts', 'utf8');
    expect(src).toContain('(events, skipping) => audio?.handleEvents(events, s.shopNow(state, skipping))');
    // The menu too, in each of its frames: null is no shop.
    expect(src).toContain('() => audio?.handleEvents([], null)');
    expect(src).toMatch(/^ *onWeekShown: \(cups\) => audio\?\.play\('week', cups\),$/m);
  });

  it('tells each handler whether this frame was a skip', () => {
    const seen: boolean[] = [];
    let skipping = true;
    const game = {
      get skipping() {
        return skipping;
      },
      skipFrame: () => void (skipping = false),
      update: () => undefined,
      handleEvents: () => undefined,
    };
    const run = (): void => gameFrame<string>({ state: { events: [] }, game, step: () => undefined, drawWorld: () => undefined, handlers: [(_e, skip) => void seen.push(skip)] });
    // The frame that ends the skip still counts as one.
    run();
    run();
    expect(seen).toEqual([true, false]);
  });
});
