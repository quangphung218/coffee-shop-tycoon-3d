// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatMessage } from '../../src/i18n/format';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { autoRestockSuggestion, dispatch, step } from '../../src/sim';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { ONE_LINE_MEDIA, Toasts, type ToastInput } from '../../src/ui/core/toast';
import { HIRE_TIP_KEY, HIRE_TIP_UNTIL, hireTipCost } from '../../src/ui/hud/hireTip';
import { SERVE_HINT_KEY, SERVE_HINT_TEXT } from '../../src/ui/hud/serveHints';
import { registerPrepPanels } from '../../src/ui/panels';
import { createShell, type Shell } from '../../src/ui/screens/shell';

// #239: after the first four serving lessons on day 1, one toast suggests a
// Barista, and the toast after the hire leads to the stock step.

const TIP = 'Tuyển một Pha chế phụ bạn?';
const LEARNED = 'order,brew,serve,collect';
let shell: Shell | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  registerPrepPanels();
});
afterEach(() => {
  shell?.dispose();
  shell = null;
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function phone(): void {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === ONE_LINE_MEDIA, addEventListener() {}, removeEventListener() {} }));
}

/** A day-1 shop that just opened, with `lessons` done in this browser. */
function boot(lessons = LEARNED, storage: StorageLike = createMemoryStorage(), change?: (s: GameState) => void): Shell {
  shell?.dispose();
  document.body.replaceChildren();
  const root = document.createElement('div');
  document.body.append(root);
  if (lessons) storage.setItem(SERVE_HINT_KEY, lessons);
  shell = createShell({ root, storage, seed: () => 7, locateHint: () => ({ x: 100, y: 200 }) });
  const game = createNewGame('Quán Gợi Ý', 'normal', 7);
  dispatch(game, { type: 'start_day' });
  game.events = [];
  change?.(game);
  shell.startGame(game);
  return shell;
}

function events(s: Shell): void {
  s.handleEvents(s.state!.events);
  s.state!.events = [];
}
const toasts = (s: Shell): string[] => [...s.toasts.el.querySelectorAll('.toast-title')].map((e) => e.textContent ?? '');
const button = (s: Shell, action: string): HTMLButtonElement | null => s.toasts.el.querySelector(`[data-action="${action}"]`);

/** Hires the first candidate through the Tuyển button of the open panel. */
function hireFirst(s: Shell): string {
  const row = s.hud.panelEl.querySelector('[data-candidate]')!;
  const name = row.querySelector('.item-title')!.textContent!;
  row.querySelector<HTMLButtonElement>('[data-action="hire"]')!.click();
  events(s);
  s.update();
  return name;
}

