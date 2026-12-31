import { Bone, BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, type MeshLambertMaterialParameters, Quaternion, Skeleton, SkinnedMesh, Sphere, Vector3 } from 'three';
import { DEFAULT_UNIFORM, uniformById, type HatKind } from '../../sim/data/uniforms';
import type { PersonaId, StaffRole, UniformId } from '../../sim/types';
import { SHARED_MATERIAL, box, cyl, merge, part } from '../scene/parts';
import { propsFor, type AnimName, type Bounce, type Mood, type Pose } from './animations';
import { Shape, paintSlots, type Joint, type Round, type Vec3 } from './shape';

/**
 * Low-poly people. A body is one SkinnedMesh over 11 bones (hips, torso,
 * head, and an upper and a lower bone per arm and leg), so elbows and knees
 * bend without gaps and the whole body is one draw call. Everyone shares the
 * vertex buffers and one vertex-colour Lambert material; a character owns only
 * its colour buffer. Hair, hat, face, eyes, accessory and whatever is in the
 * hands are loose meshes on the bones, in shared geometries too.
 * There are two sets of buffers: full detail, and fewer segments for low quality.
 */

/** Who the character is: a customer, a staff role, or the player (who wears a cap). */
export type CharacterRole = 'customer' | 'player' | Exclude<StaffRole, 'none'> | 'none';

export interface CharacterOptions {
  role: CharacterRole;
  /** Visual variant (shirt, hair, skin); any integer. */
  look: number;
  /** Customer personality; adds a persona accessory (briefcase, backpack, beanie, scarf, tote). Absent = none. */
  persona?: PersonaId;
  /** Team uniform for staff and the player (shirt, sleeves, hat). Absent = 'classic'; customers ignore it. */
  uniform?: UniformId;
  /** Fewer segments, for low quality. */
  low?: boolean;
}

/** Standing hip height. */
export const HIPS_Y = 0.55;
/** Height of the top of the head, for placing labels. */
export const HEAD_TOP_Y = 1.42;

const KNEE_Y = 0.28;
const SHOULDER_Y = 0.9;
const ELBOW_Y = 0.73;
const HEAD_Y = 0.97;
/** Middle of the fist, below the elbow and a little further out. */
const HAND_Y = 0.56;
const LEG_X = 0.085;
const SHOULDER_X = 0.185;
const ELBOW_X = 0.197;
const HAND_X = 0.206;
/** Toe and heel in front of and behind the ankle, for keeping the soles on the floor. */
const TOE_Z = 0.11;
const HEEL_Z = -0.05;
/** A seated person sits this far in front of the chair's middle, clear of the backrest. */
const SIT_FORWARD = 0.04;

/** Bone order of the skin; -x is the L side. */
const HIPS = 0;
const TORSO = 1;
const HEAD = 2;
const ARM_L = 3;
const ARM_R = 5;
const LEG_L = 7;
const LEG_R = 9;
/** Rest position of each bone in the body, in metres; a lower arm or leg follows its upper one. */
const JOINTS: readonly Vec3[] = [
  [0, HIPS_Y, 0],
  [0, HIPS_Y, 0],
  [0, HEAD_Y, 0],
  [-SHOULDER_X, SHOULDER_Y, 0],
  [-ELBOW_X, ELBOW_Y, 0],
  [SHOULDER_X, SHOULDER_Y, 0],
  [ELBOW_X, ELBOW_Y, 0],
  [-LEG_X, HIPS_Y, 0],
  [-LEG_X, KNEE_Y, 0],
  [LEG_X, HIPS_Y, 0],
  [LEG_X, KNEE_Y, 0],
];
/** The rest pose has no turns, so each inverse is the joint moved back to the origin; shared by every skeleton. */
const BONE_INVERSES = JOINTS.map(([x, y, z]) => new Matrix4().makeTranslation(-x, -y, -z));
/** Round the whole body in any pose, so it is never culled wrongly and three never measures it. */
const BODY_SPHERE = new Sphere(new Vector3(0, 0.75, 0), 1.05);

const SHIRTS: readonly number[] = [0xe07a5f, 0x3d9be9, 0xf2c14e, 0x8e6bd8, 0x2fb898, 0xf28cb1, 0x5bc0de, 0xff9f43];
const PANTS: readonly number[] = [0x3b4a6b, 0x5c3a26, 0x2a211c, 0x6b5e55];
const SKINS: readonly number[] = [0xf5d0b0, 0xe8b48f, 0xc98b5a, 0x8d5a3b];
const HAIRS: readonly number[] = [0x2a211c, 0x5c3a26, 0xc77700, 0x8c7f75];
/** Apron colour per staff role; the player wears the brand coffee apron and a cap. */
export const APRON_COLORS: Readonly<Record<Exclude<CharacterRole, 'customer'>, number>> = {
  player: 0x5c3a26,
  barista: 0x0f6b57,
  server: 0x3d6fd8,
  cleaner: 0xf2a516,
  marketer: 0xd8457a,
  none: 0x8c7f75,
};
/** The player's red cap, kept with the 'classic' uniform (which gives the staff no hat). */
export const CAP_COLOR = 0xe05a4f;
/** A gentle flush while storming out; softer than a full red so it reads cartoon, not alarming. */
const ANGRY_SKIN = 0xe3917c;
const SOLE_COLOR = 0xf3e9dc;
const TRAY_COLOR = 0x9aa3ab;
const CUP_COLOR = 0xf7f3ea;
const COFFEE_COLOR = 0x6b4226;
const RAG_COLOR = 0x5bc0de;
const JUG_COLOR = 0xc3cad0;
const SHOE_COLOR = 0x2a211c;
/** Colour slots of the face and the eyes: brows, mouth and eyes, cheeks, and the light point in each eye. */
const FACE_COLORS: readonly number[] = [0x2f2018, 0xf2917c, 0xffffff];
const INK = 0;
const CHEEK = 1;
const GLINT = 2;

