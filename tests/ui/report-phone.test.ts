// @vitest-environment jsdom
// #164: the Daily Report on a phone shows the result card first, then the
// "Ngày mai" card with a button that starts the next day and opens the panel
// the tip names; Thu chi, Nhiệm vụ, Bán chạy and the week goal fold into rows
// that open in place. #161: the day's toasts close when the report comes up,
// and a failed autosave says why in the report's footer instead.
import { afterEach, describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../../src/save/storage';
import { createNewGame } from '../../src/sim/state';
import type { Command, DailyReport, GameState, InsightPanel, Mission, SuggestionKind } from '../../src/sim/types';
import { scoreWeek } from '../../src/sim/week';
import { registerPrepPanels } from '../../src/ui/panels';
import { createDailyReport, type SaveStatus } from '../../src/ui/report';
import { TIP_PANEL } from '../../src/ui/report/report';
import { createShell } from '../../src/ui/screens/shell';
import { playDay } from '../integration/helpers';

function report(over: Partial<DailyReport> = {}): DailyReport {
  return {
    day: 3,
    revenue: 1_200_000,
    ingredientCost: 300_000,
    wages: 200_000,
    marketingCost: 100_000,
    profit: 600_000,
    money: 2_600_000,
    moneyStart: 2_000_000,
    customersArrived: 50,
    customersServed: 45,
    customersLost: 5,
    topSellers: [
      { id: 'latte', qty: 20 },
      { id: 'croissant', qty: 10 },
    ],
    outOfStock: ['mocha'],
    ratingStart: 3.84,
    ratingEnd: 3.96,
    reviews: [],
    suggestions: [{ kind: 'restock', text: 'Nhập thêm nguyên liệu cho: Mocha' }],
    ...over,
  };
}

function atReport(r: DailyReport): GameState {
  const state = createNewGame('Quán Thử', 'normal', 42);
  state.day = r.day;
  state.phase = 'report';
  state.lastReport = r;
  return state;
}

function mount(state: GameState, opts: { onOpenPanel?: (panel: InsightPanel) => void } = {}) {
  const sent: Command[] = [];
  const view = createDailyReport({ dispatch: (cmd) => (sent.push(cmd), true), ...opts });
  document.body.append(view.el);
  view.update(state, true);
  return { view, sent, el: view.el };
}

function q<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`missing ${selector}`);
  return el;
}

/** The fold row `id`: its head and body, after checking they are wired as a disclosure. */
function foldOf(el: ParentNode, id: string): { head: HTMLButtonElement; body: HTMLElement } {
  const head = q<HTMLButtonElement>(el, `[data-fold-head="${id}"]`);
  const body = q(el, `#${head.getAttribute('aria-controls')}`);
  return { head, body };
}

const mission = (status: Mission['status'], rewardXp: number, rewardMoney: number): Mission => ({ id: 'serve_customers', target: 10, progress: 12, rewardXp, rewardMoney, status });

afterEach(() => {
  document.body.replaceChildren();
});

