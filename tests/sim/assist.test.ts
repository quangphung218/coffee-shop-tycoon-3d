import { describe, expect, it } from 'vitest';
import { spawnCustomer } from '../../src/sim/customers';
import { ASSIST_PATIENCE_MULT } from '../../src/sim/data/difficulty';
import { dispatch, step } from '../../src/sim/index';
import { buildDailyReport } from '../../src/sim/report';
import { experienceOf } from '../../src/sim/reviews';
import { VIP_FROM_MINUTE } from '../../src/sim/specialOrders';
import { createNewGame } from '../../src/sim/state';
import type { Customer, GameState } from '../../src/sim/types';
import { scoreWeek } from '../../src/sim/week';
import { playDay } from '../integration/helpers';

/** An open shop on `day` with every item on, at `minute`, nobody inside. */
function openOn(seed: number, day: number, minute: number): GameState {
  const s = createNewGame('Quán Hỗ trợ', 'normal', seed);
  for (const m of s.menu) m.enabled = true;
  dispatch(s, { type: 'start_day' });
  s.day = day;
  s.today.day = day;
  s.minute = minute;
  s.events = [];
  return s;
}

/** The same spawn in two copies of `base`, the second with the assist on. */
function spawnPair(base: GameState): { off: Customer; on: Customer; offState: GameState; onState: GameState } {
  const offState = structuredClone(base);
  const onState = structuredClone(base);
  expect(dispatch(onState, { type: 'set_assist', patience: true })).toBe(true);
  const off = spawnCustomer(offState);
  const on = spawnCustomer(onState);
  if (!off || !on) throw new Error('no customer');
  return { off, on, offState, onState };
}

describe('#137 patience assist', () => {
  it('gives a new customer exactly 1.5× the patience the same seed gives without it, and draws nothing extra', () => {
    let vips = 0;
    let regulars = 0;
    for (let day = 1; day <= 40; day++) {
      // At VIP_FROM_MINUTE with no arrival yet, the first customer of a VIP day is the VIP.
      for (const minute of [8 * 60, VIP_FROM_MINUTE, 15 * 60]) {
        const { off, on, offState, onState } = spawnPair(openOn(7 + day, day, minute));
        expect(on.maxPatience).toBe(off.maxPatience * ASSIST_PATIENCE_MULT);
        expect(on.patience).toBe(on.maxPatience);
        expect(on.assisted).toBe(true);
        expect(off.assisted).toBeUndefined();
        // Same draws: order, look, persona, VIP and regular, and the RNG left in the same place.
        expect({ ...on, patience: 0, maxPatience: 0, assisted: undefined }).toEqual({ ...off, patience: 0, maxPatience: 0, assisted: undefined });
        expect(onState.rngState).toBe(offState.rngState);
        if (on.vip) vips++;
        if (on.regularId) regulars++;
      }
    }
    // The sample covers the multipliers that stack with it.
    expect(vips).toBeGreaterThan(0);
    expect(regulars).toBeGreaterThan(0);
  });

  it('leaves customers already in the shop as they came in, both ways', () => {
    const s = openOn(42, 3, 9 * 60);
    const before = spawnCustomer(s)!;
    const kept = { patience: before.patience, maxPatience: before.maxPatience };
    dispatch(s, { type: 'set_assist', patience: true });
    expect(before).toMatchObject(kept);
    expect(before.assisted).toBeUndefined();
    const helped = spawnCustomer(s)!;
    expect(helped.assisted).toBe(true);
    const helpedMax = helped.maxPatience;
    dispatch(s, { type: 'set_assist', patience: false });
    expect(helped.maxPatience).toBe(helpedMax);
    expect(helped.assisted).toBe(true);
    expect(spawnCustomer(s)!.assisted).toBeUndefined();
  });

  it('switches in any phase and is kept in the state', () => {
    const s = createNewGame('Quán', 'normal', 5);
    expect(s.assist).toBeUndefined();
    expect(s.phase).toBe('preparation');
    expect(dispatch(s, { type: 'set_assist', patience: true })).toBe(true);
    expect(s.assist).toEqual({ patience: true });
    dispatch(s, { type: 'start_day' });
    expect(dispatch(s, { type: 'set_assist', patience: false })).toBe(true);
    expect(s.assist).toEqual({ patience: false });
  });

  it('rates the same wait the same: the extra patience never buys better stars', () => {
    const { off, on, offState, onState } = spawnPair(openOn(42, 3, 9 * 60));
    for (const waited of [0, 5, 12, off.maxPatience - 1, off.maxPatience + 3]) {
      off.patience = off.maxPatience - waited;
      on.patience = on.maxPatience - waited;
      const a = experienceOf(offState, off, 'served');
      const b = experienceOf(onState, on, 'served');
      if (a.kind !== 'served' || b.kind !== 'served') throw new Error('served');
      // Past the usual patience (only an assisted customer is still there) the share stays at 1.
      expect(b.waitShare, `waited ${waited}`).toBeCloseTo(a.waitShare, 10);
    }
  });

  it('marks the day, its report and the week "assisted", and scores the week the same', () => {
    const s = createNewGame('Quán Tuần', 'normal', 99);
    dispatch(s, { type: 'set_assist', patience: true });
    playDay(s);
    expect(s.today.assisted).toBe(true);
    expect(s.lastReport?.assisted).toBe(true);

    const plain = createNewGame('Quán Tuần', 'normal', 99);
    playDay(plain);
    expect(plain.today.assisted).toBeUndefined();
    expect(plain.lastReport?.assisted).toBeUndefined();

    // The same week with one day marked: only the mark differs.
    const week = structuredClone(plain);
    const marked = structuredClone(plain);
    marked.today.assisted = true;
    const a = scoreWeek(week)!;
    const b = scoreWeek(marked)!;
    expect(a.assisted).toBeUndefined();
    expect(b.assisted).toBe(true);
    expect({ ...b, assisted: undefined }).toEqual({ ...a, assisted: undefined });
    expect({ ...buildDailyReport(marked), assisted: undefined }).toEqual({ ...buildDailyReport(week), assisted: undefined });
  });

  it('does not mark a day when the assist is on but nobody came in with it', () => {
    const s = openOn(42, 3, 9 * 60);
    spawnCustomer(s);
    dispatch(s, { type: 'set_assist', patience: true });
    step(s, 0);
    expect(s.today.assisted).toBeUndefined();
    spawnCustomer(s);
    expect(s.today.assisted).toBe(true);
  });
});