/** The five expressions a face can take. */
export const MOODS: readonly Mood[] = ['neutral', 'happy', 'impatient', 'angry', 'sad'];

/** Where an accessory hangs: on the torso, on the head, or from a fist (always straight down). */
type AccessorySpot = 'torso' | 'head' | 'handL' | 'handR';
/** A persona accessory: which shared geometry, its colour, and where it sits (local to its bone). */
interface Accessory {
  geo: string;
  color: number;
  spot: AccessorySpot;
  pos: Vec3;
}
export const ACCESSORIES: Readonly<Record<PersonaId, Accessory>> = {
  office: { geo: 'acc_briefcase', color: 0x5c3a26, spot: 'handR', pos: [HAND_X - ELBOW_X, HAND_Y - ELBOW_Y, 0] },
  student: { geo: 'acc_backpack', color: 0x3d9be9, spot: 'torso', pos: [0, 0.21, -0.175] },
  regular: { geo: 'acc_beanie', color: 0x6a4c93, spot: 'head', pos: [0, 0, 0] },
  connoisseur: { geo: 'acc_scarf', color: 0xd8457a, spot: 'torso', pos: [0, 0.385, 0] },
  family: { geo: 'acc_tote', color: 0xf2a516, spot: 'handL', pos: [ELBOW_X - HAND_X, HAND_Y - ELBOW_Y, 0] },
};
/** Bags are put down when their owner sits: in the hand they would be on the lap, on the back in the backrest. */
const BAGS: ReadonlySet<PersonaId> = new Set<PersonaId>(['office', 'student', 'family']);
/** How far down (Pose.sit) the hands have put a bag away. A backpack goes at the first move: on the way down it is already where the open back of the chair is (#266). */
const HAND_BAG_DOWN = 0.5;
const BACKPACK_DOWN = 0;

const materials = new Map<number, MeshLambertMaterial>();

/** Lambert for people: a warm light along the outline, as from a lamp behind them. One function, so all share one program. */
function peopleMaterial(options: MeshLambertMaterialParameters): MeshLambertMaterial {
  const mat = new MeshLambertMaterial(options);
  mat.onBeforeCompile = addRim;
  return mat;
}

function addRim(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    `outgoingLight += diffuseColor.rgb * vec3( 1.0, 0.86, 0.66 ) * 0.38 * pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 2.6 );
#include <opaque_fragment>`,
  );
}

/** Shared material for a colour. */
export function materialFor(color: number): MeshLambertMaterial {
  let mat = materials.get(color);
  if (!mat) {
    mat = peopleMaterial({ color });
    materials.set(color, mat);
  }
  return mat;
}

const hairMaterials = new Map<number, MeshLambertMaterial>();

/** Shared material for hair of Blender in a colour: its vertices hold the shade. */
function hairMaterialFor(color: number): MeshLambertMaterial {
  let mat = hairMaterials.get(color);
  if (!mat) {
    mat = peopleMaterial({ color, vertexColors: true });
    hairMaterials.set(color, mat);
  }
  return mat;
}

/** The one material of every body; colours come from the vertices. */
const BODY_MATERIAL = peopleMaterial({ vertexColors: true });

/** Colour slots of the body's vertices; the head has its own, so it can flush. */
const SLOT = { shirt: 0, pants: 1, skin: 2, face: 3, shoe: 4, sole: 5, apron: 6 } as const;

/** Half size of the head, and the radius of its edges. */
const HEAD_HALF: Vec3 = [0.21, 0.1925, 0.1925];
const HEAD_R = 0.165;
/** Middle of the head above the head bone. */
const HEAD_MID = 0.185;

interface Detail {
  head: Round;
  trunk: Round;
  small: Round;
  /** A lock of hair, an eye, a cheek, the nose, an ear. */
  dot: Round;
  /** Locks of the curly hair. */
  curls: number;
  /** Sides of an arm or a leg. */
  sides: number;
  sheet: number;
  /** Nose, ears, brows and a mouth that curve, rounded soles, hair that shows under a hat. */
  fine: boolean;
}
const DETAILS: Readonly<Record<'full' | 'low', Detail>> = {
  full: { head: { lon: 4, lat: 5 }, trunk: { lon: 4, lat: 4 }, small: { lon: 2, lat: 2 }, dot: { lon: 2, lat: 2 }, curls: 13, sides: 10, sheet: 6, fine: true },
  low: { head: { lon: 2, lat: 3 }, trunk: { lon: 2, lat: 2 }, small: { lon: 1, lat: 2 }, dot: { lon: 1, lat: 1 }, curls: 7, sides: 6, sheet: 3, fine: false },
};

/** The shared part of a body at one detail: buffers, the colour slot of each vertex, and where the apron starts in the index. */
interface BodyMesh {
  position: BufferAttribute;
  normal: BufferAttribute;
  skinIndex: BufferAttribute;
  skinWeight: BufferAttribute;
  index: BufferAttribute;
  slots: Uint8Array;
  /** Index count without the apron, which comes last, and with it. */
  bare: number;
  full: number;
}

