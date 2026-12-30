import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  ConeGeometry,
  DataTexture,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  type Texture,
} from 'three';
import { NAMED_GUESTS } from '../../sim/data/namedGuests';
import { objectsOnShow, shopObjects, type GivingRegularId, type ShopObject, type ShopObjectId, type ShopObjectStage } from '../../sim/data/shopObjects';
import type { GameState } from '../../sim/types';
import type { ShopLayout } from '../../sim/upgrades';
import { COUNTER_HEIGHT } from './equipment';
import { WALL_HIDE } from './facade';
import { GLASS_MATERIAL, GLOW_MATERIAL, PALETTE, SHARED_MATERIAL, WALL_HEIGHT, box, cyl, merge, part } from './parts';
import { cssColor } from './palette';

/**
 * Objects guests gave the shop (#257): six from the named guests, three from
 * the regulars whose stories name them. They stand on the front counter, hang
 * on its front or hang on the back wall, never on the floor, so none has a
 * footprint. ShopView.pickables leaves them out: a click goes through to what
 * is behind.
 *
 * One merged mesh per place (counter, back wall) plus small glowing ones, so
 * all nine cost a handful of draw calls. They are built again only when the
 * objects on show, the shop name on the garland, or the counter and room size
 * change. World.prepare() shows the two materials of this file on an empty
 * mesh (warm), so their shaders are compiled before the first gift comes and
 * it does not stall a frame. A shop without objects draws nothing more.
 */

/** The regulars who give an object. */
const GIVING_REGULARS = Object.keys({ chi_hoa: 0, bac_hung: 0, co_lan: 0 } satisfies Record<GivingRegularId, 0>) as GivingRegularId[];

/** Every object id, in the fixed order of GiftsView.stages. */
export const SHOP_OBJECT_IDS: readonly ShopObjectId[] = [...NAMED_GUESTS.map((g) => g.id), ...GIVING_REGULARS];

/** Objects that hang on the back wall and go down with it. */
export const WALL_OBJECTS: ReadonlySet<ShopObjectId> = new Set<ShopObjectId>(['khue', 'bac_hung', 'co_lan']);

export interface GiftSpot {
  x: number;
  /** Where the object stands, or its centre when it hangs. */
  y: number;
  z: number;
}

// ---------- Places ----------

/** Front face of the counter's trim and wood panel, from the counter's middle. */
const FRONT = 0.43;
/** The vines hang just past the edge of the counter top. */
const VINE_Z = 0.5;

const SIGN_W = 1.14;
const SIGN_H = 0.58;
const DRAWING_W = 0.44;
const DRAWING_H = 0.36;
const DRAWING_PITCH = 0.52;

/**
 * x of each object on the counter per counter width, from its middle. Left to
 * right: sign (front), lamp, photo, daisies, plant, small cat, cat, register.
 */
interface CounterSpots {
  thinh: number;
  luan: number;
  photo: number;
  hoa: number;
  suong: number;
  kitten: number;
  triet: number;
  /** Na's drawings on the front, the first one first. */
  drawings: readonly number[];
}

function counterSpots(width: number): CounterSpots {
  const half = width / 2;
  const thinh = -half + 0.08 + SIGN_W / 2;
  const last = half - 0.06 - DRAWING_W / 2;
  if (width < 4) {
    // The vines take the middle of the front, so two drawings fit, not three.
    return { thinh, luan: -1.08, photo: -0.72, hoa: -0.36, suong: 0.14, kitten: 0.41, triet: 0.65, drawings: [last, last - DRAWING_PITCH + 0.04] };
  }
  const drawings = [last - DRAWING_PITCH, last - 2 * DRAWING_PITCH, last];
  if (width < 5.5) return { thinh, luan: -0.95, photo: -0.5, hoa: 0, suong: 0.46, kitten: 1.02, triet: 1.36, drawings };
  return { thinh, luan: -0.96, photo: -0.47, hoa: 0.37, suong: 1, kitten: 1.7, triet: 2.1, drawings };
}

/** Centre of the clock and the card on the back wall, from the middle of the room: both sides of the menu board (facadePlan). */
const CLOCK_X = 0.1;
const CARD_X = 2.12;

/** Middle of a short garland, from the middle of the room: over the shelves, in view on a phone. */
const GARLAND_X = -1.8;
const FLAG_PITCH = 0.47;
/** Longest garland; more letters get smaller flags. */
const GARLAND_MAX = 7.8;
/** Garland posts stay this far inside the building's left edge. */
const GARLAND_MARGIN = 0.25;

/** Where the garland hangs for `cells` letters and spaces: x of its left end, width of one cell. */
export function garlandSpan(layout: ShopLayout, cells: number): { x: number; pitch: number } {
  const { minX, maxX } = layout.indoor;
  const pitch = Math.min(FLAG_PITCH, GARLAND_MAX / Math.max(1, cells));
  return { x: Math.max(minX + GARLAND_MARGIN, (minX + maxX) / 2 + GARLAND_X - (cells * pitch) / 2), pitch };
}

