import { DirectionalLight, Scene } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POSE_EPSILON, RenderGate, type GateFrame } from '../../src/render/scene/renderGate';
import { dispatch } from '../../src/sim';
import { createNewGame } from '../../src/sim/state';
import { buyUpgrade } from '../../src/sim/upgrades';
import { DEFAULT_ZOOM, homeZoom } from '../../src/render/scene/camera';
import { ShopView } from '../../src/render/scene/shop';
import type { GameState } from '../../src/sim/types';

// #111: behind the Tạm dừng screen nothing in the shop moves, so the scene is
// drawn once and then only when it changes, not 60 times a second.

const still = [1, 2, 3];
const frame = (frozen: boolean, extra: Partial<GateFrame> = {}): GateFrame => ({ frozen, pose: still, moving: false, ...extra });
const count = (gate: RenderGate, frames: GateFrame[]): number => frames.filter((f) => gate.shouldDraw(f)).length;

describe('RenderGate', () => {
  it('draws every frame while the shop runs', () => {
    expect(count(new RenderGate(), Array.from({ length: 60 }, () => frame(false)))).toBe(60);
  });

  it('draws the first paused frame, then nothing while the camera and the scene stay still', () => {
    const gate = new RenderGate();
    expect(count(gate, [frame(false), frame(false)])).toBe(2);
    expect(count(gate, Array.from({ length: 600 }, () => frame(true)))).toBe(1);
  });

  it('draws when the game is paused from the first frame (a save loaded paused)', () => {
    expect(count(new RenderGate(), Array.from({ length: 10 }, () => frame(true)))).toBe(1);
  });

  it('draws a paused frame when the camera pose changes, once per change', () => {
    const gate = new RenderGate();
    gate.shouldDraw(frame(true));
    expect(gate.shouldDraw(frame(true, { pose: [1, 2, 3.5] }))).toBe(true);
    expect(gate.shouldDraw(frame(true, { pose: [1, 2, 3.5] }))).toBe(false);
    expect(gate.shouldDraw(frame(true, { pose: [1, 2, 3] }))).toBe(true);
    expect(gate.shouldDraw(frame(true, { pose: [1, 2] }))).toBe(true);
    expect(gate.shouldDraw(frame(true, { pose: [1, 2, 3] }))).toBe(true);
  });

  it('ignores the last sub-pixel steps of camera damping, but not their sum', () => {
    const gate = new RenderGate();
    gate.shouldDraw(frame(true));
    const tiny = POSE_EPSILON / 4;
    expect(gate.shouldDraw(frame(true, { pose: [1, 2, 3 + tiny] }))).toBe(false);
    expect(gate.shouldDraw(frame(true, { pose: [1, 2, 3 + 3 * tiny] }))).toBe(false);
    expect(gate.shouldDraw(frame(true, { pose: [1, 2, 3 + 5 * tiny] }))).toBe(true);
    expect(gate.shouldDraw(frame(true, { pose: [1, 2, Number.NaN] }))).toBe(true);
  });

  it('draws a paused frame while something still eases out', () => {
    const gate = new RenderGate();
    gate.shouldDraw(frame(true));
    expect(count(gate, [frame(true, { moving: true }), frame(true, { moving: true }), frame(true), frame(true)])).toBe(2);
  });

  it('draws the next paused frame after invalidate() (resize, quality, settings), once', () => {
    const gate = new RenderGate();
    gate.shouldDraw(frame(true));
    gate.invalidate();
    expect(count(gate, [frame(true), frame(true), frame(true)])).toBe(1);
  });

  it('draws again at once when the game resumes, and once more on the next pause', () => {
    const gate = new RenderGate();
    count(gate, [frame(true), frame(true)]);
    expect(gate.shouldDraw(frame(false))).toBe(true);
    expect(count(gate, [frame(true), frame(true)])).toBe(1);
  });
});

