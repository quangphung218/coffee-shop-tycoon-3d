import { CHAIR_SIZE, PLANTER_HALF } from '../../src/sim/nav/footprints';
import { type BufferGeometry, Color, DoubleSide, type Group, InstancedMesh, Mesh, MeshBasicMaterial, Raycaster, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { counterGeometry, machineGeometry } from '../../src/render/scene/equipment';
import { FacadeView } from '../../src/render/scene/facade';
import { ball, kitFor, PALETTE, PLAIN, type Kit } from '../../src/render/scene/parts';
import { CHAIR, TABLE, ShopView, type LookTier, type TieredPiece } from '../../src/render/scene/shop';
import { createNewGame } from '../../src/sim/state';
import { buyUpgrade, getShopLayout, nextUpgradeCost, type LayoutMachine, type ShopLayout } from '../../src/sim/upgrades';
import type { Quality } from '../../src/save/settings';
import type { GameState, UpgradeId } from '../../src/sim/types';
import { ensureRetention } from '../../src/sim/retention';

const TIERS: readonly LookTier[] = [1, 2, 3];
/** Pieces with trim: steel from tier 2, gold at tier 3 (the bulbs only glow). */
const TRIMMED: readonly TieredPiece[] = ['table', 'chair', 'parasol', 'plant', 'painting', 'lamp'];

function buy(s: GameState, id: UpgradeId, levels = 1): void {
  for (let i = 0; i < levels && nextUpgradeCost(s, id) !== null; i++) expect(buyUpgrade(s, id).ok).toBe(true);
}

/** A shop with every table, outdoor seats, and every plant, painting and lamp slot filled. */
function furnished(): GameState {
  const s = createNewGame('Quán Mây', 'normal', 1);
  s.money = 1_000_000_000;
  ensureRetention(s).tickets = 1000;
  buy(s, 'tables', 6);
  buy(s, 'outdoor_seating', 2);
  buy(s, 'plants', 3);
  buy(s, 'paintings', 3);
  buy(s, 'lights', 2);
  return s;
}

type Internals = {
  tiered(piece: TieredPiece, tier: LookTier): BufferGeometry;
  applyLayout(layout: ShopLayout): void;
  tables: InstancedMesh;
  chairs: InstancedMesh;
  parasols: InstancedMesh;
  plants: InstancedMesh;
  paintings: InstancedMesh;
  lamps: InstancedMesh;
  bulbs: InstancedMesh;
  neons: InstancedMesh;
  neonTubes: InstancedMesh;
  bookshelves: InstancedMesh;
  recordPlayers: InstancedMesh;
  sofas: InstancedMesh;
  marbleTops: InstancedMesh;
};

function internals(shop: ShopView): Internals {
  return shop as unknown as Internals;
}

/** The instanced mesh drawing each piece. */
function meshes(shop: ShopView): Record<TieredPiece, InstancedMesh> {
  const v = internals(shop);
  return {
    table: v.tables,
    chair: v.chairs,
    parasol: v.parasols,
    plant: v.plants,
    painting: v.paintings,
    lamp: v.lamps,
    bulb: v.bulbs,
    neon: v.neons,
    neonTube: v.neonTubes,
    bookshelf: v.bookshelves,
    recordPlayer: v.recordPlayers,
    sofa: v.sofas,
    marble: v.marbleTops,
  };
}

/** Same layout with every furniture and decor tier set to `tier`. */
function atTier(layout: ShopLayout, tier: LookTier): ShopLayout {
  const decorTier = { plant: tier, painting: tier, light: tier, neon: tier, bookshelf: tier, record_player: tier, sofa: tier };
  return { ...layout, furnitureTier: tier, outdoorTier: tier, decorTier };
}

function triangles(geo: BufferGeometry): number {
  return (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;
}

function signature(geo: BufferGeometry): string {
  const color = geo.getAttribute('color');
  return `${Array.from(geo.getAttribute('position').array).join(',')}|${color ? Array.from(color.array).join(',') : ''}`;
}

function hasColor(geo: BufferGeometry, hex: number): boolean {
  const want = new Color(hex);
  const c = geo.getAttribute('color');
  for (let i = 0; i < c.count; i++) {
    if (Math.abs(c.getX(i) - want.r) < 1e-4 && Math.abs(c.getY(i) - want.g) < 1e-4 && Math.abs(c.getZ(i) - want.b) < 1e-4) return true;
  }
  return false;
}

function height(geo: BufferGeometry): number {
  geo.computeBoundingBox();
  return geo.boundingBox!.max.y - geo.boundingBox!.min.y;
}

/** Meshes the renderer would draw (one draw call each). */
function drawn(shop: ShopView): number {
  let n = 0;
  shop.root.traverse((o) => {
    if ((o as Mesh).isMesh && (!(o instanceof InstancedMesh) || o.count > 0)) n++;
  });
  return n;
}

describe('furniture and decor tier models', () => {
  it('draws three different models per piece, steel trim at tier 2 and gold at tier 3', () => {
    const shop = new ShopView(new Scene(), 'medium');
    const v = internals(shop);
    for (const piece of [...TRIMMED, 'bulb'] as const) {
      const geos = TIERS.map((t) => v.tiered(piece, t));
      expect(new Set(geos.map(signature)).size, piece).toBe(3);
    }
    for (const piece of TRIMMED) {
      expect(hasColor(v.tiered(piece, 2), PALETTE.steel), `${piece} tier 2`).toBe(true);
      expect(hasColor(v.tiered(piece, 3), PALETTE.gold), `${piece} tier 3`).toBe(true);
    }
    shop.dispose();
  });

  it('keeps every tier within 1.6 times the triangles of tier 1', () => {
    const shop = new ShopView(new Scene(), 'medium');
    const v = internals(shop);
    for (const piece of [...TRIMMED, 'bulb'] as const) {
      const base = triangles(v.tiered(piece, 1));
      for (const t of [2, 3] as const) expect(triangles(v.tiered(piece, t)), `${piece} tier ${t}`).toBeLessThanOrEqual(1.6 * base);
    }
    // A lamp is drawn as its shade mesh plus its bulb mesh.
    const lamp = (t: LookTier): number => triangles(v.tiered('lamp', t)) + triangles(v.tiered('bulb', t));
    expect(lamp(3)).toBeLessThanOrEqual(1.6 * lamp(1));
    shop.dispose();
  });

  it('gives tier 3 a high-backed chair and a tall plant, and the tier 2 lamp two bulbs', () => {
    const shop = new ShopView(new Scene(), 'medium');
    const v = internals(shop);
    expect(height(v.tiered('chair', 3))).toBeGreaterThan(height(v.tiered('chair', 1)) + 0.2);
    expect(height(v.tiered('plant', 3))).toBeGreaterThan(height(v.tiered('plant', 1)) + 0.2);
    const bulbs = v.tiered('bulb', 2);
    bulbs.computeBoundingBox();
    expect(bulbs.boundingBox!.max.x - bulbs.boundingBox!.min.x).toBeGreaterThan(0.5);
    shop.dispose();
  });

  it('has the measures of TABLE and CHAIR, which the people who sit use', () => {
    const shop = new ShopView(new Scene(), 'medium');
    const v = internals(shop);
    /** Height of the first face under a ray that falls at (x, z). */
    const under = (geo: BufferGeometry, x: number, z: number, from = 2, up = false): number =>
      new Raycaster(new Vector3(x, from, z), new Vector3(0, up ? 1 : -1, 0)).intersectObject(new Mesh(geo, new MeshBasicMaterial({ side: DoubleSide })))[0]!.point.y;
    for (const t of TIERS) {
      const chair = v.tiered('chair', t);
      expect(under(chair, 0.1, 0.1), `seat ${t}`).toBeCloseTo(CHAIR.seatTop + (t >= 2 ? CHAIR.cushion : 0), 5);
      expect(under(chair, 0, 0, 0, true), `under seat ${t}`).toBeCloseTo(CHAIR.seatBottom, 5);
      const back = new Raycaster(new Vector3(0, 0.7, 1), new Vector3(0, 0, -1)).intersectObject(new Mesh(chair, new MeshBasicMaterial()))[0]!;
      expect(back.point.z, `back ${t}`).toBeCloseTo(CHAIR.backFront, 5);
      const table = v.tiered('table', t);
      expect(under(table, 0.2, 0.1), `table ${t}`).toBeCloseTo(TABLE.top, 5);
      expect(under(table, 0.2, 0.1, 0.1, true), `under table ${t}`).toBeCloseTo(TABLE.top - TABLE.edge[t].h, 5);
      table.computeBoundingBox();
      expect(table.boundingBox!.max.x, `rim ${t}`).toBeLessThanOrEqual(TABLE.edge[t].r + 1e-6);
      expect(table.boundingBox!.max.x, `rim ${t}`).toBeGreaterThan(TABLE.edge[t].r * 0.94);
    }
    const tall = v.tiered('chair', 3);
    tall.computeBoundingBox();
    expect(tall.boundingBox!.max.y).toBeCloseTo(CHAIR.backTop, 5);
    for (const slab of [1, 2] as const) {
      const geo = v.tiered('marble', slab);
      expect(under(geo, 0.3, 0)).toBeCloseTo(TABLE.top + TABLE.marble, 5);
    }
    shop.dispose();
  });

  it('builds each tier once and reuses it', () => {
    const shop = new ShopView(new Scene(), 'medium');
    const v = internals(shop);
    for (const piece of TRIMMED) expect(v.tiered(piece, 2)).toBe(v.tiered(piece, 2));
    shop.dispose();
  });
});

describe('ShopView tier swap', () => {
  it('swaps geometry on the same instanced meshes, keeping counts, meshes and draw calls', () => {
    const state = furnished();
    const shop = new ShopView(new Scene(), 'medium');
    shop.update(state, 0, 0, 0);
    const layout = getShopLayout(state);
    const v = internals(shop);
    const before = meshes(shop);
    const counts = shop.counts();
    const children = shop.root.children.length;
    const draws = drawn(shop);
    expect(counts.tables).toBe(state.tables.length);
    expect(counts.parasols).toBeGreaterThan(0);
    expect(v.lamps.count).toBeGreaterThan(0);

    const seen = new Map<TieredPiece, Set<BufferGeometry>>();
    for (const t of TIERS) {
      v.applyLayout(atTier(layout, t));
      const now = meshes(shop);
      for (const piece of Object.keys(now) as TieredPiece[]) {
        expect(now[piece], piece).toBe(before[piece]);
        // The slab follows its own upgrade, not the look tier.
        if (piece === 'marble') continue;
        expect(now[piece].geometry, `${piece} tier ${t}`).toBe(v.tiered(piece, t));
        (seen.get(piece) ?? seen.set(piece, new Set()).get(piece)!).add(now[piece].geometry);
      }
      expect(shop.counts()).toEqual(counts);
      expect(v.bulbs.count).toBe(v.lamps.count);
      expect(shop.root.children.length).toBe(children);
      expect(drawn(shop)).toBe(draws);
    }
    for (const [piece, geos] of seen) expect(geos.size, piece).toBe(3);
    shop.dispose();
  });

  it('draws tier 0 (not bought) like tier 1', () => {
    const state = createNewGame('Quán Mây', 'normal', 1);
    const shop = new ShopView(new Scene(), 'medium');
    shop.update(state, 0, 0, 0);
    const layout = getShopLayout(state);
    expect(layout.furnitureTier).toBe(0);
    expect(layout.outdoorTier).toBe(0);
    const v = internals(shop);
    expect(v.tables.geometry).toBe(v.tiered('table', 1));
    expect(v.chairs.geometry).toBe(v.tiered('chair', 1));
    expect(v.plants.geometry).toBe(v.tiered('plant', 1));
    shop.dispose();
  });

  it('follows the tables upgrade: one more table per level, a new look at each tier step', () => {
    const state = createNewGame('Quán Mây', 'normal', 1);
    state.money = 1_000_000_000;
    ensureRetention(state).tickets = 1000;
    const shop = new ShopView(new Scene(), 'medium');
    shop.update(state, 0, 0, 0);
    const v = internals(shop);
    const tables = v.tables;
    const chairs = v.chairs;
    const looks = new Set<BufferGeometry>();
    for (let level = 1; level <= 6; level++) {
      const tablesBefore = shop.counts().tables;
      buy(state, 'tables');
      shop.update(state, level, 0.016, 0);
      expect(shop.counts().tables).toBe(tablesBefore + 1);
      expect(v.tables).toBe(tables);
      expect(v.chairs).toBe(chairs);
      const tier = getShopLayout(state).furnitureTier as LookTier;
      expect(v.tables.geometry).toBe(v.tiered('table', tier));
      expect(v.chairs.geometry).toBe(v.tiered('chair', tier));
      looks.add(v.tables.geometry);
    }
    expect(looks.size).toBe(3);
    shop.dispose();
  });

  it('adds one decor instance per level bought and swaps to the tier look', () => {
    const state = createNewGame('Quán Mây', 'normal', 1);
    state.money = 1_000_000_000;
    ensureRetention(state).tickets = 1000;
    const shop = new ShopView(new Scene(), 'medium');
    shop.update(state, 0, 0, 0);
    const v = internals(shop);
    const plants = v.plants;
    for (let level = 1; level <= 3; level++) {
      buy(state, 'plants');
      shop.update(state, level, 0.016, 0);
      expect(v.plants).toBe(plants);
      expect(v.plants.count).toBe(level);
      expect(v.plants.geometry).toBe(v.tiered('plant', getShopLayout(state).decorTier.plant as LookTier));
    }
    expect(v.plants.geometry).toBe(v.tiered('plant', 3));
    shop.dispose();
  });

  it('still picks a table at tier 3', () => {
    const state = furnished();
    const shop = new ShopView(new Scene(), 'medium');
    shop.update(state, 0, 0, 0);
    internals(shop).applyLayout(atTier(getShopLayout(state), 3));
    const table = state.tables.find((t) => getShopLayout(state).tables.find((l) => l.id === t.id)!.zone !== 'outdoor')!;
    shop.prepareForPick();
    const ray = new Raycaster(new Vector3(table.pos.x, 5, table.pos.z), new Vector3(0, -1, 0));
    const hit = ray.intersectObjects(shop.pickables, true)[0]!;
    expect(hit).toBeDefined();
    expect(shop.resolveHit(hit.object, hit.instanceId)).toEqual({ kind: 'table', tableId: table.id });
    shop.dispose();
  });
});

/** Triangles per tier before the bevels (#264): Thấp must never draw more. */
const PLAIN_TRIANGLES: Partial<Record<TieredPiece, readonly [number, number, number]>> = {
  table: [96, 108, 116],
  chair: [72, 84, 96],
  parasol: [64, 64, 88],
  plant: [72, 112, 92],
  painting: [56, 80, 80],
  neon: [28, 40, 40],
  bookshelf: [156, 204, 212],
  recordPlayer: [88, 116, 116],
  sofa: [72, 108, 108],
};

/** The same on main f916e1c for the machines, with the quality their upgrade gives them (levels 1 to 3), and for a counter 3 m wide. */
const PLAIN_MACHINES: Record<LayoutMachine['kind'], readonly [number, number, number]> = {
  espresso: [228, 300, 326],
  fast: [84, 112, 122],
  grinder: [152, 164, 174],
  blender: [100, 120, 130],
  pastry_case: [216, 300, 310],
  ice_maker: [68, 92, 102],
  dishwasher: [68, 116, 106],
  cold_brew_tower: [308, 368, 378],
  oven: [136, 200, 210],
};
const PLAIN_COUNTER: Record<number, readonly [number, number, number]> = { 0: [60, 96, 106], 3: [240, 276, 286] };

describe('bevelled furniture (#264)', () => {
  it('keeps the plain machines and counter at Thấp', () => {
    const kinds = Object.keys(PLAIN_MACHINES) as LayoutMachine['kind'][];
    const machine = (kind: LayoutMachine['kind'], t: number, kit: Kit): number => triangles(machineGeometry({ kind, quality: t, tier: t, pos: { x: 0, z: 0 } }, kit));
    for (const kind of kinds) {
      expect(TIERS.map((t) => machine(kind, t, kitFor('low'))), kind).toEqual(PLAIN_MACHINES[kind]);
      for (const t of TIERS) expect(machine(kind, t, kitFor('medium')), `${kind} ${t}`).toBeGreaterThan(machine(kind, t, kitFor('low')));
    }
    for (const [level, counts] of Object.entries(PLAIN_COUNTER)) {
      expect(TIERS.map((t) => triangles(counterGeometry(3, Number(level), t, kitFor('low')))), `counter ${level}`).toEqual(counts);
    }
  });

  it('a shop at Thấp draws exactly those: machines, counter and the planters at the door, opened there or changed to it', () => {
    const state = furnished();
    buy(state, 'better_machine', 3);
    buy(state, 'grinder');
    const layout = getShopLayout(state);
    for (const change of [false, true]) {
      const shop = new ShopView(new Scene(), change ? 'high' : 'low');
      shop.update(state, 0, 0, 0);
      if (change) shop.setQuality('low');
      const v = shop as unknown as { counter: Mesh; machines: Group };
      const want = layout.machines.map((m) => triangles(machineGeometry(m, PLAIN)));
      expect(want.length).toBeGreaterThan(1);
      expect(v.machines.children.map((m) => triangles((m as Mesh).geometry))).toEqual(want);
      const { width, level, tier } = layout.counter;
      expect(triangles(v.counter.geometry)).toBe(triangles(counterGeometry(width, level, tier, PLAIN)));
      shop.dispose();
    }
    /** Triangles of the boxes of the first planter. */
    const planter = (quality: Quality): number => {
      const view = new FacadeView(quality);
      view.build(layout);
      const at = view.current!.planters[0]!;
      let n = 0;
      view.root.traverse((o) => {
        if (!(o instanceof Mesh) || view.foliage.includes(o)) return;
        const p = (o.geometry as BufferGeometry).getAttribute('position');
        for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.5 && Math.abs(p.getX(i) - at.x) < PLANTER_HALF + 0.04 && Math.abs(p.getZ(i) - at.z) < PLANTER_HALF + 0.04) n++;
      });
      view.dispose();
      return n / 3;
    };
    // Three boxes: the pot, its rim and the soil.
    expect(planter('low')).toBe(36);
    expect(planter('medium')).toBeGreaterThan(36);
  });

  it('balls are smooth: a normal of length 1 straight out of the middle at every vertex', () => {
    for (const [r, detail] of [[0.07, 0], [0.34, 1], [2, 1]] as const) {
      const geo = ball(r, detail);
      const [p, n] = [geo.getAttribute('position'), geo.getAttribute('normal')];
      expect(triangles(geo)).toBe(detail ? 80 : 20);
      for (let i = 0; i < p.count; i++) {
        const normal = new Vector3().fromBufferAttribute(n, i);
        expect(normal.length()).toBeCloseTo(1, 5);
        expect(normal.distanceTo(new Vector3().fromBufferAttribute(p, i).divideScalar(r))).toBeLessThan(1e-5);
      }
    }
  });

  it('keeps the plain models at Thấp and stays small at Vừa', () => {
    const low = new ShopView(new Scene(), 'low');
    const shop = new ShopView(new Scene(), 'medium');
    for (const [piece, counts] of Object.entries(PLAIN_TRIANGLES) as [TieredPiece, readonly number[]][]) {
      TIERS.forEach((t, i) => {
        expect(triangles(internals(low).tiered(piece, t)), `${piece} ${t}`).toBe(counts[i]);
        const fine = internals(shop).tiered(piece, t);
        expect(triangles(fine), `${piece} ${t}`).toBeGreaterThan(counts[i]!);
        expect(triangles(fine), `${piece} ${t}`).toBeLessThanOrEqual(piece === 'plant' ? 500 : 800);
      });
    }
    // A crowd of 28 tables and 56 chairs still leaves most of the 150,000 triangles of a frame.
    expect(28 * triangles(internals(shop).tiered('table', 3)) + 56 * triangles(internals(shop).tiered('chair', 3))).toBeLessThan(20_000);
    low.dispose();
    shop.dispose();
  });

  it('cuts 0.018 m off the edges, and nothing off the size', () => {
    const low = new ShopView(new Scene(), 'low');
    const shop = new ShopView(new Scene(), 'medium');
    for (const piece of Object.keys(PLAIN_TRIANGLES) as TieredPiece[]) {
      // The leaves of a plant are another shape.
      if (piece === 'plant') continue;
      for (const t of TIERS) {
        const [a, b] = [internals(low).tiered(piece, t), internals(shop).tiered(piece, t)];
        a.computeBoundingBox();
        b.computeBoundingBox();
        for (const side of ['min', 'max'] as const) {
          // A round top with more sides reaches a little further along z, never past its radius.
          expect(b.boundingBox![side].distanceTo(a.boundingBox![side]), `${piece} ${t} ${side}`).toBeLessThan(0.03);
          expect(b.boundingBox![side].y, `${piece} ${t} ${side}`).toBeCloseTo(a.boundingBox![side].y, 5);
        }
      }
    }
    // The seat of a chair: flat to within the bevel of its edge, rounded there.
    const chair = internals(shop).tiered('chair', 1);
    const [pos, nor] = [chair.getAttribute('position'), chair.getAttribute('normal')];
    const slanted: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getY(i) - CHAIR.seatTop) < 1e-5 && nor.getY(i) > 0.99) slanted.push(Math.max(Math.abs(pos.getX(i)), Math.abs(pos.getZ(i))));
    }
    expect(Math.max(...slanted)).toBeCloseTo(CHAIR_SIZE / 2 - 0.018, 5);
    low.dispose();
    shop.dispose();
  });

  it('changes every piece in place with the quality, also the machines and the counter', () => {
    const state = furnished();
    const shop = new ShopView(new Scene(), 'medium');
    shop.update(state, 0, 0, 0);
    const total = (): number => {
      let n = 0;
      shop.root.traverse((o) => {
        if (o instanceof Mesh) n += triangles(o.geometry as BufferGeometry) * (o instanceof InstancedMesh ? o.count : 1);
      });
      return n;
    };
    const plain = new ShopView(new Scene(), 'low');
    plain.update(state, 0, 0, 0);
    const [tables, draws, fine] = [internals(shop).tables, drawn(shop), total()];
    shop.setQuality('low');
    const low = total();
    expect(low).toBeLessThan(fine * 0.6);
    // Nothing is left bevelled: the same as a shop opened at Thấp.
    let opened = 0;
    plain.root.traverse((o) => {
      if (o instanceof Mesh) opened += triangles(o.geometry as BufferGeometry) * (o instanceof InstancedMesh ? o.count : 1);
    });
    expect(low).toBe(opened);
    expect(internals(shop).tables).toBe(tables);
    expect(internals(shop).tables.geometry).not.toBe(internals(plain).tables.geometry);
    expect(signature(internals(shop).chairs.geometry)).toBe(signature(internals(plain).chairs.geometry));
    shop.setQuality('medium');
    expect(total()).toBe(fine);
    expect(drawn(shop)).toBe(draws);
    shop.dispose();
    plain.dispose();
  });
});
