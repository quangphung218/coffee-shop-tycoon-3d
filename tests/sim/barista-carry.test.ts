import { describe, expect, it } from 'vitest';
import { dispatch, step } from '../../src/sim/index';
import { BARISTA_CARRY_WAIT, BARISTA_SERVE_MINUTES, TASK_MINUTES } from '../../src/sim/orders';
import { findJob } from '../../src/sim/staff';
import { createNewGame } from '../../src/sim/state';
import type { GameState, Order, StaffRole } from '../../src/sim/types';
import { playDay } from '../integration/helpers';

/** Hires the cheapest candidate into `role`. */
function hire(state: GameState, role: StaffRole): void {
  const pick = [...state.candidates].sort((a, b) => a.wagePerDay - b.wagePerDay || a.id - b.id)[0]!;
  expect(dispatch(state, { type: 'hire_staff', candidateId: pick.id, role })).toBe(true);
}

describe('PO việc 5: a lone barista carries drinks nobody else carries', () => {
  it('1 barista, owner never taps, Normal seed 1: 14 days without bankruptcy, >= 30% of arrivals served', () => {
    const state = createNewGame('Quán 1 pha chế', 'normal', 1);
    hire(state, 'barista');
    let arrived = 0;
    let served = 0;
    for (let day = 1; day <= 14; day++) {
      if (day > 1) expect(dispatch(state, { type: 'next_day' })).toBe(true);
      // Between days only: the morning restock every longsim bot does. No taps while open.
      dispatch(state, { type: 'apply_restock' });
      playDay(state, { play: false });
      arrived += state.today.customersArrived;
      served += state.today.customersServed;
      expect(state.bankrupt, `bankrupt on day ${state.day}`).toBe(false);
    }
    expect(state.staff.map((s) => s.role)).toEqual(['barista']);
    expect(served / arrived, `served ${served} of ${arrived}`).toBeGreaterThanOrEqual(0.3);
  });
});

/** An open shop with one ready order and the given staff roles; the order has waited `waited` minutes. */
function shopWithReadyOrder(roles: StaffRole[], waited: number): { state: GameState; order: Order } {
  const state = createNewGame('Quán thử', 'normal', 3);
  for (const role of roles) hire(state, role);
  expect(dispatch(state, { type: 'start_day' })).toBe(true);
  step(state, 1);
  state.customers = [];
  state.orders = [];
  state.playerTasks = [];
  for (const s of state.staff) s.task = null;
  const order: Order = { id: 9001, customerId: 9002, itemId: 'espresso', status: 'ready', remaining: 0, staffId: null, readyAt: state.minute - waited };
  state.orders.push(order);
  return { state, order };
}

describe('barista carry rule', () => {
  it('a barista does not carry a drink that has waited less than BARISTA_CARRY_WAIT minutes', () => {
    const { state } = shopWithReadyOrder(['barista'], BARISTA_CARRY_WAIT - 1);
    expect(findJob(state, state.staff[0]!)).toBeNull();
  });

  it('a barista carries a drink that has waited BARISTA_CARRY_WAIT minutes, slower than a server', () => {
    const { state, order } = shopWithReadyOrder(['barista'], BARISTA_CARRY_WAIT);
    expect(findJob(state, state.staff[0]!)).toEqual({ kind: 'serve', targetId: order.id, remaining: BARISTA_SERVE_MINUTES });
    expect(BARISTA_SERVE_MINUTES).toBeGreaterThan(TASK_MINUTES.serve);
  });

  it('a drink from an old save without readyAt counts as waited long enough', () => {
    const { state, order } = shopWithReadyOrder(['barista'], 0);
    delete order.readyAt;
    expect(findJob(state, state.staff[0]!)?.kind).toBe('serve');
  });

  it('with a server on the team the barista never takes a serve task, however long the drink waits', () => {
    const { state } = shopWithReadyOrder(['barista', 'server'], 60);
    const barista = state.staff.find((s) => s.role === 'barista')!;
    const server = state.staff.find((s) => s.role === 'server')!;
    // The server is busy elsewhere: the drink still waits for them.
    server.task = { kind: 'collect', targetId: 1, remaining: 1 };
    expect(findJob(state, barista)).toBeNull();
    server.task = null;
    expect(findJob(state, server)?.kind).toBe('serve');
    expect(findJob(state, server)?.remaining).toBe(TASK_MINUTES.serve);
  });

  it('a barista leaves a drink the owner has queued at the head of their tasks', () => {
    const { state, order } = shopWithReadyOrder(['barista'], 30);
    state.playerTasks.push({ kind: 'serve', targetId: order.id, remaining: TASK_MINUTES.serve });
    expect(findJob(state, state.staff[0]!)).toBeNull();
  });

  it('brewing marks the minute a drink becomes ready (the clock moves before staff work in a tick)', () => {
    const { state } = shopWithReadyOrder(['barista'], 0);
    state.orders = [{ id: 9010, customerId: 9002, itemId: 'espresso', status: 'pending', remaining: 0.5, staffId: null }];
    step(state, 1);
    const order = state.orders.find((o) => o.id === 9010);
    expect(order?.status).toBe('ready');
    expect(order?.readyAt).toBe(state.minute);
  });

  it('the barista picks the drink up BARISTA_CARRY_WAIT minutes after it was brewed, not earlier', () => {
    const { state } = shopWithReadyOrder(['barista'], 0);
    state.orders = [{ id: 9010, customerId: 9002, itemId: 'espresso', status: 'pending', remaining: 0.5, staffId: null }];
    const barista = state.staff[0]!;
    step(state, 1);
    const readyAt = state.orders[0]!.readyAt!;
    while (state.minute < readyAt + BARISTA_CARRY_WAIT - 1) {
      step(state, 1);
      expect(barista.task?.kind, `minute ${state.minute}`).not.toBe('serve');
    }
    step(state, 1);
    expect(state.minute - readyAt).toBe(BARISTA_CARRY_WAIT);
    expect(barista.task?.kind).toBe('serve');
  });
});

