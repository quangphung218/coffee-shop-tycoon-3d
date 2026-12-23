import { afterEach, describe, expect, it } from 'vitest';
import { DIFFICULTIES } from '../../src/sim/data/difficulty';
import { powerCutStart } from '../../src/sim/dayEvents';
import { dailyRent, totalWages } from '../../src/sim/economy';
import { step } from '../../src/sim/index';
import { BARISTA_WAIT_MINUTES, buildInsights } from '../../src/sim/insights';
import { wageMult } from '../../src/sim/policies';
import { HIRE_WAGE_DAYS, buildDailyReport } from '../../src/sim/report';
import { maxStaff } from '../../src/sim/staffGrowth';
import { MAX_CANDIDATE_SPEED, candidateWage, createNewGame, generateCandidates } from '../../src/sim/state';
import type { GameState, StaffRole, Suggestion } from '../../src/sim/types';
import { setLocale } from '../../src/ui/core/i18n';
import { roleForHire } from '../../src/ui/panels/staff';
import { TIP_PANEL, suggestionText } from '../../src/ui/report/report';

/**
 * The tip that asks for a second barista: one barista holds the shop up, a
 * server is there, the team has room and the shop can pay the wage.
 * Numbers behind it: docs/reports/steady-30.md.
 */

function hire(s: GameState, role: StaffRole): void {
  const [member] = generateCandidates({ rngState: s.nextId }, s.nextId++, 1, 1);
  member!.role = role;
  s.staff.push(member!);
}

const ARRIVED = 100;

/** A stocked evening: one barista and one server, `wait` minutes per customer waiting for the barista, money to spare. */
function evening(wait = BARISTA_WAIT_MINUTES, team: readonly StaffRole[] = ['barista', 'server']): GameState {
  const s = createNewGame('A', 'normal', 1);
  s.phase = 'report';
  for (const i of s.inventory) i.qty = 100000;
  s.money = 50_000_000;
  for (const role of team) hire(s, role);
  Object.assign(s.today, { customersArrived: ARRIVED, customersServed: ARRIVED, sold: { latte: ARRIVED }, baristaWaitMinutes: wait * ARRIVED });
  return s;
}

const tips = (s: GameState): Suggestion[] => buildDailyReport(s).suggestions;
const second = (s: GameState) => tips(s).find((t) => t.message?.key === 'report.tip.hireSecondBarista');
const waitAdvice = (s: GameState) => {
  s.today.waitCount = ARRIVED;
  s.today.waitMinutesSum = 30 * ARRIVED;
  return buildInsights(s, s.today).metrics.find((m) => m.id === 'avg_wait')!.adviceMessage?.key;
};