/** Where each object is in this layout: the sparkle goes there. `cells` is the length of the garland. */
export function giftSpot(id: ShopObjectId, layout: ShopLayout, cells = 1): GiftSpot {
  const { pos, width } = layout.counter;
  const at = counterSpots(width);
  const middle = (layout.indoor.minX + layout.indoor.maxX) / 2;
  const wall = layout.indoor.minZ;
  switch (id) {
    case 'thinh':
      return { x: pos.x + at.thinh, y: 0.585, z: pos.z + FRONT };
    case 'nguyet':
      return { x: pos.x + at.drawings[0]!, y: 0.6, z: pos.z + FRONT };
    case 'luan':
      return { x: pos.x + at.luan, y: COUNTER_HEIGHT, z: pos.z + 0.08 };
    case 'suong':
      return { x: pos.x + at.suong, y: COUNTER_HEIGHT, z: pos.z + 0.2 };
    case 'triet':
      return { x: pos.x + at.triet, y: COUNTER_HEIGHT, z: pos.z + 0.12 };
    case 'chi_hoa':
      return { x: pos.x + at.hoa, y: COUNTER_HEIGHT, z: pos.z + 0.1 };
    case 'bac_hung':
      return { x: middle + CLOCK_X, y: 1.6, z: wall };
    case 'co_lan':
      return { x: middle + CARD_X, y: 1.55, z: wall };
    case 'khue': {
      const { x, pitch } = garlandSpan(layout, cells);
      return { x: x + (cells * pitch) / 2, y: WALL_HEIGHT + 0.4, z: wall - 0.1 };
    }
  }
}

/** Sparkle height over an object's spot. */
const SPARKLE_UP: Readonly<Record<ShopObjectId, number>> = { suong: 0.25, thinh: 0, khue: 0, luan: 0.35, nguyet: 0, triet: 0.25, chi_hoa: 0.25, bac_hung: 0, co_lan: 0 };

// ---------- Geometry ----------

/** Turns parts built around a local origin (facing +z) and moves them into place. */
function placed(parts: BufferGeometry[], x: number, y: number, z: number, yaw = 0, scale = 1): BufferGeometry[] {
  for (const g of parts) {
    if (scale !== 1) g.scale(scale, scale, scale);
    if (yaw) g.rotateY(yaw);
    g.translate(x, y, z);
  }
  return parts;
}

const ico = (r: number): IcosahedronGeometry => new IcosahedronGeometry(r, 0);

/** Leaves of one vine: [x, y below the counter top] each. */
type Vine = readonly (readonly [number, number])[];
const VINES_NEW: readonly Vine[] = [
  [[-0.17, -0.03], [-0.13, -0.13], [-0.19, -0.23]],
  [[-0.02, -0.04], [0.04, -0.14], [-0.02, -0.25], [0.05, -0.35]],
];
const VINES_GROWN: readonly Vine[] = [
  [[-0.26, -0.03], [-0.32, -0.13], [-0.25, -0.23], [-0.31, -0.34], [-0.24, -0.45]],
  [[-0.08, -0.03], [-0.13, -0.14], [-0.06, -0.25], [-0.12, -0.36], [-0.05, -0.48], [-0.11, -0.6]],
  [[0.11, -0.03], [0.05, -0.14], [0.13, -0.26], [0.07, -0.38], [0.14, -0.5]],
];

/** Pothos in a white pot; the vines hang over the counter's front. `y` is the counter top, z the pot's middle. */
function plantParts(stage: ShopObjectStage, vineZ: number): BufferGeometry[] {
  const parts = [
    part(cyl(0.14, 0.1, 0.17, 8), PALETTE.cup, 0, 0.085, 0),
    part(cyl(0.15, 0.15, 0.04, 8), PALETTE.pot, 0, 0.18, 0),
    part(ico(0.19), PALETTE.plant, 0, 0.33, 0),
    part(ico(0.12), PALETTE.plantDark, 0.12, 0.27, 0.06),
    part(ico(0.12), PALETTE.plantDark, -0.12, 0.29, 0.05),
  ];
  for (const vine of stage === 2 ? VINES_GROWN : VINES_NEW) {
    const [x0] = vine[0]!;
    const low = vine[vine.length - 1]![1];
    parts.push(part(box(0.018, -low, 0.018), PALETTE.plantDark, x0, low / 2, vineZ), part(ico(0.05), PALETTE.plant, x0 * 0.7, 0.04, vineZ - 0.11));
    vine.forEach(([x, y], k) => parts.push(part(ico(0.058), k % 2 === 0 ? PALETTE.plant : PALETTE.plantDark, x, y, vineZ + 0.02, k)));
  }
  return parts;
}

