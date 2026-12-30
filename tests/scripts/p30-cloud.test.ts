import { Group, OrthographicCamera, Scene, type Mesh } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { faceMarks, faceOf, matchMood, scanActors } from '../../scripts/lib/probes.mjs';
import { loadSave } from '../../scripts/lib/saves.mjs';
import { buildSaves, cloudCheck } from '../../scripts/scenarios/p30.mjs';
import { customerMood } from '../../src/render/actors/sync';
import * as rig from '../../src/render/actors/rig';
import * as save from '../../src/save/save';
import * as menu from '../../src/sim/data/menu';
import * as sim from '../../src/sim/index';
import * as orders from '../../src/sim/orders';
import * as stateMod from '../../src/sim/state';

const mods = { stateMod, sim, orders, menu };

describe('P30 cloud save', () => {
  const { saves, info } = buildSaves(mods, save, true);

  it('has a customer walk out over the empty stock soon after Tiếp tục, played as the browser does', () => {
    const start = JSON.parse(saves.cloud.text).state.minute as number;
    const r = cloudCheck(mods, save, saves.cloud);
    expect(r.at).not.toBeNull();
    expect(r.at! - start).toBeLessThanOrEqual(5);
    expect(info).toMatch(/sim: walk-out at \d\d:\d\d/);
  });

  it('has a guest who sweats from the first frame on and for some seconds, in the sweat save', () => {
    const s = loadSave(save, saves.sweat);
    const sweats = (): boolean => s.customers.some((c) => customerMood(c.state, c.patience / c.maxPatience) === 'impatient');
    // Two game minutes a second at x1.
    for (let i = 0; i < 5 * 60; i++) {
      expect(sweats(), `${i / 60} s`).toBe(true);
      sim.step(s, 2 / 60);
    }
  });

  it('finds no walk-out over the stock in the noon save, where nothing ran out', () => {
    expect(cloudCheck(mods, save, saves.noon).at).toBeNull();
  });
});

describe('P30 face marks', () => {
  const marks = faceMarks(rig);

  it('tells every mood of the rig apart by its face print, sad included', () => {
    expect(Object.keys(marks)).toEqual([...rig.MOODS]);
    for (const mood of rig.MOODS) expect(matchMood(marks[mood]!, marks)).toBe(mood);
  });

  it('reads the face a character wears after setMood, and nothing for another mesh', () => {
    const ch = rig.createCharacter({ role: 'customer', look: 3, persona: 'regular' });
    ch.setMood('sad');
    const g = (ch as unknown as { face: Mesh }).face.geometry;
    g.computeBoundingBox();
    const b = g.boundingBox!;
    expect(matchMood([b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z], marks)).toBe('sad');
    expect(matchMood([0, 0, 0, 1, 1, 1], marks)).toBeNull();
  });

  it('the scan of the page finds the face of the guest under a point, at both details', () => {
    const scene = new Scene();
    const actors = new Group();
    actors.name = 'actors';
    scene.add(actors);
    for (const [x, mood, low] of [[0, 'happy', false], [3, 'sad', false], [6, 'angry', true]] as const) {
      const ch = rig.createCharacter({ role: 'customer', look: x, low });
      ch.setMood(mood);
      ch.root.position.x = x;
      actors.add(ch.root);
    }
    scene.updateMatrixWorld(true);
    vi.stubGlobal('window', { __mediaScene: scene, __mediaCamera: new OrthographicCamera(-10, 10, 10, -10) });
    vi.stubGlobal('document', { getElementById: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 800 }) }) });
    const at = (x: number): string | undefined => faceOf(scanActors({ emoteColors: {}, uniform: {}, withTeam: false, near: { x, z: 0.2 } }).faces, marks)?.mood;
    expect([at(0.1), at(2.8)]).toEqual(['happy', 'sad']);
    // The prints are of full detail; low has other shapes, and the shots are at Cao.
    expect(at(6)).not.toBe('happy');
    vi.unstubAllGlobals();
  });
});