function buildBody(d: Detail): BodyMesh {
  const s = new Shape();
  s.on(SLOT.face, HEAD).blob([0, HEAD_Y + HEAD_MID, 0], HEAD_HALF, [HEAD_R, HEAD_R, HEAD_R], d.head);
  s.on(SLOT.shirt, TORSO).blob([0, 0.755, 0], [0.164, 0.237, 0.125], [0.164, 0.152, 0.125], d.trunk);
  s.on(SLOT.pants, HIPS).blob([0, 0.575, 0], [0.155, 0.1, 0.135], [0.155, 0.1, 0.135], { lon: d.trunk.lon, lat: 2 });
  if (d.fine) s.on(SLOT.face, HEAD).blob([0, HEAD_Y + 0.145, 0.195], [0.02, 0.017, 0.02], [0.02, 0.017, 0.02], d.dot);
  for (const side of [-1, 1]) {
    if (d.fine) s.on(SLOT.face, HEAD).blob([side * 0.21, HEAD_Y + 0.15, 0], [0.025, 0.045, 0.035], [0.025, 0.045, 0.035], d.dot);
    const leg = side < 0 ? LEG_L : LEG_R;
    const arm = side < 0 ? ARM_L : ARM_R;
    const knee: Joint = { y: KNEE_Y, child: leg + 1 };
    const elbow: Joint = { y: ELBOW_Y, child: arm + 1 };
    const lx = side * LEG_X;
    s.on(SLOT.pants, leg, knee).tube(
      [
        [0.6, lx, 0, 0.05],
        [0.54, lx, 0, 0.076],
        [0.33, lx, 0, 0.072],
        ...(d.fine ? [[0.28, lx, 0, 0.071] as const] : []),
        [0.23, lx, 0, 0.069],
        [0.07, lx, 0, 0.066],
      ],
      d.sides,
    );
    s.on(SLOT.shoe, leg + 1).blob([lx, 0.055, 0.03], [0.066, 0.045, 0.105], [0.06, 0.045, 0.075], d.small);
    s.on(SLOT.sole, leg + 1);
    if (d.fine) s.blob([lx, 0.013, 0.03], [0.066, 0.013, 0.106], [0.06, 0.013, 0.075], { lon: d.small.lon, lat: 1 });
    else s.box(0.095, 0.026, 0.17, [lx, 0.013, 0.03]);
    // A short sleeve down to the elbow, and the bare arm out of it.
    const ax = (y: number): number => side * (SHOULDER_X + ((SHOULDER_Y - y) / (SHOULDER_Y - ELBOW_Y)) * (ELBOW_X - SHOULDER_X));
    const ring = (y: number, r: number): [number, number, number, number] => [y, ax(y), 0, r];
    s.on(SLOT.shirt, arm, elbow).tube([ring(0.956, 0.001), ring(0.944, 0.034), ring(0.915, 0.053), ring(0.78, 0.055), ...(d.fine ? [ring(0.735, 0.054), ring(0.705, 0.052), ring(0.703, 0.038)] : [ring(0.705, 0.052)])], d.sides);
    s.on(SLOT.skin, arm, elbow).tube([ring(0.76, 0.04), ring(0.73, 0.04), ring(0.69, 0.04), ring(0.57, 0.036)], d.sides);
    s.on(SLOT.skin, arm + 1).blob([side * HAND_X, HAND_Y, 0], [0.05, 0.053, 0.05], [0.05, 0.053, 0.05], d.small);
  }
  const bare = s.idx.length;
  // The apron: a bib over the chest and a skirt over the thighs, a little off the body.
  s.on(SLOT.apron, TORSO).sheet(
    [
      [0.875, 0.62, 0.168, 0.131],
      [0.8, 0.95, 0.172, 0.133],
      [0.66, 1.1, 0.174, 0.136],
      [0.57, 1.1, 0.176, 0.146],
      [0.46, 1.0, 0.18, 0.152],
    ],
    d.sheet,
  );
  return {
    position: new BufferAttribute(new Float32Array(s.pos), 3),
    normal: new BufferAttribute(new Float32Array(s.nor), 3),
    skinIndex: new BufferAttribute(new Uint8Array(s.skinIndex), 4),
    skinWeight: new BufferAttribute(new Float32Array(s.skinWeight), 4),
    index: new BufferAttribute(new Uint16Array(s.idx), 1),
    slots: new Uint8Array(s.slot),
    bare,
    full: s.idx.length,
  };
}

/** Everything the characters share, built when the first one at that detail needs it. */
const bodies = new Map<'full' | 'low', BodyMesh>();
const loose = new Map<'full' | 'low', Record<string, BufferGeometry>>();

function bodyMesh(low: boolean): BodyMesh {
  const key = low ? 'low' : 'full';
  let body = bodies.get(key);
  if (!body) bodies.set(key, (body = buildBody(DETAILS[key])));
  return body;
}

/** Point of the face `x` beside and `y` above the head bone, and how far the skin is turned there about x. */
function onFace(x: number, y: number): { z: number; rx: number } {
  const dx = Math.max(0, Math.abs(x) - (HEAD_HALF[0] - HEAD_R));
  const dy = Math.max(0, Math.abs(y - HEAD_MID) - (HEAD_HALF[1] - HEAD_R)) * Math.sign(y - HEAD_MID);
  const out = Math.sqrt(HEAD_R * HEAD_R - dx * dx - dy * dy);
  return { z: HEAD_HALF[2] - HEAD_R + out, rx: -Math.atan2(dy, out) };
}

