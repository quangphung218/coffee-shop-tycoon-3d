import type { PersonaId } from '../../sim/types';

/**
 * Code-driven character animations. poseFor() is a pure function of the
 * animation and its phase, so every pose can be tested without three.
 *
 * Angles are radians. Arms and legs swing around x (positive = toward the
 * back, negative = forward); arm z spreads the arm sideways (outward is
 * positive on both sides), arm y turns it about its own length (positive
 * brings a bent forearm in front of the chest). Elbows and knees only bend
 * one way, with positive values.
 */

/** The six animations from the spec, plus a few extra standing and seated poses. */
export type AnimName =
  | 'idle'
  | 'walk'
  | 'carry_tray'
  | 'serve'
  | 'clean'
  | 'angry_leave'
  | 'queue'
  | 'drink'
  | 'sit'
  | 'work'
  | 'wave'
  | 'brew'
  | 'handoff'
  | 'impatient';

/** Face expression; the rig swaps the brows and mouth to match. */
export type Mood = 'happy' | 'neutral' | 'impatient' | 'angry' | 'sad';

export const SPEC_ANIMS: readonly AnimName[] = ['idle', 'walk', 'carry_tray', 'serve', 'clean', 'angry_leave'];
export const ALL_ANIMS: readonly AnimName[] = [...SPEC_ANIMS, 'queue', 'drink', 'sit', 'work', 'wave', 'brew', 'handoff', 'impatient'];

/** Joint angles and offsets for one frame. */
export interface Pose {
  /** Extra hips height, in metres. Standing hips follow the legs, so the soles stay on the floor. */
  hipsY: number;
  /** 0 standing (soles on the floor), 1 sitting (hips at the seat). */
  sit: number;
  /** Hips roll around z: positive lifts the R side. */
  roll: number;
  /** Torso tilt around x: positive leans forward. */
  lean: number;
  /** Torso twist around y. */
  twist: number;
  /** Head nod around x (positive looks down) and turn around y. */
  headX: number;
  headY: number;
  armLX: number;
  armLY: number;
  armLZ: number;
  armRX: number;
  armRY: number;
  armRZ: number;
  /** Elbow bend, and the forearm's swing to the side (outward is positive). */
  elbowL: number;
  elbowR: number;
  foreLZ: number;
  foreRZ: number;
  legL: number;
  legR: number;
  kneeL: number;
  kneeR: number;
  /** Tip of the cup toward the mouth, and of the milk jug away from the body; 0 is level. */
  tip: number;
  pour: number;
  /** How much each arm rests on the table, 0 to 1 (fitSeat moves a resting arm with the table top). */
  restL: number;
  restR: number;
}

const REST: Readonly<Pose> = {
  restL: 0,
  restR: 0,
  hipsY: 0,
  sit: 0,
  roll: 0,
  lean: 0,
  twist: 0,
  headX: 0,
  headY: 0,
  armLX: 0,
  armLY: 0,
  armLZ: 0.06,
  armRX: 0,
  armRY: 0,
  armRZ: 0.06,
  elbowL: 0.12,
  elbowR: 0.12,
  foreLZ: 0,
  foreRZ: 0,
  legL: 0,
  legR: 0,
  kneeL: 0,
  kneeR: 0,
  tip: 0,
  pour: 0,
};
const JOINT_KEYS = Object.keys(REST) as (keyof Pose)[];
/** Joints that move first when sitting down: the legs fold before the body settles. */
const LEG_KEYS: readonly (keyof Pose)[] = ['legL', 'legR', 'kneeL', 'kneeR'];

/** Seconds per loop of each animation (moving loops are one full stride). */
export const ANIM_PERIOD: Readonly<Record<AnimName, number>> = {
  idle: 7,
  walk: 0.8,
  carry_tray: 0.8,
  serve: 1.6,
  clean: 0.9,
  angry_leave: 0.5,
  queue: 8,
  drink: 7,
  sit: 8,
  work: 1.2,
  wave: 1.5,
  // Four beats of the brew: grind, tamp, pull, pour.
  brew: 4.8,
  handoff: 1.6,
  impatient: 5,
};

