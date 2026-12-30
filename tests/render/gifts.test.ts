import { type BufferGeometry, type Material, Mesh, type Object3D, OrthographicCamera, Raycaster, Scene, Texture, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AmbientView } from '../../src/render/scene/ambient';
import { GARLAND_CELLS, SHOP_OBJECT_IDS, WALL_OBJECTS, garlandLetters, garlandSpan, giftSpot } from '../../src/render/scene/gifts';
import { WALL_HEIGHT } from '../../src/render/scene/parts';
import { Picker } from '../../src/render/scene/picking';
import { RenderGate } from '../../src/render/scene/renderGate';
import { ShopView } from '../../src/render/scene/shop';
import { UpgradeFx } from '../../src/render/scene/upgradeFx';
import { giveGifts } from '../../scripts/lib/saves.mjs';
import { COUNTER_TOP_DEPTH, buildNavGrid } from '../../src/sim/nav';
import * as shopObjects from '../../src/sim/data/shopObjects';
import type { ShopObjectId } from '../../src/sim/data/shopObjects';
import { createNewGame } from '../../src/sim/state';
import { buyUpgrade, getShopLayout } from '../../src/sim/upgrades';
import type { GameState, NamedGuestId } from '../../src/sim/types';

// The project has no Node types, so node:fs comes in through a dynamically named import.
const FS_MODULE = 'node:fs';
const fs = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, encoding: 'utf8'): string };

const FRAME = 1 / 60;
const LONG_NAME = 'Tiệm Cà Phê Nguyễn Huệ Ẫ';
/** Camera yaw that lowers the back wall: the camera stands behind it. */
const BEHIND = Math.PI;

function game(counterLevel = 0, name = 'Quán Mây'): GameState {
  const s = createNewGame(name, 'normal', 1);
  s.money = 1_000_000_000;
  for (let i = 0; i < counterLevel; i++) expect(buyUpgrade(s, 'big_counter').ok).toBe(true);
  return s;
}

function give(s: GameState, id: NamedGuestId, gift: 1 | 2): void {
  s.namedGuests ??= {};
  s.namedGuests[id] = { visits: 3, good: 3, last: 'good', item: 'latte', lastDay: 1, nextDay: 5, ...s.namedGuests[id], gift };
}

function putAway(s: GameState, id: NamedGuestId, away: boolean): void {
  if (away) s.namedGuests![id]!.away = true;
  else delete s.namedGuests![id]!.away;
}

function setup(state: GameState, reduced = false) {
  const scene = new Scene();
  const shop = new ShopView(scene);
  const fx = new UpgradeFx(scene, shop, { reducedMotion: () => reduced });
  const world = { state, time: 10, yaw: Math.PI / 4 };
  const frame = (n = 1): void => {
    for (let i = 0; i < n; i++) {
      world.time += FRAME;
      shop.update(world.state, world.time, FRAME, world.yaw);
      fx.update(world.state, world.time);
    }
  };
  return { scene, shop, fx, world, frame };
}

const giftMeshes = (shop: ShopView): Mesh[] => {
  const out: Mesh[] = [];
  shop.gifts.root.traverse((o: Object3D) => {
    if (o instanceof Mesh) out.push(o);
  });
  return out;
};

