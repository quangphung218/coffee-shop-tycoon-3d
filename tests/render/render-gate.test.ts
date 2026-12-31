import { BufferGeometry, DirectionalLight, InstancedBufferGeometry, InstancedMesh, Matrix4, Scene, Vector3, type InterleavedBufferAttribute, type Mesh, type MeshBasicMaterial, type OrthographicCamera } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Quality } from '../../src/save/settings';
import { POSE_EPSILON, RenderGate, type GateFrame } from '../../src/render/scene/renderGate';
import { createNightScene } from '../../src/game';
import { dispatch, step } from '../../src/sim';
import { createNewGame } from '../../src/sim/state';
import { buyUpgrade, getShopLayout } from '../../src/sim/upgrades';
import { DEFAULT_YAW, DEFAULT_ZOOM, homeZoom } from '../../src/render/scene/camera';
import { BACK_COUNTER_HEIGHT } from '../../src/render/scene/equipment';
import { ShopView } from '../../src/render/scene/shop';
import { buildingLots } from '../../src/render/street/layout';
import { ensureRetention } from '../../src/sim/retention';
import type { GameState } from '../../src/sim/types';
import { modelsFile } from './models-file';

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

/** Trees and lamps (street/index.ts `uncast` leaves them out). */
const STREET_STILL = 2;

/** The contact shadows load after the first frame. */
async function groundLoaded(): Promise<void> {
  await vi.dynamicImportSettled();
  await Promise.resolve();
}

