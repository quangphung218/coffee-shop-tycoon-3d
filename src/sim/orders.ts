import { isOpen } from './clock';
import { angryLeave, maybeAddOn, seatCustomer, serveCustomer } from './customers';
import { recordRevenue } from './economy';
import { getMenuItem, isCoffeeDrink } from './data/menu';
import { totalUpgradeEffect } from './data/upgrades';
import { isPowerOut } from './dayEvents';
import { canMake, consume } from './inventory';
import { priceWalkoutChance } from './policies';
import { combinedWalkout, itemWalkoutChance } from './menuPrice';
import { chance } from './rng';
import { playerSpeedMult, streetOf } from './street';
import { msg, notify } from './notify';
import type { GameState, MenuItemId, Order, StaffTask, StaffTaskKind } from './types';

/**
 * Game minutes each kind of task takes at speed 1 (brewing depends on the item).
 * Taking an order and walking a drink to the table take 2 minutes, so someone
 * serving alone keeps about two tables going and the line backs up at peak
 * once the rating climbs.
 */
export const TASK_MINUTES = {
  take_order: 2,
  serve: 2,
  collect: 1,
  clean: 2,
} as const;

/**
 * PO việc 5: a shop with nobody in the server role still gets drinks out.
 * A barista carries a ready drink once it has waited this many game minutes
 * (a server picks one up at once, so 5 only kicks in when nobody is going to;
 * it is an eighth of the 40-minute patience, so the customer is still there).
 */
export const BARISTA_CARRY_WAIT = 5;

/**
 * A barista's carry takes twice a server's (4 minutes instead of 2): they
 * leave the machines, come round the counter to the table and walk all the
 * way back, while a server already stands on the floor. Twice (not 1.5x)
 * keeps a lone barista clearly behind a shop that hires a server.
 */
export const BARISTA_SERVE_MINUTES = TASK_MINUTES.serve * 2;

/**
 * How fast an item is prepared, 1 at the start. `brewSpeed` (fast machine)
 * speeds up every item; the grinder, blender and pastry case add on top for
 * coffee drinks, cold drinks and food respectively.
 */
export function brewSpeedFor(state: GameState, itemId: MenuItemId): number {
  const item = getMenuItem(itemId);
  const e = totalUpgradeEffect(state.upgrades);
  let speed = 1 + e.brewSpeed;
  if (item.category === 'food') speed += e.foodBrewSpeed;
  if (item.temperature === 'cold') speed += e.coldBrewSpeed;
  if (isCoffeeDrink(item)) speed += e.coffeeBrewSpeed;
  return speed;
}

/**
 * Task minutes kept to two decimals. Brewing and cleaning times are fractional
 * so a small speed bonus is never rounded away; the unused part of a minute
 * carries over to the next task (see workMinute).
 */
function taskMinutes(minutes: number): number {
  return Math.max(1, Math.round(minutes * 100) / 100);
}

export function brewMinutes(state: GameState, itemId: MenuItemId): number {
  return taskMinutes(getMenuItem(itemId).prepMinutes / brewSpeedFor(state, itemId));
}

/** Minutes to clean a table, cut by the dishwasher's clean-speed bonus. */
export function cleanMinutes(state: GameState): number {
  return taskMinutes(TASK_MINUTES.clean / (1 + totalUpgradeEffect(state.upgrades).cleanSpeed));
}

/** Who works on a task: the player (null) or a staff member's id. */
export type WorkerId = number | null;

/**
 * True when someone other than `worker` is on this job already: a staff
 * member, or the player at the head of their queue. Player and staff share one
 * pool of work; tasks further down the player's queue are not claimed and are
 * dropped when someone else gets to them first.
 */
export function isClaimed(state: GameState, kind: StaffTaskKind, targetId: number | null, worker: WorkerId): boolean {
  if (worker !== null) {
    const head = state.playerTasks[0];
    if (head && head.kind === kind && head.targetId === targetId) return true;
  }
  return state.staff.some((s) => s.id !== worker && s.task?.kind === kind && s.task.targetId === targetId);
}

function hasTask(state: GameState, kind: StaffTaskKind, targetId: number): boolean {
  return state.playerTasks.some((t) => t.kind === kind && t.targetId === targetId);
}

