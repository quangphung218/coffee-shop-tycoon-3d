// @vitest-environment jsdom
import { Plane, Raycaster, Scene, Vector2, Vector3 } from 'three';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { CameraRotateSpeed } from '../../src/save/settings';
import {
  CLICK_THRESHOLD_PX,
  CameraController,
  DEFAULT_PITCH,
  DEFAULT_YAW,
  DragTracker,
  MAX_PITCH,
  MIN_PITCH,
  MAX_ZOOM,
  MIN_ZOOM,
  ROTATE_SPEED_SCALE,
  clampPitch,
  clampZoom,
  damp,
  dampMoving,
  decayDistance,
  decayVelocity,
  edgePanInput,
  keyAction,
  orbitOffset,
  panVector,
  pinchPanDelta,
  shouldCameraHandleKey,
  zoomFromPinch,
  zoomFromWheel,
  type CameraKeyEvent,
  type CameraOptions,
} from '../../src/render/scene/camera';
import { commandForHit } from '../../src/render/scene/picking';
import { pixelRatioFor, shadowsFor } from '../../src/render/scene/renderer';
import { ShopView, layoutKey } from '../../src/render/scene/shop';
import { createNewGame } from '../../src/sim/state';
import type { GameState, UpgradeId } from '../../src/sim/types';
import { buyUpgrade, getShopLayout, nextUpgradeCost } from '../../src/sim/upgrades';
import { ensureRetention } from '../../src/sim/retention';

describe('zoom', () => {
  it('clamps to the zoom limits', () => {
    expect(clampZoom(0.1)).toBe(MIN_ZOOM);
    expect(clampZoom(99)).toBe(MAX_ZOOM);
    expect(clampZoom(1.2)).toBe(1.2);
    expect(clampZoom(5, 1, 3)).toBe(3);
  });

  it('zooms in on scroll up and out on scroll down, within limits', () => {
    expect(zoomFromWheel(1, -100)).toBeGreaterThan(1);
    expect(zoomFromWheel(1, 100)).toBeLessThan(1);
    let z = 1;
    for (let i = 0; i < 100; i++) z = zoomFromWheel(z, -500);
    expect(z).toBe(MAX_ZOOM);
    for (let i = 0; i < 100; i++) z = zoomFromWheel(z, 500);
    expect(z).toBe(MIN_ZOOM);
  });

  it('keeps the pitch between the tilt limits', () => {
    expect(clampPitch(-1)).toBeGreaterThan(0);
    expect(clampPitch(3)).toBeLessThan(Math.PI / 2);
    expect(clampPitch(DEFAULT_PITCH)).toBe(DEFAULT_PITCH);
  });
});

describe('panVector', () => {
  const out = { x: 0, z: 0 };

  it('moves away from a camera at +z when panning forward at yaw 0', () => {
    panVector(0, 0, 1, out);
    expect(out.x).toBeCloseTo(0);
    expect(out.z).toBeCloseTo(-1);
    panVector(0, 1, 0, out);
    expect(out.x).toBeCloseTo(1);
    expect(out.z).toBeCloseTo(0);
  });

  it('follows the camera yaw', () => {
    // Camera at +x looking toward -x: forward is -x, right is -z.
    panVector(Math.PI / 2, 0, 1, out);
    expect(out.x).toBeCloseTo(-1);
    expect(out.z).toBeCloseTo(0);
    panVector(Math.PI / 2, 1, 0, out);
    expect(out.x).toBeCloseTo(0);
    expect(out.z).toBeCloseTo(-1);
  });

  it('points forward away from the camera position for any yaw', () => {
    const offset = new Vector3();
    for (const yaw of [0.3, 1.7, -2.4, 5]) {
      panVector(yaw, 0, 1, out);
      orbitOffset(yaw, DEFAULT_PITCH, offset);
      expect(out.x * offset.x + out.z * offset.z).toBeLessThan(0);
    }
  });

  it('does not pan faster on diagonals', () => {
    panVector(0.7, 1, 1, out);
    expect(Math.hypot(out.x, out.z)).toBeCloseTo(1);
    panVector(0.7, 0, 0, out);
    expect(Math.hypot(out.x, out.z)).toBe(0);
  });
});

describe('edgePanInput', () => {
  const out = { right: 0, forward: 0 };

  it('pans toward the edge the pointer is near', () => {
    expect(edgePanInput(5, 300, 800, 600, 24, out)).toEqual({ right: -1, forward: 0 });
    expect(edgePanInput(795, 300, 800, 600, 24, out)).toEqual({ right: 1, forward: 0 });
    expect(edgePanInput(400, 5, 800, 600, 24, out)).toEqual({ right: 0, forward: 1 });
    expect(edgePanInput(790, 595, 800, 600, 24, out)).toEqual({ right: 1, forward: -1 });
    expect(edgePanInput(400, 300, 800, 600, 24, out)).toEqual({ right: 0, forward: 0 });
  });
});

