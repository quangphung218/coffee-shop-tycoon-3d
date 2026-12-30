import { type BufferGeometry, type Mesh, Scene } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PITCH, DEFAULT_YAW, openingView, type CameraView } from '../../src/render/scene/camera';
import { DOOR_HINGE } from '../../src/render/scene/facade';
import { OpeningView, boxParts, eveningFactor, roofProgress, wallDrop } from '../../src/render/scene/opening';
import { DOOR_LEAF_WIDTH, DOOR_LEAF_X, DOOR_LEAF_YAW, DOOR_LEAF_Z, DOOR_WIDTH } from '../../src/sim/nav/footprints';
import { createNewGame } from '../../src/sim/state';
import { buildShopLayout } from '../../src/sim/upgrades';

vi.mock('../../src/render/actors/fx', () => ({ puffTexture: () => null }));

const street: CameraView = { yaw: 0.3, pitch: 0.13, perMetre: 90, x: 195, y: 420, target: { x: 0.5, y: 2.12, z: 6 } };
const shop: CameraView = { yaw: DEFAULT_YAW, pitch: DEFAULT_PITCH, perMetre: 30, x: 195, y: 422, target: { x: 0, y: 0, z: 0 } };

describe('the camera from the street into the shop (#263)', () => {
  it('starts on the street view and ends on the view of the game', () => {
    for (const [k, view] of [[0, street], [1, shop]] as const) {
      const v = openingView(street, shop, k);
      for (const key of ['yaw', 'pitch', 'perMetre', 'x', 'y'] as const) expect(v[key]).toBeCloseTo(view[key]);
      expect(v.target.y).toBeCloseTo(view.target.y);
    }
  });

  it('rises ahead of its turn and comes closer half way', () => {
    const v = openingView(street, shop, 0.5);
    expect((v.pitch - street.pitch) / (shop.pitch - street.pitch)).toBeGreaterThan((v.yaw - street.yaw) / (shop.yaw - street.yaw));
    expect(v.perMetre).toBeGreaterThan((street.perMetre + shop.perMetre) / 2);
  });

  it('opens the roof first, then lowers the walls', () => {
    expect(roofProgress(0.1)).toBe(0);
    expect(wallDrop(0.3)).toBe(0);
    expect(roofProgress(0.72)).toBeCloseTo(1);
    expect(wallDrop(1)).toBe(1);
    expect([eveningFactor(11 * 60), eveningFactor(19 * 60)]).toEqual([0, 1]);
  });

  it('turns the leaf about its hinge to where the shop has it', () => {
    expect(DOOR_HINGE.x + (Math.cos(DOOR_LEAF_YAW) * DOOR_LEAF_WIDTH) / 2).toBeCloseTo(-DOOR_WIDTH / 2 + DOOR_LEAF_X);
    expect(DOOR_HINGE.z - (Math.sin(DOOR_LEAF_YAW) * DOOR_LEAF_WIDTH) / 2).toBeCloseTo(DOOR_LEAF_Z);
  });
});

describe('what the shop wears on the street (#263)', () => {
  it('adds no light and few triangles, and leaves with hide()', () => {
    const scene = new Scene();
    const view = new OpeningView(scene);
    const layout = buildShopLayout(createNewGame('Quán', 'normal', 1));
    view.update(layout, { k: 0, door: 0, grow: 1 }, 19 * 60);
    expect(view.active).toBe(true);
    let triangles = 0;
    let lights = 0;
    scene.traverse((o) => {
      if ('isLight' in o) lights++;
      const g = (o as Mesh).geometry as BufferGeometry | undefined;
      if (g) triangles += (g.index?.count ?? g.getAttribute('position').count) / 3;
    });
    expect(lights).toBe(0);
    expect(triangles).toBeGreaterThan(500);
    expect(triangles).toBeLessThan(5000);
    view.hide();
    expect(view.active).toBe(false);
    view.dispose();
    expect(scene.children).toHaveLength(0);
  });

  it('puts a box of at most 200 triangles on the pavement, clear of the door, only while a build waits (#265)', () => {
    const g = boxParts(0);
    expect((g.index?.count ?? g.getAttribute('position').count) / 3).toBeLessThanOrEqual(200);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    expect(min.y).toBeGreaterThan(-0.02);
    expect(min.x).toBeGreaterThan(DOOR_WIDTH / 2);
    expect([min.z, max.z].map((z) => Math.abs(z - 6.75) < 0.4)).toEqual([true, true]);
    const scene = new Scene();
    const view = new OpeningView(scene);
    const layout = buildShopLayout(createNewGame('Quán', 'normal', 1));
    const shown = (box?: boolean): number => {
      view.update(layout, { k: 0, door: 0, grow: 1, box }, 19 * 60);
      let n = 0;
      scene.traverseVisible((o) => void ('isMesh' in o && n++));
      return n;
    };
    expect(shown(true) - shown()).toBe(1);
    expect(shown(false)).toBe(shown());
    view.dispose();
  });
});
