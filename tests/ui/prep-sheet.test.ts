// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { dispatch as simDispatch } from '../../src/sim';
import { autoRestockSuggestion, restockPlan } from '../../src/sim/inventory';
import { createNewGame } from '../../src/sim/state';
import type { Command, GameState } from '../../src/sim/types';
import { formatMoney } from '../../src/ui/core/format';
import type { PanelContext, PanelHandle, PanelRender } from '../../src/ui/hud/panels';
import { renderInventoryPanel } from '../../src/ui/panels/inventory';
import { playDay } from '../integration/helpers';
import { focusRegular, renderTasksPanel, restockAction, revealRegular } from '../../src/ui/panels/tasks';

// #163: Việc during preparation is the one-screen "Chuẩn bị ngày N" sheet:
// numbered steps with one action each, mission tiles, folded rows and the
// sticky Mở cửa foot that names the steps left.

const game = (): GameState => createNewGame('Quán Chuẩn Bị', 'normal', 7);

interface Mounted {
  body: HTMLElement;
  title: HTMLElement;
  sent: Command[];
  handle: PanelHandle;
}

/** Mounts `render` in a panel shaped like the HUD's (head with an h2, then the body). */
function mount(state: GameState, render: PanelRender = renderTasksPanel): Mounted {
  const title = document.createElement('h2');
  title.textContent = 'Việc';
  const head = document.createElement('div');
  head.className = 'panel-head';
  head.append(title);
  const body = document.createElement('div');
  body.className = 'panel-body';
  const panel = document.createElement('aside');
  panel.className = 'panel';
  panel.append(head, body);
  document.body.append(panel);
  const sent: Command[] = [];
  const ctx: PanelContext = {
    dispatch: (cmd) => {
      sent.push(cmd);
      return simDispatch(state, cmd);
    },
    getState: () => state,
    close: () => {},
  };
  return { body, title, sent, handle: (render(body, ctx) ?? {}) as PanelHandle };
}

const q = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T => {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el;
};

/** Stock by ingredient id. */
const stock = (s: GameState): Record<string, number> => Object.fromEntries(s.inventory.map((i) => [i.id, i.qty]));

afterEach(() => document.body.replaceChildren());

describe('title', () => {
  it('names the day during preparation and goes back to "Việc" once open', () => {
    const state = game();
    const { title, handle } = mount(state);
    expect(title.textContent).toBe('Chuẩn bị ngày 1');
    simDispatch(state, { type: 'start_day' });
    handle.update!(state);
    expect(state.phase).not.toBe('preparation');
    expect(title.textContent).toBe('Việc');
  });
});

describe('steps', () => {
  it('numbers the required tasks, marks the first one not done and names it in the foot', () => {
    const { body } = mount(game());
    const steps = [...body.querySelectorAll<HTMLElement>('ol.prep-steps > li')];
    expect(steps.map((s) => s.getAttribute('data-task'))).toEqual(['menu', 'restock', 'staff']);
    expect(steps.map((s) => s.getAttribute('data-done'))).toEqual(['true', 'false', 'true']);
    expect(body.querySelectorAll('.prep-step.is-now')).toHaveLength(1);
    expect(steps[1]!.classList.contains('is-now')).toBe(true);
    expect(steps[1]!.getAttribute('aria-current')).toBe('step');
    expect(q(steps[1]!, '.step-num').textContent).toBe('2');
    expect(q(steps[2]!, '.item-meta').textContent).toBe('Hôm nay bạn tự phục vụ.');
    expect(q(body, '.panel-foot .reason').textContent).toBe('Còn bước 2. Vẫn mở cửa được.');
    // Marketing is optional: in the folded row, not a step.
    expect(q(body, '[data-fold-row="more"] [data-task="marketing"]')).toBeTruthy();
  });

  it('gives the menu step a Sửa that opens Menu', () => {
    const { body } = mount(game());
    const edit = q<HTMLButtonElement>(body, '[data-task="menu"] .step-act');
    expect(edit.textContent).toBe('Sửa');
    expect(edit.getAttribute('data-goto')).toBe('menu');
  });

  it('shows the weather and the day event on one line', () => {
    const { body } = mount(game());
    expect(q(body, '[data-today-line]').textContent).toMatch(/^(Nắng|Mưa|Nóng) · Khai trương: /);
  });
});

