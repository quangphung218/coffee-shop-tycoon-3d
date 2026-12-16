import { describe, expect, it } from 'vitest';
import { dispatch, step } from '../../src/sim';
import { isOpen } from '../../src/sim/clock';
import { messageText } from '../../src/sim/notify';
import { SKIP_CHUNK_MINUTES, skipBlockedReason, skipFrame, skipWarningMessage } from '../../src/sim/skip';
import { createNewGame, generateCandidates, withTraits } from '../../src/sim/state';
import type { Difficulty, GameEvent, GameState, StaffRole } from '../../src/sim/types';

/** A new game with one member on each of `roles`, money to spare. */
function staffed(seed: number, roles: readonly StaffRole[] = ['barista', 'server', 'cleaner'], difficulty: Difficulty = 'normal'): GameState {
  const s = createNewGame('Quán Tua', difficulty, seed);
  s.money = 1e9;
  if (roles.length > s.candidates.length) {
    s.candidates = withTraits(s.seed, generateCandidates(s, s.nextId, roles.length, 1));
    s.nextId += roles.length;
  }
  for (const role of roles) expect(dispatch(s, { type: 'hire_staff', candidateId: s.candidates[0]!.id, role })).toBe(true);
  s.events = [];
  return s;
}

/** A clock that moves 1 ms each time it is read. */
function fakeNow(): () => number {
  let t = 0;
  return () => t++;
}

interface Played {
  state: GameState;
  events: GameEvent[];
  frames: number;
}

/** Runs the open day to the report the way the frame loop does: `frame` once per frame, events cleared after each. */
function playOut(state: GameState, frame: (s: GameState) => void): Played {
  const events: GameEvent[] = [];
  let frames = 0;
  while (isOpen(state)) {
    frame(state);
    events.push(...state.events);
    state.events = [];
    if (++frames > 200_000) throw new Error('day never ended');
  }
  return { state, events, frames };
}

const byMinute = (s: GameState) => playOut(s, (x) => step(x, 1));
const at1x = (s: GameState) => playOut(s, (x) => step(x, (1 / 60) * 2));
const skipped = (s: GameState) => {
  const now = fakeNow();
  return playOut(s, (x) => {
    skipFrame(x, now, 3);
  });
};

/** The three ways to the end of the same day give the same state and the same events. */
function expectSameDay(start: GameState): Played {
  const a = byMinute(structuredClone(start));
  const b = skipped(structuredClone(start));
  const c = at1x(structuredClone(start));
  expect(a.state.phase).toBe('report');
  expect(b.frames).toBeLessThanOrEqual(a.frames);
  expect(JSON.stringify(b.state)).toBe(JSON.stringify(a.state));
  expect(JSON.stringify(c.state)).toBe(JSON.stringify(a.state));
  expect(b.events).toEqual(a.events);
  expect(c.events).toEqual(a.events);
  return a;
}

describe('#132 skip to closing gives the same day', () => {
  it('a whole staffed day, on every difficulty', () => {
    for (const d of ['easy', 'normal', 'hard'] as const) {
      const s = staffed(42, ['barista', 'server', 'cleaner'], d);
      expect(dispatch(s, { type: 'start_day' })).toBe(true);
      const a = expectSameDay(s);
      expect(a.state.today.customersServed).toBeGreaterThan(0);
      // A whole day takes many skip frames (3 ms budget, 1 ms a chunk) but far fewer than minutes.
      expect(skipped(structuredClone(s)).frames).toBeGreaterThan(10);
    }
  });

  it('day 7, whose end scores the week', () => {
    let s = staffed(7);
    for (let day = 1; day <= 6; day++) {
      if (day > 1) expect(dispatch(s, { type: 'next_day' })).toBe(true);
      expect(dispatch(s, { type: 'start_day' })).toBe(true);
      s = skipped(s).state;
    }
    expect(dispatch(s, { type: 'next_day' })).toBe(true);
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    const a = expectSameDay(s);
    expect(a.events.some((e) => e.type === 'week_ended')).toBe(true);
  });

  it('started in the closing phase with customers still inside', () => {
    const s = staffed(3);
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    while (!(s.phase === 'closing' && s.customers.length > 0)) {
      step(s, 1);
      s.events = [];
    }
    expect(skipBlockedReason(s)).toBeNull();
    expectSameDay(s);
  });

  it('started mid-minute, with a fraction left over from 1x frames', () => {
    const s = staffed(11);
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    step(s, 37.4);
    s.events = [];
    expect(s.tickAccumulator).toBeCloseTo(0.4);
    expectSameDay(s);
  });
});

