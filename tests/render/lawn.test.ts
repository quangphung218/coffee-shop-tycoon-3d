import { InstancedMesh, Matrix4, Mesh, type MeshStandardMaterial, Scene, ShaderChunk, ShaderLib, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { GroundShadows } from '../../src/render/scene/ground';
import { FLOWERS, TUFTS, growsAt } from '../../src/render/scene/lawn';
import { ShopView } from '../../src/render/scene/shop';
import { SHARED_MATERIAL } from '../../src/render/scene/parts';
import { createStreet } from '../../src/render/street';
import { treeGeometry } from '../../src/render/street/geometry';
import { NEAR_WALK } from '../../src/render/street/layout';
import type { Quality } from '../../src/save/settings';
import { buildingArea } from '../../src/sim/nav/footprints';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { getShopLayout } from '../../src/sim/upgrades';

function setup(quality: Quality = 'medium', state: GameState = createNewGame('Quán Mây', 'normal', 1)) {
  const scene = new Scene();
  const shop = new ShopView(scene, quality);
  shop.update(state, 0, 0, 0);
  const ground = new GroundShadows(scene, shop, quality);
  const update = (): void => {
    shop.update(state, 0, 0, 0);
    ground.update({ eachPerson: () => {} }, [0.3, 0.9, 0.3]);
  };
  update();
  const plants = ground.lawn.mesh.children as InstancedMesh[];
  return { scene, shop, ground, state, update, plants };
}

function spots(mesh: InstancedMesh): Vector3[] {
  const m = new Matrix4();
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, m);
    return new Vector3().setFromMatrixPosition(m);
  });
}

const triangles = (m: Mesh): number => (m.geometry.index ?? m.geometry.getAttribute('position')).count / 3;

/** A shop with every room and the terrace. */
function grown(): GameState {
  const s = createNewGame('Quán Mây', 'normal', 1);
  s.upgrades.expand_area = 3;
  s.upgrades.outdoor_seating = 2;
  return s;
}

