import { Color, type DirectionalLight, HemisphereLight, SRGBColorSpace, type Scene } from 'three';
import type { Quality } from '../../save/settings';
import type { GameState } from '../../sim/types';
import { createLighting, lightingAt, type Lighting } from '../street/layout';
import { lightingFor, type SceneLighting } from './renderer';

/** How far the sun sits from its target, as the old fixed (8, 16, 10); inside the shadow camera's near..far. */
export const SUN_DISTANCE = 20;

/** How much stronger the hemisphere gets towards the evening (#264): it makes up for the sun, still under LIGHT_BUDGET. */
export const EVENING_HEMI = 0.35;

/** Fill colours (sRGB) by day, and what the evening adds to each channel: a violet sky over a warm floor. */
const HEMI_SKY = [1, 0.957, 0.9] as const;
const HEMI_SKY_EVENING = [-0.3, -0.27, 0.1] as const;
const HEMI_GROUND = [0.94, 0.82, 0.67] as const;
const HEMI_GROUND_EVENING = [0, -0.17, -0.02] as const;

/**
 * How much of the violet each quality takes. Low has no warm lights or pools
 * on the floor to set against it: with all of it the whole shop is purple.
 */
const SKY_COOL: Record<Quality, number> = { low: 0.35, medium: 1, high: 1 };

/** Sets the fill colours of `hemi` for `evening` (0 by day .. 1 from 19:30); `cool` is the share of the violet sky. */
export function tintHemisphere(hemi: HemisphereLight, evening: number, cool = 1): void {
  const c = evening * cool;
  const s = HEMI_SKY;
  const se = HEMI_SKY_EVENING;
  const g = HEMI_GROUND;
  const ge = HEMI_GROUND_EVENING;
  hemi.color.setRGB(s[0] + se[0] * c, s[1] + se[1] * c, s[2] + se[2] * c, SRGBColorSpace);
  hemi.groundColor.setRGB(g[0] + ge[0] * evening, g[1] + ge[1] * evening, g[2] + ge[2] * evening, SRGBColorSpace);
}

/**
 * Scales the quality's rig `base` by the clock's light: the sun by sunScale,
 * the hemisphere and environment map by fillScale, the hemisphere also by the
 * evening (EVENING_HEMI). Writes into `out`.
 */
export function scaleLighting(base: Readonly<SceneLighting>, light: Readonly<Lighting>, out: SceneLighting): SceneLighting {
  out.sun = base.sun * light.sunScale;
  out.hemi = base.hemi * light.fillScale * (1 + EVENING_HEMI * light.evening);
  out.env = base.env * light.fillScale;
  return out;
}

export interface DayCycle {
  /** Sets the sun, fill and sky for the game clock; `targetX`/`targetZ` is the shop's centre the sun aims at. */
  update(state: GameState, alpha: number, targetX: number, targetZ: number): void;
  setQuality(quality: Quality): void;
  /** The light of the last update (tests, debugging); the same object every frame. */
  readonly light: Readonly<Lighting>;
}

/**
 * Time-of-day light on top of the quality's rig (renderer.ts LIGHTING): the
 * clock scales the total down from noon, so no hour exceeds LIGHT_BUDGET, and
 * turns the fill from cream to violet over warm in the evening. The sun moves
 * along its arc around the shop; the shadow camera is left as set.
 */
export function createDayCycle(scene: Scene, sun: DirectionalLight, quality: Quality): DayCycle {
  const hemi = scene.children.find((o): o is HemisphereLight => o instanceof HemisphereLight) ?? null;
  const light = createLighting();
  const scaled: SceneLighting = { hemi: 0, sun: 0, env: 0 };
  let base = lightingFor(quality);
  let cool = SKY_COOL[quality];

  return {
    light,
    update(state, alpha, targetX, targetZ): void {
      const a = Number.isFinite(alpha) ? Math.min(1, Math.max(0, alpha)) : 0;
      lightingAt(state.minute + a, state.weather, light);
      scaleLighting(base, light, scaled);
      sun.intensity = scaled.sun;
      sun.color.setRGB(light.sun[0], light.sun[1], light.sun[2], SRGBColorSpace);
      if (hemi) {
        hemi.intensity = scaled.hemi;
        tintHemisphere(hemi, light.evening, cool);
      }
      scene.environmentIntensity = scene.environment ? scaled.env : 0;
      if (scene.background instanceof Color) scene.background.setRGB(light.sky[0], light.sky[1], light.sky[2], SRGBColorSpace);
      const d = light.sunDir;
      sun.target.position.set(targetX, 0, targetZ);
      sun.position.set(targetX + d[0] * SUN_DISTANCE, d[1] * SUN_DISTANCE, targetZ + d[2] * SUN_DISTANCE);
    },
    setQuality(q): void {
      base = lightingFor(q);
      cool = SKY_COOL[q];
    },
  };
}