/** World box of every drawn vertex of the guests' objects, wall objects apart. */
function bounds(shop: ShopView, wall: boolean) {
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  const v = new Vector3();
  shop.root.updateMatrixWorld(true);
  for (const mesh of giftMeshes(shop)) {
    if ((mesh.parent?.name === 'gifts-wall') !== wall) continue;
    const pos = mesh.geometry.getAttribute('position');
    // The empty geometry that keeps a material warm draws nothing.
    if (pos.count <= 3) continue;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      min.min(v);
      max.max(v);
    }
  }
  return { min, max };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('objects of the guests in the shop (#257)', () => {
  it.each([0, 1, 2])('draws all nine at both stages on the counter and the back wall, at counter level %i', (level) => {
    for (const stage of [1, 2] as const) {
      const s = game(level);
      giveGifts(s, stage);
      const { shop, frame } = setup(s);
      frame();
      expect(shop.gifts.stats().shown.map((o) => o.id)).toEqual([...SHOP_OBJECT_IDS]);
      const { pos, width } = getShopLayout(s).counter;
      const on = bounds(shop, false);
      // Within the counter's length and left of the register; no lower than its foot, out front no further than a hand.
      expect(on.min.x).toBeGreaterThan(pos.x - width / 2);
      expect(on.max.x).toBeLessThan(pos.x + width / 2);
      expect(on.min.y).toBeGreaterThan(0.2);
      expect(on.max.z).toBeLessThan(pos.z + COUNTER_TOP_DEPTH / 2 + 0.15);
      expect(on.min.z).toBeGreaterThan(pos.z - COUNTER_TOP_DEPTH / 2);
      const hung = bounds(shop, true);
      expect(hung.min.y).toBeGreaterThan(1);
      expect(hung.max.z).toBeLessThan(getShopLayout(s).indoor.minZ + 0.2);
      for (const mesh of giftMeshes(shop)) expect([...mesh.geometry.getAttribute('position').array].every(Number.isFinite)).toBe(true);
    }
  });

  it.each([0, 1, 2])('keeps everything on the counter top clear of the register, at counter level %i', (level) => {
    const s = game(level);
    giveGifts(s, 2);
    const { shop, frame } = setup(s);
    frame();
    const { pos, width } = getShopLayout(s).counter;
    // counterGeometry: the register is 0.45 wide, 0.4 from the right end.
    const register = pos.x + width / 2 - 0.4 - 0.45 / 2;
    const v = new Vector3();
    for (const mesh of giftMeshes(shop)) {
      if (mesh.parent?.name === 'gifts-wall') continue;
      const p = mesh.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) if (v.fromBufferAttribute(p, i).y > 1.001) expect(v.x).toBeLessThan(register);
    }
  });

  it('looks different after the second touch, but for the clock and the card', () => {
    const triangles = (id: ShopObjectId, stage: 1 | 2): string => {
      const s = game(2);
      giveGifts(s, stage);
      for (const other of SHOP_OBJECT_IDS) {
        if (other === id) continue;
        const seen = other in s.namedGuests! ? s.namedGuests![other as NamedGuestId]! : s.regulars![other]!;
        seen.away = true;
      }
      const { shop, frame } = setup(s);
      frame();
      return giftMeshes(shop)
        .map((m) => `${m.geometry.getAttribute('position').count}:${[...(m.geometry.getAttribute('color')?.array ?? [])].reduce((a, b) => a + b, 0).toFixed(3)}`)
        .join();
    };
    for (const id of SHOP_OBJECT_IDS) {
      const same = triangles(id, 1) === triangles(id, 2);
      expect(same, id).toBe(id === 'bac_hung' || id === 'co_lan');
    }
  });

  it('changes neither the floor plan nor the paths', () => {
    const s = game(2);
    const layout = getShopLayout(s);
    const cells = [...buildNavGrid(layout).blocked];
    giveGifts(s, 2);
    expect(getShopLayout(s)).toBe(layout);
    expect([...buildNavGrid(getShopLayout(s)).blocked]).toEqual(cells);
  });

  it('takes every colour from PALETTE', () => {
    expect(fs.readFileSync('src/render/scene/gifts.ts', 'utf8').match(/0x[0-9a-f]{6}\b|#[0-9a-f]{6}\b/gi)).toBeNull();
  });
});

describe('clicks near the objects', () => {
  it('go through them to what is behind', () => {
    const s = game(2);
    const { shop, frame } = setup(s);
    frame();
    const camera = new OrthographicCamera(-6, 6, 6, -6, 0.1, 100);
    camera.position.set(20, 20, 18);
    camera.lookAt(0, 1, -2);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    const picker = new Picker(camera, shop);
    const at = (): unknown[] => {
      shop.root.updateMatrixWorld(true);
      const out: unknown[] = [];
      for (let x = 0; x <= 400; x += 10) for (let y = 0; y <= 400; y += 10) out.push(picker.hitAt(x, y, 400, 400));
      return out;
    };
    const before = at();
    expect(before.some((h) => h !== null)).toBe(true);
    giveGifts(s, 2);
    frame();
    // The rays do meet the objects, so the check can fail.
    const ray = new Raycaster();
    const cat = giftSpot('triet', getShopLayout(s));
    ray.setFromCamera(new Vector3(cat.x, cat.y + 0.15, cat.z).project(camera) as never, camera);
    expect(ray.intersectObject(shop.gifts.root, true).length).toBeGreaterThan(0);
    expect(at()).toEqual(before);
  });
});

describe('back wall', () => {
  it('hides the garland, the clock and the card while it is down', () => {
    const s = game();
    giveGifts(s, 1);
    const { shop, world, frame } = setup(s);
    frame();
    for (const id of WALL_OBJECTS) expect(shop.gifts.anchor(id), id).not.toBeNull();
    expect(shop.gifts.stats().wallVisible).toBe(true);
    world.yaw = BEHIND;
    frame(240);
    expect(shop.gifts.stats().wallVisible).toBe(false);
    for (const id of SHOP_OBJECT_IDS) expect(shop.gifts.anchor(id) === null, id).toBe(WALL_OBJECTS.has(id));
    world.yaw = 0;
    frame(240);
    expect(shop.gifts.stats().wallVisible).toBe(true);
  });

  it('keeps them hidden when the objects are built again while it is down', () => {
    const s = game();
    const { shop, world, frame } = setup(s);
    world.yaw = BEHIND;
    frame(240);
    giveGifts(s, 1);
    frame();
    expect(shop.gifts.stats().shown).toHaveLength(9);
    expect(shop.gifts.stats().wallVisible).toBe(false);
  });
});

describe('name garland', () => {
  it('has one flag per letter, marks included, also for a name typed with combining marks', () => {
    expect(garlandLetters('Quán Mây')).toEqual(['Q', 'U', 'Á', 'N', ' ', 'M', 'Â', 'Y']);
    expect(garlandLetters('Quán Mây'.normalize('NFD'))).toEqual(garlandLetters('Quán Mây'));
    expect(garlandLetters(LONG_NAME)).toHaveLength(24);
    expect(garlandLetters(LONG_NAME).slice(-2)).toEqual([' ', 'Ẫ']);
    expect(garlandLetters('  đậu   đỏ ')).toEqual(['Đ', 'Ậ', 'U', ' ', 'Đ', 'Ỏ']);
    expect(garlandLetters('   ').join('')).toBe('COFFEE');
    expect(garlandLetters('a'.repeat(99))).toHaveLength(GARLAND_CELLS);
  });

  it('fits every length between the ends of the back wall', () => {
    const layout = getShopLayout(game());
    for (let n = 1; n <= GARLAND_CELLS; n++) {
      const { x, pitch } = garlandSpan(layout, n);
      expect(x).toBeGreaterThan(layout.indoor.minX);
      expect(x + n * pitch).toBeLessThan(layout.indoor.maxX);
    }
  });

  it('is written again with the new name, and only then', () => {
    const written: string[] = [];
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor(
          readonly width: number,
          readonly height: number,
        ) {}
        getContext() {
          return new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 1 }) : k === 'fillText' ? (text: string) => written.push(text) : () => undefined), set: () => true });
        }
      },
    );
    const s = game();
    give(s, 'khue', 1);
    const { shop, frame } = setup(s);
    frame();
    const letters = (): string => written.filter((t) => [...t].length === 1).join('');
    expect(letters()).toBe('QUÁNMÂY');
    const { builds } = shop.gifts.stats();
    frame(10);
    expect(shop.gifts.stats().builds).toBe(builds);
    written.length = 0;
    s.shopName = 'Đỗ Ẩn';
    frame();
    expect(shop.giftsChanged).toBe(true);
    expect(letters()).toBe('ĐỖẨN');
    frame();
    expect(shop.giftsChanged).toBe(false);
  });

  it('is not built again for a new name while it is not on show', () => {
    const s = game();
    give(s, 'suong', 1);
    const { shop, frame } = setup(s);
    frame();
    const { builds } = shop.gifts.stats();
    s.shopName = 'Tên Khác';
    frame();
    expect(shop.gifts.stats().builds).toBe(builds);
  });
});

