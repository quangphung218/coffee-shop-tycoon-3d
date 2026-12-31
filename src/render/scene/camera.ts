import { OrthographicCamera, Vector3 } from 'three';
import type { CameraKeys, CameraRotateSpeed } from '../../save/settings';

/**
 * Isometric orbit camera around the shop. The pure helpers at the top hold all
 * the maths (angles, zoom clamp, pan direction, drag vs click) so they can be
 * tested without a browser; CameraController wires them to DOM input.
 */

/** True isometric tilt: atan(1/√2) ≈ 35.26°. */
export const DEFAULT_PITCH = Math.atan(1 / Math.SQRT2);
/** Camera sits at the front-right corner, looking at the open front and right walls. */
export const DEFAULT_YAW = Math.PI / 4;
export const MIN_PITCH = 0.35;
export const MAX_PITCH = 1.3;
export const MIN_ZOOM = 0.6;
export const MAX_ZOOM = 2.5;
export const DEFAULT_ZOOM = 1;
/** Pointer travel in CSS px below which a press counts as a click. */
export const CLICK_THRESHOLD_PX = 5;
/** Distance from the canvas edge in CSS px that triggers edge-pan. */
export const EDGE_PAN_MARGIN_PX = 24;
/** World units visible vertically at zoom 1. */
const VIEW_HEIGHT = 22;
const ORBIT_DISTANCE = 40;
/** Behind the camera: at a turned view the front of a house near the edge of the picture lies there, and was cut off. */
const NEAR = -60;
/** World units per second at zoom 1. */
const PAN_SPEED = 12;
/** Radians per second while a rotate key is held, at the 'normal' speed. */
const KEY_ROTATE_SPEED = 1.08;
/** Radians per CSS px of drag, at the 'normal' speed. */
const DRAG_ROTATE_SPEED = 0.0048;
/** Multiplier on key and drag rotation for each Settings level. */
export const ROTATE_SPEED_SCALE: Readonly<Record<CameraRotateSpeed, number>> = { slow: 0.6, normal: 1, fast: 1.5 };
/** Exponential damping rates (1/s) of the rendered pose toward the target; higher snaps faster. */
const ROTATE_DAMPING = 6;
const ZOOM_DAMPING = 8;
const PAN_DAMPING = 8;
/** How fast held rotate and pan keys (and edge pan) ramp up to full speed and back down (1/s). */
const KEY_RAMP = 6;
/** Smoothing of the drag velocity estimate (1/s). */
const DRAG_VELOCITY_SMOOTHING = 20;
/** Decay of the spin left after a drag is released (1/s). */
const INERTIA_DECAY = 4;
/** Fastest spin a release may carry on, radians per second. */
const MAX_INERTIA = 4;
/** Velocities and ramped inputs below this count as stopped. */
const REST = 1e-3;
/** Longest step fed to update(), so a stalled frame does not jump the camera. */
export const MAX_CAMERA_DT = 0.1;
/** Extra room around the shop that the orbit centre may pan into. */
const BOUNDS_MARGIN = 6;
/** Room kept around the shop when zoomed all the way out: the walls and a little ground. */
const FIT_MARGIN = 1;
/** Height of the shop's walls (parts.ts WALL_HEIGHT), counted when fitting the shop on screen. */
const FIT_HEIGHT = 2.2;
/** From the middle of the door to the edge of the view, metres: half the door seen at 45°, its post and a planter. */
const DOOR_ROOM = 1;

/**
 * CSS px per world unit a short landscape screen starts at (UX-502): a
 * customer (1.45 units, rig.ts hitbox) is then 1.45 × cos(pitch) × 38 ≈ 45 px
 * tall, over the 44 px touch target, like on a 390 × 844 portrait phone.
 */
export const TOUCH_PX_PER_UNIT = 38;
/** Landscape screens up to this CSS height (a phone held sideways) get the touch home zoom. */
export const SHORT_LANDSCAPE_MAX_PX = 500;

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function clampZoom(zoom: number, min = MIN_ZOOM, max = MAX_ZOOM): number {
  return clamp(zoom, min, max);
}

/** Zoom after one wheel event; scrolling down (positive deltaY) zooms out. */
export function zoomFromWheel(zoom: number, deltaY: number, min = MIN_ZOOM, max = MAX_ZOOM): number {
  return clampZoom(zoom * Math.exp(-deltaY * 0.0015), min, max);
}

/** Zoom after a pinch whose finger gap went from `d0` to `d1` px; a zero gap changes nothing. */
export function zoomFromPinch(zoom: number, d0: number, d1: number, min = MIN_ZOOM, max = MAX_ZOOM): number {
  if (!(d0 > 0) || !(d1 > 0)) return zoom;
  return clampZoom(zoom * (d1 / d0), min, max);
}