describe('#164 Daily Report order: result, then tomorrow', () => {
  it('puts the "Ngày mai" card right after the figures, before the week and the folded rows', () => {
    const { el } = mount(atReport(report()));
    const blocks = [...q(el, '#rpt-summary').children].map((c) => (c as HTMLElement).dataset.block ?? c.className);
    expect(blocks.slice(0, 2)).toEqual(['figures', 'tomorrow']);
    expect(q(el, '[data-block="tomorrow"]').textContent).toContain('Ngày mai (ngày 4):');
  });

  it('marks the figures that went the wrong way, so the phone card paints them red', () => {
    const lost = mount(atReport(report({ customersLost: 36, ratingStart: 3.2, ratingEnd: 3.0 }))).el;
    expect(q(lost, '[data-fig="customersServed"]').hasAttribute('data-bad')).toBe(true);
    expect(q(lost, '[data-fig="stars"]').hasAttribute('data-bad')).toBe(true);
    expect(q(lost, '[data-fig="profit"]').hasAttribute('data-bad')).toBe(false);
    document.body.replaceChildren();
    // Nobody left, and 3,96 against 3,84 shows as 4,0 against 3,8: nothing red.
    const fine = mount(atReport(report({ customersLost: 0 }))).el;
    expect(fine.querySelectorAll('[data-bad]')).toHaveLength(0);
    // A drop smaller than the tenth shown is not a drop.
    document.body.replaceChildren();
    const same = mount(atReport(report({ customersLost: 0, ratingStart: 3.84, ratingEnd: 3.81 }))).el;
    expect(q(same, '[data-fig="stars"]').hasAttribute('data-bad')).toBe(false);
  });

  it('gives the figures block the result tone, for the one-card phone layout', () => {
    expect(q(mount(atReport(report())).el, '[data-block="figures"]').className).toBe('rpt-figs');
    document.body.replaceChildren();
    expect(q(mount(atReport(report({ profit: -50_000 }))).el, '[data-block="figures"]').className).toBe('rpt-figs is-loss');
  });
});

describe('#197 a new Daily Report opens at the top', () => {
  type Tab = 'summary' | 'insights' | 'reviews';
  const body = (el: ParentNode, tab: Tab): HTMLElement => q(el, `#rpt-${tab}`);

  /** jsdom stores any scrollTop; a browser ignores the write while the element is not shown and keeps the old offset. */
  function scrollLikeABrowser(el: HTMLElement): void {
    for (const b of el.querySelectorAll<HTMLElement>('.rpt-body')) {
      let top = 0;
      Object.defineProperty(b, 'scrollTop', {
        configurable: true,
        get: () => (b.closest('[hidden]') ? 0 : top),
        set: (v: number) => {
          if (!b.closest('[hidden]')) top = v;
        },
      });
    }
  }

  /** Day 3's report with every tab scrolled down, back on Tổng kết. */
  function scrolled() {
    const m = mount(atReport(report()));
    scrollLikeABrowser(m.el);
    for (const tab of ['insights', 'reviews', 'summary'] as const) {
      m.view.showTab(tab);
      body(m.el, tab).scrollTop = 300;
    }
    return m;
  }

  function expectTops({ view, el }: ReturnType<typeof mount>, top: number): void {
    for (const tab of ['summary', 'insights', 'reviews'] as const) {
      view.showTab(tab);
      expect(body(el, tab).scrollTop, tab).toBe(top);
    }
  }

  it('opens the next day on Tổng kết at the top, Chỉ số and Đánh giá too', () => {
    const m = scrolled();
    m.view.showTab('reviews');
    const next = atReport(report({ day: 4 }));
    m.view.update(next, false);
    m.view.update(next, true);
    expect(m.view.tab).toBe('summary');
    expect(body(m.el, 'summary').scrollTop).toBe(0);
    expectTops(m, 0);
  });

  it('goes to the top when the report is filled while it already shows', () => {
    const m = scrolled();
    m.view.update(atReport(report({ day: 4 })), true);
    expect(body(m.el, 'summary').scrollTop).toBe(0);
    expectTops(m, 0);
  });

  it('keeps each tab where the player left it within one report', () => {
    const state = atReport(report());
    const m = mount(state);
    scrollLikeABrowser(m.el);
    expectTops(m, 0);
    for (const tab of ['insights', 'reviews', 'summary'] as const) {
      m.view.showTab(tab);
      body(m.el, tab).scrollTop = 300;
    }
    // Hidden behind another screen and back: still the same report.
    m.view.update(state, false);
    m.view.update(state, true);
    expectTops(m, 300);
  });
});

