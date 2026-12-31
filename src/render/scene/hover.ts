import { Mesh, MeshBasicMaterial, RingGeometry, type Scene } from 'three';
import type { Command, GameState } from '../../sim/types';
import type { ActorInfo } from '../actors';
import { BACK_COUNTER_HEIGHT } from './equipment';
import { PALETTE } from './palette';
import type { ShopLayout } from '../../sim/upgrades';

/** What the mouse can do where it is (#263, QA-008): a ring under the guest, table or machine a click serves. */

/** Longest time between two looks at what is under a mouse that rests, s: people walk by under it. */
export const LOOK_EVERY = 0.1;
/** Rate at which the ring comes and goes, 1/s. */
const EASE = 14;
const OPACITY = 0.85;

export interface HoverSpot {
  x: number;
  y: number;
  z: number;
  radius: number;
}

/** Where the ring lies for a click that sends `cmd`; null for a command with no place in the shop. */
export function hoverSpot(cmd: Command, state: GameState, layout: ShopLayout, guest: (key: string) => Pick<ActorInfo, 'pos'> | null): HoverSpot | null {
  if (cmd.type === 'brew') {
    const machine = layout.machines[0];
    return machine ? { x: machine.pos.x, y: BACK_COUNTER_HEIGHT + 0.02, z: machine.pos.z, radius: 0.42 } : null;
  }
  if (cmd.type === 'collect_cash' || cmd.type === 'clean_table') {
    const table = layout.tables.find((t) => t.id === cmd.tableId);
    return table ? { x: table.pos.x, y: 0.03, z: table.pos.z, radius: 0.85 } : null;
  }
  const id = cmd.type === 'take_order' ? cmd.customerId : cmd.type === 'deliver' ? state.orders.find((o) => o.id === cmd.orderId)?.customerId : undefined;
  const at = id === undefined ? null : guest(`c${id}`)?.pos;
  return at ? { x: at.x, y: 0.03, z: at.z, radius: 0.42 } : null;
}

export class HoverRing {
  private readonly material = new MeshBasicMaterial({ color: PALETTE.bulb, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  private readonly mesh = new Mesh(new RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2), this.material);
  private on = false;

  constructor(private readonly scene: Scene) {
    this.mesh.name = 'hover-ring';
    this.mesh.raycast = () => {};
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** Lies at `spot` from now on, or fades out where it is. */
  show(spot: HoverSpot | null): void {
    this.on = spot !== null;
    if (!spot) return;
    this.mesh.position.set(spot.x, spot.y, spot.z);
    this.mesh.scale.set(spot.radius, 1, spot.radius);
  }

  /** Eases the ring; true while it changes. */
  update(dt: number): boolean {
    const to = this.on ? OPACITY : 0;
    const from = this.material.opacity;
    if (from === to) return false;
    const next = to + (from - to) * Math.exp(-EASE * dt);
    this.material.opacity = Math.abs(next - to) < 0.02 ? to : next;
    this.mesh.visible = this.material.opacity > 0;
    return true;
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
