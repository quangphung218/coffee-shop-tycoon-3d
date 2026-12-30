import { BufferAttribute, BufferGeometry, Color } from 'three';

/**
 * Small mesh builder for the people: rounded boxes, tubes and plain boxes
 * written straight into indexed arrays with smooth normals, so a rounded
 * part costs few triangles (flat sides stay two triangles) and nothing is
 * built twice. Each vertex also remembers its colour slot and its bones,
 * which the skinned body (rig.ts) uses and the loose parts ignore.
 */

export type Vec3 = readonly [number, number, number];

/** A bend: the vertices below `y` follow `child`, blended over ±`BLEND_HALF`. */
export interface Joint {
  y: number;
  child: number;
}

/** Half the height the weights of an elbow or a knee blend over, in metres. */
export const BLEND_HALF = 0.045;

/** Columns and rows of a quarter turn of a rounded part. */
export interface Round {
  lon: number;
  lat: number;
}

const HALF_PI = Math.PI / 2;

const tmpColor = new Color();

/** Writes the colour of each vertex's slot into `out`, a new attribute when not given. */
export function paintSlots(slots: ArrayLike<number>, palette: readonly number[], out = new BufferAttribute(new Float32Array(slots.length * 3), 3)): BufferAttribute {
  let last = -1;
  for (let i = 0; i < slots.length; i++) {
    if (slots[i] !== last) tmpColor.setHex(palette[(last = slots[i]!)]!);
    out.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b);
  }
  out.needsUpdate = true;
  return out;
}

function smooth(u: number): number {
  const k = Math.min(1, Math.max(0, u));
  return k * k * (3 - 2 * k);
}

export class Shape {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly idx: number[] = [];
  readonly slot: number[] = [];
  readonly skinIndex: number[] = [];
  readonly skinWeight: number[] = [];
  private slotNow = 0;
  private boneNow = 0;
  private jointNow: Joint | null = null;
  private at: Vec3 = [0, 0, 0];
  private sx = 0;
  private cx = 1;
  private sz = 0;
  private cz = 1;

  /** Colour slot and bone of the parts that follow. */
  on(slot: number, bone = 0, joint: Joint | null = null): this {
    this.slotNow = slot;
    this.boneNow = bone;
    this.jointNow = joint;
    return this;
  }

  /** Centre of the next part, turned about x and then about z. */
  private place(at: Vec3, rx = 0, rz = 0): void {
    this.at = at;
    this.sx = Math.sin(rx);
    this.cx = Math.cos(rx);
    this.sz = Math.sin(rz);
    this.cz = Math.cos(rz);
  }

  private push(out: number[], x: number, y: number, z: number, at: Vec3): void {
    const y1 = y * this.cx - z * this.sx;
    const z1 = y * this.sx + z * this.cx;
    out.push(x * this.cz - y1 * this.sz + at[0], x * this.sz + y1 * this.cz + at[1], z1 + at[2]);
  }

  private vert(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    const len = Math.hypot(nx, ny, nz) || 1;
    this.push(this.pos, x, y, z, this.at);
    this.push(this.nor, nx / len, ny / len, nz / len, [0, 0, 0]);
    const j = this.jointNow;
    const w = j ? smooth((j.y + BLEND_HALF - this.pos[this.pos.length - 2]!) / (2 * BLEND_HALF)) : 0;
    this.slot.push(this.slotNow);
    this.skinIndex.push(this.boneNow, j ? j.child : 0, 0, 0);
    this.skinWeight.push(1 - w, w, 0, 0);
    return this.slot.length - 1;
  }

  /** Adds a triangle unless two of its corners are the same point (poles, seams). */
  private tri(a: number, b: number, c: number): void {
    const p = this.pos;
    const same = (i: number, k: number): boolean =>
      Math.abs(p[i * 3]! - p[k * 3]!) + Math.abs(p[i * 3 + 1]! - p[k * 3 + 1]!) + Math.abs(p[i * 3 + 2]! - p[k * 3 + 2]!) < 1e-6;
    if (!same(a, b) && !same(b, c) && !same(a, c)) this.idx.push(a, b, c);
  }

  /** Joins row after row of `cols` vertices (top row first) into quads; `closed` wraps the last column to the first. */
  private grid(first: number, rows: number, cols: number, closed: boolean): void {
    for (let i = 0; i + 1 < rows; i++) {
      for (let j = 0; j < (closed ? cols : cols - 1); j++) {
        const k = (j + 1) % cols;
        const a = first + i * cols;
        const c = a + cols;
        this.tri(a + j, c + j, c + k);
        this.tri(a + j, c + k, a + k);
      }
    }
  }