/** Lift, tilt (inner end down when negative) and arch of the brows, then width, curve (+ smiles) and tilt of the mouth. */
const FACES: Readonly<Record<Mood, readonly [number, number, number, number, number, number]>> = {
  neutral: [0, 0, 0.008, 0.075, 0.013, 0],
  happy: [0.014, 0, 0.014, 0.12, 0.03, 0],
  impatient: [-0.004, -0.14, 0.002, 0.07, 0, 0.16],
  angry: [-0.012, -0.42, 0, 0.1, -0.024, 0],
  sad: [0.008, 0.36, 0.006, 0.075, -0.018, 0],
};

/** Builds the brows, mouth and cheeks of one mood (local to the head bone). */
function faceGeometry(mood: Mood, d: Detail): BufferGeometry {
  const s = new Shape();
  /** A line `w` wide through (x, y) in `n` flat pieces on the skin: its ends `bend` over its middle, the whole turned by `tilt`. */
  const line = (n: number, x: number, y: number, w: number, bend: number, tilt: number): void => {
    for (let i = 0; i < n; i++) {
      const t = (2 * i + 1) / n - 1;
      const px = x + (t * w) / 2;
      const py = y + bend * t * t + (tilt * t * w) / 2;
      const { z, rx } = onFace(px, py);
      s.box((w / n) * 1.25, 0.018, 0.02, [px, py, z], rx, Math.atan(tilt + (4 * bend * t) / w));
    }
  };
  const [lift, tilt, arch, width, curve, slant] = FACES[mood];
  for (const side of [-1, 1]) {
    s.on(INK);
    line(d.fine ? 3 : 1, side * EYE_X, BROW_Y + lift, 0.075, -arch, -side * tilt);
    const x = side * 0.128;
    s.on(CHEEK).blob([x, 0.125, onFace(x, 0.125).z - 0.012], [0.03, 0.022, 0.018], [0.03, 0.022, 0.018], d.dot);
  }
  s.on(INK);
  line(d.fine ? 5 : 3, 0, MOUTH_Y - curve / 3, width, curve, slant);
  return s.geometry(FACE_COLORS);
}

const EYE_X = 0.078;
const EYE_Y = 0.185;
const BROW_Y = 0.25;
const MOUTH_Y = 0.098;

/** The hair of Blender per style (#266), once the scene has loaded it; a style without one, and all hair under a hat, is from code. */
let hairModels: readonly BufferGeometry[] = [];

/** Gives everyone the hair of Blender from the next Character.dressLoose() on. */
export function useHairModels(models: readonly BufferGeometry[]): void {
  for (const g of hairModels) g.dispose();
  hairModels = models;
}

/** A head of that hair for the shader compiler, before anyone wears it. */
export function hairSample(models: readonly BufferGeometry[]): Mesh {
  return new Mesh(models[0], hairMaterialFor(HAIRS[0]!));
}

/** How many styles of hair there are. */
export const HAIR_STYLES = 5;
/** How far a hat is outside the shape of the head: over the hair under it, also where few segments cut the corners. */
const HAT_GAP = 0.022;

