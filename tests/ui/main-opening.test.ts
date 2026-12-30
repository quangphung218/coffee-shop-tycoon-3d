// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import type { StreetPose } from '../../src/ui/core/opening';
import type { World } from '../../src/render/scene';
import { leaveMark } from '../../src/save/returnMark';
import { saveGame } from '../../src/save/save';
import { lineSlot } from '../../src/save/slots';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';

// src/main.ts with a stand-in for the 3D world: what it does with the way in (#263).
// The move itself is tested in way-in.test.ts, on a real page in scripts/check-opening.mjs.

const world = { poses: [] as (StreetPose | null)[], states: [] as GameState[], resets: 0, models: [] as boolean[] };
const fake = {
  update: (s: GameState) => void world.states.push(s),
  prepare: async (s: GameState) => void world.states.push(s),
  setOpening: (p: StreetPose | null) => void world.poses.push(p),
  resetCamera: () => void world.resets++,
  loadModels: () => void world.models.push(performance.getEntriesByName('cst:world').length > 0),
  reducedMotion: () => false,
  onCommand: () => () => undefined,
  screenPoint: () => null,
};
// Any other method of World does nothing.
const createWorld = (): World => new Proxy(fake, { get: (o, k) => (k === 'then' ? undefined : (Reflect.get(o, k) ?? (() => undefined))) }) as unknown as World;

let gate: { readonly ready: boolean } | null = null;
let frames: FrameRequestCallback[] = [];
let clock = 0;
/** Runs `n` frames of 1/60 s, with the promises between them. */
async function run(n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    clock += 1000 / 60;
    for (const f of frames.splice(0)) f(clock);
    await new Promise((r) => setTimeout(r));
  }
}
const button = (action: string): HTMLButtonElement => document.querySelector<HTMLButtonElement>(`.w-menu [data-action="${action}"]`)!;
const html = document.documentElement;
const moving = (): boolean => html.classList.contains('is-opening');
const focused = (): Element | null => document.activeElement;

/** Loads the page as a browser does; `street` is what the boot script made of the picture. */
async function loadPage(street = ''): Promise<void> {
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(INDEX_HTML)![1]!.replace(/<script[\s\S]*?<\/script>/g, '');
  document.getElementById('street')!.className = street;
  gate = null;
  // The one main.ts makes: it watches it first.
  const { SceneGate } = await import('../../src/ui/core/sceneGate');
  const watch = SceneGate.prototype.watch;
  SceneGate.prototype.watch = function (fn) {
    gate ??= this;
    watch.call(this, fn);
  };
  await import('../../src/main');
}
/** Loads the page and waits for the scene; `save` is in the first slot. */
async function openPage(save?: GameState, street?: string): Promise<void> {
  if (save) saveGame(save, '1', localStorage);
  await loadPage(street);
  await sceneReady();
  await run(2);
}
/** Until a tap on a play button goes through: the scene, the fonts and the icons are in. #scene.is-ready alone comes before the last two. */
const sceneReady = (): Promise<void> =>
  vi.waitFor(
    async () => {
      await run(1);
      expect(gate?.ready).toBe(true);
    },
    { timeout: 30_000, interval: 5 },
  );

/** The timers of the page of this test. A later test has the same ids in its page: main.ts would take that one's street away. */
let timers: ReturnType<typeof setTimeout>[] = [];
const startTimer = globalThis.setTimeout;

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('setTimeout', (...args: Parameters<typeof setTimeout>) => {
    const id = startTimer(...args);
    timers.push(id);
    return id;
  });
  vi.doMock('../../src/render/scene', () => ({ createWorld }));
  Object.assign(world, { poses: [], states: [], resets: 0, models: [] });
  performance.clearMarks();
  frames = [];
  // Each test is a page of its own: past 8 s its load counts as slow.
  clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  // The icon atlas.
  vi.stubGlobal('fetch', async () => ({ ok: true, blob: async () => new Blob([]) }));
  URL.createObjectURL = () => 'blob:atlas';
  localStorage.setItem('cst3d:settings', JSON.stringify({ musicVolume: 0, sfxVolume: 0, language: 'vi' }));
});
afterEach(() => {
  for (const id of timers.splice(0)) clearTimeout(id);
  vi.doUnmock('../../src/render/scene');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  html.className = '';
  document.body.replaceChildren();
});

/** A day with the doors open. */
function openDay(): GameState {
  const s = createNewGame('Quán Mây', 'normal', 7);
  return Object.assign(s, { phase: 'opening', minute: 450 });
}

