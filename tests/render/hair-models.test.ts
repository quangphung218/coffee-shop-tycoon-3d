// The hair of Blender (#266) on the head it is made for: no scalp shows, the
// ears are free or covered and never halfway, and the face stays clear.
import { Box3, type BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, MeshLambertMaterial, Raycaster, Vector3 } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { createCharacter, disposeSharedRig, HAIR_STYLES, MOODS, useHairModels, type Character } from '../../src/render/actors/rig';
import { shopModels } from '../../src/render/scene/models';
import { modelsFile } from './models-file';

const models = shopModels(modelsFile());
const hair = models.hair();
const STYLES = ['short', 'bob', 'bun', 'curly'] as const;
/** Styles combed back behind the ears; the others cover them. */
const EARS_FREE: readonly number[] = [0, 2];
/** Height of the head bone, and of the middle of the head over it (rig.ts). */
const HEAD_Y = 0.97;
const HEAD_MID = 0.185;

type Slots = { hair: Mesh; hat: Mesh; face: Mesh; eyes: Mesh; accessory: Mesh };
const slots = (ch: Character): Slots => ch as unknown as Slots;
const solid = (geo: BufferGeometry): Mesh => new Mesh(geo, new MeshBasicMaterial({ side: DoubleSide }));

/** Points of the body in rest, local to the head bone, where `keep` says so. */
function headPoints(keep: (p: Vector3) => boolean): Vector3[] {
  const pos = createCharacter({ role: 'customer', look: 0 }).skin.geometry.getAttribute('position');
  return Array.from({ length: pos.count }, (_, i) => new Vector3().fromBufferAttribute(pos, i).setY(pos.getY(i) - HEAD_Y)).filter(keep);
}

const first = (mesh: Mesh, from: Vector3, along: Vector3): number => new Raycaster(from, along.clone().normalize()).intersectObject(mesh)[0]?.distance ?? Infinity;

afterEach(() => disposeSharedRig());

describe.each(STYLES.map((name, i) => [name, i] as const))('hair_%s', (_, style) => {
  it('covers the scalp from every side', () => {
    const body = createCharacter({ role: 'customer', look: 0 }).skin.geometry.clone().translate(0, -HEAD_Y, 0);
    const [skin, over] = [solid(body), solid(hair[style]!)];
    const middle = new Vector3(0, HEAD_MID, 0);
    const bald: string[] = [];
    for (let azimuth = -180; azimuth < 180; azimuth += 6) {
      for (let elevation = -20; elevation <= 88; elevation += 4) {
        // The forehead, the temples and free ears are below this line.
        const from = Math.abs(azimuth) < 60 ? 46 : Math.abs(azimuth) < 78 ? 30 : Math.abs(azimuth) < 125 && EARS_FREE.includes(style) ? 30 : -20;
        if (elevation < from) continue;
        const [a, e] = [(azimuth * Math.PI) / 180, (elevation * Math.PI) / 180];
        const out = new Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a));
        const start = middle.clone().addScaledVector(out, 1);
        const gap = first(skin, start, out.clone().negate()) - first(over, start, out.clone().negate());
        if (!(gap > 0.002)) bald.push(`${azimuth}/${elevation}: ${gap.toFixed(4)}`);
      }
    }
    expect(bald).toEqual([]);
  });

  it('leaves each ear free or covers all of it', () => {
    for (const side of [-1, 1]) {
      const ear = headPoints((p) => p.x * side > 0.2101 && p.y > 0.09 && p.y < 0.21 && Math.abs(p.z) < 0.04);
      expect(ear.length).toBeGreaterThan(8);
      const covered = ear.filter((p) => first(solid(hair[style]!), p, new Vector3(side, 0, 0)) < Infinity).length;
      expect([0, ear.length], `${covered} of ${ear.length} on side ${side}`).toContain(covered);
      expect(covered > 0).toBe(!EARS_FREE.includes(style));
    }
  });

  it('keeps the eyes, the brows, the mouth and the cheeks clear in every mood', () => {
    const ch = createCharacter({ role: 'customer', look: 0 });
    const over = solid(hair[style]!);
    for (const mood of MOODS) {
      ch.setMood(mood);
      for (const part of [slots(ch).face, slots(ch).eyes]) {
        const pos = part.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          const p = new Vector3().fromBufferAttribute(pos, i).add(part.position);
          expect(first(over, p.clone().setZ(1), new Vector3(0, 0, -1)), `${mood} ${p.toArray().map((v) => v.toFixed(3))}`).toBeGreaterThan(1 - p.z);
        }
      }
    }
  });

  it('has the place and the size of the hair from code, so nothing jumps when it comes in', () => {
    const code = new Box3().setFromObject(solid(slots(createCharacter({ role: 'customer', look: style })).hair.geometry));
    const model = new Box3().setFromObject(solid(hair[style]!));
    for (const side of ['min', 'max'] as const) for (const axis of ['x', 'y', 'z'] as const) expect(Math.abs(model[side][axis] - code[side][axis]), `${side} ${axis}`).toBeLessThan(0.06);
  });
});

describe('who wears it', () => {
  /** Whether the hair on `ch` is one of Blender. */
  const blender = (ch: Character): boolean => hair.includes(slots(ch).hair.geometry);

  it('the four styles at full detail, in the colour of before; a pony tail and hair under a hat stay from code', () => {
    const before = Array.from({ length: HAIR_STYLES }, (_, look) => createCharacter({ role: 'customer', look }));
    const colors = before.map((ch) => (slots(ch).hair.material as MeshLambertMaterial).color.getHex());
    useHairModels(hair);
    before.forEach((ch, look) => {
      expect(blender(ch), `${look} before dressLoose`).toBe(false);
      ch.dressLoose();
      expect(blender(ch), `${look}`).toBe(look < 4);
      const mat = slots(ch).hair.material as MeshLambertMaterial;
      expect(mat.color.getHex()).toBe(colors[look]);
      // The shade is in the vertices of the model only.
      expect(mat.vertexColors).toBe(look < 4);
      expect(slots(ch).hair.castShadow).toBe(false);
    });
    expect(blender(createCharacter({ role: 'customer', look: 1, persona: 'regular' }))).toBe(false);
    expect(blender(createCharacter({ role: 'player', look: 1 }))).toBe(false);
    expect(blender(createCharacter({ role: 'customer', look: -4 }))).toBe(true);
  });

  it('goes with the world it came for: the next one starts with the hair from code', () => {
    useHairModels(hair);
    expect(blender(createCharacter({ role: 'customer', look: 1 }))).toBe(true);
    disposeSharedRig();
    expect(blender(createCharacter({ role: 'customer', look: 1 }))).toBe(false);
  });

  it('follows the detail, the hat and the look of one person', () => {
    useHairModels(hair);
    const ch = createCharacter({ role: 'barista', look: 3 });
    expect(blender(ch)).toBe(true);
    ch.setDetail(true);
    expect(blender(ch)).toBe(false);
    expect((slots(ch).hair.material as MeshLambertMaterial).vertexColors).toBe(false);
    ch.setDetail(false);
    expect(slots(ch).hair.geometry).toBe(hair[3]);
    ch.setLook({ role: 'player', look: 3 });
    expect(blender(ch)).toBe(false);
    ch.setLook({ role: 'customer', look: 5 });
    expect(slots(ch).hair.geometry).toBe(hair[0]);
    // It hangs on the head bone, so it turns with it.
    expect(slots(ch).hair.parent).toBe(ch.head);
  });
});
