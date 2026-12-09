// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SANDBOX_RULES_TEXT } from '../../src/sim/custom';
import { INGREDIENTS } from '../../src/sim/data/ingredients';
import { MARKETING } from '../../src/sim/data/marketing';
import { MENU } from '../../src/sim/data/menu';
import { regularBook } from '../../src/sim/data/regularMilestones';
import { UPGRADES } from '../../src/sim/data/upgrades';
import { DAY_EVENTS } from '../../src/sim/data/week';
import { dispatch } from '../../src/sim/index';
import { buildDailyReport } from '../../src/sim/report';
import { achievementProgress, giftPreview } from '../../src/sim/retention';
import { createNewGame } from '../../src/sim/state';
import type { DayEventId, GameState, SuggestionKind } from '../../src/sim/types';
import { setLocale } from '../../src/ui/core/i18n';
import { formatMoney, formatMoneyShort } from '../../src/ui/core/format';
import { money, moneyShort } from '../../src/ui/core/l10n';
import { localDateKey } from '../../src/ui/core/today';
import { HIGH_PRICE_TASK_TITLE, HIGH_WAGE_TASK_TITLE } from '../../src/ui/highExpiry';
import { listPanels } from '../../src/ui/hud/panels';
import { DAY_EVENT_LABELS, WEATHER_LABELS, dayEventEffect, weatherEffect } from '../../src/ui/hud/hud';
import { PREP_PANELS, registerPrepPanels } from '../../src/ui/panels/index';
import { renderMarketingPanel } from '../../src/ui/panels/marketing';
import { MISSION_META, eventDecisionView, renderTasksPanel } from '../../src/ui/panels/tasks';
import { inlineConfirm, shortOfMoney, stepper, temSourcesSentence, temSourcesText } from '../../src/ui/panels/widgets';
import { viName } from '../../src/sim/messageNames';
import { viText } from '../../src/sim/messageNames';

/** Every staff role (StaffRole). */
const ROLES = ['barista', 'server', 'cleaner', 'marketer', 'none'] as const;

// #134, panels area (Việc, Marketing, shared widgets, the dock list): with
// the locale set to English, these panels show no Vietnamese and no raw
// catalogue key. Text other areas still write in Vietnamese (names from the
// sim data tables, sim notices, the week goal and challenge blocks of the
// screens area, the High-ended task of menu/staff) is taken out first.

// node:fs through a dynamically named import: the project has no Node types.
const FS_MODULE = 'node:fs';
const fs = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, encoding: 'utf8'): string };

const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
/** Vietnamese words of the area that have no tone marks, so VIETNAMESE alone misses them. */
const PLAIN_WORDS = /\b(Tem|Kho|Xong|KN)\b/;
const SHOP = 'Quán Thử Nghiệm';