/** Loose parts of one detail, each local to the bone (or the hand) it hangs on. */
function looseParts(low: boolean): Record<string, BufferGeometry> {
  const key = low ? 'low' : 'full';
  const have = loose.get(key);
  if (have) return have;
  const d = DETAILS[key];
  /** Bowl over the head, `gap` outside it and turned back by `tilt`: hair, and the caps of the hats. */
  const bowl = (gap: number, tilt: number, cut: number): Shape =>
    new Shape().blob([0, HEAD_MID, 0], [0.219 + gap, 0.21 + gap, 0.21 + gap], [0.19 + gap, 0.19 + gap, 0.19 + gap], d.head, tilt, 0, cut);
  const hair = (gap = 0.012): Shape => bowl(gap, -0.74, -0.14);
  /** Rounded lock of hair: a ball of half size `half`. */
  const lock = (s: Shape, at: Vec3, half: Vec3, rz = 0, rx = 0): Shape => s.blob(at, half, half, d.dot, rx, rz);
  /** Hair with a fringe swept to one side. */
  const fringed = (side: number): Shape => lock(hair(), [side * 0.03, 0.33, 0.115], [0.155, 0.06, 0.1], side * 0.16);
  const eyes = new Shape();
  // Local to the eyes' own height, so a blink scales them shut where they are.
  for (const x of [-EYE_X, EYE_X]) {
    const z = onFace(x, EYE_Y).z;
    eyes.on(INK);
    if (d.fine) eyes.blob([x, 0, z], [0.027, 0.039, 0.0124], [0.027, 0.039, 0.0124], d.dot);
    else eyes.box(0.042, 0.066, 0.02, [x, 0, z]);
    eyes.on(GLINT).blob([x + 0.009, 0.014, z + 0.01], [0.0105, 0.0105, 0.006], [0.0105, 0.0105, 0.006], { lon: 1, lat: d.small.lon });
  }
  const coffee = (r: number, y: number): BufferGeometry => part(cyl(r, r, 0.01, 8), COFFEE_COLOR, 0, y, 0);
  const cup = (x: number, y: number, z: number): BufferGeometry[] => [part(cyl(0.05, 0.04, 0.11, 8), CUP_COLOR, x, y + 0.055, z), coffee(0.045, 0.11).translate(x, y, z)];
  const parts: Record<string, BufferGeometry> = {
    eyes: eyes.geometry(FACE_COLORS),
    // Under a hat or a beanie: just inside it, down to the neck.
    hair_hat: hair(0.002).geometry(),
    // The hats are one geometry each, swapped in the one hat slot.
    hat_cap: bowl(HAT_GAP, -0.22, 0.16).blob([0, 0.285, 0.21], [0.14, 0.012, 0.12], [0.12, 0.012, 0.1], d.small, 0.1).geometry(),
    // Beret: a band round the head under a wide flat crown tipped to one side, with a stalk on top.
    hat_beret: bowl(HAT_GAP, -0.3, 0.12).blob([0.03, 0.365, -0.02], [0.24, 0.06, 0.23], [0.24, 0.06, 0.23], d.head, -0.12, -0.12).box(0.03, 0.05, 0.03, [0.035, 0.435, -0.02]).geometry(),
    // Bandana: a cloth over the top of the head, knotted at the back with two tails.
    hat_bandana: bowl(HAT_GAP, -0.4, 0)
      .blob([0, 0.12, -0.215], [0.045, 0.035, 0.03], [0.045, 0.035, 0.03], d.small)
      .box(0.045, 0.11, 0.02, [-0.035, 0.055, -0.22], 0.15, 0.3)
      .box(0.045, 0.11, 0.02, [0.035, 0.055, -0.22], 0.15, -0.3)
      .geometry(),
    // Hanging from the fist: the handle at the top.
    acc_briefcase: new Shape().box(0.07, 0.17, 0.24, [0, -0.13, 0]).box(0.02, 0.05, 0.08, [0, -0.03, 0]).geometry(),
    acc_tote: new Shape().box(0.08, 0.2, 0.18, [0, -0.2, 0]).box(0.02, 0.11, 0.03, [0, -0.05, 0]).geometry(),
    acc_backpack: new Shape().blob([0, 0, 0], [0.135, 0.15, 0.065], [0.05, 0.05, 0.05], d.small).blob([0, -0.06, -0.06], [0.095, 0.06, 0.035], [0.03, 0.03, 0.03], d.small).geometry(),
    acc_scarf: new Shape().blob([0, 0, 0.005], [0.155, 0.045, 0.142], [0.155, 0.045, 0.142], d.trunk).geometry(),
    // Knit beanie with a pompom.
    acc_beanie: bowl(HAT_GAP, -0.46, 0.06).blob([0, 0.41, -0.06], [0.045, 0.045, 0.045], [0.045, 0.045, 0.045], d.small).geometry(),
    tray: merge([part(cyl(0.2, 0.2, 0.02, 10), TRAY_COLOR), ...cup(0.04, 0.01, 0.02)]),
    // Held round the middle, so the fist is on the side of the cup.
    cup: merge(cup(0, -0.055, 0)),
    // Milk jug with its spout to the front.
    jug: merge([part(cyl(0.042, 0.055, 0.12, 8), JUG_COLOR), part(cyl(0.012, 0.02, 0.05, 4), JUG_COLOR, 0, 0.045, 0.045, 0, 0.6)]),
    rag: part(box(0.14, 0.03, 0.12), RAG_COLOR),
    hitbox: new Shape().box(0.6, 1.45, 0.6, [0, 0.72, 0]).geometry(),
  };
  // The hair styles: short, a bob, a bun, curls and a pony tail.
  const bob = fringed(1);
  for (const x of [-0.2, 0.2]) bob.blob([x, 0.13, 0.03], [0.045, 0.15, 0.1], [0.045, 0.15, 0.1], d.small);
  const curls = hair();
  for (let i = 0; i < d.curls; i++) {
    const down = i / (d.curls - 1);
    const out = 0.215 * Math.sqrt(1 - (0.95 - down) ** 2);
    lock(curls, [Math.sin(i * 2.4) * out, 0.375 - 0.225 * down, Math.cos(i * 2.4) * out * (1 - 0.25 * down) - 0.06 * down], [0.085, 0.08, 0.085]);
  }
  const styles = [
    fringed(1),
    lock(bob, [0, 0.08, -0.12], [0.2, 0.14, 0.11]),
    lock(fringed(-1), [0, 0.37, -0.17], [0.09, 0.085, 0.09]),
    curls,
    lock(lock(fringed(-1), [0, 0.28, -0.24], [0.05, 0.05, 0.05]), [0, 0.12, -0.28], [0.07, 0.17, 0.07], 0, 0.2),
  ];
  styles.forEach((s, i) => (parts[`hair_${i}`] = s.geometry()));
  for (const mood of MOODS) parts[`face_${mood}`] = faceGeometry(mood, d);
  loose.set(key, parts);
  return parts;
}

/** Disposes the shared geometries and materials (when the last world goes away). */
export function disposeSharedRig(): void {
  for (const parts of loose.values()) for (const g of Object.values(parts)) g.dispose();
  loose.clear();
  bodies.clear();
  for (const m of materials.values()) m.dispose();
  materials.clear();
  useHairModels([]);
  for (const m of hairMaterials.values()) m.dispose();
  hairMaterials.clear();
  BODY_MATERIAL.dispose();
  HITBOX_MATERIAL.dispose();
}

/** Never drawn; the picker raycasts it so a click near a person counts. */
const HITBOX_MATERIAL = new MeshBasicMaterial({ visible: false });

function mesh(geo: BufferGeometry, color: number): Mesh {
  const m = new Mesh(geo, materialFor(color));
  m.castShadow = true;
  return m;
}

function prop(geo: BufferGeometry): Mesh {
  const m = new Mesh(geo, SHARED_MATERIAL);
  m.castShadow = true;
  return m;
}

function pick<T>(list: readonly T[], i: number): T {
  return list[((i % list.length) + list.length) % list.length]!;
}