/** Animations whose loop is driven by distance walked rather than time. */
export const MOVING_ANIMS: ReadonlySet<AnimName> = new Set<AnimName>(['walk', 'carry_tray', 'angry_leave']);
/** Animations played sitting on a chair. */
export const SEATED_ANIMS: ReadonlySet<AnimName> = new Set<AnimName>(['drink', 'sit']);

/** Hips above their standing height on a chair: the seat of the trousers rests on it. */
export const SIT_DROP = -0.02;
const TAU = Math.PI * 2;

function smooth(u: number): number {
  const k = Math.min(1, Math.max(0, u));
  return k * k * (3 - 2 * k);
}

/** 0 until `a`, eases up to 1 at `b`, holds until `c`, back to 0 at `d` (parts of the loop, 0 to 1). */
function pulse(ph: number, a: number, b: number, c: number, d: number): number {
  return smooth((ph - a) / (b - a)) * (1 - smooth((ph - c) / (d - c)));
}

/** The standing rest pose, written into `out` when given. */
export function restPose(out?: Pose): Pose {
  return out ? copyPose(REST, out) : { ...REST };
}

export function copyPose(from: Readonly<Pose>, out: Pose): Pose {
  for (const k of JOINT_KEYS) out[k] = from[k];
  return out;
}

/** Legs of a stride: `s` and `c` are the sine and cosine of the loop, `swing` the reach of a step. */
function stride(p: Pose, s: number, c: number, swing: number): void {
  p.legL = s * swing;
  p.legR = -s * swing;
  // The knee bends most as the leg starts to swing forward and is nearly straight under the body.
  const bend = (u: number): number => 0.12 + 0.85 * Math.max(0, u) ** 2;
  p.kneeL = bend(s * 0.45 - c * 0.893);
  p.kneeR = bend(c * 0.893 - s * 0.45);
}

/** Weight on one hip and then on the other: `side` from -1 (L) to 1 (R); the other knee gives. */
function weightOn(p: Pose, side: number): void {
  p.roll = side * 0.045;
  const l = Math.max(0, side);
  const r = Math.max(0, -side);
  p.legL = -0.12 * l;
  p.kneeL = 0.24 * l;
  p.legR = -0.12 * r;
  p.kneeR = 0.24 * r;
}

/** Moves the R arm toward lift `x`, turn `y`, spread `z` and elbow bend `elbow`, `w` from 0 to 1. */
function moveR(p: Pose, w: number, x: number, y: number, z: number, elbow: number): void {
  p.armRX += (x - p.armRX) * w;
  p.armRY += (y - p.armRY) * w;
  p.armRZ += (z - p.armRZ) * w;
  p.elbowR += (elbow - p.elbowR) * w;
}

/** The same for the L arm. */
function moveL(p: Pose, w: number, x: number, y: number, z: number, elbow: number): void {
  p.armLX += (x - p.armLX) * w;
  p.armLY += (y - p.armLY) * w;
  p.armLZ += (z - p.armLZ) * w;
  p.elbowL += (elbow - p.elbowL) * w;
}

/** On the chair, thighs forward and shins down, both hands resting on the table (its top is at 0.78 m). */
function seat(p: Pose): void {
  p.sit = 1;
  p.hipsY = SIT_DROP;
  p.lean = 0.08;
  p.headX = -0.06;
  p.legL = -Math.PI / 2 + 0.2;
  p.legR = -Math.PI / 2 + 0.17;
  p.kneeL = 1.44;
  p.kneeR = 1.36;
  moveL(p, 1, -1.3, 0.37, -0.13, 0.54);
  moveR(p, 1, -1.3, 0.37, -0.13, 0.54);
  p.restL = 1;
  p.restR = 1;
}

/** Radians a thigh swings down per metre the seat is higher, so the feet hang no higher than from the plain chair. */
const LEG_PER_METRE = 3.9;
/** Radians a resting arm turns per metre the table top moves against the shoulders. */
const ARM_PER_METRE = 3;