/** Sign of a closed coffee shop: a cup and two lines of paint, faded, then painted again. Centred, its back on z = 0. */
function signParts(stage: ShopObjectStage): BufferGeometry[] {
  const fresh = stage === 2;
  const board = fresh ? PALETTE.blue : PALETTE.blueFaded;
  const paint = fresh ? PALETTE.cream : PALETTE.stone;
  const line = fresh ? PALETTE.gold : PALETTE.stone;
  const z = 0.05;
  const parts = [
    part(box(SIGN_W, SIGN_H, 0.04), fresh ? PALETTE.gold : PALETTE.wood, 0, 0, 0.02),
    part(box(SIGN_W - 0.1, SIGN_H - 0.1, 0.02), board, 0, 0, 0.04),
    part(box(0.28, 0.16, 0.02), paint, -0.24, 0.0, z),
    part(box(0.2, 0.05, 0.02), paint, -0.24, -0.1, z),
    part(box(0.1, 0.03, 0.02), paint, -0.06, 0.05, z),
    part(box(0.1, 0.03, 0.02), paint, -0.06, -0.04, z),
    part(box(0.03, 0.12, 0.02), paint, -0.025, 0.005, z),
    part(box(0.42, 0.03, 0.02), paint, -0.23, -0.155, z),
    part(box(0.025, 0.07, 0.02), paint, -0.29, 0.14, z, 0, 0, 0.3),
    part(box(0.025, 0.07, 0.02), paint, -0.19, 0.14, z, 0, 0, 0.3),
    part(box(0.32, 0.05, 0.02), line, 0.26, 0.06, z),
    part(box(0.22, 0.05, 0.02), line, 0.21, -0.05, z),
  ];
  // Paint gone from the corners.
  if (!fresh) parts.push(part(box(0.12, 0.05, 0.02), PALETTE.wood, 0.42, -0.18, z - 0.005), part(box(0.05, 0.1, 0.02), PALETTE.wood, -0.48, 0.15, z - 0.005), part(box(0.07, 0.04, 0.02), PALETTE.wood, 0.12, 0.19, z - 0.005));
  return parts;
}

/** Yaw that turns the lamp and the cats toward the usual camera. */
const TO_CAMERA = 0.45;

/** Banker's lamp: gold foot and stem, long green shade. The lens is lampLens(). */
function lampParts(): BufferGeometry[] {
  // Four-sided and stretched along x: a hipped shade.
  const shade = cyl(0.1, 0.17, 0.12, 4);
  shade.rotateY(Math.PI / 4);
  shade.scale(1.9, 1, 1);
  return [
    part(cyl(0.12, 0.15, 0.04, 8), PALETTE.gold, 0, 0.02, 0),
    part(cyl(0.022, 0.03, 0.34, 6), PALETTE.gold, 0, 0.2, 0),
    part(shade, PALETTE.plantDark, 0, 0.44, 0),
    part(box(0.27, 0.02, 0.14), PALETTE.mint, 0, 0.505, 0),
    part(ico(0.025), PALETTE.gold, 0, 0.53, 0),
  ];
}

/** Lit edge under the shade, on GLASS_MATERIAL: plain glass by day, warm light in the evening. */
function lampLens(): BufferGeometry {
  return part(box(0.48, 0.03, 0.26), PALETTE.cream, 0, 0.37, 0);
}

/** Radius of the light the lamp throws on the counter top. */
const LAMP_POOL = 0.4;

/** Disc of light, warm in the middle and black (nothing, when added) at its rim. */
function poolGeometry(x: number, y: number, z: number): BufferGeometry {
  const n = 16;
  const pos: number[] = [];
  const color: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const b = ((i + 1) / n) * Math.PI * 2;
    pos.push(x, y, z, x + Math.sin(a) * LAMP_POOL, y, z + Math.cos(a) * LAMP_POOL, x + Math.sin(b) * LAMP_POOL, y, z + Math.cos(b) * LAMP_POOL);
    color.push(1, 1, 1, 0, 0, 0, 0, 0, 0);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3));
  return g;
}

/** Three people side by side, flat on a sheet: the old team in the photo, the baristas in a drawing. */
function peopleParts(scale: number, z: number, y: number): BufferGeometry[] {
  return [PALETTE.coral, PALETTE.mint, PALETTE.blue].flatMap((shirt, k) => {
    const x = (k - 1) * 0.1 * scale;
    return [part(box(0.07 * scale, 0.12 * scale, 0.01), shirt, x, y - 0.04 * scale, z), part(box(0.055 * scale, 0.055 * scale, 0.01), PALETTE.woodLight, x, y + 0.055 * scale, z)];
  });
}