/**
 * Orbit-centre move (world units, into `out`) for two fingers dragged `dx`,
 * `dy` CSS px: the centre moves against the fingers so the ground under them
 * follows them. `unitsPerPx` is the world size of one px on screen; up the
 * screen the ground is foreshortened by sin(pitch).
 */
export function pinchPanDelta(yaw: number, pitch: number, dx: number, dy: number, unitsPerPx: number, out: PanVec): PanVec {
  const right = -dx * unitsPerPx;
  const forward = (dy * unitsPerPx) / Math.sin(pitch);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  out.x = c * right - s * forward;
  out.z = -s * right - c * forward;
  return out;
}

/**
 * Zoom at which a `width` × `depth` ground rectangle, `height` tall, fits a
 * view of `aspect` from any yaw at `pitch`, with the orbit centre on the
 * rectangle's middle. From any yaw the rectangle spans at most its diagonal
 * across the screen, and the diagonal × sin(pitch) plus the height × cos(pitch) up it.
 */
export function fitZoom(width: number, depth: number, height: number, aspect: number, pitch = DEFAULT_PITCH): number {
  const diag = Math.hypot(width, depth);
  if (!(diag > 0) || !(aspect > 0)) return MIN_ZOOM;
  const across = (VIEW_HEIGHT * aspect) / diag;
  const up = VIEW_HEIGHT / (diag * Math.sin(pitch) + height * Math.cos(pitch));
  return Math.min(across, up);
}

/**
 * Zoom that "reset" and the first layout start from for a `width` × `height`
 * CSS px view: DEFAULT_ZOOM, except on a short landscape screen (wider than
 * tall, at most SHORT_LANDSCAPE_MAX_PX tall), where the fixed VIEW_HEIGHT made
 * people about 20 px tall; there it zooms in to TOUCH_PX_PER_UNIT, at most
 * MAX_ZOOM (UX-502). Portrait phones and desktops keep DEFAULT_ZOOM.
 */
export function homeZoom(width: number, height: number): number {
  if (!(height > 0) || !(width > height) || height > SHORT_LANDSCAPE_MAX_PX) return DEFAULT_ZOOM;
  return clampZoom((TOUCH_PX_PER_UNIT * VIEW_HEIGHT) / height, DEFAULT_ZOOM, MAX_ZOOM);
}

export function clampPitch(pitch: number): number {
  return clamp(pitch, MIN_PITCH, MAX_PITCH);
}

/** Frame-rate independent exponential approach of `current` toward `target`. */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return target + (current - target) * Math.exp(-lambda * dt);
}

/**
 * damp() toward a target that moved from `from` to `to` at a steady rate during
 * the step: the exact solution, so a turning or panning target trails by the
 * same amount at any frame rate. Same as damp() when the target did not move.
 */
export function dampMoving(current: number, from: number, to: number, lambda: number, dt: number): number {
  if (dt <= 0 || lambda <= 0) return damp(current, to, lambda, dt);
  const lag = (to - from) / dt / lambda;
  return to - lag + (current - from + lag) * Math.exp(-lambda * dt);
}

/** Velocity left after `dt` seconds of exponential decay at rate `k` (1/s). */
export function decayVelocity(v: number, k: number, dt: number): number {
  return v * Math.exp(-k * dt);
}

/**
 * Distance covered over `dt` seconds by a velocity `v` decaying at rate `k`:
 * the exact integral of decayVelocity, so many small steps add up to one big one.
 */
export function decayDistance(v: number, k: number, dt: number): number {
  return k > 0 ? (v * (1 - Math.exp(-k * dt))) / k : v * dt;
}

/** Snaps `v` to `target` once it is within REST, so eased values come to a stop. */
function settle(v: number, target: number): number {
  return Math.abs(v - target) < REST ? target : v;
}

export interface PanVec {
  x: number;
  z: number;
}

/**
 * World-space ground direction for screen-relative pan input. `right` and
 * `forward` are in [-1, 1]; forward moves the view away from the camera. The
 * result is written into `out` (no allocation) and has length ≤ 1.
 */
export function panVector(yaw: number, right: number, forward: number, out: PanVec): PanVec {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  let x = c * right - s * forward;
  let z = -s * right - c * forward;
  const len = Math.hypot(x, z);
  if (len > 1) {
    x /= len;
    z /= len;
  }
  out.x = x;
  out.z = z;
  return out;
}

/** Camera position offset from the orbit centre for a yaw/pitch at distance 1. */
export function orbitOffset(yaw: number, pitch: number, out: Vector3): Vector3 {
  const cp = Math.cos(pitch);
  return out.set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp);
}