function enqueue(state: GameState, kind: StaffTaskKind, targetId: number, remaining: number): boolean {
  if (!isOpen(state) || hasTask(state, kind, targetId)) return false;
  state.playerTasks.push({ kind, targetId, remaining });
  return true;
}

function findOrder(state: GameState, orderId: number | null): Order | undefined {
  return state.orders.find((o) => o.id === orderId);
}

/** Queues taking the order of a customer standing in line. */
export function takeOrder(state: GameState, customerId: number): boolean {
  const customer = state.customers.find((c) => c.id === customerId);
  if (!customer || customer.state !== 'queueing') return false;
  return enqueue(state, 'take_order', customerId, TASK_MINUTES.take_order);
}

/** Queues preparing a pending order. */
export function brew(state: GameState, orderId: number): boolean {
  const order = findOrder(state, orderId);
  if (!order || order.status !== 'pending') return false;
  return enqueue(state, 'brew', orderId, order.remaining);
}

/** Queues carrying an order to its customer; it must be ready by the time the task starts. */
export function deliver(state: GameState, orderId: number): boolean {
  const order = findOrder(state, orderId);
  if (!order || order.status === 'delivered') return false;
  return enqueue(state, 'serve', orderId, TASK_MINUTES.serve);
}

/** Queues picking up the money left on a table. */
export function collectCash(state: GameState, tableId: number): boolean {
  const table = state.tables.find((t) => t.id === tableId);
  if (!table || table.cash <= 0) return false;
  return enqueue(state, 'collect', tableId, TASK_MINUTES.collect);
}

/** Queues clearing the cups off a table so new customers can sit there. */
export function cleanTable(state: GameState, tableId: number): boolean {
  const table = state.tables.find((t) => t.id === tableId);
  if (!table || table.trash <= 0) return false;
  return enqueue(state, 'clean', tableId, cleanMinutes(state));
}

/** Checks the task can still be done by `worker` and applies its start effects. False drops the task. */
function beginTask(state: GameState, task: StaffTask, worker: WorkerId): boolean {
  if (isClaimed(state, task.kind, task.targetId, worker)) return false;
  switch (task.kind) {
    case 'take_order': {
      const customer = state.customers.find((c) => c.id === task.targetId);
      if (!customer || (customer.state !== 'queueing' && customer.state !== 'ordering')) return false;
      customer.state = 'ordering';
      return true;
    }
    case 'brew': {
      const order = findOrder(state, task.targetId);
      if (!order || (order.status !== 'pending' && order.status !== 'brewing')) return false;
      if (order.status === 'pending') {
        order.status = 'brewing';
        order.staffId = worker;
        // Pick up where an earlier brewer stopped.
        task.remaining = order.remaining;
        state.events.push({ type: 'brew', staffId: worker, itemId: order.itemId });
      }
      return true;
    }
    case 'serve': {
      const order = findOrder(state, task.targetId);
      if (!order) return false;
      if (order.status !== 'ready') {
        notify(state, 'warning', msg('order.notReady', { item: order.itemId }));
        return false;
      }
      return true;
    }
    case 'collect':
      return (state.tables.find((t) => t.id === task.targetId)?.cash ?? 0) > 0;
    case 'clean':
      return (state.tables.find((t) => t.id === task.targetId)?.trash ?? 0) > 0;
    default:
      return false;
  }
}

