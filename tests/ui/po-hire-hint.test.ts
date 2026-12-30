// @vitest-environment jsdom
// PO v0.47.1 việc 2: a shop with under 2 staff that drops below 2 cups under
// the size goal (week 9 on) is told to hire, not to set the High price.
// The save is a real one: c_spend (one barista, buys every upgrade) played to
// the end of week 10 on Easy, seed 2026, where it drops to 1 cup.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadGame, saveGame } from '../../src/save/save';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { createMemoryStorage } from '../../src/save/storage';
import { dispatch as simDispatch } from '../../src/sim';
import { startNextDay } from '../../src/sim/clock';
import { registerPrepPanels } from '../../src/ui/panels';
import { weekIndex } from '../../src/sim/progression';
import type { GameState } from '../../src/sim/types';
import { createShell, type Shell } from '../../src/ui/screens/shell';
import { SIZE_GOAL_PRICE_HINT, sizeGoalHint } from '../../src/ui/weekGoal';
import { STRATEGIES, playWeeks } from '../longsim/run';

// The goals and policies of a game without street stories (#268).
vi.mock('../../src/sim/data/street', async (original) => ({ ...(await original<typeof import('../../src/sim/data/street')>()), STREET_STORIES: false }));

const WEEK = 10;
const PRICE = 'Đặt giá Cao';

let shell: Shell | null = null;
let saved: GameState;

afterEach(() => {
  shell?.dispose();
  shell = null;
  document.body.replaceChildren();
});

beforeAll(() => {
  let atEnd: GameState | null = null;
  playWeeks('easy', 2026, STRATEGIES.c_spend, WEEK, (state) => {
    if (weekIndex(state) === WEEK && state.week?.result) atEnd = structuredClone({ ...state, events: [] });
  });
  expect(atEnd).not.toBeNull();
  // Through a real save slot, as a player would reopen it.
  const storage = createMemoryStorage();
  expect(saveGame(atEnd!, '1', storage).ok).toBe(true);
  const r = loadGame('1', storage);
  if (!r.ok) throw new Error(r.error.message);
  saved = r.value;
}, 600_000);

function boot(state: GameState): { root: HTMLElement; shell: Shell } {
  const root = document.createElement('div');
  document.body.append(root);
  shell = createShell({ root, storage: createMemoryStorage(), settings: { ...DEFAULT_SETTINGS }, seed: () => 99 });
  shell.startGame(state);
  return { root, shell };
}

describe(`c_spend save, end of week ${WEEK} (Easy, seed 2026)`, () => {
  it('is the case: one barista, below 2 cups, under a size goal', () => {
    expect(saved.phase).toBe('report');
    expect(saved.staff.map((m) => m.role)).toEqual(['barista']);
    expect(saved.week!.result!.cups).toBeLessThan(2);
    expect(typeof saved.week!.goal.profit).toBe('number');
  });

  it('the week end says to hire a server and never to set the High price', () => {
    const { root, shell: s } = boot(structuredClone(saved));
    s.report.el.querySelector<HTMLButtonElement>('.rpt-foot .btn-primary')!.click();
    const el = root.querySelector<HTMLElement>('[data-screen="weekEnd"]')!;
    expect(el.hidden).toBe(false);
    const hints = [...el.querySelectorAll('[data-block="week-hints"] [data-hint]')].map((li) => li.textContent);
    expect(hints[0]).toBe('Thuê người phục vụ.');
    // One hire line on the screen: the size hint does not repeat it.
    expect(el.querySelector('[data-next="size-hint"]')).toBeNull();
    expect(el.textContent).not.toContain(PRICE);
  });

  it('Việc of week 11 shows the hire hint with "Mở Nhân viên", never the High price', () => {
    const state = structuredClone(saved);
    expect(startNextDay(state)).toBe(true);
    expect(state.week!.index).toBe(WEEK + 1);
    expect(sizeGoalHint(state)).toEqual({ text: 'Thuê người phục vụ để giữ 2 cúp.', panel: 'staff' });
    const off = registerPrepPanels();
    const { shell: s } = boot(state);
    s.hud.openPanel('tasks');
    const hint = s.hud.panelEl.querySelector<HTMLElement>('[data-goal="size-hint"]')!;
    expect(hint.textContent).toContain('Thuê người phục vụ để giữ 2 cúp.');
    expect(s.hud.panelEl.textContent).not.toContain(SIZE_GOAL_PRICE_HINT);
    expect(s.hud.panelEl.textContent).not.toContain(PRICE);
    const link = hint.querySelector<HTMLButtonElement>('[data-goto="staff"]')!;
    expect(link.textContent).toContain('Mở Nhân viên');
    link.click();
    expect(s.hud.openPanelId).toBe('staff');
    // Hiring the server takes the hint back to the High price.
    const pick = state.candidates[0]!;
    expect(simDispatch(state, { type: 'hire_staff', candidateId: pick.id, role: 'server' })).toBe(true);
    expect(sizeGoalHint(state)?.panel).toBe('menu');
    off();
  });
});