describe('Nhập gợi ý', () => {
  it('buys the same lines as Kho\'s "Gợi ý nhập tự động" then "Nhập hàng", and the step turns done', () => {
    const viaTasks = game();
    const viaKho = game();
    expect(stock(viaTasks)).toEqual(stock(viaKho));
    const before = stock(viaTasks);
    const plan = restockPlan(viaTasks);
    expect(plan.buy.length).toBeGreaterThan(0);

    const kho = mount(viaKho, renderInventoryPanel);
    q<HTMLButtonElement>(kho.body, '[data-action="suggest"]').click();
    q<HTMLButtonElement>(kho.body, '[data-action="buy"]').click();
    kho.handle.update?.(viaKho);

    const tasks = mount(viaTasks);
    const btn = q<HTMLButtonElement>(tasks.body, '[data-task="restock"] [data-action="apply-restock"]');
    expect(btn.textContent).toBe(`Nhập gợi ý${formatMoney(restockAction(viaTasks).cost)}`);
    btn.click();
    expect(tasks.sent).toEqual([{ type: 'apply_restock' }]);

    expect(stock(viaTasks)).toEqual(stock(viaKho));
    expect(viaTasks.money).toBe(viaKho.money);
    const bought = Object.fromEntries(Object.entries(stock(viaTasks)).filter(([id, qty]) => qty !== before[id]).map(([id, qty]) => [id, qty - before[id]!]));
    expect(bought).toEqual(Object.fromEntries(plan.buy.map((l) => [l.id, l.qty])));

    const row = q(tasks.body, '[data-task="restock"]');
    expect(row.getAttribute('data-done')).toBe('true');
    expect(row.querySelector('[data-action="apply-restock"]')).toBeNull();
    expect(q(tasks.body, '.panel-foot .reason').textContent).toBe('Mọi việc đã xong. Sẵn sàng đón khách!');
  });

  it('says "kho đủ" only for the staff on hand, and takes it back on a later hire (#195)', () => {
    const state = game();
    const { body, handle } = mount(state);
    const row = (): HTMLElement => q(body, '[data-task="restock"]');
    q<HTMLButtonElement>(row(), '[data-action="apply-restock"]').click();
    // Alone, the list is one person's pace: more guests may come than it covers.
    expect(row().getAttribute('data-done')).toBe('true');
    expect(row().textContent).toContain('đã nhập đủ gợi ý cho một người phục vụ');
    expect(row().textContent).not.toContain('kho đủ');
    simDispatch(state, { type: 'hire_staff', candidateId: state.candidates[0]!.id, role: 'barista' });
    handle.update!(state);
    expect(row().getAttribute('data-done')).toBe('false');
    expect(row().textContent).not.toContain('Xong');
    q<HTMLButtonElement>(row(), '[data-action="apply-restock"]').click();
    expect(row().getAttribute('data-done')).toBe('true');
    expect(row().textContent).toContain('kho đủ cho lượng khách dự kiến');
    // Enough for one Barista may not be enough once a marketer brings more guests.
    simDispatch(state, { type: 'hire_staff', candidateId: state.candidates[0]!.id, role: 'marketer' });
    handle.update!(state);
    expect(row().getAttribute('data-done')).toBe('false');
    expect(row().textContent).not.toContain('kho đủ');
  });

  it('does not say "kho đủ" on day 2 for a list sized from a solo day 1 (#195), and asks for more once someone is hired (#232)', () => {
    for (const roles of [[], ['barista'], ['barista', 'server', 'cleaner']] as const) {
      const state = game();
      simDispatch(state, { type: 'apply_restock' });
      playDay(state);
      simDispatch(state, { type: 'next_day' });
      simDispatch(state, { type: 'apply_restock' });
      const { body, handle } = mount(state);
      for (const role of roles) simDispatch(state, { type: 'hire_staff', candidateId: state.candidates[0]!.id, role });
      handle.update!(state);
      const row = q(body, '[data-task="restock"]');
      expect(row.textContent).not.toContain('kho đủ');
      expect(row.getAttribute('data-done'), roles.join('+')).toBe(String(roles.length === 0));
      if (roles.length === 0) expect(row.textContent).toContain('đã nhập đủ gợi ý theo lượng bán gần nhất');
      else expect(autoRestockSuggestion(state).items.length).toBeGreaterThan(0);
    }
  });

  it('is disabled, with how much is missing, when the money does not cover the suggestion', () => {
    const state = game();
    state.money = 0;
    expect(restockPlan(state).skipped.length).toBeGreaterThan(0);
    const { body, sent } = mount(state);
    const row = q(body, '[data-task="restock"]');
    const btn = q<HTMLButtonElement>(row, '[data-action="apply-restock"]');
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(q(row, '.step-why').textContent).toContain(`Thiếu ${formatMoney(autoRestockSuggestion(state).totalCost)} để nhập đủ gợi ý.`);
    expect(q(row, '.step-why [data-goto="inventory"]').textContent).toBe('Mở Kho');
    btn.click();
    expect(sent).toEqual([]);
  });

  it('warns as Kho does when Nhập gợi ý buys a pack on credit (#168)', () => {
    const state = game();
    // Every item below its low mark and no cash: one pack of each goes on credit.
    for (const item of state.inventory) item.qty = 0;
    const credit = 30_000;
    state.money = credit;
    expect(restockPlan(state).skipped).toEqual([]);
    expect(restockAction(state).cost).toBeGreaterThan(credit);
    const { body } = mount(state);
    const row = q(body, '[data-task="restock"]');
    const btn = q<HTMLButtonElement>(row, '[data-action="apply-restock"]');
    expect(btn.getAttribute('aria-disabled')).toBeNull();
    const why = q(row, '.step-credit');
    expect(why.textContent).toBe(`Nhập chịu 1 gói mỗi món sắp hết; tiền còn ${formatMoney(credit - restockAction(state).cost)}.`);
    expect(why.querySelector('.ic, svg, use')).not.toBeNull();
    expect(btn.getAttribute('aria-describedby')).toBe(why.id);
  });

  it('says nothing about credit when the cash covers the suggestion', () => {
    const { body } = mount(game());
    expect(body.querySelector('.step-credit')).toBeNull();
    expect(q(body, '[data-action="apply-restock"]').hasAttribute('aria-describedby')).toBe(false);
  });

  it('keeps the step list (and its focus) while the shop is open and the money moves (#168)', () => {
    const state = game();
    const { body, handle } = mount(state);
    expect(simDispatch(state, { type: 'start_day' })).toBe(true);
    handle.update!(state);
    const first = q(body, '.prep-step');
    for (let i = 1; i <= 5; i++) {
      state.money += 25_000 * i;
      handle.update!(state);
    }
    expect(q(body, '.prep-step')).toBe(first);
  });

  it('keeps the Nhập gợi ý sum and lock current while the shop is open (#167)', () => {
    const state = game();
    const { body, handle } = mount(state);
    expect(simDispatch(state, { type: 'start_day' })).toBe(true);
    state.inventory[0]!.qty = 0;
    handle.update!(state);
    const btn = () => q(body, '[data-action="apply-restock"]');
    expect(q(btn(), '.step-act-sum').textContent).toBe(formatMoney(restockAction(state).cost));
    state.inventory[1]!.qty = 0;
    handle.update!(state);
    expect(q(btn(), '.step-act-sum').textContent).toBe(formatMoney(restockAction(state).cost));
    state.money = 1_000;
    handle.update!(state);
    const { cost, short } = restockAction(state);
    expect(q(btn(), '.step-act-sum').textContent).toBe(formatMoney(cost));
    // Short money either locks the button or says the pack goes on credit, as Kho does.
    if (short > 0) expect(btn().getAttribute('aria-disabled')).toBe('true');
    else expect(body.querySelector('.step-credit')?.textContent).toContain(formatMoney(Math.abs(state.money - cost)).replace(/^-/, ''));
  });

  it('turns back on when the money comes in', () => {
    const state = game();
    const money = state.money;
    state.money = 0;
    const { body, handle } = mount(state);
    state.money = money;
    handle.update!(state);
    expect(q(body, '[data-action="apply-restock"]').getAttribute('aria-disabled')).toBeNull();
    expect(body.querySelector('.step-why')).toBeNull();
  });
});