describe('DragTracker', () => {
  it('treats a press with a small wobble as a click', () => {
    const d = new DragTracker();
    d.down(100, 100);
    expect(d.move(102, 101)).toBe(false);
    expect(d.up(103, 102)).toBe('click');
  });

  it('turns into a drag once past the threshold and stays one', () => {
    const d = new DragTracker();
    d.down(100, 100);
    expect(d.move(100 + CLICK_THRESHOLD_PX + 1, 100)).toBe(true);
    expect(d.dx).toBe(CLICK_THRESHOLD_PX + 1);
    // Coming back to the start does not make it a click again.
    expect(d.up(100, 100)).toBe('drag');
  });

  it('counts a jump between down and up as a drag', () => {
    const d = new DragTracker();
    d.down(0, 0);
    expect(d.up(40, 30)).toBe('drag');
  });

  it('ignores moves and ups without a press, and cancel drops the press', () => {
    const d = new DragTracker();
    expect(d.move(50, 50)).toBe(false);
    expect(d.up(50, 50)).toBeNull();
    d.down(0, 0);
    d.cancel();
    expect(d.up(0, 0)).toBeNull();
  });
});

describe('keyAction', () => {
  it('uses Q/E to rotate and WASD or arrows to pan by default', () => {
    expect(keyAction('KeyQ', 'qe-wasd')).toBe('rotateLeft');
    expect(keyAction('KeyE', 'qe-wasd')).toBe('rotateRight');
    expect(keyAction('KeyW', 'qe-wasd')).toBe('panForward');
    expect(keyAction('KeyA', 'qe-wasd')).toBe('panLeft');
    expect(keyAction('ArrowDown', 'qe-wasd')).toBe('panBack');
    expect(keyAction('KeyZ', 'qe-wasd')).toBeNull();
  });

  it('uses Q/A to rotate and only arrows to pan in qa-arrows mode', () => {
    expect(keyAction('KeyQ', 'qa-arrows')).toBe('rotateLeft');
    expect(keyAction('KeyA', 'qa-arrows')).toBe('rotateRight');
    expect(keyAction('KeyW', 'qa-arrows')).toBeNull();
    expect(keyAction('KeyD', 'qa-arrows')).toBeNull();
    expect(keyAction('ArrowLeft', 'qa-arrows')).toBe('panLeft');
  });
});

describe('shouldCameraHandleKey', () => {
  beforeAll(() => {
    document.body.innerHTML = `
    <canvas id="c"></canvas>
    <button id="hud">Nút</button>
    <input id="name">
    <textarea id="note"></textarea>
    <select id="pick"><option>1</option></select>
    <div id="edit" contenteditable="true"><b id="edit-in">x</b></div>
    <div class="dd"><button id="dd-btn"></button><ul role="listbox" id="list"><li role="option" id="opt">A</li></ul></div>
    <div role="tablist" id="tabs"><button role="tab" id="tab">Tab</button></div>
    <div role="menu"><button role="menuitem" id="item">Mục</button></div>`;
  });
  afterAll(() => document.body.replaceChildren());
  const key = (target: EventTarget | null, extra: Partial<CameraKeyEvent> = {}): CameraKeyEvent => ({
    defaultPrevented: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    target,
    ...extra,
  });
  const el = (id: string): Element => document.getElementById(id)!;

  it('lets keys on the page, the canvas and plain buttons move the camera', () => {
    expect(shouldCameraHandleKey(key(document.body))).toBe(true);
    expect(shouldCameraHandleKey(key(el('c')))).toBe(true);
    expect(shouldCameraHandleKey(key(el('hud')))).toBe(true);
    expect(shouldCameraHandleKey(key(el('dd-btn')))).toBe(true);
    expect(shouldCameraHandleKey(key(null))).toBe(true);
  });

  it('ignores keys the UI already handled or that carry a modifier', () => {
    expect(shouldCameraHandleKey(key(document.body, { defaultPrevented: true }))).toBe(false);
    expect(shouldCameraHandleKey(key(el('dd-btn'), { defaultPrevented: true }))).toBe(false);
    expect(shouldCameraHandleKey(key(document.body, { ctrlKey: true }))).toBe(false);
    expect(shouldCameraHandleKey(key(document.body, { metaKey: true }))).toBe(false);
    expect(shouldCameraHandleKey(key(document.body, { altKey: true }))).toBe(false);
  });

  it('ignores keys typed into fields', () => {
    for (const id of ['name', 'note', 'pick', 'edit', 'edit-in']) expect(shouldCameraHandleKey(key(el(id))), id).toBe(false);
  });

  it('ignores keys inside dropdowns, menus and tabs', () => {
    for (const id of ['list', 'opt', 'tabs', 'tab', 'item']) expect(shouldCameraHandleKey(key(el(id))), id).toBe(false);
  });
});

