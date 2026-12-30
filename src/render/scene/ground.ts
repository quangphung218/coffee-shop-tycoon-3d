import { BufferAttribute, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicMaterial, type Object3D, type Scene } from 'three';
import type { Quality } from '../../save/settings';
import {
  BACK_COUNTER_TOP_DEPTH,
  BACK_COUNTER_Z,
  BOOKSHELF_SIZE,
  CHAIR_OFFSET,
  MACHINE_SIZE,
  PIANO_SIZE,
  PLANTER_HALF,
  SOFA_SIZE,
  STEP_DEPTH,
  STEP_WIDTH,
  WALL_THICKNESS,
  backCounterSpan,
  buildingArea,
  doorPlanters,
  wallSpans,
} from '../../sim/nav/footprints';
import type { ShopLayout } from '../../sim/upgrades';
import type { Actors } from '../actors';
import { BACK_COUNTER_HEIGHT, COUNTER_HEIGHT } from './equipment';
import { WALL_HEIGHT, WALL_LOW } from './parts';
import type { ShopView } from './shop';

/**
 * What ties things to the floor (#264): one soft contact shadow under each
 * piece of furniture, object on a counter, wall and person, all in one
 * instanced draw call, and the clock of the still shadow map of medium
 * quality. Low quality has neither. Reads the shop and the people, never
 * changes them.
 */

/**
 * Most contact shadows drawn at once. The furniture goes first, then the feet
 * of everyone, then the second shadows: the biggest shop with every seat
 * taken fits (tests/render/ground.test.ts), as a table carries its chairs.
 */
export const MAX_CONTACTS = 160;
export const CONTACT_COLOR = 0x3a1c10;

/** Half size and blur in metres, strength 0..1. */
interface Soft {
  half: number;
  blur: number;
  strength: number;
}
const TABLE: Soft = { half: 0.3, blur: 0.32, strength: 0.55 };
const CHAIR: Soft = { half: 0.17, blur: 0.18, strength: 0.3 };
const PLANT: Soft = { half: 0.24, blur: 0.26, strength: 0.6 };
/** `half` is the depth; the width is the counter's. Sofa, piano, bookshelf and planters use its blur and strength. */
const COUNTER: Soft = { half: 0.4, blur: 0.26, strength: 0.55 };
const MACHINE: Soft = { half: 0.2, blur: 0.12, strength: 0.45 };
/** Objects of the guests on the counter: as the machines, on a smaller foot (`half` comes from gifts.ts). */
const GIFT: Soft = { half: 0.1, blur: 0.08, strength: 0.45 };
const PERSON: Soft = { half: 0.12, blur: 0.1, strength: 0.62 };
/** Second shadow of a person who stands, away from the sun, where no real one is drawn. */
const CAST: Soft = { half: 0.1, blur: 0.16, strength: 0.42 };
const CAST_HEIGHT = 0.17;
const CAST_MAX = 0.5;
/** Dark line along the foot of the walls: strength of a lowered wall and of one standing up. */
const WALL_BLUR = 0.5;
const WALL_STRENGTH_LOW = 0.2;
const WALL_STRENGTH_UP = 0.3;

/** Over the door mat and the pickup mat (top at 0.024 m), the thickest things on the floor. */
const FLOOR_Y = 0.03;
/** Over the mat on the front step. */
const STEP_Y = 0.065;
/** Over a counter top, under the light of the desk lamp (gifts.ts). */
const TOP_LIFT = 0.004;
/** Feet of a seated person, in front of the middle of the chair. */
const SEATED_FEET = 0.28;
/** Corner radius of the square ones. */
const CORNER = 0.06;

/** Whether a quality draws contact shadows. */
export function contactsFor(quality: Quality): boolean {
  return quality !== 'low';
}

/** Length of the soft shadow of a standing person when the sun is at height `sunY` (0..1, its unit vector's y). */
export function castLength(sunY: number): number {
  return sunY > 0 ? Math.min(CAST_MAX, CAST_HEIGHT / sunY) : CAST_MAX;
}

function contactGeometry(): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [name, size] of [['place', 4], ['shape', 4], ['strength', 1], ['chairs', 1]] as const) {
    g.setAttribute(name, new InstancedBufferAttribute(new Float32Array(MAX_CONTACTS * size), size).setUsage(DynamicDrawUsage));
  }
  g.instanceCount = 0;
  return g;
}