describe('#239 when the tip shows', () => {
  it('shows when the fourth lesson is done, does not pause, and closes after 12 seconds', () => {
    const s = boot('order,brew,serve');
    s.update();
    expect(toasts(s)).toEqual([]);
    s.state!.tables[0]!.cash = 20_000;
    expect(s.dispatch({ type: 'collect_cash', tableId: s.state!.tables[0]!.id })).toBe(true);
    s.update();
    expect(toasts(s)).toEqual([TIP]);
    expect(button(s, 'hire-tip')!.textContent).toBe('Xem ứng viên');
    expect(s.toasts.el.querySelector('.toast-close')).not.toBeNull();
    expect(s.state!.paused).toBe(false);
    vi.advanceTimersByTime(11_900);
    expect(toasts(s)).toEqual([TIP]);
    vi.advanceTimersByTime(200);
    s.update();
    expect(toasts(s)).toEqual([]);
  });

  it('shows once: not again that day, after a reload, or in the next run', () => {
    const storage = createMemoryStorage();
    const s = boot(LEARNED, storage);
    s.update();
    expect(toasts(s)).toEqual([TIP]);
    expect(storage.getItem(HIRE_TIP_KEY)).toBe('1');
    s.toasts.el.querySelector<HTMLButtonElement>('.toast-close')!.click();
    s.state!.minute += 30;
    s.update();
    expect(toasts(s)).toEqual([]);
    const again = boot(LEARNED, storage);
    again.update();
    expect(toasts(again)).toEqual([]);
  });

  it.each<[string, string, (s: GameState) => void]>([
    ['three lessons done', 'order,brew,serve', () => {}],
    ['the fourth missing, the fifth done', 'order,brew,serve,clean', () => {}],
    ['13:00', LEARNED, (s) => void (s.minute = HIRE_TIP_UNTIL)],
    ['day 2', LEARNED, (s) => void (s.day = 2)],
    ['not enough cash', LEARNED, (s) => void (s.money = hireTipCost(s) - 1)],
    ['somebody hired', LEARNED, (s) => void dispatch(s, { type: 'hire_staff', candidateId: s.candidates[0]!.id, role: 'barista' })],
    ['somebody hired and let go again', LEARNED, (s) => {
      dispatch(s, { type: 'hire_staff', candidateId: s.candidates[0]!.id, role: 'barista' });
      dispatch(s, { type: 'fire_staff', staffId: s.staff[0]!.id });
      s.events = [];
    }],
    ['the shop not open yet', LEARNED, (s) => void (s.phase = 'preparation')],
  ])('does not show with %s', (_, lessons, change) => {
    const s = boot(lessons, createMemoryStorage(), change);
    s.update();
    expect(button(s, 'hire-tip')).toBeNull();
  });

  it('a player who learned the lessons in an earlier run gets no tip in a new one', () => {
    const s = boot('order,brew,serve,collect,clean', createMemoryStorage(), (g) => void (g.phase = 'preparation'));
    expect(s.dispatch({ type: 'start_day' })).toBe(true);
    s.update();
    expect(toasts(s)).toEqual([]);
  });

  it('shows in Chơi tự do as well', () => {
    const s = boot(LEARNED, createMemoryStorage(), (g) => void (g.mode = 'sandbox'));
    s.update();
    expect(toasts(s)).toEqual([TIP]);
  });

  it('a browser that cannot remember the tip never shows it', () => {
    const storage = createMemoryStorage();
    const set = storage.setItem.bind(storage);
    storage.setItem = (k, v) => {
      if (k === HIRE_TIP_KEY) throw new Error('full');
      set(k, v);
    };
    const s = boot(LEARNED, storage);
    s.update();
    expect(toasts(s)).toEqual([]);
  });

  it('asks for the highest wage in the list plus the extra stock, and shows once the cash is there', () => {
    const s = boot(LEARNED, createMemoryStorage(), (g) => void (g.money = hireTipCost(g) - 1));
    const game = s.state!;
    // The stock is the one Nhập gợi ý asks for after the hire: alone, the shop needs less (#195).
    const wage = Math.max(...game.candidates.map((c) => c.wagePerDay));
    expect(hireTipCost(game)).toBeGreaterThan(wage + autoRestockSuggestion(game).totalCost);
    s.update();
    expect(toasts(s)).toEqual([]);
    game.money += 1;
    game.minute += 1;
    s.update();
    expect(toasts(s)).toEqual([TIP]);
  });

  it('waits while a panel or the pause screen is up', () => {
    const s = boot();
    s.hud.openPanel('menu');
    s.update();
    expect(toasts(s)).toEqual([]);
    s.hud.closePanel();
    s.openPause();
    s.update();
    expect(toasts(s)).toEqual([]);
    // The wait cost it nothing: it shows once the shop is back.
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }));
    expect(s.screen).toBeNull();
    s.update();
    expect(toasts(s)).toEqual([TIP]);
  });


  it.each<[string, (s: Shell) => void]>([
    ['somebody is hired', (s) => void s.dispatch({ type: 'hire_staff', candidateId: s.state!.candidates[0]!.id, role: 'barista' })],
    ['it is 13:00', (s) => void (s.state!.minute = HIRE_TIP_UNTIL)],
  ])('an open tip closes when %s', (_, change) => {
    const s = boot();
    s.update();
    expect(button(s, 'hire-tip')).not.toBeNull();
    change(s);
    s.update();
    expect(button(s, 'hire-tip')).toBeNull();
  });
});