/** 0..1 for a look, spread evenly over any few looks in a row. */
function spread(look: number, step: number): number {
  const v = look * step;
  return v - Math.floor(v);
}

const tmpQ = new Quaternion();
const TIP_AXIS = new Vector3(1, 0, 0);

export class Character {
  readonly root = new Group();
  /** Squash-and-stretch pivot at the feet; labels and hitbox sit outside it. */
  readonly bounce = new Group();
  readonly hips: Bone;
  readonly torso: Bone;
  readonly head: Bone;
  readonly armL: Bone;
  readonly foreL: Bone;
  readonly armR: Bone;
  readonly foreR: Bone;
  readonly legL: Bone;
  readonly shinL: Bone;
  readonly legR: Bone;
  readonly shinR: Bone;
  /** The whole body, in one draw call. */
  readonly skin: SkinnedMesh;
  /** Invisible box the picker raycasts against. */
  readonly hitbox: Mesh;
  /** Group above the head that labels attach to. */
  readonly labelAnchor = new Group();
  /** Just above the hands in front of the chest, where steam rises from a drink. */
  readonly steamAnchor = new Group();
  role: CharacterRole = 'customer';
  look = 0;
  /** Uniform last dressed in; customers keep the default. */
  uniform: UniformId = DEFAULT_UNIFORM;

  private readonly bones: Bone[];
  private readonly hair: Mesh;
  private readonly hat: Mesh;
  private readonly eyes: Mesh;
  private readonly face: Mesh;
  private readonly accessory: Mesh;
  private readonly tray: Mesh;
  private readonly cup: Mesh;
  private readonly jug: Mesh;
  private readonly rag: Mesh;
  /** Colour of each slot of the body. */
  private readonly colors = new Array<number>(SLOT.apron + 1).fill(0);
  /** This character's geometry at each detail it has been drawn in: the shared buffers plus its own colours. */
  private readonly geometries: { full?: BufferGeometry; low?: BufferGeometry } = {};
  private low: boolean;
  private hatKind: HatKind = 'none';
  private persona: PersonaId | undefined;
  private angry = false;
  private mood: Mood = 'neutral';
  /** Height and width of this person, as factors. */
  private tall = 1;
  private wide = 1;

  constructor(opts: CharacterOptions) {
    this.low = opts.low ?? false;
    const g = looseParts(this.low);
    this.bones = JOINTS.map(() => new Bone());
    const b = this.bones;
    const parents = [-1, HIPS, TORSO, TORSO, ARM_L, TORSO, ARM_R, HIPS, LEG_L, HIPS, LEG_R];
    parents.forEach((p, i) => {
      const [x, y, z] = JOINTS[i]!;
      const from = JOINTS[p] ?? [0, 0, 0];
      b[i]!.position.set(x - from[0], y - from[1], z - from[2]);
      (b[p] ?? this.bounce).add(b[i]!);
    });
    [this.hips, this.torso, this.head, this.armL, this.foreL, this.armR, this.foreR, this.legL, this.shinL, this.legR, this.shinR] = b as [Bone, Bone, Bone, Bone, Bone, Bone, Bone, Bone, Bone, Bone, Bone];
    // The turn about the arm's own axis comes first, then the spread, then the lift.
    this.armL.rotation.order = 'XZY';
    this.armR.rotation.order = 'XZY';
    this.root.add(this.bounce);

    this.skin = new SkinnedMesh(this.bodyGeometry(), BODY_MATERIAL);
    this.skin.bind(new Skeleton(b, BONE_INVERSES), new Matrix4());
    this.skin.boundingSphere = BODY_SPHERE;
    this.skin.castShadow = true;
    this.bounce.add(this.skin);

    this.hair = mesh(g.hair_0!, 0);
    this.hat = mesh(g.hat_cap!, CAP_COLOR);
    this.face = prop(g.face_neutral!);
    this.eyes = prop(g.eyes!);
    this.eyes.position.y = EYE_Y;
    // Flat on the head, whose shadow covers theirs.
    this.face.castShadow = false;
    // The shadow of the head is there already; the live map of Cao draws every caster once more.
    this.hair.castShadow = false;
    this.eyes.castShadow = false;
    this.head.add(this.hair, this.hat, this.face, this.eyes);

    this.accessory = mesh(g.acc_scarf!, 0xd8457a);
    // Too small to show a shadow of its own; skipping the shadow pass keeps
    // personas from adding draw calls at high quality.
    this.accessory.castShadow = false;
    this.torso.add(this.accessory);

    // The tray rides in front of the chest between both hands.
    this.tray = prop(g.tray!);
    this.tray.position.set(0, TRAY_Y, TRAY_Z);
    this.steamAnchor.position.set(0, TRAY_Y + 0.13, TRAY_Z);
    this.torso.add(this.tray, this.steamAnchor);
    this.cup = prop(g.cup!);
    this.cup.position.set(-0.03, HAND_Y - ELBOW_Y - 0.065, 0.02);
    this.rag = prop(g.rag!);
    // Under the palm: the forearm is level while wiping, so "down" is its -z.
    this.rag.position.set(0, HAND_Y - ELBOW_Y, -0.052);
    this.foreR.add(this.cup, this.rag);
    this.jug = prop(g.jug!);
    this.jug.position.set(0.03, HAND_Y - ELBOW_Y - 0.065, 0.02);
    this.foreL.add(this.jug);

    this.hitbox = new Mesh(g.hitbox!, HITBOX_MATERIAL);
    this.root.add(this.hitbox);

    this.labelAnchor.position.y = HEAD_TOP_Y + 0.22;
    this.root.add(this.labelAnchor);

    this.setLook(opts);
    this.showProps('idle');
  }