describe('#164 "Ngày mai" button', () => {
  it('starts the next day and opens the panel the tip names', () => {
    const opened: InsightPanel[] = [];
    const { el } = mount(atReport(report()), { onOpenPanel: (p) => opened.push(p) });
    const go = q<HTMLButtonElement>(el, '[data-block="tomorrow"] [data-action="tip-panel"]');
    expect(go.dataset.goto).toBe('inventory');
    expect(go.textContent).toBe('Sang ngày 4 và mở Kho');
    go.click();
    expect(opened).toEqual(['inventory']);
  });

  it('names Nhân viên for a hire tip, Marketing and Nâng cấp for theirs', () => {
    const cases: [SuggestionKind, string][] = [
      ['hire_barista', 'Nhân viên'],
      ['hire_server', 'Nhân viên'],
      ['hire_cleaner', 'Nhân viên'],
      ['marketing', 'Marketing'],
      ['upgrade', 'Nâng cấp'],
    ];
    for (const [kind, name] of cases) {
      const { el } = mount(atReport(report({ suggestions: [{ kind, text: 'x' }] })), { onOpenPanel: () => {} });
      expect(q(el, '[data-action="tip-panel"]').textContent, kind).toBe(`Sang ngày 4 và mở ${name}`);
      document.body.replaceChildren();
    }
  });

  it('has no button without a tip, without a panel for it, or without a way to open one', () => {
    const none = mount(atReport(report({ suggestions: [] })), { onOpenPanel: () => {} }).el;
    expect(none.querySelector('[data-action="tip-panel"]')).toBeNull();
    expect(none.querySelector('[data-block="tomorrow"]')!.textContent).toContain('mọi thứ ổn');
    document.body.replaceChildren();
    const kind = 'restock' as const;
    const saved = TIP_PANEL[kind];
    try {
      delete (TIP_PANEL as Partial<Record<SuggestionKind, InsightPanel>>)[kind];
      expect(mount(atReport(report()), { onOpenPanel: () => {} }).el.querySelector('[data-action="tip-panel"]')).toBeNull();
    } finally {
      (TIP_PANEL as Partial<Record<SuggestionKind, InsightPanel>>)[kind] = saved;
    }
    document.body.replaceChildren();
    expect(mount(atReport(report())).el.querySelector('[data-action="tip-panel"]')).toBeNull();
  });

  it('has no button once the week is scored: the main button leads to the week end', () => {
    const state = atReport(report({ day: 7 }));
    state.week!.result = scoreWeek(state)!;
    const { el } = mount(state, { onOpenPanel: () => {} });
    expect(el.querySelector('[data-action="tip-panel"]')).toBeNull();
    expect(q(el, '[data-block="tomorrow"]').textContent).toContain('Gợi ý cho tuần sau');
  });
});