/** Street view of #263: the shop front, seen a little from the right and from above. */
export const STREET_VIEW = { yaw: 0.3, pitch: 0.13, x: 0.5, y: 2.12, z: 6 } as const;
/** Where the page wants the door on the street: the canvas point of the view's target (CSS px) and the px a metre takes. */
export interface StreetFrame {
  x: number;
  y: number;
  perMetre: number;
}
/** What the camera shows for one moment: orbit centre, angles, px per metre and the canvas point of the centre. */
export interface CameraView extends StreetFrame {
  yaw: number;
  pitch: number;
  target: { x: number; y: number; z: number };
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * The view at progress `k` (0–1) of the way from `street` to `shop` (#263):
 * smoothstep, the pitch ahead of the rest so the camera rises over the roof
 * edge early, and closer in the middle.
 */
export function openingView(street: CameraView, shop: CameraView, k: number): CameraView {
  const t = clamp(k, 0, 1);
  const s = t * t * (3 - 2 * t);
  return {
    yaw: mix(street.yaw, shop.yaw, s),
    pitch: mix(street.pitch, shop.pitch, Math.min(1, 1.25 * s)),
    perMetre: mix(street.perMetre, shop.perMetre, s) * (1 + 0.35 * Math.sin(Math.PI * s)),
    x: mix(street.x, shop.x, s),
    y: mix(street.y, shop.y, s),
    target: { x: mix(street.target.x, shop.target.x, s), y: mix(street.target.y, shop.target.y, s), z: mix(street.target.z, shop.target.z, s) },
  };
}

export interface EdgeInput {
  right: number;
  forward: number;
}

/** Edge-pan input from the pointer position inside a w×h canvas. */
export function edgePanInput(x: number, y: number, w: number, h: number, margin: number, out: EdgeInput): EdgeInput {
  out.right = x < margin ? -1 : x > w - margin ? 1 : 0;
  out.forward = y < margin ? 1 : y > h - margin ? -1 : 0;
  return out;
}

export type CameraAction = 'rotateLeft' | 'rotateRight' | 'panForward' | 'panBack' | 'panLeft' | 'panRight';

/**
 * Key binding for a KeyboardEvent.code. 'qe-wasd': Q/E rotate, WASD or arrows
 * pan. 'qa-arrows': Q/A rotate (E still works), only the arrows pan.
 */
export function keyAction(code: string, mode: CameraKeys): CameraAction | null {
  switch (code) {
    case 'KeyQ':
      return 'rotateLeft';
    case 'KeyE':
      return 'rotateRight';
    case 'ArrowUp':
      return 'panForward';
    case 'ArrowDown':
      return 'panBack';
    case 'ArrowLeft':
      return 'panLeft';
    case 'ArrowRight':
      return 'panRight';
    case 'KeyA':
      return mode === 'qa-arrows' ? 'rotateRight' : 'panLeft';
    case 'KeyW':
      return mode === 'qa-arrows' ? null : 'panForward';
    case 'KeyS':
      return mode === 'qa-arrows' ? null : 'panBack';
    case 'KeyD':
      return mode === 'qa-arrows' ? null : 'panRight';
    default:
      return null;
  }
}

/**
 * Tells a click from a drag for one pointer press. A press becomes a drag once
 * the pointer has moved more than `threshold` px from where it went down, and
 * stays a drag even if it comes back.
 */
export class DragTracker {
  active = false;
  dragging = false;
  private startX = 0;
  private startY = 0;
  private lastX = 0;
  private lastY = 0;
  /** Movement since the previous move() call, valid while dragging. */
  dx = 0;
  dy = 0;

  constructor(private readonly threshold = CLICK_THRESHOLD_PX) {}

  down(x: number, y: number): void {
    this.active = true;
    this.dragging = false;
    this.startX = this.lastX = x;
    this.startY = this.lastY = y;
    this.dx = this.dy = 0;
  }

  /** Returns true while the press is a drag. */
  move(x: number, y: number): boolean {
    if (!this.active) return false;
    if (!this.dragging) {
      const mx = x - this.startX;
      const my = y - this.startY;
      if (mx * mx + my * my > this.threshold * this.threshold) this.dragging = true;
    }
    this.dx = x - this.lastX;
    this.dy = y - this.lastY;
    this.lastX = x;
    this.lastY = y;
    return this.dragging;
  }

  /** Ends the press: 'click' when it never turned into a drag. */
  up(x: number, y: number): 'click' | 'drag' | null {
    if (!this.active) return null;
    this.move(x, y);
    this.active = false;
    return this.dragging ? 'drag' : 'click';
  }

  cancel(): void {
    this.active = false;
    this.dragging = false;
  }
}

export interface CameraOptions {
  cameraKeys?: CameraKeys;
  rotateSpeed?: CameraRotateSpeed;
  edgePan?: boolean;
  /** Asks whether the player wants less motion (no drift after a drag); defaults to the prefers-reduced-motion media query. */
  reducedMotion?: () => boolean;
  /** Called with canvas-relative CSS px when a left press ends without dragging. */
  onClick?: (x: number, y: number) => void;
}

interface Pose {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  zoom: number;
}

/** Text fields and widgets that use arrow keys themselves (menu sổ, tabs). */
const UI_KEY_OWNERS =
  'input, select, textarea, [contenteditable]:not([contenteditable="false"]), [role="listbox"], [role="menu"], [role="tablist"], [role="option"], [role="tab"]';

export interface CameraKeyEvent {
  defaultPrevented: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  target: EventTarget | null;
}

/**
 * False when a key-down belongs to the UI: already handled (preventDefault),
 * a modifier shortcut, or typed into a field or a widget listed in
 * UI_KEY_OWNERS. Keys reach the camera from window, so without this the
 * arrows that move a dropdown or switch a report tab would also pan.
 */
export function shouldCameraHandleKey(e: CameraKeyEvent): boolean {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return false;
  const t = e.target as (Partial<Element> & { isContentEditable?: boolean }) | null;
  if (!t || typeof t.closest !== 'function') return true;
  return !t.isContentEditable && t.closest(UI_KEY_OWNERS) === null;
}

function mediaReducedMotion(): () => boolean {
  const query = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  return () => query?.matches ?? false;
}

/**
 * Orbit camera with drag-rotate (spin carries on briefly after release),
 * wheel zoom, ramped key/edge pan and damping. All motion goes through
 * damp/decay on the clamped frame step, so it looks the same at any frame rate.
 */
export class CameraController {
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, NEAR, 200);
  cameraKeys: CameraKeys;
  rotateSpeed: CameraRotateSpeed;
  edgePan: boolean;
  private readonly reducedMotion: () => boolean;
  /** Ramped key input: rotate in [-1, 1], pan right/forward. */
  private keyRotate = 0;
  private readonly panInput: EdgeInput = { right: 0, forward: 0 };
  /** Rotation from pointer moves since the last update(), radians. */
  private dragYaw = 0;
  private dragPitch = 0;
  /** Smoothed drag velocity while pressed, then the decaying spin after release (rad/s). */
  private readonly spin = { yaw: 0, pitch: 0 };
  private coasting = false;
  private readonly target: Pose;
  private readonly current: Pose;
  /** Target at the end of the previous update(), for dampMoving. */
  private readonly lastTarget: Pose;
  private readonly home = { x: 0, z: 0 };
  private readonly bounds = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };
  /** Size of the shop given to setBounds (0 before), for the zoom-out limit. */
  private readonly shopSize = { width: 0, depth: 0 };
  private zoomMin = MIN_ZOOM;
  private readonly held: Record<CameraAction, boolean> = {
    rotateLeft: false,
    rotateRight: false,
    panForward: false,
    panBack: false,
    panLeft: false,
    panRight: false,
  };
  private readonly drag = new DragTracker();
  /** Primary-button pointers that are down, by pointerId (fingers on a touch screen). */
  private readonly pressed = new Map<number, { x: number; y: number }>();
  /** True from a second finger landing until every finger is up: no rotate, no click. */
  private pinching = false;
  /** Gap and midpoint of the first two fingers at the last pinch step, CSS px. */
  private readonly pinch = { gap: 0, x: 0, y: 0 };
  private readonly pan: PanVec = { x: 0, z: 0 };
  private readonly edge: EdgeInput = { right: 0, forward: 0 };
  private readonly offset = new Vector3();
  private readonly lookAt = new Vector3();
  private pointerX = -1;
  private pointerY = -1;
  private pointerInside = false;
  private pointerIsMouse = false;
  /** The middle of the view seen from the pointer of a wheel zoom still under way, CSS px. */
  private wheelAt: { x: number; y: number } | null = null;
  private aspect = 1;
  /** homeZoom of the current view size: what reset() returns to (UX-502). */
  private homeLevel = DEFAULT_ZOOM;
  /** What setHome was given: home follows from it and the view. */
  private middle: { x: number; z: number; door: { x: number; z: number } | null } = { x: 0, z: 0, door: null };
  /** Size of the view, CSS px. */
  private readonly view = { width: 1, height: 1 };
  /** The way in from the street (#263): shown in place of the player's view, which waits. */
  private opening: { k: number; street: CameraView } | null = null;
  private readonly removers: (() => void)[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly options: CameraOptions = {},
  ) {
    this.cameraKeys = options.cameraKeys ?? 'qe-wasd';
    this.rotateSpeed = options.rotateSpeed ?? 'normal';
    this.edgePan = options.edgePan ?? true;
    this.reducedMotion = options.reducedMotion ?? mediaReducedMotion();
    this.target = { x: 0, z: 0, yaw: DEFAULT_YAW, pitch: DEFAULT_PITCH, zoom: DEFAULT_ZOOM };
    this.current = { ...this.target };
    this.lastTarget = { ...this.target };
    this.listen(canvas, 'pointerdown', this.onPointerDown);
    this.listen(canvas, 'pointermove', this.onPointerMove);
    this.listen(canvas, 'pointerup', this.onPointerUp);
    this.listen(canvas, 'pointercancel', this.onPointerCancel);
    this.listen(canvas, 'pointerleave', this.onPointerLeave);
    this.listen(canvas, 'wheel', this.onWheel, { passive: false });
    this.listen(canvas, 'contextmenu', (e) => e.preventDefault());
    this.listen(window, 'keydown', this.onKeyDown);
    this.listen(window, 'keyup', this.onKeyUp);
    this.listen(window, 'blur', this.releaseKeys);
    this.apply();
  }

