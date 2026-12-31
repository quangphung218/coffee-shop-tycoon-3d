// The Blender models (#266): the file in the repo against its limits and the
// measures of CHAIR, how the shop changes to it, and what a bad file does.
import { type BufferGeometry, Color, DoubleSide, type Group, InstancedMesh, Mesh, MeshBasicMaterial, OrthographicCamera, Raycaster, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { readModels, shopModels } from '../../src/render/scene/models';
import { BACK_COUNTER_HEIGHT, MACHINE_TIERS, machineGeometry } from '../../src/render/scene/equipment';
import { FINE, PALETTE, SHARED_MATERIAL, WOOD_MATERIAL } from '../../src/render/scene/parts';
import { commandForHit, Picker } from '../../src/render/scene/picking';
import { CHAIR, ShopView, type LookTier } from '../../src/render/scene/shop';
import { CHAIR_SIZE, MACHINE_SIZE } from '../../src/sim/nav/footprints';
import { createNewGame } from '../../src/sim/state';
import { buyUpgrade, getShopLayout } from '../../src/sim/upgrades';
import { ensureRetention } from '../../src/sim/retention';
import { modelsFile, nodeZlib } from './models-file';

/** Limits of issue #266 for the whole file, in bytes, and for each item with all of its meshes and the rough shape of its shadow. */
const FILE_LIMIT = { raw: 126_000, gzip: 64_000 };
const HAIR_LIMIT = { raw: 14_000, gzip: 7_000, triangles: 700 };
const LIMITS: Record<string, { raw: number; gzip: number; triangles: number }> = {
  chair: { raw: 20_000, gzip: 10_000, triangles: 1_400 },
  machine: { raw: 50_000, gzip: 26_000, triangles: 3_400 },
  hair_short: HAIR_LIMIT,
  hair_bob: HAIR_LIMIT,
  hair_bun: HAIR_LIMIT,
  hair_curly: HAIR_LIMIT,
};
/**
 * Triangles of one chair in a frame at Cao, drawn once and once more for the
 * shadow map. The chairs from code take 272 to 384, and the noon scene has
 * about 4,500 left under its 150,000.
 */
const FRAME_LIMIT = 640;
/** The same for the espresso machine, which code draws twice with 448 to 622: 1,500 more at most, of the 6,000 that were left after the chairs. */
const MACHINE_FRAME_LIMIT = 2_750;
/** One pass, as hair casts no shadow. The styles from code take 274, 418, 322 and 850, so eleven people at noon take no more than 1,500 above them. */
const HAIR_TRIANGLES = 560;
const TIERS: readonly LookTier[] = [1, 2, 3];

const file = modelsFile();
const models = shopModels(file);

/** Look tier of the espresso machine at a better_machine level. */
const tierAt = (level: number): LookTier => Math.max(1, Math.min(3, level)) as LookTier;
const drawn = (geo: BufferGeometry): number => Math.min(geo.index!.count, geo.drawRange.count) / 3;
const mesh = (geo: BufferGeometry): Mesh => new Mesh(geo, new MeshBasicMaterial({ side: DoubleSide }));
/** First point of `geo` on a ray from `from` along `along`. */
const hit = (geo: BufferGeometry, from: [number, number, number], along: [number, number, number]): Vector3 | undefined =>
  new Raycaster(new Vector3(...from), new Vector3(...along)).intersectObject(mesh(geo))[0]?.point;
function box(geo: BufferGeometry): { min: Vector3; max: Vector3 } {
  geo.computeBoundingBox();
  return geo.boundingBox!;
}

type Internals = { chairs: InstancedMesh; machines: Group; tiered(piece: 'chair', tier: LookTier): BufferGeometry };
const internals = (shop: ShopView): Internals => shop as unknown as Internals;

/** What three calls round the draw of a caster in the shadow map; triangles drawn there. */
function inShadow(chairs: Mesh): number {
  const call = (fn: 'onBeforeShadow' | 'onAfterShadow'): void => (chairs[fn] as unknown as (...a: unknown[]) => void).call(chairs, null, chairs, null, null, chairs.geometry, null, null);
  call('onBeforeShadow');
  const n = chairs.geometry.index ? drawn(chairs.geometry) : chairs.geometry.getAttribute('position').count / 3;
  call('onAfterShadow');
  return n;
}

describe('shop-models.glb', () => {
  it('stays under the limits of size and triangles', () => {
    expect(file.byteLength).toBeLessThanOrEqual(FILE_LIMIT.raw);
    const gzip = (data: Uint8Array): number => nodeZlib.gzipSync(data, { level: 9 }).length;
    expect(gzip(new Uint8Array(file))).toBeLessThanOrEqual(FILE_LIMIT.gzip);
    const all = readModels(file);
    const seen = new Set<string>();
    for (const [item, limit] of Object.entries(LIMITS)) {
      const own = [...all].filter(([name]) => name === item || (!item.startsWith('hair') && name.startsWith(`${item}_`)));
      for (const [name] of own) seen.add(name);
      expect(own.reduce((n, [, m]) => n + m.index.length / 3, 0), item).toBeLessThanOrEqual(limit.triangles);
      // As pack.mjs writes them: 16 bytes for a vertex, 2 for a corner.
      const bytes = own.map(([, m]) => {
        const out = new DataView(new ArrayBuffer(m.part.length * 16 + m.index.length * 2));
        m.part.forEach((part, i) => {
          for (let c = 0; c < 3; c++) {
            out.setInt16(i * 8 + c * 2, Math.round((m.position[i * 3 + c]! / 4) * 32767), true);
            out.setInt8(m.part.length * 8 + i * 4 + c, Math.round(m.normal[i * 3 + c]! * 127));
          }
          out.setUint8(m.part.length * 12 + i * 4, part * 8);
          out.setUint8(m.part.length * 12 + i * 4 + 1, Math.round(m.shade[i]! * 255));
        });
        m.index.forEach((v, i) => out.setUint16(m.part.length * 16 + i * 2, v, true));
        return new Uint8Array(out.buffer);
      });
      const packed = new Uint8Array(bytes.reduce((n, b) => n + b.length, 0));
      bytes.reduce((at, b) => (packed.set(b, at), at + b.length), 0);
      expect(packed.length, item).toBeGreaterThan(1000);
      expect(packed.length, item).toBeLessThanOrEqual(limit.raw);
      expect(gzip(packed), item).toBeLessThanOrEqual(limit.gzip);
    }
    // Every mesh of the file belongs to an item with a limit.
    expect([...all.keys()].filter((name) => !seen.has(name))).toEqual([]);
  });

  it('leaves the noon scene at Cao under its 150,000 triangles', () => {
    const inFrame = (geo: BufferGeometry): number => drawn(geo) + geo.userData.shadow.count / 3;
    expect(inFrame(models.chair(1))).toBeLessThanOrEqual(FRAME_LIMIT);
    for (let level = 0; level <= 6; level++) expect(inFrame(models.espresso(level, tierAt(level))), `machine ${level}`).toBeLessThanOrEqual(MACHINE_FRAME_LIMIT);
    for (const geo of models.hair()) {
      expect(drawn(geo)).toBeLessThanOrEqual(HAIR_TRIANGLES);
      expect(geo.userData.shadow).toBeUndefined();
    }
  });

  it('has the measures of CHAIR at every tier (after a change of CHAIR, run `npm run models`)', () => {
    for (const t of TIERS) {
      const geo = models.chair(t);
      const { min, max } = box(geo);
      expect(min.y, `floor ${t}`).toBeCloseTo(0, 3);
      const top = CHAIR.seatTop + (t >= 2 ? CHAIR.cushion : 0);
      // The seat is dished 18 mm; the cushion fills it.
      const seat = hit(geo, [0.02, 0.62, 0.03], [0, -1, 0])!.y;
      expect(seat, `seat ${t}`).toBeLessThanOrEqual(top + 1e-3);
      expect(seat, `seat ${t}`).toBeGreaterThan(top - (t === 1 ? 0.02 : 0.004));
      expect(hit(geo, [0.02, 0.1, 0.03], [0, 1, 0])!.y, `under ${t}`).toBeCloseTo(CHAIR.seatBottom, 3);
      // All of the back is behind the plane the people keep clear of.
      for (const x of [-0.18, -0.095, 0, 0.095, 0.18]) for (const y of [0.6, 0.75, 0.85, 1.1]) {
        const p = hit(geo, [x, y, 1], [0, 0, -1]);
        if (p) expect(p.z, `back ${t} at ${x}, ${y}`).toBeLessThanOrEqual(CHAIR.backFront + 0.003);
      }
      expect(max.x - min.x, `width ${t}`).toBeGreaterThan(CHAIR_SIZE - 0.02);
      expect(max.x - min.x, `width ${t}`).toBeLessThan(CHAIR_SIZE + 0.03);
    }
    expect(box(models.chair(3)).max.y).toBeCloseTo(CHAIR.backTop, 3);
  });

  it('keeps the place and the size of the chair from code, so nothing jumps when it comes in', () => {
    const shop = new ShopView(new Scene(), 'medium');
    for (const t of TIERS) {
      const [code, model] = [box(internals(shop).tiered('chair', t)), box(models.chair(t))];
      for (const side of ['min', 'max'] as const) for (const axis of ['x', 'y', 'z'] as const) {
        expect(Math.abs(model[side][axis] - code[side][axis]), `${t} ${side} ${axis}`).toBeLessThan(0.05);
      }
    }
    shop.dispose();
  });

  it('is the same model at every tier in other colours: wood, steel and gold legs, and a cushion from tier 2', () => {
    const colors = (geo: BufferGeometry): string[] => {
      const c = geo.getAttribute('color');
      return Array.from({ length: c.count }, (_, i) => new Color(c.getX(i), c.getY(i), c.getZ(i)).getHexString());
    };
    const has = (geo: BufferGeometry, hex: number): boolean => colors(geo).includes(new Color(hex).getHexString());
    const [one, two, three] = TIERS.map((t) => models.chair(t)) as [BufferGeometry, BufferGeometry, BufferGeometry];
    // Paint in the open is the colour of the palette itself.
    expect([has(one, PALETTE.woodDark), has(two, PALETTE.steel), has(three, PALETTE.gold)]).toEqual([true, true, true]);
    expect([has(one, PALETTE.mint), has(two, PALETTE.mint), has(three, PALETTE.mint)]).toEqual([true, true, true]);
    expect([has(two, PALETTE.coral), has(three, PALETTE.cream)]).toEqual([true, true]);
    expect(drawn(two)).toBe(drawn(three));
    expect(drawn(two)).toBeGreaterThan(drawn(one));
  });

  it('casts its shadow from a rough shape inside the real one, so it never darkens itself', () => {
    for (const t of TIERS) {
      const geo = models.chair(t);
      const real = box(geo);
      const { start, count } = geo.userData.shadow;
      expect(count / 3).toBeLessThanOrEqual(72);
      const [pos, index] = [geo.getAttribute('position'), geo.index!];
      for (let i = start; i < start + count; i++) {
        const p = new Vector3().fromBufferAttribute(pos, index.getX(i));
        expect(p.clamp(real.min, real.max).distanceTo(new Vector3().fromBufferAttribute(pos, index.getX(i)))).toBeLessThan(0.012);
      }
    }
  });
});

describe('the baked shade', () => {
  it('is light on top of the cushion, with no face turned over', () => {
    const { position, normal, shade } = readModels(file).get('chair_cushion')!;
    const over = CHAIR.seatTop + CHAIR.cushion * 0.8;
    let seen = 0;
    for (let i = 0; i < shade.length; i++) {
      if (position[i * 3 + 1]! < over) continue;
      seen++;
      expect(shade[i], `vertex ${i}`).toBeGreaterThan(0.7);
      expect(normal[i * 3 + 1], `vertex ${i}`).toBeGreaterThan(0.5);
    }
    expect(seen).toBeGreaterThan(8);
  });
});

describe('what the colours and the shadow of tier 3 are made of', () => {
  it('the baked shade darkens the paint, and warms it', () => {
    const { shade, part } = readModels(file).get('chair')!;
    const color = models.chair(1).getAttribute('color');
    const seat = new Color(PALETTE.mint);
    let dark = 0;
    for (let i = 0; i < shade.length; i++) {
      if (part[i] !== 1) continue;
      // 0.4, 0.27 and 0.25 of red, green and blue are left in full shade.
      expect(color.getX(i), `red ${i}`).toBeCloseTo(seat.r * (0.4 + 0.6 * shade[i]!), 4);
      expect(color.getY(i), `green ${i}`).toBeCloseTo(seat.g * (0.27 + 0.73 * shade[i]!), 4);
      expect(color.getZ(i), `blue ${i}`).toBeCloseTo(seat.b * (0.25 + 0.75 * shade[i]!), 4);
      if (shade[i]! < 0.85) dark++;
    }
    expect(dark).toBeGreaterThan(8);
  });

  it('the rough shape of the shadow is as high as the back at every tier', () => {
    for (const t of TIERS) {
      const geo = models.chair(t);
      const { start, count } = geo.userData.shadow;
      let top = 0;
      for (let i = start; i < start + count; i++) top = Math.max(top, geo.getAttribute('position').getY(geo.index!.getX(i)));
      let back = 0;
      for (let i = 0; i < start; i++) back = Math.max(back, geo.getAttribute('position').getY(geo.index!.getX(i)));
      expect(Math.abs(top - back), `tier ${t}`).toBeLessThan(0.03);
    }
  });
});

describe('the espresso machine', () => {
  const LEVELS = [0, 1, 2, 3] as const;
  const code = (level: number): BufferGeometry => machineGeometry({ kind: 'espresso', quality: level, tier: tierAt(level), pos: { x: 0, z: 0 } }, FINE);
  const paints = (geo: BufferGeometry): Set<string> => {
    const c = geo.getAttribute('color');
    const out = new Set<string>();
    for (let i = 0; i < geo.drawRange.count; i++) {
      const v = geo.index!.getX(i);
      out.add(new Color(c.getX(v), c.getY(v), c.getZ(v)).getHexString());
    }
    return out;
  };
  const has = (geo: BufferGeometry, hex: number): boolean => paints(geo).has(new Color(hex).getHexString());

  it('keeps the place and the size of the one from code at every level, on its foot of the back counter', () => {
    for (const level of LEVELS) {
      const [real, from] = [box(models.espresso(level, tierAt(level))), box(code(level))];
      for (const side of ['min', 'max'] as const) for (const axis of ['x', 'y', 'z'] as const) {
        // Only the wooden handles came further out before.
        expect(Math.abs(real[side][axis] - from[side][axis]), `${level} ${side} ${axis}`).toBeLessThan(side === 'max' && axis === 'z' ? 0.12 : 0.03);
      }
      expect(real.min.y, `${level}`).toBeCloseTo(BACK_COUNTER_HEIGHT, 3);
      expect(real.max.x - real.min.x, `${level}`).toBeLessThanOrEqual(MACHINE_SIZE.espresso.width);
    }
  });

  it('looks different at every level: body, hoppers instead of cups, steel then gold foot, and the star', () => {
    const at = LEVELS.map((level) => models.espresso(level, tierAt(level)));
    expect(new Set(at.map((g) => [...paints(g)].sort().join())).size).toBe(4);
    LEVELS.forEach((level) => expect(has(at[level]!, MACHINE_TIERS[level]![0]), `body ${level}`).toBe(true));
    expect(has(at[1]!, PALETTE.machineRed) && has(at[1]!, PALETTE.machineCream)).toBe(true);
    /** What stands at `x` on top: the height a ray from above meets. */
    const over = (geo: BufferGeometry, x: number): number => hit(geo, [x, 3, -0.02], [0, -1, 0])!.y - BACK_COUNTER_HEIGHT;
    expect(LEVELS.map((level) => over(at[level]!, -0.25) > 0.9)).toEqual([false, false, true, true]);
    expect(LEVELS.map((level) => over(at[level]!, 0.25) > 0.9)).toEqual([false, false, false, true]);
    const foot = (geo: BufferGeometry): string => {
      const h = new Raycaster(new Vector3(0.44, 3, 0.24), new Vector3(0, -1, 0)).intersectObject(mesh(geo))[0]!;
      const c = geo.getAttribute('color');
      return new Color(c.getX(h.face!.a), c.getY(h.face!.a), c.getZ(h.face!.a)).getHexString();
    };
    expect(new Set(at.slice(1).map(foot)).size).toBe(3);
    // The star is flat gold on the dark plate of level 3 only.
    expect(drawn(at[3]!) - drawn(models.espresso(3, 2))).toBe(10);
    // better_machine goes on to level 6 (extraLevels); past the last look it keeps it.
    for (const level of [4, 5, 6]) {
      expect(paints(models.espresso(level, 3)), `${level}`).toEqual(paints(at[3]!));
      expect(drawn(models.espresso(level, 3)), `${level}`).toBe(drawn(at[3]!));
    }
  });

  it('has no two faces in the same place, the coffee and the cups too (#261)', () => {
    for (const level of LEVELS) {
      const geo = models.espresso(level, tierAt(level));
      expect(sharedFaces(geo), `level ${level}`).toEqual([]);
      const coffee = new Color(PALETTE.coffee);
      const c = geo.getAttribute('color');
      const down = new Raycaster(new Vector3(-0.21, BACK_COUNTER_HEIGHT + 0.178, 0.14), new Vector3(0, -1, 0)).intersectObject(mesh(geo));
      const top = down[0]!.face!.a;
      // Red over green over blue of coffee, whatever its shade.
      expect(c.getX(top) / c.getY(top), `level ${level}`).toBeGreaterThan(coffee.r / coffee.g - 0.01);
      expect(down[1]!.distance - down[0]!.distance, `gap under the coffee ${level}`).toBeGreaterThan(0.004);
    }
    // The check finds one: a cup set on the same spot twice.
    const cup = models.espresso(0, 1);
    const twice = cup.index!.clone();
    cup.setIndex([...Array.from(twice.array).slice(0, 30), ...Array.from(twice.array).slice(0, 30)]);
    cup.setDrawRange(0, 60);
    expect(sharedFaces(cup).length).toBeGreaterThan(5);
  });

  it('shows the outside of each part: no ray from the front or from the camera meets the back of a face first', () => {
    const back = (geo: BufferGeometry, from: Vector3, along: Vector3): boolean => {
      const h = new Raycaster(from, along.clone().normalize()).intersectObject(mesh(geo))[0];
      return h !== undefined && h.face!.normal.dot(along) > 1e-6;
    };
    for (const level of LEVELS) {
      const geo = models.espresso(level, tierAt(level));
      // The two group heads, from the front.
      for (const x of [-0.22, 0.16]) for (const side of [-0.04, 0, 0.04]) for (const y of [0.24, 0.3, 0.33]) {
        expect(back(geo, new Vector3(x + side, BACK_COUNTER_HEIGHT + y, 2), new Vector3(0, 0, -1)), `head ${level} ${x + side} ${y}`).toBe(false);
      }
      // The lid of each hopper all round, down the 35 degrees of the camera.
      for (const turn of [-45, 0, 45, 135, 180, 225]) {
        const along = new Vector3(-Math.sin((turn * Math.PI) / 180), -Math.tan((35 * Math.PI) / 180), -Math.cos((turn * Math.PI) / 180));
        for (let i = 0; i < 72; i++) for (const r of [0.143, 0.146, 0.149]) {
          const a = (i * Math.PI) / 36;
          const at = new Vector3(-0.25 + r * Math.sin(a), BACK_COUNTER_HEIGHT + 0.944, -0.02 + r * Math.cos(a));
          expect(back(geo, at.addScaledVector(along, -2), along), `lid ${level} ${turn} ${i} ${r}`).toBe(false);
        }
      }
    }
  });

  it('casts its shadow from a rough shape inside the real one, hoppers too', () => {
    for (const level of LEVELS) {
      const geo = models.espresso(level, tierAt(level));
      const { min, max } = box(geo);
      const { start, count } = geo.userData.shadow;
      expect(count / 3).toBeLessThanOrEqual(72);
      let high = 0;
      for (let i = start; i < start + count; i++) {
        const p = new Vector3().fromBufferAttribute(geo.getAttribute('position'), geo.index!.getX(i));
        high = Math.max(high, p.y);
        expect(p.clone().clamp(min, max).distanceTo(p)).toBeLessThan(1e-4);
      }
      expect(high > BACK_COUNTER_HEIGHT + 0.85, `hopper ${level}`).toBe(level >= 2);
    }
  });
});

/** Pairs of drawn triangles of `geo` that face the same way in the same plane over the same spot: they flicker. */
function sharedFaces(geo: BufferGeometry): string[] {
  const [pos, index] = [geo.getAttribute('position'), geo.index!];
  const faces = Array.from({ length: drawn(geo) }, (_, f) => {
    const p = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(pos, index.getX(f * 3 + k))) as [Vector3, Vector3, Vector3];
    const n = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).normalize();
    return { p, n, d: n.dot(p[0]), low: Math.min(...p.map((v) => v.x)), high: Math.max(...p.map((v) => v.x)) };
  }).sort((a, b) => a.low - b.low);
  const out: string[] = [];
  for (let i = 0; i < faces.length; i++) {
    const a = faces[i]!;
    for (let j = i + 1; j < faces.length && faces[j]!.low < a.high - 1e-5; j++) {
      const b = faces[j]!;
      if (a.n.dot(b.n) < 0.9995 || Math.abs(a.d - b.d) > 5e-4) continue;
      // Clip b by the three sides of a; what is left is the shared part.
      let poly = [...b.p];
      for (let k = 0; k < 3 && poly.length > 0; k++) {
        const from = a.p[k]!;
        const inward = a.n.clone().cross(a.p[(k + 1) % 3]!.clone().sub(from)).normalize();
        const side = (v: Vector3): number => inward.dot(v.clone().sub(from));
        poly = poly.flatMap((v, m) => {
          const w = poly[(m + 1) % poly.length]!;
          const [s, t] = [side(v), side(w)];
          return [...(s >= 0 ? [v] : []), ...(s >= 0 !== t >= 0 ? [v.clone().lerp(w, s / (s - t))] : [])];
        });
      }
      let area = 0;
      for (let m = 1; m + 1 < poly.length; m++) area += poly[m]!.clone().sub(poly[0]!).cross(poly[m + 1]!.clone().sub(poly[0]!)).length() / 2;
      if (area > 1e-6) out.push(`${a.p[0].toArray().map((v) => v.toFixed(3))}: ${(area * 1e6).toFixed(1)} mm2`);
    }
  }
  return out;
}