describe('#164 folded rows', () => {
  it('folds Thu chi, Nhiệm vụ and Bán chạy with a summary each; the content stays and opens in place', () => {
    const r = report({ missions: [mission('completed', 60, 100_000), mission('failed', 60, 100_000), mission('active', 60, 100_000)], xpGained: 208, money: 2_700_000 });
    const { el } = mount(atReport(r));
    const money = foldOf(el, 'money');
    const missions = foldOf(el, 'missions');
    const goods = foldOf(el, 'goods');
    for (const f of [money, missions, goods]) {
      expect(f.head.getAttribute('aria-expanded')).toBe('false');
      expect(f.head.type).toBe('button');
    }
    expect(money.head.textContent).toBe('Thu chiTiền 2.700.000đ');
    expect(missions.head.textContent).toBe('Nhiệm vụ ngày1/3 đạt · +208 KN');
    // The "·" stays on the line of the word before it (UX-409).
    expect(q(missions.head, '.dot-keep').textContent).toBe('đạt ·');
    expect(goods.head.textContent).toBe('Bán chạyLatte 20 ly');

    money.head.click();
    expect(money.head.getAttribute('aria-expanded')).toBe('true');
    // UX-509 after the fold opens: revenue less every cost is the profit, and the cash line adds up with the reward.
    const rows = [...money.body.querySelectorAll<HTMLElement>('[data-block="money"] .rpt-stat')].map((row) => [row.querySelector('dt')!.textContent, row.querySelector('dd')!.textContent]);
    expect(rows).toEqual([
      ['Doanh thu', '+1.200.000đ'],
      ['Nguyên liệu đã dùng', '−300.000đ'],
      ['Lương nhân viên', '−200.000đ'],
      ['Marketing', '−100.000đ'],
      ['Lợi nhuận', '+600.000đ'],
      ['Thưởng nhiệm vụ', '+100.000đ'],
    ]);
    expect(q(money.body, '.rpt-cash').textContent).toBe('Tiền: 2.000.000đ → 2.700.000đ');
    money.head.click();
    expect(money.head.getAttribute('aria-expanded')).toBe('false');

    missions.head.click();
    expect(missions.body.querySelectorAll('[data-block="missions"] [data-mission]')).toHaveLength(3);
    goods.head.click();
    expect(q(goods.body, '[data-block="top"] [data-item="latte"]').textContent).toContain('20 ly');
    expect(q(goods.body, '[data-block="out"] [data-item="mocha"]')).toBeTruthy();
  });

  it('says so in the Bán chạy row when nothing sold, and keeps old saves without missions or XP', () => {
    const { el } = mount(atReport(report({ topSellers: [], missions: undefined, xpGained: undefined })));
    expect(foldOf(el, 'goods').head.textContent).toBe('Bán chạychưa có món nào');
    expect(foldOf(el, 'missions').head.textContent).toBe('Nhiệm vụ ngày');
    expect(foldOf(el, 'missions').body.textContent).toContain('chưa có nhiệm vụ ngày');
  });

  it('folds the live week goal under one line: the week day, revenue against its goal and a thin bar', () => {
    const state = createNewGame('Quán Thử', 'normal', 42);
    state.inventory.forEach((i) => (i.qty = 100_000));
    playDay(state);
    const { el } = mount(state);
    const week = foldOf(el, 'week');
    expect(week.head.closest('[data-block="week"]')).toBeTruthy();
    expect(week.head.querySelector('.rpt-fold-title')!.textContent).toBe('Tuần 1 · ngày 1/7');
    expect(week.head.querySelector('.rpt-fold-sum')!.textContent).toMatch(/^[\d.]+đ \/ [\d.]+đ$/);
    expect(week.head.querySelector('.rpt-week-thin .rpt-bar-fill')).toBeTruthy();
    // The bars are in the body, as before, read after the row opens.
    week.head.click();
    expect(week.body.querySelectorAll('[data-goal="revenue"], [data-goal="profit"], [data-goal="stars"]')).toHaveLength(3);
  });

  it('gives every fold head a unique id to control, so two rows never open one body', () => {
    const state = createNewGame('Quán Thử', 'normal', 42);
    state.inventory.forEach((i) => (i.qty = 100_000));
    playDay(state);
    const { el } = mount(state);
    const ids = [...el.querySelectorAll('[data-fold-head]')].map((h) => h.getAttribute('aria-controls'));
    expect(ids).toEqual(['rpt-fold-week', 'rpt-fold-money', 'rpt-fold-missions', 'rpt-fold-goods']);
    expect(new Set(ids.map((id) => document.querySelectorAll(`#${id}`).length))).toEqual(new Set([1]));
  });
});

