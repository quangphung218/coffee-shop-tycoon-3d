import { describe, expect, it } from 'vitest';
import { dispatch, step } from '../../src/sim';
import { createNewGame } from '../../src/sim/state';
import { closeDay } from '../../src/sim/report';
import { DIFFICULTIES } from '../../src/sim/data/difficulty';

// UX-509: the day report knows the money the day began with, so "Tiền: A → B" can be shown.
describe('UX-509 moneyStart', () => {
  it('a new game starts day 1 with the starting money; the report carries it', () => {
    const s = createNewGame('Quán Tiền', 'normal', 7);
    expect(s.today.moneyStart).toBe(DIFFICULTIES.normal.startMoney);
    // A purchase before opening does not move it.
    s.money -= 50_000;
    expect(closeDay(s).moneyStart).toBe(DIFFICULTIES.normal.startMoney);
  });

  it('the next day starts from the money left at the end of the last one', () => {
    const s = createNewGame('Quán Tiền', 'normal', 7);
    expect(dispatch(s, { type: 'start_day' })).toBe(true);
    for (let i = 0; i < 10_000 && s.phase !== 'report'; i++) step(s, 1);
    expect(s.phase).toBe('report');
    const left = s.money;
    expect(dispatch(s, { type: 'next_day' })).toBe(true);
    expect(s.day).toBe(2);
    expect(s.today.moneyStart).toBe(left);
  });
});
