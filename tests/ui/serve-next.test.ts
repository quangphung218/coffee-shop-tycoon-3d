// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../../src/save/storage';
import { dispatch as simDispatch, step } from '../../src/sim';
import { createNewGame } from '../../src/sim/state';
import type { Customer, GameState, Staff } from '../../src/sim/types';
import { nextServeJob, SERVE_NEXT_CODE } from '../../src/ui/hud/serveNext';
import { createShell, type Shell } from '../../src/ui/screens/shell';
import { formatMessage } from '../../src/i18n/format';
import { setLocale } from '../../src/ui/core/i18n';

let shell: Shell | null = null;

afterEach(() => {
  setLocale('vi');
  shell?.dispose();
  shell = null;
  document.body.replaceChildren();
});

function boot(): { root: HTMLElement; shell: Shell } {
  const root = document.createElement('div');
  document.body.append(root);
  shell = createShell({ root, storage: createMemoryStorage(), seed: () => 7, locateHint: () => ({ x: 100, y: 200 }) });
  return { root, shell };
}

function openState(): GameState {
  const s = createNewGame('Quán Phím', 'normal', 7);
  expect(simDispatch(s, { type: 'start_day' })).toBe(true);
  s.events = [];
  return s;
}

function addCustomer(state: GameState, over: Partial<Customer> = {}): Customer {
  const c: Customer = {
    id: state.nextId++,
    state: 'queueing',
    pos: { x: 0, z: -1 },
    target: { x: 0, z: -1 },
    patience: 30,
    maxPatience: 40,
    order: 'latte',
    tableId: null,
    timer: 0,
    look: 2,
    ...over,
  };
  state.customers.push(c);
  return c;
}

/** The key as a keyboard-only player presses it: keydown on the focused element, bubbling to window. */
function pressKey(code: string, key = code.replace(/^Key/, '').toLowerCase()): void {
  (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true }));
}

describe('nextServeJob (#87)', () => {
  it('picks the jobs in the serving order, skipping the ones the player already queued', () => {
    const s = openState();
    const waiting = addCustomer(s, { state: 'waiting' });
    const inLine = addCustomer(s);
    s.orders.push(
      { id: 900, customerId: waiting.id, itemId: 'latte', status: 'ready', remaining: 0, staffId: null },
      { id: 901, customerId: 999, itemId: 'espresso', status: 'pending', remaining: 2, staffId: null },
    );
    const [t1, t2] = s.tables;
    t1!.cash = 30_000;
    t2!.trash = 2;

    const seen: string[] = [];
    for (let job = nextServeJob(s); job; job = nextServeJob(s)) {
      seen.push(job.command.type);
      expect(job.text).not.toBe('');
      expect(simDispatch(s, job.command)).toBe(true);
    }
    expect(seen).toEqual(['deliver', 'brew', 'take_order', 'collect_cash', 'clean_table']);
    expect(s.playerTasks.map((t) => t.targetId)).toEqual([900, 901, inLine.id, t1!.id, t2!.id]);
  });

  it('gives the same command a click on that customer, machine or table would', () => {
    const s = openState();
    const c = addCustomer(s);
    expect(nextServeJob(s)?.command).toEqual({ type: 'take_order', customerId: c.id });
    const t = s.tables[0]!;
    s.customers.length = 0;
    t.cash = 10_000;
    t.trash = 1;
    // A table with money is collected first, like a click on it (picking.ts).
    expect(nextServeJob(s)?.command).toEqual({ type: 'collect_cash', tableId: t.id });
  });

  it('leaves a job a staff member is on, and offers nothing while the shop is closed', () => {
    const s = openState();
    const c = addCustomer(s);
    s.staff.push({ id: 1, task: { kind: 'take_order', targetId: c.id, remaining: 1 } } as unknown as Staff);
    expect(nextServeJob(s)).toBeNull();
    s.staff.length = 0;
    expect(nextServeJob(s)).not.toBeNull();
    const closed = createNewGame('Quán Phím', 'normal', 7);
    addCustomer(closed);
    expect(closed.phase).toBe('preparation');
    expect(nextServeJob(closed)).toBeNull();
  });
});