/** A 2D context that accepts every call, enough for the tag and sign drawing. */
function fakeCanvas(): unknown {
  // Every method returns the context again (gradients, measureText), which has a width.
  const ctx: object = new Proxy({}, { get: (_t, k) => (k === 'width' ? 10 : typeof k === 'string' ? () => ctx : undefined), set: () => true });
  return { width: 0, height: 0, style: {}, getContext: () => ctx };
}

/** Event target that keeps its listeners, so the test can send events. */
function target<T extends object>(extra: T): T & { send(type: string, e?: object): void; addEventListener(type: string, fn: (e: object) => void): void; removeEventListener(): void } {
  const listeners = new Map<string, ((e: object) => void)[]>();
  return Object.assign(extra, {
    addEventListener: (type: string, fn: (e: object) => void) => listeners.set(type, [...(listeners.get(type) ?? []), fn]),
    removeEventListener: () => undefined,
    send: (type: string, e: object = {}) => listeners.get(type)?.forEach((fn) => fn({ preventDefault: () => undefined, ...e })),
  });
}

describe('World.update with the game paused (#111)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock('../../src/render/scene/renderer');
    vi.resetModules();
  });

  async function world(width = 800, height = 600) {
    const shadowMap = { needsUpdate: false };
    let shadowDraws = 0;
    /** Meshes of the people that cast into the still shadow map. */
    let peopleCast = 0;
    // As three does: a draw takes the request for the still shadow map.
    const render = vi.fn((...args: unknown[]) => {
      if (shadowMap.needsUpdate) {
        shadowDraws++;
        (args[0] as Scene).getObjectByName('actors')!.traverse((o) => void (peopleCast += o.castShadow ? 1 : 0));
      }
      shadowMap.needsUpdate = false;
    });
    let onResize: ((w: number, h: number) => void) | null = null;
    const setQuality = vi.fn();
    vi.resetModules();
    vi.doMock('../../src/render/scene/renderer', async (importOriginal) => ({
      ...(await importOriginal<typeof import('../../src/render/scene/renderer')>()),
      createRenderer: () => ({
        scene: new Scene(),
        sun: new DirectionalLight(),
        renderer: { render, shadowMap },
        quality: 'medium',
        setQuality,
        onResize: (fn: (w: number, h: number) => void) => {
          onResize = fn;
          fn(width, height);
        },
        dispose: () => undefined,
      }),
    }));
    const win = target({});
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', { createElement: () => fakeCanvas() });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const canvas = target({ clientWidth: width, clientHeight: height, getBoundingClientRect: () => ({ left: 0, top: 0, width, height }) });
    const { createWorld } = await import('../../src/render/scene');
    const w = createWorld(canvas as unknown as HTMLCanvasElement, { quality: 'medium' });
    return { w, render, shadowDraws: () => shadowDraws, peopleCast: () => peopleCast, canvas, win, resize: (width: number, height: number) => onResize?.(width, height) };
  }

  function game(): GameState {
    const state = createNewGame('Quán thử', 'normal', 7);
    // Open for business with people in the shop, as when the player pauses mid-day.
    dispatch(state, { type: 'start_day' });
    return state;
  }

  /** Runs `n` frames 16 ms apart; returns how many drew. */
  function frames(w: { update(s: GameState, a: number): void }, render: ReturnType<typeof vi.fn>, state: GameState, n: number): number {
    const before = render.mock.calls.length;
    for (let i = 0; i < n; i++) {
      vi.advanceTimersByTime(16);
      w.update(state, state.tickAccumulator);
    }
    return render.mock.calls.length - before;
  }

  it('draws every frame while playing, about once over 10 s of pause, and at once on resume', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render } = await world();
      const state = game();
      // Let the camera and the walls settle from the first layout.
      expect(frames(w, render, state, 120)).toBe(120);
      dispatch(state, { type: 'set_paused', paused: true });
      expect(frames(w, render, state, 600)).toBeLessThanOrEqual(2);
      expect(frames(w, render, state, 600)).toBe(0);
      dispatch(state, { type: 'set_paused', paused: false });
      expect(frames(w, render, state, 3)).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('draws one frame when an object of a guest is put away or out while paused (#257)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render } = await world();
      const state = game();
      state.namedGuests = { suong: { visits: 3, good: 3, last: 'good', item: 'latte', lastDay: 1, nextDay: 5, gift: 1 } };
      frames(w, render, state, 120);
      dispatch(state, { type: 'set_paused', paused: true });
      frames(w, render, state, 600);
      expect(frames(w, render, state, 60)).toBe(0);
      state.namedGuests.suong!.away = true;
      expect(frames(w, render, state, 60)).toBe(1);
      delete state.namedGuests.suong!.away;
      expect(frames(w, render, state, 60)).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps drawing a purchase sparkle that is still flying when the game pauses, then stops', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render } = await world();
      const state = game();
      state.money = 1_000_000_000;
      frames(w, render, state, 120);
      expect(buyUpgrade(state, 'better_machine').ok).toBe(true);
      frames(w, render, state, 2);
      dispatch(state, { type: 'set_paused', paused: true });
      // The 0.9 s sparkle finishes on screen instead of freezing mid-air.
      expect(frames(w, render, state, 30)).toBe(30);
      frames(w, render, state, 60);
      expect(frames(w, render, state, 60)).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('redraws a paused frame while a wall still rises after the camera has stopped', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render } = await world();
      const state = game();
      frames(w, render, state, 120);
      dispatch(state, { type: 'set_paused', paused: true });
      frames(w, render, state, 10);
      // Turn to just short of where the right wall (normal +x) stops facing the
      // camera (sin yaw = 0.25, shop.ts WALL_FACING_DOT). The camera eases in
      // and its pose stops changing visibly before the yaw crosses that line;
      // then the wall rises for about a second with the camera still.
      w.rotateCamera(Math.asin(0.25) - 1e-8 - Math.PI / 4);
      frames(w, render, state, 150);
      expect(frames(w, render, state, 120)).toBeGreaterThan(30);
      expect(frames(w, render, state, 60)).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('redraws a paused frame when the shop is rebuilt (an upgrade with no sparkle)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render } = await world();
      const state = game();
      state.money = 1_000_000_000;
      // Reduced motion: no sparkle, so only the rebuild says the picture changed.
      w.setReducedMotion(true);
      frames(w, render, state, 120);
      dispatch(state, { type: 'set_paused', paused: true });
      frames(w, render, state, 10);
      expect(buyUpgrade(state, 'tables').ok).toBe(true);
      expect(frames(w, render, state, 1)).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('draws the still shadow map only when the shop, a wall, the quality or the context changes, or six game minutes pass (#264)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render, canvas, shadowDraws, peopleCast } = await world();
      const state = game();
      state.money = 1_000_000_000;
      w.setReducedMotion(true);
      frames(w, render, state, 120);
      const during = (n: number, change: () => void): number => {
        const before = shadowDraws();
        change();
        frames(w, render, state, n);
        return shadowDraws() - before;
      };
      expect(during(300, () => undefined), 'nothing changed').toBe(0);
      expect(during(60, () => (state.minute += 5.9))).toBe(0);
      expect(during(60, () => (state.minute += 0.2)), 'six minutes').toBe(1);
      expect(during(60, () => expect(buyUpgrade(state, 'tables').ok).toBe(true)), 'layout').toBe(1);
      expect(during(60, () => (state.namedGuests = { suong: { visits: 3, good: 3, last: 'good', item: 'latte', lastDay: 1, nextDay: 5, gift: 1 } })), 'an object of a guest').toBe(1);
      expect(during(60, () => w.setStylePreview('wall', 'wall_brick')), 'a colour').toBe(0);
      expect(during(60, () => canvas.send('webglcontextrestored')), 'context').toBe(1);
      expect(during(60, () => w.rotateCamera(0.05)), 'camera, no wall').toBe(0);
      expect(during(60, () => w.setQuality('low')), 'low').toBe(0);
      expect(during(60, () => (state.minute += 30)), 'low, later').toBe(0);
      expect(during(60, () => w.setQuality('medium')), 'medium').toBe(1);
      // Paused, half a turn: drawn with each step of the walls, then no more.
      dispatch(state, { type: 'set_paused', paused: true });
      expect(during(300, () => w.rotateCamera(Math.PI)), 'walls').toBeGreaterThan(10);
      expect(during(300, () => undefined), 'walls at rest').toBe(0);
      expect(peopleCast()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens a short landscape phone at the home zoom of its size (UX-502)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render } = await world(844, 390);
      const state = game();
      frames(w, render, state, 1);
      const zoom = (): number => (render.mock.calls.at(-1)![1] as { zoom: number }).zoom;
      expect(homeZoom(844, 390)).not.toBe(DEFAULT_ZOOM);
      expect(zoom()).toBeCloseTo(homeZoom(844, 390), 6);
      // The first layout snapped there; it stays once the camera has settled.
      frames(w, render, state, 120);
      expect(zoom()).toBeCloseTo(homeZoom(844, 390), 6);
    } finally {
      vi.useRealTimers();
    }
  });

  it('redraws a paused frame on resize, quality, reduced motion, style preview, a restored context and camera input', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render, canvas, win, resize } = await world();
      const state = game();
      frames(w, render, state, 120);
      dispatch(state, { type: 'set_paused', paused: true });
      frames(w, render, state, 120);
      const after = (what: string, change: () => void): number => {
        change();
        const n = frames(w, render, state, 1);
        // Whatever eased out (camera damping, walls) has stopped five seconds later.
        frames(w, render, state, 300);
        expect(frames(w, render, state, 10), what).toBe(0);
        return n;
      };
      expect(after('resize', () => resize(640, 480))).toBe(1);
      expect(after('quality', () => w.setQuality('low'))).toBe(1);
      expect(after('reduced motion', () => w.setReducedMotion(true))).toBe(1);
      expect(after('style preview', () => w.setStylePreview('wall', 'wall_brick'))).toBe(1);
      expect(after('context restored', () => canvas.send('webglcontextrestored'))).toBe(1);
      expect(after('rotate', () => w.rotateCamera(0.5))).toBe(1);
      expect(after('reset camera', () => w.resetCamera())).toBe(1);
      // A tap of the rotate key: turns, eases out, then the drawing stops again.
      expect(
        after('rotate key', () => {
          win.send('keydown', { code: 'KeyE', key: 'e', target: {} });
          frames(w, render, state, 5);
          win.send('keyup', { code: 'KeyE', key: 'e', target: {} });
        }),
      ).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('ShopView.wallsMoving', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is true while a wall eases after the camera turns, false once it has settled', () => {
    vi.stubGlobal('document', { createElement: () => fakeCanvas() });
    const shop = new ShopView(new Scene(), 'medium');
    const state = createNewGame('Quán thử', 'normal', 7);
    shop.update(state, 0, 0, Math.PI / 4);
    expect(shop.wallsMoving, 'first layout snaps').toBe(true);
    shop.update(state, 0, 1 / 60, Math.PI / 4);
    expect(shop.wallsMoving).toBe(false);
    // Half a turn: the lowered walls rise and the far ones lower.
    let moving = 0;
    for (let i = 0; i < 180; i++) {
      shop.update(state, 0, 1 / 60, Math.PI / 4 + Math.PI);
      if (shop.wallsMoving) moving++;
      else break;
    }
    expect(moving).toBeGreaterThan(10);
    expect(moving).toBeLessThan(180);
    shop.update(state, 0, 1 / 60, Math.PI / 4 + Math.PI);
    expect(shop.wallsMoving).toBe(false);
  });
});