  /**
   * Orbit centre used by resetCamera(), usually the middle of the shop floor.
   * With `door`, home moves sideways until the door is in the view: a grown
   * shop has its middle far from it, and a phone held upright is narrow. The
   * zoom stays, or people would be too small to tap (UX-502).
   */
  setHome(x: number, z: number, door: { x: number; z: number } | null = null): void {
    this.middle = { x, z, door };
    this.placeHome();
  }

  private placeHome(): void {
    const { x, z, door } = this.middle;
    this.home.x = x;
    this.home.z = z;
    if (!door) return;
    const c = Math.cos(DEFAULT_YAW);
    const s = Math.sin(DEFAULT_YAW);
    // How far the door is to the right, and how far it may be.
    const aside = (door.x - x) * c - (door.z - z) * s;
    const over = Math.abs(aside) + DOOR_ROOM - (VIEW_HEIGHT * this.aspect) / 2 / this.homeLevel;
    if (over <= 0) return;
    const by = Math.sign(aside) * over;
    this.home.x += by * c;
    this.home.z -= by * s;
  }

  /**
   * Ground rectangle of the shop: the orbit centre stays near it, and zooming
   * out goes far enough to see all of it (minZoom).
   */
  setBounds(minX: number, maxX: number, minZ: number, maxZ: number): void {
    this.bounds.minX = minX - BOUNDS_MARGIN;
    this.bounds.maxX = maxX + BOUNDS_MARGIN;
    this.bounds.minZ = minZ - BOUNDS_MARGIN;
    this.bounds.maxZ = maxZ + BOUNDS_MARGIN;
    this.shopSize.width = maxX - minX + 2 * FIT_MARGIN;
    this.shopSize.depth = maxZ - minZ + 2 * FIT_MARGIN;
    this.updateZoomMin();
  }