  /**
   * Box of half size `half` with its edges rounded by the radii `r`: a
   * sphere when they are equal, a capsule when only the height is larger.
   * `cut` (radians of latitude) leaves away everything below it, for caps
   * and hair.
   */
  blob(at: Vec3, half: Vec3, r: Vec3, { lon, lat }: Round, rx = 0, rz = 0, cut?: number): this {
    this.place(at, rx, rz);
    const [fx, fy, fz] = [half[0] - r[0], half[1] - r[1], half[2] - r[2]];
    // Columns, a quarter at a time; the seam between two quarters is doubled only where a flat side lies between them.
    const cols: [number, number, number][] = [];
    for (let q = 0; q < 4; q++) {
      const flat = (q % 2 === 0 ? fx : fz) > 1e-6;
      const flatEnd = q === 3 && fx <= 1e-6;
      for (let j = flat ? 0 : q === 0 ? 0 : 1; j <= lon - (flatEnd ? 1 : 0); j++) cols.push([(q + j / lon) * HALF_PI, q < 2 ? fx : -fx, q === 0 || q === 3 ? fz : -fz]);
    }
    const rows: [number, number][] = [];
    for (let i = 0; i <= lat; i++) rows.push([(1 - i / lat) * HALF_PI, fy]);
    if (cut === undefined) for (let i = fy > 1e-6 ? 0 : 1; i <= lat; i++) rows.push([(-i / lat) * HALF_PI, -fy]);
    else if (cut < 0) rows.push([cut, -fy]);
    const first = this.slot.length;
    for (const [la, y] of rows) {
      const c = Math.cos(la);
      const s = Math.sin(la);
      for (const [lo, x, z] of cols) {
        const nx = c * Math.sin(lo);
        const nz = c * Math.cos(lo);
        this.vert(x + r[0] * nx, y + r[1] * s, z + r[2] * nz, nx / r[0], s / r[1], nz / r[2]);
      }
    }
    this.grid(first, rows.length, cols.length, true);
    // The flat top and bottom.
    const last = first + (rows.length - 1) * cols.length;
    for (let j = 1; j + 1 < cols.length; j++) {
      this.tri(first, first + j, first + j + 1);
      if (cut === undefined) this.tri(last, last + j + 1, last + j);
    }
    return this;
  }

  /** Open tube along y through `rings` of [y, x, z, radius], top ring first. */
  tube(rings: readonly (readonly [number, number, number, number])[], sides: number): this {
    this.place([0, 0, 0]);
    const first = this.slot.length;
    rings.forEach(([y, x, z, r], i) => {
      const up = rings[Math.max(0, i - 1)]!;
      const down = rings[Math.min(rings.length - 1, i + 1)]!;
      const ny = (down[3] - up[3]) / Math.max(1e-3, up[0] - down[0]);
      for (let j = 0; j < sides; j++) {
        const a = (j / sides) * Math.PI * 2;
        this.vert(x + Math.sin(a) * r, y, z + Math.cos(a) * r, Math.sin(a), ny, Math.cos(a));
      }
    });
    this.grid(first, rings.length, sides, true);
    return this;
  }

  /** Curved sheet in front of the body: `rows` of [y, half width as an angle, x radius, z radius], top row first. */
  sheet(rows: readonly (readonly [number, number, number, number])[], cols: number): this {
    this.place([0, 0, 0]);
    const first = this.slot.length;
    for (const [y, half, rx, rz] of rows) {
      for (let j = 0; j <= cols; j++) {
        const a = ((j / cols) * 2 - 1) * half;
        this.vert(Math.sin(a) * rx, y, Math.cos(a) * rz, Math.sin(a) / rx, 0, Math.cos(a) / rz);
      }
    }
    this.grid(first, rows.length, cols + 1, false);
    return this;
  }

  /** Sharp-edged box of size w × h × d. */
  box(w: number, h: number, d: number, at: Vec3, rx = 0, rz = 0): this {
    this.place(at, rx, rz);
    const half = [w / 2, h / 2, d / 2] as const;
    for (let axis = 0; axis < 3; axis++) {
      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;
      for (const side of [-1, 1]) {
        const n = [0, 0, 0];
        n[axis] = side;
        const ids = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([a, b]) => {
          const p = [0, 0, 0];
          p[axis] = side * half[axis]!;
          p[u] = a! * side * half[u]!;
          p[v] = b! * half[v]!;
          return this.vert(p[0]!, p[1]!, p[2]!, n[0]!, n[1]!, n[2]!);
        });
        this.tri(ids[0]!, ids[1]!, ids[2]!);
        this.tri(ids[0]!, ids[2]!, ids[3]!);
      }
    }
    return this;
  }

  /** Geometry of a loose part: positions, normals and index, and vertex colours when `palette` gives one for each slot. */
  geometry(palette?: readonly number[]): BufferGeometry {
    const geo = new BufferGeometry();
    if (palette) geo.setAttribute('color', paintSlots(this.slot, palette));
    geo.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    geo.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    geo.setIndex(new BufferAttribute(new Uint16Array(this.idx), 1));
    return geo;
  }
}