/** Photo of the old team in a small frame, leaning back. */
function photoParts(): BufferGeometry[] {
  const parts = [part(box(0.24, 0.24, 0.025), PALETTE.woodDark, 0, 0, 0), part(box(0.2, 0.2, 0.01), PALETTE.cream, 0, 0, 0.014), ...peopleParts(0.6, 0.021, 0)];
  for (const g of parts) g.rotateX(-0.2);
  return placed(parts, 0, 0.125, 0);
}

/** One of Na's drawings on a sheet taped to the counter: the shop, the baristas, a cup. Centred, its back on z = 0. */
function drawingParts(k: number): BufferGeometry[] {
  const z = 0.016;
  const parts = [part(box(DRAWING_W, DRAWING_H, 0.012), PALETTE.cream, 0, 0, 0.006), part(box(0.1, 0.035, 0.008), PALETTE.gold, 0, DRAWING_H / 2, z)];
  if (k === 0) {
    parts.push(
      part(box(DRAWING_W - 0.06, 0.07, 0.008), PALETTE.plant, 0, -0.115, z),
      part(box(0.18, 0.1, 0.01), PALETTE.coral, -0.05, -0.05, z),
      // Roof: a three-sided prism, one corner up.
      part(new ConeGeometry(0.16, 0.12, 4, 1, false, Math.PI / 4).scale(1, 1, 0.06), PALETTE.woodDark, -0.05, 0.055, z),
      part(box(0.05, 0.07, 0.012), PALETTE.woodDark, -0.05, -0.06, z),
      part(cyl(0.04, 0.04, 0.01, 8), PALETTE.gold, 0.14, 0.09, z, 0, Math.PI / 2),
    );
  } else if (k === 1) {
    parts.push(...peopleParts(1.15, z, 0), part(box(DRAWING_W - 0.06, 0.03, 0.008), PALETTE.wood, 0, -0.135, z));
  } else {
    parts.push(
      part(box(0.18, 0.13, 0.01), PALETTE.gold, -0.02, -0.04, z),
      part(box(0.05, 0.07, 0.01), PALETTE.gold, 0.1, -0.03, z),
      part(box(0.26, 0.025, 0.01), PALETTE.mint, -0.01, -0.12, z),
      part(box(0.02, 0.07, 0.01), PALETTE.coral, -0.06, 0.08, z),
      part(box(0.02, 0.07, 0.01), PALETTE.mint, 0.02, 0.08, z),
    );
  }
  const tilt = [0.04, -0.05, 0.05][k]!;
  for (const g of parts) g.rotateZ(tilt);
  return parts;
}

/** Clay cat sitting up, its left ear a little off, with a collar. */
function catParts(glaze: number, collar: number): BufferGeometry[] {
  return [
    part(cyl(0.085, 0.16, 0.28, 8), glaze, 0, 0.14, 0),
    part(cyl(0.1, 0.1, 0.035, 8), collar, 0, 0.275, 0),
    part(ico(0.13), glaze, 0, 0.38, 0.01),
    part(new ConeGeometry(0.05, 0.12, 4), glaze, 0.07, 0.51, 0, 0, 0, -0.15),
    part(new ConeGeometry(0.05, 0.1, 4), glaze, -0.08, 0.49, 0, 0, 0, 0.55),
    part(box(0.025, 0.035, 0.02), PALETTE.chalkboard, 0.045, 0.39, 0.12),
    part(box(0.025, 0.035, 0.02), PALETTE.chalkboard, -0.045, 0.39, 0.12),
    part(box(0.025, 0.02, 0.02), PALETTE.coral, 0, 0.35, 0.13),
    part(cyl(0.03, 0.03, 0.2, 5), glaze, 0.15, 0.06, 0.03, 0, Math.PI / 2, 0.3),
  ];
}

/** Heads of the daisies: x, y, z from the rim of the glass; the vase takes them all. */
const DAISIES: readonly (readonly [number, number, number])[] = [
  [0, 0.2, 0.02],
  [-0.09, 0.13, 0.04],
  [0.09, 0.14, 0.02],
  [0.02, 0.1, 0.1],
  [-0.05, 0.24, -0.04],
  [0.12, 0.22, -0.03],
  [-0.14, 0.2, -0.02],
  [0.07, 0.29, -0.02],
];