describe('main.ts and the Blender models (#266)', () => {
  it('asks for them once, when the page is idle after cst:world', async () => {
    let idle: (() => void)[] = [];
    vi.stubGlobal('requestIdleCallback', (f: () => void) => idle.push(f));
    await openPage();
    expect(performance.getEntriesByName('cst:world')).toHaveLength(1);
    expect(world.models).toEqual([]);
    for (const f of idle.splice(0)) f();
    expect(world.models).toEqual([true]);
    idle = [];
  });
});

describe('main.ts while the icons are late', () => {
  it('a page is open only once they are in', async () => {
    vi.stubGlobal('fetch', () => new Promise((resolve) => setTimeout(resolve, 200, { ok: true, blob: async () => new Blob([]) })));
    await openPage(openDay());
    button('continue').click();
    expect(moving()).toBe(true);
    // On the way in the page swallows the taps of the window, those of the next test too.
    await run(80);
  });
});

type Pose = { k: number; box?: boolean; still?: boolean } | null;
const pose = (): Pose => world.poses.at(-1) as Pose;

describe('main.ts and the game chunk, which comes behind the scene', () => {
  /** Holds the game chunk back until `open` is called; `fails` rejects it that many times first. */
  function holdGame(fails = 0): { open(): void; asked(): number } {
    let open = (): void => undefined;
    const turn = new Promise<void>((resolve) => (open = resolve));
    let asked = 0;
    vi.doMock('../../src/game', async (original) => {
      asked++;
      if (asked <= fails) throw new Error('offline');
      await turn;
      return original<object>();
    });
    return { open: () => open(), asked: () => asked };
  }
  afterEach(() => void vi.doUnmock('../../src/game'));
  const shown = (): Promise<void> =>
    vi.waitFor(
      async () => {
        await run(1);
        expect(performance.getEntriesByName('cst:world')).toHaveLength(1);
      },
      { timeout: 30_000, interval: 5 },
    );

  it('shows the shop before it is in; a tap waits for it, then opens the shop once', async () => {
    const game = holdGame();
    saveGame(openDay(), '1', localStorage);
    await loadPage();
    await shown();
    await run(5);
    expect(world.states.at(-1)!.shopName).toBe('Quán Mây');
    expect(gate!.ready).toBe(false);
    button('continue').click();
    await run(5);
    expect(moving()).toBe(false);
    expect(button('continue').classList.contains('is-entering')).toBe(true);
    game.open();
    await sceneReady();
    await run(2);
    expect(moving()).toBe(true);
    await run(80);
  });

  /** Until the row of the code says that it failed. */
  const failed = (): Promise<void> =>
    vi.waitFor(
      async () => {
        await run(1);
        expect(document.querySelector<HTMLElement>('.w-menu [data-component="code"]')!.hidden).toBe(false);
      },
      { timeout: 30_000, interval: 5 },
    );

  it('keeps the bulbs until it is in, after the picture has gone', async () => {
    const game = holdGame();
    await loadPage();
    await shown();
    await vi.waitFor(() => expect(document.getElementById('street-pic')).toBeNull(), { timeout: 5000 });
    expect(document.getElementById('bulbs')).not.toBeNull();
    // Over the canvas, which hid the street until now.
    expect(document.getElementById('street')!.classList.contains('is-gone')).toBe(true);
    game.open();
    await sceneReady();
    expect(document.getElementById('bulbs')).toBeNull();
  });

  it('in before the picture has gone: the bulbs go with it', async () => {
    await openPage();
    expect(document.getElementById('bulbs')).not.toBeNull();
    await vi.waitFor(() => expect(document.getElementById('street-pic')).toBeNull(), { timeout: 5000 });
    expect(document.getElementById('bulbs')).toBeNull();
  });

  it('tells the worker that the build runs only once the game is in too: an older one that plays stays in the cache', async () => {
    let ran = (): boolean => true;
    vi.doMock('../../src/ui/core/appUpdate', async (original) => ({
      ...(await original<object>()),
      createAppUpdate: (h: { ran(): boolean }) => {
        ran = () => h.ran();
        return { start: async () => undefined };
      },
    }));
    try {
      const game = holdGame();
      await loadPage();
      expect(ran()).toBe(false);
      await shown();
      expect(ran()).toBe(false);
      game.open();
      await sceneReady();
      expect(ran()).toBe(true);
    } finally {
      vi.doUnmock('../../src/ui/core/appUpdate');
    }
  });

  it('a tap that waits is dropped when it fails; Thử lại does not open the shop by itself', async () => {
    holdGame(1).open();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    saveGame(openDay(), '1', localStorage);
    await loadPage();
    button('continue').click();
    await failed();
    expect(button('continue').classList.contains('is-entering')).toBe(false);
    document.querySelector<HTMLElement>('.w-menu [data-component="code"] button')!.click();
    await sceneReady();
    await run(5);
    expect(moving()).toBe(false);
    button('continue').click();
    expect(moving()).toBe(true);
    await run(80);
  });

  it('Quán khác opens although the 3D scene failed', async () => {
    vi.doMock('../../src/render/scene', () => ({
      createWorld: () => {
        throw new Error('no WebGL');
      },
    }));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    saveGame(openDay(), '1', localStorage);
    await loadPage();
    await vi.waitFor(async () => {
      await run(1);
      expect(document.querySelector<HTMLElement>('.w-menu [data-component="world"]')!.hidden).toBe(false);
    });
    button('load').click();
    await vi.waitFor(async () => {
      await run(1);
      expect(document.querySelector('.ui-screen:not([hidden]) .w-menu')).toBeNull();
    });
  });

  it('after Nhận hàng, a game chunk that fails leaves the menu on the page, by day', async () => {
    holdGame(9).open();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    saveGame(openDay(), '1', localStorage);
    leaveMark({ slot: lineSlot('1'), from: '0.0.1', paused: true });
    await loadPage('is-dawn is-evening');
    await failed();
    expect(document.querySelector('.ui-screen:not([hidden]) .w-menu')).not.toBeNull();
    expect(document.getElementById('street')!.classList.contains('is-evening')).toBe(false);
    expect(moving()).toBe(false);
  });

  it.each([
    ['comes in', 0],
    ['fails', 9],
  ])('on a repeat visit the files are in the Service Worker: the scene waits until it %s', async (_what, fails) => {
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { controller: {} } });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const game = holdGame(fails);
      saveGame(openDay(), '1', localStorage);
      await loadPage();
      if (!fails) {
        await run(20);
        expect(performance.getEntriesByName('cst:world')).toHaveLength(0);
        game.open();
      }
      await shown();
      await vi.waitFor(async () => {
        await run(1);
        expect(gate!.ready).toBe(!fails);
        expect(document.querySelector<HTMLElement>('.w-menu [data-component="code"]')!.hidden).toBe(!fails);
      });
    } finally {
      Reflect.deleteProperty(navigator, 'serviceWorker');
    }
  });

  it('Quán khác, pressed while the scene loads, asks for it at once and opens', async () => {
    let build = (): void => undefined;
    const slow = new Promise<void>((resolve) => (build = resolve));
    vi.doMock('../../src/render/scene', () => ({ createWorld: () => Object.assign(Object.create(createWorld()) as World, { prepare: () => slow }) }));
    saveGame(openDay(), '1', localStorage);
    await loadPage();
    button('load').click();
    await vi.waitFor(
      async () => {
        await run(1);
        expect(document.querySelector('.ui-screen:not([hidden]) .w-menu')).toBeNull();
      },
      { timeout: 30_000, interval: 5 },
    );
    expect(performance.getEntriesByName('cst:world')).toHaveLength(0);
    build();
    await sceneReady();
  });

  it('a chunk that fails says so, and Thử lại asks for it again without building the scene twice', async () => {
    let built = 0;
    vi.doMock('../../src/render/scene', () => ({
      createWorld: () => {
        built++;
        return createWorld();
      },
    }));
    const game = holdGame(1);
    game.open();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await loadPage();
    await shown();
    const row = (): HTMLElement => document.querySelector<HTMLElement>('.w-menu [data-component="code"]')!;
    await vi.waitFor(async () => {
      await run(1);
      expect(row().hidden).toBe(false);
    });
    expect(gate!.ready).toBe(false);
    row().querySelector('button')!.click();
    await sceneReady();
    expect(game.asked()).toBeGreaterThan(1);
    expect(built).toBe(1);
  });
});