describe('Bán thử (#214)', () => {
  /** The morning of day 2: Cappuccino opens, off. */
  const day2 = (): GameState => {
    const state = game();
    simDispatch(state, { type: 'apply_restock' });
    playDay(state);
    simDispatch(state, { type: 'next_day' });
    return state;
  };
  const menuRow = (body: HTMLElement): HTMLElement => q(body, '[data-task="menu"]');
  const tryBtn = (body: HTMLElement): HTMLButtonElement | null => body.querySelector<HTMLButtonElement>('[data-action="try-item"]');

  it('offers the new item with its price in step 1, instead of Sửa', () => {
    const { body } = mount(day2());
    const row = menuRow(body);
    expect(q(row, '.item-meta').textContent).toBe(`Món mới: Cappuccino, giá ${formatMoney(40_000)}/ly`);
    expect(tryBtn(row)!.textContent).toBe('Bán thử');
    expect(tryBtn(row)!.getAttribute('aria-label')).toBe('Bán thử Cappuccino');
    expect(row.querySelectorAll('button')).toHaveLength(1);
    expect(row.classList.contains('is-now')).toBe(true);
    expect(row.querySelector('.badge-warn')).toBeNull();
    // Passing it over never blocks opening.
    expect(q(body, '[data-action="open"]').getAttribute('aria-disabled')).toBeNull();
  });

  it('one tap puts the item on sale, step 2 is next and its sum takes in the new ingredients', () => {
    const state = day2();
    const { body, sent } = mount(state);
    const before = restockAction(state).cost;
    tryBtn(body)!.click();
    expect(sent).toEqual([{ type: 'set_menu_item', itemId: 'cappuccino', enabled: true }]);
    expect(tryBtn(body)).toBeNull();
    const row = menuRow(body);
    expect(row.getAttribute('data-done')).toBe('true');
    expect(q(row, '.item-meta').textContent).toBe('Xong · 5 món đang bán, có Cappuccino.');
    expect(q(row, '.step-act').textContent).toBe('Sửa');
    const restock = q(body, '[data-task="restock"]');
    expect(restock.classList.contains('is-now')).toBe(true);
    const cost = restockAction(state).cost;
    expect(cost).toBeGreaterThan(before);
    expect(q(restock, '.step-act-sum').textContent).toBe(formatMoney(cost));
    expect(document.activeElement).toBe(q(restock, '[data-action="apply-restock"]'));
    q<HTMLButtonElement>(restock, '[data-action="apply-restock"]').click();
    expect(stock(state).cacao).toBeGreaterThan(0);
    expect(menuRow(body).getAttribute('data-done')).toBe('true');
  });

  it('is gone once the shop opens, and stays gone when the item is turned off again', () => {
    const state = day2();
    const { body, handle } = mount(state);
    tryBtn(body)!.click();
    simDispatch(state, { type: 'set_menu_item', itemId: 'cappuccino', enabled: false });
    handle.update!(state);
    expect(tryBtn(body)).toBeNull();

    const passed = day2();
    const other = mount(passed);
    simDispatch(passed, { type: 'start_day' });
    other.handle.update!(passed);
    expect(tryBtn(other.body)).toBeNull();
    expect(q(menuRow(other.body), '.item-meta').textContent).not.toContain('Món mới');
  });

  it('says a new item on sale lacks ingredients once the shop is open without the restock', () => {
    const state = day2();
    const { body, handle } = mount(state);
    tryBtn(body)!.click();
    simDispatch(state, { type: 'start_day' });
    handle.update!(state);
    expect(menuRow(body).getAttribute('data-done')).toBe('false');
    expect(q(menuRow(body), '.item-meta').textContent).toContain('thiếu nguyên liệu');
  });

  it('keeps the warning of an empty menu instead of the offer', () => {
    const state = day2();
    for (const m of state.menu) m.enabled = false;
    const { body } = mount(state);
    expect(tryBtn(body)).toBeNull();
    expect(q(menuRow(body), '.item-meta').textContent).toBe('Chưa bật món nào.');
    expect(q(menuRow(body), '.badge-warn')).toBeTruthy();
  });

  it('prices food per phần, and does not offer anything on day 1', () => {
    expect(tryBtn(mount(game()).body)).toBeNull();
    document.body.replaceChildren();
    const state = day2();
    // The morning cake opens.
    state.day = state.week!.startedDay + 5;
    const { body } = mount(state);
    expect(q(menuRow(body), '.item-meta').textContent).toBe(`Món mới: Bánh ngọt, giá ${formatMoney(35_000)}/phần`);
  });
});

