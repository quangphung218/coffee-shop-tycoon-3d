// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { applyRestockSuggestion, dispatch, step } from '../../src/sim';
import { isClaimed } from '../../src/sim/orders';
import { createNewGame } from '../../src/sim/state';
import type { Command, GameState, StaffRole, StaffTaskKind } from '../../src/sim/types';
import { createMemoryStorage } from '../../src/save/storage';
import { createServeHints, nextServeLesson, SERVE_HINT_STEPS, type ServeHintStep } from '../../src/ui/hud/serveHints';

// #238: with staff hired on day 1 the serving lessons follow the work that is
// left for the player; with nobody serving, the 5 lessons keep their order.

const JOB: Record<ServeHintStep, StaffTaskKind> = { order: 'take_order', brew: 'brew', serve: 'serve', collect: 'collect', clean: 'clean' };

/** The command for the first job of `step` that nobody is on, or null. */
function job(s: GameState, step: ServeHintStep): Command | null {
  const open = (id: number): boolean => !isClaimed(s, JOB[step], id, null) && !s.playerTasks.some((t) => t.kind === JOB[step] && t.targetId === id);
  const customer = s.customers.find((c) => c.state === 'queueing' && open(c.id));
  const order = s.orders.find((o) => o.status === (step === 'brew' ? 'pending' : 'ready') && open(o.id));
  const table = s.tables.find((t) => (step === 'collect' ? t.cash > 0 : t.trash > 0 && t.cash <= 0) && open(t.id));
  if (step === 'order') return customer ? { type: 'take_order', customerId: customer.id } : null;
  if (step === 'brew') return order ? { type: 'brew', orderId: order.id } : null;
  if (step === 'serve') return order ? { type: 'deliver', orderId: order.id } : null;
  if (!table) return null;
  return step === 'collect' ? { type: 'collect_cash', tableId: table.id } : { type: 'clean_table', tableId: table.id };
}

interface Run {
  /** Minute each lesson was done. */
  at: Partial<Record<ServeHintStep, number>>;
  /** Order the lessons were done in. */
  order: ServeHintStep[];
  /** Longest stretch, game minutes, with a job of a lesson not done yet open to the player and no label. */
  gap: number;
  /** Labels taken away less than one game minute after they came, with their lesson not done. */
  flicker: number;
}

/** Day 1 until `until`, by a player who does only what a label shows or already taught, `react` game minutes (2 s at 1x = 4) after seeing it. */
function play(seed: number, roles: StaffRole[], until: number, react = 4): Run {
  const s = createNewGame('Quán Bài Học', 'normal', seed);
  for (const role of roles) expect(dispatch(s, { type: 'hire_staff', candidateId: s.candidates[0]!.id, role })).toBe(true);
  applyRestockSuggestion(s);
  const hints = createServeHints(createMemoryStorage(), () => ({ x: 1, y: 1 }));
  hints.start(s);
  expect(dispatch(s, { type: 'start_day' })).toBe(true);
  const run: Run = { at: {}, order: [], gap: 0, flicker: 0 };
  let shown: ServeHintStep | null = null;
  let since = 0;
  let free = 0;
  let bare: number | null = null;
  while (s.minute < until) {
    step(s, 1 / 15);
    s.events = [];
    hints.update(s, false);
    if (hints.step !== shown) {
      if (shown && !run.order.includes(shown) && s.minute - since < 0.99) run.flicker++;
      shown = hints.step;
      since = s.minute;
    }
    const now = shown && s.minute - since >= react ? job(s, shown) : null;
    if (shown && now && !run.order.includes(shown) && dispatch(s, now)) {
      hints.onCommand(now);
      run.at[shown] = s.minute;
      run.order.push(shown);
      free = s.minute + react;
    }
    if (s.minute >= free) {
      const taught = run.order.map((k) => job(s, k)).find((c) => c !== null);
      if (taught && dispatch(s, taught)) free = s.minute + react;
    }
    const missed = hints.step === null && SERVE_HINT_STEPS.some((k) => !run.order.includes(k) && job(s, k) !== null);
    if (!missed) bare = null;
    else run.gap = Math.max(run.gap, s.minute - (bare ??= s.minute));
  }
  hints.stop();
  return run;
}