  /** This character's geometry at the current detail, with its colours painted when it is new. */
  private bodyGeometry(): BufferGeometry {
    const key = this.low ? 'low' : 'full';
    let geo = this.geometries[key];
    if (!geo) {
      const body = bodyMesh(this.low);
      geo = new BufferGeometry();
      geo.setAttribute('position', body.position);
      geo.setAttribute('normal', body.normal);
      geo.setAttribute('skinIndex', body.skinIndex);
      geo.setAttribute('skinWeight', body.skinWeight);
      geo.setAttribute('color', new BufferAttribute(new Float32Array(body.slots.length * 3), 3));
      geo.setIndex(body.index);
      this.geometries[key] = geo;
    }
    return geo;
  }

  /** Writes the slot colours into the vertices. */
  private paint(): void {
    const { slots, bare, full } = bodyMesh(this.low);
    const geo = this.bodyGeometry();
    paintSlots(slots, this.colors, geo.getAttribute('color') as BufferAttribute);
    // The apron is the end of the index; customers stop before it.
    geo.setDrawRange(0, this.role === 'customer' ? bare : full);
  }

  /** Fewer segments (low quality) or full detail; same bones, same colours. */
  setDetail(low: boolean): void {
    if (low === this.low) return;
    this.low = low;
    this.skin.geometry = this.bodyGeometry();
    this.paint();
    this.dressLoose();
  }

  /** Points the face, the hair, the hat and the accessory at their shared geometry of the current detail; call it after useHairModels(). */
  dressLoose(): void {
    const g = looseParts(this.low);
    this.face.geometry = g[`face_${this.mood}`]!;
    this.eyes.geometry = g.eyes!;
    const covered = this.hatKind !== 'none' || (this.persona !== undefined && ACCESSORIES[this.persona].spot === 'head');
    // Low quality has no more meshes than before (#264): there a hat still hides the hair.
    this.hair.visible = !covered || !this.low;
    const style = ((this.look % HAIR_STYLES) + HAIR_STYLES) % HAIR_STYLES;
    const model = covered || this.low ? undefined : hairModels[style];
    const color = pick(HAIRS, this.look * 5 + 2);
    this.hair.geometry = model ?? g[`hair_${covered ? 'hat' : style}`]!;
    this.hair.material = model ? hairMaterialFor(color) : materialFor(color);
    if (this.hatKind !== 'none') this.hat.geometry = g[`hat_${this.hatKind}`]!;
    if (this.persona) this.accessory.geometry = g[ACCESSORIES[this.persona].geo]!;
  }

  /** Colour of a slot of the body, as last painted. */
  colorOf(slot: keyof typeof SLOT): number {
    return this.colors[SLOT[slot]]!;
  }

  /** Dresses the character for a role, look and (staff and player) uniform; reuses the shared materials. */
  setLook(opts: CharacterOptions): void {
    this.role = opts.role;
    this.look = opts.look;
    const look = opts.look;
    const customer = opts.role === 'customer';
    const uniform = (opts.uniform && uniformById(opts.uniform)) || uniformById(DEFAULT_UNIFORM)!;
    this.uniform = customer ? DEFAULT_UNIFORM : uniform.id;
    const c = this.colors;
    c[SLOT.shirt] = customer ? pick(SHIRTS, look) : uniform.shirt;
    c[SLOT.pants] = pick(PANTS, look + (customer ? 0 : 1));
    c[SLOT.skin] = pick(SKINS, look * 3 + 1);
    c[SLOT.shoe] = SHOE_COLOR;
    c[SLOT.sole] = SOLE_COLOR;
    c[SLOT.apron] = opts.role === 'customer' ? c[SLOT.shirt]! : APRON_COLORS[opts.role];
    // Reset the face to neutral; a pooled body may have left angry or smiling.
    c[SLOT.face] = c[SLOT.skin]!;
    this.angry = false;
    this.mood = 'neutral';
    this.eyes.scale.y = 1;
    this.paint();
    // For tools that look for a uniform on the page (scripts/lib/probes.mjs).
    this.skin.userData.shirt = c[SLOT.shirt];

    // The player keeps the red cap with 'classic'; any other uniform puts its own hat on everyone.
    this.hatKind = customer ? 'none' : uniform.hat;
    let hatColor = uniform.hatColor;
    if (opts.role === 'player' && this.hatKind === 'none') {
      this.hatKind = 'cap';
      hatColor = CAP_COLOR;
    }
    this.hat.visible = this.hatKind !== 'none';
    if (this.hat.visible) this.hat.material = materialFor(hatColor);

    this.persona = customer ? opts.persona : undefined;
    const acc = this.persona && ACCESSORIES[this.persona];
    if (acc) {
      this.accessory.material = materialFor(acc.color);
      this.accessory.position.set(acc.pos[0], acc.pos[1], acc.pos[2]);
      this.accessory.quaternion.identity();
      const parent = { torso: this.torso, head: this.head, handL: this.foreL, handR: this.foreR }[acc.spot];
      if (this.accessory.parent !== parent) parent.add(this.accessory);
    }
    this.accessory.visible = acc !== undefined;
    // Guests differ a little in height and width; the team is one size, for the tools it holds.
    this.tall = customer ? 0.94 + 0.12 * spread(look, 0.618) : 1;
    this.wide = customer ? 0.97 + 0.08 * spread(look, 0.382) : 1;
    this.dressLoose();
  }

