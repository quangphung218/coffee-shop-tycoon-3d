import { Box3, type BufferAttribute, Color, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, type MeshLambertMaterial, Scene, ShaderChunk, ShaderLib, SkinnedMesh, Vector3, type Object3D } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createActors } from '../../src/render/actors';
import {
  ALL_ANIMS,
  ANIM_PERIOD,
  BLEND_SECONDS,
  SEATED_ANIMS,
  SIT_SECONDS,
  STAND_SECONDS,
  WAVE_SECONDS,
  addWave,
  blendSeconds,
  changePose,
  fitSeat,
  poseFor,
  restPose,
  type AnimName,
  type Pose,
} from '../../src/render/actors/animations';
import { ACCESSORIES, HAIR_STYLES, MOODS, createCharacter, type Character, type CharacterOptions } from '../../src/render/actors/rig';
import { shopModels } from '../../src/render/scene/models';
import { SHARED_MATERIAL } from '../../src/render/scene/parts';
import { CHAIR, TABLE } from '../../src/render/scene/shop';
import { createStreet } from '../../src/render/street';
import { CHAIR_OFFSET, CHAIR_SIZE } from '../../src/sim/nav/footprints';
import { createNewGame } from '../../src/sim/state';
import { UNIFORMS } from '../../src/sim/data/uniforms';
import { getUpgrade, upgradeTier } from '../../src/sim/data/upgrades';
import { PERSONA_IDS } from '../../src/sim/data/personas';
import type { Customer, GameState } from '../../src/sim/types';
import { modelsFile } from './models-file';

/** The private meshes these tests look at. */
interface Slots {
  cup: Mesh;
  tray: Mesh;
  rag: Mesh;
  jug: Mesh;
  accessory: Mesh;
  hat: Mesh;
  hair: Mesh;
  face: Mesh;
  eyes: Mesh;
}
const slots = (ch: Character): Slots => ch as unknown as Slots;

/** Everything a character can be dressed as. */
const OUTFITS: readonly CharacterOptions[] = [
  { role: 'customer', look: 0 },
  ...PERSONA_IDS.map((persona, look): CharacterOptions => ({ role: 'customer', look, persona })),
  ...UNIFORMS.map((u, look): CharacterOptions => ({ role: 'barista', look, uniform: u.id })),
  { role: 'player', look: 3 },
];

/** Triangles drawn for a character, hitbox aside, and the draw calls. */
function cost(ch: Character): { triangles: number; calls: number } {
  let triangles = 0;
  let calls = 0;
  ch.root.traverseVisible((o) => {
    if (!(o instanceof Mesh) || o === ch.hitbox) return;
    const n = o.geometry.index?.count ?? o.geometry.getAttribute('position').count;
    triangles += Math.min(n, o.geometry.drawRange.count) / 3;
    calls += 1;
  });
  return { triangles, calls };
}

function posed(ch: Character, pose: Pose, anim: AnimName = 'idle'): void {
  ch.showProps(anim, SEATED_ANIMS.has(anim) ? 1 : 0);
  ch.applyPose(pose);
  ch.root.updateMatrixWorld(true);
}

const v = new Vector3();
/** Calls `fn` with every vertex of the body as drawn, relative to the character's feet. */
function eachVertex(ch: Character, fn: (p: Vector3) => void): void {
  const pos = ch.skin.geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    ch.skin.applyBoneTransform(i, v);
    fn(v.applyMatrix4(ch.skin.matrixWorld));
  }
}

const fractions = (n: number): number[] => Array.from({ length: n }, (_, i) => i / n);
const hand = (ch: Character, side: 'L' | 'R'): Vector3 => ch[`fore${side}`].localToWorld(new Vector3(side === 'L' ? -0.009 : 0.009, -0.17, 0));

describe('triangles of one person', () => {
  /** The issue's limit for a person with hair, face and clothes (#264). */
  const LIMIT = 5000;
  /** The boxy body before this one drew this many triangles at every quality, in 16 draw calls or more. */
  const BEFORE = 3300;
  /** The average guest at low quality before they had faces and hair styles. */
  const BASE_LOW = { triangles: 1033.73, calls: 14 / 3 };

  it('stays within the limit with every hair style, outfit and full hands', () => {
    for (const o of OUTFITS) {
      const ch = createCharacter(o);
      for (const anim of ['walk', 'drink', 'carry_tray', 'brew', 'clean'] as const) {
        ch.showProps(anim);
        expect(cost(ch).triangles, `${o.role} ${o.persona ?? o.uniform ?? ''} ${anim}`).toBeLessThanOrEqual(LIMIT);
      }
    }
  });

  it('draws at low quality less than half of what it did before', () => {
    for (const o of OUTFITS) {
      const ch = createCharacter({ ...o, low: true });
      ch.showProps('carry_tray');
      expect(cost(ch).triangles).toBeLessThan(BEFORE / 2);
    }
  });

  it('draws at low quality no more than before the faces and the hair (#264)', () => {
    let [sum, calls, n] = [0, 0, 0];
    for (let look = 0; look < 10; look++) {
      for (const persona of [undefined, ...PERSONA_IDS]) {
        const ch = createCharacter({ role: 'customer', look, persona, low: true });
        ch.setMood(MOODS[look % MOODS.length]!);
        ch.showProps('queue');
        sum += cost(ch).triangles;
        calls += cost(ch).calls;
        n++;
      }
    }
    // Averages of the same crowd on main f916e1c, counted with this function.
    expect(sum / n).toBeLessThanOrEqual(BASE_LOW.triangles);
    expect(calls / n).toBeLessThanOrEqual(BASE_LOW.calls + 1e-9);
  });

  it('takes at most six draw calls, one of them the whole body', () => {
    for (const o of OUTFITS) {
      const ch = createCharacter(o);
      for (const anim of ALL_ANIMS) {
        ch.showProps(anim);
        expect(cost(ch).calls).toBeLessThanOrEqual(6);
      }
    }
  });

  it('keeps every head, with its hair, under the tags', () => {
    // The knit beanie is the only thing a guest wears on the head.
    for (const [look, persona] of [0, 1, 2, 3, 4, 5, 6, 7].flatMap((l) => [[l, undefined], [l, 'regular']] as const)) {
      const ch = createCharacter({ role: 'customer', look, persona });
      posed(ch, restPose());
      let top = 0;
      eachVertex(ch, (p) => (top = Math.max(top, p.y)));
      expect(top).toBeGreaterThan(1.25);
      const box = new Box3().setFromObject(slots(ch).hair, true);
      if (persona) box.expandByObject(slots(ch).accessory, true);
      expect(Math.max(top, box.max.y)).toBeLessThan(ch.labelAnchor.position.y - 0.08);
    }
  });
});

