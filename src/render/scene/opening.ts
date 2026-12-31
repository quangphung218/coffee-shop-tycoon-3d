import { AdditiveBlending, type BufferAttribute, BufferGeometry, Color, Float32BufferAttribute, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, PlaneGeometry, type Scene, SRGBColorSpace } from 'three';
import { WALL_THICKNESS, buildingArea } from '../../sim/nav/footprints';
import type { ShopLayout } from '../../sim/upgrades';
import { puffTexture } from '../actors/fx';
import { PALETTE } from './palette';
import { GLASS_MATERIAL, GLOW_MATERIAL, SHARED_MATERIAL, WALL_HEIGHT, box, cyl, merge, part } from './parts';

/**
 * What the shop wears while the player looks at it from the street (#263): a
 * roof with its chimney and dormer window, trees and a sky behind it, bulbs
 * along the front wall and warm light on the ground. Built for the menu,
 * hidden in play. No light and no shadow map of its own, so "Thấp" stays as cheap.
 */

/** Where the opening is: `k` 0 on the street, 1 in the shop; `door` 0 shut, 1 open (it may swing a little past). */
export interface OpeningPose {
  k: number;
  door: number;
  /** Extra zoom of the street view, 1 at first. */
  grow: number;
  /** A newer build waits: its box stands at the door (#265). */
  box?: boolean;
  /** Nothing moves on the street (the night between two days): drawn only when the pose changes. */
  still?: boolean;
  /** Bulbs lit so far, from the door outwards, while the page still counts them; all without it. */
  lit?: number;
}

export const ROOF_HEIGHT = 1.75;
const ROOF_ROWS = 7;
const ROOF_LIFT = 9;
const ROOF_TILT = 0.12;
const ROOF_COLORS = [0xc4694a, 0xb85c3c] as const;
const RIDGE = 0x8a4630;
const GABLE = 0xf0dcc0;
/** The sky stands here, just behind the trees, and hides the ground beyond; it leaves backwards during the move. */
const SKY_Z = -14;
/** Metres over the ground at which the sky has its high colour. */
const SKY_FADE = 9;
const SKY = { day: [0xffd9b0, 0xa9d6e8], evening: [0xf29a7a, 0x3a3f78] } as const;
export const BULBS = 18;
/** Neighbour rows of the roof overlap; every other one lies this much higher, or both would be drawn in one plane, m. */
const ROW_STEP = 0.012;

/** Where bulb `i` hangs: metres to the right of the door and over the ground. From the door outwards, right and left in turn: index.html lights its bulbs in this order at these places. */
export const bulbSpot = (i: number): { x: number; y: number } => ({ x: (i % 2 ? -1 : 1) * (1.45 + (i >> 1) * 0.38), y: 2.12 - ((i >> 1) % 2) * 0.05 });
/** The bulbs hang this far out of the wall. */
export const BULB_OUT = 0.3;

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const smooth = (v: number): number => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
/** Progress of the roof: 0 until k = 0.12, 1 at 0.72, and on, so that it is out of the picture at the end. */
export const roofProgress = (k: number): number => Math.max(0, (k - 0.12) / 0.6);
/** Share of their height the front walls have lost. */
export const wallDrop = (k: number): number => smooth((k - 0.3) / 0.55);
/** 0 by day, 1 in the evening. */
export const eveningFactor = (minute: number): number => (minute < 300 ? 1 : clamp01((minute - 1020) / 90));

/** A triangle seen from both sides, with the attributes merge() needs. */
function gable(x: number, back: number, front: number): BufferGeometry {
  const y = WALL_HEIGHT;
  const top = [x, y + ROOF_HEIGHT, (back + front) / 2];
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([x, y, back, x, y, front, ...top, x, y, front, x, y, back, ...top], 3));
  g.setAttribute('uv', new Float32BufferAttribute(new Array<number>(12).fill(0), 2));
  g.computeVertexNormals();
  return part(g, GABLE);
}