/**
 * Fits a seated pose, made for the plain chair and table, to a chair `seat`
 * metres and a table top `top` metres higher. Standing poses stay as they are.
 */
export function fitSeat(p: Pose, seat: number, top: number): Pose {
  p.hipsY += seat * p.sit;
  const down = LEG_PER_METRE * seat * p.sit;
  p.legL += down;
  p.legR += down;
  p.kneeL -= down;
  p.kneeR -= down;
  const up = ARM_PER_METRE * (top - seat);
  p.armLX -= up * p.restL;
  p.armRX -= up * p.restR;
  return p;
}

/**
 * Pose of `anim` at time `t` seconds into the loop (any real t; the result
 * repeats every ANIM_PERIOD). `still` (reduced motion) keeps the posture but
 * neither sways nor waves. Written into `out` when given, so a frame
 * allocates nothing.
 */
export function poseFor(anim: AnimName, t: number, out?: Pose, still = false): Pose {
  const period = ANIM_PERIOD[anim];
  const phase = Number.isFinite(t) ? (((t % period) + period) % period) / period : 0;
  const a = phase * TAU;
  const s = Math.sin(a);
  const c = Math.cos(a);
  const sway = still ? 0 : 1;
  const p = restPose(out);
  switch (anim) {
    case 'idle':
      // Stands on one hip, then on the other, and looks round to both sides; the
      // per-character phase offset (index.ts) keeps a crowd out of lockstep.
      weightOn(p, sway * (2 * pulse(phase, 0.02, 0.12, 0.5, 0.6) - 1));
      p.headY = 0.45 * pulse(phase, 0.1, 0.18, 0.4, 0.48) - 0.35 * pulse(phase, 0.62, 0.7, 0.85, 0.93);
      p.headX = 0.03;
      p.twist = p.headY * 0.12 * sway;
      p.elbowL = 0.22;
      p.elbowR = 0.26;
      break;
    case 'queue': {
      // Looks down the line and at the menu board, then thinks it over, hand to the chin.
      const side = 2 * pulse(phase, 0.04, 0.12, 0.52, 0.6) - 1;
      weightOn(p, sway * side);
      p.headY = 0.5 * pulse(phase, 0.06, 0.14, 0.26, 0.34) - 0.55 * pulse(phase, 0.36, 0.44, 0.54, 0.6);
      p.elbowL = 0.25;
      p.elbowR = 0.2;
      const chin = pulse(phase, 0.6, 0.67, 0.79, 0.85);
      moveR(p, chin, -1.06, 0.79, -0.21, 1.51);
      // The other forearm crosses under the elbow.
      moveL(p, chin, -0.5, 1.1, -0.1, 1.2);
      p.headX = 0.02 - 0.12 * chin;
      break;
    }
    case 'walk':
      stride(p, s, c, 0.52);
      p.lean = 0.07;
      p.headX = -0.05;
      p.twist = 0.13 * s;
      p.headY = -0.1 * s;
      p.roll = -0.04 * c * sway;
      p.armLX = -s * 0.5;
      p.armRX = s * 0.5;
      p.elbowL = 0.575 + 0.175 * s;
      p.elbowR = 0.575 - 0.175 * s;
      break;
    case 'carry_tray':
      // Legs walk, both hands hold the rim of the tray in front of the chest.
      stride(p, s, c, 0.42);
      holdTray(p);
      p.headX = 0.08;
      break;
    case 'serve': {
      // Holds the tray out, bends to the table, straightens up again.
      const down = 0.5 - 0.5 * c;
      holdTray(p);
      p.lean = 0.2 * down;
      p.headX = 0.12 + 0.1 * down;
      break;
    }
    case 'clean':
      // Bent over the table, right hand wipes in circles, left hand rests.
      p.lean = 0.5;
      p.headX = 0.12;
      p.twist = s * 0.08;
      p.legL = -0.18;
      p.kneeL = 0.3;
      moveR(p, 1, -1.55 + c * 0.13, 0.28, -0.16 + s * 0.2, 0.9 + c * 0.25);
      moveL(p, 1, -1.39, 0.17, -0.04, 1.18);
      break;
    case 'angry_leave':
      // Fast stomping walk, fists pumping, head down.
      stride(p, s, c, 0.7);
      p.lean = 0.18;
      p.twist = 0.12 * s;
      p.headX = 0.12 + Math.abs(s) * 0.1;
      p.headY = Math.sin(a * 2) * 0.12 * sway;
      p.armLX = -s * 0.75;
      p.armRX = s * 0.75;
      p.armLZ = p.armRZ = 0.24;
      p.elbowL = 1.25 + 0.2 * s;
      p.elbowR = 1.25 - 0.2 * s;
      break;
    case 'sit': {
      // Waits at the table: looks to both sides, then rests the chin on a hand.
      seat(p);
      const chin = pulse(phase, 0.55, 0.63, 0.75, 0.82);
      moveR(p, chin, -1.29, 0.91, -0.03, 1.7);
      p.restR = 1 - chin;
      p.headY = 0.4 * pulse(phase, 0.06, 0.14, 0.26, 0.34) - 0.35 * pulse(phase, 0.36, 0.42, 0.48, 0.54);
      p.headX += 0.05 * Math.sin(a * 2) * sway;
      break;
    }
    case 'drink': {
      // Lifts the cup, sips with the head back, puts it down and talks.
      seat(p);
      const lift = pulse(phase, 0.06, 0.2, 0.34, 0.5);
      const sip = pulse(phase, 0.2, 0.24, 0.32, 0.36);
      const talk = pulse(phase, 0.6, 0.66, 0.84, 0.9);
      moveR(p, 1, -1.2, 0.35, 0, 0.8);
      moveR(p, lift, -2.05, 1.07, -0.03, 0.86);
      p.restR = 1 - lift;
      p.tip = 0.75 * sip;
      p.headX = -0.06 - 0.16 * sip + talk * 0.06 * Math.sin(a * 9) * sway;
      p.headY = talk * 0.12 * Math.sin(a * 4) * sway;
      // The free hand talks along.
      p.elbowL += talk * (0.3 + 0.12 * Math.sin(a * 7) * sway);
      break;
    }
    case 'work':
      // Hands busy in front, counting cash from one into the other.
      p.lean = 0.08;
      p.headX = 0.2;
      p.headY = s * 0.08;
      moveL(p, 1, -0.6, 0.67, -0.19, 1.24);
      moveR(p, 1, -0.75 - Math.max(0, c) * 0.1, 0.82 + s * 0.15, -0.09, 1.29 + s * 0.15);
      break;
    case 'wave':
      // Handing out flyers: right arm up and waving, left arm holds the stack.
      p.armRZ = 2.3;
      p.elbowR = 0.15;
      p.foreRZ = s * 0.45 * sway;
      p.armLX = -0.5;
      p.armLY = 0.35;
      p.elbowL = 1.2;
      p.headY = s * 0.1 * sway;
      weightOn(p, 0.6 * sway);
      break;
    case 'brew': {
      // One loop is four moves: press the grounds twice, wait for the shot, pour the milk.
      const press = pulse(phase, 0.02, 0.08, 0.1, 0.15) + pulse(phase, 0.17, 0.23, 0.25, 0.31);
      const pull = pulse(phase, 0.32, 0.4, 0.46, 0.54);
      const pour = pulse(phase, 0.52, 0.62, 0.8, 0.9);
      p.lean = 0.08 + 0.07 * press + 0.04 * pour;
      p.headX = 0.2;
      p.twist = 0.05 * Math.sin(a);
      moveR(p, 1, -0.79 + 0.12 * press - 0.45 * pull, 0.56, -0.25, 1.16 - 0.4 * press - 0.1 * pull);
      moveL(p, 1, -0.6, 0.55, -0.1, 1.15);
      moveL(p, pour, -1.0, 0.59, -0.21, 1.3);
      p.pour = pulse(phase, 0.58, 0.66, 0.78, 0.86);
      break;
    }
    case 'handoff': {
      // Offers the cup forward with both hands, gives a small bow, straightens.
      const give = 0.5 - 0.5 * c;
      p.lean = 0.12 * give;
      p.headX = 0.08 + 0.08 * give;
      moveR(p, 1, -0.67 - 0.48 * give, 0.65, -0.12 - 0.08 * give, 1.12 - 0.47 * give);
      moveL(p, 1, -0.66 - 0.45 * give, 0.7, -0.25, 0.86 - 0.36 * give);
      break;
    }
    case 'impatient': {
      // Arms folded, taps a foot, looks at the watch and sighs: a silhouette
      // that reads from the isometric camera.
      const tap = phase < 0.45 ? Math.max(0, Math.sin((phase / 0.45) * TAU * 4)) : 0;
      const watch = pulse(phase, 0.5, 0.57, 0.74, 0.8);
      const sigh = pulse(phase, 0.83, 0.88, 0.92, 0.99);
      weightOn(p, -0.8 * sway);
      p.legR = -0.12 - tap * 0.16;
      p.kneeR = 0.24 + tap * 0.18;
      moveR(p, 1, -0.5, 1.19, -0.27, 0.94);
      moveL(p, 1, -0.64, 1.18, -0.21, 1.1);
      moveL(p, watch, -1.12, 0.88, -0.09, 1.23);
      p.lean = -0.04 + 0.05 * watch + 0.07 * sigh;
      p.headX = 0.02 + 0.26 * watch + 0.18 * sigh;
      p.headY = -0.22 * watch + 0.3 * pulse(phase, 0.1, 0.18, 0.34, 0.42);
      break;
    }
  }
  return p;
}

