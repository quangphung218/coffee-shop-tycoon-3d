import { BufferAttribute, BufferGeometry, Color } from 'three';
import { PALETTE } from './palette';
import { CHAIR, type LookTier } from './shop';
import MODELS_URL from './models/shop-models.glb?url&no-inline';

/**
 * The models made in Blender (#266, scripts/models): the chair. index.ts
 * loads this module and its one file when the page is idle after the scene
 * shows, and gives the result to ShopView.useModels(). Without them (no
 * network, a damaged file) the shapes of shop.ts stay.
 *
 * readModels() reads what scripts/models/pack.mjs writes and nothing else of
 * glTF: it is 1 kB, where GLTFLoader is 14 kB (gzip).
 */

/** Part numbers in the red channel, times PARTS; the same as in scripts/models/build.py. */
export const PART = { seat: 1, legs: 2, cushion: 3 } as const;
const PARTS = 32;
/** What a baked shade of 0 leaves of a colour: warm, not grey. */
const DARK = [0.4, 0.27, 0.25] as const;

/** One mesh of the file: positions in metres, the part of each vertex and its baked shade (1 in the open). */
export interface Model {
  position: Float32Array;
  normal: Float32Array;
  part: Uint8Array;
  shade: Float32Array;
  index: Uint16Array;
}

interface Gltf {
  nodes: { name: string; mesh: number; scale: [number, number, number] }[];
  meshes: { primitives: { attributes: { POSITION: number; NORMAL: number; COLOR_0: number }; indices: number }[] }[];
  accessors: { bufferView: number; byteOffset: number; componentType: number; count: number }[];
  bufferViews: { byteOffset: number; byteLength: number; byteStride?: number }[];
}

const GLB = 0x46546c67;
const ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array } as const;

/** The meshes of a file of pack.mjs by name. Throws when the file is not one, or is cut short. */
export function readModels(file: ArrayBuffer): Map<string, Model> {
  const head = new DataView(file);
  if (file.byteLength < 28 || head.getUint32(0, true) !== GLB || head.getUint32(8, true) !== file.byteLength) throw new Error('models: not a whole .glb file');
  const size = head.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, size))) as Gltf;
  const values = (id: number, width: number): { count: number; at: (i: number, c: number) => number } => {
    const a = json.accessors[id]!;
    const view = json.bufferViews[a.bufferView]!;
    const Type = ARRAYS[a.componentType as keyof typeof ARRAYS];
    const step = (view.byteStride ?? width * Type.BYTES_PER_ELEMENT) / Type.BYTES_PER_ELEMENT;
    const all = new Type(file, 28 + size + view.byteOffset + a.byteOffset, a.count * step);
    return { count: a.count, at: (i, c) => all[i * step + c]! };
  };
  const out = new Map<string, Model>();
  for (const { name, mesh, scale } of json.nodes) {
    const { attributes, indices } = json.meshes[mesh]!.primitives[0]!;
    const [position, normal, color, index] = [values(attributes.POSITION, 3), values(attributes.NORMAL, 3), values(attributes.COLOR_0, 3), values(indices, 1)];
    const n = position.count;
    const model: Model = {
      position: Float32Array.from({ length: n * 3 }, (_, i) => (position.at(Math.floor(i / 3), i % 3) / 32767) * scale[0]),
      normal: Float32Array.from({ length: n * 3 }, (_, i) => normal.at(Math.floor(i / 3), i % 3) / 127),
      part: Uint8Array.from({ length: n }, (_, i) => Math.round((color.at(i, 0) / 255) * PARTS)),
      shade: Float32Array.from({ length: n }, (_, i) => color.at(i, 1) / 255),
      index: Uint16Array.from({ length: index.count }, (_, i) => index.at(i, 0)),
    };
    if (n === 0 || index.count === 0 || model.index.some((v) => v >= n)) throw new Error(`models: ${name} is damaged`);
    out.set(name, model);
  }
  return out;
}

/** Colours of the chair per look tier: wood legs, then steel ones with a coral cushion, then gold ones with a cream cushion. */
const CHAIR_COLORS: Record<LookTier, Record<number, number>> = {
  1: { [PART.seat]: PALETTE.mint, [PART.legs]: PALETTE.woodDark },
  2: { [PART.seat]: PALETTE.mint, [PART.legs]: PALETTE.steel, [PART.cushion]: PALETTE.coral },
  3: { [PART.seat]: PALETTE.mint, [PART.legs]: PALETTE.gold, [PART.cushion]: PALETTE.cream },
};