describe('damp', () => {
  it('approaches the target without overshooting and is frame-rate independent', () => {
    expect(damp(0, 10, 10, 0)).toBe(0);
    const one = damp(0, 10, 10, 0.1);
    expect(one).toBeGreaterThan(0);
    expect(one).toBeLessThan(10);
    expect(damp(damp(0, 10, 10, 0.05), 10, 10, 0.05)).toBeCloseTo(one);
  });

  it('follows a steadily moving target the same way at any step size', () => {
    expect(dampMoving(0, 10, 10, 6, 0.1)).toBeCloseTo(damp(0, 10, 6, 0.1));
    // Target moving at 2 units/s for 1 s, followed in 30 or 144 steps.
    const follow = (steps: number): number => {
      let c = 0;
      for (let i = 0; i < steps; i++) c = dampMoving(c, (2 * i) / steps, (2 * (i + 1)) / steps, 6, 1 / steps);
      return c;
    };
    expect(follow(30)).toBeCloseTo(follow(144), 10);
    expect(follow(144)).toBeLessThan(2);
  });
});

describe('decayVelocity', () => {
  it('fades to zero and covers the same distance in many steps as in one', () => {
    expect(decayVelocity(2, 4, 0)).toBe(2);
    expect(Math.abs(decayVelocity(2, 4, 3))).toBeLessThan(1e-4);
    let v = 2;
    let dist = 0;
    for (let i = 0; i < 144; i++) {
      dist += decayDistance(v, 4, 1 / 144);
      v = decayVelocity(v, 4, 1 / 144);
    }
    expect(dist).toBeCloseTo(decayDistance(2, 4, 1), 10);
    expect(v).toBeCloseTo(decayVelocity(2, 4, 1), 10);
    // A spin never runs further than v/k.
    expect(decayDistance(2, 4, 100)).toBeCloseTo(0.5);
  });
});

/**
 * A test canvas that is not in the document. jsdom 31.3+ has Element.setPointerCapture(), and it throws for the
 * synthetic pointers these tests send (no active pointer, element not connected). A real browser pointerdown has
 * an active pointer, so the game code keeps its optional call; the test canvas opts out of pointer capture (#200).
 */
function testCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { setPointerCapture: undefined, releasePointerCapture: undefined, hasPointerCapture: undefined });
  return canvas;
}