describe('World.update with the game paused (#111)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock('../../src/render/scene/renderer');
    vi.resetModules();
  });

  async function world(width = 800, height = 600, quality: Quality = 'medium') {
    const shadowMap = { needsUpdate: false };
    const sun = new DirectionalLight();
    let scene!: Scene;
    let shadowDraws = 0;
    /** Meshes of the people, and of the people, cars and buildings outside, that cast into the still shadow map. */
    let peopleCast = 0;
    let streetCast = 0;
    // As three does: a draw takes the request for the still shadow map.
    const render = vi.fn((..._args: unknown[]) => {
      if (shadowMap.needsUpdate) {
        shadowDraws++;
        const count = (name: string): number => {
          let n = 0;
          scene.getObjectByName(name)!.traverseVisible((o) => void (n += o.castShadow ? 1 : 0));
          return n;
        };
        peopleCast += count('actors');
        // The trees and the lamps stand still, so they stay.
        streetCast += count('street') - STREET_STILL;
      }
      shadowMap.needsUpdate = false;
    });
    const compileAsync = vi.fn(() => Promise.resolve());
    let onResize: ((w: number, h: number) => void) | null = null;
    const setQuality = vi.fn();
    vi.resetModules();
    vi.doMock('../../src/render/scene/renderer', async (importOriginal) => ({
      ...(await importOriginal<typeof import('../../src/render/scene/renderer')>()),
      createRenderer: () => ({
        scene: (scene = new Scene()),
        sun,
        renderer: { render, shadowMap, compileAsync },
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
    const canvas = target({ style: { cursor: '' }, clientWidth: width, clientHeight: height, getBoundingClientRect: () => ({ left: 0, top: 0, width, height }) });
    const { createWorld } = await import('../../src/render/scene');
    const w = createWorld(canvas as unknown as HTMLCanvasElement, { quality });
    return { w, render, scene, sun, compileAsync, shadowDraws: () => shadowDraws, peopleCast: () => peopleCast, streetCast: () => streetCast, canvas, win, resize: (width: number, height: number) => onResize?.(width, height) };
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

  it('shows the hand and a ring where the mouse can serve someone, and neither elsewhere, for a finger or off the scene (QA-008)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render, scene, canvas } = await world();
      w.onCommand(() => undefined);
      const state = game();
      const table = state.tables[0]!;
      table.cash = 25000;
      frames(w, render, state, 120);
      const camera = render.mock.calls.at(-1)![1] as OrthographicCamera;
      const p = new Vector3(table.pos.x, 0.7, table.pos.z).project(camera);
      const at = { clientX: ((p.x + 1) / 2) * 800, clientY: ((1 - p.y) / 2) * 600 };
      const ring = scene.getObjectByName('hover-ring')!;
      const cursor = (): string => (canvas as unknown as { style: { cursor: string } }).style.cursor;
      const move = (to: { clientX: number; clientY: number }, pointerType = 'mouse'): void => {
        canvas.send('pointermove', { ...to, pointerType, pointerId: 1 });
        frames(w, render, state, 40);
      };
      expect([cursor(), ring.visible]).toEqual(['', false]);
      move(at, 'touch');
      expect([cursor(), ring.visible]).toEqual(['', false]);
      move(at);
      expect([cursor(), ring.visible]).toEqual(['pointer', true]);
      expect([ring.position.x, ring.position.z]).toEqual([table.pos.x, table.pos.z]);
      // The money is taken while the mouse rests there: nothing left to do.
      table.cash = 0;
      frames(w, render, state, 40);
      expect([cursor(), ring.visible]).toEqual(['', false]);
      table.cash = 25000;
      frames(w, render, state, 40);
      expect(cursor()).toBe('pointer');
      // The lawn, clear of the edge, where the camera pans.
      move({ clientX: 60, clientY: 60 });
      expect([cursor(), ring.visible]).toEqual(['', false]);
      move(at);
      expect(cursor()).toBe('pointer');
      canvas.send('pointerleave', { pointerType: 'mouse', pointerId: 1 });
      frames(w, render, state, 40);
      expect([cursor(), ring.visible]).toEqual(['', false]);
      // The ring takes no click and, at rest, no frame.
      dispatch(state, { type: 'set_paused', paused: true });
      frames(w, render, state, 200);
      expect(frames(w, render, state, 200)).toBe(0);
      // In a paused game nothing else moves: the ring asks for its own frames, to the last of its fade.
      const faded = ring as Mesh & { material: MeshBasicMaterial };
      let drawn = -1;
      render.mockImplementation(() => void (drawn = faded.material.opacity));
      move(at);
      expect([ring.visible, drawn]).toEqual([true, faded.material.opacity]);
      canvas.send('pointerleave', { pointerType: 'mouse', pointerId: 1 });
      frames(w, render, state, 200);
      expect([ring.visible, drawn]).toEqual([false, 0]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the ring under a guest to serve, and on the coffee machine with a drink to make (QA-008)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render, scene, canvas } = await world();
      w.onCommand(() => undefined);
      const state = game();
      // Nobody works here: the first guests stand in line.
      for (let i = 0; i < 240 && !state.customers.some((c) => c.state === 'queueing'); i++) step(state, 1);
      const guest = state.customers.find((c) => c.state === 'queueing')!;
      frames(w, render, state, 240);
      const ring = scene.getObjectByName('hover-ring')!;
      const cursor = (): string => (canvas as unknown as { style: { cursor: string } }).style.cursor;
      const over = (x: number, y: number): void => {
        canvas.send('pointermove', { clientX: x, clientY: y, pointerType: 'mouse', pointerId: 1 });
        frames(w, render, state, 40);
      };
      const onScreen = (p: Vector3): { x: number; y: number } => {
        const at = p.clone().project(render.mock.calls.at(-1)![1] as OrthographicCamera);
        return { x: ((at.x + 1) / 2) * 800, y: ((1 - at.y) / 2) * 600 };
      };
      // The point over the head of the guest, then a metre down.
      const head = w.screenPoint({ kind: 'customer', id: guest.id })!;
      over(head.x, head.y + head.perMetre);
      expect([cursor(), ring.visible]).toEqual(['pointer', true]);
      expect(onScreen(ring.position).x).toBeCloseTo(head.x, 0);
      expect(ring.position.y).toBeLessThan(0.1);

      const machine = getShopLayout(state).machines[0]!.pos;
      const order = { id: 9001, customerId: guest.id, itemId: 'espresso', status: 'pending' } as unknown as GameState['orders'][number];
      // The mocked draw leaves out what three does first.
      scene.updateMatrixWorld();
      const top = onScreen(new Vector3(machine.x, BACK_COUNTER_HEIGHT + 0.25, machine.z));
      over(top.x, top.y);
      expect(ring.visible).toBe(false);
      state.orders.push(order);
      frames(w, render, state, 40);
      expect([cursor(), ring.visible]).toEqual(['pointer', true]);
      expect([ring.position.x, ring.position.z]).toEqual([machine.x, machine.z]);
      expect(ring.position.y).toBeGreaterThan(BACK_COUNTER_HEIGHT);
    } finally {
      vi.useRealTimers();
    }
  });

  describe('houses that stand before the shop go down (QA-002)', () => {
    const lots = buildingLots().length;
    /** The largest shop but for its last `left` expansions, seen from 82°, and how high its houses stand (0: on the ground). */
    async function turned(left: number) {
      const { w, render, scene } = await world();
      const state = game();
      state.shopLevel = 10;
      const expand = (): void => {
        state.money = 1e9;
        ensureRetention(state).tickets = 99;
        expect(buyUpgrade(state, 'expand_area').ok).toBe(true);
      };
      for (let i = left; i < 4; i++) expand();
      const houses = scene.getObjectByName('street')!.children.find((o) => o instanceof InstancedMesh && o.count === lots) as InstancedMesh;
      const m = new Matrix4();
      const heights = (): number[] => Array.from({ length: lots }, (_, i) => (houses.getMatrixAt(i, m), m.elements[13]!));
      frames(w, render, state, 240);
      const before = Math.min(...heights());
      w.rotateCamera((82 * Math.PI) / 180 - DEFAULT_YAW);
      frames(w, render, state, 600);
      return { w, render, state, expand, heights, before };
    }

    it('when the camera turns', async () => {
      vi.useFakeTimers({ toFake: ['performance'] });
      try {
        const { heights, before } = await turned(0);
        expect(before).toBeGreaterThan(-0.6);
        expect(Math.min(...heights())).toBeLessThan(-1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('all the way in a paused game, which draws only what changes', async () => {
      vi.useFakeTimers({ toFake: ['performance'] });
      try {
        const { w, render, state, expand, heights } = await turned(1);
        dispatch(state, { type: 'set_paused', paused: true });
        frames(w, render, state, 200);
        const start = heights();
        let drawn: number[] = [];
        render.mockImplementation(() => void (drawn = heights()));
        // The camera stands still; only the houses move.
        expand();
        frames(w, render, state, 400);
        expect(heights()).not.toEqual(start);
        expect(drawn).toEqual(heights());
        expect(frames(w, render, state, 60)).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('and the Blender models (#266)', () => {
    /** Stands in for the network; `answer` is what every request gets. */
    function network(answer: () => Promise<unknown>): ReturnType<typeof vi.fn> {
      const fetch = vi.fn(answer);
      vi.stubGlobal('fetch', fetch);
      return fetch;
    }
    const good = async (): Promise<unknown> => ({ ok: true, arrayBuffer: async () => modelsFile() });
    const settled = async (): Promise<void> => {
      await vi.dynamicImportSettled();
      for (let i = 0; i < 20; i++) await Promise.resolve();
    };
    const chairs = (scene: Scene): BufferGeometry => {
      let found: BufferGeometry | null = null;
      scene.traverse((o) => {
        if (o instanceof InstancedMesh && o.geometry.userData.shadow) found = o.geometry;
      });
      return found!;
    };

    it('asks for nothing until loadModels(), then once, and draws a paused game again with a new shadow', async () => {
      vi.useFakeTimers({ toFake: ['performance'] });
      try {
        const fetch = network(good);
        const { w, render, scene, shadowDraws } = await world();
        const state = game();
        // The settings set the quality before the scene shows.
        w.setQuality('medium');
        frames(w, render, state, 120);
        await groundLoaded();
        frames(w, render, state, 120);
        dispatch(state, { type: 'set_paused', paused: true });
        frames(w, render, state, 60);
        await settled();
        expect(fetch).not.toHaveBeenCalled();
        expect(chairs(scene)).toBeNull();
        expect(frames(w, render, state, 60)).toBe(0);
        const shadows = shadowDraws();
        w.loadModels();
        w.loadModels();
        await settled();
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(String(fetch.mock.calls[0]![0])).toMatch(/shop-models.*\.glb/);
        expect(chairs(scene)).not.toBeNull();
        expect(frames(w, render, state, 60)).toBe(1);
        expect(shadowDraws()).toBe(shadows + 1);
      } finally {
        vi.useRealTimers();
      }
    });

    /** People in `group` in the hair of Blender: the only loose mesh with colours in its vertices and a Lambert material. */
    const combed = (scene: Scene, group: 'actors' | 'street'): number => {
      let n = 0;
      scene.getObjectByName(group)!.traverse((o) => {
        const m = o as Mesh & { isSkinnedMesh?: boolean };
        const mat = m.material as { type?: string; vertexColors?: boolean } | undefined;
        if (m.isMesh && !m.isSkinnedMesh && mat?.type === 'MeshLambertMaterial' && mat.vertexColors) n++;
      });
      return n;
    };

    it('gives guests, walkers and who comes later the new hair, once its shader is ready', async () => {
      network(good);
      const { w, scene, compileAsync } = await world();
      const state = game();
      // Guests by the first hour; more in the next.
      for (let i = 0; i < 90; i++) step(state, 1);
      expect(state.customers.length).toBeGreaterThan(0);
      w.update(state, 0);
      await groundLoaded();
      await settled();
      let ready!: () => void;
      const calls = compileAsync.mock.calls.length;
      compileAsync.mockImplementationOnce(() => new Promise<void>((r) => (ready = r)));
      w.loadModels();
      await settled();
      expect(compileAsync.mock.calls.length).toBe(calls + 1);
      expect([combed(scene, 'actors'), combed(scene, 'street')]).toEqual([0, 0]);
      expect(chairs(scene)).toBeNull();
      ready();
      await settled();
      const [guests, walkers] = [combed(scene, 'actors'), combed(scene, 'street')];
      expect(guests).toBeGreaterThan(0);
      expect(walkers).toBeGreaterThan(0);
      for (let i = 0; i < 90; i++) step(state, 1);
      w.update(state, 0);
      expect(combed(scene, 'actors')).toBeGreaterThan(guests);
      w.setQuality('low');
      expect([combed(scene, 'actors'), combed(scene, 'street')]).toEqual([0, 0]);
      w.setQuality('medium');
      expect(combed(scene, 'street')).toBe(walkers);
    });

    it('asks for no file at Thấp, and for it once the setting goes up', async () => {
      const fetch = network(good);
      const { w, scene } = await world(800, 600, 'low');
      w.update(game(), 0);
      w.loadModels();
      await settled();
      w.setQuality('low');
      await settled();
      expect(fetch).not.toHaveBeenCalled();
      w.setQuality('medium');
      await settled();
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(chairs(scene)).not.toBeNull();
      w.setQuality('low');
      expect(chairs(scene)).toBeNull();
      w.setQuality('high');
      await settled();
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(chairs(scene)).not.toBeNull();
    });

    it('keeps the chair at Thấp when the setting goes down while the file is on its way', async () => {
      let give!: (r: unknown) => void;
      network(() => new Promise((r) => (give = r)));
      const { w, scene } = await world();
      w.update(game(), 0);
      w.loadModels();
      await settled();
      w.setQuality('low');
      give(await good());
      await settled();
      expect(chairs(scene)).toBeNull();
      w.setQuality('medium');
      expect(chairs(scene)).not.toBeNull();
    });

    it.each([
      ['no network', async () => Promise.reject(new TypeError('Failed to fetch'))],
      ['a 404', async () => ({ ok: false, status: 404 })],
      ['a damaged file', async () => ({ ok: true, arrayBuffer: async () => modelsFile().slice(0, 5000) })],
      ['a page instead of the file', async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(300) })],
    ])('keeps the chairs from code with %s, and the game goes on', async (_, answer) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      network(answer);
      const { w, render, scene } = await world();
      const state = game();
      w.update(state, 0);
      w.loadModels();
      await settled();
      expect(warn).toHaveBeenCalledWith('models did not load', expect.any(Error));
      expect(error).not.toHaveBeenCalled();
      expect(chairs(scene)).toBeNull();
      expect(combed(scene, 'street')).toBe(0);
      const before = render.mock.calls.length;
      w.update(state, 0);
      expect(render.mock.calls.length).toBe(before + 1);
      vi.restoreAllMocks();
    });

    it('after a failed download the next change of the setting asks again', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const { w, scene } = await world();
      const bad = network(async () => Promise.reject(new TypeError('Failed to fetch')));
      w.update(game(), 0);
      w.loadModels();
      await settled();
      expect(bad).toHaveBeenCalledTimes(1);
      const fetch = network(good);
      w.setQuality('low');
      w.setQuality('medium');
      await settled();
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(chairs(scene)).not.toBeNull();
      vi.restoreAllMocks();
    });

    it('leaves a world alone that goes while the shader of the hair compiles', async () => {
      network(good);
      const { w, scene, compileAsync } = await world();
      w.update(game(), 0);
      await groundLoaded();
      await settled();
      let ready!: () => void;
      compileAsync.mockImplementationOnce(() => new Promise<void>((r) => (ready = r)));
      const mark = vi.spyOn(performance, 'mark');
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      w.loadModels();
      await settled();
      w.dispose();
      ready();
      await settled();
      // Nothing touches what is gone, so nothing fails either.
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
      expect(mark).not.toHaveBeenCalledWith('cst:models');
      expect(chairs(scene)).toBeNull();
      mark.mockRestore();
    });

    it('leaves a world that is gone alone', async () => {
      let give!: (r: unknown) => void;
      network(() => new Promise((r) => (give = r)));
      const { w, scene, compileAsync } = await world();
      const mark = vi.spyOn(performance, 'mark');
      w.update(game(), 0);
      w.loadModels();
      await settled();
      w.dispose();
      compileAsync.mockClear();
      give(await good());
      await settled();
      expect(compileAsync).not.toHaveBeenCalled();
      expect(mark).not.toHaveBeenCalledWith('cst:models');
      expect(chairs(scene)).toBeNull();
      mark.mockRestore();
    });
  });

  it('draws no bubble or tag through the roof on the way in, and all of them in the shop (#263)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render } = await world();
      const state = game();
      let sprites = 0;
      render.mockImplementation((scene) => {
        sprites = 0;
        (scene as Scene).traverseVisible((o) => void ('isSprite' in o && sprites++));
      });
      for (let i = 0; i < 780 && !state.customers.some((c) => c.state === 'queueing'); i++) step(state, 1);
      frames(w, render, state, 2);
      expect(sprites).toBeGreaterThan(0);
      const frame = { x: 400, y: 300, perMetre: 60 };
      w.setOpening({ k: 0, door: 0, grow: 1, frame });
      frames(w, render, state, 2);
      expect(sprites).toBe(0);
      w.setOpening({ k: 1, door: 1, grow: 1, frame });
      frames(w, render, state, 2);
      expect(sprites).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('at night, with a box at the door (#265), the street is drawn once, and once more for a new view', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render, scene } = await world();
      const night = createNightScene(game());
      const pose = (x: number, box = true): Parameters<typeof w.setOpening>[0] => ({ k: 0, door: 0, grow: 1, still: true, box, frame: { x, y: 300, perMetre: 60 } });
      /** main.ts hands the pose over every frame. */
      const stand = (n: number, x: number): number => {
        const before = render.mock.calls.length;
        for (let i = 0; i < n; i++) {
          w.setOpening(pose(x));
          frames(w, render, night, 1);
        }
        return render.mock.calls.length - before;
      };
      // The street has just come up: shadows and walls take their places.
      stand(120, 400);
      expect(stand(600, 400)).toBe(0);
      // The phone was turned.
      expect(stand(600, 500)).toBeGreaterThanOrEqual(1);
      expect(stand(600, 500)).toBe(0);
      let vehicles = 0;
      scene.traverseVisible((o) => void (/car|bike|vehicle|motor/i.test(o.name) && vehicles++));
      expect(vehicles).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('the first view is over the middle of the shop that opens, not of the one behind the menu (#263)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render } = await world();
      const eyes: number[] = [];
      render.mockImplementation((_, camera) => void eyes.push((camera as { position: { x: number } }).position.x));
      const small = game();
      frames(w, render, small, 2);
      const right = eyes.at(-1)!;
      const { w: other, render: draw } = await world();
      draw.mockImplementation((_, camera) => void eyes.push((camera as { position: { x: number } }).position.x));
      const big = game();
      Object.assign(big.upgrades, { expand_area: 2, outdoor_seating: 1 });
      other.setOpening({ k: 0, door: 0, grow: 1, frame: { x: 400, y: 300, perMetre: 60 } });
      frames(other, draw, big, 2);
      other.setOpening(null);
      frames(other, draw, small, 1);
      expect(eyes.at(-1)).toBeCloseTo(right, 5);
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
      const { w, render, canvas, shadowDraws, peopleCast, streetCast } = await world();
      const state = game();
      state.money = 1_000_000_000;
      w.setReducedMotion(true);
      frames(w, render, state, 1);
      await groundLoaded();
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
      const drawn = render.mock.calls.length;
      const walls = during(300, () => w.rotateCamera(Math.PI));
      expect(walls, 'walls').toBeGreaterThan(10);
      expect(walls, 'not with every frame of the turn').toBeLessThan((render.mock.calls.length - drawn) / 3);
      expect(during(300, () => undefined), 'walls at rest').toBe(0);
      expect(peopleCast()).toBe(0);
      expect(streetCast()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('draws the still shadow map again on the way in, and once more in the shop, without the roof (#263)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render, shadowDraws } = await world();
      const state = game();
      const frame = { x: 400, y: 300, perMetre: 60 };
      const during = (n: number, k: number | null): number => {
        const before = shadowDraws();
        w.setOpening(k === null ? null : { k, door: k, grow: 1, frame });
        frames(w, render, state, n);
        return shadowDraws() - before;
      };
      during(1, 0);
      await groundLoaded();
      during(120, 0);
      expect(during(60, 0), 'still on the street').toBe(0);
      // The walls of the shop stay where they are at one k: only the way in itself asks.
      during(60, 0.5);
      expect(during(40, 0.5), 'on the way in').toBe(10);
      during(60, 1);
      expect(during(1, null), 'the first frame in the shop').toBe(1);
      w.setReducedMotion(true);
      // Reduced motion goes straight from the street to the shop: the shadow of the roof must not stay.
      during(120, 0);
      expect(during(60, 0), 'on the street again').toBe(0);
      expect(during(1, null), 'without a way in').toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('draws the map of a wall that has just stopped while paused, not at the next change (#264)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render, shadowDraws, resize } = await world();
      const state = game();
      frames(w, render, state, 1);
      await groundLoaded();
      frames(w, render, state, 120);
      dispatch(state, { type: 'set_paused', paused: true });
      frames(w, render, state, 10);
      // As above: the camera is at rest before the wall is.
      w.rotateCamera(Math.asin(0.25) - 1e-8 - Math.PI / 4);
      frames(w, render, state, 400);
      const maps = shadowDraws();
      resize(640, 480);
      expect(frames(w, render, state, 10)).toBe(1);
      expect(shadowDraws()).toBe(maps);
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens without the shadows of Vừa, then lets them come in slowly, also while paused (#264)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render, scene, sun, shadowDraws } = await world();
      const state = game();
      const contacts = () => scene.getObjectByName('contact-shadows') as Mesh<InstancedBufferGeometry, MeshBasicMaterial> | undefined;
      frames(w, render, state, 3);
      expect(contacts()).toBeUndefined();
      expect(shadowDraws()).toBe(0);
      expect(sun.shadow.intensity).toBe(0);
      await groundLoaded();
      dispatch(state, { type: 'set_paused', paused: true });
      const seen: number[] = [];
      for (let i = 0; i < 80; i++) {
        const drawn = frames(w, render, state, 1);
        // Each step of the fade is on screen, though the game is paused.
        if ((seen.at(-1) ?? 0) < 1) expect(drawn, `frame ${i}`).toBe(1);
        expect(sun.shadow.intensity).toBeCloseTo(0.62 * contacts()!.material.opacity, 6);
        seen.push(contacts()!.material.opacity);
      }
      expect(shadowDraws()).toBe(1);
      expect(seen[0]).toBeLessThan(0.01);
      seen.slice(1).forEach((v, i) => expect(v - seen[i]!).toBeLessThan(0.04));
      expect(seen.at(-1)).toBe(1);
      expect((render.mock.calls.at(-1)![0] as Scene).getObjectByName('contact-shadows')).toBeDefined();
      expect(frames(w, render, state, 60), 'done').toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('has a contact shadow under everyone who walks, and takes them out and in with the quality (#264)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render, scene } = await world();
      const state = game();
      const contacts = () => scene.getObjectByName('contact-shadows') as Mesh<InstancedBufferGeometry> | undefined;
      frames(w, render, state, 1);
      await groundLoaded();
      frames(w, render, state, 2);
      const place = contacts()!.geometry.getAttribute('place');
      const sent = (): number => (place as InterleavedBufferAttribute).data.version;
      const version = sent();
      expect(contacts()!.geometry.instanceCount).toBeGreaterThan(10);
      frames(w, render, state, 2);
      expect(sent(), 'sent to the GPU each frame').toBe(version + 2);
      w.setQuality('low');
      frames(w, render, state, 2);
      expect(contacts()).toBeUndefined();
      w.setQuality('medium');
      frames(w, render, state, 2);
      expect(contacts()!.geometry.instanceCount).toBeGreaterThan(10);
      w.dispose();
      expect(contacts()).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not load them at Thấp, and follows a quality chosen, or a world closed, before they are in (#264)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const loaded = vi.fn();
    vi.doMock('../../src/render/scene/ground', async (importOriginal) => {
      loaded();
      return importOriginal();
    });
    try {
      const state = game();
      const low = await world(800, 600, 'low');
      frames(low.w, low.render, state, 5);
      await groundLoaded();
      expect(loaded).not.toHaveBeenCalled();
      low.w.setQuality('medium');
      frames(low.w, low.render, state, 1);
      low.w.setQuality('high');
      await groundLoaded();
      expect(loaded).toHaveBeenCalledTimes(1);
      frames(low.w, low.render, state, 1);
      expect(low.scene.getObjectByName('contact-shadows')).toBeDefined();
      // Cao draws the real shadows of the people from its first frame.
      expect(low.sun.shadow.intensity).toBe(1);
      const people = state.customers.length + state.staff.length + 1;
      const mesh = low.scene.getObjectByName('contact-shadows') as Mesh<InstancedBufferGeometry>;
      const high = mesh.geometry.instanceCount;
      low.w.setQuality('medium');
      frames(low.w, low.render, state, 1);
      expect(mesh.geometry.instanceCount, 'a second one for each who stands').toBe(high + people);

      // Thấp chosen while the shaders of the shadows and the lawn compile.
      const late = await world();
      late.compileAsync.mockImplementationOnce(() => {
        late.w.setQuality('low');
        return Promise.resolve();
      });
      frames(late.w, late.render, state, 1);
      await groundLoaded();
      expect(late.compileAsync).toHaveBeenCalledTimes(2);
      frames(late.w, late.render, state, 2);
      expect(late.scene.getObjectByName('contact-shadows')).toBeUndefined();
      expect(late.scene.getObjectByName('grass')).toBeUndefined();
      expect(late.scene.getObjectByName('lawn')!.visible).toBe(true);

      const gone = await world();
      const disposed = vi.spyOn(BufferGeometry.prototype, 'dispose');
      frames(gone.w, gone.render, state, 1);
      gone.w.dispose();
      disposed.mockClear();
      await groundLoaded();
      expect(disposed.mock.contexts.filter((g) => g instanceof InstancedBufferGeometry)).toHaveLength(1);
      disposed.mockRestore();
    } finally {
      vi.doUnmock('../../src/render/scene/ground');
      vi.useRealTimers();
    }
  });

  it('keeps the shadow map when the contact shadows do not load (#264)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.doMock('../../src/render/scene/ground', () => {
      throw new Error('offline');
    });
    try {
      const { w, render, scene, sun, shadowDraws } = await world();
      const state = game();
      frames(w, render, state, 1);
      await groundLoaded();
      frames(w, render, state, 80);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(scene.getObjectByName('contact-shadows')).toBeUndefined();
      // The plain lawn stays.
      expect(scene.getObjectByName('lawn')!.visible).toBe(true);
      expect(shadowDraws()).toBeGreaterThan(0);
      expect(sun.shadow.intensity).toBeCloseTo(0.62);
    } finally {
      warn.mockRestore();
      vi.doUnmock('../../src/render/scene/ground');
      vi.useRealTimers();
    }
  });

  it('turns the lawn to its evening colour (#264)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render, scene } = await world();
      const state = game();
      const colors = (): number[] => {
        const all: number[] = [];
        scene.traverse((o) => {
          const mesh = o as Mesh;
          if (mesh.isMesh && mesh.name === 'lawn') all.push(...Array.from(mesh.geometry.getAttribute('color').array).slice(0, 3));
        });
        return all;
      };
      state.minute = 720;
      frames(w, render, state, 2);
      const noon = colors();
      expect(noon.length).toBeGreaterThan(0);
      state.minute = 1200;
      frames(w, render, state, 2);
      expect(colors()).not.toEqual(noon);
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens a grown shop on an upright phone with the door in view (#263)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const { w, render } = await world(390, 844);
      const state = game();
      state.upgrades = { ...state.upgrades, expand_area: 4 };
      frames(w, render, state, 1);
      const camera = render.mock.calls.at(-1)![1] as OrthographicCamera;
      camera.updateMatrixWorld();
      const door = getShopLayout(state).door;
      expect(Math.abs(new Vector3(door.x, 1, door.z).project(camera).x)).toBeLessThan(0.95);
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