describe('#239 one queue with the other toasts', () => {
  it('phone: one shows at a time and the pushed-out one comes back', () => {
    phone();
    const s = boot();
    const reload = vi.fn();
    s.toasts.show({ key: 'update', level: 'info', title: 'Có bản mới', action: { label: 'Tải lại', name: 'update', run: reload }, visibleMs: 12_000 });
    s.update();
    expect(toasts(s)).toEqual([TIP]);
    s.toasts.show({ key: 'regular_milestone', level: 'success', title: 'Cô Lan lên mốc 1', action: { label: 'Xem chuyện', run: () => {} } });
    expect(toasts(s)).toEqual(['Cô Lan lên mốc 1']);
    s.toasts.el.querySelector<HTMLButtonElement>('.toast-close')!.click();
    expect(toasts(s)).toEqual([TIP]);
    s.toasts.el.querySelector<HTMLButtonElement>('.toast-close')!.click();
    expect(toasts(s)).toEqual(['Có bản mới']);
  });

  it('phone: a waiting tip does not come back at 13:00', () => {
    phone();
    const s = boot();
    s.update();
    s.toasts.show({ level: 'success', title: 'Đã nhập Sữa' });
    expect(toasts(s)).toEqual(['Đã nhập Sữa']);
    s.state!.minute = HIRE_TIP_UNTIL;
    s.update();
    s.toasts.el.querySelector<HTMLButtonElement>('.toast-close')!.click();
    expect(toasts(s)).toEqual([]);
  });

  it('wide screen: three newer toasts push the tip out and it comes back', () => {
    const s = boot();
    s.update();
    for (const title of ['A', 'B', 'C']) s.toasts.show({ level: 'info', title });
    expect(toasts(s)).toEqual(['A', 'B', 'C']);
    s.toasts.el.querySelector<HTMLButtonElement>('.toast-close')!.click();
    expect(toasts(s)).toEqual(['B', 'C', TIP]);
  });
});

describe('#239 a toast with a button waits on a wide screen too', () => {
  const act = (title: string): ToastInput => ({ level: 'info', title, action: { label: 'Nút', run: () => {} } });
  const titles = (x: Toasts): string[] => [...x.el.querySelectorAll('.toast-title')].map((e) => e.textContent ?? '');

  it('comes back once the newer ones close, and clear() drops the waiting ones', () => {
    const x = new Toasts();
    x.show(act('Chuyển 2x'));
    for (const title of ['A', 'B', 'C']) x.show({ level: 'info', title });
    expect(titles(x)).toEqual(['A', 'B', 'C']);
    x.el.querySelector<HTMLButtonElement>('.toast-close')!.click();
    expect(titles(x)).toEqual(['B', 'C', 'Chuyển 2x']);
    for (const title of ['D', 'E', 'F']) x.show({ level: 'info', title });
    x.clear();
    x.show({ level: 'info', title: 'Sau' });
    x.el.querySelector<HTMLButtonElement>('.toast-close')!.click();
    expect(titles(x)).toEqual([]);
  });
});