  /**
   * Furthest zoom-out: MIN_ZOOM, or less when the shop given to setBounds
   * would not fit the view at MIN_ZOOM (a grown shop on a narrow phone).
   */
  get minZoom(): number {
    return this.zoomMin;
  }

  private updateZoomMin(): void {
    const { width, depth } = this.shopSize;
    this.zoomMin = width > 0 ? Math.min(MIN_ZOOM, fitZoom(width, depth, FIT_HEIGHT, this.aspect)) : MIN_ZOOM;
    this.target.zoom = clampZoom(this.target.zoom, this.zoomMin);
  }

  /** Returns to the default angle, zoom and centre; smoothly unless `snap`. */
  reset(snap = false): void {
    const t = this.target;
    // Rotate the short way back so the reset does not spin several turns.
    const turns = Math.round((this.current.yaw - DEFAULT_YAW) / (Math.PI * 2)) * Math.PI * 2;
    this.current.yaw -= turns;
    this.lastTarget.yaw -= turns;
    t.yaw = DEFAULT_YAW;
    t.pitch = DEFAULT_PITCH;
    t.zoom = this.homeLevel;
    this.wheelAt = null;
    t.x = this.home.x;
    t.z = this.home.z;
    this.stopSpin();
    if (snap) {
      Object.assign(this.current, t);
      Object.assign(this.lastTarget, t);
      this.apply();
    }
  }

  /**
   * Shows the street, or the way from it into the shop at `k` (#263). The end
   * is the view reset() gives at the size the canvas has now, so a phone
   * turned on the way ends right. Null: that view, and the player's input again.
   */
  setOpening(at: { k: number; frame: StreetFrame; doorX: number } | null): void {
    if (at) {
      const { yaw, pitch, y, z } = STREET_VIEW;
      this.opening = { k: at.k, street: { ...at.frame, yaw, pitch, target: { x: at.doorX, y, z } } };
      this.apply();
    } else if (this.opening) {
      this.opening = null;
      this.releaseKeys();
      this.panInput.right = this.panInput.forward = this.keyRotate = 0;
      this.reset(true);
    }
  }

  /** Turns the orbit target by `dYaw` radians (damped like other input). */
  rotate(dYaw: number): void {
    this.target.yaw += dYaw;
  }

  setCameraKeys(mode: CameraKeys): void {
    this.cameraKeys = mode;
    this.releaseKeys();
  }

  setRotateSpeed(speed: CameraRotateSpeed): void {
    this.rotateSpeed = speed;
  }

  setAspect(aspect: number): void {
    this.aspect = aspect > 0 ? aspect : 1;
    this.updateZoomMin();
    this.apply();
  }

