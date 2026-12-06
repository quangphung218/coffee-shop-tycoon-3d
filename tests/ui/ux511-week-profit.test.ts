// @vitest-environment jsdom
// UX-511: the week end shows one week profit. "So với tuần N" reads the same
// number as "Lợi nhuận tuần" (daily profits less trừ dần tiền nâng cấp), and
// the charge has one name on Việc and the week end.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { createMemoryStorage } from '../../src/save/storage';
import { weekIndex } from '../../src/sim/progression';
import type { GameState } from '../../src/sim/types';
import { formatMoney } from '../../src/ui/core/format';
import { createShell, type Shell } from '../../src/ui/screens/shell';
import { STRATEGIES, playWeeks } from '../longsim/run';

const WEEK = 2;
let shell: Shell | null = null;
let atEnd: GameState;

afterEach(() => {
  shell?.dispose();
  shell = null;
  document.body.replaceChildren();
});

beforeAll(() => {
  // c_spend buys upgrades every day, so week 2 carries an upgrade charge.
  let found: GameState | null = null;
  playWeeks('normal', 1, STRATEGIES.c_spend, WEEK, (state) => {
    if (weekIndex(state) === WEEK && state.week?.result) found = structuredClone({ ...state, events: [] });
  });
  expect(found).not.toBeNull();
  atEnd = found!;
}, 300_000);

function openWeekEnd(state: GameState): HTMLElement {
  const root = document.createElement('div');
  document.body.append(root);
  shell = createShell({ root, storage: createMemoryStorage(), settings: { ...DEFAULT_SETTINGS }, seed: () => 99 });
  shell.startGame(state);
  shell.report.el.querySelector<HTMLButtonElement>('.rpt-foot .btn-primary')!.click();
  const el = root.querySelector<HTMLElement>('[data-screen="weekEnd"]')!;
  expect(el.hidden).toBe(false);
  return el;
}

describe(`UX-511 week end, c_spend week ${WEEK}`, () => {
  it('the week has an upgrade charge, so the two counts would differ', () => {
    const row = atEnd.week!.archive!.at(-1)!;
    expect(row.index).toBe(WEEK);
    expect(row.upgradeCharge).toBeGreaterThan(0);
  });

  it('"So với tuần 1" shows the same profit as "Lợi nhuận tuần"', () => {
    const el = openWeekEnd(structuredClone(atEnd));
    const r = atEnd.week!.result!;
    const shown = el.querySelector('[data-block="profit"] .wk-goal-num b')!.textContent;
    expect(shown).toBe(r.profit! < 0 ? `−${formatMoney(-r.profit!)}` : formatMoney(r.profit!));
    const cell = el.querySelector('[data-block="compare"] [data-stat="profit"] td:nth-child(2)')!.textContent;
    expect(cell).toBe(formatMoney(r.profit!));
    // The formula ends on that number and names the charge "trừ dần tiền nâng cấp".
    const formula = el.querySelector('[data-line="profit-formula"]')!.textContent!;
    expect(formula).toContain(' − trừ dần tiền nâng cấp ');
    expect(formula.endsWith(` = ${shown}`)).toBe(true);
    expect(el.querySelector('[data-block="profit-rule"]')!.textContent).toContain('trừ dần tiền nâng cấp');
    expect(el.textContent).not.toMatch(/khấu hao|gánh|trừ tiền nâng cấp/);
    expect(el.querySelector('[data-action="menu"]')!.textContent).toBe('Về màn hình chính');
  });
});