describe('CameraController motion', () => {
  const open: CameraController[] = [];
  afterEach(() => {
    for (const c of open.splice(0)) c.dispose();
  });

  function make(opts: CameraOptions = {}): { cam: CameraController; canvas: HTMLCanvasElement } {
    const canvas = testCanvas();
    const cam = new CameraController(canvas, { edgePan: false, reducedMotion: () => false, ...opts });
    open.push(cam);
    return { cam, canvas };
  }
  const ptr = (canvas: HTMLCanvasElement, type: string, x: number, y: number): void => {
    canvas.dispatchEvent(new MouseEvent(type, { button: 0, clientX: x, clientY: y }));
  };
  const key = (type: 'keydown' | 'keyup', code: string): void => {
    window.dispatchEvent(new KeyboardEvent(type, { code }));
  };
  function run(cam: CameraController, seconds: number, fps: number): void {
    for (let i = 0; i < Math.round(seconds * fps); i++) cam.update(1 / fps);
  }
  function pitchOf(cam: CameraController): number {
    const p = cam.camera.position;
    return Math.atan2(p.y, Math.hypot(p.x, p.z));
  }
  it('gives the shop over at its first view with no key held, whatever was pressed on the way in (#263)', () => {
    const { cam } = make();
    const home = cam.camera.position.clone();
    const street = { k: 0.5, doorX: 0, frame: { x: 100, y: 100, perMetre: 40 } };
    cam.setOpening(street);
    key('keydown', 'KeyQ');
    key('keydown', 'KeyD');
    run(cam, 0.5, 60);
    cam.setOpening(null);
    expect(cam.camera.position.distanceTo(home)).toBeLessThan(1e-6);
    run(cam, 1, 60);
    expect(cam.camera.position.distanceTo(home)).toBeLessThan(1e-6);
    key('keyup', 'KeyQ');
    key('keyup', 'KeyD');
  });

  /** Drags at a steady pointer speed with frames at `fps`, then lets go. */
  function flick(cam: CameraController, canvas: HTMLCanvasElement, fps: number, vx = 600, vy = 0, seconds = 1 / 3): void {
    let x = 100;
    let y = 100;
    ptr(canvas, 'pointerdown', x, y);
    x += 10;
    ptr(canvas, 'pointermove', x, y);
    for (let i = 0; i < Math.round(seconds * fps); i++) {
      x += vx / fps;
      y += vy / fps;
      ptr(canvas, 'pointermove', x, y);
      cam.update(1 / fps);
    }
    ptr(canvas, 'pointerup', x, y);
  }

  it('keeps spinning after a drag is released and slows to a stop', () => {
    const { cam, canvas } = make();
    flick(cam, canvas, 60);
    expect(cam.spinning).toBe(true);
    cam.update(1 / 60);
    const atRelease = cam.yaw;
    run(cam, 0.5, 60);
    // Dragging right turns the yaw down, and the spin carries on that way.
    expect(cam.yaw).toBeLessThan(atRelease - 0.05);
    run(cam, 4, 60);
    expect(cam.spinning).toBe(false);
    const settled = cam.yaw;
    run(cam, 1, 60);
    expect(cam.yaw).toBeCloseTo(settled, 6);
  });

  it('ends up in the same place at 30 and 144 fps', () => {
    // Durations are whole frames at both rates, so both runs cover the same time.
    const yaws = [30, 144].map((fps) => {
      const { cam, canvas } = make();
      flick(cam, canvas, fps, 600, 0, 1 / 3);
      run(cam, 0.5, fps);
      const midSpin = cam.yaw;
      run(cam, 2, fps);
      return [DEFAULT_YAW - midSpin, DEFAULT_YAW - cam.yaw];
    });
    expect(yaws[1]![1]).toBeGreaterThan(1);
    expect(Math.abs(yaws[0]![0]! - yaws[1]![0]!)).toBeLessThan(0.01);
    expect(Math.abs(yaws[0]![1]! - yaws[1]![1]!)).toBeLessThan(0.01);

    const keyed = [30, 144].map((fps) => {
      const { cam } = make();
      key('keydown', 'KeyE');
      run(cam, 0.5, fps);
      const held = cam.yaw;
      key('keyup', 'KeyE');
      run(cam, 1, fps);
      return [held, cam.yaw];
    });
    expect(Math.abs(keyed[0]![0]! - keyed[1]![0]!)).toBeLessThan(0.01);
    expect(Math.abs(keyed[0]![1]! - keyed[1]![1]!)).toBeLessThan(0.01);
  });

  it('does not drift after a click, and a click stops a spin', () => {
    const { cam, canvas } = make();
    ptr(canvas, 'pointerdown', 50, 50);
    ptr(canvas, 'pointermove', 52, 51);
    ptr(canvas, 'pointerup', 52, 51);
    run(cam, 1, 60);
    expect(cam.yaw).toBeCloseTo(DEFAULT_YAW, 6);
    expect(cam.spinning).toBe(false);

    flick(cam, canvas, 60);
    expect(cam.spinning).toBe(true);
    ptr(canvas, 'pointerdown', 200, 200);
    ptr(canvas, 'pointerup', 200, 200);
    expect(cam.spinning).toBe(false);
  });

  it('has no spin after a drag with prefers-reduced-motion', () => {
    const { cam, canvas } = make({ reducedMotion: () => true });
    flick(cam, canvas, 60);
    expect(cam.spinning).toBe(false);
  });

  it('keeps the pitch inside its limits while spinning', () => {
    const { cam, canvas } = make();
    flick(cam, canvas, 60, 0, 3000);
    run(cam, 3, 60);
    expect(pitchOf(cam)).toBeLessThanOrEqual(MAX_PITCH + 1e-6);
    expect(pitchOf(cam)).toBeGreaterThan(DEFAULT_PITCH);
  });

  it('eases a held rotate key in and turns slower than before', () => {
    const { cam } = make();
    key('keydown', 'KeyE');
    run(cam, 0.1, 60);
    const early = cam.yaw - DEFAULT_YAW;
    run(cam, 1.9, 60);
    const total = cam.yaw - DEFAULT_YAW;
    key('keyup', 'KeyE');
    // The first tenth of a second turns well under a tenth of the steady rate.
    expect(early).toBeLessThan(0.1 * 1.08 * 0.5);
    // About 40% slower than the old 1.8 rad/s.
    expect(total).toBeLessThan(2 * 1.8 * 0.65);
    expect(total).toBeGreaterThan(0);
  });

  it('turns slow < normal < fast for the same drag and key hold', () => {
    const speeds: CameraRotateSpeed[] = ['slow', 'normal', 'fast'];
    const dragged = speeds.map((rotateSpeed) => {
      const { cam, canvas } = make({ rotateSpeed, reducedMotion: () => true });
      flick(cam, canvas, 60);
      run(cam, 2, 60);
      return DEFAULT_YAW - cam.yaw;
    });
    expect(dragged[0]).toBeGreaterThan(0);
    expect(dragged[0]).toBeLessThan(dragged[1]!);
    expect(dragged[1]).toBeLessThan(dragged[2]!);
    expect(ROTATE_SPEED_SCALE.slow).toBeLessThan(ROTATE_SPEED_SCALE.normal);

    const keyed = speeds.map((speed) => {
      const { cam } = make();
      cam.setRotateSpeed(speed);
      key('keydown', 'KeyQ');
      run(cam, 1, 60);
      key('keyup', 'KeyQ');
      return DEFAULT_YAW - cam.yaw;
    });
    expect(keyed[0]).toBeGreaterThan(0);
    expect(keyed[0]).toBeLessThan(keyed[1]!);
    expect(keyed[1]).toBeLessThan(keyed[2]!);
  });
});

