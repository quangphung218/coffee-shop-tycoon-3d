import { Raycaster, Vector2, type Camera, type Intersection } from 'three';
import type { Command, GameState } from '../../sim/types';
import { commandForHit } from '../../ui/core/serveCommands';
import type { SceneHit, ShopView } from './shop';

/** Command for a click on the shop; shared with the keyboard serving control. */
export { commandForHit };

/** Raycasts a canvas click against the shop's pickable meshes. */
export class Picker {
  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();
  private readonly hits: Intersection[] = [];

  constructor(
    private readonly camera: Camera,
    private readonly shop: ShopView,
  ) {}

  /** Nearest shop element under canvas point (x, y) in CSS px of a w×h canvas. */
  hitAt(x: number, y: number, w: number, h: number): SceneHit | null {
    if (w <= 0 || h <= 0) return null;
    this.ndc.set((x / w) * 2 - 1, -(y / h) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    this.shop.prepareForPick();
    this.hits.length = 0;
    this.raycaster.intersectObjects(this.shop.pickables, true, this.hits);
    for (const hit of this.hits) {
      const resolved = this.shop.resolveHit(hit.object, hit.instanceId);
      if (resolved) return resolved;
    }
    return null;
  }

  pick(state: GameState, x: number, y: number, w: number, h: number): Command | null {
    const hit = this.hitAt(x, y, w, h);
    return hit ? commandForHit(state, hit) : null;
  }
}