describe('#164 save line', () => {
  it('says "Đã tự lưu ngày N" with the time in its own span and in the title', () => {
    const { view, el } = mount(atReport(report()));
    view.setSaveStatus({ day: 3, ok: true, savedAt: Date.UTC(2026, 11, 10, 10, 32) });
    const save = q(el, '[data-save]');
    const at = q(save, '.rpt-save-at').textContent!;
    expect(at).toMatch(/^ · /);
    expect(save.textContent).toBe(`Đã tự lưu ngày 3${at}`);
    // #166: the words and the time are one flex item, so a wrap never puts " · " at a line start.
    const line = q(save, '.rpt-save-text');
    expect(line.parentElement).toBe(save);
    expect(line.textContent).toBe(`Đã tự lưu ngày 3${at}`);
    expect(q(line, '.rpt-save-at').parentElement).toBe(line);
    expect(save.title).toBe(`Đã tự lưu ngày 3${at}`);
    view.setSaveStatus({ day: 3, ok: false });
    expect(save.title).toBe('');
  });

  it('#161: names why the autosave failed in the footer', () => {
    const { view, el } = mount(atReport(report()));
    const cases: [SaveStatus, string][] = [
      [{ day: 3, ok: false, fault: 'quota' }, 'Chưa tự lưu được ngày 3. Bộ nhớ trình duyệt đầy, chưa tự lưu. Về màn hình chính, xoá bớt bản trong Quán khác.'],
      [{ day: 3, ok: false, fault: 'invalid' }, 'Chưa tự lưu được ngày 3. Dữ liệu ván đang lỗi nên chưa lưu, bản lưu trước được giữ nguyên.'],
      [{ day: 3, ok: false, fault: 'storage' }, 'Chưa tự lưu được ngày 3. Bộ nhớ trình duyệt đầy hoặc bị chặn. Thử lưu tay trong Tạm dừng.'],
    ];
    for (const [status, want] of cases) {
      view.setSaveStatus(status);
      expect(q(el, '[data-save] p').textContent).toBe(want);
    }
  });
});

describe('#161 toasts of the day close when the report comes up', () => {
  function shellAt(): { root: HTMLElement; shell: ReturnType<typeof createShell>; state: GameState } {
    const root = document.createElement('div');
    document.body.append(root);
    const shell = createShell({ root, storage: createMemoryStorage() });
    const state = createNewGame('Quán Ca', 'normal', 7);
    shell.startGame(state);
    return { root, shell, state };
  }
  const toasts = (root: HTMLElement) => root.querySelectorAll('.toasts .toast');

  it('a warning toast that would stay is gone once the day ends, and no toast is over the report', () => {
    const { root, shell, state } = shellAt();
    try {
      const events = playDay(state, { play: false });
      const end = events.findIndex((e) => e.type === 'dayEnded');
      shell.handleEvents(events.slice(0, end));
      // Raised late in the day (the issue's 18:30 espresso): nothing after it pushes it out.
      shell.handleEvents([{ type: 'low_stock', ingredientId: 'coffee_beans' }]);
      expect(root.querySelector('.toasts .toast-warning')).toBeTruthy();
      shell.update();
      expect(shell.report.visible).toBe(true);
      shell.handleEvents(events.slice(end));
      expect(shell.report.visible).toBe(true);
      expect(toasts(root)).toHaveLength(0);
    } finally {
      shell.dispose();
    }
  });

  it('the week end clears them too', () => {
    const { root, shell, state } = shellAt();
    try {
      shell.handleEvents([{ type: 'low_stock', ingredientId: 'coffee_beans' }]);
      expect(toasts(root).length).toBeGreaterThan(0);
      state.day = 7;
      shell.handleEvents([{ type: 'week_ended', result: scoreWeek(state)! }]);
      expect(toasts(root)).toHaveLength(0);
    } finally {
      shell.dispose();
    }
  });

  it('a bankrupt day end leaves them to the bankrupt screen', () => {
    const { root, shell, state } = shellAt();
    try {
      shell.handleEvents([{ type: 'low_stock', ingredientId: 'coffee_beans' }]);
      state.bankrupt = true;
      shell.handleEvents([{ type: 'dayEnded', day: 1 }]);
      expect(toasts(root).length).toBeGreaterThan(0);
    } finally {
      shell.dispose();
    }
  });
});

