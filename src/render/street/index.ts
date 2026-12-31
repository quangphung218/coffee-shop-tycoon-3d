import {
  BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  type Object3D,
  type Scene,
  Vector3,
} from 'three';
import type { Quality } from '../../save/settings';
import type { GameState } from '../../sim/types';
import { ANIM_PERIOD, poseFor, type Pose } from '../actors/animations';
import { createCharacter, type Character } from '../actors/rig';
import { SHARED_MATERIAL } from '../scene/shop';
import {
  VEHICLE_COLORS,
  buildingBodyGeometry,
  buildingDetailGeometry,
  lampBulbGeometry,
  lampGeometry,
  roadGeometry,
  treeGeometry,
  vehicleBodyGeometry,
  vehicleDetailGeometry,
} from './geometry';
import {
  CURB_HEIGHT,
  LANES,
  MAX_DENSITY,
  VEHICLE_KINDS,
  WALK_LINES,
  buildingLots,
  clearHeight,
  createLighting,
  densityFor,
  hash01,
  inStreetView,
  lightingAt,
  propSpots,
  travelX,
  vehicleCount,
  vehicleSlots,
  walkerSlots,
  type GroundRect,
  type StreetDensity,
  type VehicleKind,
  type VehicleSlot,
  type WalkerSlot,
} from './layout';
import { createRain } from './rain';

/**
 * Decorative street in front of the shop: road, sidewalks, trees, lamps and
 * buildings (static InstancedMesh), traffic both ways, people walking the
 * sidewalks, rain and lamps that glow by the clock. Reads the state, never changes it;
 * how many vehicles, walkers and rain drops show depends on the quality.
 * Customers walking into the shop are the sim's; these people only pass by.
 */
export interface Street {
  /** Moves traffic and walkers by `dt` real seconds (frozen while paused) and sets the lamp glow for the game clock. */
  update(state: GameState, alpha: number, dt: number): void;
  setQuality(quality: Quality): void;
  /** Dresses the walkers again, after useHairModels() (actors/rig.ts). */
  dress(): void;
  /** The way in from the street (#263): the houses across the road, which stand before the camera, and the lamp before the door grow in its second half, and no traffic passes the door; no bus before it either. Null in play. With `still` (#265) nobody walks by either: they would stand frozen before the door. */
  setOpening(k: number | null, still?: boolean): void;
  /**
   * Lowers each house that stands between a camera at `yaw`, `pitch` and `shop` until it hides nothing of it, and lets
   * the others up again, eased over `dt` seconds. True while a house moves.
   */
  clearView(yaw: number, pitch: number, shop: Readonly<GroundRect>, dt: number): boolean;
  /** What must stay out of the still shadow map of medium quality (scene/ground.ts): the traffic, the people and the buildings. */
  readonly uncast: readonly Object3D[];
  /** Visible counts (tests, debugging). */
  stats(): StreetStats;
  dispose(): void;
}

export interface StreetStats {
  vehicles: Record<VehicleKind, number>;
  pedestrians: number;
  /** Walker characters ever built; stays put after the first frames. */
  charactersCreated: number;
  rainDrops: number;
  rainSplashes: number;
  /** Seconds of street time elapsed. */
  time: number;
}

export interface StreetOptions {
  quality: Quality;
  /** Read each frame: fewer rain streaks and no splashes while true. Defaults to never. */
  reducedMotion?: () => boolean;
}

/** World units walked per walk loop, as for the shop's people. */
const STRIDE = 0.9;
/** Walk poses baked once, so the frame loop does not build pose objects. */
const WALK_FRAMES = 16;
/** Rate at which a house goes down and comes up, 1/s. */
const LOT_EASE = 9;
const WALK_POSES: readonly Pose[] = Array.from({ length: WALK_FRAMES }, (_, k) => poseFor('walk', (k / WALK_FRAMES) * ANIM_PERIOD.walk));
/** Each kind gets this many instances so changing quality never reallocates. */
function maxOf(kind: VehicleKind): number {
  return vehicleCount(MAX_DENSITY, kind);
}

interface VehicleMeshes {
  body: InstancedMesh;
  detail: InstancedMesh;
  slots: VehicleSlot[];
}

interface Walker {
  char: Character;
  slot: WalkerSlot;
}