/** Visible text plus the names screen readers and tooltips read. */
function allText(root: Element): string {
  const attrs = [...root.querySelectorAll('[aria-label],[title],[aria-valuetext]')].flatMap((el) =>
    ['aria-label', 'title', 'aria-valuetext'].map((a) => el.getAttribute(a) ?? ''),
  );
  const own = ['aria-label', 'title'].map((a) => root.getAttribute(a) ?? '');
  // One line per element, so a bad line names its place.
  const texts = [...root.querySelectorAll('*')].map((el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(''));
  return [...texts, ...own, ...attrs].join('\n');
}

/** Text that other areas or the player write: names from the data tables, sim texts. */
function foreign(state: GameState): string[] {
  const book = regularBook(state);
  return [
    SHOP,
    ...MENU.map((m) => viName('menu', m.id)),
    ...INGREDIENTS.flatMap((i) => [viName('ingredient', i.id), viName('unit', i.id)]),
    ...MARKETING.map((c) => viName('campaign', c.id)),
    ...UPGRADES.map((u) => viName('upgrade', u.id)),
    ...ROLES.map((r) => viName('role', r)),
    ...state.staff.map((m) => m.name),
    ...book.flatMap((p) => [p.regular.name, p.favoriteDish, ...p.milestones.map((m) => m.story)]),
    ...achievementProgress(state).map((a) => viText(`data.achievement.${a.id}.name`)!),
    ...Object.values(DAY_EVENTS).flatMap((d) => [viText(`data.event.${d.id}.name`)!, viText(`data.event.${d.id}.desc`)!]),
    // The gift's refusal reason is a sim text (giftPreview).
    giftPreview(state, localDateKey()).reason ?? '',
    ...Object.values(WEATHER_LABELS),
    ...Object.values(DAY_EVENT_LABELS),
    ...(['sunny', 'rainy', 'hot'] as const).map(weatherEffect),
    ...(Object.keys(DAY_EVENTS) as DayEventId[]).map(dayEventEffect),
    SANDBOX_RULES_TEXT,
    HIGH_PRICE_TASK_TITLE,
    HIGH_WAGE_TASK_TITLE,
    ...(state.lastReport?.suggestions.map((s) => s.text) ?? []),
  ];
}

function strip(text: string, parts: readonly string[]): string {
  return [...parts].sort((a, b) => b.length - a.length).reduce((s, f) => (f ? s.split(f).join(' ') : s), text);
}

function expectEnglish(text: string, parts: readonly string[] = []): void {
  const rest = strip(text, [SHOP, ...parts]);
  const bad = rest.split('\n').filter((l) => VIETNAMESE.test(l) || PLAIN_WORDS.test(l) || /\bpanels\.\w/.test(l));
  expect(bad).toEqual([]);
}

function game(event: DayEventId = 'none' as DayEventId): GameState {
  const state = createNewGame(SHOP, 'normal', 42);
  if (event !== ('none' as DayEventId)) {
    state.week!.plan[0] = { day: 1, weather: 'rainy', event };
    state.weather = 'rainy';
  }
  for (const item of state.inventory) item.qty = Math.max(item.qty, 5000);
  return state;
}

function hire(state: GameState): void {
  const c = state.candidates[0]!;
  expect(dispatch(state, { type: 'hire_staff', candidateId: c.id, role: 'barista' })).toBe(true);
}

function mount(render: typeof renderTasksPanel, state: GameState): HTMLElement {
  const body = document.createElement('div');
  document.body.append(body);
  render(body, { dispatch: (cmd) => dispatch(state, cmd), getState: () => state, close() {} });
  return body;
}

/** The panel's text without the screens area's week goal and challenge blocks (their own test). */
function tasksText(body: HTMLElement): string {
  for (const el of body.querySelectorAll('[data-block="week-goal"], [data-block="challenge"]')) el.remove();
  return allText(body);
}

beforeEach(() => setLocale('en'));
afterEach(() => {
  setLocale('vi');
  document.body.replaceChildren();
});

describe('#134 panels area (tasks group) in English', () => {
  it('Việc on day 1: self-service, gift ready, the week lines and the order hint', () => {
    const state = game();
    const body = mount(renderTasksPanel, state);
    expect(body.textContent).toContain("Pick today's menu");
    expect(body.textContent).toContain('Daily gift');
    expectEnglish(tasksText(body), foreign(state));
  });

  it('Việc later on: staff without roles, a campaign, a special order, regulars, achievements, tips', () => {
    const state = game();
    state.day = 6;
    state.money = 50_000_000;
    hire(state);
    for (const m of state.staff) m.role = 'none';
    state.campaigns = [{ id: MARKETING[0]!.id, daysLeft: 2 } as GameState['campaigns'][number]];
    state.specialOrder = { itemId: state.menu[0]!.id, target: 3, byMinute: 780, progress: 1, rewardTickets: 2, rewardMoney: 50000, status: 'active' };
    const book = regularBook(state);
    state.regulars = Object.fromEntries(book.slice(0, 3).map((p, i) => [p.regular.id, { visits: 12 + i * 40, firstDay: 1, lastDay: 5 }]));
    state.lastReport = { ...buildDailyReport(state), suggestions: (['restock', 'hire_barista', 'marketing', 'upgrade'] as SuggestionKind[]).map((kind) => ({ kind, text: 'x' })) };
    const body = mount(renderTasksPanel, state);
    for (const sel of ['[data-action="achievements"]', '[data-action="regular-page"]']) body.querySelector<HTMLElement>(sel)?.click();
    body.querySelector<HTMLElement>('[data-milestone="1"]')?.click();
    expect(body.textContent).toContain('Special order');
    expect(body.textContent).toContain('Regulars');
    expectEnglish(tasksText(body), foreign(state));
  });

  it('Việc with the special order done and missed', () => {
    for (const status of ['completed', 'failed'] as const) {
      const state = game();
      state.day = 4;
      state.specialOrder = { itemId: state.menu[0]!.id, target: 3, byMinute: 780, progress: 2, rewardTickets: 2, rewardMoney: 50000, status };
      const body = mount(renderTasksPanel, state);
      expectEnglish(tasksText(body), foreign(state));
      body.remove();
    }
  });

  it.each(['group_booking', 'street_festival_stall', 'bulk_offer'] as DayEventId[])('Việc with the %s decision, asked and then answered', (event) => {
    const state = game(event);
    state.staff = [];
    hire(state);
    expect(eventDecisionView(state)?.status).toBe('ask');
    let body = mount(renderTasksPanel, state);
    expect(body.textContent).toContain('Accept');
    expectEnglish(tasksText(body), foreign(state));
    body.remove();
    dispatch(state, { type: 'answer_event', accept: true });
    body = mount(renderTasksPanel, state);
    expectEnglish(tasksText(body), foreign(state));
  });

  it('every mission title, goal and value', () => {
    for (const meta of Object.values(MISSION_META)) expectEnglish([meta.title, meta.goal(3), meta.measure(1), meta.measure(4)].join('\n'));
    expect(MISSION_META.serve_customers.measure(1)).toBe('1 guest');
  });

  it('Việc in free play and with the shop open', () => {
    const state = game();
    state.mode = 'sandbox';
    let body = mount(renderTasksPanel, state);
    expectEnglish(tasksText(body), foreign(state));
    body.remove();
    dispatch(state, { type: 'start_day' });
    body = mount(renderTasksPanel, state);
    expect(body.textContent).toContain('The shop is open today.');
    expectEnglish(tasksText(body), foreign(state));
  });

  it('Marketing: ready, short of money, running, and outside preparation', () => {
    const state = game();
    let body = mount(renderMarketingPanel, state);
    expect(body.textContent).toContain('Run today');
    expectEnglish(allText(body), foreign(state));
    body.remove();
    state.money = 0;
    body = mount(renderMarketingPanel, state);
    expect(body.textContent).toContain('short');
    expectEnglish(allText(body), foreign(state));
    body.remove();
    state.campaigns = [{ id: MARKETING[0]!.id, daysLeft: 1 } as GameState['campaigns'][number]];
    state.phase = 'peak';
    body = mount(renderMarketingPanel, state);
    expect(body.textContent).toContain('1 day left.');
    expectEnglish(allText(body), foreign(state));
  });

  it('shared widgets: stepper, in-place confirm, money short, Tem sources', () => {
    const step = stepper('Packs', 0, 5, vi.fn(), 'Milk');
    expect(step.el.querySelector('[aria-label]')?.getAttribute('aria-label')).toBe('One pack less of Milk');
    const ask = inlineConfirm('Buy?', 'Buy', 'btn-primary', vi.fn(), vi.fn());
    expectEnglish(allText(step.el) + allText(ask));
    expect(shortOfMoney(1_850_000, 1_740_000, money)).toBe('110,000 ₫ short (need 1,850,000 ₫, have 1,740,000 ₫).');
    // Compact sums that read the same fall back to the full money of the locale.
    expect(shortOfMoney(300_000_000, 299_600_000, moneyShort)).toBe('400,000 ₫ short (need 300,000,000 ₫, have 299,600,000 ₫).');
    expectEnglish([temSourcesText(), temSourcesSentence()].join('\n'));
  });

  it('dock labels and the no-game line', () => {
    expectEnglish(PREP_PANELS.map((p) => p.label).join('\n'));
    expect(PREP_PANELS.map((p) => p.label)).toEqual(['Tasks', 'Menu', 'Stock', 'Staff', 'Marketing', 'Upgrades', 'Styles']);
    const off = registerPrepPanels();
    try {
      for (const p of listPanels().filter((d) => PREP_PANELS.some((x) => x.id === d.id))) {
        const body = document.createElement('div');
        p.render(body, { dispatch: () => false, getState: () => null, close() {} });
        expect(body.textContent).toBe('No game running.');
      }
    } finally {
      off();
    }
  });

  it('keeps the Vietnamese text exactly as before (#134)', () => {
    setLocale('vi');
    expect(PREP_PANELS.map((p) => p.label)).toEqual(['Việc', 'Menu', 'Kho', 'Nhân viên', 'Marketing', 'Nâng cấp', 'Phong cách']);
    expect(shortOfMoney(350_000_000, 300_000_000, formatMoneyShort)).toBe('Thiếu 50,0 tr (cần 350 tr, có 300 tr).');
    expect(shortOfMoney(300_000_000, 299_600_000, formatMoneyShort)).toBe(`Thiếu ${formatMoney(400_000)} (cần ${formatMoney(300_000_000)}, có ${formatMoney(299_600_000)}).`);
    expect(temSourcesSentence()).toBe('Kiếm Tem từ thử thách tuần, mốc khách quen, đơn đặc biệt, khách VIP và thành tích.');
    expect(MISSION_META.end_rating.goal(3.5)).toBe('Mục tiêu ≥ 3,5 sao');
  });
});

describe('#134 panels area (tasks group): no Vietnamese left in the code', () => {
  const FILES = ['src/ui/panels/tasks.ts', 'src/ui/panels/widgets.ts', 'src/ui/panels/index.ts', 'src/ui/panels/marketing.ts'];

  /** Lines that keep Vietnamese on purpose, each with why. None for now. */
  const ALLOWED: Record<string, string> = {};

  /** Code lines (comments removed) holding a Vietnamese letter, as "file:line text". */
  function vietnameseLines(file: string, src: string): string[] {
    const code = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
    return code.split('\n').flatMap((raw) => {
      const line = raw.replace(/(^|[^:'"`])\/\/.*$/, '$1').trim();
      return VIETNAMESE.test(line) ? [`${file}:${line}`] : [];
    });
  }

  it('every player-facing string of the group comes from the catalogue', () => {
    const found = FILES.flatMap((f) => vietnameseLines(f, fs.readFileSync(f, 'utf8'))).filter((l) => !(l in ALLOWED));
    expect(found).toEqual([]);
  });

  it.each([
    ["h('span', { text: 'Mở cửa' })", 1],
    ['const x = `Ngày ${day}`;', 1],
    ["  label: 'Kho', // Tem", 0],
    ["  label: 'Việc', // tasks", 1],
    ['// Mở cửa', 0],
    ['/* Quà hằng ngày\n Thành tựu */', 0],
  ])('finds %s', (src, n) => {
    expect(vietnameseLines('x.ts', src)).toHaveLength(n);
  });
});