/** Both hands under the rim of the tray (rig.ts TRAY_Y, TRAY_Z). */
function holdTray(p: Pose): void {
  moveL(p, 1, -0.73, 0.15, -0.07, 0.6);
  moveR(p, 1, -0.73, 0.15, -0.07, 0.6);
}

/** Writes a + (b - a)·w into `out` (which may be a or b): w = 0 is a, 1 is b. */
export function blendPose(a: Readonly<Pose>, b: Readonly<Pose>, w: number, out: Pose): Pose {
  const k = Math.min(1, Math.max(0, w));
  for (const j of JOINT_KEYS) out[j] = a[j] + (b[j] - a[j]) * k;
  return out;
}

/** Seconds to change from one animation to another, to sit down and to stand up. */
export const BLEND_SECONDS = 0.18;
export const SIT_SECONDS = 0.7;
export const STAND_SECONDS = 0.45;

/** Seconds the change to `to` takes for someone now `sit` on the chair (0 standing, 1 sitting): the rest of the way down or up. */
export function blendSeconds(sit: number, to: AnimName): number {
  return Math.max(BLEND_SECONDS, SEATED_ANIMS.has(to) ? (1 - sit) * SIT_SECONDS : sit * STAND_SECONDS);
}

/** How far the body bends forward on the way down to a chair and up from it. */
const SEAT_BEND = 0.12;
/** Extra bend of the elbows half way, so the hands go over the edge of the table and not through it. */
const SEAT_FOLD = 2;
/** Share of the change the upper arms stay at the sides, clear of the table. */
const SEAT_ARMS_WAIT = 0.35;