describe('#132 skipFrame', () => {
  it('stops when the frame budget is spent and goes on next frame', () => {
    const s = staffed(5);
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    const minute = s.minute;
    // The clock reads 0 at the start, 1 after the first chunk, 2 after the second: two chunks fit a 2 ms budget.
    expect(skipFrame(s, fakeNow(), 2)).toBe(false);
    expect(s.minute - minute).toBe(2 * SKIP_CHUNK_MINUTES);
  });

  it('does nothing while paused, then finishes the day once resumed', () => {
    const s = staffed(5);
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    s.paused = true;
    const minute = s.minute;
    expect(skipFrame(s, fakeNow(), 1000)).toBe(false);
    expect(s.minute).toBe(minute);
    s.paused = false;
    expect(skipFrame(s, () => 0, 1)).toBe(true);
    expect(s.phase).toBe('report');
  });

  it('reports the day over at once outside the open phases', () => {
    const s = staffed(5);
    expect(skipFrame(s, fakeNow(), 10)).toBe(true);
    expect(s.phase).toBe('preparation');
  });
});

describe('#132 skipBlockedReason', () => {
  it('needs the shop open', () => {
    const s = staffed(1);
    expect(skipBlockedReason(s)).toBe('Chỉ tua được khi quán đang mở cửa');
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    expect(skipBlockedReason(s)).toBeNull();
  });

  it('names every floor role without staff; the marketer is not needed', () => {
    const s = staffed(1, ['barista', 'marketer']);
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    expect(skipBlockedReason(s)).toBe('Thiếu Phục vụ, Dọn dẹp: cần người cho mọi vai mới tua được');
    // Day 2 on: nobody hired names every role (day 1 teaches serving yourself, below).
    const none = staffed(1, []);
    none.day = 2;
    expect(dispatch(none, { type: 'start_day' })).toBe(true);
    expect(skipBlockedReason(none)).toBe('Thiếu Pha chế, Phục vụ, Dọn dẹp: cần người cho mọi vai mới tua được');
  });

  it('UX-602: day 1 with nobody hired says it is a self-serve day, not which roles to hire', () => {
    const none = staffed(1, []);
    expect(none.day).toBe(1);
    expect(dispatch(none, { type: 'start_day' })).toBe(true);
    expect(skipBlockedReason(none)).toBe('Ngày 1 tự phục vụ; tua được khi đã có nhân viên');
    // Someone hired on day 1 (Chơi tự do hires at once): the missing roles again.
    const one = staffed(1, ['barista']);
    expect(dispatch(one, { type: 'start_day' })).toBe(true);
    expect(skipBlockedReason(one)).toBe('Thiếu Phục vụ, Dọn dẹp: cần người cho mọi vai mới tua được');
    // Before opening, the closed shop is the reason, as on any day.
    expect(skipBlockedReason(staffed(1, []))).toBe('Chỉ tua được khi quán đang mở cửa');
  });

  it('waits for the player’s own queued tasks', () => {
    const s = staffed(1);
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    while (!s.customers.some((c) => c.state === 'queueing')) step(s, 1);
    const c = s.customers.find((x) => x.state === 'queueing')!;
    expect(dispatch(s, { type: 'take_order', customerId: c.id })).toBe(true);
    expect(s.playerTasks.length).toBeGreaterThan(0);
    expect(skipBlockedReason(s)).toBe('Bạn còn việc trong hàng: làm xong rồi hãy tua');
  });
});

describe('skipWarningMessage: one Barista on a day that can be skipped', () => {
  const warning = (s: GameState): string | null => {
    const m = skipWarningMessage(s);
    return m ? messageText(m) : null;
  };

  it('reminds to hire a second Barista when the three roles have one Barista', () => {
    const s = staffed(1);
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    expect(skipBlockedReason(s)).toBeNull();
    expect(warning(s)).toBe('Chỉ có 1 Pha chế: khi tua, khách chờ đồ uống lâu. Thuê Pha chế thứ hai ở Nhân viên');
  });

  it('says nothing with two Baristas', () => {
    const s = staffed(1, ['barista', 'barista', 'server', 'cleaner']);
    expect(s.staff.filter((m) => m.role === 'barista')).toHaveLength(2);
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    expect(skipBlockedReason(s)).toBeNull();
    expect(warning(s)).toBeNull();
  });

  it('says nothing while the skip is blocked: the reason is the one line', () => {
    const closed = staffed(1);
    expect(warning(closed)).toBeNull();
    const missing = staffed(1, ['barista', 'server']);
    expect(dispatch(missing, { type: 'start_day' })).toBe(true);
    expect(warning(missing)).toBeNull();
  });
});
