// @vitest-environment jsdom
import { Vector3 } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { CameraController, DEFAULT_ZOOM, MAX_ZOOM, homeZoom } from '../../src/render/scene/camera';

// UX-502: on a phone held sideways the camera kept the portrait's world
// height, so a customer stood about 10–15 px tall. A short landscape screen
// now starts zoomed in so a customer is at least 44 px tall (WCAG 2.5.5).

/** Customer hitbox height in world units (rig.ts: box 0.6 × 1.45 × 0.6). */
const CUSTOMER_HEIGHT = 1.45;
const TARGET = 44;

const open: CameraController[] = [];
afterEach(() => {
  for (const c of open.splice(0)) c.dispose();
});

function make(w: number, h: number): CameraController {
  const cam = new CameraController(document.createElement('canvas'), { edgePan: false, reducedMotion: () => true });
  cam.setViewport(w, h);
  cam.setBounds(-5, 5, -7, 7);
  cam.reset(true);
  open.push(cam);
  return cam;
}

/** On-screen height in CSS px of a customer standing at the orbit centre. */
function customerPx(cam: CameraController, h: number): number {
  cam.camera.updateMatrixWorld();
  const feet = new Vector3(0, 0, 0).project(cam.camera);
  const head = new Vector3(0, CUSTOMER_HEIGHT, 0).project(cam.camera);
  return ((head.y - feet.y) / 2) * h;
}

describe('UX-502 home zoom on a short landscape screen', () => {
  it.each([
    [844, 390],
    [667, 375],
    [932, 430],
  ])('%i×%i: a customer is at least 44 px tall after the first layout and after reset', (w, h) => {
    const cam = make(w, h);
    expect(cam.camera.zoom).toBeCloseTo(homeZoom(w, h), 6);
    expect(customerPx(cam, h)).toBeGreaterThanOrEqual(TARGET);
    cam.rotate(1);
    cam.reset(true);
    expect(customerPx(cam, h)).toBeGreaterThanOrEqual(TARGET);
  });

  it('a very short screen is held at MAX_ZOOM', () => {
    expect(homeZoom(568, 320)).toBe(MAX_ZOOM);
    expect(make(568, 320).camera.zoom).toBe(MAX_ZOOM);
  });

  it.each([
    [390, 844],
    [1280, 720],
    [1280, 800],
    [1440, 900],
    [600, 600],
  ])('%i×%i keeps zoom 1 (portrait, desktop, square)', (w, h) => {
    expect(homeZoom(w, h)).toBe(DEFAULT_ZOOM);
    expect(make(w, h).camera.zoom).toBe(DEFAULT_ZOOM);
  });

  it('turning the phone keeps the zoom the player picked, relative to the home zoom', () => {
    const canvas = document.createElement('canvas');
    const cam = new CameraController(canvas, { edgePan: false, reducedMotion: () => true });
    open.push(cam);
    cam.setViewport(390, 844);
    cam.reset(true);
    const settle = (): void => {
      for (let i = 0; i < 240; i++) cam.update(0.05);
    };
    // Zoom in by 1.1 with the wheel: zoomFromWheel is zoom × exp(−deltaY × 0.0015).
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -Math.log(1.1) / 0.0015, cancelable: true }));
    settle();
    const picked = cam.camera.zoom;
    expect(picked).toBeCloseTo(1.1, 3);
    cam.setViewport(844, 390);
    settle();
    expect(cam.camera.zoom).toBeCloseTo(Math.min(MAX_ZOOM, picked * homeZoom(844, 390)), 3);
    cam.setViewport(390, 844);
    settle();
    expect(cam.camera.zoom).toBeCloseTo(picked, 3);
  });
});