describe('feet on the floor', () => {
  it('stands on the soles in every standing pose: never under the floor, never off it', () => {
    for (const low of [false, true]) {
      const ch = createCharacter({ role: 'customer', look: low ? 3 : 4, low });
      for (const anim of ALL_ANIMS) {
        if (SEATED_ANIMS.has(anim)) continue;
        for (const f of fractions(16)) {
          posed(ch, poseFor(anim, f * ANIM_PERIOD[anim]), anim);
          let lowest = 1;
          eachVertex(ch, (p) => (lowest = Math.min(lowest, p.y)));
          expect(lowest, `${anim} at ${f}`).toBeGreaterThan(-0.02);
          expect(lowest, `${anim} at ${f}`).toBeLessThan(0.02);
        }
      }
    }
  });
});

describe('seated guests, chair and table', () => {
  // The furniture of scene/shop.ts in the guest's own frame: the table is
  // CHAIR_OFFSET ahead, the chair is round the origin with its back behind.
  const TABLE_Z = CHAIR_OFFSET;
  const TABLE_TOP: number = TABLE.top;
  const TABLES = ([1, 2, 3] as const).map((tier) => ({ tier, r: TABLE.edge[tier].r, low: TABLE.top - TABLE.edge[tier].h }));
  const SEAT = { half: CHAIR_SIZE / 2, bottom: CHAIR.seatBottom, top: CHAIR.seatTop };
  const CUSHION = CHAIR.cushion;
  const MARBLE = TABLE.marble;
  const BACK_Z = CHAIR.backFront;
  const BACK_TOP = CHAIR.backTop;

  /** How deep the body is in the table top at its worst point. */
  function inTable(ch: Character, table = TABLES[0]!, top = TABLE_TOP): number {
    let worst = 0;
    eachVertex(ch, (p) => {
      const edge = table.r - Math.hypot(p.x, p.z - TABLE_Z);
      worst = Math.max(worst, Math.min(edge, top - p.y, p.y - table.low));
    });
    return worst;
  }

  it('sits on the seat of every tier, clear of the backrest and of the table top, wood, cloth, stone or marble', () => {
    for (const low of [false, true]) {
      const ch = createCharacter({ role: 'customer', look: 0, low });
      const cup = slots(ch).cup;
      for (const table of TABLES) {
        const cushion = table.tier >= 2 ? CUSHION : 0;
        for (const marble of [0, MARBLE]) {
          const top = TABLE_TOP + marble;
          for (const anim of ['sit', 'drink'] as const) {
            for (const f of fractions(20)) {
              posed(ch, fitSeat(poseFor(anim, f * ANIM_PERIOD[anim]), cushion, marble), anim);
              let lowest = 1;
              let back = 1;
              let feet = 1;
              eachVertex(ch, (p) => {
                if (Math.abs(p.x) < SEAT.half && Math.abs(p.z) < SEAT.half - 0.05 && p.y > 0.35) lowest = Math.min(lowest, p.y);
                if (p.y < BACK_TOP) back = Math.min(back, p.z);
                feet = Math.min(feet, p.y);
              });
              const hands = Math.min(hand(ch, 'L').y, hand(ch, 'R').y);
              const where = `${anim} at ${f.toFixed(2)}, tier ${table.tier}, marble ${marble}${low ? ' (low)' : ''}`;
              // Touches the seat and is not through it: 4 cm of the body's roundness may sink in.
              expect(lowest, where).toBeLessThanOrEqual(SEAT.top + cushion);
              expect(lowest, where).toBeGreaterThan(SEAT.top + cushion - 0.065);
              expect(lowest, where).toBeGreaterThan(SEAT.bottom);
              expect(back, where).toBeGreaterThan(BACK_Z);
              // The chair is higher than the shins are long: the feet hang, but no more on a cushion.
              expect(feet, where).toBeLessThan(0.21);
              expect(inTable(ch, table, top), where).toBeLessThan(0.02);
              // The lower hand lies on the top, not in the air over it.
              expect(hands - top, where).toBeGreaterThan(0.03);
              expect(hands - top, where).toBeLessThan(0.09);
              if (cup.visible) {
                const bottom = cup.localToWorld(new Vector3(0, -0.055, 0)).y;
                expect(bottom, where).toBeGreaterThan(top - 0.002);
              }
            }
          }
        }
      }
    }
  });

  it('touches the seat of the Blender chair at every tier, not through it, and keeps off its back (#266)', () => {
    const models = shopModels(modelsFile());
    for (const tier of [1, 2, 3] as const) {
      const cushion = tier >= 2 ? CUSHION : 0;
      const chair = new Mesh(models.chair(tier), new MeshBasicMaterial({ side: DoubleSide }));
      const ray = new Raycaster();
      /** Height of the seat under (x, z), on a grid of 1 cm. */
      const seen = new Map<string, number>();
      const seatAt = (x: number, z: number): number => {
        const key = `${Math.round(x * 100)},${Math.round(z * 100)}`;
        let y = seen.get(key);
        if (y === undefined) {
          ray.set(new Vector3(Math.round(x * 100) / 100, 0.58, Math.round(z * 100) / 100), new Vector3(0, -1, 0));
          seen.set(key, (y = ray.intersectObject(chair)[0]?.point.y ?? -1));
        }
        return y;
      };
      for (const [look, persona] of [[0, undefined], [1, 'student']] as const) {
        const ch = createCharacter({ role: 'customer', look, persona });
        for (const anim of ['sit', 'drink'] as const) {
          for (const f of fractions(8)) {
            posed(ch, fitSeat(poseFor(anim, f * ANIM_PERIOD[anim]), cushion, 0), anim);
            let deepest = -1;
            let back = 1;
            eachVertex(ch, (p) => {
              if (Math.abs(p.x) < 0.17 && Math.abs(p.z) < 0.15 && p.y > 0.35) deepest = Math.max(deepest, seatAt(p.x, p.z) - p.y);
              if (p.y > 0.55 && p.y < BACK_TOP) back = Math.min(back, p.z);
            });
            const where = `${anim} at ${f.toFixed(2)}, tier ${tier}, ${persona ?? 'plain'}`;
            expect(deepest, where).toBeGreaterThan(0);
            expect(deepest, where).toBeLessThan(0.06);
            // The front of the back is at CHAIR.backFront or behind it (models.test.ts); a backpack would reach through.
            expect(back, where).toBeGreaterThan(BACK_Z);
          }
        }
      }
    }
  });

  it('brings the hands over the edge of the table while sitting down and getting up', () => {
    const ch = createCharacter({ role: 'customer', look: 0 });
    const out = restPose();
    for (const f of fractions(8)) {
      const walk = poseFor('walk', f * ANIM_PERIOD.walk);
      for (const u of fractions(20)) {
        posed(ch, changePose(walk, poseFor('sit', f), u, out));
        // A fist swinging forward in the walk may graze the edge at the standing end; not on the chair.
        expect(inTable(ch), `down ${f} ${u}`).toBeLessThan(u < 0.25 ? 0.045 : 0.025);
        posed(ch, changePose(poseFor('drink', f * ANIM_PERIOD.drink), walk, u, out));
        expect(inTable(ch), `up ${f} ${u}`).toBeLessThan(u > 0.75 ? 0.045 : 0.025);
      }
    }
  });

  it('never has the backpack in the open back of the chair, on the way down and up too (#266)', () => {
    const ch = createCharacter({ role: 'customer', look: 1, persona: 'student' });
    const pack = slots(ch).accessory;
    const back = new Box3(new Vector3(-0.22, SEAT.top, -0.27), new Vector3(0.22, BACK_TOP, BACK_Z));
    const out = restPose();
    let shown = 0;
    for (const [from, to] of [['walk', 'sit'], ['idle', 'drink'], ['sit', 'walk'], ['drink', 'idle']] as const) {
      for (const u of fractions(20)) {
        const pose = changePose(poseFor(from, 0.3), poseFor(to, 0.1), u, out);
        // Fully up, the guest walks in or away.
        if (pose.sit === 0) continue;
        shown++;
        ch.showProps(to, pose.sit);
        ch.applyPose(pose);
        ch.root.updateMatrixWorld(true);
        expect(pack.visible && new Box3().setFromObject(pack).intersectsBox(back), `${from} to ${to} at ${u}`).toBe(false);
      }
    }
    expect(shown).toBeGreaterThan(60);
    ch.showProps('walk', 0);
    expect(pack.visible).toBe(true);
  });

  it('puts the bags down on a chair, and picks them up again', () => {
    for (const persona of ['office', 'student', 'family'] as const) {
      const ch = createCharacter({ role: 'customer', look: 1, persona });
      const acc = slots(ch).accessory;
      ch.showProps('walk');
      expect(acc.visible).toBe(true);
      ch.showProps('drink', 1);
      expect(acc.visible).toBe(false);
      ch.showProps('walk');
      expect(acc.visible).toBe(true);
    }
    // What is worn stays on.
    for (const persona of ['regular', 'connoisseur'] as const) {
      const ch = createCharacter({ role: 'customer', look: 1, persona });
      ch.showProps('drink', 1);
      expect(slots(ch).accessory.visible).toBe(true);
    }
  });
});