  /**
   * The view is `width` × `height` CSS px: sets the aspect and the home zoom
   * (homeZoom, UX-502). When the home zoom changes (the phone turned), the
   * zoom the player is at moves with it, so a pinch made before stays.
   */
  setViewport(width: number, height: number): void {
    const next = homeZoom(width, height);
    const ratio = next / this.homeLevel;
    this.homeLevel = next;
    this.view.width = width;
    this.view.height = height;
    this.aspect = height > 0 && width > 0 ? width / height : 1;
    this.target.zoom *= ratio;
    // The door may need another home now; a player who has not moved goes with it.
    const { x, z } = this.home;
    const atHome = this.target.x === x && this.target.z === z;
    this.placeHome();
    if (atHome && (this.home.x !== x || this.home.z !== z)) {
      this.target.x = this.current.x = this.lastTarget.x = this.home.x;
      this.target.z = this.current.z = this.lastTarget.z = this.home.z;
    }
    this.updateZoomMin();
    // No zoom animation on a turn: the rendered zoom jumps with the target.
    if (ratio !== 1) this.current.zoom = this.lastTarget.zoom = this.target.zoom;
    this.apply();
  }

  /** Current yaw of the rendered camera (radians). */
  get yaw(): number {
    return this.current.yaw;
  }

  /** Current pitch of the rendered camera (radians). */
  get pitch(): number {
    return this.current.pitch;
  }

  /** Ground point the rendered camera orbits (world x, z). */
  get center(): { x: number; z: number } {
    return { x: this.current.x, z: this.current.z };
  }

  /** True while a released drag is still spinning the camera. */
  get spinning(): boolean {
    return this.coasting;
  }

  /** Advances input and damping by `dt` seconds (clamped to MAX_CAMERA_DT) and updates the three camera. */
  update(dt: number): void {
    dt = clamp(dt, 0, MAX_CAMERA_DT);
    const t = this.target;
    const h = this.held;
    const scale = ROTATE_SPEED_SCALE[this.rotateSpeed];

    // Held rotate keys ease in and out; the yaw step is the exact integral of the ramp.
    const rot = (h.rotateRight ? 1 : 0) - (h.rotateLeft ? 1 : 0);
    const ramp = this.keyRotate - rot;
    if (rot !== 0 || ramp !== 0) t.yaw += (rot * dt + decayDistance(ramp, KEY_RAMP, dt)) * KEY_ROTATE_SPEED * scale;
    this.keyRotate = settle(rot + decayVelocity(ramp, KEY_RAMP, dt), rot);

    let right = (h.panRight ? 1 : 0) - (h.panLeft ? 1 : 0);
    let forward = (h.panForward ? 1 : 0) - (h.panBack ? 1 : 0);
    if (this.edgePan && this.pointerInside && !this.drag.active && this.pressed.size === 0) {
      edgePanInput(this.pointerX, this.pointerY, this.canvas.clientWidth, this.canvas.clientHeight, EDGE_PAN_MARGIN_PX, this.edge);
      right += this.edge.right;
      forward += this.edge.forward;
    }
    const p = this.panInput;
    p.right = settle(damp(p.right, right, KEY_RAMP, dt), right);
    p.forward = settle(damp(p.forward, forward, KEY_RAMP, dt), forward);
    if (p.right !== 0 || p.forward !== 0) {
      panVector(t.yaw, p.right, p.forward, this.pan);
      const step = (PAN_SPEED / t.zoom) * dt;
      t.x = clamp(t.x + this.pan.x * step, this.bounds.minX, this.bounds.maxX);
      t.z = clamp(t.z + this.pan.z * step, this.bounds.minZ, this.bounds.maxZ);
    }

    this.updateSpin(dt);

    const c = this.current;
    const f = this.lastTarget;
    c.x = dampMoving(c.x, f.x, t.x, PAN_DAMPING, dt);
    c.z = dampMoving(c.z, f.z, t.z, PAN_DAMPING, dt);
    c.yaw = dampMoving(c.yaw, f.yaw, t.yaw, ROTATE_DAMPING, dt);
    c.pitch = dampMoving(c.pitch, f.pitch, t.pitch, ROTATE_DAMPING, dt);
    const zoom = c.zoom;
    c.zoom = dampMoving(c.zoom, f.zoom, t.zoom, ZOOM_DAMPING, dt);
    if (dt > 0) Object.assign(f, t);
    this.followWheel(zoom);
    this.apply();
  }

  dispose(): void {
    for (const remove of this.removers) remove();
    this.removers.length = 0;
  }