describe('main.ts while a newer build waits (#265)', () => {
  const street = (): HTMLElement => document.getElementById('street')!;
  let host: { onReady(): void };
  let sizes: (() => void)[] = [];
  /** The cards of the menu and of the night measure themselves. */
  const measure = (): void => sizes.forEach((f) => f());

  beforeEach(() => {
    sizes = [];
    vi.doMock('../../src/ui/core/appUpdate', async (original) => ({
      ...(await original<object>()),
      createAppUpdate: (h: typeof host) => {
        host = h;
        return { start: async () => undefined, apply: () => undefined, takeLatest: () => undefined, notes: async () => undefined, kept: async () => true, reachable: async () => true, recover: async () => undefined };
      },
    }));
    vi.stubGlobal('ResizeObserver', class {
      constructor(f: () => void) {
        sizes.push(f);
      }
      observe(): void {}
      disconnect(): void {}
    });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.closest('[hidden]') ? 0 : this.matches('.w-menu') ? 300 : this.matches('.w-delivery') ? 402 : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return this.matches('.w-menu .menu-status') ? -70 : 0;
    });
  });
  afterEach(() => void vi.doUnmock('../../src/ui/core/appUpdate'));

  it('its box stands behind the menu, and the street makes room for the card with its line until the shop opens', async () => {
    await openPage(openDay());
    measure();
    await run(1);
    expect(pose()!.box).toBe(false);
    expect(street().classList.contains('has-box')).toBe(false);
    host.onReady();
    await run(1);
    expect(pose()!.box).toBe(true);
    expect(street().classList.contains('has-box')).toBe(true);
    expect(street().style.getPropertyValue('--night-card')).toBe('370px');
    button('continue').click();
    expect(street().classList.contains('has-box')).toBe(false);
    expect(street().style.getPropertyValue('--night-card')).toBe('');
    await run(80);
  });

  it('makes no room on the still picture, which has no box; the scene that comes with Thử lại brings both', async () => {
    let fail = true;
    vi.doMock('../../src/render/scene', () => ({
      createWorld: () => {
        if (fail) throw new Error('no WebGL');
        return createWorld();
      },
    }));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    saveGame(openDay(), '1', localStorage);
    await loadPage();
    const row = (): HTMLElement => document.querySelector<HTMLElement>('.w-menu [data-component="world"]')!;
    await vi.waitFor(async () => {
      await run(1);
      expect(row().hidden).toBe(false);
    });
    host.onReady();
    measure();
    expect(street().classList.contains('has-box')).toBe(false);
    expect(street().style.getPropertyValue('--night-card')).toBe('');
    fail = false;
    row().querySelector('button')!.click();
    await sceneReady();
    // The card has the size it had: nothing measures it again.
    expect(street().classList.contains('has-box')).toBe(true);
    expect(street().style.getPropertyValue('--night-card')).toBe('370px');
  });

  it('the night has the box, in a shop that stands still in the evening; Để mai goes in from there', async () => {
    const s = Object.assign(openDay(), { phase: 'report', minute: 1200 });
    await openPage(s);
    host.onReady();
    button('continue').click();
    await run(2);
    document.querySelector<HTMLButtonElement>('.rpt-layer [data-action="next-day"]')!.click();
    await run(3);
    measure();
    world.states = [];
    world.poses = [];
    await run(30);
    expect(world.poses.length).toBeGreaterThan(0);
    for (const p of world.poses as Pose[]) expect(p).toMatchObject({ k: 0, box: true, still: true });
    // `paused` is what lets the renderer rest (render-gate.test.ts); 18:30 is the evening of the picture.
    expect(world.states.length).toBeGreaterThan(0);
    for (const x of world.states) expect(x).toMatchObject({ paused: true, minute: 1110, shopName: 'Quán Mây' });
    expect(street().style.getPropertyValue('--night-card')).toBe('402px');
    await new Promise((r) => setTimeout(r, 420)); // CARD_GUARD_MS
    document.querySelector<HTMLButtonElement>('.w-delivery [data-action="update-later"]')!.click();
    expect(moving()).toBe(true);
    expect(street().style.getPropertyValue('--night-card')).toBe('');
    await run(80);
    expect(pose()).toBeNull();
    expect(world.states.at(-1)).toMatchObject({ day: 2, phase: 'preparation' });
  });
});