export function finishTask(state: GameState, task: StaffTask): void {
  switch (task.kind) {
    case 'take_order': {
      const customer = state.customers.find((c) => c.id === task.targetId);
      if (!customer?.order) return;
      // A booked group member (#133) has prepaid and orders from the stock held for the group.
      if (!customer.group) {
        if (!canMake(state, customer.order)) {
          angryLeave(state, customer, 'out_of_stock');
          return;
        }
        // The price policy and the item's own price (#131); a base-priced item rolls exactly as before.
        // In a week with stories (#268) nobody leaves here over a price: arrivalRate already left them out.
        // A named guest (#246) stays, with the roll still taken; the friend they bring takes none.
        const walkout = customer.friendOf ? 0 : streetOf(state) ? 0 : combinedWalkout(priceWalkoutChance(state), itemWalkoutChance(state, customer.order));
        if (walkout > 0 && chance(state, walkout) && !customer.guestId) {
          angryLeave(state, customer, 'price');
          return;
        }
        consume(state, customer.order);
        maybeAddOn(state, customer);
      }
      state.orders.push({
        // The friend a named guest brings (#246) has ids of their own (friendId).
        id: customer.friendOf ? customer.id + 1 : state.nextId++,
        customerId: customer.id,
        itemId: customer.order,
        status: 'pending',
        remaining: brewMinutes(state, customer.order),
        staffId: null,
      });
      customer.state = 'waiting';
      customer.patience = customer.maxPatience;
      seatCustomer(state, customer);
      return;
    }
    case 'brew': {
      const order = findOrder(state, task.targetId);
      if (!order) return;
      order.status = 'ready';
      order.remaining = 0;
      order.readyAt = state.minute;
      return;
    }
    case 'serve': {
      const order = findOrder(state, task.targetId);
      if (!order) return;
      order.status = 'delivered';
      state.orders = state.orders.filter((o) => o.id !== order.id);
      const customer = state.customers.find((c) => c.id === order.customerId);
      if (customer) serveCustomer(state, customer, order.itemId);
      return;
    }
    case 'collect': {
      const table = state.tables.find((t) => t.id === task.targetId);
      if (!table) return;
      state.money += table.cash;
      recordRevenue(state, table.cash);
      state.events.push({ type: 'cash', amount: table.cash, pos: { ...table.pos } });
      table.cash = 0;
      return;
    }
    case 'clean': {
      const table = state.tables.find((t) => t.id === task.targetId);
      if (!table) return;
      table.trash = 0;
      state.events.push({ type: 'cleaned', tableId: table.id });
      return;
    }
    default:
      return;
  }
}

/**
 * Does `amount` minutes of work on a task (staff work at their speed).
 * Returns false when the task can no longer be done and should be dropped.
 * Once `task.remaining` reaches 0 the caller removes the task and calls finishTask.
 */
export function advanceTask(state: GameState, task: StaffTask, worker: WorkerId, amount: number): boolean {
  if (!beginTask(state, task, worker)) return false;
  task.remaining -= amount;
  if (task.kind === 'brew') {
    const order = findOrder(state, task.targetId);
    if (order) order.remaining = Math.max(0, task.remaining);
  }
  return true;
}

/** Smallest leftover worth carrying into the next task. */
const MIN_CARRY = 0.005;

/**
 * Spends `budget` minutes of work through `next()`: when a task finishes
 * before the budget is used up, the rest goes to the next task, so fractional
 * task times and staff speeds add up instead of being lost. `next` returns the
 * task to work on (or null), `drop` removes an invalid task (true keeps looking
 * for work this minute) and `done` removes and finishes a completed one.
 */
export function workMinute(
  state: GameState,
  worker: WorkerId,
  budget: number,
  next: () => StaffTask | null,
  drop: () => boolean,
  done: (task: StaffTask) => void,
): void {
  for (let guard = 0; guard < 100 && budget > MIN_CARRY; guard++) {
    const task = next();
    if (!task) return;
    if (!advanceTask(state, task, worker, budget)) {
      if (drop()) continue;
      return;
    }
    if (task.remaining > 0) return;
    // Every task takes at least a minute, so the leftover shrinks below the budget.
    budget = Math.min(budget, -task.remaining);
    done(task);
  }
}

/**
 * One game minute of player work on the head of the task queue, more with
 * the 'hands' way to sell (#268). Invalid tasks
 * are skipped. During a power cut (#133) brewing waits in the queue and the
 * player works on the first task that is not a brew.
 */
export function updatePlayerTasks(state: GameState): void {
  let at = 0;
  workMinute(
    state,
    null,
    playerSpeedMult(state),
    () => {
      at = isPowerOut(state) ? state.playerTasks.findIndex((t) => t.kind !== 'brew') : 0;
      return at < 0 ? null : (state.playerTasks[at] ?? null);
    },
    () => {
      state.playerTasks.splice(at, 1);
      return true;
    },
    (task) => {
      const i = state.playerTasks.indexOf(task);
      if (i >= 0) state.playerTasks.splice(i, 1);
      finishTask(state, task);
    },
  );
}