/** Daisies in a water glass, then a fuller bunch in a blue vase. */
function daisyParts(stage: ShopObjectStage): BufferGeometry[] {
  const vase = stage === 2;
  const rim = vase ? 0.24 : 0.15;
  const parts = vase
    ? [part(cyl(0.1, 0.07, 0.16, 8), PALETTE.blue, 0, 0.08, 0), part(cyl(0.07, 0.1, 0.08, 8), PALETTE.blue, 0, 0.2, 0)]
    : [part(cyl(0.07, 0.055, rim, 8), PALETTE.glass, 0, rim / 2, 0)];
  DAISIES.slice(0, vase ? DAISIES.length : 4).forEach(([x, y, z], k) => {
    parts.push(
      part(box(0.015, y + 0.04, 0.015), PALETTE.plantDark, x / 2, rim + y / 2 - 0.02, z / 2, 0, 0, -x / (y + 0.04)),
      part(ico(0.055), vase && k % 3 === 2 ? PALETTE.coral : PALETTE.cream, x, rim + y, z),
      part(ico(0.026), PALETTE.gold, x + 0.025, rim + y + 0.03, z + 0.03),
    );
  });
  return parts;
}

/** Pendulum clock; centred, its back on z = 0. */
function clockParts(): BufferGeometry[] {
  return [
    part(box(0.38, 0.78, 0.1), PALETTE.wood, 0, 0, 0.05),
    part(box(0.44, 0.05, 0.13), PALETTE.woodDark, 0, 0.4, 0.065),
    part(box(0.42, 0.04, 0.12), PALETTE.woodDark, 0, -0.39, 0.06),
    part(box(0.28, 0.3, 0.02), PALETTE.cream, 0, 0.19, 0.105),
    // Hands at three o'clock.
    part(box(0.022, 0.11, 0.01), PALETTE.chalkboard, 0, 0.235, 0.12),
    part(box(0.08, 0.022, 0.01), PALETTE.chalkboard, 0.035, 0.185, 0.12),
    part(box(0.24, 0.3, 0.02), PALETTE.chalkboard, 0, -0.18, 0.095),
    part(box(0.015, 0.18, 0.01), PALETTE.gold, 0, -0.14, 0.11),
    part(cyl(0.05, 0.05, 0.015, 8), PALETTE.gold, 0, -0.25, 0.112, 0, Math.PI / 2),
  ];
}

/** Card the pupils drew: a red flower on green. Centred, its back on z = 0. */
function cardParts(): BufferGeometry[] {
  return [
    part(box(0.42, 0.36, 0.02), PALETTE.cream, 0, 0, 0.01),
    part(box(0.36, 0.08, 0.01), PALETTE.plant, 0, -0.11, 0.023),
    part(box(0.02, 0.12, 0.01), PALETTE.plantDark, -0.03, -0.03, 0.024),
    part(cyl(0.075, 0.075, 0.01, 6), PALETTE.coral, -0.03, 0.07, 0.025, 0, Math.PI / 2),
    part(cyl(0.028, 0.028, 0.012, 6), PALETTE.gold, -0.03, 0.07, 0.028, 0, Math.PI / 2),
    part(cyl(0.03, 0.03, 0.01, 6), PALETTE.gold, 0.13, 0.11, 0.024, 0, Math.PI / 2),
  ];
}

// ---------- Garland ----------

/** Letter texture: a grid of cells, more than the 24 letters of the longest shop name. */
const CELLS_X = 8;
const CELLS_Y = 4;
export const GARLAND_CELLS = CELLS_X * CELLS_Y;
const CELL_W = 96;
const CELL_H = 112;
const FLAG_ASPECT = CELL_H / CELL_W;
const FLAG_COLORS: readonly number[] = [PALETTE.coral, PALETTE.gold, PALETTE.mint, PALETTE.blue];

/**
 * The shop name as one entry per flag, in capitals; a space is ' '. A letter
 * keeps its marks also when the name was typed with separate combining marks.
 */
export function garlandLetters(name: string): string[] {
  const text = (name.trim() || 'Coffee').toLocaleUpperCase('vi').normalize('NFC').replace(/\s+/g, ' ');
  const letters = typeof Intl.Segmenter === 'function' ? Array.from(new Intl.Segmenter('vi', { granularity: 'grapheme' }).segment(text), (s) => s.segment) : [...text];
  return letters.slice(0, GARLAND_CELLS);
}

/** Posts, rope and the back of every flag; a space is a small pennant. `y` 0 is the top of the wall, x 0 the first cell's left edge. */
function garlandParts(letters: readonly string[], pitch: number): BufferGeometry[] {
  const { w, h, rope } = flagSize(pitch);
  const length = letters.length * pitch;
  const parts = [part(box(length + 0.12, 0.022, 0.022), PALETTE.woodDark, length / 2, rope, 0)];
  for (const x of [-0.06, length + 0.06]) {
    parts.push(part(box(0.045, rope + 0.1, 0.045), PALETTE.woodDark, x, (rope + 0.1) / 2, 0), part(ico(0.05), PALETTE.gold, x, rope + 0.12, 0));
  }
  letters.forEach((letter, i) => {
    const x = (i + 0.5) * pitch;
    if (letter === ' ') {
      // Three-sided prism with one corner down.
      parts.push(part(cyl(w * 0.52, w * 0.52, 0.02, 3), FLAG_COLORS[i % FLAG_COLORS.length]!, x, rope - w * 0.3, 0.02, 0, Math.PI / 2));
    } else parts.push(part(box(w, h, 0.02), PALETTE.cream, x, rope - h / 2, 0.02));
  });
  return parts;
}