describe('#239 from the tip to the stock step', () => {
  it('Xem ứng viên → Tuyển → Nhập thêm hàng → Nhập gợi ý, and the last lesson goes on', () => {
    const s = boot();
    s.update();
    button(s, 'hire-tip')!.click();
    s.update();
    expect(s.hud.openPanelId).toBe('staff');
    expect(toasts(s)).toEqual([]);
    const line = s.hud.panelEl.querySelector<HTMLElement>('[data-hint="full-wage"]')!;
    expect(line.hidden).toBe(false);
    expect(line.textContent).toBe('Tuyển giờ vẫn trả lương cả ngày.');
    expect(document.activeElement).toBe(s.hud.panelEl.querySelector('[data-candidate] [data-action="hire"]'));

    const name = hireFirst(s);
    expect(s.state!.staff.map((m) => m.role)).toEqual(['barista']);
    expect(toasts(s)).toEqual([`Đã tuyển ${name}\u00a0· khách sẽ đông hơn`]);
    vi.advanceTimersByTime(11_900);
    expect(toasts(s)).toHaveLength(1);

    const stock = button(s, 'hire-stock')!;
    expect(stock.textContent).toBe('Nhập thêm hàng');
    stock.click();
    expect(s.hud.openPanelId).toBe('tasks');
    const apply = s.hud.panelEl.querySelector<HTMLButtonElement>('[data-task="restock"] [data-action="apply-restock"]')!;
    expect(document.activeElement).toBe(apply);
    expect(apply.querySelector('.step-act-sum')!.textContent).toMatch(/\d/);
    const money = s.state!.money;
    apply.click();
    expect(s.state!.money).toBeLessThan(money);
    s.hud.closePanel();

    const table = s.state!.tables[0]!;
    table.trash = 1;
    s.update();
    expect(document.querySelector('.serve-hint')!.textContent).toBe(SERVE_HINT_TEXT.clean);
    expect(s.dispatch({ type: 'clean_table', tableId: table.id })).toBe(true);
  });

  it.each<[string, (s: Shell) => void]>([
    ['the stock comes from the Việc panel of the dock', (s) => {
      s.hud.openPanel('tasks');
      s.hud.panelEl.querySelector<HTMLButtonElement>('[data-task="restock"] [data-action="apply-restock"]')!.click();
    }],
    ['guests stop coming', (s) => void (s.state!.phase = 'closing')],
  ])('the toast after the hire goes for good once %s', (_, act) => {
    phone();
    const s = boot('');
    s.hud.openPanel('staff');
    hireFirst(s);
    expect(button(s, 'hire-stock')).not.toBeNull();
    act(s);
    // "Đã nhập…" takes the one place of a phone; the hire toast must not come back after it.
    events(s);
    for (let i = 0; i < 20; i++) {
      s.update();
      expect(button(s, 'hire-stock')).toBeNull();
      vi.advanceTimersByTime(1_000);
    }
  });

  it('the toast stays while other things are paid and the stock is still short', () => {
    const s = boot('');
    s.hud.openPanel('staff');
    hireFirst(s);
    s.state!.money -= 1_000;
    s.update();
    expect(button(s, 'hire-stock')).not.toBeNull();
  });

  it.each<[string, (s: GameState) => void]>([
    ['before the shop opens', (s) => void (s.phase = 'preparation')],
    ['on day 2', (s) => void (s.day = 2)],
    ['with stock for the whole crew', (s) => s.inventory.forEach((i) => (i.qty = 1e6))],
  ])('a hire %s keeps the usual toast', (_, change) => {
    const s = boot('', createMemoryStorage(), change);
    expect(s.dispatch({ type: 'hire_staff', candidateId: s.state!.candidates[0]!.id, role: 'barista' })).toBe(true);
    events(s);
    expect(toasts(s).filter((x) => /^Đã tuyển [^·]+$/.test(x))).toHaveLength(1);
    expect(button(s, 'hire-stock')).toBeNull();
  });

  it('the second hire of the day keeps the usual toast', () => {
    const s = boot('');
    for (const n of [1, 2]) {
      expect(s.dispatch({ type: 'hire_staff', candidateId: s.state!.candidates[0]!.id, role: n === 1 ? 'barista' : 'server' })).toBe(true);
      events(s);
    }
    expect(toasts(s).at(-1)).toBe(`Đã tuyển ${s.state!.staff[1]!.name}`);
  });

  it('the full-day wage line shows only while the shop is open', () => {
    const s = boot('', createMemoryStorage(), (g) => void (g.phase = 'preparation'));
    s.hud.openPanel('staff');
    const line = (): HTMLElement => s.hud.panelEl.querySelector<HTMLElement>('[data-hint="full-wage"]')!;
    expect(line().hidden).toBe(true);
    expect(s.dispatch({ type: 'start_day' })).toBe(true);
    s.update();
    expect(line().hidden).toBe(false);
  });

  it('has the texts of the issue in English', () => {
    expect(formatMessage('en', 'hud.hireTip.title')).toBe('Hire a Barista to help you?');
    expect(formatMessage('en', 'hud.hireTip.action')).toBe('See candidates');
    expect(formatMessage('en', 'panels.staff.fullWage')).toBe('Hire now, and you still pay for the full day.');
    expect(formatMessage('en', 'hud.toast.hiredStock', { person: 'Minh' })).toBe('Hired Minh\u00a0· more guests will come');
    expect(formatMessage('en', 'hud.toast.hiredStockAction')).toBe('Order more stock');
  });
});

describe('#239 a run played frame by frame', () => {
  it('the tip comes in the first hours of day 1 to a player who learns by the labels', () => {
    const s = boot('');
    let at: number | null = null;
    while (s.state!.minute < HIRE_TIP_UNTIL && at === null) {
      step(s.state!, 1 / 30);
      const g = s.state!;
      const c = g.customers.find((x) => x.state === 'queueing');
      const o = g.orders.find((x) => x.status === 'pending' || x.status === 'ready');
      const cash = g.tables.find((x) => x.cash > 0);
      if (g.playerTasks.length === 0) {
        if (o?.status === 'ready') s.dispatch({ type: 'deliver', orderId: o.id });
        else if (o) s.dispatch({ type: 'brew', orderId: o.id });
        else if (c) s.dispatch({ type: 'take_order', customerId: c.id });
        else if (cash) s.dispatch({ type: 'collect_cash', tableId: cash.id });
      }
      s.update();
      events(s);
      if (button(s, 'hire-tip')) at = g.minute;
    }
    expect(at).not.toBeNull();
    expect(at!).toBeLessThan(10 * 60);
  });
});