/** The roof over the building, its front edge behind the sign, which it passes on the way up. */
export function roofParts(layout: ShopLayout): { solid: BufferGeometry; glass: BufferGeometry } {
  const room = buildingArea(layout);
  const back = room.minZ - WALL_THICKNESS;
  const front = room.maxZ + WALL_THICKNESS - 0.4;
  const cx = (room.minX + room.maxX) / 2;
  const width = room.maxX - room.minX + 2 * WALL_THICKNESS + 0.5;
  const half = (front - back) / 2;
  const tilt = Math.atan(ROOF_HEIGHT / half);
  const row = Math.hypot(half, ROOF_HEIGHT) / ROOF_ROWS + 0.03;
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < ROOF_ROWS; i++) {
    const t = (i + 0.5) / ROOF_ROWS;
    const y = WALL_HEIGHT + t * ROOF_HEIGHT + (i % 2) * ROW_STEP;
    const color = ROOF_COLORS[i % 2]!;
    parts.push(part(box(width, 0.08, row), color, cx, y, front - t * half, 0, tilt), part(box(width, 0.08, row), color, cx, y, back + t * half, 0, -tilt));
  }
  const ridgeY = WALL_HEIGHT + ROOF_HEIGHT;
  const edge = (width - 0.5) / 2;
  parts.push(part(box(width + 0.05, 0.14, 0.22), RIDGE, cx, ridgeY + 0.03, back + half), gable(cx - edge, back, front), gable(cx + edge, back, front));
  const door = layout.door.x;
  parts.push(part(box(0.6, 1.3, 0.6), 0xd9b48c, door - 1, ridgeY, back + half * 1.25), part(box(0.8, 0.16, 0.8), RIDGE, door - 1, ridgeY + 0.7, back + half * 1.25));
  // The dormer: a small house in the front slope.
  const dx = door + 2.75;
  const dz = front - half * 0.28;
  const dy = WALL_HEIGHT + 0.55;
  parts.push(part(box(1.15, 0.9, 1.5), GABLE, dx, dy + 0.25, dz - 0.75));
  for (const side of [-1, 1]) parts.push(part(box(0.86, 0.08, 1.8), ROOF_COLORS[1], dx + side * 0.34, dy + 0.88, dz - 0.72, 0, 0, -side * 0.6));
  const frame = PALETTE.woodDark;
  parts.push(part(box(0.72, 0.68, 0.06), frame, dx, dy + 0.3, dz + 0.01), part(box(0.05, 0.6, 0.1), frame, dx, dy + 0.3, dz + 0.03), part(box(0.62, 0.05, 0.1), frame, dx, dy + 0.3, dz + 0.03));
  parts.push(part(box(0.86, 0.12, 0.2), PALETTE.wood, dx, dy - 0.13, dz + 0.1));
  for (let i = 0; i < 6; i++) parts.push(part(new IcosahedronGeometry(0.09, 0), i % 2 ? PALETTE.coral : PALETTE.plant, dx - 0.35 + i * 0.14, dy - 0.03, dz + 0.12));
  return { solid: merge(parts), glass: merge([part(box(0.62, 0.58, 0.08), 0xffd9a0, dx, dy + 0.3, dz + 0.01)]) };
}

/** Above every crown of treeParts, m. */
const TREES_TOP = 7.2;

function treeParts(x: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const blob = (dx: number, y: number, r: number, color: number): void => void parts.push(part(new IcosahedronGeometry(r, 1), color, x + dx, y, -9.5));
  blob(-2.8, 3.6, 1.2, PALETTE.plant);
  blob(2, 4.1, 1.2, PALETTE.plant);
  blob(2.6, 5.2, 0.8, PALETTE.plant);
  blob(3.6, 3.8, 1.8, PALETTE.plantDark);
  blob(-4.6, 4.6, 1.5, PALETTE.plant);
  blob(6.8, 5, 1.5, PALETTE.plant);
  for (const [y, r] of [[3.4, 1.3], [4.8, 1], [6, 0.65]] as const) parts.push(part(cyl(0, r, 1.9, 6), PALETTE.plantDark, x + 0.5, y, -9.8));
  return merge(parts);
}