describe('the second barista tip', () => {
  afterEach(() => setLocale('vi'));

  it('comes first when each customer waits BARISTA_WAIT_MINUTES for the only barista, even if nobody left, and opens Nhân viên', () => {
    const [tip] = tips(evening());
    expect(tip).toMatchObject({ kind: 'hire_barista', message: { key: 'report.tip.hireSecondBarista', params: { m: BARISTA_WAIT_MINUTES } } });
    expect(tip!.text).toBe('Mỗi khách đợi Pha chế khoảng 10 phút: thuê Pha chế thứ hai, chọn người nhanh nhất');
    expect(TIP_PANEL[tip!.kind]).toBe('staff');
    setLocale('en');
    expect(suggestionText(tip!)).toBe('Each customer waits about 10 minutes for the Barista: hire a second Barista, the fastest one');
  });

  it('stays away below the wait, and with two baristas', () => {
    expect(second(evening(BARISTA_WAIT_MINUTES - 0.1))).toBeUndefined();
    expect(second(evening(40, ['barista', 'server', 'barista']))).toBeUndefined();
  });

  it('asks for a server first when nobody carries the drinks', () => {
    const s = evening(40, ['barista']);
    Object.assign(s.today, { customersServed: 80, customersLost: 20 });
    expect(second(s)).toBeUndefined();
    expect(tips(s)[0]!.kind).toBe('hire_server');
  });

  it('replaces the server tip while the one barista is the bottleneck', () => {
    const s = evening(40);
    Object.assign(s.today, { customersServed: 80, customersLost: 20 });
    expect(tips(s).map((t) => t.kind)).not.toContain('hire_server');
    expect(second(s)).toBeDefined();
  });

  it('asks for nobody when the team is full', () => {
    const s = evening(40);
    while (s.staff.length < maxStaff(s)) hire(s, 'server');
    Object.assign(s.today, { customersServed: 80, customersLost: 20, dirtyTableHits: 9 });
    expect(tips(s).filter((t) => t.kind.startsWith('hire_'))).toEqual([]);
    s.staff.pop();
    expect(second(s)).toBeDefined();
  });

  it('waits until the money covers tomorrow and HIRE_WAGE_DAYS days of the dearest wage', () => {
    for (const level of ['standard', 'high'] as const) {
      const s = evening(40);
      s.policies = { price: 'standard', wage: level };
      const need = totalWages(s) + dailyRent(s) + candidateWage(MAX_CANDIDATE_SPEED, DIFFICULTIES.normal.priceMult) * wageMult(s) * HIRE_WAGE_DAYS;
      s.money = Math.ceil(need);
      expect(second(s), level).toBeDefined();
      s.money = Math.ceil(need) - 1;
      expect(second(s), level).toBeUndefined();
      // Another server would not help either.
      Object.assign(s.today, { customersServed: 80, customersLost: 20 });
      expect(tips(s).map((t) => t.kind), level).not.toContain('hire_server');
    }
  });

  it('goes after the restock when empty stock cost more customers than waiting', () => {
    const s = evening(40);
    Object.assign(s.today, { customersServed: 90, customersLost: 10, outOfStock: { latte: 8 } });
    expect(tips(s).slice(0, 2).map((t) => t.kind)).toEqual(['restock', 'hire_barista']);
  });

  it('says nothing for a day without the count (a save from before it), and keeps the old server tip', () => {
    const s = evening();
    delete s.today.baristaWaitMinutes;
    Object.assign(s.today, { customersServed: 80, customersLost: 20 });
    expect(second(s)).toBeUndefined();
    expect(tips(s)[0]!.kind).toBe('hire_server');
  });

  it('does not count a day the barista stood at the festival stall', () => {
    const s = evening(40);
    s.week!.plan[0] = { day: 1, weather: 'sunny', event: 'street_festival_stall', decision: 'accepted' };
    s.today.dayEvent = { stallStaffId: s.staff.find((m) => m.role === 'server')!.id } as never;
    expect(second(s)).toBeDefined();
    s.today.dayEvent = { stallStaffId: s.staff.find((m) => m.role === 'barista')!.id } as never;
    expect(second(s)).toBeUndefined();
  });

  it('says nothing with auto-assign on until the next hire would become a barista', () => {
    const s = evening(40);
    s.autoAssign = true;
    Object.assign(s.today, { customersServed: 80, customersLost: 20 });
    expect(tips(s).filter((t) => t.kind.startsWith('hire_'))).toEqual([]);
    hire(s, 'cleaner');
    expect(second(s)).toBeDefined();
  });

  it('starts the new hire as a barista in Nhân viên while the tip is open, then goes back to the default plan', () => {
    const s = evening(2);
    s.lastReport = buildDailyReport(s);
    expect(roleForHire(s)).toBe('cleaner');
    const asked = evening(40);
    asked.lastReport = buildDailyReport(asked);
    expect(roleForHire(asked)).toBe('barista');
    hire(asked, 'barista');
    expect(roleForHire(asked)).toBe('barista'); // Slot 4 of the default plan.
    hire(asked, 'cleaner');
    expect(roleForHire(asked)).toBe('server');
  });

  it('"Tuyển" gives the role every hire tip asks for, once', () => {
    const cases: [StaffRole[], Partial<GameState['today']>, StaffRole][] = [
      [['server'], { customersServed: 80, customersLost: 20 }, 'barista'],
      [['barista', 'server'], { customersServed: 80, customersLost: 20, baristaWaitMinutes: undefined }, 'server'],
      [['barista', 'server', 'barista'], { dirtyTableHits: 9 }, 'cleaner'],
      [['barista', 'server', 'barista'], { customersServed: 80, customersLost: 20 }, 'server'],
    ];
    for (const [team, day, role] of cases) {
      const s = evening(2, team);
      Object.assign(s.today, day);
      s.lastReport = buildDailyReport(s);
      expect(s.lastReport.suggestions[0]!.kind).toBe(`hire_${role}`);
      expect(roleForHire(s), team.join()).toBe(role);
      const plan = roleForHire({ ...s, lastReport: null } as GameState);
      expect(plan, team.join()).not.toBe(role);
      // A save from before the count follows the plan.
      const old = structuredClone(s);
      delete old.lastReport!.staffCount;
      expect(roleForHire(old)).toBe(plan);
      hire(s, role);
      expect(roleForHire(s)).toBe(roleForHire({ ...s, lastReport: null } as GameState));
    }
  });

  it('gives the long-wait advice the same answer as the tip', () => {
    expect(waitAdvice(evening(40))).toBe('report.advice.waitSecondBarista');
    expect(waitAdvice(evening(2))).toBe('report.advice.waitServer');
    expect(waitAdvice(evening(40, ['server']))).toBe('report.advice.waitBarista');
  });
});

describe('today.baristaWaitMinutes', () => {
  /** An open shop with nobody working, one customer in line and one order nobody started. */
  function open(): GameState {
    const s = createNewGame('A', 'normal', 1);
    s.phase = 'opening';
    const base = { patience: 1e6, maxPatience: 1e6, order: 'latte', pos: { x: 0, z: 0 }, path: [], tableId: null };
    s.customers = [
      { ...base, id: 9001, state: 'queueing' },
      { ...base, id: 9002, state: 'waiting' },
      { ...base, id: 9003, state: 'waiting' },
    ] as never;
    s.orders = [
      { id: 9101, customerId: 9002, itemId: 'latte', status: 'pending', remaining: 3, staffId: null },
      { id: 9102, customerId: 9003, itemId: 'latte', status: 'ready', remaining: 0, staffId: null, readyAt: s.minute },
    ];
    s.nextId = 9200;
    return s;
  }

  /** What one more minute adds, less the customers who came in during it. */
  function minute(s: GameState): number {
    const before = s.today.baristaWaitMinutes!;
    step(s, 1);
    return s.today.baristaWaitMinutes! - before - s.customers.filter((c) => c.id < 9000 || c.id >= 9200).filter((c) => c.state === 'queueing').length;
  }

  it('counts who is in line and who waits for a drink nobody started, not a drink ready to carry', () => {
    expect(minute(open())).toBe(2);
  });

  it('leaves out the orders a power cut holds up', () => {
    const s = open();
    s.week!.plan[0] = { day: 1, weather: 'sunny', event: 'power_cut' };
    s.minute = powerCutStart(s.seed, s.day);
    expect(minute(s)).toBe(1);
  });

  it('stays absent on a day begun before the count existed', () => {
    const s = open();
    delete s.today.baristaWaitMinutes;
    step(s, 1);
    expect(s.today.baristaWaitMinutes).toBeUndefined();
  });
});