describe('pinch helpers (#77)', () => {
  it('zooms by the change in finger gap, within the limits', () => {
    expect(zoomFromPinch(1, 100, 200)).toBeCloseTo(2);
    expect(zoomFromPinch(1, 200, 100)).toBe(MIN_ZOOM);
    expect(zoomFromPinch(2, 100, 1000)).toBe(MAX_ZOOM);
    expect(zoomFromPinch(1, 200, 100, 0.3)).toBeCloseTo(0.5);
    // A zero gap (both fingers on one spot) changes nothing.
    expect(zoomFromPinch(1.2, 0, 100)).toBe(1.2);
    expect(zoomFromPinch(1.2, 100, 0)).toBe(1.2);
  });

  it('moves the centre against the fingers so the ground follows them', () => {
    const out = { x: 0, z: 0 };
    // Camera at +z (yaw 0) looking straight down: right is +x, forward is -z.
    pinchPanDelta(0, Math.PI / 2, 10, 0, 0.1, out);
    expect(out.x).toBeCloseTo(-1);
    expect(out.z).toBeCloseTo(0);
    pinchPanDelta(0, Math.PI / 2, 0, 10, 0.1, out);
    expect(out.x).toBeCloseTo(0);
    expect(out.z).toBeCloseTo(-1);
    // A tilted view covers more ground per px up the screen.
    pinchPanDelta(0, Math.PI / 6, 0, 10, 0.1, out);
    expect(out.z).toBeCloseTo(-2);
  });
});