describe('sparkle when a guest gives an object', () => {
  it('fires in its place when the gift comes and at the second touch', () => {
    const s = game(1);
    const { shop, fx, frame } = setup(s);
    frame();
    for (const stage of [1, 2] as const) {
      give(s, 'suong', stage);
      frame(20);
      expect(fx.stats().live).toBe(1);
      const p = fx.points.geometry.getAttribute('position');
      const spot = shop.gifts.anchor('suong')!;
      let x = 0;
      for (let i = 0; i < 32; i++) x += p.getX(i) / 32;
      expect(Math.abs(x - spot.x)).toBeLessThan(0.4);
      frame(90);
      expect(fx.stats().live).toBe(0);
    }
  });

  it('fires for a regular who reaches the visit of the clock', () => {
    const s = game();
    s.regulars ??= {};
    s.regulars.bac_hung = { visits: 179, firstDay: 1, lastDay: 1, keptMilestones: 0 };
    const { fx, frame } = setup(s);
    frame();
    s.regulars.bac_hung.visits = 180;
    frame();
    expect(fx.stats().live).toBe(1);
  });

  it('stays quiet for a loaded save, at start and in the middle of a game', () => {
    const s = game();
    giveGifts(s, 1);
    const { fx, world, frame } = setup(s);
    frame(3);
    expect(fx.stats().live).toBe(0);
    const loaded = game();
    giveGifts(loaded, 2);
    world.state = loaded;
    frame(3);
    expect(fx.stats().live).toBe(0);
  });

  it('stays quiet when an object is put away and out again, also after a second touch in between', () => {
    const s = game();
    give(s, 'suong', 1);
    const { shop, fx, frame } = setup(s);
    frame();
    putAway(s, 'suong', true);
    frame();
    expect(shop.gifts.stats().shown).toHaveLength(0);
    give(s, 'suong', 2);
    frame();
    putAway(s, 'suong', false);
    frame();
    expect(shop.gifts.stats().shown).toEqual([{ id: 'suong', stage: 2, away: false }]);
    expect(fx.stats().live).toBe(0);
  });

  it('stays quiet with reduced motion, and behind a lowered wall', () => {
    const calm = setup(game(), true);
    calm.frame();
    give(calm.world.state, 'suong', 1);
    calm.frame();
    expect(calm.shop.gifts.stats().shown).toHaveLength(1);
    expect(calm.fx.stats().live).toBe(0);

    const behind = setup(game());
    behind.world.yaw = BEHIND;
    behind.frame(240);
    give(behind.world.state, 'khue', 1);
    behind.frame();
    expect(behind.fx.stats().live).toBe(0);
  });
});