/**
 * Pose `u` (0 to 1) of the way from `from` to `to`, eased, into `out` (neither
 * of them). Onto or off a chair the body bends forward on the way; going down
 * the legs fold first and the arms reach for the table last, and getting up
 * the arms come back first.
 */
export function changePose(from: Readonly<Pose>, to: Readonly<Pose>, u: number, out: Pose): Pose {
  const k = Math.min(1, Math.max(0, u));
  blendPose(from, to, smooth(k), out);
  const seats = to.sit - from.sit;
  if (seats === 0) return out;
  const down = seats > 0;
  const legs = smooth(down ? k * 1.6 : k);
  for (const j of LEG_KEYS) out[j] = from[j] + (to[j] - from[j]) * legs;
  const arms = smooth((down ? k - SEAT_ARMS_WAIT : k) / (1 - SEAT_ARMS_WAIT));
  out.armLX = from.armLX + (to.armLX - from.armLX) * arms;
  out.armRX = from.armRX + (to.armRX - from.armRX) * arms;
  const bump = Math.abs(seats) * Math.sin(Math.PI * k);
  out.lean += SEAT_BEND * bump;
  out.elbowL += SEAT_FOLD * bump;
  out.elbowR += SEAT_FOLD * bump;
  return out;
}

/** Seconds of a guest's wave. */
export const WAVE_SECONDS = 1.5;