describe('CameraController touch (#77)', () => {
  const open: CameraController[] = [];
  afterEach(() => {
    for (const c of open.splice(0)) c.dispose();
  });

  function make(opts: CameraOptions = {}): { cam: CameraController; canvas: HTMLCanvasElement; clicks: number[][] } {
    const canvas = testCanvas();
    Object.defineProperty(canvas, 'clientWidth', { value: 390 });
    Object.defineProperty(canvas, 'clientHeight', { value: 844 });
    const clicks: number[][] = [];
    const cam = new CameraController(canvas, { edgePan: false, reducedMotion: () => false, onClick: (x, y) => clicks.push([x, y]), ...opts });
    cam.setAspect(390 / 844);
    open.push(cam);
    return { cam, canvas, clicks };
  }
  /** A touch pointer event: pointerId and isPrimary go on a MouseEvent, the same shape the controller reads from a PointerEvent. */
  const touch = (canvas: HTMLCanvasElement, type: string, id: number, x: number, y: number, isPrimary = false): void => {
    const e = new MouseEvent(type, { button: 0, clientX: x, clientY: y });
    Object.defineProperty(e, 'pointerId', { value: id });
    Object.defineProperty(e, 'isPrimary', { value: isPrimary });
    canvas.dispatchEvent(e);
  };
  function run(cam: CameraController, seconds: number): void {
    for (let i = 0; i < Math.round(seconds * 60); i++) cam.update(1 / 60);
  }
  /** Two fingers down around (cx, cy) `gap` px apart, moved in 15 steps to `gap2` apart around (cx2, cy2). */
  function pinch(canvas: HTMLCanvasElement, gap: number, gap2: number, cx = 195, cy = 400, cx2 = cx, cy2 = cy, lift = true): void {
    touch(canvas, 'pointerdown', 1, cx - gap / 2, cy, true);
    touch(canvas, 'pointerdown', 2, cx + gap / 2, cy);
    for (let i = 1; i <= 15; i++) {
      const g = gap + ((gap2 - gap) * i) / 15;
      const x = cx + ((cx2 - cx) * i) / 15;
      const y = cy + ((cy2 - cy) * i) / 15;
      touch(canvas, 'pointermove', 1, x - g / 2, y);
      touch(canvas, 'pointermove', 2, x + g / 2, y);
    }
    if (!lift) return;
    touch(canvas, 'pointerup', 1, cx2 - gap2 / 2, cy2);
    touch(canvas, 'pointerup', 2, cx2 + gap2 / 2, cy2);
  }

  it('zooms the camera with a pinch, without turning it or clicking', () => {
    const { cam, canvas, clicks } = make();
    pinch(canvas, 100, 340);
    run(cam, 2);
    expect(cam.camera.zoom).toBeGreaterThan(2);
    expect(cam.yaw).toBeCloseTo(DEFAULT_YAW, 6);
    expect(cam.spinning).toBe(false);
    expect(clicks).toEqual([]);
    pinch(canvas, 100, 2000);
    run(cam, 3);
    expect(cam.camera.zoom).toBeCloseTo(MAX_ZOOM, 3);
  });

  it('pinches out as far as minZoom, so a grown shop fits a phone', () => {
    const { cam, canvas } = make();
    // A wide grown shop: minZoom drops below MIN_ZOOM on a portrait phone.
    cam.setBounds(-14, 14, -12, 12);
    expect(cam.minZoom).toBeLessThan(MIN_ZOOM);
    for (let i = 0; i < 4; i++) pinch(canvas, 300, 60);
    run(cam, 3);
    expect(cam.camera.zoom).toBeCloseTo(cam.minZoom, 3);
  });

  /** The point on the ground (y = 0) under canvas pixel (x, y). */
  function groundAt(cam: CameraController, x: number, y: number): Vector3 {
    cam.camera.updateMatrixWorld();
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2((x / 390) * 2 - 1, 1 - (y / 844) * 2), cam.camera);
    return ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), 0), new Vector3())!;
  }
  /** Canvas pixel where world point `p` is drawn. */
  function screenOf(cam: CameraController, p: Vector3): { x: number; y: number } {
    cam.camera.updateMatrixWorld();
    const v = p.clone().project(cam.camera);
    return { x: ((v.x + 1) / 2) * 390, y: ((1 - v.y) / 2) * 844 };
  }

  it('pans with a two-finger drag, within the shop bounds plus margin', () => {
    const { cam, canvas } = make();
    cam.setBounds(-5, 5, -5, 5);
    run(cam, 0.1);
    // A diagonal drag, so a flipped sign on either screen axis shows.
    const grabbed = groundAt(cam, 195, 400);
    pinch(canvas, 120, 120, 195, 400, 275, 470);
    run(cam, 2);
    expect(cam.camera.zoom).toBeCloseTo(1, 3);
    expect(cam.yaw).toBeCloseTo(DEFAULT_YAW, 6);
    const moved = cam.center;
    expect(Math.hypot(moved.x, moved.z)).toBeGreaterThan(1);
    // The ground the fingers grabbed is still under their midpoint.
    const now = screenOf(cam, grabbed);
    expect(Math.abs(now.x - 275)).toBeLessThanOrEqual(3);
    expect(Math.abs(now.y - 470)).toBeLessThanOrEqual(3);
    // Far drags stop at the bounds (shop ± 6) like the keys.
    for (let i = 0; i < 20; i++) pinch(canvas, 120, 120, 50, 100, 350, 800);
    run(cam, 2);
    const c = cam.center;
    expect(c.x).toBeGreaterThanOrEqual(-11 - 1e-6);
    expect(c.x).toBeLessThanOrEqual(11 + 1e-6);
    expect(c.z).toBeGreaterThanOrEqual(-11 - 1e-6);
    expect(c.z).toBeLessThanOrEqual(11 + 1e-6);
    expect(Math.max(Math.abs(c.x), Math.abs(c.z))).toBeCloseTo(11, 3);
  });

  it('zooms to the pointer: the ground under it stays there, in and out, and nothing moves at the limits (QA-008)', () => {
    const { cam, canvas } = make();
    cam.setBounds(-14, 14, -12, 12);
    run(cam, 1);
    const wheel = (x: number, y: number, deltaY: number): void => void canvas.dispatchEvent(new WheelEvent('wheel', { clientX: x, clientY: y, deltaY, cancelable: true }));
    const at = { x: 260, y: 300 };
    const under = groundAt(cam, at.x, at.y);
    for (const deltaY of [-240, 120]) {
      wheel(at.x, at.y, deltaY);
      // On the way too, not only at the end.
      for (let i = 0; i < 90; i++) {
        run(cam, 1 / 60);
        const now = screenOf(cam, under);
        expect(Math.hypot(now.x - at.x, now.y - at.y), `frame ${i} of ${deltaY}`).toBeLessThan(i < 80 ? 8 : 1);
      }
    }
    // In the middle it is a plain zoom.
    const before = cam.center;
    for (let i = 0; i < 40; i++) wheel(at.x, at.y, -400);
    run(cam, 2);
    const near = cam.center;
    expect(Math.hypot(near.x - before.x, near.z - before.z)).toBeGreaterThan(0.5);
    for (let i = 0; i < 5; i++) wheel(at.x, at.y, -400);
    run(cam, 2);
    expect(cam.center.x).toBeCloseTo(near.x, 6);
    expect(cam.center.z).toBeCloseTo(near.z, 6);
  });

  it('cuts off no house: all that can stand before or behind the camera is in its depth range (QA-002)', () => {
    const { cam } = make();
    run(cam, 1);
    const c = cam.camera;
    for (let yaw = 0; yaw < 2 * Math.PI; yaw += Math.PI / 8) {
      const look = new Vector3(-Math.sin(yaw) * Math.cos(MIN_PITCH), -Math.sin(MIN_PITCH), -Math.cos(yaw) * Math.cos(MIN_PITCH));
      const eye = look.clone().multiplyScalar(-40);
      for (const [x, y, z] of [[45, 0, 9], [-45, 0, 9], [45, 9, 32], [-45, 9, 32], [30, 0, 23], [-30, 9, 23]] as const) {
        const depth = new Vector3(x, y, z).sub(eye).dot(look);
        expect(depth).toBeGreaterThan(c.near);
        expect(depth).toBeLessThan(c.far);
      }
    }
  });

  it('ends a one-finger rotate when a second finger lands, and the last finger left does not rotate', () => {
    const { cam, canvas, clicks } = make();
    touch(canvas, 'pointerdown', 1, 100, 400, true);
    touch(canvas, 'pointermove', 1, 140, 400);
    const turned = cam.yaw;
    run(cam, 0.2);
    const before = cam.yaw;
    expect(before).toBeLessThan(turned);
    touch(canvas, 'pointerdown', 2, 300, 400);
    touch(canvas, 'pointerup', 2, 300, 400);
    // Finger 1 is still down and moves: no rotation, then no click on lift.
    for (let x = 140; x < 300; x += 20) touch(canvas, 'pointermove', 1, x, 400);
    touch(canvas, 'pointerup', 1, 300, 400);
    expect(cam.spinning).toBe(false);
    run(cam, 2);
    const settled = cam.yaw;
    run(cam, 1);
    expect(cam.yaw).toBeCloseTo(settled, 6);
    expect(clicks).toEqual([]);
  });

  it('still rotates with one finger and picks with a tap after a pinch', () => {
    const { cam, canvas, clicks } = make();
    pinch(canvas, 100, 200);
    touch(canvas, 'pointerdown', 3, 150, 300, true);
    touch(canvas, 'pointerup', 3, 151, 301);
    expect(clicks).toEqual([[151, 301]]);
    touch(canvas, 'pointerdown', 4, 100, 300, true);
    touch(canvas, 'pointermove', 4, 200, 300);
    touch(canvas, 'pointerup', 4, 200, 300);
    run(cam, 2);
    expect(cam.yaw).toBeLessThan(DEFAULT_YAW - 0.1);
  });

  it('forgets a finger whose pointerup never came once a new touch starts', () => {
    const { cam, canvas, clicks } = make();
    // Finger 1 lifts outside the page with no pointerup or pointercancel.
    touch(canvas, 'pointerdown', 1, 100, 300, true);
    touch(canvas, 'pointerdown', 5, 150, 300, true);
    touch(canvas, 'pointerup', 5, 150, 300);
    expect(clicks).toEqual([[150, 300]]);
    touch(canvas, 'pointerdown', 6, 100, 300, true);
    touch(canvas, 'pointermove', 6, 200, 300);
    touch(canvas, 'pointerup', 6, 200, 300);
    run(cam, 2);
    expect(cam.yaw).toBeLessThan(DEFAULT_YAW - 0.1);
  });

  it('drops a cancelled finger from the pinch', () => {
    const { cam, canvas, clicks } = make();
    touch(canvas, 'pointerdown', 1, 100, 300, true);
    touch(canvas, 'pointerdown', 2, 200, 300);
    touch(canvas, 'pointercancel', 2, 200, 300);
    touch(canvas, 'pointercancel', 1, 100, 300);
    touch(canvas, 'pointerdown', 3, 100, 300, false);
    touch(canvas, 'pointerup', 3, 100, 300);
    expect(clicks).toEqual([[100, 300]]);
    run(cam, 1);
    expect(cam.camera.zoom).toBeCloseTo(1, 6);
  });

  it('does not edge-pan while fingers rest near the edge', () => {
    const { cam, canvas } = make({ edgePan: true });
    pinch(canvas, 360, 360, 195, 400, 195, 400, false);
    run(cam, 2);
    const c = cam.center;
    expect(Math.hypot(c.x, c.z)).toBeLessThan(1e-6);
  });
});