  /**
   * While dragging, turns the pointer rotation since the last frame into a
   * smoothed velocity. After a release, keeps turning at that velocity as it
   * decays, with the pitch still inside its limits.
   */
  private updateSpin(dt: number): void {
    const s = this.spin;
    if (this.drag.active && this.drag.dragging) {
      if (dt > 0) {
        s.yaw = damp(s.yaw, this.dragYaw / dt, DRAG_VELOCITY_SMOOTHING, dt);
        s.pitch = damp(s.pitch, this.dragPitch / dt, DRAG_VELOCITY_SMOOTHING, dt);
        this.dragYaw = this.dragPitch = 0;
      }
      return;
    }
    if (!this.coasting) return;
    const t = this.target;
    t.yaw += decayDistance(s.yaw, INERTIA_DECAY, dt);
    const pitch = t.pitch + decayDistance(s.pitch, INERTIA_DECAY, dt);
    t.pitch = clampPitch(pitch);
    s.yaw = settle(decayVelocity(s.yaw, INERTIA_DECAY, dt), 0);
    s.pitch = t.pitch !== pitch ? 0 : settle(decayVelocity(s.pitch, INERTIA_DECAY, dt), 0);
    if (s.yaw === 0 && s.pitch === 0) this.coasting = false;
  }

  private stopSpin(): void {
    this.spin.yaw = this.spin.pitch = 0;
    this.dragYaw = this.dragPitch = 0;
    this.coasting = false;
  }

  private applyOpening({ k, street }: { k: number; street: CameraView }): void {
    const { width, height } = this.view;
    const cam = this.camera;
    const v = openingView(
      street,
      {
        yaw: DEFAULT_YAW,
        pitch: DEFAULT_PITCH,
        perMetre: (Math.max(this.homeLevel, this.zoomMin) * height) / VIEW_HEIGHT,
        x: width / 2,
        y: height / 2,
        target: { x: this.home.x, y: 0, z: this.home.z },
      },
      k,
    );
    cam.left = -v.x / v.perMetre;
    cam.right = (width - v.x) / v.perMetre;
    cam.top = v.y / v.perMetre;
    cam.bottom = -(height - v.y) / v.perMetre;
    cam.zoom = 1;
    this.lookAt.set(v.target.x, v.target.y, v.target.z);
    orbitOffset(v.yaw, v.pitch, this.offset).multiplyScalar(ORBIT_DISTANCE);
    cam.position.copy(this.lookAt).add(this.offset);
    cam.lookAt(this.lookAt);
    cam.updateProjectionMatrix();
  }

  private apply(): void {
    if (this.opening) return this.applyOpening(this.opening);
    const c = this.current;
    const cam = this.camera;
    const halfH = VIEW_HEIGHT / 2;
    cam.left = -halfH * this.aspect;
    cam.right = halfH * this.aspect;
    cam.top = halfH;
    cam.bottom = -halfH;
    cam.zoom = c.zoom;
    orbitOffset(c.yaw, c.pitch, this.offset).multiplyScalar(ORBIT_DISTANCE);
    this.lookAt.set(c.x, 0, c.z);
    cam.position.copy(this.lookAt).add(this.offset);
    cam.lookAt(this.lookAt);
    cam.updateProjectionMatrix();
  }

  private listen<K extends keyof HTMLElementEventMap>(
    el: HTMLElement | Window,
    type: K,
    fn: (e: HTMLElementEventMap[K]) => void,
    opts?: AddEventListenerOptions,
  ): void {
    el.addEventListener(type, fn as EventListener, opts);
    this.removers.push(() => el.removeEventListener(type, fn as EventListener, opts));
  }

  /** Where a mouse rests on the scene (canvas CSS px); null for a finger, during a press and off the scene. */
  get hover(): { x: number; y: number } | null {
    return this.pointerInside && this.pointerIsMouse && this.pressed.size === 0 && !this.opening ? { x: this.pointerX, y: this.pointerY } : null;
  }

  private trackPointer(e: PointerEvent | WheelEvent): void {
    this.pointerIsMouse = !('pointerType' in e) || e.pointerType === 'mouse';
    const rect = this.canvas.getBoundingClientRect();
    this.pointerX = e.clientX - rect.left;
    this.pointerY = e.clientY - rect.top;
    this.pointerInside = true;
  }

  /** Gap and midpoint of the first two pressed pointers into `this.pinch`. */
  private measurePinch(): void {
    const [a, b] = this.pressed.values();
    if (!a || !b) return;
    this.pinch.gap = Math.hypot(b.x - a.x, b.y - a.y);
    this.pinch.x = (a.x + b.x) / 2;
    this.pinch.y = (a.y + b.y) / 2;
  }

  /** Two fingers moved: zoom by the change in their gap, pan by the move of their midpoint. */
  private stepPinch(): void {
    const { gap, x, y } = this.pinch;
    this.measurePinch();
    const t = this.target;
    t.zoom = zoomFromPinch(t.zoom, gap, this.pinch.gap, this.zoomMin);
    this.wheelAt = null;
    const h = this.canvas.clientHeight;
    if (!(h > 0)) return;
    // The rendered pose (current), so the ground on screen follows the fingers while the zoom eases.
    const c = this.current;
    pinchPanDelta(c.yaw, c.pitch, this.pinch.x - x, this.pinch.y - y, VIEW_HEIGHT / (c.zoom * h), this.pan);
    t.x = clamp(t.x + this.pan.x, this.bounds.minX, this.bounds.maxX);
    t.z = clamp(t.z + this.pan.z, this.bounds.minZ, this.bounds.maxZ);
  }