describe('things in the hands', () => {
  /** How far `o` leans off upright, in radians. */
  const tilt = (o: Object3D): number => new Vector3(0, 1, 0).transformDirection(o.matrixWorld).angleTo(new Vector3(0, 1, 0));

  it('keeps cup, tray, cloth and bags level in every pose that shows them', () => {
    for (const o of OUTFITS) {
      const ch = createCharacter(o);
      const s = slots(ch);
      // A guest a little taller than wide skews what is tipped by a degree; the team is one size.
      const digits = o.role === 'customer' ? 1 : 5;
      for (const anim of ALL_ANIMS) {
        for (const f of fractions(12)) {
          const pose = poseFor(anim, f * ANIM_PERIOD[anim]);
          posed(ch, pose, anim);
          const where = `${anim} at ${f}`;
          if (s.cup.visible) expect(tilt(s.cup), where).toBeCloseTo(pose.tip, digits);
          if (s.jug.visible) expect(tilt(s.jug), where).toBeCloseTo(pose.pour, digits);
          if (s.tray.visible) expect(tilt(s.tray), where).toBeCloseTo(0, digits);
          if (s.rag.visible) expect(tilt(s.rag), where).toBeCloseTo(0, digits);
          const spot = o.persona && ACCESSORIES[o.persona].spot;
          if (spot?.startsWith('hand') && s.accessory.visible) expect(tilt(s.accessory), where).toBeCloseTo(0, digits);
        }
      }
    }
  });

  it('holds the tray by its rim and wipes on the table top', () => {
    const ch = createCharacter({ role: 'server', look: 0 });
    for (const anim of ['carry_tray', 'serve'] as const) {
      for (const f of fractions(12)) {
        posed(ch, poseFor(anim, f * ANIM_PERIOD[anim]), anim);
        const tray = slots(ch).tray.getWorldPosition(new Vector3());
        for (const side of ['L', 'R'] as const) {
          const h = hand(ch, side);
          expect(Math.hypot(h.x - tray.x, h.z - tray.z), `${anim} ${side} ${f}`).toBeLessThan(0.21);
          expect(tray.y - h.y, `${anim} ${side} ${f}`).toBeGreaterThan(0.02);
          expect(tray.y - h.y, `${anim} ${side} ${f}`).toBeLessThan(0.09);
        }
      }
    }
    for (const f of fractions(12)) {
      posed(ch, poseFor('clean', f * ANIM_PERIOD.clean), 'clean');
      const cloth = slots(ch).rag.getWorldPosition(new Vector3());
      expect(cloth.y).toBeGreaterThan(0.78);
      expect(cloth.y).toBeLessThan(0.83);
    }
  });

  it('brings the rim of the cup to the mouth for the sip and rests it over the table after', () => {
    const ch = createCharacter({ role: 'customer', look: 0 });
    const cup = slots(ch).cup;
    posed(ch, poseFor('drink', 0.28 * ANIM_PERIOD.drink), 'drink');
    const rim = cup.localToWorld(new Vector3(0, 0.055, -0.05));
    const mouth = ch.head.localToWorld(new Vector3(0, 0.098, 0.185));
    expect(rim.distanceTo(mouth)).toBeLessThan(0.025);
    expect(poseFor('drink', 0.28 * ANIM_PERIOD.drink).elbowR).toBeGreaterThan(0.6);
    posed(ch, poseFor('drink', 0.95 * ANIM_PERIOD.drink), 'drink');
    const bottom = cup.localToWorld(new Vector3(0, -0.055, 0));
    expect(bottom.y).toBeGreaterThan(0.78);
    expect(bottom.y).toBeLessThan(0.86);
  });
});