describe('a counter that bounces', () => {
  it('keeps every object on the counter top in every frame after buying a counter with all nine', () => {
    const s = game();
    giveGifts(s, 2);
    const { shop, fx, frame } = setup(s);
    frame(3);
    expect(buyUpgrade(s, 'big_counter').ok).toBe(true);
    const counter = shop.upgradeAnchor('big_counter')!.object!;
    /** Highest point of the counter top at rest is where the lowest object on it stands. */
    const topAndFeet = (): [number, number] => {
      shop.root.updateMatrixWorld(true);
      const v = new Vector3();
      const spot = giftSpot('triet', getShopLayout(s), 1);
      const top = v.set(0, spot.y, 0).applyMatrix4(counter.matrixWorld).y;
      const mesh = giftMeshes(shop).find((m) => m.castShadow)!;
      const feet = v.set(spot.x, spot.y, spot.z).applyMatrix4(mesh.matrixWorld);
      // The same point of the counter, sideways too.
      const under = new Vector3(spot.x - counter.position.x, spot.y, spot.z - counter.position.z).applyMatrix4(counter.matrixWorld);
      expect(feet.distanceTo(under)).toBeLessThan(1e-6);
      return [top, feet.y];
    };
    let tallest = 1;
    for (let i = 0; i < 70; i++) {
      frame();
      tallest = Math.max(tallest, counter.scale.y);
      const [top, feet] = topAndFeet();
      expect(feet).toBeCloseTo(top, 6);
    }
    expect(tallest).toBeGreaterThan(1.1);
    expect(fx.stats().live).toBe(0);
    expect(counter.scale.y).toBe(1);
  });
});