function flagSize(pitch: number): { w: number; h: number; rope: number } {
  const w = pitch * 0.86;
  const h = w * FLAG_ASPECT;
  return { w, h, rope: h + 0.14 };
}

/** The painted front of every letter flag, each showing its cell of the texture. */
function lettersGeometry(letters: readonly string[], pitch: number): BufferGeometry | null {
  const { w, h, rope } = flagSize(pitch);
  const quads: BufferGeometry[] = [];
  letters.forEach((letter, i) => {
    if (letter === ' ') return;
    const g = new PlaneGeometry(w, h).toNonIndexed();
    const uv = g.getAttribute('uv');
    const col = i % CELLS_X;
    const row = Math.floor(i / CELLS_X);
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (col + uv.getX(k)) / CELLS_X, 1 - (row + 1 - uv.getY(k)) / CELLS_Y);
    g.translate((i + 0.5) * pitch, rope - h / 2, 0.032);
    quads.push(g);
  });
  return quads.length > 0 ? merge(quads) : null;
}

/** Fairy lights between the flags. */
function garlandLights(letters: readonly string[], pitch: number): BufferGeometry {
  const { rope } = flagSize(pitch);
  return merge(Array.from({ length: letters.length + 1 }, (_, i) => part(ico(0.042), PALETTE.bulb, i * pitch, rope - 0.02, 0.05)));
}

/** Canvas of the letter texture; null without OffscreenCanvas (tests, jsdom). */
function letterCanvas(): OffscreenCanvas | null {
  return typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(CELLS_X * CELL_W, CELLS_Y * CELL_H);
}

function drawLetters(canvas: OffscreenCanvas, letters: readonly string[]): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = cssColor(PALETTE.cream);
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  letters.forEach((letter, i) => {
    if (letter === ' ') return;
    const x = (i % CELLS_X) * CELL_W;
    const y = Math.floor(i / CELLS_X) * CELL_H;
    const color = FLAG_COLORS[i % FLAG_COLORS.length]!;
    ctx.fillStyle = cssColor(color);
    ctx.fillRect(x + 6, y + 6, CELL_W - 12, CELL_H - 12);
    ctx.fillStyle = cssColor(color === PALETTE.gold ? PALETTE.woodDark : PALETTE.cream);
    // Room above the capital for stacked marks (Ẫ) and below it for a dot (Ậ).
    ctx.font = `700 72px 'Nunito Canvas', sans-serif`;
    ctx.fillText(letter, x + CELL_W / 2, y + CELL_H * 0.79, CELL_W - 20);
  });
}

// ---------- View ----------

/** One triangle of zero size: lets a material compile, draws nothing. */
function emptyGeometry(): BufferGeometry {
  const g = new BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(3 * size), size));
  return g;
}

/** Warm light of the desk lamp on the counter, at full evening glow. */
const POOL_COLOR = PALETTE.bulb;
const POOL_OPACITY = 0.55;

export class GiftsView {
  readonly root = new Group();
  /** What stands on the counter or hangs on its front; bounces with it. */
  private readonly counter = new Group();
  /** What hangs on the back wall; goes down and hides with it. */
  private readonly wall = new Group();
  /** Meshes of the current build (geometry owned here, shared materials). */
  private readonly built: Mesh[] = [];
  private readonly canvas = letterCanvas();
  private readonly texture: Texture;
  private readonly letterMaterial: MeshStandardMaterial;
  private readonly letters: Mesh;
  private readonly poolMaterial: MeshBasicMaterial;
  private readonly pool: Mesh;

  /** Stage of each object the shop was given, put away or not (0: not given), in SHOP_OBJECT_IDS order. */
  readonly stages = new Uint8Array(SHOP_OBJECT_IDS.length);
  /** Foot of each object that stands on the counter: its middle and radius, for the contact shadows (ground.ts). What hangs has none. */
  readonly contacts: { x: number; z: number; r: number }[] = [];
  /** The fields of the state the objects come from, as last read. */
  private readonly seen: number[] = new Array<number>(NAMED_GUESTS.length * 2 + GIVING_REGULARS.length * 3).fill(-1);
  private shown: ShopObject[] = [];
  private name: string | null = null;
  private drawn: string | null = null;
  private cells = 1;
  private layout: ShopLayout | null = null;
  private buildKey = '';
  private warming = false;
  private hasLetters = false;
  private hasPool = false;
  private builds = 0;