describe('detail and dress', () => {
  it('swaps the detail in place, with the colours, the hat and the mood kept', () => {
    for (const o of OUTFITS) {
      const ch = createCharacter(o);
      ch.setMood('angry');
      const colors = (['shirt', 'pants', 'skin', 'face', 'apron'] as const).map((s) => ch.colorOf(s));
      const full = cost(ch).triangles;
      const visible = [slots(ch).hat.visible, slots(ch).hair.visible, slots(ch).accessory.visible];
      ch.setDetail(true);
      expect(cost(ch).triangles).toBeLessThan(full);
      expect((['shirt', 'pants', 'skin', 'face', 'apron'] as const).map((s) => ch.colorOf(s))).toEqual(colors);
      // The hair under a hat is only there at full detail: low has no mesh more than before #264.
      const covered = visible[0] || o.persona === 'regular';
      expect([slots(ch).hat.visible, slots(ch).hair.visible, slots(ch).accessory.visible]).toEqual([visible[0], !covered, visible[2]]);
      // Dressed again while low, then back to full: the full body wears the new clothes.
      ch.setLook({ role: 'customer', look: 5 });
      ch.setDetail(false);
      const color = ch.skin.geometry.getAttribute('color');
      const fresh = createCharacter({ role: 'customer', look: 5 }).skin.geometry.getAttribute('color');
      expect([...color.array]).toEqual([...fresh.array]);
    }
  });

  it('at low draws what someone made at low draws: body, face, eyes, hair and hat; and so for full', () => {
    const parts = (ch: Character): unknown[] => [ch.skin.geometry.index?.count, ...(['face', 'eyes', 'hair', 'hat', 'accessory'] as const).map((s) => (slots(ch)[s].visible ? slots(ch)[s].geometry : null))];
    for (const o of OUTFITS) {
      for (const low of [true, false]) {
        const [ch, made] = [createCharacter({ ...o, low: !low }), createCharacter({ ...o, low })];
        ch.setDetail(low);
        expect(parts(ch)).toEqual(parts(made));
        expect(cost(ch)).toEqual(cost(made));
      }
    }
  });

  it('casts one shadow: that of the body; the head covers those of the face, the eyes and the hair', () => {
    for (const o of OUTFITS) {
      const ch = createCharacter(o);
      expect(ch.skin.castShadow).toBe(true);
      expect([slots(ch).hair.castShadow, slots(ch).face.castShadow, slots(ch).eyes.castShadow]).toEqual([false, false, false]);
    }
  });

  it('flushes the face, and only the face, of an angry guest', () => {
    const ch = createCharacter({ role: 'customer', look: 0 });
    const colors = (): string => String(ch.skin.geometry.getAttribute('color').array);
    const calm = colors();
    ch.setMood('angry');
    expect(ch.colorOf('face')).not.toBe(ch.colorOf('skin'));
    expect(colors()).not.toBe(calm);
    ch.setMood('neutral');
    expect(ch.colorOf('face')).toBe(ch.colorOf('skin'));
    expect(colors()).toBe(calm);
  });

  it('gives each mood its own face at both details', () => {
    for (const low of [false, true]) {
      const ch = createCharacter({ role: 'customer', look: 0, low });
      const faces = new Set(MOODS.map((m) => (ch.setMood(m), slots(ch).face.geometry.uuid)));
      expect(faces.size).toBe(MOODS.length);
    }
  });

  it('smiles when happy: the corners of the mouth over its middle, and under it when angry or sad', () => {
    for (const low of [false, true]) {
      const ch = createCharacter({ role: 'customer', look: 0, low });
      /** Height of the left corner, the middle and the right corner of the mouth, mean of its ink there. */
      const mouth = (mood: (typeof MOODS)[number]): [number, number, number] => {
        ch.setMood(mood);
        const { position: p, color: c } = slots(ch).face.geometry.attributes as Record<string, BufferAttribute>;
        const ink: { x: number; y: number }[] = [];
        for (let i = 0; i < p!.count; i++) {
          const red = c!.getX(i) > 0.5;
          if (!red && p!.getY(i) < 0.17) ink.push({ x: p!.getX(i), y: p!.getY(i) });
        }
        const half = Math.max(...ink.map((v) => v.x));
        const mean = (of: { y: number }[]): number => of.reduce((n, v) => n + v.y, 0) / of.length;
        return [mean(ink.filter((v) => v.x < -0.7 * half)), mean(ink.filter((v) => Math.abs(v.x) < 0.3 * half)), mean(ink.filter((v) => v.x > 0.7 * half))];
      };
      const lift = (mood: (typeof MOODS)[number]): number[] => {
        const [l, m, r] = mouth(mood);
        return [l - m, r - m];
      };
      for (const d of lift('happy')) expect(d, `happy ${low}`).toBeGreaterThan(0.01);
      for (const mood of ['angry', 'sad'] as const) for (const d of lift(mood)) expect(d, `${mood} ${low}`).toBeLessThan(-0.006);
      // A calm guest smiles a little, less than a happy one; an impatient one has the mouth askew.
      for (const [i, d] of lift('neutral').entries()) {
        expect(d).toBeGreaterThan(0);
        expect(d).toBeLessThan(lift('happy')[i]!);
      }
      const [l, , r] = mouth('impatient');
      expect(Math.abs(l - r)).toBeGreaterThan(0.004);
    }
  });
});

describe('face, hair and size', () => {
  const LOOKS = [0, 1, 2, 3, 4, 5, 6, 7];

  it('has five hair styles among the guests, all of them in the warm-up frame', () => {
    const styles = new Set(LOOKS.map((look) => slots(createCharacter({ role: 'customer', look })).hair.geometry));
    expect(styles.size).toBe(HAIR_STYLES);
    expect(HAIR_STYLES).toBe(5);
    const scene = new Scene();
    const actors = createActors(scene);
    actors.prebuild();
    const drawn = new Set<unknown>();
    actors.drawWarm(() => scene.traverseVisible((o) => o instanceof Mesh && drawn.add(o.geometry)));
    // A style that first uploads when its guest walks in would cost a frame then.
    for (const g of styles) expect(drawn).toContain(g);
    actors.dispose();
  });

  it('draws a light point in each eye, cheeks and ink, with the vertex colours of the shared material', () => {
    const colors = (m: Mesh): Set<string> => {
      const c = m.geometry.getAttribute('color');
      return new Set(Array.from({ length: c.count }, (_, i) => new Color(c.getX(i), c.getY(i), c.getZ(i)).getHexString()));
    };
    for (const low of [false, true]) {
      const ch = createCharacter({ role: 'customer', look: 0, low });
      const { eyes, face } = slots(ch);
      expect(colors(eyes)).toEqual(new Set(['2f2018', 'ffffff']));
      for (const mood of MOODS) {
        ch.setMood(mood);
        expect(colors(face), mood).toEqual(new Set(['2f2018', 'f2917c']));
      }
      // One material and program with the things in the hands: no draw call and no shader of its own.
      expect(eyes.material).toBe(SHARED_MATERIAL);
      expect(face.material).toBe(SHARED_MATERIAL);
      // A blink closes the eyes where they are.
      ch.setBlink(0.1);
      expect(eyes.scale.y).toBe(0.1);
    }
  });

  it('adds a warm rim to skin, clothes and hair, all with one function so they share a program', () => {
    const ch = createCharacter({ role: 'customer', look: 0 });
    const skin = ch.skin.material as MeshLambertMaterial;
    const hair = slots(ch).hair.material as MeshLambertMaterial;
    expect(hair.onBeforeCompile).toBe(skin.onBeforeCompile);
    const shader = { fragmentShader: ShaderLib.lambert.fragmentShader };
    skin.onBeforeCompile(shader as never, null as never);
    expect(shader.fragmentShader).toContain('outgoingLight += diffuseColor.rgb * vec3( 1.0, 0.86, 0.66 )');
    // The names it reads are still in this version of three.
    expect(ShaderChunk.lights_fragment_begin).toContain('vec3 geometryNormal');
    expect(ShaderChunk.lights_fragment_begin).toContain('vec3 geometryViewDir');
  });

  it('makes guests differ in height and width while they stand, not on a chair, and keeps the team one size', () => {
    const size = (o: CharacterOptions, anim: AnimName): Vector3 => {
      const ch = createCharacter(o);
      posed(ch, poseFor(anim, 0), anim);
      return ch.hips.scale.clone();
    };
    const guests = LOOKS.map((look) => size({ role: 'customer', look }, 'walk'));
    for (const g of guests) {
      expect(g.y).toBeGreaterThanOrEqual(0.94);
      expect(g.y).toBeLessThanOrEqual(1.06);
      expect(g.x).toBeGreaterThanOrEqual(0.97);
      expect(g.x).toBeLessThanOrEqual(1.05);
      expect(g.z).toBe(g.x);
    }
    expect(Math.max(...guests.map((g) => g.y)) - Math.min(...guests.map((g) => g.y))).toBeGreaterThan(0.08);
    expect(Math.max(...guests.map((g) => g.x)) - Math.min(...guests.map((g) => g.x))).toBeGreaterThan(0.05);
    for (const look of LOOKS) {
      expect(size({ role: 'customer', look }, 'drink').toArray()).toEqual([1, 1, 1]);
      expect(size({ role: 'barista', look }, 'walk').toArray()).toEqual([1, 1, 1]);
    }
  });
});