describe('building and freeing', () => {
  it('builds only when the objects, the name or the counter change, and reads the objects only then', () => {
    const s = game();
    giveGifts(s, 1);
    const read = vi.spyOn(shopObjects, 'objectsOnShow');
    const { shop, frame } = setup(s);
    frame();
    const calls = read.mock.calls.length;
    const { builds } = shop.gifts.stats();
    frame(120);
    expect(shop.gifts.stats().builds).toBe(builds);
    expect(read.mock.calls.length).toBe(calls);
    // Another visit that reaches nothing, and an upgrade that leaves the counter alone.
    s.regulars!.co_lan!.visits++;
    expect(buyUpgrade(s, 'plants').ok).toBe(true);
    frame();
    expect(shop.gifts.stats().builds).toBe(builds);
    expect(buyUpgrade(s, 'big_counter').ok).toBe(true);
    frame();
    expect(shop.gifts.stats().builds).toBe(builds + 1);
    putAway(s, 'luan', true);
    frame();
    expect(shop.gifts.stats().builds).toBe(builds + 2);
    expect(shop.gifts.stats().shown.some((o) => o.id === 'luan')).toBe(false);
  });

  it('is drawn once more while paused when an object is put away', () => {
    const s = game();
    give(s, 'suong', 1);
    s.paused = true;
    const { shop, frame } = setup(s);
    const gate = new RenderGate();
    const draws = (): boolean => gate.shouldDraw({ frozen: s.paused, pose: [1], moving: shop.giftsChanged });
    frame();
    draws();
    frame();
    expect(draws()).toBe(false);
    putAway(s, 'suong', true);
    frame();
    expect(draws()).toBe(true);
    frame();
    expect(draws()).toBe(false);
    // createWorld passes the same flag to its gate.
    expect(fs.readFileSync('src/render/scene/index.ts', 'utf8')).toMatch(/const moving = [^;]*shop\.giftsChanged/);
  });

  it('frees every geometry it replaces, and its materials and texture at the end', () => {
    const s = game();
    giveGifts(s, 2);
    const { shop, frame } = setup(s);
    const freed = new Set<unknown>();
    const watched = new Set<BufferGeometry | Material | Texture>();
    const watch = (o: BufferGeometry | Material | Texture): void => {
      if (watched.has(o)) return;
      watched.add(o);
      (o as Texture).addEventListener('dispose', () => freed.add(o));
    };
    const own = ['gift-letters', 'gift-lamp-light'];
    const collect = (): BufferGeometry[] => {
      const geos = giftMeshes(shop).map((m) => m.geometry as BufferGeometry);
      geos.forEach(watch);
      for (const m of giftMeshes(shop)) {
        if (!own.includes(m.name)) continue;
        watch(m.material as Material);
        const { map } = m.material as Material & { map?: Texture | null };
        if (map) watch(map);
      }
      return geos;
    };
    frame();
    const first = collect();
    expect(first.length).toBeGreaterThan(4);
    putAway(s, 'suong', true);
    frame();
    for (const g of first) expect(freed.has(g)).toBe(true);
    collect();
    shop.dispose();
    for (const o of watched) expect(freed.has(o)).toBe(true);
  });

  it('adds at most seven meshes and no light for all nine', () => {
    const s = game(2);
    giveGifts(s, 2);
    const { shop, frame } = setup(s);
    const drawn = (): number => giftMeshes(shop).length;
    expect(drawn()).toBe(0);
    frame();
    expect(drawn()).toBeLessThanOrEqual(7);
    shop.gifts.root.traverse((o) => expect((o as { isLight?: boolean }).isLight).toBeUndefined());
  });

  it('shows its own two materials while the world warms up, and draws nothing extra afterwards', () => {
    const { shop, frame } = setup(game());
    frame();
    const shown = (): string[] => giftMeshes(shop).map((m) => m.name);
    expect(shown()).toEqual([]);
    shop.gifts.warm(true);
    expect(shown().sort()).toEqual(['gift-lamp-light', 'gift-letters']);
    shop.gifts.warm(false);
    expect(shown()).toEqual([]);
    expect(fs.readFileSync('src/render/scene/index.ts', 'utf8')).toMatch(/gifts\.warm\(true\)[\s\S]*compileAsync[\s\S]*drawWarm[\s\S]*gifts\.warm\(false\)/);
  });

  it('lights the desk lamp in the evening only', () => {
    const s = game();
    give(s, 'luan', 1);
    const { scene, shop, frame } = setup(s);
    const ambient = new AmbientView(scene, shop, { reducedMotion: () => false });
    frame();
    s.weather = 'sunny';
    s.minute = 12 * 60;
    ambient.update(s, 0, FRAME);
    expect(shop.gifts.stats().glow).toBe(0);
    s.minute = 19 * 60;
    ambient.update(s, 0, FRAME);
    expect(shop.gifts.stats().glow).toBeCloseTo(1);
    ambient.dispose();
  });

  it('hangs the garland over the wall and stands the rest on the counter', () => {
    const layout = getShopLayout(game());
    expect(giftSpot('khue', layout, 8).y).toBeGreaterThan(WALL_HEIGHT);
    for (const id of ['suong', 'luan', 'triet', 'chi_hoa'] as const) expect(giftSpot(id, layout).y).toBe(1);
  });
});
