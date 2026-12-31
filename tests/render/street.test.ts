import { Color, DirectionalLight, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import type { Quality } from '../../src/save/settings';
import { createStreet } from '../../src/render/street';
import { vehicleBodyGeometry, vehicleDetailGeometry } from '../../src/render/street/geometry';
import {
  FAR_WALK,
  KERB_PROP_Z,
  LANES,
  MAX_DENSITY,
  MIN_WALKER_GAP,
  NEAR_BUILDINGS_MIN_X,
  NEAR_WALK,
  ROAD,
  STREET_HALF,
  STREET_SPAN,
  PROP_CLEARANCE,
  WALKER_RADIUS,
  WALK_LINES,
  buildingLots,
  clearHeight,
  createLighting,
  densityFor,
  inStreetView,
  LOT_STUB,
  VEHICLE_LENGTH,
  lightingAt,
  minLaneGap,
  minWalkerGap,
  propSpots,
  rainY,
  RAIN_BOX,
  travelX,
  type VehicleKind,
  vehicleSlots,
  walkerSlots,
  wrapX,
} from '../../src/render/street/layout';
import { DEFAULT_PITCH, DEFAULT_YAW } from '../../src/render/scene/camera';
import { exitPoint } from '../../src/render/actors/sync';
import { buildNavGrid, isWalkable } from '../../src/sim/nav';
import { createNewGame } from '../../src/sim/state';
import { INDOOR_AREA, buyUpgrade, getShopLayout, nextUpgradeCost } from '../../src/sim/upgrades';
import type { GameState } from '../../src/sim/types';

const QUALITIES: readonly Quality[] = ['low', 'medium', 'high'];

function newState(): GameState {
  const state = createNewGame('Test', 'normal', 7);
  state.phase = 'opening';
  state.paused = false;
  state.weather = 'sunny';
  return state;
}

function newScene(): { scene: Scene; sun: DirectionalLight; hemi: HemisphereLight } {
  const scene = new Scene();
  scene.background = new Color(0xbfe6f5);
  const hemi = new HemisphereLight(0xffffff, 0x888888, 1.6);
  const sun = new DirectionalLight(0xffffff, 1.8);
  scene.add(hemi, sun);
  return { scene, sun, hemi };
}

describe('wrapX / travelX', () => {
  it('keeps every x inside the street', () => {
    for (const x of [-1000, -STREET_HALF, -1, 0, 3.3, STREET_HALF, STREET_HALF + 0.5, 12345.6]) {
      const w = wrapX(x);
      expect(w).toBeGreaterThanOrEqual(-STREET_HALF);
      expect(w).toBeLessThan(STREET_HALF);
    }
    expect(wrapX(STREET_HALF + 1)).toBeCloseTo(-STREET_HALF + 1);
    expect(wrapX(-STREET_HALF - 1)).toBeCloseTo(STREET_HALF - 1);
    expect(wrapX(Number.NaN)).toBe(-STREET_HALF);
  });

  it('moves along the lane direction and comes back around after one lap', () => {
    expect(travelX(0, 1, 5, 2)).toBeCloseTo(10);
    expect(travelX(0, -1, 5, 2)).toBeCloseTo(-10);
    const lap = STREET_SPAN / 7;
    expect(travelX(4, 1, 7, lap)).toBeCloseTo(4);
    // Driving off the +x end reappears at the -x end.
    expect(travelX(STREET_HALF - 1, 1, 1, 2)).toBeCloseTo(-STREET_HALF + 1);
    expect(travelX(-STREET_HALF + 1, -1, 1, 2)).toBeCloseTo(STREET_HALF - 1);
  });
});

describe('densityFor', () => {
  it('gives low fewer vehicles, walkers and rain streaks than high, and no splashes on low', () => {
    const low = densityFor('low');
    const medium = densityFor('medium');
    const high = densityFor('high');
    const traffic = (d: typeof low) => d.cars + d.bikes + d.buses;
    expect(traffic(low)).toBeLessThan(traffic(medium));
    expect(traffic(medium)).toBeLessThan(traffic(high));
    expect(low.pedestrians).toBeLessThan(medium.pedestrians);
    expect(medium.pedestrians).toBeLessThan(high.pedestrians);
    expect(low.rainDrops).toBeGreaterThan(0);
    expect(low.rainDrops).toBeLessThan(medium.rainDrops);
    expect(high.rainDrops).toBeGreaterThan(medium.rainDrops);
    expect(low.rainSplashes).toBe(0);
    expect(high.rainSplashes).toBeGreaterThan(medium.rainSplashes);
    expect(high.props).toBe(1);
    for (const q of QUALITIES) expect(traffic(densityFor(q))).toBeGreaterThan(0);
  });

  it('falls back to medium for an unknown quality', () => {
    expect(densityFor('ultra' as Quality)).toBe(densityFor('medium'));
  });
});

describe('vehicleSlots', () => {
  it('puts each kind in its own lanes, both directions, without overlapping bumpers', () => {
    for (const q of QUALITIES) {
      const d = densityFor(q);
      const slots = vehicleSlots({ car: d.cars, bike: d.bikes, bus: d.buses });
      expect(slots.filter((s) => s.kind === 'car')).toHaveLength(d.cars);
      expect(slots.filter((s) => s.kind === 'bike')).toHaveLength(d.bikes);
      expect(slots.filter((s) => s.kind === 'bus')).toHaveLength(d.buses);
      for (const s of slots) expect(LANES[s.lane]!.kinds).toContain(s.kind);
      const dirs = new Set(slots.map((s) => LANES[s.lane]!.dir));
      expect(dirs.size).toBe(2);
      // Everyone in a lane shares its speed, so the gap at t = 0 holds forever.
      expect(minLaneGap(slots)).toBeGreaterThan(2);
    }
  });

  it('keeps lanes on the road and the bike lanes by the kerb', () => {
    for (const lane of LANES) {
      expect(lane.z).toBeGreaterThan(ROAD.minZ);
      expect(lane.z).toBeLessThan(ROAD.maxZ);
    }
  });
});

describe('walkers, buildings and props', () => {
  it('keeps walk lines on the sidewalks', () => {
    for (const line of WALK_LINES) {
      const onNear = line.z > NEAR_WALK.minZ && line.z < NEAR_WALK.maxZ;
      const onFar = line.z > FAR_WALK.minZ && line.z < FAR_WALK.maxZ;
      expect(onNear || onFar).toBe(true);
    }
    expect(new Set(WALK_LINES.map((l) => l.dir)).size).toBe(2);
  });

  it('hands out stable, varied walkers', () => {
    expect(walkerSlots(18)).toEqual(walkerSlots(18));
    const slots = walkerSlots(18);
    expect(new Set(slots.map((s) => s.start.toFixed(2))).size).toBe(18);
    for (const s of slots) expect(s.speed).toBeGreaterThan(0);
    // Raising the count keeps each walker's line and look.
    walkerSlots(4).forEach((s, i) => {
      expect(s.line).toBe(slots[i]!.line);
      expect(s.look).toBe(slots[i]!.look);
    });
    expect(walkerSlots(0)).toEqual([]);
  });

  it('keeps walkers on one line at the line speed and apart at every moment', () => {
    for (const q of QUALITIES) {
      const slots = walkerSlots(densityFor(q).pedestrians);
      for (const s of slots) expect(s.speed).toBe(WALK_LINES[s.line]!.speed);
      const start = minWalkerGap(slots, 0);
      expect(start).toBeGreaterThanOrEqual(MIN_WALKER_GAP);
      for (let t = 0; t <= 600; t += 0.7) expect(minWalkerGap(slots, t)).toBeCloseTo(start, 6);
    }
    // Nobody walks through anybody at the highest count either.
    const crowd = walkerSlots(MAX_DENSITY.pedestrians);
    for (let t = 0; t <= 300; t += 1.3) expect(minWalkerGap(crowd, t)).toBeGreaterThan(2 * WALKER_RADIUS);
  });

  it('keeps every walk line clear of the trees and lamps by the kerb', () => {
    for (const line of WALK_LINES) {
      for (const z of KERB_PROP_Z) expect(Math.abs(line.z - z)).toBeGreaterThanOrEqual(PROP_CLEARANCE);
    }
    for (const spot of propSpots()) {
      for (const line of WALK_LINES) expect(Math.abs(line.z - spot.z)).toBeGreaterThanOrEqual(PROP_CLEARANCE);
    }
    // Lines in one direction stay a body apart from those in the other.
    for (const a of WALK_LINES) {
      for (const b of WALK_LINES) if (a !== b) expect(Math.abs(a.z - b.z)).toBeGreaterThan(2 * WALKER_RADIUS);
    }
  });

  it('lets leaving customers vanish before the walkers and clear of the patio tables', () => {
    const state = newState();
    state.money = 1e10;
    while (nextUpgradeCost(state, 'outdoor_seating') !== null) expect(buyUpgrade(state, 'outdoor_seating').ok).toBe(true);
    const layout = getShopLayout(state);
    expect(layout.tables.some((t) => t.zone === 'outdoor')).toBe(true);
    const exit = exitPoint(layout);
    const nearest = Math.min(...WALK_LINES.map((l) => l.z));
    expect(nearest - exit.z).toBeGreaterThanOrEqual(2 * WALKER_RADIUS);
    expect(exit.z).toBeLessThan(NEAR_WALK.minZ);
    expect(isWalkable(buildNavGrid(layout), exit)).toBe(true);
  });

  it('keeps buildings off the road and clear of the largest shop', () => {
    const lots = buildingLots();
    expect(lots.length).toBeGreaterThan(10);
    for (const lot of lots) {
      if (lot.facesPlusZ) {
        expect(Math.abs(lot.x) - lot.width / 2).toBeGreaterThanOrEqual(NEAR_BUILDINGS_MIN_X - 1e-6);
        expect(lot.z + lot.depth / 2).toBeLessThanOrEqual(NEAR_WALK.minZ);
      } else {
        expect(lot.z - lot.depth / 2).toBeGreaterThanOrEqual(FAR_WALK.maxZ);
      }
    }
    // expand_area at its max level reaches x = 9.5.
    expect(NEAR_BUILDINGS_MIN_X).toBeGreaterThan(9.5);
    expect(NEAR_WALK.minZ).toBeGreaterThan(INDOOR_AREA.maxZ + 3);
  });

  it('hides no table and no guest from the default camera, at every expansion level (#274)', () => {
    const lots = buildingLots();
    // To the camera; it is orthographic, so the same way from every point.
    const toCamera = { x: Math.sin(DEFAULT_YAW) * Math.cos(DEFAULT_PITCH), y: Math.sin(DEFAULT_PITCH), z: Math.cos(DEFAULT_YAW) * Math.cos(DEFAULT_PITCH) };
    /** Slab test; the roof slab of buildingBodyGeometry is 4 % wider and ends at 1.03 of the height. */
    const hides = (lot: (typeof lots)[number], p: { x: number; y: number; z: number }): boolean => {
      let near = 0;
      let far = Infinity;
      const half = { x: (lot.width / 2) * 1.04, z: (lot.depth / 2) * 1.04 };
      for (const [from, dir, min, max] of [
        [p.x, toCamera.x, lot.x - half.x, lot.x + half.x],
        [p.y, toCamera.y, 0, lot.height * 1.03],
        [p.z, toCamera.z, lot.z - half.z, lot.z + half.z],
      ] as const) {
        near = Math.max(near, (min - from) / dir);
        far = Math.min(far, (max - from) / dir);
      }
      return near < far;
    };
    // The building of before: the test sees the fault.
    expect(hides({ ...lots[0]!, x: 18.95, z: 5.05, width: 7.9, depth: 7.5, height: 6.8 }, { x: 10.25, y: 0.75, z: 2.75 })).toBe(true);
    for (let level = 0; level <= 4; level++) {
      const s = newState();
      s.money = 1e9;
      s.shopLevel = 20;
      for (let i = 0; i < level; i++) expect(buyUpgrade(s, 'expand_area').ok).toBe(true);
      expect(buyUpgrade(s, 'outdoor_seating').ok).toBe(true);
      expect(s.tables.length).toBeGreaterThanOrEqual(3 + 3 * level);
      const hidden: string[] = [];
      for (const { pos } of s.tables) {
        // Table top and its rim, the feet of the chairs, the heads of the two guests, and the bubble over them.
        const points = [[0.95, 0], [-0.95, 0], [0, 0.75], [0.5, 0.75], [-0.5, 0.75], [0.7, 1.2], [-0.7, 1.2], [0.7, 2.2], [-0.7, 2.2]] as const;
        for (const [dx, y] of points) for (const lot of lots) if (hides(lot, { x: pos.x + dx, y, z: pos.z })) hidden.push(`table ${pos.x},${pos.z}: ${dx},${y}`);
      }
      expect(hidden, `expansion ${level}`).toEqual([]);
    }
  });

  it('alternates trees and lamps and leaves the shop door clear', () => {
    const spots = propSpots();
    expect(spots.some((s) => s.kind === 'tree')).toBe(true);
    expect(spots.some((s) => s.kind === 'lamp')).toBe(true);
    for (const s of spots) if (s.facesPlusZ) expect(Math.abs(s.x)).toBeGreaterThanOrEqual(4);
  });
});

describe('lightingAt', () => {
  it('is brightest around noon and warmer and darker in the evening', () => {
    const morning = lightingAt(7 * 60, 'sunny');
    const noon = lightingAt(12 * 60, 'sunny');
    const evening = lightingAt(20 * 60, 'sunny');
    expect(noon.sunScale).toBe(1);
    expect(noon.fillScale).toBe(1);
    expect(noon.sunScale).toBeGreaterThan(morning.sunScale);
    expect(noon.sunScale).toBeGreaterThan(evening.sunScale);
    expect(evening.sky[2]).toBeLessThan(noon.sky[2]);
    expect(noon.lamps).toBe(0);
    expect(evening.lamps).toBeGreaterThan(0.5);
  });

  it('dims and greys the sky in the rain and lights the lamps', () => {
    const sunny = lightingAt(12 * 60, 'sunny');
    const rainy = lightingAt(12 * 60, 'rainy');
    expect(rainy.sunScale).toBeLessThan(sunny.sunScale);
    expect(rainy.fillScale).toBeLessThan(sunny.fillScale);
    expect(rainy.lamps).toBeGreaterThan(0);
  });

  it('makes hot days harsher and warmer than sunny ones', () => {
    const sunny = lightingAt(12 * 60, 'sunny');
    const hot = lightingAt(12 * 60, 'hot');
    expect(hot.sunScale).toBeGreaterThan(sunny.sunScale);
    expect(hot.sunScale / hot.fillScale).toBeGreaterThan(sunny.sunScale / sunny.fillScale);
    expect(hot.sun[2]).toBeLessThan(sunny.sun[2]);
    expect(hot.sun[0]).toBeGreaterThanOrEqual(hot.sun[2]);
  });

  it('moves the sun from the east in the morning, high at noon, to the west in the evening', () => {
    const morning = lightingAt(8 * 60, 'sunny').sunDir.slice();
    const noon = lightingAt(12 * 60, 'sunny').sunDir.slice();
    const evening = lightingAt(19 * 60, 'sunny').sunDir.slice();
    expect(morning[0]).toBeGreaterThan(0.3);
    expect(evening[0]).toBeLessThan(-0.3);
    expect(Math.abs(noon[0]!)).toBeLessThan(1e-9);
    expect(noon[1]).toBeGreaterThan(morning[1]!);
    expect(noon[1]).toBeGreaterThan(evening[1]!);
    for (const d of [morning, noon, evening]) {
      expect(Math.hypot(d[0]!, d[1]!, d[2]!)).toBeCloseTo(1, 9);
      expect(d[2]).toBeGreaterThan(0);
    }
  });

  it('writes into the given object and handles odd minutes', () => {
    const out = createLighting();
    expect(lightingAt(12 * 60, 'sunny', out)).toBe(out);
    for (const m of [-100, 0, 3 * 60, 23 * 60, Number.NaN]) {
      const l = lightingAt(m, 'hot');
      expect(Number.isFinite(l.sunScale)).toBe(true);
      expect(Number.isFinite(l.fillScale)).toBe(true);
      expect(Math.hypot(...l.sunDir)).toBeCloseTo(1, 9);
      for (const c of [...l.sun, ...l.sky]) {
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('rainY', () => {
  it('falls and wraps back to the top', () => {
    expect(rainY(10, 0)).toBeCloseTo(10);
    expect(rainY(10, 0.1)).toBeLessThan(10);
    for (const t of [0, 0.3, 1, 10, 1000]) {
      const y = rainY(5, t);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThan(RAIN_BOX.top);
    }
  });
});

describe('createStreet', () => {
  it('shows traffic and walkers by quality and moves them over time', () => {
    const { scene } = newScene();
    const street = createStreet(scene, { quality: 'high' });
    const state = newState();
    const high = densityFor('high');
    let stats = street.stats();
    expect(stats.vehicles).toEqual({ car: high.cars, bike: high.bikes, bus: high.buses });
    expect(stats.pedestrians).toBe(high.pedestrians);

    const root = scene.getObjectByName('street')!;
    const before = root.children.map((c) => c.position.clone());
    const firstWalker = scene.getObjectByName('street-walkers')!.children[0]!;
    const x0 = firstWalker.position.x;
    street.update(state, 0, 0.1);
    street.update(state, 0, 0.1);
    expect(street.stats().time).toBeCloseTo(0.2);
    expect(firstWalker.position.x).not.toBeCloseTo(x0, 3);
    expect(root.children.map((c) => c.position.clone())).toEqual(before);

    street.setQuality('low');
    stats = street.stats();
    const low = densityFor('low');
    expect(stats.vehicles).toEqual({ car: low.cars, bike: low.bikes, bus: low.buses });
    expect(stats.pedestrians).toBe(low.pedestrians);
    // Characters stay pooled when the quality drops and comes back.
    street.setQuality('high');
    expect(street.stats().charactersCreated).toBe(high.pedestrians);
    street.dispose();
    expect(scene.getObjectByName('street')).toBeUndefined();
  });

  it('keeps traffic off the door on the way in, and has it back on the street and in the shop (#263)', () => {
    const { scene } = newScene();
    const street = createStreet(scene, { quality: 'high' });
    const shown = (): number => {
      let n = 0;
      scene.getObjectByName('street')!.traverseVisible((o) => {
        // The people walk in groups of their own, the traffic is instanced.
        if (o instanceof InstancedMesh && o.count > 0) n++;
      });
      return n;
    };
    const all = shown();
    expect(all).toBeGreaterThan(0);
    // Behind the menu without the houses across the street and the bus (2 meshes each); from the tap on without the 6 of the traffic.
    street.setOpening(0);
    expect(all - shown()).toBe(4);
    street.setOpening(1e-4);
    expect(all - shown()).toBe(8);
    street.setOpening(null);
    expect(shown()).toBe(all);
    // The still street of the night (#265): no traffic, and nobody frozen before the door.
    const people = scene.getObjectByName('street-walkers')!;
    street.setOpening(0, true);
    expect([all - shown(), people.visible]).toEqual([8, false]);
    street.setOpening(0);
    expect([all - shown(), people.visible]).toEqual([4, true]);
    street.setOpening(null);
    expect([shown(), people.visible]).toEqual([all, true]);
    street.dispose();
  });

  it('builds no new walkers while frames run', () => {
    const { scene } = newScene();
    const street = createStreet(scene, { quality: 'medium' });
    const state = newState();
    for (let i = 0; i < 200; i++) street.update(state, 0.5, 1 / 60);
    expect(street.stats().charactersCreated).toBe(densityFor('medium').pedestrians);
    street.dispose();
  });

  it('freezes while paused', () => {
    const { scene } = newScene();
    const street = createStreet(scene, { quality: 'medium' });
    const state = newState();
    state.paused = true;
    street.update(state, 0, 0.1);
    expect(street.stats().time).toBe(0);
    street.dispose();
  });

  it('rains only when the sim says so, with splashes only on medium and high', () => {
    const { scene } = newScene();
    const street = createStreet(scene, { quality: 'high' });
    const state = newState();
    street.update(state, 0, 0.016);
    expect(street.stats().rainDrops).toBe(0);
    expect(street.stats().rainSplashes).toBe(0);
    state.weather = 'rainy';
    street.update(state, 0, 0.016);
    expect(street.stats().rainDrops).toBe(densityFor('high').rainDrops);
    expect(street.stats().rainSplashes).toBe(densityFor('high').rainSplashes);
    street.setQuality('low');
    street.update(state, 0, 0.016);
    expect(street.stats().rainDrops).toBe(densityFor('low').rainDrops);
    expect(street.stats().rainSplashes).toBe(0);
    street.dispose();
  });

  it('thins the rain and drops splashes while reduced motion is on', () => {
    const { scene } = newScene();
    let reduced = false;
    const street = createStreet(scene, { quality: 'high', reducedMotion: () => reduced });
    const state = newState();
    state.weather = 'rainy';
    street.update(state, 0, 0.016);
    expect(street.stats().rainSplashes).toBeGreaterThan(0);
    reduced = true;
    street.update(state, 0, 0.016);
    expect(street.stats().rainDrops).toBe(Math.round(densityFor('high').rainDrops * 0.4));
    expect(street.stats().rainSplashes).toBe(0);
    street.dispose();
  });

  it('leaves the sun, sky and hemisphere light to the day cycle', () => {
    const { scene, sun, hemi } = newScene();
    const street = createStreet(scene, { quality: 'medium' });
    const sky = (scene.background as Color).clone();
    const sunColor = sun.color.clone();
    const sunPos = sun.position.clone();
    const state = newState();
    for (const minute of [7 * 60, 12 * 60, 20 * 60]) {
      state.minute = minute;
      street.update(state, 0, 0.016);
      expect(sun.intensity).toBe(1.8);
      expect(hemi.intensity).toBe(1.6);
      expect(sun.color.equals(sunColor)).toBe(true);
      expect(sun.position.equals(sunPos)).toBe(true);
      expect((scene.background as Color).equals(sky)).toBe(true);
    }
    street.dispose();
  });

  it('lights the street lamps after dark', () => {
    const { scene } = newScene();
    const street = createStreet(scene, { quality: 'medium' });
    const found: MeshLambertMaterial[] = [];
    scene.getObjectByName('street')!.traverse((o) => {
      if (o instanceof Mesh && o.material instanceof MeshLambertMaterial && o.material.emissive.getHex() === 0xffd27a) found.push(o.material);
    });
    expect(found).toHaveLength(1);
    const bulb = found[0];
    const state = newState();
    state.minute = 12 * 60;
    street.update(state, 0, 0.016);
    expect(bulb!.emissiveIntensity).toBe(0);
    state.minute = 20 * 60;
    street.update(state, 0, 0.016);
    expect(bulb!.emissiveIntensity).toBeGreaterThan(1);
    street.dispose();
  });
});

/** Metres right of the door in the view from the street (STREET_VIEW: yaw 0.3, the middle of the door's wall in the middle). */
const seenAt = (x: number, z: number): number => Math.cos(0.3) * x - Math.sin(0.3) * (z - 6);
/** Half the door, half the sign over it and half the entrance with its two planters. */
const DOOR_HALF = 0.8;
const SIGN_HALF = 1.35;
const ENTRANCE_HALF = 2.1;

describe('the street behind the menu (QA-001, QA-005)', () => {
  it('has no tree and no lamp before the door or the sign', () => {
    const before = propSpots().filter((s) => s.z > 6 && !inStreetView(s) && Math.abs(seenAt(s.x, s.z)) < (s.kind === 'tree' ? SIGN_HALF + 1.05 : ENTRANCE_HALF));
    expect(before).toEqual([]);
    // The one that stood there: the test sees the fault.
    const gone = propSpots().filter(inStreetView);
    expect(gone).toHaveLength(1);
    expect(Math.abs(seenAt(gone[0]!.x, gone[0]!.z))).toBeLessThan(ENTRANCE_HALF);
  });

  it('lets nothing on the road cover the door for longer than a second', () => {
    const STEP = 0.05;
    /** How much of the door a vehicle hides, m from its foot: what shows of its height over the door step. */
    const hiddenBy = (kind: VehicleKind, z: number): number => {
      const top = Math.max(...[vehicleBodyGeometry(kind), vehicleDetailGeometry(kind)].map((g) => (g.computeBoundingBox(), g.boundingBox!.max.y)));
      return Math.cos(0.13) * top - Math.sin(0.13) * Math.cos(0.3) * (z - 6);
    };
    expect(hiddenBy('bus', LANES[0]!.z)).toBeGreaterThan(1.4);
    const longest = (quality: Quality, bus: boolean): number => {
      const d = densityFor(quality);
      // Without those that hide less than a quarter of the door: a car hides its foot only.
      const slots = vehicleSlots({ car: d.cars, bike: d.bikes, bus: d.buses }).filter((s) => (bus || s.kind !== 'bus') && hiddenBy(s.kind, LANES[s.lane]!.z) >= 0.5);
      let [run, most] = [0, 0];
      for (let t = 0; t < 180; t += STEP) {
        const covers = slots.some((s) => {
          const lane = LANES[s.lane]!;
          return Math.abs(seenAt(travelX(s.start, lane.dir, lane.speed, t), lane.z)) < DOOR_HALF + (VEHICLE_LENGTH[s.kind] / 2) * Math.cos(0.3);
        });
        run = covers ? run + STEP : 0;
        most = Math.max(most, run);
      }
      return most;
    };
    for (const q of QUALITIES) expect(longest(q, false), q).toBeLessThanOrEqual(1);
    expect(longest('high', true)).toBeGreaterThan(1);
  });
});

describe('houses between the camera and the shop (QA-002)', () => {
  const small = { minX: -5, maxX: 5, minZ: -5, maxZ: 6.2 };
  const large = { minX: -7, maxX: 14, minZ: -6, maxZ: 9 };
  /** Whether a lot `height` m tall hides a point of the ground in `shop`: walks its top's shadow away from the camera. */
  const hides = (lot: ReturnType<typeof buildingLots>[number], height: number, shop: typeof small, yaw: number, pitch: number): boolean => {
    const reach = height / Math.tan(pitch);
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) for (let s = 0; s <= 60; s++) {
      const x = lot.x + (i / 8 - 0.5) * lot.width - Math.sin(yaw) * reach * (s / 60);
      const z = lot.z + (j / 8 - 0.5) * lot.depth - Math.cos(yaw) * reach * (s / 60);
      if (x > shop.minX && x < shop.maxX && z > shop.minZ && z < shop.maxZ) return true;
    }
    return false;
  };

  it('stand no higher than what hides nothing of the shop, at every angle, and at their full height elsewhere', () => {
    const lots = buildingLots();
    let [lowered, before] = [0, 0];
    for (const shop of [small, large]) {
      for (let yaw = 0; yaw < 2 * Math.PI; yaw += Math.PI / 12) {
        for (const pitch of [0.45, DEFAULT_PITCH, 1.1]) {
          for (const lot of lots) {
            const h = clearHeight(lot, shop, yaw, pitch);
            if (hides(lot, lot.height, shop, yaw, pitch)) before++;
            if (h < lot.height) lowered++;
            if (h < lot.height) expect(hides({ ...lot, width: lot.width * 1.05, depth: lot.depth * 1.05 }, lot.height * 1.1, shop, yaw, pitch), `${lot.x},${lot.z} yaw ${yaw.toFixed(2)} for nothing`).toBe(true);
            // The stub at the kerb may lie over a hand's width of grass.
            if (h > LOT_STUB) expect(hides(lot, h - 0.02, shop, yaw, pitch), `${lot.x},${lot.z} yaw ${yaw.toFixed(2)}`).toBe(false);
          }
        }
      }
    }
    expect(before).toBeGreaterThan(50);
    expect(lowered).toBeGreaterThanOrEqual(before);
  });

  it('leaves the view the game starts with as it was', () => {
    for (const shop of [small, large]) for (const lot of buildingLots()) expect(lot.height - clearHeight(lot, shop, DEFAULT_YAW, DEFAULT_PITCH)).toBeLessThan(0.6);
  });

  it('go down and come up smoothly, then rest', () => {
    const { scene } = newScene();
    const street = createStreet(scene, { quality: 'medium' });
    const lots = buildingLots();
    const body = scene.getObjectByName('street')!.children.find((o) => o instanceof InstancedMesh && o.count === lots.length) as InstancedMesh;
    const m = new Matrix4();
    const depths = (): number[] => lots.map((_, i) => (body.getMatrixAt(i, m), -m.elements[13]!));
    const yaw = Math.PI / 2;
    const low = lots.map((l) => l.height - clearHeight(l, large, yaw, DEFAULT_PITCH));
    const i = low.indexOf(Math.max(...low));
    expect(low[i]).toBeGreaterThan(1.5);
    expect(street.clearView(yaw, DEFAULT_PITCH, large, 1 / 60)).toBe(true);
    const first = depths()[i]!;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(low[i]! * 0.3);
    for (let n = 0; n < 120; n++) street.clearView(yaw, DEFAULT_PITCH, large, 1 / 60);
    depths().forEach((d, k) => expect(d).toBeCloseTo(low[k]!, 5));
    expect(street.clearView(yaw, DEFAULT_PITCH, large, 1 / 60)).toBe(false);
    for (let n = 0; n < 120; n++) street.clearView(DEFAULT_YAW, DEFAULT_PITCH, small, 1 / 60);
    expect(depths()[i]).toBeCloseTo(lots[i]!.height - clearHeight(lots[i]!, small, DEFAULT_YAW, DEFAULT_PITCH), 5);
    street.dispose();
  });
});
