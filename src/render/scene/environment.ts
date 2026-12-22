import { PMREMGenerator, type Texture, type WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Quality } from '../../save/settings';

/**
 * Image-based lighting for the shop. RoomEnvironment (three, MIT) is a tiny
 * procedural room; PMREMGenerator prefilters it into an env map that
 * `scene.environment` feeds to the MeshStandardMaterial surfaces as soft
 * ambient fill and faint reflections. It is 0 bytes to download and is built
 * once, then reused across quality changes. Low quality skips it to save a
 * texture sample per pixel. The map lives only on the GPU: a lost WebGL
 * context deletes its content, so it is built again when the context is back (#207).
 */

/** Whether a quality lights the scene from the environment map. */
export function environmentEnabled(quality: Quality): boolean {
  return quality !== 'low';
}

/**
 * Prefilters RoomEnvironment into a PMREM env map; the generator and room are
 * freed after. The map is the texture of a cube render target, and three frees
 * its GPU texture and framebuffers only when that target is disposed, so
 * disposing the texture disposes the target too.
 */
export function buildRoomEnvironment(renderer: WebGLRenderer): Texture {
  const generator = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const target = generator.fromScene(room, 0.04);
  target.texture.addEventListener('dispose', () => target.dispose());
  room.dispose();
  generator.dispose();
  return target.texture;
}

/** Builds the env map lazily on first need and reuses it until the WebGL context is lost. */
export class ShopEnvironment {
  private texture: Texture | null = null;

  constructor(private readonly build: () => Texture) {}

  /** The env map to use at `quality` (built on first need), or null when the quality skips it. */
  forQuality(quality: Quality): Texture | null {
    if (!environmentEnabled(quality)) return null;
    this.texture ??= this.build();
    return this.texture;
  }

  /** Frees the map; the next forQuality() that needs one builds it again. */
  dispose(): void {
    this.texture?.dispose();
    this.texture = null;
  }
}