/**
 * Dark rounded boxes with a soft rim: `place` is x, y, z and yaw, `shape`
 * half length, half depth, corner radius and blur. `chairs` 1 or 2 adds the
 * boxes of the chairs at -x and +x of a table, blended as if drawn apart.
 */
function contactMaterial(): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ color: CONTACT_COLOR, transparent: true, depthWrite: false, toneMapped: false });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute vec4 place;
attribute vec4 shape;
attribute float strength;
attribute float chairs;
varying vec2 vSpot;
varying vec4 vShape;
varying float vStrength;
varying float vChairs;
${shader.vertexShader.replace(
  '#include <begin_vertex>',
  `vec2 spread = shape.xy + shape.w;
  if ( chairs > 0.5 ) spread = max( spread, vec2( ${(CHAIR_OFFSET + CHAIR.half + CHAIR.blur).toFixed(3)}, ${(CHAIR.half + CHAIR.blur).toFixed(3)} ) );
  vSpot = position.xz * spread;
  vShape = shape;
  vStrength = strength;
  vChairs = chairs;
  float yawCos = cos( place.w );
  float yawSin = sin( place.w );
  vec3 transformed = place.xyz + vec3( yawCos * vSpot.x + yawSin * vSpot.y, 0.0, yawCos * vSpot.y - yawSin * vSpot.x );`,
)}`;
    shader.fragmentShader = `varying vec2 vSpot;