/** Raises the free arm (`left` or right) and waves it, `t` seconds in; nothing before 0 or after WAVE_SECONDS. */
export function addWave(p: Pose, t: number, left: boolean): Pose {
  if (!(t > 0 && t < WAVE_SECONDS)) return p;
  const u = t / WAVE_SECONDS;
  const w = pulse(u, 0, 0.2, 0.8, 1);
  const swing = 0.45 * Math.sin(u * TAU * 3);
  const mix = (v: number, to: number): number => v + (to - v) * w;
  if (left) {
    p.armLX = mix(p.armLX, 0);
    p.armLY = mix(p.armLY, 0);
    p.armLZ = mix(p.armLZ, 2.3);
    p.elbowL = mix(p.elbowL, 0.15);
    p.foreLZ = mix(p.foreLZ, swing);
  } else {
    p.armRX = mix(p.armRX, 0);
    p.armRY = mix(p.armRY, 0);
    p.armRZ = mix(p.armRZ, 2.3);
    p.elbowR = mix(p.elbowR, 0.15);
    p.foreRZ = mix(p.foreRZ, swing);
  }
  return p;
}

/** World units walked per loop of a moving animation (one full stride). */
export const STRIDE = 0.9;
/** Most stride loops per real second, so 4× speed does not turn legs into a blur. */
export const MAX_STRIDES_PER_SECOND = 3;

/**
 * Stride loops to play for `moved` world units walked in `dtReal` seconds:
 * in step with the distance, so slow walking takes slow steps and feet do
 * not slide, up to MAX_STRIDES_PER_SECOND.
 */
export function strideCycles(moved: number, dtReal: number, stride = STRIDE): number {
  return Math.max(0, Math.min(moved / stride, dtReal * MAX_STRIDES_PER_SECOND));
}

/**
 * How a customer personality carries itself while walking. Looks only: the
 * walking speed and the path stay the same for everyone, so the sim and the
 * week's results never see it.
 */
export interface Gait {
  /** World units per stride loop; shorter is quicker steps over the same ground. */
  stride: number;
  /** Scales the leg and arm swing of the walk. */
  swing: number;
  /** Added torso lean (positive forward) and head nod (positive looks down). */
  lean: number;
  head: number;
  /** Scales the hop of each step (bounceFor). */
  hop: number;
}

const PLAIN_GAIT: Gait = { stride: STRIDE, swing: 1, lean: 0, head: 0, hop: 1 };

/**
 * Office workers hurry with short steps and the head down, students bounce
 * along, connoisseurs stroll upright with the chin up, families amble.
 */
export const PERSONA_GAITS: Readonly<Record<PersonaId, Gait>> = {
  office: { stride: 0.72, swing: 0.75, lean: 0.1, head: 0.1, hop: 0.6 },
  student: { stride: 1, swing: 1.3, lean: -0.02, head: -0.04, hop: 1.7 },
  regular: PLAIN_GAIT,
  connoisseur: { stride: 1.05, swing: 0.5, lean: -0.05, head: -0.14, hop: 0.45 },
  family: { stride: 0.95, swing: 0.85, lean: 0.03, head: 0.04, hop: 0.8 },
};

/** Gait of a persona; staff, the player and customers without one walk plainly. */
export function gaitFor(persona: PersonaId | undefined): Gait {
  return persona ? PERSONA_GAITS[persona] : PLAIN_GAIT;
}