describe('#238 serving lessons with a Barista from the morning of day 1', () => {
  it.each([[31, 2], [32, 2], [33, 2], [31, 4], [32, 4], [33, 4]])('seed %i, %i minutes to react: the first lesson is done within the first hour, not after hours', (seed, react) => {
    const run = play(seed, ['barista'], 13 * 60, react);
    expect(run.flicker).toBe(0);
    expect(Math.min(...Object.values(run.at))).toBeLessThan(8 * 60);
    // The three jobs a Barista leaves are all learned in the first 90 minutes.
    for (const k of ['serve', 'collect', 'clean'] as const) expect(run.at[k]).toBeLessThan(8 * 60 + 30);
    // No job of an open lesson is without a label, but for the minute in which a free Barista takes it.
    expect(run.gap).toBeLessThanOrEqual(1.1);
  });

  it.each([31, 32, 33])('seed %i: a Barista and a server leave no open job without a label either', (seed) => {
    expect(play(seed, ['barista', 'server'], 13 * 60).gap).toBeLessThanOrEqual(1.1);
  });
});

describe('#238 the 5 lessons keep their order while nobody serves', () => {
  it.each([[[]], [['none']], [['marketer']]] as StaffRole[][][])('staff roles %j', (roles) => {
    expect(play(31, roles, 10 * 60).order).toEqual(SERVE_HINT_STEPS);
  });

  it('a step without a job waits: money on a table does not come before the first order', () => {
    const s = createNewGame('Quán Một', 'normal', 7);
    dispatch(s, { type: 'start_day' });
    s.tables[0]!.cash = 20_000;
    s.tables[1]!.trash = 1;
    expect(nextServeLesson(s, new Set())).toBeNull();
    expect(nextServeLesson(s, new Set<ServeHintStep>(['order', 'brew', 'serve']))?.step).toBe('collect');
  });
});

describe('#238 which lesson shows with staff', () => {
  function shop(...roles: StaffRole[]): GameState {
    const s = createNewGame('Quán Thuê', 'normal', 7);
    for (const role of roles) dispatch(s, { type: 'hire_staff', candidateId: s.candidates[0]!.id, role });
    dispatch(s, { type: 'start_day' });
    while (!s.customers.some((c) => c.state === 'queueing')) step(s, 0.1);
    s.tables[0]!.cash = 20_000;
    return s;
  }

  it('money on a table comes before an order the Barista takes', () => {
    const s = shop('barista');
    s.staff[0]!.task = { kind: 'brew', targetId: 999, remaining: 9 };
    expect(nextServeLesson(s, new Set())?.step).toBe('collect');
    // The rest is learned: the order shows while the Barista is busy, and not while a free one is about to take it.
    const learned = new Set<ServeHintStep>(['serve', 'collect', 'clean']);
    expect(nextServeLesson(s, learned)?.step).toBe('order');
    s.staff[0]!.task = null;
    expect(nextServeLesson(s, learned)).toBeNull();
  });

  it('never points at a job a staff member is on', () => {
    const s = shop('barista', 'server');
    s.staff[1]!.task = { kind: 'collect', targetId: s.tables[0]!.id, remaining: 1 };
    s.staff[0]!.task = { kind: 'brew', targetId: 999, remaining: 9 };
    s.tables[2]!.cash = 10_000;
    const learned = new Set<ServeHintStep>(['order', 'brew', 'serve', 'clean']);
    expect(nextServeLesson(s, learned)?.target).toEqual({ kind: 'table', id: s.tables[2]!.id });
  });
});