describe('a full shop', () => {
  it('spends no more than 36,000 triangles on 56 chairs at Cao, their shadows included', () => {
    const worst = Math.max(...TIERS.map((t) => drawn(models.chair(t)) + models.chair(t).userData.shadow.count / 3));
    expect(56 * worst).toBeLessThan(36_000);
  });
});

describe('a file that is not right', () => {
  const text = (s: string): ArrayBuffer => new TextEncoder().encode(s).buffer as ArrayBuffer;
  const changed = (at: number, value: number): ArrayBuffer => {
    const copy = file.slice(0);
    new DataView(copy).setUint32(at, value, true);
    return copy;
  };
  const jsonSize = new DataView(file).getUint32(12, true);
  it.each([
    ['empty', new ArrayBuffer(0)],
    ['a page instead of the file', text(`<!doctype html>${' '.repeat(200)}`)],
    ['cut short', file.slice(0, file.byteLength - 400)],
    ['cut in its header', file.slice(0, 16)],
    ['another magic', changed(0, 1)],
    ['a wrong size of the list', changed(12, 40)],
    // Last vertex number of the last triangle: far past the vertices.
    ['a triangle of vertices that are not there', changed(file.byteLength - 4, 0xffffffff)],
  ])('throws: %s', (_, bad) => {
    expect(jsonSize).toBeGreaterThan(40);
    expect(() => shopModels(bad)).toThrow();
  });

  it('says so when the download stopped early', () => {
    expect(() => shopModels(file.slice(0, file.byteLength - 400))).toThrow(/not a whole/);
  });

  it('throws when any model is missing', () => {
    for (const name of readModels(file).keys()) {
      const copy = new Uint8Array(file.slice(0));
      const at = new TextDecoder('latin1').decode(copy).indexOf(`"name":"${name}"`);
      copy[at + 8] = '!'.charCodeAt(0);
      expect(() => shopModels(copy.buffer), name).toThrow(new RegExp(`no ${name} in`));
    }
  });
});

