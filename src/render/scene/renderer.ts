import {
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  NeutralToneMapping,
  PCFShadowMap,
  Scene,
  WebGLRenderer,
} from 'three';
import type { Quality } from '../../save/settings';
import { ShopEnvironment, buildRoomEnvironment } from './environment';

/** Sky colour behind the shop (bright, a little warmer than the design placeholder). */
export const SKY_COLOR = 0xbfe6f5;

/** Intensities of the scene's lights at one graphics quality. */
export interface SceneLighting {
  /** HemisphereLight: soft sky/ground fill. */
  hemi: number;
  /** DirectionalLight: the sun, the only light that shades faces apart. */
  sun: number;
  /** scene.environmentIntensity of the RoomEnvironment map (0 where the quality skips it). */
  env: number;
}

/**
 * Diffuse fill RoomEnvironment adds per unit of environmentIntensity, in
 * HemisphereLight intensity units. Estimated from its emissive panels and the
 * point-lit white room seen from an up-facing surface (about 6x a hemisphere
 * of the same intensity), which is why env 0.5 on top of the old fill washed
 * the walls, floor and grass out.
 */
export const ENV_AS_HEMI = 6;

/** P19 (96030ca): hemisphere 1.6 + sun 1.8, no environment map. The reference for brightness and contrast. */
export const P19_LIGHTING: Readonly<SceneLighting> = { hemi: 1.6, sun: 1.8, env: 0 };

/** Total light (hemi + sun + env as hemi) no quality may exceed: P19's, so colours stay as saturated. */
export const LIGHT_BUDGET = P19_LIGHTING.hemi + P19_LIGHTING.sun;

/**
 * Lights per quality. Low has no environment map, so it keeps the P19 rig.
 * Medium and high spend a small slice of the fill on the environment map
 * (soft bounce and highlights) and take the same amount off the hemisphere,
 * so the total fill, and the sun-to-fill contrast, match P19.
 */
export const LIGHTING: Readonly<Record<Quality, Readonly<SceneLighting>>> = {
  low: P19_LIGHTING,
  medium: { hemi: 1, sun: 1.8, env: 0.1 },
  high: { hemi: 1, sun: 1.8, env: 0.1 },
};

export function lightingFor(quality: Quality): Readonly<SceneLighting> {
  return LIGHTING[quality] ?? LIGHTING.medium;
}

/** Fill light of a rig in hemisphere units: the hemisphere plus what the environment map adds. */
export function fillOf(l: SceneLighting): number {
  return l.hemi + l.env * ENV_AS_HEMI;
}

/** Total light of a rig in hemisphere units (fill + sun), compared against LIGHT_BUDGET. */
export function totalLightOf(l: SceneLighting): number {
  return fillOf(l) + l.sun;
}

/** Device pixel ratio cap per graphics quality. */
export const PIXEL_RATIO_CAP: Readonly<Record<Quality, number>> = { low: 1, medium: 1.5, high: 2 };

export function pixelRatioFor(quality: Quality, devicePixelRatio: number): number {
  return Math.min(devicePixelRatio > 0 ? devicePixelRatio : 1, PIXEL_RATIO_CAP[quality]);
}

/** The sun's shadow map at one graphics quality. */
export interface ShadowRig {
  /** Side of the map, px. */
  size: number;
  /** Blur of the edge (PCF radius, map pixels). */
  radius: number;
  /** Darkness, 0..1. */
  intensity: number;
  /** Drawn again every frame, people and traffic included; false: a still map, drawn when index.ts asks (ground.ts ShadowClock). */
  live: boolean;
}

/** Medium keeps one still map of the shop and the trees, so its cost is not paid every frame; low has none. */
export const SHADOWS: Readonly<Record<Quality, Readonly<ShadowRig> | null>> = {
  low: null,
  medium: { size: 1536, radius: 5, intensity: 0.62, live: false },
  high: { size: 2048, radius: 4, intensity: 1, live: true },
};

export function shadowsFor(quality: Quality): boolean {
  return SHADOWS[quality] !== null;
}

/** Sets the sun and the shadow map to `rig`. index.ts sets the darkness again each frame, for the fade. */
export function applyShadowRig(rig: Readonly<ShadowRig>, sun: DirectionalLight, shadowMap: Pick<WebGLRenderer['shadowMap'], 'autoUpdate'>): void {
  // three resizes the map to mapSize the next time it draws it.
  sun.shadow.mapSize.set(rig.size, rig.size);
  sun.shadow.radius = rig.radius;
  sun.shadow.intensity = rig.intensity;
  shadowMap.autoUpdate = rig.live;
}

