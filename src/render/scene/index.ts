import { type Object3D, Raycaster, Vector2, Vector3 } from 'three';
import type { CameraKeys, CameraRotateSpeed, Quality } from '../../save/settings';
import type { Command, GameState, StyleSlot } from '../../sim/types';
import { createActors } from '../actors';
import { HEAD_TOP_Y, hairSample, useHairModels } from '../actors/rig';
import { createStreet } from '../street';
import { AmbientView } from './ambient';
import { CameraController, type StreetFrame } from './camera';
import { createDayCycle } from './dayCycle';
import { BACK_COUNTER_HEIGHT } from './equipment';
import type { GroundShadows } from './ground';
import { HoverRing, LOOK_EVERY, hoverSpot } from './hover';
import { OpeningView, roofProgress, smooth, type OpeningPose } from './opening';
import { Picker } from './picking';
import { RenderGate } from './renderGate';
import { SHADOWS, createRenderer } from './renderer';
import { SHADOW_FADE, ShadowClock, contactsFor, shadowFade, withoutCasters } from './shadows';
import { ShopView } from './shop';
import { UpgradeFx } from './upgradeFx';

export interface WorldOptions {
  quality?: Quality;
  cameraKeys?: CameraKeys;
  cameraRotateSpeed?: CameraRotateSpeed;
  edgePan?: boolean;
  /** Force reduced motion on regardless of the OS (the "Luôn giảm" setting). */
  reducedMotion?: boolean;
}

/** Steps of World.prepare that report progress; they match ids on the loading list (src/ui/core/loadProgress.ts). */
export type PrepareStep = 'shaders' | 'labels';

export interface World {
  /**
   * Draws one frame of `state`. `alpha` is the fraction of the next sim tick
   * already elapsed (state.tickAccumulator), for interpolating movement.
   * While `state.paused` the scene is drawn only when it changes (camera
   * input, walls easing, resize, a setting); see RenderGate (#111).
   * Never modifies the state.
   */
  update(state: GameState, alpha: number): void;
  /**
   * Lays out `state`, compiles its shaders, builds every customer tag and
   * uploads it, then draws one warm-up frame (the canvas is still hidden), so
   * the first update() calls do not stall the page. Resolves once the GPU
   * has finished. `onStep` gets the 0–1 progress of each step as it moves.
   */
  prepare(state: GameState, onStep?: (id: PrepareStep, fraction: number) => void): Promise<void>;
  setQuality(quality: Quality): void;
  /**
   * Loads the Blender models (#266) and changes the shapes when they are in; call
   * when the page is idle after the scene shows. Low quality loads them once the
   * setting goes up. Without them the shapes from code stay.
   */
  loadModels(): void;
  setCameraKeys(mode: CameraKeys): void;
  setCameraRotateSpeed(speed: CameraRotateSpeed): void;
  setEdgePan(enabled: boolean): void;
  /** Force reduced motion on (true) or leave it to the OS media query (false). */
  setReducedMotion(reduce: boolean): void;
  /**
   * Draws style `id` on `slot` (wall, floor, sign, awning) without buying it,
   * for the style picker; null goes back to the chosen style. Only colours change.
   */
  setStylePreview(slot: StyleSlot, id: string | null): void;
  resetCamera(): void;
  /**
   * The shop from the street, or on the way in (#263), drawn from the next
   * update(); null: the normal view, at once. `frame` says where the page wants the door.
   */
  setOpening(pose: (OpeningPose & { frame: StreetFrame }) | null): void;
  /** Turns the camera around the shop by `dYaw` radians, e.g. the slow spin behind the main menu. */
  rotateCamera(dYaw: number): void;
  /** Reduced motion applies: forced by the setting, or the OS media query when not forced. */
  reducedMotion(): boolean;
  /**
   * Canvas point (CSS px) just over a customer's tag, the first coffee
   * machine or a table, for the day-1 serving hints and the guests' name
   * tags, or on the ground at the door; null when not drawn or behind the camera.
   * `perMetre`: CSS px a metre takes there at the current zoom, for the size of the sprites.
   */
  screenPoint(target: { kind: 'customer'; id: number } | { kind: 'machine' } | { kind: 'table'; id: number } | { kind: 'door' }): { x: number; y: number; perMetre: number } | null;
  /** Registers a handler for Commands from clicks in the scene; returns an unsubscribe function. */
  onCommand(handler: (cmd: Command) => void): () => void;
  dispose(): void;
}

