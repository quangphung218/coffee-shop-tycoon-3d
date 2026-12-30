import type { Object3D } from 'three';
import type { Quality } from '../../save/settings';

/**
 * When the shadows of the shop are drawn and how they come in (#264): the
 * clock of the still shadow map of medium quality, and the fade after the
 * scene shows. The contact shadows are in ground.ts, which loads later.
 */

/** Whether a quality draws contact shadows. */
export function contactsFor(quality: Quality): boolean {
  return quality !== 'low';
}

/** Seconds the shadows take to come in, once they are ready to be drawn. */
export const SHADOW_FADE = 0.9;

/** How much of the shadows shows `seconds` into the fade: 0..1, slow at both ends. */
export function shadowFade(seconds: number): number {
  const t = Math.min(1, Math.max(0, seconds / SHADOW_FADE));
  return t * t * (3 - 2 * t);
}

/** Game minutes the still shadow map stays before the sun has moved enough to draw it again. */
export const SHADOW_MINUTES = 6;
/** Frames from one still map to the next while a wall rises or goes down, so a turn of the camera does not pay for one each frame. */
export const WALL_FRAMES = 4;

/**
 * When the still shadow map is due. `mark()` asks for it (layout, an object
 * of a guest, quality, a new WebGL context), `walls()` while they move, and
 * the clock every SHADOW_MINUTES. The request stays until `drawn()`, since a paused
 * frame may not be drawn at all (RenderGate).
 */
export class ShadowClock {
  private last = NaN;
  private marked = true;
  /** Frames the walls have been moving; 0 at rest. */
  private wallFrames = 0;

  mark(): void {
    this.marked = true;
  }

  /** Call each frame. Asks for a map every WALL_FRAMES while a wall moves and one when it stops; true on that last one, which must be drawn. */
  walls(moving: boolean): boolean {
    const stopped = !moving && this.wallFrames > 0;
    if (stopped || (moving && this.wallFrames % WALL_FRAMES === 0)) this.marked = true;
    this.wallFrames = moving ? this.wallFrames + 1 : 0;
    return stopped;
  }

  /** `clock` is the day and minute of the game in minutes; a clock that went back (another save) is due too. */
  due(clock: number): boolean {
    return this.marked || !(clock >= this.last && clock < this.last + SHADOW_MINUTES);
  }

  drawn(clock: number): void {
    this.marked = false;
    this.last = clock;
  }
}

/** Runs `draw` with every visible mesh in `roots` casting no shadow, then puts each one back. */
export function withoutCasters(roots: readonly Object3D[], draw: () => void): void {
  const muted: Object3D[] = [];
  for (const root of roots) {
    root.traverseVisible((o) => {
      if (!o.castShadow) return;
      o.castShadow = false;
      muted.push(o);
    });
  }
  try {
    draw();
  } finally {
    for (const o of muted) o.castShadow = true;
  }
}
