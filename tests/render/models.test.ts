// The Blender models (#266): the file in the repo against its limits and the
// measures of CHAIR, how the shop changes to it, and what a bad file does.
import { type BufferGeometry, Color, DoubleSide, InstancedMesh, Mesh, MeshBasicMaterial, Raycaster, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { readModels, shopModels } from '../../src/render/scene/models';
import { PALETTE, WOOD_MATERIAL } from '../../src/render/scene/parts';
import { CHAIR, ShopView, type LookTier } from '../../src/render/scene/shop';
import { CHAIR_SIZE } from '../../src/sim/nav/footprints';
import { createNewGame } from '../../src/sim/state';
import { buyUpgrade } from '../../src/sim/upgrades';
import { ensureRetention } from '../../src/sim/retention';
import { modelsFile, nodeZlib } from './models-file';

/** Limits of issue #266, for the chair with its cushion and the rough shape of its shadow. */
const LIMIT = { raw: 20_000, gzip: 10_000, triangles: 1_400 };
/**
 * Triangles of one chair in a frame at Cao, drawn once and once more for the
 * shadow map. The chairs from code take 272 to 384, and the noon scene has
 * about 4,500 left under its 150,000.
 */
const FRAME_LIMIT = 640;
const TIERS: readonly LookTier[] = [1, 2, 3];

const file = modelsFile();
const models = shopModels(file);

const drawn = (geo: BufferGeometry): number => Math.min(geo.index!.count, geo.drawRange.count) / 3;
const mesh = (geo: BufferGeometry): Mesh => new Mesh(geo, new MeshBasicMaterial({ side: DoubleSide }));
/** First point of `geo` on a ray from `from` along `along`. */
const hit = (geo: BufferGeometry, from: [number, number, number], along: [number, number, number]): Vector3 | undefined =>
  new Raycaster(new Vector3(...from), new Vector3(...along)).intersectObject(mesh(geo))[0]?.point;
function box(geo: BufferGeometry): { min: Vector3; max: Vector3 } {
  geo.computeBoundingBox();
  return geo.boundingBox!;
}

type Internals = { chairs: InstancedMesh; tiered(piece: 'chair', tier: LookTier): BufferGeometry };
const internals = (shop: ShopView): Internals => shop as unknown as Internals;

/** What three calls round the draw of a caster in the shadow map; triangles drawn there. */
function inShadow(chairs: InstancedMesh): number {
  const call = (fn: 'onBeforeShadow' | 'onAfterShadow'): void => (chairs[fn] as unknown as (...a: unknown[]) => void).call(chairs, null, chairs, null, null, chairs.geometry, null, null);
  call('onBeforeShadow');
  const n = chairs.geometry.index ? drawn(chairs.geometry) : chairs.geometry.getAttribute('position').count / 3;
  call('onAfterShadow');
  return n;
}

describe('shop-models.glb', () => {
  it('stays under the limits of size and triangles', () => {
    expect(file.byteLength).toBeLessThanOrEqual(LIMIT.raw);
    expect(nodeZlib.gzipSync(new Uint8Array(file), { level: 9 }).length).toBeLessThanOrEqual(LIMIT.gzip);
    const all = [...readModels(file).values()].reduce((n, m) => n + m.index.length / 3, 0);
    expect(all).toBeLessThanOrEqual(LIMIT.triangles);
    const chair = models.chair(1);
    expect(drawn(chair) + chair.userData.shadow.count / 3).toBeLessThanOrEqual(FRAME_LIMIT);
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

  it('throws when a model is missing', () => {
    const copy = new Uint8Array(file.slice(0));
    const at = new TextDecoder('latin1').decode(copy).indexOf('"name":"chair_cushion"');
    copy[at + 8] = 'x'.charCodeAt(0);
    expect(() => shopModels(copy.buffer)).toThrow(/chair_cushion/);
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
