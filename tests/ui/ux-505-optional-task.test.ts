// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { dispatch as simDispatch } from '../../src/sim';
import { createNewGame } from '../../src/sim/state';
import type { Command, GameState, Staff } from '../../src/sim/types';
import { openTaskCount } from '../../src/ui/panels';
import { dayTasks, renderTasksPanel } from '../../src/ui/panels/tasks';

// UX-505: "Chạy marketing (tuỳ chọn)" was counted in the Việc badge and in
// "Còn N việc nên làm", so the dock showed a red "1" every day. An optional
// task is listed but never counted.

/** Every required task done, no campaign running. */
function readyGame(): GameState {
  const s = createNewGame('Quán 505', 'normal', 5);
  for (const item of s.inventory) item.qty = 1_000_000;
  s.staff = [{ id: 1, name: 'An', role: 'barista', speed: 1 } as unknown as Staff];
  s.campaigns = [];
  return s;
}

function mount(state: GameState): HTMLElement {
  const body = document.createElement('div');
  document.body.append(body);
  renderTasksPanel(body, { dispatch: (cmd: Command) => simDispatch(state, cmd), getState: () => state, close: () => {} });
  return body;
}

afterEach(() => document.body.replaceChildren());

describe('UX-505 optional Việc', () => {
  it('marks marketing optional and leaves it out of the badge', () => {
    const s = readyGame();
    const marketing = dayTasks(s).find((t) => t.id === 'marketing')!;
    expect(marketing.done).toBe(false);
    expect(marketing.optional).toBe(true);
    expect(dayTasks(s).filter((t) => t.id !== 'marketing').every((t) => !t.optional)).toBe(true);
    expect(openTaskCount(s)).toBe(0);
  });

  it('says every task is done and counts only the required ones', () => {
    const s = readyGame();
    const body = mount(s);
    // #163: every numbered step is done; marketing is not a step.
    const steps = [...body.querySelectorAll('.prep-steps > [data-task]')];
    expect(steps.map((el) => el.getAttribute('data-task'))).toEqual(dayTasks(s).filter((t) => !t.optional).map((t) => t.id));
    expect(steps.every((el) => el.getAttribute('data-done') === 'true')).toBe(true);
    expect(body.textContent).toContain('Mọi việc đã xong. Sẵn sàng đón khách!');
    expect(body.textContent).not.toContain('Còn bước');
    // Still listed, with its link.
    expect(body.querySelector('[data-task="marketing"] [data-goto="marketing"]')).not.toBeNull();
  });

  it('still counts a required task left', () => {
    const s = readyGame();
    // Day 1 with no staff is self-serve and counts as done; day 2 asks again.
    s.day = 2;
    s.staff = [];
    // The offer of day 2's new item is a step of its own (#214); here it is passed over.
    s.newItemsAnswered = ['cappuccino'];
    expect(openTaskCount(s)).toBe(1);
    const body = mount(s);
    const n = [...body.querySelectorAll('.prep-steps > [data-task]')].findIndex((el) => el.getAttribute('data-task') === 'staff') + 1;
    expect(body.textContent).toContain(`Còn bước ${n}. Vẫn mở cửa được.`);
    expect(body.querySelector('.prep-steps > .is-now')!.getAttribute('data-task')).toBe('staff');
  });
});
