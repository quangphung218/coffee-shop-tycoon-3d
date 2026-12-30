import { Color, Mesh, Scene, SkinnedMesh, type BufferAttribute, type MeshLambertMaterial, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { createActors } from '../../src/render/actors';
import { APRON_COLORS, CAP_COLOR, createCharacter, materialFor, type Character, type CharacterRole } from '../../src/render/actors/rig';
import { dispatch } from '../../src/sim';
import { UNIFORMS, uniformById } from '../../src/sim/data/uniforms';
import { createNewGame } from '../../src/sim/state';
import type { UniformId } from '../../src/sim/types';

type Parts = { hair: Mesh; hat: Mesh };
const parts = (ch: Character): Parts => ch as unknown as Parts;
const colorOf = (m: Mesh): number => (m.material as MeshLambertMaterial).color.getHex();
/** Colours the body really shows: every colour of the vertices its draw range uses. */
function bodyColors(m: SkinnedMesh): Set<number> {
  const { index, attributes, drawRange } = m.geometry;
  const c = new Color();
  const out = new Set<number>();
  for (let i = 0; i < drawRange.count; i++) out.add(c.fromBufferAttribute(attributes.color as BufferAttribute, index!.getX(i)).getHex());
  return out;
}

/** Every drawn mesh under `root`, skipping hidden subtrees. */
function visibleMeshes(root: Object3D): Mesh[] {
  const out: Mesh[] = [];
  const walk = (o: Object3D): void => {
    if (!o.visible) return;
    if (o instanceof Mesh) out.push(o);
    for (const c of o.children) walk(c);
  };
  walk(root);
  return out;
}

/** The hair everyone has under a hat. */
const underHat = (): unknown => parts(createCharacter({ role: 'player', look: 0 })).hair.geometry;

describe('team uniforms on the rig', () => {
  const workers: Exclude<CharacterRole, 'customer' | 'none' | 'player'>[] = ['barista', 'server', 'cleaner', 'marketer'];

  it('dresses staff in the uniform shirt, sleeves and hat, aprons by role', () => {
    for (const u of UNIFORMS) {
      for (const role of workers) {
        const ch = createCharacter({ role, look: 2, uniform: u.id });
        const p = parts(ch);
        expect(ch.uniform).toBe(u.id);
        const shown = bodyColors(ch.skin);
        expect(shown).toContain(u.shirt);
        expect(shown).toContain(APRON_COLORS[role]);
        expect(p.hat.visible).toBe(u.hat !== 'none');
        // Under a hat the hair is the plain one that fits inside it.
        expect(p.hair.visible).toBe(true);
        expect(p.hair.geometry === underHat()).toBe(u.hat !== 'none');
        if (u.hat !== 'none') expect(p.hat.material).toBe(materialFor(u.hatColor));
      }
    }
  });

  it('gives each hat its own shared geometry', () => {
    const geos = new Set(
      (['mint', 'latte', 'coral'] as const).map((id) => parts(createCharacter({ role: 'barista', look: 0, uniform: id })).hat.geometry),
    );
    expect(geos.size).toBe(3);
    // Built once and shared, like every other part.
    expect(parts(createCharacter({ role: 'server', look: 5, uniform: 'latte' })).hat.geometry).toBe(
      parts(createCharacter({ role: 'cleaner', look: 1, uniform: 'latte' })).hat.geometry,
    );
  });

  it('keeps the player red cap with classic and swaps it for the uniform hat otherwise', () => {
    const player = createCharacter({ role: 'player', look: 3 });
    const classic = parts(player);
    expect(classic.hat.visible).toBe(true);
    expect(classic.hat.material).toBe(materialFor(CAP_COLOR));
    expect(classic.hair.geometry).toBe(underHat());
    expect(bodyColors(player.skin)).toContain(uniformById('classic')!.shirt);
    expect(bodyColors(player.skin)).toContain(APRON_COLORS.player);
    const coral = uniformById('coral')!;
    const dressed = createCharacter({ role: 'player', look: 3, uniform: 'coral' });
    const p = parts(dressed);
    expect(p.hat.material).toBe(materialFor(coral.hatColor));
    expect(p.hat.geometry).toBe(parts(createCharacter({ role: 'barista', look: 0, uniform: 'coral' })).hat.geometry);
    expect(bodyColors(dressed.skin)).toContain(coral.shirt);
    expect(bodyColors(dressed.skin)).toContain(APRON_COLORS.player);
  });

  it('leaves customers as they were', () => {
    const plain = createCharacter({ role: 'customer', look: 4 });
    const dressed = createCharacter({ role: 'customer', look: 4, uniform: 'latte' });
    const p = parts(dressed);
    expect(dressed.uniform).toBe('classic');
    expect(bodyColors(dressed.skin)).toEqual(bodyColors(plain.skin));
    expect(p.hat.visible).toBe(false);
    // The apron is part of the body's buffers, but a customer is drawn without it.
    const worker = createCharacter({ role: 'barista', look: 4 });
    expect(dressed.skin.geometry.drawRange.count).toBeLessThan(worker.skin.geometry.drawRange.count);
    expect(p.hair.visible).toBe(true);
  });

  it('takes the hat off again when a pooled body goes back to classic or to a customer', () => {
    const ch = createCharacter({ role: 'barista', look: 1, uniform: 'mint' });
    ch.setLook({ role: 'barista', look: 1, uniform: 'classic' });
    expect(parts(ch).hat.visible).toBe(false);
    expect(parts(ch).hair.visible).toBe(true);
    ch.setLook({ role: 'barista', look: 1, uniform: 'latte' });
    ch.setLook({ role: 'customer', look: 1 });
    expect(parts(ch).hat.visible).toBe(false);
    expect(parts(ch).hair.visible).toBe(true);
  });

  it('falls back to classic for an unknown uniform id', () => {
    const ch = createCharacter({ role: 'barista', look: 0, uniform: 'velvet' as UniformId });
    expect(ch.uniform).toBe('classic');
    expect(bodyColors(ch.skin)).toContain(uniformById('classic')!.shirt);
  });
});

describe('team uniforms in the actors view', () => {
  function shop(): ReturnType<typeof createNewGame> {
    const state = createNewGame('Test', 'normal', 3);
    const roles = ['barista', 'server'] as const;
    state.candidates.slice(0, 2).forEach((c, i) => dispatch(state, { type: 'hire_staff', candidateId: c.id, role: roles[i]! }));
    return state;
  }

  it('re-dresses staff and the player in place when the uniform changes', () => {
    const state = shop();
    const scene = new Scene();
    const actors = createActors(scene);
    actors.update(state, 0);
    const root = scene.getObjectByName('actors')!;
    const created = actors.stats().created;
    const latte = uniformById('latte')!;
    const shirts = (): number => visibleMeshes(root).filter((m) => m instanceof SkinnedMesh && bodyColors(m).has(latte.shirt)).length;
    expect(shirts()).toBe(0);

    state.shopLevel = latte.unlockLevel;
    expect(dispatch(state, { type: 'set_uniform', uniformId: 'latte' })).toBe(true);
    actors.update(state, 0);
    // Two staff and the player, each in one body mesh; no new bodies built.
    expect(shirts()).toBe(3);
    expect(actors.stats().created).toBe(created);
    expect(actors.stats().live).toBe(3);
    const hats = visibleMeshes(root).filter((m) => colorOf(m) === latte.hatColor);
    expect(hats).toHaveLength(3);

    // One material per colour, however many times the uniform switches.
    for (const id of ['mint', 'coral', 'latte', 'classic'] as const) {
      state.uniform = id;
      actors.update(state, 0);
    }
    const byColor = new Map<number, Set<unknown>>();
    for (const m of visibleMeshes(root)) {
      // Bodies and hand props carry their colours in the vertices.
      if ((m.material as MeshLambertMaterial).vertexColors) continue;
      const hex = colorOf(m);
      if (!byColor.has(hex)) byColor.set(hex, new Set());
      byColor.get(hex)!.add(m.material);
    }
    for (const mats of byColor.values()) expect(mats.size).toBe(1);
    // Back on classic: no hats on the staff, only the player's red cap.
    expect(visibleMeshes(root).filter((m) => colorOf(m) === CAP_COLOR)).toHaveLength(1);
    actors.dispose();
  });

  it('dresses the warm-up workers in every uniform', () => {
    const state = shop();
    const scene = new Scene();
    const actors = createActors(scene);
    actors.update(state, 0);
    actors.prebuild();
    const root = scene.getObjectByName('actors')!;
    const colors = new Set<number>();
    actors.drawWarm(() => {
      for (const m of visibleMeshes(root)) {
        if (m instanceof SkinnedMesh) for (const c of bodyColors(m)) colors.add(c);
        else colors.add(colorOf(m));
      }
    });
    for (const u of UNIFORMS) {
      expect(colors).toContain(u.shirt);
      if (u.hat !== 'none') expect(colors).toContain(u.hatColor);
    }
    expect(colors).toContain(CAP_COLOR);
    actors.dispose();
  });
});
