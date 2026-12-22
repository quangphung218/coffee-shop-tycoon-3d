import { WebGLCubeRenderTarget, type Texture } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Quality } from '../../src/save/settings';

/**
 * #207: the environment map lives in a GPU render target, so a lost WebGL
 * context empties it. createRenderer builds it again on
 * `webglcontextrestored` and frees the old target.
 */

/** Env maps built so far, and those whose render target was disposed (what frees them on the GPU). */
interface Maps {
  built: Texture[];
  freed: Texture[];
}

async function setup(quality: Quality) {
  const maps: Maps = { built: [], freed: [] };
  vi.resetModules();
  vi.doMock('three', async (importOriginal) => ({
    ...(await importOriginal<typeof import('three')>()),
    WebGLRenderer: class {
      shadowMap = { enabled: false };
      setPixelRatio(): void {}
      setSize(): void {}
      dispose(): void {}
    },
    PMREMGenerator: class {
      fromScene(): WebGLCubeRenderTarget {
        const target = new WebGLCubeRenderTarget(16);
        target.addEventListener('dispose', () => maps.freed.push(target.texture));
        maps.built.push(target.texture);
        return target;
      }
      dispose(): void {}
    },
  }));
  vi.stubGlobal('window', Object.assign(new EventTarget(), { devicePixelRatio: 1 }));
  const canvas = Object.assign(new EventTarget(), { clientWidth: 800, clientHeight: 600 });
  const { createRenderer } = await import('../../src/render/scene/renderer');
  const view = createRenderer(canvas as unknown as HTMLCanvasElement, quality);
  const lose = (): boolean => canvas.dispatchEvent(new Event('webglcontextlost'));
  const restore = (): boolean => canvas.dispatchEvent(new Event('webglcontextrestored'));
  return { view, maps, lose, restore };
}

afterEach(() => {
  vi.doUnmock('three');
  vi.resetModules();
  vi.unstubAllGlobals();
});

describe('environment map after a WebGL context restore (#207)', () => {
  it.each(['medium', 'high'] as const)('is built again on %s, at the same intensity, and the old one is freed', async (quality) => {
    const { view, maps, lose, restore } = await setup(quality);
    const intensity = view.scene.environmentIntensity;
    expect(intensity).toBeGreaterThan(0);
    for (let n = 1; n <= 4; n++) {
      lose();
      // Freed with the context gone: later, Chrome warns about each old GL object.
      expect(maps.freed).toEqual(maps.built);
      restore();
      expect(maps.built).toHaveLength(n + 1);
      expect(view.scene.environment).toBe(maps.built[n]);
      // Only the map in use is still allocated.
      expect(maps.freed).toEqual(maps.built.slice(0, n));
      expect(view.scene.environmentIntensity).toBe(intensity);
    }
  });

  it('is not built on low, and one left from medium is not used again', async () => {
    const { view, maps, lose, restore } = await setup('medium');
    view.setQuality('low');
    lose();
    restore();
    expect(view.scene.environment).toBeNull();
    expect(maps.built).toHaveLength(1);
    expect(maps.freed).toEqual(maps.built);
    view.setQuality('medium');
    expect(maps.built).toHaveLength(2);
    expect(view.scene.environment).toBe(maps.built[1]);
  });

  it('a map built with no context (quality raised meanwhile) is built again too', async () => {
    const { view, maps, lose, restore } = await setup('low');
    lose();
    view.setQuality('medium');
    expect(maps.built).toHaveLength(1);
    restore();
    expect(maps.built).toHaveLength(2);
    expect(maps.freed).toEqual(maps.built.slice(0, 1));
    expect(view.scene.environment).toBe(maps.built[1]);
  });

  it('a disposed renderer frees its map and does not build another (Thử lại makes a new world on the same canvas)', async () => {
    const { view, maps, restore } = await setup('medium');
    view.dispose();
    expect(maps.freed).toEqual(maps.built);
    restore();
    expect(maps.built).toHaveLength(1);
  });
});
