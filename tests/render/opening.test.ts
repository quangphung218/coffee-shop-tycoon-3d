import { type BufferGeometry, type Mesh, Scene, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import { DEFAULT_PITCH, DEFAULT_YAW, openingView, type CameraView } from '../../src/render/scene/camera';
import { DOOR_HINGE } from '../../src/render/scene/facade';
import { BULBS, BULB_OUT, OpeningView, boxParts, bulbSpot, eveningFactor, roofParts, roofProgress, wallDrop } from '../../src/render/scene/opening';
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

describe('one string of bulbs, on the wall (QA-001)', () => {
  const layout = buildShopLayout(createNewGame('Quán', 'normal', 1));

  it('hangs on the front wall, clear of the door and the sign', () => {
    for (let i = 0; i < BULBS; i++) {
      const { x, y } = bulbSpot(i);
      expect(Math.abs(x)).toBeGreaterThan(DOOR_WIDTH / 2 + 0.3);
      // The wall ends at 4.7; from the street a bulb shows BULB_OUT · tan 0.3 further left.
      expect(Math.abs(x) + BULB_OUT * Math.tan(0.3)).toBeLessThan(4.7);
      expect(y).toBeGreaterThan(1.9);
      expect(y).toBeLessThan(2.25);
    }
    expect(layout.door.x).toBe(0);
  });

  it('lights them with those of the page, from the door outwards, and all of them once those are gone', () => {
    const view = new OpeningView(new Scene());
    const bulbs = (lit?: number): number => {
      view.update(layout, { k: 0, door: 0, grow: 1, ...(lit !== undefined && { lit }) }, 12 * 60);
      const { geometry } = (view as unknown as { bulbs: Mesh }).bulbs;
      const all = geometry.getAttribute('position').count;
      return (Math.min(all, geometry.drawRange.count) / all) * BULBS;
    };
    expect([bulbs(0), bulbs(7), bulbs(18), bulbs()]).toEqual([0, 7, 18, 18]);
    view.dispose();
  });

  it('sinks the trees behind the shop into the lawn whole, instead of pressing them flat on it', () => {
    const view = new OpeningView(new Scene());
    const { trees } = view;
    for (const k of [0, 0.4, 0.6, 0.79]) {
      view.update(layout, { k, door: 1, grow: 1 }, 12 * 60);
      expect([trees.visible, trees.scale.y], `k ${k}`).toEqual([true, 1]);
    }
    trees.geometry.computeBoundingBox();
    expect(trees.position.y + trees.geometry.boundingBox!.max.y).toBeLessThan(0.3);
    view.update(layout, { k: 0.8, door: 1, grow: 1 }, 12 * 60);
    expect(trees.visible).toBe(false);
    view.dispose();
  });

  it('has the bulbs of the page where the scene has its own', () => {
    // The boot script, run on 18 circles that keep what it sets.
    const set: Record<string, string>[] = Array.from({ length: BULBS }, () => ({}));
    const body = /for \(var b = 0; b < bulb\.length; b\+\+\) \{[\s\S]*?--by[\s\S]*?\}/.exec(INDEX_HTML)![0];
    new Function('bulb', body)(set.map((s) => ({ style: { setProperty: (k: string, v: string) => (s[k] = v) } })));
    const camera = { right: [Math.cos(0.3), 0, -Math.sin(0.3)], up: [-Math.sin(0.13) * Math.sin(0.3), Math.cos(0.13), -Math.sin(0.13) * Math.cos(0.3)] };
    set.forEach((s, i) => {
      const { x, y } = bulbSpot(i);
      const at = [x, y - 2.12, 0.2 + BULB_OUT];
      const dot = (v: number[]): number => at.reduce((n, a, k) => n + a * v[k]!, 0);
      // Centimetres, y down; within 2 cm.
      expect(Math.abs(parseFloat(s['--bx']!) - 100 * dot(camera.right))).toBeLessThan(2);
      expect(Math.abs(parseFloat(s['--by']!) + 100 * dot(camera.up))).toBeLessThan(2);
    });
  });
});

describe('the roof (QA-003)', () => {
  it('has no two rows in one plane where they overlap', () => {
    const { solid } = roofParts(buildShopLayout(createNewGame('Quán', 'normal', 1)));
    const pos = solid.getAttribute('position');
    const color = solid.getAttribute('color');
    // Planes of the two row colours on the front slope: normal · point.
    const planes = new Map<string, Set<string>>();
    const [a, b, c, n] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i);
      b.fromBufferAttribute(pos, i + 1);
      c.fromBufferAttribute(pos, i + 2);
      n.crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
      if (n.y < 0.5 || n.z < 0.2 || a.distanceTo(b) < 4) continue;
      const key = n.dot(a).toFixed(3);
      planes.set(key, (planes.get(key) ?? new Set()).add([color.getX(i), color.getY(i)].map((v) => v.toFixed(3)).join()));
    }
    expect(planes.size).toBeGreaterThan(1);
    for (const [plane, colors] of planes) expect(colors.size, `plane ${plane}`).toBe(1);
  });
});