/** Heights of the serving hints: above a customer's order bubble, above a machine on the back counter. */
const HINT_OVER_HEAD_Y = HEAD_TOP_Y + 0.75;
const HINT_OVER_MACHINE_Y = BACK_COUNTER_HEIGHT + 0.8;
const HINT_OVER_TABLE_Y = 1.6;
/** A named guest's line points at the ground this far out of the door, below the guest who comes in. */
const DOOR_LINE_OUT = 1;

/** Longest frame step fed to camera damping, so a background tab does not jump. */
const MAX_FRAME_DT = 0.1;

/** Builds the three.js world on the #scene canvas. The caller owns the frame loop and dispatching. */
export function createWorld(canvas: HTMLCanvasElement, options: WorldOptions = {}): World {
  const view = createRenderer(canvas, options.quality ?? 'medium');
  const shop = new ShopView(view.scene, options.quality ?? 'medium');
  const actors = createActors(view.scene, { quality: options.quality ?? 'medium', reducedMotion: options.reducedMotion ?? false });
  // Forced by the setting, or the OS media query when not forced. The street,
  // ambient and the camera read this each frame / on drag release, so toggling
  // it at runtime takes effect without rebuilding anything.
  let reducedMotionForced = options.reducedMotion ?? false;
  const motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reducedMotion = (): boolean => reducedMotionForced || (motionQuery?.matches ?? false);
  const street = createStreet(view.scene, { quality: options.quality ?? 'medium', reducedMotion });
  const dayCycle = createDayCycle(view.scene, view.sun, options.quality ?? 'medium');
  const ambient = new AmbientView(view.scene, shop, { quality: options.quality ?? 'medium', reducedMotion });
  const upgradeFx = new UpgradeFx(view.scene, shop, { quality: options.quality ?? 'medium', reducedMotion });
  /** The contact shadows, once loadGround() has them. */
  let ground: GroundShadows | null = null;
  let groundAsked = false;
  /** loadModels() was called, and the file was asked for. */
  let modelsWanted = false;
  let modelsAsked = false;
  /** False until the contact shadows are in (or did not load): no still shadow map before it, then both fade in together. */
  let shadowsReady = false;
  let shadowSeconds = 0;
  let fading = false;
  let wallsStopped = false;
  /** A house goes down or comes up, or the ring under the mouse changes. */
  let easing = false;
  let disposed = false;
  const shadowClock = new ShadowClock();
  const actorsRoot = view.scene.getObjectByName('actors');
  const uncast = actorsRoot ? [actorsRoot, ...street.uncast] : street.uncast;
  let quality = options.quality ?? 'medium';
  let shadowRig = SHADOWS[quality];
  const ray = new Raycaster();
  const ndc = new Vector2();
  const projected = new Vector3();
  const handlers = new Set<(cmd: Command) => void>();
  let lastState: GameState | null = null;
  let lastTime = -1;
  let firstLayout = true;
  let relaid = false;
  /** The street view just ended: the shop that comes next may have another middle than the one shown behind the menu. */
  let recentre = false;
  /** Built when the street is first asked for. */
  let openingView: OpeningView | null = null;
  let opening: (OpeningPose & { frame: StreetFrame }) | null = null;
  /** Hour of the street before the way in: the light goes from it to the hour of the day that opens. */
  let streetMinute = 0;
  /** Bubbles, tags and coins, which draw over everything: hidden by hideSprites for one frame. */
  const hidden: Object3D[] = [];
  const hideSprites = (o: Object3D): void => {
    if (!('isSprite' in o) || !o.visible) return;
    o.visible = false;
    hidden.push(o);
  };
  const gate = new RenderGate();
  const pose = new Float64Array(23);
  const ring = new HoverRing(view.scene);
  /** The mouse at the last look at what is under it, and seconds since. */
  const looked = { x: -1, y: -1, for: 0 };

  const camera = new CameraController(canvas, {
    cameraKeys: options.cameraKeys,
    rotateSpeed: options.cameraRotateSpeed,
    edgePan: options.edgePan,
    reducedMotion,
    onClick: (x, y) => {
      const cmd = commandAt(x, y);
      if (cmd) for (const handler of handlers) handler(cmd);
    },
  });
  /** What a click at a canvas point does. */
  function commandAt(x: number, y: number): Command | null {
    if (!lastState || handlers.size === 0) return null;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w <= 0 || h <= 0) return null;
    // People stand in front of the furniture, so they get the click first.
    ray.setFromCamera(ndc.set((x / w) * 2 - 1, -(y / h) * 2 + 1), camera.camera);
    return actors.pick(ray) ?? picker.pick(lastState, x, y, w, h);
  }
  /** The hand and the ring where a click would serve someone. True while the ring changes. */
  function followMouse(state: GameState, dt: number): boolean {
    const at = camera.hover;
    looked.for += dt;
    if (!at) {
      if (looked.x >= 0) {
        looked.x = -1;
        canvas.style.cursor = '';
        ring.show(null);
      }
    } else if (at.x !== looked.x || at.y !== looked.y || looked.for >= LOOK_EVERY) {
      looked.x = at.x;
      looked.y = at.y;
      looked.for = 0;
      const cmd = commandAt(at.x, at.y);
      canvas.style.cursor = cmd ? 'pointer' : '';
      ring.show(cmd && shop.current && hoverSpot(cmd, state, shop.current, (key) => actors.inspect(key)));
    }
    return ring.update(dt);
  }
  const picker = new Picker(camera.camera, shop);
  view.onResize((w, h) => {
    camera.setViewport(w, h);
    // Resizing the canvas clears it.
    gate.invalidate();
  });
  // A lost and restored WebGL context comes back blank; createRenderer builds the environment map again.
  canvas.addEventListener('webglcontextrestored', () => {
    shadowClock.mark();
    gate.invalidate();
  });

  function sync(state: GameState, alpha: number): void {
    lastState = state;
    const now = performance.now() / 1000;
    const dt = lastTime < 0 ? 0 : Math.min(now - lastTime, MAX_FRAME_DT);
    lastTime = now;
    camera.update(dt);
    shop.setOpening(opening);
    relaid = shop.update(state, now, dt, camera.yaw);
    if (relaid) {
      const e = shop.extent;
      camera.setBounds(e.minX, e.maxX, e.minZ, e.maxZ);
      camera.setHome(shop.center.x, shop.center.z, shop.current!.door);
      if (firstLayout || recentre) camera.reset(true);
      firstLayout = false;
    }
    recentre = false;
    let lit = state;
    if (opening) {
      if (opening.k === 0) streetMinute = state.minute;
      else if (streetMinute !== state.minute) lit = { ...state, minute: streetMinute + (state.minute - streetMinute) * smooth(opening.k) };
      openingView ??= new OpeningView(view.scene);
      openingView.update(shop.current!, opening, lit.minute);
      const { x, y, perMetre } = opening.frame;
      camera.setOpening({ k: opening.k, doorX: shop.current!.door.x, frame: { x, y, perMetre: perMetre * opening.grow } });
    }
    upgradeFx.update(state, now);
    ambient.update(lit, alpha, dt);
    actors.update(state, alpha);
    street.setOpening(opening?.k ?? null, opening?.still);
    street.update(lit, alpha, dt);
    easing = street.clearView(camera.yaw, camera.pitch, shop.extent, dt);
    easing = followMouse(state, dt) || easing;
    dayCycle.update(lit, alpha, shop.center.x, shop.center.z);
    shop.tintLawn(dayCycle.light.evening);
    ground?.update(actors, dayCycle.light.sunDir);
    if (relaid || shop.giftsChanged) shadowClock.mark();
    // On the way in the roof, the walls and the sun move, all under the still map.
    wallsStopped = shadowClock.walls(shop.wallsMoving || (opening !== null && opening.k > 0));
    fading = shadowsReady && shadowSeconds < SHADOW_FADE;
    if (fading) shadowSeconds += dt;
    const fade = shadowFade(shadowSeconds);
    ground?.setFade(fade);
    // The live map of high quality is there from the first frame.
    if (shadowRig) view.sun.shadow.intensity = shadowRig.live ? shadowRig.intensity : shadowRig.intensity * fade;
  }

  /** Loads and compiles the contact shadows while the scene already shows. Without them (a failed download) the shop only looks flatter. */
  async function loadGround(): Promise<void> {
    groundAsked = true;
    try {
      const { GroundShadows } = await import('./ground');
      const made = new GroundShadows(view.scene, shop, quality);
      await Promise.all([made.mesh, made.lawn.mesh].map((o) => view.renderer.compileAsync(o, camera.camera, view.scene)));
      if (disposed) return made.dispose();
      // The setting may have changed in the meantime.
      made.setQuality(quality);
      ground = made;
    } catch (err) {
      console.warn('contact shadows did not load', err);
    }
    shadowsReady = true;
  }

  /** Loads the Blender models once, when they are wanted and the quality draws them; after a failure the next call tries again. */
  async function askModels(): Promise<void> {
    if (!modelsWanted || modelsAsked || quality === 'low') return;
    modelsAsked = true;
    try {
      const { loadShopModels } = await import('./models');
      const models = await loadShopModels();
      // Gone in the meantime: its renderer must not compile, and nobody frees what it would share.
      if (disposed) return;
      const hair = models.hair();
      // The hair has a shader of its own (colours in the vertices): ready before anyone wears it, so no frame waits for it.
      await view.renderer.compileAsync(hairSample(hair), camera.camera, view.scene);
      if (disposed) return;
      shop.useModels(models);
      useHairModels(hair);
      actors.dress();
      street.dress();
      // For the scripts that measure and take pictures: they wait for it.
      performance.mark('cst:models');
      // A paused game draws the new shapes too, and their shadow.
      shadowClock.mark();
      gate.invalidate();
    } catch (err) {
      console.warn('models did not load', err);
      // The next change of the setting asks again.
      modelsAsked = false;
    }
  }

  /** Draws the scene; under the roof without the sprites that would show through it. */
  function draw(): void {
    if (opening && roofProgress(opening.k) < 1) view.scene.traverse(hideSprites);
    try {
      view.renderer.render(view.scene, camera.camera);
    } finally {
      for (const o of hidden) o.visible = true;
      hidden.length = 0;
    }
  }
  /** Draws the scene; when the still shadow map is due, that too, without what moves or stands across the street. */
  function render(state: GameState): void {
    const clock = state.day * 1440 + state.minute;
    if (!shadowRig || shadowRig.live || !shadowsReady || !shadowClock.due(clock)) return draw();
    view.renderer.shadowMap.needsUpdate = true;
    withoutCasters(uncast, draw);
    shadowClock.drawn(clock);
  }

  return {
    update(state: GameState, alpha: number): void {
      if (!groundAsked && contactsFor(quality)) void loadGround();
      sync(state, alpha);
      const cam = camera.camera;
      pose.set(cam.projectionMatrix.elements, 0);
      pose[16] = cam.position.x;
      pose[17] = cam.position.y;
      pose[18] = cam.position.z;
      pose[19] = cam.quaternion.x;
      pose[20] = cam.quaternion.y;
      pose[21] = cam.quaternion.z;
      pose[22] = cam.quaternion.w;
      const moving = relaid || shop.wallsMoving || shop.giftsChanged || upgradeFx.active || wallsStopped || fading || easing;
      if (gate.shouldDraw({ frozen: state.paused, pose, moving })) render(state);
    },
    async prepare(state: GameState, onStep?: (id: PrepareStep, fraction: number) => void): Promise<void> {
      sync(state, state.tickAccumulator);
      onStep?.('shaders', 0);
      // Tags, pooled people and coins first, so the compile covers their materials.
      const textures = actors.prebuild();
      shop.gifts.warm(true);
      await view.renderer.compileAsync(view.scene, camera.camera);
      onStep?.('shaders', 1);
      onStep?.('labels', 0);
      textures.forEach((t, i) => {
        view.renderer.initTexture(t);
        onStep?.('labels', (i + 1) / (textures.length + 1));
      });
      // One frame on the still hidden canvas uploads the geometry, the
      // remaining textures and, at high quality, the shadow-pass shaders
      // compile() skips. The shadows of medium quality wait for update().
      actors.drawWarm(() => render(state));
      shop.gifts.warm(false);
      onStep?.('labels', 1);
    },
    setQuality: (q) => {
      gate.invalidate();
      view.setQuality(q);
      dayCycle.setQuality(q);
      shop.setQuality(q);
      ambient.setQuality(q);
      upgradeFx.setQuality(q);
      street.setQuality(q);
      actors.setQuality(q);
      ground?.setQuality(q);
      quality = q;
      shadowRig = SHADOWS[q];
      shadowClock.mark();
      void askModels();
    },
    loadModels: () => {
      modelsWanted = true;
      void askModels();
    },
    setCameraKeys: (mode) => camera.setCameraKeys(mode),
    setCameraRotateSpeed: (speed) => camera.setRotateSpeed(speed),
    setEdgePan: (enabled) => {
      camera.edgePan = enabled;
    },
    setReducedMotion: (reduce) => {
      gate.invalidate();
      reducedMotionForced = reduce;
      actors.setReducedMotion(reduce);
    },
    screenPoint(target) {
      if (target.kind === 'machine') {
        const m = shop.current?.machines[0];
        if (!m) return null;
        projected.set(m.pos.x, HINT_OVER_MACHINE_Y, m.pos.z);
      } else if (target.kind === 'table') {
        const t = shop.current?.tables.find((x) => x.id === target.id);
        if (!t) return null;
        projected.set(t.pos.x, HINT_OVER_TABLE_Y, t.pos.z);
      } else if (target.kind === 'door') {
        const door = shop.current?.door;
        if (!door) return null;
        projected.set(door.x, 0, door.z + DOOR_LINE_OUT);
      } else {
        const a = actors.inspect(`c${target.id}`);
        if (!a?.visible) return null;
        projected.set(a.pos.x, HINT_OVER_HEAD_Y, a.pos.z);
      }
      projected.project(camera.camera);
      if (projected.z > 1) return null;
      return {
        x: ((projected.x + 1) / 2) * canvas.clientWidth,
        y: ((1 - projected.y) / 2) * canvas.clientHeight,
        perMetre: (camera.camera.projectionMatrix.elements[0]! * canvas.clientWidth) / 2,
      };
    },
    setStylePreview: (slot, id) => {
      gate.invalidate();
      shop.setStylePreview(slot, id);
    },
    resetCamera: () => camera.reset(),
    setOpening: (pose) => {
      // Handed over every frame: the still street of the night is drawn again only for a new view.
      if (pose && opening && sameOpening(pose, opening)) return;
      gate.invalidate();
      opening = pose;
      if (pose) return;
      openingView?.hide();
      camera.setOpening(null);
      recentre = true;
    },
    rotateCamera: (dYaw) => camera.rotate(dYaw),
    reducedMotion,
    onCommand(handler) {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
    dispose(): void {
      handlers.clear();
      camera.dispose();
      street.dispose();
      actors.dispose();
      ambient.dispose();
      openingView?.dispose();
      upgradeFx.dispose();
      ring.dispose();
      disposed = true;
      ground?.dispose();
      shop.dispose();
      view.dispose();
    },
  };
}

type StreetPose = OpeningPose & { frame: StreetFrame };
const sameOpening = (a: StreetPose, b: StreetPose): boolean =>
  a.k === b.k && a.door === b.door && a.grow === b.grow && a.box === b.box && a.still === b.still && a.frame.x === b.frame.x && a.frame.y === b.frame.y && a.frame.perMetre === b.frame.perMetre;

export type { SceneHit } from './shop';
export { commandForHit } from './picking';
