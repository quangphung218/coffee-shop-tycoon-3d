import { DirectionalLight, Group, Mesh, Scene, type InstancedBufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import type { Quality } from '../../src/save/settings';
import { createActors, type Actors } from '../../src/render/actors';
import { MAX_CONTACTS, GroundShadows, castLength, type People } from '../../src/render/scene/ground';
import { COUNTER_HEIGHT } from '../../src/render/scene/equipment';
import { SHADOWS, applyShadowRig, shadowsFor } from '../../src/render/scene/renderer';
import { SHADOW_FADE, SHADOW_MINUTES, ShadowClock, WALL_FRAMES, contactsFor, shadowFade, withoutCasters } from '../../src/render/scene/shadows';
import { ShopView } from '../../src/render/scene/shop';
import { createStreet } from '../../src/render/street';
import { UPGRADES } from '../../src/sim/data/upgrades';
import { dispatch } from '../../src/sim';
import { BACK_COUNTER_TOP_DEPTH, BACK_COUNTER_Z } from '../../src/sim/nav/footprints';
import { NAMED_GUESTS } from '../../src/sim/data/namedGuests';
import { ensureRetention } from '../../src/sim/retention';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { buyUpgrade, nextUpgradeCost } from '../../src/sim/upgrades';

// #264: what ties the furniture and the people to the floor at Vừa and Cao.

const SUN: [number, number, number] = [0.3, 0.88, 0.37];
const nobody: People = { eachPerson: () => undefined };
/** `n` people in a row, on their feet (0) or seated (1). */
const crowd = (n: number, sit = 0): People => ({
  eachPerson: (visit) => {
    for (let i = 0; i < n; i++) visit(i * 0.5, 1, 0, sit);
  },
});

function game(): GameState {
  const s = createNewGame('Quán Mây', 'normal', 1);
  s.money = 1_000_000_000_000;
  s.shopLevel = 10;
  ensureRetention(s).tickets = 100_000;
  return s;
}

/** Everything the shop sells, at its top level. */
function fullGame(): GameState {
  const s = game();
  for (let pass = 0; pass < 3; pass++) {
    for (const u of UPGRADES) while (nextUpgradeCost(s, u.id) !== null && buyUpgrade(s, u.id).ok);
  }
  return s;
}

function setup(quality: Quality = 'medium', state = game()): { scene: Scene; shop: ShopView; ground: GroundShadows; state: GameState } {
  const scene = new Scene();
  const shop = new ShopView(scene, quality);
  shop.update(state, 0, 0, 0);
  return { scene, shop, ground: new GroundShadows(scene, shop, quality), state };
}

interface Contact {
  x: number;
  y: number;
  z: number;
  halfX: number;
  halfZ: number;
  blur: number;
  strength: number;
  chairs: number;
}

function contacts(ground: GroundShadows): Contact[] {
  const g: InstancedBufferGeometry = ground.mesh.geometry;
  const place = g.getAttribute('place');
  const shape = g.getAttribute('shape');
  return Array.from({ length: g.instanceCount }, (_, i) => ({
    x: place.getX(i),
    y: place.getY(i),
    z: place.getZ(i),
    halfX: shape.getX(i),
    halfZ: shape.getY(i),
    blur: shape.getW(i),
    strength: g.getAttribute('strength').getX(i),
    chairs: g.getAttribute('chairs').getX(i),
  }));
}

const near = (list: Contact[], x: number, z: number): Contact[] => list.filter((c) => Math.hypot(c.x - x, c.z - z) < 1e-3);

describe('contact shadows', () => {
  it('puts one under every table with its chairs, plant and planter, in one mesh', () => {
    const state = game();
    expect(buyUpgrade(state, 'plants').ok).toBe(true);
    const { scene, shop, ground } = setup('medium', state);
    ground.update(nobody, SUN);
    const all = contacts(ground);
    const layout = shop.current!;
    for (const t of layout.tables) {
      expect(near(all, t.pos.x, t.pos.z)).toHaveLength(1);
      expect(near(all, t.pos.x, t.pos.z)[0]).toMatchObject({ halfX: expect.closeTo(0.3), blur: expect.closeTo(0.32), strength: expect.closeTo(0.55), chairs: t.seats });
    }
    for (const d of layout.decor) if (d.kind === 'plant') expect(near(all, d.pos.x, d.pos.z)).toHaveLength(1);
    const meshes: Mesh[] = [];
    scene.traverse((o) => {
      if (o instanceof Mesh && o.name === 'contact-shadows') meshes.push(o);
    });
    expect(meshes).toEqual([ground.mesh]);
    // Before the tags and light pools, and it never hides what is behind it.
    expect(ground.mesh.renderOrder).toBeLessThan(0);
    expect(ground.mesh.material.depthWrite).toBe(false);
  });

  it('are not in the scene at Thấp, and come and go with the quality', () => {
    const { scene, ground } = setup('low');
    ground.update(crowd(3), SUN);
    expect(contactsFor('low')).toBe(false);
    expect(scene.children).not.toContain(ground.mesh);
    expect(ground.stats().count).toBe(0);
    // No work done for them either.
    expect(ground.mesh.geometry.instanceCount).toBe(0);
    ground.setQuality('medium');
    ground.update(crowd(3), SUN);
    expect(scene.children).toContain(ground.mesh);
    expect(ground.stats().count).toBeGreaterThan(3);
    ground.setQuality('low');
    expect(scene.children).not.toContain(ground.mesh);
  });

  it('keep the whole of the biggest shop within the limit, with room for a crowd, and never write past it', () => {
    const { shop, ground } = setup('medium', fullGame());
    ground.update(nobody, SUN);
    const still = ground.stats().still;
    expect(shop.current!.tables.length).toBeGreaterThan(10);
    expect(MAX_CONTACTS - still).toBeGreaterThanOrEqual(40);
    ground.update(crowd(500), SUN);
    expect(ground.stats()).toEqual({ count: MAX_CONTACTS, still });
    // Chairs come only from the tables: no instance taken by a person keeps the flag.
    expect(contacts(ground).filter((c) => c.chairs > 0)).toHaveLength(shop.current!.tables.length);
    ground.update(nobody, SUN);
    expect(ground.stats().count).toBe(still);
  });

  it('tie everyone to the floor in the biggest shop: every seat taken, 15 on their feet, every object of the guests out', () => {
    const state = fullGame();
    state.namedGuests = Object.fromEntries(
      NAMED_GUESTS.map((g) => [g.id, { visits: 9, good: 9, last: 'good', item: 'latte', lastDay: 1, nextDay: 5, gift: 2 }]),
    ) as GameState['namedGuests'];
    const { shop, ground } = setup('medium', state);
    const seats = shop.current!.tables.reduce((n, t) => n + t.seats, 0);
    expect(seats).toBeGreaterThanOrEqual(56);
    expect(shop.gifts.contacts.length).toBeGreaterThan(3);
    ground.update(
      {
        eachPerson: (visit) => {
          for (let i = 0; i < 15; i++) visit(i * 0.5, 1, 0, 0);
          for (let i = 0; i < seats; i++) visit(100 + i, 1, 0, 1);
        },
      },
      SUN,
    );
    const feet = contacts(ground).slice(ground.stats().still).filter((c) => Math.abs(c.strength - 0.62) < 1e-3);
    expect(feet).toHaveLength(15 + seats);
    // The second shadows of those who stand fit too.
    expect(ground.stats().count).toBe(ground.stats().still + seats + 30);
  });

  it('give a standing person a second one away from the sun, a seated person none, and none at Cao, which draws the real one', () => {
    const { ground } = setup('medium');
    ground.update(nobody, SUN);
    const still = ground.stats().still;
    ground.update(crowd(1), SUN);
    const [feet, cast] = contacts(ground).slice(still);
    expect(ground.stats().count).toBe(still + 2);
    expect(feet).toMatchObject({ x: 0, z: 1, strength: expect.closeTo(0.62) });
    // The sun is at +x +z, so the shadow lies toward -x -z.
    expect(cast!.x).toBeLessThan(0);
    expect(cast!.z).toBeLessThan(1);
    ground.update(crowd(1, 1), SUN);
    expect(ground.stats().count).toBe(still + 1);
    ground.setQuality('high');
    ground.update(crowd(1), SUN);
    expect(ground.stats().count).toBe(still + 1);
  });

  it('lie on the front step under a person who crosses it, not inside it', () => {
    const { shop, ground } = setup('medium');
    const { door, indoor } = shop.current!;
    const at = (z: number): number => {
      ground.update({ eachPerson: (visit) => visit(door.x, z, 0, 0) }, SUN);
      return contacts(ground).at(-1)!.y;
    };
    expect(at(indoor.maxZ - 1)).toBeLessThan(0.04);
    expect(at(indoor.maxZ + 0.45)).toBeGreaterThan(0.0555);
    expect(at(indoor.maxZ + 1.5)).toBeLessThan(0.04);
  });

  it('slide with the feet and fade the second one as a person sits down, with no jump', () => {
    const { ground } = setup('medium');
    let last = { z: 1, cast: 0.42 };
    for (let i = 0; i <= 20; i++) {
      ground.update(crowd(1, i / 20), SUN);
      const [feet, cast] = contacts(ground).slice(ground.stats().still);
      const now = { z: feet!.z, cast: cast?.strength ?? 0 };
      expect(Math.abs(now.z - last.z)).toBeLessThan(0.02);
      expect(Math.abs(now.cast - last.cast)).toBeLessThan(0.03);
      last = now;
    }
    expect(last.z).toBeCloseTo(1.28);
    expect(last.cast).toBe(0);
  });

  it('make that second one longer as the sun goes down, up to half a metre', () => {
    expect(castLength(0.88)).toBeCloseTo(0.193, 3);
    expect(castLength(0.4)).toBeCloseTo(0.425, 3);
    expect(castLength(0.2)).toBe(0.5);
    expect(castLength(0)).toBe(0.5);
  });

  it('follow the guests\' objects on the counter: put out, bounced with the counter, put away (#257)', () => {
    const { shop, ground, state } = setup('medium');
    const onCounter = (): Contact[] => contacts(ground).filter((c) => Math.abs(c.y - COUNTER_HEIGHT) < 0.2 && Math.abs(c.z - shop.current!.counter.pos.z) < 0.5);
    const step = (): void => {
      shop.update(state, 0, 0.016, 0);
      ground.update(nobody, SUN);
    };
    step();
    expect(onCounter()).toHaveLength(0);
    state.namedGuests = { suong: { visits: 3, good: 3, last: 'good', item: 'latte', lastDay: 1, nextDay: 5, gift: 1 } };
    step();
    const [pot] = onCounter();
    expect(onCounter()).toHaveLength(1);
    expect(pot!.y).toBeGreaterThan(COUNTER_HEIGHT);
    // Its soft rim ends on the counter top.
    expect(pot!.z + pot!.halfZ + pot!.blur).toBeLessThanOrEqual(shop.current!.counter.pos.z + 0.46);
    const counter = (shop as unknown as { counter: Mesh }).counter;
    counter.scale.setScalar(1.15);
    step();
    expect(onCounter()[0]!.y).toBeGreaterThan(COUNTER_HEIGHT * 1.15);
    counter.scale.setScalar(1);
    step();
    expect(onCounter()[0]!.y).toBeCloseTo(pot!.y, 6);
    state.namedGuests.suong!.away = true;
    step();
    expect(onCounter()).toHaveLength(0);
  });

  it('keep the shadow of every machine on the back counter top', () => {
    const { shop, ground } = setup('medium', fullGame());
    ground.update(nobody, SUN);
    const all = contacts(ground);
    expect(shop.current!.machines.length).toBeGreaterThan(5);
    for (const m of shop.current!.machines) {
      const [c] = near(all, m.pos.x, m.pos.z);
      expect(c, m.kind).toBeDefined();
      expect(c!.halfZ, m.kind).toBeGreaterThan(0);
      expect(Math.abs(c!.z - BACK_COUNTER_Z) + c!.halfZ + c!.blur, m.kind).toBeLessThanOrEqual(BACK_COUNTER_TOP_DEPTH / 2 + 1e-6);
    }
  });

  it('ease the line under a wall as it goes down with the camera, with no jump', () => {
    const { shop, ground, state } = setup('medium');
    ground.update(nobody, SUN);
    // Walls come first, in wallSpans() order: the back one is up, the front one down.
    const strength = (i: number): number => contacts(ground)[i]!.strength;
    expect(strength(0)).toBeCloseTo(0.3);
    expect(strength(3)).toBeCloseTo(0.2);
    let last = strength(0);
    for (let i = 0; i < 180; i++) {
      shop.update(state, 0, 1 / 60, Math.PI);
      ground.update(nobody, SUN);
      expect(Math.abs(strength(0) - last)).toBeLessThan(0.02);
      last = strength(0);
    }
    expect(last).toBeCloseTo(0.2);
  });
});

describe('Actors.eachPerson', () => {
  it('visits everyone in sight, at the spot inspect() gives', () => {
    const scene = new Scene();
    const actors: Actors = createActors(scene, { quality: 'medium' });
    const state = game();
    dispatch(state, { type: 'start_day' });
    actors.update(state, 0);
    const seen: [number, number, number, number][] = [];
    actors.eachPerson((...p) => seen.push(p));
    const player = actors.inspect('player')!;
    expect(seen).toHaveLength(1 + state.staff.length + state.customers.length);
    expect(seen).toContainEqual([player.pos.x, player.pos.z, player.heading, 0]);
    // The reader follows the body on screen, which gets up before it walks off.
    expect(seen.every(([, , , sit]) => sit === 0)).toBe(true);
    // One who has walked out is hidden until the sim drops them.
    for (const o of scene.getObjectByName('actors')!.children) o.visible = false;
    seen.length = 0;
    actors.eachPerson((...p) => seen.push(p));
    expect(seen).toEqual([]);
    actors.dispose();
  });
});

describe('the still shadow map', () => {
  it('is drawn at Vừa only when asked, every frame at Cao, never at Thấp', () => {
    expect(SHADOWS.low).toBeNull();
    expect(SHADOWS.medium).toEqual({ size: 1536, radius: 5, intensity: 0.62, live: false });
    // Cao keeps the map it had before #264.
    expect(SHADOWS.high).toEqual({ size: 2048, radius: 4, intensity: 1, live: true });
    expect((['low', 'medium', 'high'] as const).map(shadowsFor)).toEqual([false, true, true]);
  });

  it('is due at first, after a mark, after six game minutes, and when the clock goes back', () => {
    const clock = new ShadowClock();
    expect(clock.due(1000)).toBe(true);
    // Asked for but not drawn (a paused frame): still due.
    expect(clock.due(1000)).toBe(true);
    clock.drawn(1000);
    expect(clock.due(1000)).toBe(false);
    expect(clock.due(1000 + SHADOW_MINUTES - 0.01)).toBe(false);
    expect(clock.due(1000 + SHADOW_MINUTES)).toBe(true);
    expect(clock.due(999)).toBe(true);
    clock.mark();
    expect(clock.due(1001)).toBe(true);
    clock.drawn(1001);
    expect(clock.due(1001)).toBe(false);
  });

  it('is drawn every few frames while a wall moves, and once more when it stops', () => {
    const clock = new ShadowClock();
    clock.drawn(1000);
    const drawn: number[] = [];
    const stops: number[] = [];
    for (let i = 0; i < 20; i++) {
      if (clock.walls(i >= 2 && i < 12)) stops.push(i);
      if (!clock.due(1000)) continue;
      drawn.push(i);
      clock.drawn(1000);
    }
    expect(drawn).toEqual([2, 2 + WALL_FRAMES, 2 + 2 * WALL_FRAMES, 12]);
    expect(stops).toEqual([12]);
  });

  it('comes in with no jump', () => {
    expect(shadowFade(0)).toBe(0);
    expect(shadowFade(SHADOW_FADE / 2)).toBeCloseTo(0.5);
    expect(shadowFade(SHADOW_FADE)).toBe(1);
    expect(shadowFade(9)).toBe(1);
  });

  it('gives the sun the size, the blur and the darkness of each quality, and a map that is still only at Vừa', () => {
    const sun = new DirectionalLight();
    const map = { autoUpdate: true };
    for (const quality of ['medium', 'high', 'medium'] as const) {
      const rig = SHADOWS[quality]!;
      applyShadowRig(rig, sun, map);
      expect(sun.shadow.mapSize.toArray()).toEqual([rig.size, rig.size]);
      expect(sun.shadow.radius).toBe(rig.radius);
      expect(sun.shadow.intensity).toBe(rig.intensity);
      expect(map.autoUpdate).toBe(quality === 'high');
    }
  });

  it('leaves out people, traffic and buildings for that one draw, then puts them back, also when it throws', () => {
    const scene = new Scene();
    const street = createStreet(scene, { quality: 'high' });
    const root = scene.getObjectByName('street')!;
    const casters = (): number => {
      let n = 0;
      // three draws no hidden one into the map.
      root.traverseVisible((o) => void (n += o.castShadow ? 1 : 0));
      return n;
    };
    const before = casters();
    // Trees and lamps stand still: they stay.
    withoutCasters(street.uncast, () => expect(casters()).toBe(2));
    expect(casters()).toBe(before);
    expect(before).toBeGreaterThan(2);
    expect(() => withoutCasters([new Group(), root], () => { throw new Error('lost'); })).toThrow('lost');
    expect(casters()).toBe(before);
    street.dispose();
  });
});