describe('serving by keyboard on day 1 (#87)', () => {
  it('the HUD button is in the tab order, says the next job and runs it', () => {
    const { root, shell: s } = boot();
    s.startGame(openState());
    s.update();
    const btn = root.querySelector<HTMLButtonElement>('button[data-action="serve-next"]')!;
    expect(btn).not.toBeNull();
    expect(btn.hidden).toBe(false);
    expect(btn.tabIndex).toBe(0);
    expect(btn.getAttribute('aria-label')).toBe('Phục vụ việc tiếp theo: chưa có việc (F)');
    expect(btn.getAttribute('aria-disabled')).toBe('true');

    const c = addCustomer(s.state!);
    s.update();
    expect(btn.getAttribute('aria-label')).toMatch(/^Phục vụ việc tiếp theo: Nhận order .+ \(F\)$/);
    expect(btn.getAttribute('aria-disabled')).toBe('false');
    btn.click();
    expect(s.state!.playerTasks).toEqual([expect.objectContaining({ kind: 'take_order', targetId: c.id })]);
    const live = root.querySelector('[data-live="serve-next"]')!;
    expect(live.textContent).toMatch(/^Đã xếp việc: Nhận order/);
  });

  it('F is ignored with a screen open and while typing', () => {
    const { root, shell: s } = boot();
    s.startGame(openState());
    addCustomer(s.state!);
    s.openPause();
    pressKey(SERVE_NEXT_CODE);
    expect(s.state!.playerTasks).toHaveLength(0);
    s.showMenu();
    s.startGame(openState());
    addCustomer(s.state!);
    const input = document.createElement('input');
    root.append(input);
    input.focus();
    pressKey(SERVE_NEXT_CODE);
    expect(s.state!.playerTasks).toHaveLength(0);
  });

  it('a bot that only presses F serves customers on a new day 1', () => {
    const { root, shell: s } = boot();
    s.startGame(createNewGame('Quán Phím', 'normal', 7));
    expect(s.state!.staff).toHaveLength(0);
    // Opening is already keyboard-operable (HUD buttons); the serving is what #87 is about.
    // Day 1 opens at once: no staff is not a warning that day (UX-501).
    s.hud.el.querySelector<HTMLButtonElement>('[data-action="open"]')!.click();
    expect(s.state!.phase).not.toBe('preparation');

    let sawKeyHint = false;
    for (let guard = 0; s.state!.phase !== 'report' && guard < 4000; guard++) {
      pressKey(SERVE_NEXT_CODE);
      step(s.state!, 0.5);
      s.update();
      s.handleEvents(s.state!.events);
      s.state!.events = [];
      const hint = root.querySelector<HTMLElement>('.serve-hint')!;
      if (!hint.hidden && hint.textContent?.includes('bấm F')) sawKeyHint = true;
    }
    expect(s.state!.phase).toBe('report');
    const sold = Object.values(s.state!.today.sold).reduce((a, n) => a + (n ?? 0), 0);
    expect(sold).toBeGreaterThan(0);
    expect(s.state!.today.revenue).toBeGreaterThan(0);
    // The day-1 hint tells a keyboard player about the key.
    expect(sawKeyHint).toBe(true);
  });

  it('a language change while paused names the next job in the new language at once (#165)', () => {
    const { root, shell: s } = boot();
    s.startGame(openState());
    addCustomer(s.state!);
    s.update();
    const btn = root.querySelector<HTMLButtonElement>('button[data-action="serve-next"]')!;
    expect(btn.getAttribute('aria-label')).toMatch(/^Phục vụ việc tiếp theo: Nhận order/);
    s.openPause();
    s.update();
    expect(s.state!.paused).toBe(true);
    const settings = [...root.querySelectorAll<HTMLButtonElement>('.ui-screen:not([hidden]) button')].find((b) => b.textContent?.includes(formatMessage('vi', 'screens.menu.settings')))!;
    settings.click();
    const radio = root.querySelector<HTMLInputElement>('.ui-screen:not([hidden]) input[data-setting="language"][value="en"]')!;
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));
    // Still under Settings, the game paused: no update has named the job since the change.
    s.update();
    expect(s.state!.paused).toBe(true);
    const job = formatMessage('en', 'hud.serveNext.order');
    expect(btn.getAttribute('aria-label')).toBe(formatMessage('en', 'hud.serveNext.aria', { job, key: 'F' }));
  });
});