varying vec4 vShape;
varying float vStrength;
varying float vChairs;
float softBox( vec2 spot, vec4 box ) {
  vec2 corner = abs( spot ) - box.xy + box.z;
  float outside = length( max( corner, 0.0 ) ) + min( max( corner.x, corner.y ), 0.0 ) - box.z;
  return 1.0 - smoothstep( 0.0, box.w, outside );
}
${shader.fragmentShader.replace(
  '#include <color_fragment>',
  `float dark = vStrength * softBox( vSpot, vShape );
  if ( vChairs > 0.5 ) {
    vec2 chair = vec2( ( vChairs > 1.5 ? - abs( vSpot.x ) : vSpot.x ) + ${CHAIR_OFFSET.toFixed(3)}, vSpot.y );
    dark = 1.0 - ( 1.0 - dark ) * ( 1.0 - ${CHAIR.strength.toFixed(3)} * softBox( chair, vec4( ${CHAIR.half.toFixed(3)}, ${CHAIR.half.toFixed(3)}, ${CORNER.toFixed(3)}, ${CHAIR.blur.toFixed(3)} ) ) );
  }
  diffuseColor.a *= dark;`,
)}`;
  };
  return material;
}

/** The people GroundShadows needs from the actors. */
export type People = Pick<Actors, 'eachPerson'>;

export class GroundShadows {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshBasicMaterial>;
  private readonly place: Float32Array;
  private readonly shape: Float32Array;
  private readonly strength: Float32Array;
  private readonly chairs: Float32Array;
  private quality: Quality;
  private layout: ShopLayout | null = null;
  private counterScale = 1;
  /** The still part (furniture, walls, objects) must be written again. */
  private stale = true;
  /** Contacts of the still part, and of everything. */
  private still = 0;
  private count = 0;
  /** Sun direction on the floor and shadow length of this frame, for addCast. */
  private castX = 0;
  private castZ = 0;
  private castYaw = 0;
  private castLen = 0;

  constructor(
    private readonly scene: Scene,
    private readonly shop: ShopView,
    quality: Quality = 'medium',
  ) {
    const geometry = contactGeometry();
    this.place = geometry.getAttribute('place').array as Float32Array;
    this.shape = geometry.getAttribute('shape').array as Float32Array;
    this.strength = geometry.getAttribute('strength').array as Float32Array;
    this.chairs = geometry.getAttribute('chairs').array as Float32Array;
    this.mesh = new Mesh(geometry, contactMaterial());
    this.mesh.name = 'contact-shadows';
    this.mesh.frustumCulled = false;
    // Before every other see-through thing: a tag or a light pool is never darkened.
    this.mesh.renderOrder = -1;
    this.mesh.raycast = () => {};
    this.quality = quality;
    this.attach();
  }

  setQuality(quality: Quality): void {
    this.quality = quality;
    this.stale = true;
    this.attach();
  }

  /** Follows the shop and the people of this frame; `sunDir` points at the sun. Call after their update(). Allocates only on a new layout. */
  update(people: People, sunDir: readonly [number, number, number]): void {
    const layout = this.shop.current;
    if (!contactsFor(this.quality) || !layout) return;
    const scale = this.shop.counterScale;
    if (this.stale || layout !== this.layout || scale !== this.counterScale || this.shop.wallsMoving || this.shop.giftsChanged) {
      this.stale = false;
      this.layout = layout;
      this.counterScale = scale;
      this.count = 0;
      this.addShop(layout);
      this.still = this.count;
    }
    this.count = this.still;
    const flat = Math.hypot(sunDir[0], sunDir[2]) || 1;
    this.castX = -sunDir[0] / flat;
    this.castZ = -sunDir[2] / flat;
    this.castYaw = Math.atan2(-this.castZ, this.castX);
    // High quality draws the real shadow of each person.
    this.castLen = this.quality === 'high' ? 0 : castLength(sunDir[1]);
    // Feet first: past the limit someone loses the second shadow, not the one that ties them to the floor.
    people.eachPerson(this.addFeet);
    if (this.castLen > 0) people.eachPerson(this.addCast);
    const { geometry } = this.mesh;
    geometry.instanceCount = this.count;
    geometry.getAttribute('place').needsUpdate = true;
    geometry.getAttribute('shape').needsUpdate = true;
    geometry.getAttribute('strength').needsUpdate = true;
    geometry.getAttribute('chairs').needsUpdate = true;
  }

  /** Contacts drawn: all, and the still ones under the shop (tests). */
  stats(): { count: number; still: number } {
    return contactsFor(this.quality) ? { count: this.count, still: this.still } : { count: 0, still: 0 };
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }

  private attach(): void {
    if (contactsFor(this.quality)) this.scene.add(this.mesh);
    else this.mesh.removeFromParent();
  }

  private add(x: number, y: number, z: number, halfX: number, halfZ: number, radius: number, soft: Soft, strength = soft.strength, yaw = 0, chairs = 0): void {
    if (this.count >= MAX_CONTACTS) return;
    const i = this.count++;
    const { place, shape } = this;
    place[i * 4] = x;
    place[i * 4 + 1] = y;
    place[i * 4 + 2] = z;
    place[i * 4 + 3] = yaw;
    shape[i * 4] = halfX;
    shape[i * 4 + 1] = halfZ;
    shape[i * 4 + 2] = radius;
    shape[i * 4 + 3] = soft.blur;
    this.strength[i] = strength;
    this.chairs[i] = chairs;
  }

  private round(x: number, y: number, z: number, soft: Soft, half = soft.half): void {
    this.add(x, y, z, half, half, half, soft);
  }

  private box(x: number, z: number, halfX: number, halfZ: number, soft: Soft): void {
    this.add(x, FLOOR_Y, z, halfX, halfZ, CORNER, soft);
  }

  private addShop(layout: ShopLayout): void {
    const spans = wallSpans(layout);
    for (let i = 0; i < spans.length; i++) {
      const [x, z, w, d] = spans[i]!;
      const up = Math.min(1, Math.max(0, (this.shop.wallHeight(i) - WALL_LOW) / (WALL_HEIGHT - WALL_LOW)));
      const strength = WALL_STRENGTH_LOW + (WALL_STRENGTH_UP - WALL_STRENGTH_LOW) * up;
      this.add(x, FLOOR_Y, z, w / 2, d / 2, CORNER, { half: 0, blur: WALL_BLUR, strength });
    }
    for (const p of doorPlanters(layout)) this.box(p.x, p.z, PLANTER_HALF, PLANTER_HALF, COUNTER);

    const { pos, width } = layout.counter;
    this.box(pos.x, pos.z, width / 2, COUNTER.half, COUNTER);
    const bar = backCounterSpan(layout);
    if (bar) this.box((bar.minX + bar.maxX) / 2, BACK_COUNTER_Z, (bar.maxX - bar.minX) / 2, COUNTER.half, COUNTER);
    // The shadow of a machine must end on the counter top: past its edge it would hang in the air.
    const top = BACK_COUNTER_HEIGHT + TOP_LIFT;
    const room = BACK_COUNTER_TOP_DEPTH / 2 - MACHINE.blur;
    for (const m of layout.machines) {
      const size = MACHINE_SIZE[m.kind];
      const halfZ = Math.min(size.depth / 2, room - Math.abs(m.pos.z - BACK_COUNTER_Z));
      this.add(m.pos.x, top, m.pos.z, size.width / 2 - 0.02, halfZ, CORNER, MACHINE);
    }
    const k = this.counterScale;
    for (const c of this.shop.gifts.contacts) {
      this.round(pos.x + (c.x - pos.x) * k, COUNTER_HEIGHT * k + TOP_LIFT, pos.z + (c.z - pos.z) * k, GIFT, c.r * k);
    }

    for (const t of layout.tables) {
      this.add(t.pos.x, FLOOR_Y, t.pos.z, TABLE.half, TABLE.half, TABLE.half, TABLE, TABLE.strength, 0, Math.min(t.seats, 2));
    }
    for (const d of layout.decor) {
      if (d.kind === 'plant') this.round(d.pos.x, FLOOR_Y, d.pos.z, PLANT);
      else if (d.kind === 'bookshelf') this.box(d.pos.x, d.pos.z, BOOKSHELF_SIZE.depth / 2, BOOKSHELF_SIZE.length / 2, COUNTER);
      else if (d.kind === 'sofa') this.box(d.pos.x, d.pos.z, SOFA_SIZE.width / 2, SOFA_SIZE.depth / 2, COUNTER);
      else if (d.kind === 'record_player') this.add(d.pos.x, top, d.pos.z, MACHINE.half, room - Math.abs(d.pos.z - BACK_COUNTER_Z), CORNER, MACHINE);
    }
    for (const p of layout.premium) if (p.kind === 'grand_piano') this.box(p.pos.x, p.pos.z, PIANO_SIZE.width / 2, PIANO_SIZE.depth / 2, COUNTER);
  }

  /** Whether (x, z) is on the front step, which is higher than the floor. */
  private onStep(x: number, z: number): boolean {
    const layout = this.layout!;
    const front = buildingArea(layout).maxZ + WALL_THICKNESS;
    return Math.abs(x - layout.door.x) < STEP_WIDTH / 2 && z > front && z < front + STEP_DEPTH;
  }

  /** The visitors of eachPerson; bound once for the life of the view, so frames make none. */
  private readonly addFeet = (x: number, z: number, heading: number, sit: number): void => {
    const ahead = SEATED_FEET * sit;
    this.round(x + Math.sin(heading) * ahead, this.onStep(x, z) ? STEP_Y : FLOOR_Y, z + Math.cos(heading) * ahead, PERSON);
  };

  /** Fades as the person sits down. */
  private readonly addCast = (x: number, z: number, _heading: number, sit: number): void => {
    if (sit >= 1) return;
    const mid = this.castLen / 2;
    const y = this.onStep(x, z) ? STEP_Y : FLOOR_Y;
    this.add(x + this.castX * mid, y, z + this.castZ * mid, mid + CAST.half, CAST.half, CAST.half, CAST, CAST.strength * (1 - Math.max(0, sit)), this.castYaw);
  };
}

/** Game minutes the still shadow map stays before the sun has moved enough to draw it again. */
export const SHADOW_MINUTES = 6;

/**
 * When the still shadow map is due. `mark()` asks for it (layout, walls, an
 * object of a guest, quality, a new WebGL context); the clock asks for it
 * every SHADOW_MINUTES. The request stays until `drawn()`, since a paused
 * frame may not be drawn at all (RenderGate).
 */
export class ShadowClock {
  private last = NaN;
  private marked = true;

  mark(): void {
    this.marked = true;
  }

  /** `clock` is the day and minute of the game in minutes; a clock that went back (another save) is due too. */
  due(clock: number): boolean {
    return this.marked || !(clock >= this.last && clock < this.last + SHADOW_MINUTES);
  }

  drawn(clock: number): void {
    this.marked = false;
    this.last = clock;
  }
}

/** Runs `draw` with every mesh in `roots` casting no shadow, then puts each one back. */
export function withoutCasters(roots: readonly Object3D[], draw: () => void): void {
  const muted: Object3D[] = [];
  for (const root of roots) {
    root.traverse((o) => {
      if (!o.castShadow) return;
      o.castShadow = false;
      muted.push(o);
    });
  }
  try {
    draw();
  } finally {
    for (const o of muted) o.castShadow = true;
  }
}