describe('ShopView.useModels', () => {
  function furnished(): ReturnType<typeof createNewGame> {
    const s = createNewGame('Quán Mây', 'normal', 1);
    s.money = 1_000_000_000;
    ensureRetention(s).tickets = 1000;
    return s;
  }

  it('changes the shape on the same mesh and material, places kept', () => {
    const state = furnished();
    const shop = new ShopView(new Scene(), 'medium');
    shop.update(state, 0, 0, 0);
    const { chairs } = internals(shop);
    const [before, places, count] = [chairs.geometry, Array.from(chairs.instanceMatrix.array), chairs.count];
    shop.useModels(models);
    expect(internals(shop).chairs).toBe(chairs);
    expect(chairs.geometry).not.toBe(before);
    expect(chairs.material).toBe(WOOD_MATERIAL);
    expect(chairs.count).toBe(count);
    expect(Array.from(chairs.instanceMatrix.array)).toEqual(places);
    // The shader program depends on these: no new one, so nothing to compile.
    expect(chairs.geometry.getAttribute('color').itemSize).toBe(before.getAttribute('color').itemSize);
    shop.dispose();
  });

  it('keeps the model through new tables and tiers, and draws the rough shadow after more room is made', () => {
    const state = furnished();
    const shop = new ShopView(new Scene(), 'high');
    shop.useModels(models);
    shop.update(state, 0, 0, 0);
    const looks = new Set<BufferGeometry>();
    for (let i = 0; i < 6; i++) {
      expect(buyUpgrade(state, 'tables').ok).toBe(true);
      shop.update(state, i, 0.016, 0);
      looks.add(internals(shop).chairs.geometry);
    }
    expect(looks.size).toBe(3);
    (shop as unknown as { allocTables(n: number): void }).allocTables(64);
    const { chairs } = internals(shop);
    const full = drawn(chairs.geometry);
    expect(inShadow(chairs)).toBeLessThan(full / 4);
    expect(drawn(chairs.geometry)).toBe(full);
    shop.dispose();
  });

  it.each(TIERS)('a tap takes every spot of the chair it took before, the gaps of the back too: cash and cups (tier %s)', (tier) => {
    const state = furnished();
    // Levels of the tables give the look tier.
    const shop = new ShopView(new Scene(), 'medium');
    for (let i = 0; i < 6 && getShopLayout(state).furnitureTier < tier; i++) buyUpgrade(state, 'tables');
    expect(getShopLayout(state).furnitureTier).toBe(tier);
    const table = state.tables[0]!;
    shop.update(state, 0, 0, 0);
    const camera = new OrthographicCamera(-1.2, 1.2, 1.2, -1.2, 0.1, 100);
    const { x, z } = table.pos;
    // The view of the game: 45 degrees round, 35 up.
    camera.position.set(x + 20, 20, z + 20);
    camera.lookAt(x, 0.7, z);
    camera.updateMatrixWorld();
    const picker = new Picker(camera, shop);
    const N = 90;
    const taps = (): string[] => {
      shop.root.updateMatrixWorld(true);
      const out: string[] = [];
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) out.push(JSON.stringify(picker.hitAt(i + 0.5, j + 0.5, N, N)));
      return out;
    };
    const before = taps();
    shop.useModels(models);
    const { chairs } = internals(shop);
    const after = taps();
    // The chair of a table in front may cover a spot of one behind it.
    const lost = before.filter((h, i) => h !== 'null' && after[i] === 'null');
    expect(before.filter((h) => h !== 'null').length).toBeGreaterThan(400);
    expect(lost).toEqual([]);
    expect(chairs.geometry.userData.shadow).toBeDefined();
    // The chair as it is drawn does let rays through there, so the check can fail.
    chairs.raycast = InstancedMesh.prototype.raycast;
    expect(taps().filter((h, i) => h === 'null' && before[i] !== 'null').length).toBeGreaterThan(20);
    // What the tap on a chair does.
    table.cash = 20_000;
    expect(commandForHit(state, { kind: 'table', tableId: table.id })).toMatchObject({ type: 'collect_cash' });
    Object.assign(table, { cash: 0, trash: 1 });
    expect(commandForHit(state, { kind: 'table', tableId: table.id })).toMatchObject({ type: 'clean_table' });
    shop.dispose();
  });

  it('changes the espresso machine on its mesh, through its levels and the quality, and no other machine', () => {
    const state = furnished();
    for (const id of ['grinder', 'fast_machine'] as const) buyUpgrade(state, id);
    const shop = new ShopView(new Scene(), 'high');
    shop.update(state, 0, 0, 0);
    const meshes = [...internals(shop).machines.children] as Mesh[];
    const before = meshes.map((m) => m.geometry);
    expect(meshes.length).toBe(getShopLayout(state).machines.length);
    shop.useModels(models);
    expect(internals(shop).machines.children).toEqual(meshes);
    meshes.forEach((m, i) => {
      expect(m.material).toBe(SHARED_MATERIAL);
      expect(m.geometry === before[i], `machine ${i}`).toBe(i > 0);
    });
    expect(getShopLayout(state).machines[0]!.kind).toBe('espresso');
    const triangles = new Set<number>();
    for (let level = 1; level <= 3; level++) {
      expect(buyUpgrade(state, 'better_machine').ok).toBe(true);
      shop.update(state, level, 0.016, 0);
      const now = internals(shop).machines.children[0] as Mesh;
      triangles.add(drawn(now.geometry));
      expect(inShadow(now), `level ${level}`).toBeLessThan(80);
      expect(drawn(now.geometry), `level ${level}`).toBeGreaterThan(1500);
    }
    expect(triangles.size).toBe(3);
    shop.setQuality('low');
    expect((internals(shop).machines.children[0] as Mesh).geometry.userData.shadow).toBeUndefined();
    shop.setQuality('medium');
    expect((internals(shop).machines.children[0] as Mesh).geometry.userData.shadow).toBeDefined();
    shop.dispose();
  });

  it('a tap takes every spot of the machine it took before', () => {
    const state = furnished();
    const shop = new ShopView(new Scene(), 'medium');
    shop.update(state, 0, 0, 0);
    const { x, z } = getShopLayout(state).machines[0]!.pos;
    const camera = new OrthographicCamera(-0.9, 0.9, 0.9, -0.9, 0.1, 100);
    camera.position.set(x + 20, 21.2, z + 20);
    camera.lookAt(x, 1.2, z);
    camera.updateMatrixWorld();
    const picker = new Picker(camera, shop);
    const taps = (): boolean[] => {
      shop.root.updateMatrixWorld(true);
      return Array.from({ length: 80 * 80 }, (_, i) => picker.hitAt((i % 80) + 0.5, Math.floor(i / 80) + 0.5, 80, 80)?.kind === 'machine');
    };
    const before = taps();
    shop.useModels(models);
    const after = taps();
    expect(before.filter(Boolean).length).toBeGreaterThan(800);
    expect(before.filter((b, i) => b && !after[i]).length).toBe(0);
    // Without the closed shape some are lost, so the check can fail.
    const espresso = internals(shop).machines.children[0] as Mesh;
    espresso.raycast = Mesh.prototype.raycast;
    const bare = taps();
    expect(before.filter((b, i) => b && !bare[i]).length).toBeGreaterThan(0);
    shop.dispose();
  });

  it('leaves the shadow of the chair from code as it was', () => {
    const shop = new ShopView(new Scene(), 'high');
    const { chairs } = internals(shop);
    expect(inShadow(chairs)).toBe(chairs.geometry.getAttribute('position').count / 3);
    expect(chairs.geometry.drawRange.count).toBe(Infinity);
    shop.dispose();
  });

  it('draws the plain chair at Thấp, and the model again at Vừa', () => {
    const state = furnished();
    const [shop, plain] = [new ShopView(new Scene(), 'low'), new ShopView(new Scene(), 'low')];
    shop.update(state, 0, 0, 0);
    plain.update(state, 0, 0, 0);
    shop.useModels(models);
    const count = (s: ShopView): number => internals(s).chairs.geometry.getAttribute('position').count;
    expect(count(shop)).toBe(count(plain));
    shop.setQuality('medium');
    expect(internals(shop).chairs.geometry.userData.shadow).toBeDefined();
    shop.setQuality('low');
    expect(count(shop)).toBe(count(plain));
    // A look tier that Thấp shows for the first time after the models came.
    for (let i = 0; i < 6; i++) expect(buyUpgrade(state, 'tables').ok).toBe(true);
    for (const s of [shop, plain]) s.update(state, 1, 0.016, 0);
    expect(internals(shop).chairs.geometry.userData.shadow).toBeUndefined();
    expect(count(shop)).toBe(count(plain));
    shop.dispose();
    plain.dispose();
  });
});