describe('renderer quality', () => {
  it('caps the pixel ratio per quality and has no shadows on low', () => {
    expect(pixelRatioFor('low', 3)).toBe(1);
    expect(pixelRatioFor('medium', 3)).toBe(1.5);
    expect(pixelRatioFor('high', 3)).toBe(2);
    expect(pixelRatioFor('high', 1)).toBe(1);
    expect(shadowsFor('high')).toBe(true);
    // #264: a still map at medium (tests/render/ground.test.ts).
    expect(shadowsFor('medium')).toBe(true);
    expect(shadowsFor('low')).toBe(false);
  });
});

function rich(): GameState {
  const s = createNewGame('A', 'normal', 1);
  s.money = 100_000_000;
  ensureRetention(s).tickets = 1000;
  return s;
}

function buy(s: GameState, id: UpgradeId, levels = 1): void {
  for (let i = 0; i < levels && nextUpgradeCost(s, id) !== null; i++) expect(buyUpgrade(s, id).ok).toBe(true);
}

describe('ShopView', () => {
  it('builds the furniture from getShopLayout', () => {
    const s = rich();
    const shop = new ShopView(new Scene());
    expect(shop.update(s, 0, 0, 0)).toBe(true);
    const layout = getShopLayout(s);
    const counts = shop.counts();
    expect(counts.tables).toBe(layout.tables.length);
    expect(counts.chairs).toBe(layout.totalSeats);
    expect(counts.machines).toBe(layout.machines.length);
    expect(counts.parasols).toBe(0);
    expect(counts.decor).toBe(0);
    // Same layout next frame: nothing rebuilt.
    expect(shop.update(s, 0.016, 0.016, 0)).toBe(false);
    shop.dispose();
  });

  it('follows upgrades without rebuilding when nothing changed', () => {
    const s = rich();
    const shop = new ShopView(new Scene());
    shop.update(s, 0, 0, 0);
    const key = layoutKey(s);
    buy(s, 'outdoor_seating', 2);
    buy(s, 'expand_area', 2);
    buy(s, 'tables', 6);
    buy(s, 'fast_machine', 3);
    buy(s, 'plants', 3);
    buy(s, 'lights', 2);
    expect(layoutKey(s)).not.toBe(key);
    expect(shop.update(s, 1, 0.016, 0)).toBe(true);
    const layout = getShopLayout(s);
    const counts = shop.counts();
    expect(counts.tables).toBe(layout.tables.length);
    expect(counts.chairs).toBe(layout.totalSeats);
    expect(counts.parasols).toBe(layout.tables.filter((t) => t.zone === 'outdoor').length);
    expect(counts.machines).toBe(4);
    expect(counts.decor).toBe(5);
    expect(shop.extent.maxX).toBeGreaterThan(layout.indoor.maxX);
    shop.dispose();
  });

  it('shows cash and dirty cups on tables', () => {
    const s = rich();
    const shop = new ShopView(new Scene());
    s.tables[0]!.cash = 30_000;
    s.tables[1]!.trash = 5;
    shop.update(s, 0, 0, 0);
    expect(shop.counts().coins).toBe(1);
    expect(shop.counts().cups).toBe(3);
    s.tables[0]!.cash = 0;
    s.tables[1]!.trash = 1;
    shop.update(s, 0.1, 0.1, 0);
    expect(shop.counts().coins).toBe(0);
    expect(shop.counts().cups).toBe(1);
    shop.dispose();
  });
});