describe('missions', () => {
  it('shows each mission as a tile with its goal and reward; a tap opens its full card', () => {
    const state = game();
    const { body } = mount(state);
    const tiles = [...body.querySelectorAll<HTMLButtonElement>('[data-mission-tile]')];
    expect(tiles).toHaveLength(state.missions.length);
    const first = state.missions[0]!;
    expect(q(tiles[0]!, '.mission-tile-reward').textContent).toBe(`+${formatMoney(first.rewardMoney)}`);
    const list = q(body, `#${tiles[0]!.getAttribute('aria-controls')}`);
    expect(list.hidden).toBe(true);
    tiles[0]!.click();
    const tile = q<HTMLButtonElement>(body, `[data-mission-tile="${first.id}"]`);
    expect(tile.getAttribute('aria-expanded')).toBe('true');
    expect(list.hidden).toBe(false);
    expect(q(list, `[data-mission="${first.id}"]`).hidden).toBe(false);
    expect([...list.querySelectorAll<HTMLElement>('[data-mission]')].filter((c) => !c.hidden)).toHaveLength(1);
    tile.click();
    expect(list.hidden).toBe(true);
  });
});

describe('day 1 against day 2', () => {
  it('day 1 has no regular rows and no "Từ ngày 2" block; day 2 shows the regulars folded with a count', () => {
    const state = game();
    const { body, handle } = mount(state);
    expect(q(body, '[data-regulars]').hidden).toBe(true);
    expect(body.textContent).not.toContain('Từ ngày 2');
    // The eight empty "Chưa ghé quán" rows stay out of the sheet (inside the hidden box).
    expect([...body.querySelectorAll('[data-regular]')].every((r) => r.closest('[hidden]') !== null)).toBe(true);
    expect(q(body, '[data-fold="more"] .fold-sum').textContent).toBe('tuỳ chọn');

    state.day = 2;
    handle.update!(state);
    expect(q(body, '[data-regulars]').hidden).toBe(false);
    expect(q(body, '[data-fold="more"] .fold-sum').textContent).toBe('0/8 khách quen');
    // Folded until tapped.
    const more = q<HTMLButtonElement>(body, '[data-fold="more"]');
    const fold = q(body, `#${more.getAttribute('aria-controls')}`);
    expect(fold.hidden).toBe(true);
    more.click();
    expect(fold.hidden).toBe(false);
    expect(more.getAttribute('aria-expanded')).toBe('true');
  });

  it('opens the regulars row when a milestone toast asks for a regular', () => {
    const state = game();
    state.day = 3;
    state.regulars = { co_lan: { visits: 12, firstDay: 2, lastDay: 2 } };
    revealRegular('co_lan', 1);
    const { body } = mount(state);
    expect(q(body, '[data-fold="more"]').getAttribute('aria-expanded')).toBe('true');
    expect(focusRegular(body, 'co_lan')).toBe(true);
    expect(document.activeElement).toBe(q(body, '[data-book="co_lan"] .regular-head'));
  });

  it('focusRegular opens a folded regulars row before focusing it', () => {
    const state = game();
    state.day = 3;
    state.regulars = { co_lan: { visits: 12, firstDay: 2, lastDay: 2 } };
    const { body } = mount(state);
    expect(q(body, '[data-fold="more"]').getAttribute('aria-expanded')).toBe('false');
    expect(focusRegular(body, 'co_lan')).toBe(true);
    expect(q(body, '[data-fold="more"]').getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(q(body, '[data-book="co_lan"] .regular-head'));
  });

  it('shows the week goal folded with revenue so far over its target', () => {
    const { body } = mount(game());
    expect(q(body, '[data-fold="week"] .fold-title').textContent).toBe('Mục tiêu tuần 1');
    expect(q(body, '[data-fold="week"] .fold-sum').textContent).toMatch(/^0đ \/ .+/);
  });
});