describe('waving', () => {
  it('raises one arm to the side and swings the forearm, then gives the pose back', () => {
    for (const left of [false, true]) {
      const swings: number[] = [];
      for (let t = 0.3; t < WAVE_SECONDS - 0.3; t += 0.05) {
        const p = addWave(poseFor('walk', 0.1), t, left);
        expect(left ? p.armLZ : p.armRZ).toBeGreaterThan(2);
        expect(left ? p.armRZ : p.armLZ).toBe(poseFor('walk', 0.1).armRZ);
        swings.push(left ? p.foreLZ : p.foreRZ);
      }
      expect(Math.max(...swings)).toBeGreaterThan(0.35);
      expect(Math.min(...swings)).toBeLessThan(-0.35);
      for (const t of [-1, 0, WAVE_SECONDS, Infinity, -Infinity, Number.NaN]) expect(addWave(poseFor('walk', 0.1), t, left)).toEqual(poseFor('walk', 0.1));
    }
  });
});

describe('people in the shop', () => {
  let ms = 1_000_000;
  afterEach(() => vi.restoreAllMocks());

  function open(options: { reducedMotion?: boolean; quality?: 'low' | 'medium' } = {}) {
    vi.spyOn(performance, 'now').mockImplementation(() => ms);
    const scene = new Scene();
    const state: GameState = createNewGame('Test', 'normal', 42);
    state.phase = 'opening';
    const actors = createActors(scene, { quality: options.quality ?? 'medium', reducedMotion: options.reducedMotion ?? false });
    /** Runs `seconds` at 60 fps; the game clock moves `minutesPerSecond`. */
    const run = (seconds: number, minutesPerSecond = 0, each: () => void = () => {}): void => {
      for (let i = 0; i < Math.round(seconds * 60); i++) {
        ms += 1000 / 60;
        state.minute += minutesPerSecond / 60;
        actors.update(state, 0);
        state.events.length = 0;
        each();
      }
    };
    const add = (over: Partial<Customer>): Customer => {
      const c: Customer = { id: state.nextId++, state: 'queueing', pos: { x: 0, z: 2 }, target: { x: 0, z: 2 }, patience: 40, maxPatience: 40, order: 'latte', tableId: null, timer: 0, look: 2, ...over };
      state.customers.push(c);
      return c;
    };
    const seatAt = (c: Customer): void => {
      const table = state.tables[0]!;
      c.tableId = table.id;
      c.state = 'drinking';
      c.target = { x: table.pos.x - 0.5, z: table.pos.z };
      c.pos = { ...c.target };
      table.occupants.push(c.id);
    };
    const bodies = (): SkinnedMesh[] => {
      const out: SkinnedMesh[] = [];
      scene.getObjectByName('actors')!.traverseVisible((o) => {
        if (o instanceof SkinnedMesh) out.push(o);
      });
      return out;
    };
    return { scene, state, actors, run, add, seatAt, bodies };
  }
  /** Bone `i` of the body nearest to the customer. */
  const hipsOf = (b: SkinnedMesh) => b.skeleton.bones[0]!;
  const bone = (b: SkinnedMesh, i: number) => b.skeleton.bones[i]!;
  const LEG_L = 7;
  const ARM_L = 3;
  const ARM_R = 5;

  it('takes the seconds of the issue to sit down and to stand up', () => {
    expect(SIT_SECONDS).toBe(0.7);
    expect(STAND_SECONDS).toBe(0.45);
    expect(blendSeconds(0, 'sit')).toBe(SIT_SECONDS);
    expect(blendSeconds(1, 'walk')).toBe(STAND_SECONDS);
    expect(blendSeconds(1, 'drink')).toBe(BLEND_SECONDS);
    expect(blendSeconds(0, 'queue')).toBe(BLEND_SECONDS);
    // Half way down when the drink comes, or half way up: the rest of the way, not a snap.
    expect(blendSeconds(0.5, 'drink')).toBeCloseTo(0.35, 9);
    expect(blendSeconds(0.5, 'sit')).toBeCloseTo(0.35, 9);
    expect(blendSeconds(0.8, 'walk')).toBeCloseTo(0.36, 9);
  });

  it('a student has no backpack on for as long as they sit at all, on the way down and up too (#266)', () => {
    const s = open();
    const c = s.add({ persona: 'student', pos: { x: 0, z: 2 }, target: { x: 0, z: 2 } });
    s.run(0.5);
    const shape = slots(createCharacter({ role: 'customer', look: 1, persona: 'student' })).accessory.geometry;
    const packs: Mesh[] = [];
    s.scene.traverseVisible((o) => void (o instanceof Mesh && o.geometry === shape && packs.push(o)));
    expect(packs).toHaveLength(1);
    const pack = packs[0]!;
    const seen = { up: 0, part: 0, down: 0 };
    const check = (): void => {
      let sit = -1;
      s.actors.eachPerson((_x, _z, _h, k) => void (sit = Math.max(sit, k)));
      seen[sit === 0 ? 'up' : sit < 1 ? 'part' : 'down']++;
      if (sit > 0) expect(pack.visible, `at ${sit}`).toBe(false);
    };
    expect(pack.visible).toBe(true);
    s.seatAt(c);
    s.run(12, 2, check);
    c.state = 'leaving';
    s.run(3, 2, check);
    expect(seen.part).toBeGreaterThan(40);
    expect(seen.down).toBeGreaterThan(30);
    expect(pack.visible).toBe(true);
  });

  it('snaps onto the chair after a clock jump, stands up before walking off, and never jumps in between', () => {
    const s = open();
    const c = s.add({});
    s.seatAt(c);
    s.run(0.1);
    const body = s.bodies()[0]!;
    // Seated at once on the first frame, not acted out.
    expect(bone(body, LEG_L).rotation.x).toBeLessThan(-1.2);
    const at = s.actors.inspect(`c${c.id}`)!.pos;
    /** How far the guest sits, as the contact shadows read it (#264). */
    const sit = (): number => {
      let out = -1;
      s.actors.eachPerson((x, z, _heading, k) => {
        if (Math.hypot(x - at.x, z - at.z) < 1e-6) out = k;
      });
      return out;
    };
    expect(sit()).toBe(1);
    c.state = 'leaving';
    let last = bone(body, LEG_L).rotation.x;
    let biggest = 0;
    s.run(0.2, 2, () => {
      biggest = Math.max(biggest, Math.abs(bone(body, LEG_L).rotation.x - last));
      last = bone(body, LEG_L).rotation.x;
    });
    // Still getting up: on the chair.
    expect(s.actors.inspect(`c${c.id}`)!.pos).toEqual(at);
    expect(sit()).toBeGreaterThan(0);
    expect(sit()).toBeLessThan(1);
    s.run(0.5, 2, () => {
      biggest = Math.max(biggest, Math.abs(bone(body, LEG_L).rotation.x - last));
      last = bone(body, LEG_L).rotation.x;
    });
    expect(s.actors.inspect(`c${c.id}`)!.pos).not.toEqual(at);
    expect(biggest).toBeLessThan(0.25);
    s.actors.dispose();
  });

  it('sits down over 0.7 s when the guest reaches the chair', () => {
    const s = open();
    s.run(0.1);
    const c = s.add({ state: 'entering' });
    s.run(0.1);
    s.seatAt(c);
    c.state = 'waiting';
    let start = -1;
    let end = -1;
    const key = `c${c.id}`;
    s.run(12, 2, () => {
      const body = s.bodies().find((b) => Math.hypot(b.matrixWorld.elements[12]! - s.actors.inspect(key)!.pos.x, 0) < 10)!;
      const info = s.actors.inspect(key)!;
      if (info.anim === 'sit' && start < 0) start = ms;
      if (start > 0 && end < 0) {
        const seated = s.bodies().some((b) => bone(b, LEG_L).rotation.x < -1.35);
        if (seated && hipsOf(body)) end = ms;
      }
    });
    expect(start).toBeGreaterThan(0);
    // The legs fold in the first two thirds; the body settles by 0.7 s.
    expect((end - start) / 1000).toBeGreaterThan(0.25);
    expect((end - start) / 1000).toBeLessThan(SIT_SECONDS);
    s.actors.dispose();
  });

  it.each([0.1, 0.35, 0.6])('keeps sitting down smoothly when the drink comes %s s into it', (after) => {
    const s = open();
    const c = s.add({ state: 'entering' });
    s.seatAt(c);
    c.state = 'waiting';
    c.pos = { x: c.pos.x, z: c.pos.z + 2 };
    s.run(0.05);
    const leg = (): number => Math.min(...s.bodies().map((b) => bone(b, LEG_L).rotation.x));
    const hips = (): number => Math.min(...s.bodies().map((b) => hipsOf(b).position.y));
    const key = `c${c.id}`;
    for (let i = 0; i < 1200 && s.actors.inspect(key)!.anim !== 'sit'; i++) s.run(1 / 60, 2);
    expect(s.actors.inspect(key)!.anim).toBe('sit');
    s.run(after, 0);
    c.state = 'drinking';
    let last = [leg(), hips()];
    let turn = 0;
    let drop = 0;
    s.run(1, 0, () => {
      turn = Math.max(turn, Math.abs(leg() - last[0]!));
      drop = Math.max(drop, Math.abs(hips() - last[1]!));
      last = [leg(), hips()];
    });
    expect(s.actors.inspect(key)!.anim).toBe('drink');
    expect(turn).toBeLessThan(0.12);
    expect(drop).toBeLessThan(0.02);
    s.actors.dispose();
  });

  it.each([1, 4])('is off the chair before leaving it at speed %s×', (speed) => {
    const s = open();
    const c = s.add({});
    s.seatAt(c);
    s.run(0.1);
    const at = s.actors.inspect(`c${c.id}`)!.pos;
    const root = s.bodies().find((b) => Math.abs(bone(b, LEG_L).rotation.x) > 1)!;
    c.state = 'leaving';
    let left = false;
    s.run(1.5, 2 * speed, () => {
      const pos = s.actors.inspect(`c${c.id}`)?.pos;
      if (!pos || left || (pos.x === at.x && pos.z === at.z)) return;
      left = true;
      // Up on straight enough legs: the thighs are no longer level.
      expect(bone(root, LEG_L).rotation.x).toBeGreaterThan(-1);
    });
    expect(left).toBe(true);
    s.actors.dispose();
  });

  it('holds every joint still while the game is paused, and goes on from there', () => {
    const s = open();
    s.add({});
    const c = s.add({ pos: { x: 1, z: 2 } });
    s.seatAt(c);
    s.run(1.6);
    const joints = (): number[] => s.bodies().flatMap((b) => b.skeleton.bones.flatMap((x) => [x.rotation.x, x.rotation.y, x.rotation.z, x.position.y, x.scale.x]));
    s.state.paused = true;
    s.run(1 / 60);
    const held = joints();
    s.run(3);
    expect(joints()).toEqual(held);
    s.state.paused = false;
    s.run(1 / 60);
    const next = joints();
    expect(next).not.toEqual(held);
    next.forEach((v, i) => expect(Math.abs(v - held[i]!)).toBeLessThan(0.1));
    s.actors.dispose();
  });

  it('raises the seated guests with the chairs of a better tier', () => {
    const MAX = getUpgrade('tables').maxLevel;
    const height = (tables: number): number => {
      const s = open();
      s.state.upgrades.tables = tables;
      const c = s.add({});
      s.seatAt(c);
      s.run(0.1);
      const y = hipsOf(s.bodies().find((b) => bone(b, LEG_L).rotation.x < -1)!).position.y;
      s.actors.dispose();
      return y;
    };
    expect(upgradeTier('tables', 1)).toBe(1);
    expect(upgradeTier('tables', MAX)).toBe(3);
    expect(height(MAX) - height(1)).toBeCloseTo(0.05, 6);
  });

  /** The highest an arm goes out to the side over `seconds`. */
  function highestArm(s: ReturnType<typeof open>, seconds: number, minutesPerSecond = 0): number {
    let top = 0;
    s.run(seconds, minutesPerSecond, () => {
      for (const b of s.bodies()) top = Math.max(top, bone(b, ARM_R).rotation.z, -bone(b, ARM_L).rotation.z);
    });
    return top;
  }

  it('waves after the heart of a served drink, and when leaving, but not with reduced motion and not when angry', () => {
    for (const reducedMotion of [false, true]) {
      const s = open({ reducedMotion });
      const c = s.add({});
      s.seatAt(c);
      s.run(0.1);
      s.state.events.push({ type: 'served', customerId: c.id, itemId: 'latte' } as never);
      const during = highestArm(s, 1.1);
      const after = highestArm(s, 1.5);
      expect(during).toBeLessThan(1);
      if (reducedMotion) expect(after).toBeLessThan(1);
      else expect(after).toBeGreaterThan(2);
      s.run(4);
      c.state = 'leaving';
      const bye = highestArm(s, 2, 0.5);
      if (reducedMotion) expect(bye).toBeLessThan(1);
      else expect(bye).toBeGreaterThan(2);
      s.actors.dispose();
    }
    const s = open();
    const c = s.add({});
    s.run(0.1);
    c.state = 'angry_leave';
    expect(highestArm(s, 2, 0.5)).toBeLessThan(1);
    s.actors.dispose();
  });

  it('holds a wave still while the game is paused and finishes it after', () => {
    const s = open();
    const c = s.add({});
    s.seatAt(c);
    s.run(0.1);
    s.state.events.push({ type: 'served', customerId: c.id, itemId: 'latte' } as never);
    s.run(1.7);
    s.state.paused = true;
    s.run(0.1);
    const arm = (): number => Math.max(...s.bodies().map((b) => -bone(b, ARM_L).rotation.z));
    const held = arm();
    expect(held).toBeGreaterThan(2);
    s.run(3);
    expect(arm()).toBeCloseTo(held, 1);
    s.state.paused = false;
    s.run(2);
    expect(arm()).toBeLessThan(1);
    s.actors.dispose();
  });

  it('puts the bag of a seated guest away in the shop, and back in the hand on leaving', () => {
    const s = open();
    const c = s.add({ persona: 'office' });
    s.run(0.1);
    /** Things in the right hand of anyone on screen. */
    const held = (): number => s.bodies().reduce((n, b) => n + bone(b, 6).children.filter((o) => o instanceof Mesh && o.visible).length, 0);
    expect(held()).toBe(1);
    s.seatAt(c);
    c.state = 'waiting';
    s.run(8, 2);
    expect(s.actors.inspect(`c${c.id}`)!.anim).toBe('sit');
    expect(held()).toBe(0);
    c.state = 'leaving';
    s.run(0.6, 0.5);
    expect(held()).toBe(1);
    s.actors.dispose();
  });

  it('finishes a wave when the guest leaves in the middle of it', () => {
    const s = open();
    const c = s.add({});
    s.seatAt(c);
    s.run(0.1);
    s.state.events.push({ type: 'served', customerId: c.id, itemId: 'latte' } as never);
    s.run(1.9);
    const arm = (): number => Math.max(...s.bodies().map((b) => Math.max(-bone(b, ARM_L).rotation.z, bone(b, ARM_R).rotation.z)));
    expect(arm()).toBeGreaterThan(2);
    c.state = 'leaving';
    s.run(0.2, 0.5);
    expect(arm()).toBeGreaterThan(2);
    s.actors.dispose();
  });

  it('keeps the arm of a wave when the cup is put down in the middle of it', () => {
    const s = open();
    const c = s.add({});
    s.seatAt(c);
    s.run(0.1);
    s.state.events.push({ type: 'served', customerId: c.id, itemId: 'latte' } as never);
    c.state = 'drinking';
    s.run(1.9);
    const left = (): number => Math.max(...s.bodies().map((b) => -bone(b, ARM_L).rotation.z));
    const right = (): number => Math.max(...s.bodies().map((b) => bone(b, ARM_R).rotation.z));
    expect(left()).toBeGreaterThan(2);
    c.state = 'paying';
    s.run(0.2, 0.5, () => expect(right()).toBeLessThan(1));
    expect(left()).toBeGreaterThan(2);
    s.actors.dispose();
  });

  it('waves with the hand that holds nothing', () => {
    const cases = [
      { persona: undefined, arm: ARM_R },
      { persona: 'office', arm: ARM_L },
      { persona: 'family', arm: ARM_R },
      { persona: 'student', arm: ARM_R },
    ] as const;
    for (const { persona, arm } of cases) {
      const s = open();
      const c = s.add({ ...(persona ? { persona } : {}) });
      s.run(0.1);
      c.state = 'leaving';
      let raised = 0;
      let other = 0;
      s.run(2.4, 0.5, () => {
        for (const b of s.bodies()) {
          const up = [-bone(b, ARM_L).rotation.z, bone(b, ARM_R).rotation.z];
          raised = Math.max(raised, up[arm === ARM_L ? 0 : 1]!);
          other = Math.max(other, up[arm === ARM_L ? 1 : 0]!);
        }
      });
      expect(raised, persona).toBeGreaterThan(2);
      expect(other, persona).toBeLessThan(1);
      s.actors.dispose();
    }
  });

  it('turns the head toward the barista while the body faces the counter', () => {
    const s = open();
    s.state.staff.push({ id: 500, name: 'A', role: 'barista', wagePerDay: 1, speed: 1, busy: false, task: null, pos: { x: 1.6, z: -2.75 }, look: 0 });
    const c = s.add({ pos: { x: 0, z: -1 }, target: { x: 0, z: -1 } });
    s.run(1.5);
    const guest = s.bodies().find((b) => Math.abs(b.matrixWorld.elements[14]! + 1) < 0.3 && Math.abs(b.matrixWorld.elements[12]!) < 0.3);
    s.scene.updateMatrixWorld(true);
    const looks = (): number => {
      const b = s.bodies().map((x) => ({ x, at: x.getWorldPosition(new Vector3()) })).find((e) => Math.hypot(e.at.x - c.target!.x, e.at.z - c.target!.z) < 0.2)!.x;
      return new Vector3(0, 0, 1).transformDirection(bone(b, 2).matrixWorld).x;
    };
    // The barista stands to the +x side; the average gaze over a loop goes there too.
    let sum = 0;
    let n = 0;
    s.run(ANIM_PERIOD.queue, 0, () => {
      s.scene.updateMatrixWorld(true);
      sum += looks();
      n += 1;
    });
    expect(sum / n).toBeGreaterThan(0.2);
    void guest;
    s.actors.dispose();
  });

  // #271 left these wired in createActors with no test on the wiring.
  const TORSO = 1;
  const HEAD = 2;
  /** The body of the only guest: the player is the other one. */
  const guestBody = (s: ReturnType<typeof open>, c: Customer): SkinnedMesh => {
    s.scene.updateMatrixWorld(true);
    const at = s.actors.inspect(`c${c.id}`)!.pos;
    return s.bodies().find((b) => Math.hypot(b.matrixWorld.elements[12]! - at.x, b.matrixWorld.elements[14]! - at.z) < 1e-3)!;
  };
  /** Lowest and highest value of `read` over `seconds`. */
  const range = (s: ReturnType<typeof open>, seconds: number, read: () => number, minutesPerSecond = 0): [number, number] => {
    let lo = Infinity;
    let hi = -Infinity;
    s.run(seconds, minutesPerSecond, () => {
      const v = read();
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    });
    return [lo, hi];
  };

  it.each([false, true])('sways and nods while waiting only without reduced motion (%s)', (reducedMotion) => {
    const s = open({ reducedMotion });
    const c = s.add({ persona: 'student' });
    s.run(1);
    const b = guestBody(s, c);
    // The weight goes from hip to hip (poseFor); the student nods to music and twists along (stylePose).
    const roll = range(s, ANIM_PERIOD.queue, () => hipsOf(b).rotation.z);
    const nod = range(s, ANIM_PERIOD.queue, () => bone(b, HEAD).rotation.x);
    const twist = range(s, ANIM_PERIOD.queue, () => bone(b, TORSO).rotation.y);
    const moved = ([lo, hi]: [number, number]): number => hi - lo;
    if (reducedMotion) {
      expect(moved(roll)).toBeLessThan(1e-6);
      expect(moved(twist)).toBeLessThan(1e-6);
    } else {
      expect(moved(roll)).toBeGreaterThan(0.05);
      expect(moved(twist)).toBeGreaterThan(0.08);
      expect(moved(nod)).toBeGreaterThan(0.12);
    }
    s.actors.dispose();
  });

  it('lays the arms on a marble top, higher than on wood', () => {
    const lift = (marble: number): number => {
      ms = 1_000_000;
      const s = open();
      s.state.upgrades.marble_tables = marble;
      const c = s.add({ id: 77 });
      s.seatAt(c);
      s.run(0.1);
      const arm = bone(guestBody(s, c), ARM_L).rotation.x;
      s.actors.dispose();
      return arm;
    };
    // Up is negative: 3 rad for each metre the top is higher (fitSeat).
    expect(lift(0) - lift(1)).toBeCloseTo(3 * TABLE.marble, 3);
  });

  it('keeps the eyes on the friend across the table', () => {
    const wander = (friends: number): number => {
      const s = open();
      const c = s.add({});
      s.seatAt(c);
      const table = s.state.tables[0]!;
      for (let i = 0; i < friends; i++) {
        const o = s.add({});
        s.seatAt(o);
        o.target = { x: table.pos.x + 0.5, z: table.pos.z };
        o.pos = { ...o.target };
      }
      s.run(1);
      const b = guestBody(s, c);
      const [lo, hi] = range(s, ANIM_PERIOD.drink, () => bone(b, HEAD).rotation.y);
      s.actors.dispose();
      return hi - lo;
    };
    const alone = wander(0);
    expect(alone).toBeGreaterThan(0.1);
    // The friend sits straight ahead, so the look round the room shrinks (to 45 %).
    expect(wander(1)).toBeLessThan(alone * 0.6);
  });

  it('turns the head before the body on a new way', () => {
    const s = open();
    s.run(0.1);
    // Comes up facing the counter and sets off for the door, so with nobody to look at.
    const c = s.add({ state: 'leaving', pos: { x: 0, z: 2 } });
    s.run(0.02);
    const b = guestBody(s, c);
    let most = 0;
    s.run(0.6, 2, () => (most = Math.max(most, Math.abs(bone(b, HEAD).rotation.y))));
    // The walk alone moves the head 0.1 at most.
    expect(most).toBeGreaterThan(0.2);
    s.actors.dispose();
  });

  it.each([false, true])('leans into a start and back at a stop, not with reduced motion (%s)', (reducedMotion) => {
    const s = open({ reducedMotion });
    s.run(0.1);
    // From the door to the end of the line: one start, one stop.
    const c = s.add({ pos: { x: 0, z: 5 } });
    s.run(0.02);
    const b = guestBody(s, c);
    const [lo, hi] = range(s, 6, () => bone(b, TORSO).rotation.x, 2);
    expect(s.actors.inspect(`c${c.id}`)!.anim).toBe('queue');
    // The walk leans 0.07; the start adds to it, the stop leans back.
    if (reducedMotion) {
      expect(hi).toBeCloseTo(0.07, 4);
      expect(lo).toBeGreaterThan(-0.001);
    } else {
      expect(hi).toBeGreaterThan(0.09);
      expect(lo).toBeLessThan(-0.01);
    }
    s.actors.dispose();
  });

  it('breathes with the chest, 2 %, and keeps the head its size', () => {
    const s = open();
    const c = s.add({});
    s.run(0.1);
    const b = guestBody(s, c);
    const [lo, hi] = range(s, 8, () => bone(b, TORSO).scale.y);
    expect(lo).toBeCloseTo(1, 3);
    expect(hi).toBeCloseTo(1.02, 3);
    expect(bone(b, HEAD).scale.y * bone(b, TORSO).scale.y).toBeCloseTo(1, 9);
    s.actors.dispose();
  });

  it('changes the detail of everyone, in the pool and on the street too, with the quality', () => {
    const s = open({ quality: 'medium' });
    s.add({});
    s.actors.prebuild();
    s.run(0.1);
    const all = (root: Object3D): number[] => {
      const out: number[] = [];
      root.traverse((o) => {
        if (o instanceof SkinnedMesh) out.push(o.geometry.getAttribute('position').count);
      });
      return out;
    };
    const root = s.scene.getObjectByName('actors')!;
    const full = new Set(all(root));
    expect(full.size).toBe(1);
    s.actors.setQuality('low');
    const low = new Set(all(root));
    expect(low.size).toBe(1);
    expect([...low][0]!).toBeLessThan([...full][0]! / 1.8);
    s.actors.setQuality('high');
    expect(new Set(all(root))).toEqual(full);
    s.actors.dispose();

    const scene = new Scene();
    const street = createStreet(scene, { quality: 'low' });
    expect(new Set(all(scene))).toEqual(low);
    street.setQuality('high');
    expect(new Set(all(scene))).toEqual(full);
    street.setQuality('low');
    expect(new Set(all(scene))).toEqual(low);
    street.dispose();
  });

  it('builds no new geometry however often the quality flips', () => {
    const s = open({ quality: 'medium' });
    s.add({});
    s.run(0.1);
    const used = (): Set<string> => new Set(s.bodies().map((b) => b.geometry.uuid));
    const seen = new Set<string>();
    for (const q of ['low', 'medium'] as const) {
      s.actors.setQuality(q);
      for (const id of used()) seen.add(id);
    }
    for (let i = 0; i < 6; i++) {
      s.actors.setQuality(i % 2 ? 'medium' : 'low');
      for (const id of used()) expect(seen).toContain(id);
    }
    s.actors.dispose();
  });
});