export interface SceneRenderer {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly sun: DirectionalLight;
  readonly quality: Quality;
  setQuality(quality: Quality): void;
  /** Called with the canvas size in CSS px whenever it changes (and once right away). */
  onResize(fn: (width: number, height: number) => void): void;
  dispose(): void;
}

/** WebGL renderer, sky, lights and resize handling for the #scene canvas. */
export function createRenderer(canvas: HTMLCanvasElement, initialQuality: Quality): SceneRenderer {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  // three r186 removed PCFSoftShadowMap (it fell back to PCF with a warning); PCF blurs by sun.shadow.radius.
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.background = new Color(SKY_COLOR);

  // Warm key and fill; the floor half is sand, not grass green, which turned
  // the walls olive (#264). Intensities come from LIGHTING per quality
  // (applyQuality), the colours of the hour from dayCycle.ts.
  const hemi = new HemisphereLight(0xfff4e6, 0xf0d2ac, P19_LIGHTING.hemi);
  scene.add(hemi);
  const sun = new DirectionalLight(0xfff1dc, P19_LIGHTING.sun);
  sun.position.set(8, 16, 10);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.04;
  const shadowCam = sun.shadow.camera;
  shadowCam.left = -18;
  shadowCam.right = 18;
  shadowCam.top = 18;
  shadowCam.bottom = -18;
  shadowCam.near = 1;
  shadowCam.far = 50;
  scene.add(sun);
  scene.add(sun.target);

  // Built once on the first quality that needs it, then reused (never per frame
  // or per quality change, so shaders do not recompile as the setting changes);
  // built again only after a lost WebGL context (onContextRestored).
  const environment = new ShopEnvironment(() => buildRoomEnvironment(renderer));

  let quality = initialQuality;
  let width = 0;
  let height = 0;
  let resizeListener: ((w: number, h: number) => void) | null = null;

  function applyQuality(): void {
    renderer.setPixelRatio(pixelRatioFor(quality, window.devicePixelRatio));
    scene.environment = environment.forQuality(quality);
    const lights = lightingFor(quality);
    hemi.intensity = lights.hemi;
    sun.intensity = lights.sun;
    scene.environmentIntensity = scene.environment ? lights.env : 0;
    const rig = SHADOWS[quality];
    if (rig) applyShadowRig(rig, sun, renderer.shadowMap);
    const shadows = rig !== null;
    if (renderer.shadowMap.enabled !== shadows) {
      renderer.shadowMap.enabled = shadows;
      sun.castShadow = shadows;
      // Materials compile shadow support in; recompile them once.
      scene.traverse((obj) => {
        if (obj instanceof Mesh) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) m.needsUpdate = true;
        }
      });
    }
    if (width > 0) renderer.setSize(width, height, false);
  }

  function resize(): void {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    if (w === width && h === height) return;
    width = w;
    height = h;
    renderer.setSize(w, h, false);
    resizeListener?.(w, h);
  }

  // A lost context empties the environment map, which was drawn on the GPU
  // (#207). It is freed while the context is gone, on Thấp too, so a later Vừa
  // or Cao does not get the empty one: once the context is back, Chrome warns
  // about every GL object of the old one that is deleted.
  function onContextLost(): void {
    environment.dispose();
  }
  // The renderer's own listener, added in its constructor, has set up its GL
  // state again by now. three uploads geometry, canvas textures and programs by
  // itself. The dispose is for a map built by setQuality() with no context.
  function onContextRestored(): void {
    environment.dispose();
    scene.environment = environment.forQuality(quality);
  }
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  observer?.observe(canvas);
  window.addEventListener('resize', resize);
  applyQuality();
  resize();

  return {
    renderer,
    scene,
    sun,
    get quality() {
      return quality;
    },
    setQuality(q: Quality): void {
      if (q === quality) return;
      quality = q;
      applyQuality();
    },
    onResize(fn): void {
      resizeListener = fn;
      if (width > 0) fn(width, height);
    },
    dispose(): void {
      observer?.disconnect();
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      environment.dispose();
      renderer.dispose();
    },
  };
}