describe('grass round the shop (#264)', () => {
  it('has 330 tufts and 120 flowers in two draw calls, none in the shop, on the terrace, on the way to the door or on the pavement', () => {
    for (const state of [createNewGame('Quán Mây', 'normal', 1), grown()]) {
      const { plants, ground } = setup('medium', state);
      const layout = getShopLayout(state);
      const house = buildingArea(layout);
      expect(plants.map((p) => p.count)).toEqual([TUFTS, FLOWERS]);
      expect([TUFTS, FLOWERS]).toEqual([330, 120]);
      for (const p of plants.flatMap(spots)) {
        const where = `${p.x.toFixed(2)}, ${p.z.toFixed(2)}`;
        expect(p.x > house.minX && p.x < house.maxX && p.z > house.minZ && p.z < house.maxZ, where).toBe(false);
        const o = layout.outdoor;
        if (o) expect(p.x > o.minX && p.x < o.maxX && p.z > o.minZ && p.z < o.maxZ, where).toBe(false);
        expect(p.z > house.maxZ && Math.abs(p.x - layout.door.x) < 1.5, where).toBe(false);
        expect(p.z, where).toBeLessThan(NEAR_WALK.minZ);
      }
      expect(plants.reduce((n, p) => n + triangles(p) * p.count, 0)).toBeLessThan(14000);
      ground.dispose();
    }
  });

  it('grows on past the meadow round the shop, ever thinner, and stops at no straight edge', () => {
    const { plants, ground } = setup();
    const all = plants.flatMap(spots);
    // As before the field was there (QA small item 6): a rectangle round the shop.
    const near = all.filter((p) => p.x >= -14 && p.x <= 17 && p.z >= -20);
    expect(near.length).toBeGreaterThanOrEqual(166);
    // Rings of the field, from the meadow out: tufts and flowers per 100 m².
    const out = (p: Vector3): number => Math.max((-14 - p.x) / 30, (p.x - 17) / 29, (-20 - p.z) / 28);
    const share = (from: number, to: number): number => all.filter((p) => out(p) > from && out(p) <= to).length;
    const rings = [share(0, 1 / 3), share(1 / 3, 2 / 3), share(2 / 3, 1)];
    expect(rings[0]!).toBeGreaterThan(rings[2]!);
    expect(rings[2]!).toBeGreaterThan(0);
    for (const side of [(p: Vector3) => p.x < -20, (p: Vector3) => p.x > 23, (p: Vector3) => p.z < -26]) expect(all.filter(side).length).toBeGreaterThan(15);
    ground.dispose();
  });

  it('plants again when the shop grows', () => {
    const small = setup();
    const layout = getShopLayout(grown());
    expect(small.plants.flatMap(spots).some((p) => !growsAt(layout, p.x, p.z))).toBe(true);
    small.state.upgrades = grown().upgrades;
    small.update();
    expect(small.shop.current!.outdoor).not.toBeNull();
    expect(small.plants.flatMap(spots).every((p) => growsAt(small.shop.current!, p.x, p.z))).toBe(true);
  });

  it('takes the place of the plain lawn at Vừa and Cao only, and shares its colours', () => {
    const { scene, shop, ground, update } = setup();
    expect(shop.lawn.visible).toBe(false);
    expect(scene.children).toContain(ground.lawn.mesh);
    // tintLawn (the evening) writes to this geometry.
    expect(ground.lawn.mesh.geometry).toBe(shop.lawn.geometry);
    expect(ground.lawn.mesh.position.y).toBe(shop.lawn.position.y);
    ground.setQuality('low');
    update();
    expect(shop.lawn.visible).toBe(true);
    expect(shop.lawn.material).toBe(SHARED_MATERIAL);
    expect(scene.children).not.toContain(ground.lawn.mesh);
    ground.setQuality('high');
    update();
    expect(shop.lawn.visible).toBe(false);
    ground.dispose();
    expect(shop.lawn.visible).toBe(true);
    expect(scene.children).not.toContain(ground.lawn.mesh);
  });

  it('cools the tufts in the evening as much as the lawn under them', () => {
    const { shop, ground, plants, update } = setup();
    const lawn = shop.lawn.geometry.getAttribute('color');
    const day = [lawn.getX(0), lawn.getY(0), lawn.getZ(0)];
    shop.tintLawn(1);
    update();
    const { color } = plants[0]!.material as MeshStandardMaterial;
    [lawn.getX(0), lawn.getY(0), lawn.getZ(0)].forEach((v, c) => expect(color.toArray()[c]).toBeCloseTo(v / day[c]!, 5));
    expect(color.r).toBeLessThan(0.6);
    // The colour belongs to the plants: the furniture keeps its own.
    expect(SHARED_MATERIAL.color.getHex()).toBe(0xffffff);
    ground.dispose();
  });

  it('starts as the plain lawn and grows with the fade of the shadows', () => {
    const { ground, plants } = setup();
    const shader = { uniforms: {} as Record<string, { value: number }>, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
    (ground.lawn.mesh.material as MeshStandardMaterial).onBeforeCompile(shader as never, null as never);
    expect(shader.vertexShader).toContain('vGrass = position.xz;');
    expect(shader.fragmentShader).toContain('mix( vec3( 1.0 ), area, grassFade )');
    expect(ShaderChunk.color_fragment).toContain('diffuseColor');
    ground.setFade(0);
    expect(shader.uniforms.grassFade!.value).toBe(0);
    for (const p of plants) expect(p.scale.y).toBe(0.01);
    ground.setFade(1);
    expect(shader.uniforms.grassFade!.value).toBe(1);
    for (const p of plants) expect(p.scale.y).toBe(1);
  });
});

describe('street trees (#264)', () => {
  it('stay within 800 triangles, and at the 88 of before at Thấp', () => {
    expect(triangles(new Mesh(treeGeometry()))).toBeGreaterThan(700);
    expect(triangles(new Mesh(treeGeometry()))).toBeLessThanOrEqual(800);
    expect(triangles(new Mesh(treeGeometry(true)))).toBe(88);
  });

  it('have a canopy as big as before, clear of the heads on the pavement', () => {
    for (const low of [false, true]) {
      const pos = treeGeometry(low).getAttribute('position');
      let [wide, bottom, top] = [0, Infinity, 0];
      for (let i = 0; i < pos.count; i++) {
        const r = Math.hypot(pos.getX(i), pos.getZ(i));
        if (r > 0.45) bottom = Math.min(bottom, pos.getY(i));
        wide = Math.max(wide, r);
        top = Math.max(top, pos.getY(i));
      }
      expect(wide).toBeGreaterThan(0.8);
      expect(wide).toBeLessThan(1.05);
      expect(top).toBeCloseTo(3.2, 0);
      expect(bottom).toBeGreaterThan(1.3);
    }
  });

  it('follow the quality, on the same mesh', () => {
    const scene = new Scene();
    const street = createStreet(scene, { quality: 'low' });
    const looks = (): Map<InstancedMesh, number> => {
      const out = new Map<InstancedMesh, number>();
      scene.traverse((o) => o instanceof InstancedMesh && out.set(o, triangles(o)));
      return out;
    };
    const low = looks();
    const [trees] = [...low].find(([, n]) => n === 88)!;
    street.setQuality('medium');
    expect(triangles(trees)).toBe(792);
    const { geometry } = trees;
    // Nothing else on the street gets heavier but the cars and bikes: round wheels, a round rider (QA-006).
    const traffic = new Set([...looks()].filter(([mesh, n]) => mesh !== trees && n !== low.get(mesh)).map(([mesh]) => mesh));
    expect(traffic.size).toBe(3);
    for (const [mesh, n] of looks()) if (traffic.has(mesh)) expect(n).toBeLessThanOrEqual(low.get(mesh)! + 320);
    street.setQuality('low');
    expect(triangles(trees)).toBe(88);
    street.setQuality('high');
    expect(trees.geometry).toBe(geometry);
    street.dispose();
  });
});