/** Animations a persona restyles: the plain walk and the two standing waits. */
const STYLED_ANIMS: ReadonlySet<AnimName> = new Set<AnimName>(['walk', 'queue', 'idle']);

/**
 * Restyles `p` (a pose of `anim` at `t` from poseFor) for a customer
 * personality, in place: the walk's swing and lean, and a standing habit while
 * waiting (office checks a phone, student bobs to music, connoisseur clasps
 * hands behind the back, family looks all around). `calm` (reduced motion)
 * keeps the posture but drops the extra movement. Any other
 * animation, or no persona, is left as it is.
 */
export function stylePose(persona: PersonaId | undefined, anim: AnimName, t: number, calm: boolean, p: Pose): Pose {
  if (!persona || !STYLED_ANIMS.has(anim)) return p;
  const g = PERSONA_GAITS[persona];
  const period = ANIM_PERIOD[anim];
  const a = Number.isFinite(t) ? ((((t % period) + period) % period) / period) * TAU : 0;
  const move = calm ? 0 : 1;
  p.lean += g.lean;
  p.headX += g.head;
  // The arm carrying a bag (rig.ts ACCESSORIES) hangs still beside it.
  if (persona === 'office') bagArm(p, 'R');
  if (persona === 'family') bagArm(p, 'L');
  if (persona === 'connoisseur') {
    // Hands clasped behind the back.
    moveL(p, 1, 0.58, -1.1, -0.3, 0.15);
    moveR(p, 1, 0.58, -1.1, -0.3, 0.15);
  }
  if (anim === 'walk') {
    p.legL *= g.swing;
    p.legR *= g.swing;
    p.kneeL *= g.swing;
    p.kneeR *= g.swing;
    if (persona === 'student' || persona === 'family') p.armRX *= g.swing;
    if (persona === 'student' || persona === 'office') p.armLX *= g.swing;
    return p;
  }
  switch (persona) {
    case 'office':
      // Reads a phone held in front, head down; glances around less.
      moveL(p, 1, -0.78, 0.58, -0.27, 1.15);
      p.headX += 0.22;
      p.headY *= 0.3;
      break;
    case 'student':
      // Leans back with the hands in the back pockets, nodding along to music.
      p.lean -= 0.05;
      moveL(p, 1, 0.75, 0.37, -0.03, 0.84);
      moveR(p, 1, 0.75, 0.37, -0.03, 0.84);
      p.headX += Math.sin(a * 8) * 0.08 * move;
      p.twist += Math.sin(a * 4) * 0.05 * move;
      break;
    case 'connoisseur':
      // Upright, studying the menu board.
      p.headY *= 0.5;
      break;
    case 'family':
      // Looks all around the room.
      p.headY *= 1 + 0.5 * move;
      p.twist = p.headY * 0.25 * move;
      break;
    default:
      break;
  }
  return p;
}

function bagArm(p: Pose, side: 'L' | 'R'): void {
  p[`arm${side}X`] = 0.05;
  p[`arm${side}Y`] = 0;
  p[`arm${side}Z`] = 0.1;
  p[`elbow${side}`] = 0.12;
}

/** Whole-body squash and stretch on top of the pose, scaled around the feet. */
export interface Bounce {
  /** Width and depth scale; 1/√sy so the volume holds. */
  sx: number;
  sy: number;
  /** Lift off the floor, in world units. */
  lift: number;
}

/** Seconds per breath of the standing bob (design/t237-cartoon motion notes). */
export const IDLE_BOUNCE_PERIOD = 1.2;
/** Share of the bounce kept at low quality or with prefers-reduced-motion. */
export const CALM_BOUNCE = 0.35;
const IDLE_SQUASH = 0.006;
const IDLE_LIFT = 0;
const HOP_HEIGHT = 0.022;
const LAND_SQUASH = 0.025;
const HOP_STRETCH = 0.015;

/** Seconds per breath of the chest, and how much it swells. */
export const BREATH_PERIOD = 3.4;
export const BREATH_SWELL = 0.02;