/** The delivery (#265): a box with a small one on it, right of the door, taped up in the shop's colours. */
export function boxParts(doorX: number): BufferGeometry {
  const [x, z] = [doorX + 1.75, 6.75];
  const card = 0xd6a15f;
  return merge([
    part(box(0.62, 0.46, 0.5), card, x, 0.23, z),
    part(box(0.63, 0.47, 0.09), 0xf6e7d2, x, 0.23, z),
    part(box(0.17, 0.13, 0.02), 0xf76b5a, x + 0.17, 0.22, z + 0.25),
    part(box(0.36, 0.28, 0.32), card, x - 0.07, 0.6, z - 0.03),
    part(box(0.37, 0.29, 0.07), 0x3dbd8f, x - 0.07, 0.6, z - 0.03),
  ]);
}

export class OpeningView {
  private readonly root = new Group();
  private readonly roof = new Group();
  private readonly backdrop = new Group();
  readonly trees = new Mesh(new BufferGeometry(), SHARED_MATERIAL);
  private readonly roofMesh = new Mesh(new BufferGeometry(), SHARED_MATERIAL);
  private readonly roofGlass = new Mesh(new BufferGeometry(), GLASS_MATERIAL);
  private readonly bulbs = new Mesh(new BufferGeometry(), GLOW_MATERIAL);
  private readonly sky: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly stars: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly warm = new MeshBasicMaterial({ color: new Color(1, 0.62, 0.26), map: puffTexture(), transparent: true, blending: AdditiveBlending, depthWrite: false });
  private readonly glow = new Mesh(new BufferGeometry(), this.warm);
  private readonly box = new Mesh(new BufferGeometry(), SHARED_MATERIAL);
  private layout: ShopLayout | null = null;
  private evening = -1;