describe('#164 "Ngày mai" through the shell', () => {
  it('goes to day 2 and opens the panel the tip names, with the report closed', () => {
    const offPanels = registerPrepPanels();
    const root = document.createElement('div');
    document.body.append(root);
    const shell = createShell({ root, storage: createMemoryStorage() });
    try {
      const state = createNewGame('Quán Ca', 'normal', 7);
      shell.startGame(state);
      const events = playDay(state, { play: false });
      shell.update();
      shell.handleEvents(events);
      const go = q<HTMLButtonElement>(root, '[data-screen="report"] [data-action="tip-panel"]');
      const panel = go.dataset.goto!;
      expect(panel).toBe(TIP_PANEL[state.lastReport!.suggestions[0]!.kind]);
      go.click();
      expect(state.day).toBe(2);
      expect(state.phase).toBe('preparation');
      expect(shell.report.visible).toBe(false);
      expect(root.querySelector(`.dock [data-panel="${panel}"]`)?.getAttribute('aria-pressed')).toBe('true');
    } finally {
      shell.dispose();
      offPanels();
    }
  });

  it('opens no panel when next_day is refused', () => {
    const offPanels = registerPrepPanels();
    const root = document.createElement('div');
    document.body.append(root);
    const shell = createShell({ root, storage: createMemoryStorage() });
    try {
      const state = createNewGame('Quán Ca', 'normal', 7);
      shell.startGame(state);
      const events = playDay(state, { play: false });
      shell.update();
      shell.handleEvents(events);
      const go = q<HTMLButtonElement>(root, '[data-screen="report"] [data-action="tip-panel"]');
      // next_day is refused while the scored week waits for its summary (src/sim): fake that refusal.
      state.phase = 'opening';
      go.click();
      expect(root.querySelector('.dock [aria-pressed="true"]')).toBeNull();
    } finally {
      shell.dispose();
      offPanels();
    }
  });
});

describe('#164 report.css', () => {
  // node:fs through a dynamically named import: the project has no Node types.
  const FS_MODULE = 'node:fs';
  async function css(): Promise<string> {
    const { readFileSync } = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, encoding: 'utf8'): string };
    return readFileSync('src/ui/report/report.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  }

  it('folds only on a phone: from 641 px the head hides and the fold takes no box', async () => {
    const src = await css();
    const phone = src.indexOf('@media (max-width: 640px)');
    const wide = src.slice(0, phone);
    expect(wide).toMatch(/\.rpt-fold,\s*\.rpt-fold-body\s*\{\s*display:\s*contents;/);
    expect(wide).toMatch(/\.rpt-fold-head\s*\{\s*display:\s*none;/);
    const narrow = src.slice(phone);
    expect(narrow).toMatch(/\.rpt-fold-head\s*\{[^}]*display:\s*flex;[^}]*min-height:\s*var\(--size-target\)/);
    expect(narrow).toMatch(/\.rpt-fold-head\[aria-expanded='false'\] ~ \.rpt-fold-body\s*\{\s*display:\s*none;/);
    // The tip card goes last again from 641 px, the consent strip after it.
    expect(wide).toMatch(/@media \(min-width: 641px\)\s*\{\s*\.rpt-body\.is-summary > \[data-block='tomorrow'\]\s*\{\s*order:\s*1;/);
  });

  it('hides the "Ngày mai" button where a level-up day must fit 1280×720, beating .btn of ui.css', async () => {
    const src = await css();
    const short = src.slice(src.indexOf('@media (min-width: 1024px) and (max-height: 760px)'));
    expect(short.slice(0, short.indexOf('\n}'))).toMatch(/\.rpt-tip-go\.rpt-tip-go\s*\{\s*display:\s*none;/);
  });

  it('keeps " · <time>" of the save line in one piece and hides it on a phone', async () => {
    const src = await css();
    expect(src).toMatch(/\.rpt-save-at\s*\{\s*white-space:\s*nowrap;/);
    expect(src.slice(src.indexOf('@media (max-width: 640px)'))).toMatch(/\.rpt-save-at\s*\{\s*display:\s*none;/);
  });
});