/** Triangles of a geometry that the shadow map draws instead of `drawRange`; ShopView switches between the two. */
export interface ShadowRange {
  start: number;
  count: number;
}

/** One geometry of `drawn`, painted, and of the rough `shadow`, whose triangles come last and only draw in the shadow map. */
function build(drawn: readonly Model[], shadow: Model, colors: Record<number, number>): BufferGeometry {
  const all = [...drawn, shadow];
  const vertices = all.reduce((n, m) => n + m.part.length, 0);
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const color = new Float32Array(vertices * 3);
  const index = new Uint16Array(all.reduce((n, m) => n + m.index.length, 0));
  const paint = new Color();
  let v = 0;
  let i = 0;
  for (const m of all) {
    position.set(m.position, v * 3);
    normal.set(m.normal, v * 3);
    for (const at of m.index) index[i++] = v + at;
    for (let k = 0; k < m.part.length; k++, v++) {
      if (m === shadow) continue;
      const hex = colors[m.part[k]!];
      if (hex === undefined) throw new Error(`models: no colour for part ${m.part[k]}`);
      paint.set(hex).toArray(color, v * 3);
      for (let c = 0; c < 3; c++) color[v * 3 + c]! *= DARK[c]! + (1 - DARK[c]!) * m.shade[k]!;
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(position, 3));
  geo.setAttribute('normal', new BufferAttribute(normal, 3));
  geo.setAttribute('color', new BufferAttribute(color, 3));
  geo.setIndex(new BufferAttribute(index, 1));
  const start = index.length - shadow.index.length;
  geo.setDrawRange(0, start);
  geo.userData.shadow = { start, count: shadow.index.length } satisfies ShadowRange;
  geo.computeBoundingSphere();
  return geo;
}

/** `m` with all that is over the seat `k` times as high: the back of tier 3 reaches CHAIR.backTop, as the one of shop.ts does. */
function stretch(m: Model, k: number): Model {
  const position = m.position.slice();
  const normal = m.normal.slice();
  for (let i = 1; i < position.length; i += 3) {
    const over = position[i]! - CHAIR.seatTop;
    if (over <= 0) continue;
    position[i] = CHAIR.seatTop + over * k;
    const [x, y, z] = [normal[i - 1]!, normal[i]! / k, normal[i + 1]!];
    const length = Math.hypot(x, y, z) || 1;
    normal.set([x / length, y / length, z / length], i - 1);
  }
  return { ...m, position, normal };
}

/** The pieces ShopView takes from the file instead of its own. */
export interface ShopModels {
  /** A new geometry for each call; the caller keeps it. */
  chair(tier: LookTier): BufferGeometry;
}

/** The pieces of a file of pack.mjs. Builds each one once, so a file that lacks something throws here and not in the middle of the game. */
export function shopModels(file: ArrayBuffer): ShopModels {
  const models = readModels(file);
  const get = (name: string): Model => {
    const m = models.get(name);
    if (!m) throw new Error(`models: no ${name} in the file`);
    return m;
  };
  const [chair, cushion, shadow] = [get('chair'), get('chair_cushion'), get('chair_shadow')];
  let top = 0;
  for (let i = 1; i < chair.position.length; i += 3) top = Math.max(top, chair.position[i]!);
  const k = (CHAIR.backTop - CHAIR.seatTop) / (top - CHAIR.seatTop);
  const pieces: ShopModels = {
    chair: (tier) => {
      const at = tier === 3 ? (m: Model) => stretch(m, k) : (m: Model) => m;
      return build(tier === 1 ? [chair] : [at(chair), cushion], at(shadow), CHAIR_COLORS[tier]);
    },
  };
  for (const tier of [1, 2, 3] as const) pieces.chair(tier).dispose();
  return pieces;
}

/** Downloads the file. Rejects when it does not come or is damaged. */
export async function loadShopModels(): Promise<ShopModels> {
  const res = await fetch(MODELS_URL);
  if (!res.ok) throw new Error(`models: ${MODELS_URL} answered ${res.status}`);
  return shopModels(await res.arrayBuffer());
}