  constructor(scene: Scene) {
    // Segments a metre and a half high: the gradient is in the vertices.
    const sky = new PlaneGeometry(240, 60, 1, 40).translate(0, 29, 0);
    sky.setAttribute('color', new Float32BufferAttribute(new Float32Array(sky.getAttribute('position').count * 3), 3));
    this.sky = new Mesh(sky, new MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    const stars: BufferGeometry[] = [];
    for (let i = 0; i < 26; i++) stars.push(new PlaneGeometry(0.09, 0.09).translate(((i * 7.3) % 34) - 17, 5.5 + ((i * 3.7) % 9), 0.1));
    this.stars = new Mesh(merge(stars), new MeshBasicMaterial({ color: 0xfff4dc, transparent: true, toneMapped: false }));
    const cloud = (x: number, y: number): BufferGeometry[] => [0, 1, 2].map((i) => part(new IcosahedronGeometry(1, 1).scale(1.5 - i * 0.3, 0.32, 0.2), 0xfff4e6, x + i * 1.1, y + (i % 2) * 0.22, 0.4));
    this.backdrop.add(this.sky, this.stars, new Mesh(merge([...cloud(-6, 8.6), ...cloud(4.5, 9.6)]), SHARED_MATERIAL));
    this.roof.add(this.roofMesh, this.roofGlass);
    this.root.add(this.backdrop, this.trees, this.roof, this.bulbs, this.glow, this.box);
    // check-layout.mjs measures how much of it shows.
    this.box.name = 'delivery-box';
    this.root.visible = false;
    scene.add(this.root);
  }

  /** On the street or on the way in. */
  get active(): boolean {
    return this.root.visible;
  }

  hide(): void {
    this.root.visible = false;
  }

  /** Puts everything where it is at `pose`, over the shop built from `layout`, at game `minute`. */
  update(layout: ShopLayout, pose: OpeningPose, minute: number): void {
    if (layout !== this.layout) this.build(layout);
    this.root.visible = true;
    this.box.visible = pose.box === true;
    const { k } = pose;
    const u = roofProgress(k);
    this.roof.position.y = WALL_HEIGHT + ROOF_LIFT * u * u;
    this.roof.rotation.x = -ROOF_TILT * Math.min(1, u);
    // The bulbs hang on the wall.
    this.bulbs.position.y = -wallDrop(k) * WALL_HEIGHT;
    this.bulbs.visible = k < 0.85;
    const { geometry } = this.bulbs;
    geometry.setDrawRange(0, pose.lit === undefined ? Infinity : (geometry.getAttribute('position').count / BULBS) * pose.lit);
    this.backdrop.position.z = SKY_Z - 90 * k * k;
    // Down through the lawn: pressed flat they would lie on it as green discs.
    const down = smooth(k * 2 - 0.6);
    this.trees.position.y = -TREES_TOP * down;
    this.trees.visible = down < 1;
    const evening = eveningFactor(minute);
    this.warm.opacity = 0.97 * evening * (1 - smooth(k * 2 - 1));
    this.stars.material.opacity = evening;
    if (evening !== this.evening) this.paintSky(evening);
  }

  private paintSky(evening: number): void {
    this.evening = evening;
    const at = this.sky.geometry.getAttribute('position');
    const colors = this.sky.geometry.getAttribute('color') as BufferAttribute;
    const mix = (i: 0 | 1): Color => new Color().setHex(SKY.day[i], SRGBColorSpace).lerp(new Color().setHex(SKY.evening[i], SRGBColorSpace), evening);
    const [low, high, c] = [mix(0), mix(1), new Color()];
    for (let i = 0; i < at.count; i++) {
      c.copy(low).lerp(high, clamp01(at.getY(i) / SKY_FADE));
      colors.setXYZ(i, c.r, c.g, c.b);
    }
    colors.needsUpdate = true;
  }

  private build(layout: ShopLayout): void {
    this.layout = layout;
    const set = (mesh: Mesh, geometry: BufferGeometry): void => {
      mesh.geometry.dispose();
      mesh.geometry = geometry;
    };
    const { solid, glass } = roofParts(layout);
    // The roof turns about its back edge.
    const backZ = buildingArea(layout).minZ - WALL_THICKNESS;
    set(this.roofMesh, solid.translate(0, -WALL_HEIGHT, -backZ));
    set(this.roofGlass, glass.translate(0, -WALL_HEIGHT, -backZ));
    this.roof.position.z = backZ;
    this.roofMesh.castShadow = this.roofMesh.receiveShadow = true;
    set(this.trees, treeParts(layout.door.x));
    set(this.box, boxParts(layout.door.x));
    const front = buildingArea(layout).maxZ + WALL_THICKNESS;
    const bulbs: BufferGeometry[] = [];
    for (let i = 0; i < BULBS; i++) {
      const { x, y } = bulbSpot(i);
      bulbs.push(part(new IcosahedronGeometry(0.055, 1), PALETTE.bulb, layout.door.x + x, y, front + BULB_OUT));
    }
    set(this.bulbs, merge(bulbs));
    this.bulbs.name = 'opening-bulbs';
    const pool = (x: number, w: number): BufferGeometry => new PlaneGeometry(w, 2.6).rotateX(-Math.PI / 2).translate(x, 0.02, front + 1.4);
    set(this.glow, merge([pool(layout.door.x, 2.4), pool(layout.door.x - 3.2, 2), pool(layout.door.x + 3.2, 2)]));
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse((o) => (o as Mesh).geometry?.dispose());
    for (const m of [this.sky.material, this.stars.material, this.warm]) m.dispose();
  }
}