describe('main.ts on the way in', () => {
  it('a saved day waits for the camera, which takes 1.2 s; then it runs', async () => {
    await openPage(openDay());
    button('continue').click();
    expect(moving()).toBe(true);
    await run(66); // 1.1 s
    expect(moving()).toBe(true);
    const now = world.states.at(-1)!;
    expect([now.shopName, now.minute, now.tickAccumulator]).toEqual(['Quán Mây', 450, 0]);
    await run(12); // 1.3 s
    expect(moving()).toBe(false);
    expect(world.poses.at(-1)).toBeNull();
    await run(60);
    expect(world.states.at(-1)!.minute + world.states.at(-1)!.tickAccumulator).toBeGreaterThan(450);
  });

  it('a new shop takes 2.35 s, and the HUD has the focus at the end', async () => {
    await openPage();
    button('open-shop').click();
    await run(120);
    expect(moving()).toBe(true);
    await run(30);
    expect(moving()).toBe(false);
    expect(focused()?.closest('.hud')).not.toBeNull();
  });

  it.each([
    [
      'a tap',
      () => {
        for (const type of ['pointerdown', 'click']) document.body.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }));
      },
    ],
    ['a lost WebGL context', () => document.getElementById('scene')!.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))],
  ])('%s ends the move at once', async (_, end) => {
    await openPage();
    button('open-shop').click();
    await run(10);
    expect(moving()).toBe(true);
    end();
    expect(moving()).toBe(false);
  });

  it('a tab hidden on the way ends the move, and the focus stays in Tạm dừng', async () => {
    await openPage();
    button('open-shop').click();
    await run(10);
    expect(moving()).toBe(true);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await run(5);
    expect(moving()).toBe(false);
    expect(focused()?.closest('.ui-screen')).not.toBeNull();
  });

  it('a save in the day report opens on the report at once, with the focus in it', async () => {
    const s = openDay();
    s.phase = 'report';
    await openPage(s);
    button('continue').click();
    expect(moving()).toBe(false);
    await run(5);
    expect(focused()?.closest('.hud') ?? null).toBeNull();
    expect(focused()?.textContent).toContain('Sang ngày mới');
  });

  it('taken in Tạm dừng, the save opens there: the clock does not run (#265)', async () => {
    const s = openDay();
    s.branchId = 'abc12345';
    saveGame(s, lineSlot('abc12345'), localStorage);
    leaveMark({ slot: lineSlot('abc12345'), from: '0.0.1', paused: true }, sessionStorage);
    await openPage();
    // No way in under the open screen.
    expect(moving()).toBe(false);
    expect(pose()).toBeNull();
    await run(200);
    expect(document.querySelector('.w-pause')!.closest('[hidden]')).toBeNull();
    expect(world.states.at(-1)).toMatchObject({ minute: 450, tickAccumulator: 0, paused: true });
  });

  it('after a reload for an update the save opens by itself, with its name on the sign and the way in (#265)', async () => {
    const s = openDay();
    s.branchId = 'abc12345';
    saveGame(s, lineSlot('abc12345'), localStorage);
    leaveMark({ slot: lineSlot('abc12345'), from: '0.0.1' }, sessionStorage);
    await openPage();
    expect(world.states[0]!.shopName).toBe('Quán Mây');
    expect(world.states.every((x) => x.shopName === 'Quán Mây')).toBe(true);
    expect(moving()).toBe(true);
    await run(80);
    expect(moving()).toBe(false);
    expect(world.states.at(-1)!.shopName).toBe('Quán Mây');
  });

  describe('after "Nhận hàng" at the end of a day (#265)', () => {
    /** The day that was saved for the reload, and the mark. */
    function leaveNight(): void {
      const s = Object.assign(openDay(), { phase: 'report', minute: 1200, branchId: 'abc12345' });
      saveGame(s, lineSlot('abc12345'), localStorage);
      leaveMark({ slot: lineSlot('abc12345'), from: '0.0.1', next: true, card: 402 }, sessionStorage);
    }
    const street = (): HTMLElement => document.getElementById('street')!;

    it('the next day opens over the evening picture, by daylight from the first frame on', async () => {
      leaveNight();
      await openPage(undefined, 'is-dawn is-evening');
      expect(moving()).toBe(true);
      expect(world.states.map((s) => s.minute).filter((m) => m >= 1065)).toEqual([]);
      expect(world.poses.every((p) => !(p as { box?: boolean } | null)?.box)).toBe(true);
      await run(80);
      expect(moving()).toBe(false);
      expect([world.states.at(-1)!.day, world.states.at(-1)!.phase]).toEqual([2, 'preparation']);
      // Never the menu: the dawn goes on under the scene as it fades in.
      expect(street().classList.contains('is-day')).toBe(false);
    });

    it('a scene that fails shows the menu before the street by day, in its place and with no box', async () => {
      leaveNight();
      vi.doMock('../../src/render/scene', () => ({
        createWorld: () => {
          throw new Error('no WebGL');
        },
      }));
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      await loadPage('is-dawn is-evening');
      street().style.setProperty('--night-card', '402px');
      expect(street().className).toBe('is-dawn is-evening');
      await vi.waitFor(
        async () => {
          await run(1);
          expect(street().className).toBe('is-day');
        },
        { timeout: 30_000, interval: 5 },
      );
      expect(street().style.getPropertyValue('--night-card')).toBe('');
      expect(button('continue')).not.toBeNull();
    });
  });
});