  constructor() {
    this.texture = this.canvas ? new CanvasTexture(this.canvas) : new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.texture.needsUpdate = true;
    this.letterMaterial = new MeshStandardMaterial({ map: this.texture, flatShading: true, roughness: 0.82, metalness: 0 });
    this.letters = new Mesh(emptyGeometry(), this.letterMaterial);
    this.letters.name = 'gift-letters';
    this.poolMaterial = new MeshBasicMaterial({ color: POOL_COLOR, vertexColors: true, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    this.pool = new Mesh(emptyGeometry(), this.poolMaterial);
    this.pool.name = 'gift-lamp-light';
    this.root.name = 'gifts';
    this.wall.name = 'gifts-wall';
    this.counter.name = 'gifts-counter';
    this.root.add(this.counter, this.wall);
  }

  /** Shows the objects of `state` in `layout`; true when it built them again. Allocates only when something changed. */
  update(state: GameState, layout: ShopLayout): boolean {
    const given = this.read(state);
    if (given) {
      for (const o of shopObjects(state)) this.stages[SHOP_OBJECT_IDS.indexOf(o.id)] = o.stage;
      this.shown = objectsOnShow(state);
    }
    if (!given && layout === this.layout && state.shopName === this.name) return false;
    this.layout = layout;
    this.name = state.shopName;
    const { indoor, counter } = layout;
    const list = this.shown.map((o) => `${o.id}${o.stage}`).join();
    const name = this.shown.some((o) => o.id === 'khue') ? this.name : '';
    const key = `${list}|${counter.width},${counter.pos.x},${counter.pos.z}|${indoor.minX},${indoor.maxX},${indoor.minZ}|${name}`;
    if (key === this.buildKey) return false;
    this.buildKey = key;
    this.build(layout);
    return true;
  }

  /** Copies the fields shopObjects() reads; true when one of them changed. */
  private read(state: GameState): boolean {
    let changed = false;
    let k = 0;
    for (let i = 0; i < NAMED_GUESTS.length; i++) {
      const g = state.namedGuests?.[NAMED_GUESTS[i]!.id];
      changed = this.note(k++, g?.gift ?? 0) || changed;
      changed = this.note(k++, g?.away ? 1 : 0) || changed;
    }
    for (let i = 0; i < GIVING_REGULARS.length; i++) {
      const r = state.regulars?.[GIVING_REGULARS[i]!];
      changed = this.note(k++, r?.visits ?? 0) || changed;
      changed = this.note(k++, r?.keptMilestones ?? 0) || changed;
      changed = this.note(k++, r?.away ? 1 : 0) || changed;
    }
    if (changed) this.stages.fill(0);
    return changed;
  }

  private note(i: number, value: number): boolean {
    if (this.seen[i] === value) return false;
    this.seen[i] = value;
    return true;
  }

  /** Shows the letters and the lamp light even when empty, while World.prepare() compiles and draws; false goes back. */
  warm(on: boolean): void {
    this.warming = on;
    this.attach();
  }

  /** Keeps the letters and the lamp light in the scene only while they have something to draw, or warm up. */
  private attach(): void {
    if (this.warming || this.hasLetters) this.wall.add(this.letters);
    else this.letters.removeFromParent();
    if (this.warming || this.hasPool) this.counter.add(this.pool);
    else this.pool.removeFromParent();
  }

  /** Where object `id` stands now, for the sparkle; null when it is put away, not given, or its wall is down. */
  anchor(id: ShopObjectId): GiftSpot | null {
    if (!this.layout || !this.shown.some((o) => o.id === id)) return null;
    if (WALL_OBJECTS.has(id) && !this.wall.visible) return null;
    const spot = giftSpot(id, this.layout, this.cells);
    spot.y += SPARKLE_UP[id];
    return spot;
  }

  /** Objects drawn now and how often the meshes were built (tests). */
  stats(): { shown: readonly ShopObject[]; builds: number; wallVisible: boolean; glow: number } {
    return { shown: this.shown, builds: this.builds, wallVisible: this.wall.visible, glow: this.poolMaterial.opacity / POOL_OPACITY };
  }

  /** Shrinks what hangs on the back wall with it, and hides it when the wall is down. */
  syncWall(height: number): void {
    this.wall.scale.y = height / WALL_HEIGHT;
    this.wall.visible = height > WALL_HIDE;
  }

  /** Scales what stands on the counter with it, about the counter's own origin, while a purchase makes it bounce. */
  followCounter(counter: Object3D): void {
    const k = counter.scale.x;
    this.counter.scale.setScalar(k);
    this.counter.position.set(counter.position.x * (1 - k), counter.position.y, counter.position.z * (1 - k));
  }

  /** Light of the desk lamp: `glow` 0 (day) .. 1 (night). The lens and the fairy lights follow the shared materials. */
  setGlow(glow: number): void {
    this.poolMaterial.opacity = Math.min(1, Math.max(0, glow)) * POOL_OPACITY;
  }

  dispose(): void {
    this.clear();
    this.letters.geometry.dispose();
    this.pool.geometry.dispose();
    this.letterMaterial.dispose();
    this.poolMaterial.dispose();
    this.texture.dispose();
    this.root.removeFromParent();
  }

  private clear(): void {
    for (const mesh of this.built) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.built.length = 0;
  }

  private add(parent: Group, geometry: BufferGeometry, material: Mesh['material'], shadows = false): void {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    parent.add(mesh);
    this.built.push(mesh);
  }

  private setGeometry(mesh: Mesh, geometry: BufferGeometry | null): void {
    mesh.geometry.dispose();
    mesh.geometry = geometry ?? emptyGeometry();
  }

  private build(layout: ShopLayout): void {
    this.builds++;
    this.clear();
    this.contacts.length = 0;
    const stands = (x: number, z: number, r: number): void => void this.contacts.push({ x, z, r });
    const counter: BufferGeometry[] = [];
    const wall: BufferGeometry[] = [];
    let letters: BufferGeometry | null = null;
    let pool: BufferGeometry | null = null;
    const at = counterSpots(layout.counter.width);
    const { x: cx, z: cz } = layout.counter.pos;
    for (const { id, stage } of this.shown) {
      if (id === 'khue') this.cells = garlandLetters(this.name ?? '').length;
      const s = giftSpot(id, layout, this.cells);
      switch (id) {
        case 'suong':
          counter.push(...placed(plantParts(stage, VINE_Z - (s.z - cz)), s.x, s.y, s.z));
          stands(s.x, s.z, 0.1);
          break;
        case 'thinh':
          counter.push(...placed(signParts(stage), s.x, s.y, s.z));
          break;
        case 'luan':
          counter.push(...placed(lampParts(), s.x, s.y, s.z));
          this.add(this.counter, merge(placed([lampLens()], s.x, s.y, s.z)), GLASS_MATERIAL);
          pool = poolGeometry(s.x, s.y + 0.006, s.z);
          stands(s.x, s.z, 0.15);
          if (stage === 2) {
            counter.push(...placed(photoParts(), cx + at.photo, s.y, s.z + 0.08, TO_CAMERA));
            stands(cx + at.photo, s.z + 0.08, 0.08);
          }
          break;
        case 'nguyet':
          at.drawings.slice(0, stage === 2 ? 3 : 1).forEach((x, k) => counter.push(...placed(drawingParts(k), cx + x, s.y, s.z)));
          break;
        case 'triet':
          counter.push(...placed(catParts(PALETTE.glaze, PALETTE.coral), s.x, s.y, s.z, TO_CAMERA));
          stands(s.x, s.z, 0.16);
          if (stage === 2) {
            counter.push(...placed(catParts(PALETTE.floor, PALETTE.coral), cx + at.kitten, s.y, s.z + 0.08, TO_CAMERA, 0.58));
            stands(cx + at.kitten, s.z + 0.08, 0.09);
          }
          break;
        case 'chi_hoa':
          counter.push(...placed(daisyParts(stage), s.x, s.y, s.z));
          stands(s.x, s.z, 0.07);
          break;
        case 'bac_hung':
          wall.push(...placed(clockParts(), s.x, s.y, s.z));
          break;
        case 'co_lan':
          wall.push(...placed(cardParts(), s.x, s.y, s.z));
          break;
        case 'khue': {
          const text = garlandLetters(this.name ?? '');
          const { x, pitch } = garlandSpan(layout, text.length);
          wall.push(...placed(garlandParts(text, pitch), x, WALL_HEIGHT, s.z));
          letters = lettersGeometry(text, pitch);
          letters?.translate(x, WALL_HEIGHT, s.z);
          letters?.computeBoundingSphere();
          if (stage === 2) this.add(this.wall, garlandLights(text, pitch).translate(x, WALL_HEIGHT, s.z), GLOW_MATERIAL);
          this.paint(text);
          break;
        }
      }
    }
    if (counter.length > 0) this.add(this.counter, merge(counter), SHARED_MATERIAL, true);
    if (wall.length > 0) this.add(this.wall, merge(wall), SHARED_MATERIAL);
    this.setGeometry(this.letters, letters);
    this.setGeometry(this.pool, pool);
    this.hasLetters = letters !== null;
    this.hasPool = pool !== null;
    this.attach();
  }

  /** Draws the letters again when they changed. */
  private paint(letters: readonly string[]): void {
    const text = letters.join('');
    if (!this.canvas || text === this.drawn) return;
    this.drawn = text;
    drawLetters(this.canvas, letters);
    this.texture.needsUpdate = true;
  }
}