/** Size of the chest `time` seconds in, 1 at rest; `calm` breathes shallower. */
export function breathFor(time: number, calm: boolean): number {
  if (!Number.isFinite(time)) return 1;
  return 1 + BREATH_SWELL * (calm ? CALM_BOUNCE : 1) * (0.5 - 0.5 * Math.cos((time / BREATH_PERIOD) * TAU));
}

/**
 * Bounce of `anim`. Moving animations hop once per step from `phase` (the
 * same stride clock as poseFor) and squash on landing; standing ones bob
 * every IDLE_BOUNCE_PERIOD of `idleTime`; seated ones stay still. `calm`
 * shrinks the motion to CALM_BOUNCE. `hopScale` scales the step hop (a
 * persona's Gait.hop). Written into `out` when given.
 */
export function bounceFor(anim: AnimName, phase: number, idleTime: number, calm: boolean, out?: Bounce, hopScale = 1): Bounce {
  const k = calm ? CALM_BOUNCE : 1;
  let sy = 1;
  let lift = 0;
  if (MOVING_ANIMS.has(anim)) {
    const period = ANIM_PERIOD[anim];
    const t = Number.isFinite(phase) ? phase / period : 0;
    const kh = k * hopScale;
    // Two steps per stride: |sin| is 0 at each footfall and 1 mid-air.
    const hop = Math.abs(Math.sin(t * TAU));
    lift = hop * HOP_HEIGHT * kh;
    sy = 1 + kh * (HOP_STRETCH * hop - LAND_SQUASH * (1 - hop) ** 4);
  } else if (!SEATED_ANIMS.has(anim)) {
    const a = Number.isFinite(idleTime) ? (idleTime / IDLE_BOUNCE_PERIOD) * TAU : 0;
    // 0 → 1 → 0 over one breath: sinks by IDLE_SQUASH while the lift drops to 0.
    const d = 0.5 - 0.5 * Math.cos(a);
    sy = 1 - IDLE_SQUASH * d * k;
    lift = IDLE_LIFT * (1 - d) * k;
  }
  if (!out) return { sx: 1 / Math.sqrt(sy), sy, lift };
  out.sx = 1 / Math.sqrt(sy);
  out.sy = sy;
  out.lift = lift;
  return out;
}

/** Writes the bounce between a (w = 0) and b (w = 1) into `out`, keeping the volume. */
export function blendBounce(a: Bounce, b: Bounce, w: number, out: Bounce): Bounce {
  const k = Math.min(1, Math.max(0, w));
  out.sy = a.sy + (b.sy - a.sy) * k;
  out.lift = a.lift + (b.lift - a.lift) * k;
  out.sx = 1 / Math.sqrt(out.sy);
  return out;
}

/** Which hand props are shown during an animation. */
export interface PropSet {
  tray: boolean;
  cup: boolean;
  jug: boolean;
  rag: boolean;
}

export function propsFor(anim: AnimName): PropSet {
  return {
    tray: anim === 'carry_tray' || anim === 'serve',
    cup: anim === 'drink' || anim === 'handoff',
    jug: anim === 'brew',
    rag: anim === 'clean',
  };
}

/** Seconds between blinks and how long the lid stays shut. */
export const BLINK_PERIOD = 4;
export const BLINK_CLOSE = 0.13;
/** Vertical eye scale at the bottom of a blink (never fully zero). */
export const EYE_MIN_OPEN = 0.1;

/**
 * Eye-open scale in [EYE_MIN_OPEN, 1] at `t` seconds, shifted by `phase` so
 * neighbouring characters do not blink together. A pure function of time: one
 * quick close-open every BLINK_PERIOD, open the rest of the time.
 */
export function blinkFor(t: number, phase: number): number {
  if (!Number.isFinite(t)) return 1;
  const u = (((t + phase) % BLINK_PERIOD) + BLINK_PERIOD) % BLINK_PERIOD;
  if (u > BLINK_CLOSE) return 1;
  const k = Math.sin((u / BLINK_CLOSE) * Math.PI);
  return 1 - (1 - EYE_MIN_OPEN) * k;
}