describe('barista carry: combinations', () => {
  it('two baristas and no server: only one of them carries a drink', () => {
    const { state, order } = shopWithReadyOrder(['barista', 'barista'], 30);
    const [a, b] = state.staff;
    a!.task = findJob(state, a!);
    expect(a!.task).toEqual({ kind: 'serve', targetId: order.id, remaining: BARISTA_SERVE_MINUTES });
    expect(findJob(state, b!)).toBeNull();
  });

  it('a barista mid-brew finishes the brew first, then carries before brewing the next pending order', () => {
    const { state, order } = shopWithReadyOrder(['barista'], 30);
    const barista = state.staff[0]!;
    state.orders.push(
      { id: 9020, customerId: 9003, itemId: 'espresso', status: 'brewing', remaining: 2, staffId: barista.id },
      { id: 9021, customerId: 9004, itemId: 'espresso', status: 'pending', remaining: 3, staffId: null },
    );
    barista.task = { kind: 'brew', targetId: 9020, remaining: 2 };
    step(state, 1);
    expect(barista.task?.kind).toBe('brew');
    // The brew ends this minute; the rest of the minute goes to the waiting drink, not to order 9021.
    for (let i = 0; i < 2 && barista.task?.kind !== 'serve'; i++) step(state, 1);
    expect(barista.task).toMatchObject({ kind: 'serve', targetId: order.id });
    expect(state.orders.find((o) => o.id === 9021)?.status).toBe('pending');
  });

  it('a server fired mid-day: the barista starts carrying the next minute', () => {
    const { state, order } = shopWithReadyOrder(['barista', 'server'], 30);
    const barista = state.staff.find((s) => s.role === 'barista')!;
    const server = state.staff.find((s) => s.role === 'server')!;
    server.task = { kind: 'collect', targetId: 1, remaining: 5 };
    expect(findJob(state, barista)).toBeNull();
    expect(dispatch(state, { type: 'fire_staff', staffId: server.id })).toBe(true);
    step(state, 1);
    expect(barista.task).toMatchObject({ kind: 'serve', targetId: order.id });
  });

  it('a server reassigned to another role: the barista carries', () => {
    const { state, order } = shopWithReadyOrder(['barista', 'server'], 30);
    const barista = state.staff.find((s) => s.role === 'barista')!;
    const server = state.staff.find((s) => s.role === 'server')!;
    expect(dispatch(state, { type: 'assign_role', staffId: server.id, role: 'cleaner' })).toBe(true);
    expect(findJob(state, barista)).toMatchObject({ kind: 'serve', targetId: order.id });
  });

  it("a deliver the owner queued behind another task is not claimed: the barista takes the drink (as a server would) and the owner's task is dropped when it comes up", () => {
    const { state, order } = shopWithReadyOrder(['barista'], 30);
    state.playerTasks.push({ kind: 'clean', targetId: 1, remaining: 2 }, { kind: 'serve', targetId: order.id, remaining: TASK_MINUTES.serve });
    expect(findJob(state, state.staff[0]!)).toMatchObject({ kind: 'serve', targetId: order.id });
  });
});