export function createStreet(scene: Scene, options: StreetOptions): Street {
  const root = new Group();
  root.name = 'street';
  scene.add(root);
  const geometries: BufferGeometry[] = [];
  const keep = <T extends BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const m4 = new Matrix4();
  const scale = new Vector3();
  const color = new Color();

  const road = new Mesh(keep(roadGeometry()), SHARED_MATERIAL);
  road.receiveShadow = true;
  root.add(road);

  // Buildings: one tinted body mesh plus one detail mesh sharing the matrices.
  const lots = buildingLots();
  const buildingBody = new InstancedMesh(keep(buildingBodyGeometry()), SHARED_MATERIAL, lots.length);
  const buildingDetail = new InstancedMesh(keep(buildingDetailGeometry()), SHARED_MATERIAL, lots.length);
  lots.forEach((lot, i) => {
    m4.makeRotationY(lot.facesPlusZ ? 0 : Math.PI);
    m4.scale(scale.set(lot.width, lot.height, lot.depth));
    m4.setPosition(lot.x, 0, lot.z);
    buildingBody.setMatrixAt(i, m4);
    buildingDetail.setMatrixAt(i, m4);
    buildingBody.setColorAt(i, color.setHex(lot.color));
  });
  for (const mesh of [buildingBody, buildingDetail]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    root.add(mesh);
  }
  /** How far each house stands in the ground, m. */
  const sunk = lots.map(() => 0);

  // Kerb trees and lamps; low quality keeps a prefix (every other one).
  const spots = propSpots();
  const treeSpots = spots.filter((s) => s.kind === 'tree');
  const lampSpots = spots.filter((s) => s.kind === 'lamp');
  const trees = new InstancedMesh(new BufferGeometry(), SHARED_MATERIAL, treeSpots.length);
  let quality = options.quality;
  /** Round trees, and the plain ones of low quality; each built when first shown. */
  const treeLooks: { fine?: BufferGeometry; low?: BufferGeometry } = {};
  const dressTrees = (): void => {
    const low = quality === 'low';
    trees.geometry = treeLooks[low ? 'low' : 'fine'] ??= keep(treeGeometry(low));
    trees.computeBoundingSphere();
  };
  treeSpots.forEach((s, i) => {
    m4.makeRotationY(hash01(i + 5) * Math.PI * 2);
    const k = 0.85 + hash01(i + 9) * 0.35;
    m4.scale(scale.setScalar(k));
    m4.setPosition(s.x, 0, s.z);
    trees.setMatrixAt(i, m4);
  });
  const bulbMaterial = new MeshLambertMaterial({ color: 0xfff3c4, emissive: 0xffd27a, emissiveIntensity: 0 });
  const lamps = new InstancedMesh(keep(lampGeometry()), SHARED_MATERIAL, lampSpots.length);
  const bulbs = new InstancedMesh(keep(lampBulbGeometry()), bulbMaterial, lampSpots.length);
  lampSpots.forEach((s, i) => {
    // Near-side lamps lean over the road (+z), far-side ones toward it (-z).
    m4.makeRotationY(s.facesPlusZ ? 0 : Math.PI);
    m4.setPosition(s.x, 0, s.z);
    lamps.setMatrixAt(i, m4);
    bulbs.setMatrixAt(i, m4);
  });
  const lampInView = lampSpots.findIndex(inStreetView);
  /** How much of the lamp that stands before the shop on the street view is there, 0..1. */
  let lampGrown = 1;
  const growLamp = (grown: number): void => {
    if (grown === lampGrown || lampInView < 0) return;
    lampGrown = grown;
    const s = lampSpots[lampInView]!;
    m4.makeRotationY(s.facesPlusZ ? 0 : Math.PI).scale(scale.set(1, Math.max(0.001, grown), 1));
    // Under the lawn at first.
    m4.setPosition(s.x, grown > 0 ? 0 : -9, s.z);
    for (const mesh of [lamps, bulbs]) {
      mesh.setMatrixAt(lampInView, m4);
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
  dressTrees();
  for (const mesh of [trees, lamps, bulbs]) {
    mesh.castShadow = mesh !== bulbs;
    mesh.computeBoundingSphere();
    root.add(mesh);
  }

  // Traffic: two InstancedMeshes per kind, sized for high quality once.
  const vehicles = {} as Record<VehicleKind, VehicleMeshes>;
  for (const kind of VEHICLE_KINDS) {
    const body = new InstancedMesh(keep(vehicleBodyGeometry(kind)), SHARED_MATERIAL, maxOf(kind));
    const detail = new InstancedMesh(keep(vehicleDetailGeometry(kind, quality === 'low')), SHARED_MATERIAL, maxOf(kind));
    for (const mesh of [body, detail]) {
      mesh.castShadow = true;
      // Instances move every frame, so a cached bounding sphere would cull them wrongly.
      mesh.frustumCulled = false;
      mesh.count = 0;
      root.add(mesh);
    }
    vehicles[kind] = { body, detail, slots: [] };
  }

  // People strolling by; characters are built when a higher quality first needs them and reused after.
  const walkers: Walker[] = [];
  const walkerRoot = new Group();
  walkerRoot.name = 'street-walkers';
  root.add(walkerRoot);

  const rain = createRain(options.quality);
  root.add(rain.object);
  const reducedMotion = options.reducedMotion ?? (() => false);

  const light = createLighting();

  let density: Readonly<StreetDensity> = densityFor(options.quality);
  let time = 0;

  function dressVehicles(): void {
    for (const kind of VEHICLE_KINDS) {
      const { detail } = vehicles[kind];
      const old = detail.geometry;
      detail.geometry = keep(vehicleDetailGeometry(kind, quality === 'low'));
      geometries.splice(geometries.indexOf(old), 1);
      old.dispose();
    }
  }

  function applyDensity(): void {
    for (const kind of VEHICLE_KINDS) vehicles[kind].slots = [];
    const slots = vehicleSlots({ car: density.cars, bike: density.bikes, bus: density.buses });
    for (const slot of slots) vehicles[slot.kind].slots.push(slot);
    for (const kind of VEHICLE_KINDS) {
      const v = vehicles[kind];
      v.body.count = v.slots.length;
      v.detail.count = v.slots.length;
      const palette = VEHICLE_COLORS[kind];
      v.slots.forEach((_, i) => v.body.setColorAt(i, color.setHex(palette[Math.floor(hash01(i * 13 + kind.length) * palette.length)]!)));
      if (v.body.instanceColor) v.body.instanceColor.needsUpdate = true;
    }
    // Walkers are spaced evenly per line for this count, so a new count re-spaces everyone.
    const walkerPlan = walkerSlots(density.pedestrians);
    while (walkers.length < density.pedestrians) {
      const slot = walkerPlan[walkers.length]!;
      const char = createCharacter({ role: 'customer', look: slot.look, low: quality === 'low' });
      walkerRoot.add(char.root);
      walkers.push({ char, slot });
    }
    walkers.forEach((w, i) => {
      w.char.root.visible = i < density.pedestrians;
      if (i < walkerPlan.length) w.slot = walkerPlan[i]!;
    });
    trees.count = Math.ceil(treeSpots.length * density.props);
    lamps.count = Math.ceil(lampSpots.length * density.props);
    bulbs.count = lamps.count;
  }

  function placeVehicles(): void {
    for (const kind of VEHICLE_KINDS) {
      const v = vehicles[kind];
      for (let i = 0; i < v.slots.length; i++) {
        const slot = v.slots[i]!;
        const lane = LANES[slot.lane]!;
        const x = travelX(slot.start, lane.dir, lane.speed, time);
        m4.makeRotationY(lane.dir > 0 ? 0 : Math.PI);
        m4.setPosition(x, 0, lane.z);
        v.body.setMatrixAt(i, m4);
        v.detail.setMatrixAt(i, m4);
      }
      v.body.instanceMatrix.needsUpdate = true;
      v.detail.instanceMatrix.needsUpdate = true;
    }
  }

  function placeWalkers(): void {
    for (let i = 0; i < density.pedestrians; i++) {
      const w = walkers[i]!;
      const line = WALK_LINES[w.slot.line]!;
      const x = travelX(w.slot.start, line.dir, line.speed, time);
      const loops = (time * w.slot.speed) / STRIDE + i * 0.37;
      const frame = Math.floor((loops - Math.floor(loops)) * WALK_FRAMES) % WALK_FRAMES;
      w.char.applyPose(WALK_POSES[frame]!);
      w.char.root.position.set(x, CURB_HEIGHT, line.z);
      // Characters face +z at rotation 0.
      w.char.root.rotation.y = line.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
  }

  /** Street lamp bulbs only; the sun, fill and sky follow the clock in scene/dayCycle.ts. */
  function applyLamps(state: GameState, alpha: number): void {
    const a = Number.isFinite(alpha) ? Math.min(1, Math.max(0, alpha)) : 0;
    lightingAt(state.minute + a, state.weather, light);
    bulbMaterial.emissiveIntensity = light.lamps * 1.6;
  }

  applyDensity();
  placeVehicles();
  placeWalkers();

  return {
    uncast: [buildingBody, buildingDetail, walkerRoot, ...VEHICLE_KINDS.flatMap((kind) => [vehicles[kind].body, vehicles[kind].detail])],

    update(state: GameState, alpha: number, dt: number): void {
      if (!state.paused && Number.isFinite(dt) && dt > 0) time += dt;
      // Keep the clock small so float precision holds over a long session; every motion repeats well within this.
      if (time > 36000) time -= 36000;
      placeVehicles();
      placeWalkers();
      rain.update(time, state.weather, reducedMotion());
      applyLamps(state, alpha);
    },

    dress(): void {
      for (const w of walkers) w.char.dressLoose();
    },

    setQuality(q: Quality): void {
      const next = densityFor(q);
      if (next === density) return;
      density = next;
      const redress = (quality === 'low') !== (q === 'low');
      quality = q;
      if (redress) dressVehicles();
      for (const w of walkers) w.char.setDetail(q === 'low');
      rain.setQuality(q);
      dressTrees();
      applyDensity();
      placeVehicles();
      placeWalkers();
    },

    clearView(yaw, pitch, shop, dt): boolean {
      let moving = false;
      lots.forEach((lot, i) => {
        const to = lot.height - clearHeight(lot, shop, yaw, pitch);
        const from = sunk[i]!;
        if (from === to) return;
        const next = to + (from - to) * Math.exp(-LOT_EASE * dt);
        sunk[i] = Math.abs(next - to) < 0.01 ? to : next;
        moving = true;
        for (const mesh of [buildingBody, buildingDetail]) {
          mesh.getMatrixAt(i, m4);
          // Into the ground, not flatter: its windows keep their shape.
          m4.elements[13] = -sunk[i]!;
          mesh.setMatrixAt(i, m4);
          mesh.instanceMatrix.needsUpdate = true;
        }
      });
      return moving;
    },

    setOpening(k, still = false): void {
      const grown = k === null ? 1 : Math.max(0, k * 2 - 1);
      for (const mesh of [buildingBody, buildingDetail]) {
        mesh.visible = grown > 0;
        mesh.scale.y = Math.max(0.001, grown);
      }
      growLamp(grown);
      // No bus: it is as high as the door and would hide it for longer than a second.
      for (const kind of VEHICLE_KINDS) vehicles[kind].body.visible = vehicles[kind].detail.visible = k === null || (k === 0 && !still && kind !== 'bus');
      walkerRoot.visible = !still;
    },

    stats(): StreetStats {
      return {
        vehicles: { car: vehicles.car.body.count, bike: vehicles.bike.body.count, bus: vehicles.bus.body.count },
        pedestrians: walkers.filter((w) => w.char.root.visible).length,
        charactersCreated: walkers.length,
        rainDrops: rain.stats().streaks,
        rainSplashes: rain.stats().splashes,
        time,
      };
    },

    dispose(): void {
      for (const w of walkers) w.char.dispose();
      walkers.length = 0;
      root.removeFromParent();
      root.clear();
      for (const g of geometries) g.dispose();
      for (const kind of VEHICLE_KINDS) {
        vehicles[kind].body.dispose();
        vehicles[kind].detail.dispose();
      }
      for (const mesh of [buildingBody, buildingDetail, trees, lamps, bulbs]) mesh.dispose();
      bulbMaterial.dispose();
      rain.dispose();
      // SHARED_MATERIAL belongs to the shop, and the character rig is shared with the actors.
    },
  };
}
