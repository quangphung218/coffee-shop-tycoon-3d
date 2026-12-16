// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createNewGame } from '../../src/sim/state';
import type { DailyReport, GameState } from '../../src/sim/types';
import { createDailyReport } from '../../src/ui/report';

// #177: Chơi tự do (#136) has no week goal, points or cups. The Việc sheet
// (tasks.ts) and the week-end screen hide them; the Daily Report showed
// "Hiện 21 điểm · cần 70 để 2 cúp" and the three week targets.

afterEach(() => document.body.replaceChildren());

function report(): DailyReport {
  return {
    day: 3,
    revenue: 1_200_000,
    ingredientCost: 300_000,
    wages: 200_000,
    marketingCost: 0,
    profit: 700_000,
    money: 2_600_000,
    customersArrived: 50,
    customersServed: 45,
    customersLost: 5,
    topSellers: [],
    outOfStock: [],
    ratingStart: 3.8,
    ratingEnd: 3.9,
    reviews: [],
    suggestions: [],
  };
}

function atReport(sandbox: boolean): GameState {
  const state = createNewGame('Quán Tự Do', 'normal', 12345, { sandbox });
  state.day = 3;
  state.phase = 'report';
  state.lastReport = report();
  return state;
}

function mount(state: GameState): HTMLElement {
  const view = createDailyReport({ dispatch: () => true });
  document.body.append(view.el);
  view.update(state, true);
  return view.el;
}

describe('Daily Report in Chơi tự do (#177)', () => {
  it('a normal game shows the week goal: its bars, targets and the cups line', () => {
    const week = mount(atReport(false)).querySelector('[data-block="week"]')!;
    expect(week.classList.contains('is-goal')).toBe(true);
    expect(week.textContent).toMatch(/cúp/);
  });

  it('sandbox keeps the week label, with no points, cups, targets or bar', () => {
    const el = mount(atReport(true));
    const week = el.querySelector('[data-block="week"]')!;
    expect(week).not.toBeNull();
    expect(week.textContent).toMatch(/Tuần 1/);
    expect(week.classList.contains('is-goal')).toBe(false);
    expect(week.querySelector('[role="progressbar"], .rpt-bar-track')).toBeNull();
    expect(week.textContent).not.toMatch(/cúp|điểm|mục tiêu/i);
    expect(el.textContent).not.toMatch(/cúp/);
  });
});