describe('commandForHit', () => {
  it('collects cash first, then cleans, on a table click', () => {
    const s = rich();
    const t = s.tables[0]!;
    expect(commandForHit(s, { kind: 'table', tableId: t.id })).toBeNull();
    t.trash = 2;
    expect(commandForHit(s, { kind: 'table', tableId: t.id })).toEqual({ type: 'clean_table', tableId: t.id });
    t.cash = 25_000;
    expect(commandForHit(s, { kind: 'table', tableId: t.id })).toEqual({ type: 'collect_cash', tableId: t.id });
    expect(commandForHit(s, { kind: 'trash', tableId: t.id })).toEqual({ type: 'clean_table', tableId: t.id });
    expect(commandForHit(s, { kind: 'table', tableId: 99_999 })).toBeNull();
  });

  it('brews the oldest pending order not already queued on a machine click', () => {
    const s = rich();
    expect(commandForHit(s, { kind: 'machine' })).toBeNull();
    s.orders.push(
      { id: 501, customerId: 1, itemId: 'latte', status: 'brewing', remaining: 2, staffId: null },
      { id: 502, customerId: 2, itemId: 'espresso', status: 'pending', remaining: 2, staffId: null },
      { id: 503, customerId: 3, itemId: 'mocha', status: 'pending', remaining: 3, staffId: null },
    );
    expect(commandForHit(s, { kind: 'machine' })).toEqual({ type: 'brew', orderId: 502 });
    s.playerTasks.push({ kind: 'brew', targetId: 502, remaining: 2 });
    expect(commandForHit(s, { kind: 'machine' })).toEqual({ type: 'brew', orderId: 503 });
  });
});