  /** A pressed pointer went away (up or cancel): a pinch ends once every finger is up. */
  private release(pointerId: number): void {
    this.pressed.delete(pointerId);
    if (this.pressed.size === 0) this.pinching = false;
    else if (this.pinching) this.measurePinch();
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    this.trackPointer(e);
    if (e.button !== 0) return;
    // The first finger of a new touch: fingers whose pointerup never came are gone.
    if (e.isPrimary === true) {
      this.pressed.clear();
      this.pinching = false;
    }
    this.pressed.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.canvas.setPointerCapture?.(e.pointerId);
    // Grabbing the scene stops a spin, so a click never drifts.
    this.stopSpin();
    if (this.pressed.size >= 2) {
      // A second finger: a pinch, not a rotate or a click, until all fingers are up.
      this.drag.cancel();
      this.pinching = true;
      this.measurePinch();
      return;
    }
    if (this.pinching) return;
    this.drag.down(e.clientX, e.clientY);
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    this.trackPointer(e);
    const p = this.pressed.get(e.pointerId);
    if (p) {
      p.x = e.clientX;
      p.y = e.clientY;
    }
    if (this.pinching) {
      if (p && this.pressed.size >= 2) this.stepPinch();
      return;
    }
    if (!this.drag.move(e.clientX, e.clientY)) return;
    const t = this.target;
    const k = DRAG_ROTATE_SPEED * ROTATE_SPEED_SCALE[this.rotateSpeed];
    const dYaw = -this.drag.dx * k;
    const pitch = clampPitch(t.pitch + this.drag.dy * k);
    this.dragYaw += dYaw;
    this.dragPitch += pitch - t.pitch;
    t.yaw += dYaw;
    t.pitch = pitch;
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.trackPointer(e);
    if (this.canvas.hasPointerCapture?.(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    if (this.pinching) {
      this.release(e.pointerId);
      return;
    }
    this.pressed.delete(e.pointerId);
    const result = this.drag.up(e.clientX, e.clientY);
    if (result === 'click') this.options.onClick?.(this.pointerX, this.pointerY);
    if (result === 'drag' && !this.reducedMotion()) {
      this.spin.yaw = clamp(this.spin.yaw, -MAX_INERTIA, MAX_INERTIA);
      this.spin.pitch = clamp(this.spin.pitch, -MAX_INERTIA, MAX_INERTIA);
      this.dragYaw = this.dragPitch = 0;
      this.coasting = true;
    } else {
      this.stopSpin();
    }
  };

  private readonly onPointerCancel = (e: PointerEvent): void => {
    this.release(e.pointerId);
    this.drag.cancel();
    this.stopSpin();
  };

  private readonly onPointerLeave = (): void => {
    this.pointerInside = false;
  };

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    // Line-mode wheels (Firefox) report deltas in lines, not px.
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    this.target.zoom = zoomFromWheel(this.target.zoom, delta, this.zoomMin);
    this.trackPointer(e);
    this.wheelAt = { x: this.canvas.clientWidth / 2 - this.pointerX, y: this.canvas.clientHeight / 2 - this.pointerY };
  };

  /** Wheel zoom: the ground under the pointer stays there on every frame, as the centre goes with the zoom of that frame. */
  private followWheel(from: number): void {
    const at = this.wheelAt;
    const h = this.canvas.clientHeight;
    const { target: t, current: c, lastTarget: f, bounds: b } = this;
    if (!at || !(h > 0)) return;
    // By what each px between the pointer and the middle is worth less.
    pinchPanDelta(c.yaw, c.pitch, at.x, at.y, (VIEW_HEIGHT / h) * (1 / from - 1 / c.zoom), this.pan);
    const x = clamp(t.x + this.pan.x, b.minX, b.maxX) - t.x;
    const z = clamp(t.z + this.pan.z, b.minZ, b.maxZ) - t.z;
    for (const pose of [t, c, f]) {
      pose.x += x;
      pose.z += z;
    }
    if (Math.abs(c.zoom - t.zoom) < 1e-4) this.wheelAt = null;
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!shouldCameraHandleKey(e)) return;
    const action = keyAction(e.code, this.cameraKeys);
    if (action) this.held[action] = true;
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    // Release on any key-up, even while typing, so a key never gets stuck.
    const action = keyAction(e.code, this.cameraKeys);
    if (action) this.held[action] = false;
  };

  private readonly releaseKeys = (): void => {
    for (const key of Object.keys(this.held) as CameraAction[]) this.held[key] = false;
  };
}