  /** Red face while storming out. */
  setAngry(angry: boolean): void {
    this.setMood(angry ? 'angry' : 'neutral');
  }

  /** Swaps the brows and mouth to the mood, and flushes the face red when angry. */
  setMood(mood: Mood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    this.face.geometry = looseParts(this.low)[`face_${mood}`]!;
    const angry = mood === 'angry';
    if (angry !== this.angry) {
      this.angry = angry;
      this.colors[SLOT.face] = angry ? ANGRY_SKIN : this.colors[SLOT.skin]!;
      this.paint();
    }
  }

  /** Scales the eyes shut for a blink; `open` is 1 fully open, near 0 shut. */
  setBlink(open: number): void {
    this.eyes.scale.y = open;
  }

  get isAngry(): boolean {
    return this.angry;
  }

  /** Shows what is in the hands during `anim`; `sit` (0 stands .. 1 on the chair) puts the bag down. */
  showProps(anim: AnimName, sit = 0): void {
    const props = propsFor(anim);
    this.tray.visible = props.tray;
    this.cup.visible = props.cup;
    this.jug.visible = props.jug;
    this.rag.visible = props.rag;
    if (this.persona) this.accessory.visible = !(BAGS.has(this.persona) && sit > (this.persona === 'student' ? BACKPACK_DOWN : HAND_BAG_DOWN));
  }

  /** Copies joint angles onto the rig, the soles on the floor unless the pose sits. */
  applyPose(pose: Pose): void {
    const p = pose;
    const floor = Math.max(reach(p.legL, p.kneeL), reach(p.legR, p.kneeR));
    // On a chair everyone has the size the chair and the table are made for: people differ in the length of the legs.
    const stand = 1 - p.sit;
    const tall = 1 + (this.tall - 1) * stand;
    const wide = 1 + (this.wide - 1) * stand;
    this.hips.scale.set(wide, tall, wide);
    this.hips.position.y = (floor + (HIPS_Y - floor) * p.sit + p.hipsY) * tall;
    this.hips.position.z = SIT_FORWARD * p.sit;
    this.hips.rotation.z = p.roll;
    this.torso.rotation.set(p.lean, p.twist, -p.roll * 0.6);
    this.head.rotation.set(p.headX, p.headY, 0);
    this.armL.rotation.set(p.armLX, p.armLY, -p.armLZ);
    this.armR.rotation.set(p.armRX, -p.armRY, p.armRZ);
    this.foreL.rotation.set(-p.elbowL, 0, -p.foreLZ);
    this.foreR.rotation.set(-p.elbowR, 0, p.foreRZ);
    // The legs stay upright while the hips roll over them.
    this.legL.rotation.set(p.legL, 0, -p.roll);
    this.legR.rotation.set(p.legR, 0, -p.roll);
    this.shinL.rotation.x = p.kneeL;
    this.shinR.rotation.x = p.kneeR;
    if (this.tray.visible) this.level(this.tray, this.torso, null, 0);
    if (this.cup.visible) this.level(this.cup, this.armR, this.foreR, -p.tip);
    if (this.rag.visible) this.level(this.rag, this.armR, this.foreR, 0);
    if (this.jug.visible) this.level(this.jug, this.armL, this.foreL, p.pour);
    if (this.accessory.visible) {
      if (this.accessory.parent === this.foreL) this.level(this.accessory, this.armL, this.foreL, 0);
      else if (this.accessory.parent === this.foreR) this.level(this.accessory, this.armR, this.foreR, 0);
    }
  }

  /** Turns `held` so it stands upright whatever the bones above it do, then tips it by `tip` about x. */
  private level(held: Mesh, arm: Bone, fore: Bone | null, tip: number): void {
    tmpQ.copy(this.hips.quaternion).multiply(this.torso.quaternion);
    if (fore) tmpQ.multiply(arm.quaternion).multiply(fore.quaternion);
    held.quaternion.setFromAxisAngle(TIP_AXIS, tip).premultiply(tmpQ.invert());
  }

  /** Scales the body around the feet and lifts it off the floor. */
  applyBounce(b: Bounce): void {
    this.bounce.scale.set(b.sx, b.sy, b.sx);
    this.bounce.position.y = b.lift;
  }

  /** Swells the chest to `size` times its rest size; the head and arms move with it but keep theirs. */
  breathe(size: number): void {
    this.torso.scale.setScalar(size);
    this.head.scale.setScalar(1 / size);
    this.armL.scale.setScalar(1 / size);
    this.armR.scale.setScalar(1 / size);
  }

  /**
   * Detaches from the scene and frees what only this character owns. Its
   * geometries share buffers with everyone, so call it only when the whole
   * world goes away.
   */
  dispose(): void {
    this.root.removeFromParent();
    this.skin.skeleton.dispose();
    this.geometries.full?.dispose();
    this.geometries.low?.dispose();
  }
}

/** Height of the tray and its distance in front of the hips. */
const TRAY_Y = 0.25;
const TRAY_Z = 0.33;

/** Height of a hip above the lowest point of its sole, for thigh angle `leg` and knee bend `knee`. */
function reach(leg: number, knee: number): number {
  const shin = leg + knee;
  const s = Math.sin(shin);
  return (HIPS_Y - KNEE_Y) * Math.cos(leg) + KNEE_Y * Math.cos(shin) + Math.max(TOE_Z * s, HEEL_Z * s);
}

/** Builds a character from the shared geometry and materials. */
export function createCharacter(opts: CharacterOptions): Character {
  return new Character(opts);
}
