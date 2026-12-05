import type { Command, GameState } from '../../sim/types';

/**
 * The Command a click on a customer, the coffee machine or a table sends.
 * Plain functions over the state, no three.js: the 3D picking
 * (src/render) and the keyboard "Phục vụ" control (src/ui/hud/serveNext.ts)
 * both use them, so a key press does exactly what the click would.
 */

/** What a click on the shop hit (src/render/scene/shop.ts SceneHit). */
export type ServeHit = { kind: 'table'; tableId: number } | { kind: 'cash'; tableId: number } | { kind: 'trash'; tableId: number } | { kind: 'machine' };

/**
 * Command for a click on a customer: take the order of someone waiting in
 * line, carry over a drink that is ready. Null when the click has nothing to
 * do or the player already queued that job.
 */
export function commandForCustomer(state: GameState, customerId: number): Command | null {
  const c = state.customers.find((x) => x.id === customerId);
  if (!c) return null;
  const queued = (kind: string, id: number): boolean => state.playerTasks.some((t) => t.kind === kind && t.targetId === id);
  if (c.state === 'queueing') return queued('take_order', c.id) ? null : { type: 'take_order', customerId: c.id };
  if (c.state === 'waiting') {
    const order = state.orders.find((o) => o.customerId === c.id && o.status === 'ready');
    if (order && !queued('serve', order.id)) return { type: 'deliver', orderId: order.id };
  }
  return null;
}

/**
 * Turns a click on the shop into a player Command. Table: collect the cash if
 * there is any, otherwise clean it; the cash and cup icons pick their own
 * action. Coffee machine: brew the oldest pending order the player has not
 * queued yet.
 * Returns null when the click has nothing to do.
 */
export function commandForHit(state: GameState, hit: ServeHit): Command | null {
  if (hit.kind === 'machine') {
    const order = state.orders.find(
      (o) => o.status === 'pending' && !state.playerTasks.some((t) => t.kind === 'brew' && t.targetId === o.id),
    );
    return order ? { type: 'brew', orderId: order.id } : null;
  }
  const table = state.tables.find((t) => t.id === hit.tableId);
  if (!table) return null;
  const collect: Command = { type: 'collect_cash', tableId: table.id };
  const clean: Command = { type: 'clean_table', tableId: table.id };
  if (hit.kind === 'cash') return table.cash > 0 ? collect : null;
  if (hit.kind === 'trash') return table.trash > 0 ? clean : null;
  if (table.cash > 0) return collect;
  if (table.trash > 0) return clean;
  return null;
}
