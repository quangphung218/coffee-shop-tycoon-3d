// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WEEK_LENGTH, weekGoal } from '../../src/sim/data/week';
import { grantWeekReward, levelUnlocks } from '../../src/sim/progression';
import { buildDailyReport } from '../../src/sim/report';
import { createDayStats, createNewGame } from '../../src/sim/state';
import type { DailyReport, GameState, MissionId, Review } from '../../src/sim/types';
import { rollWeekPlan, scoreWeek, summarizeWeek } from '../../src/sim/week';
import { setLocale } from '../../src/ui/core/i18n';
import { regularName } from '../../src/ui/core/names';
import { challengeStyleName, unlockNames } from '../../src/ui/hud/events';
import { DAY_EVENT_LABELS, WEATHER_LABELS } from '../../src/ui/hud/hud';
import { MISSION_META, missionValueText } from '../../src/ui/panels/tasks';
import { createDailyReport, type SaveStatus } from '../../src/ui/report';
import { renderInsights } from '../../src/ui/report/insights';
import { eventResultText, renderSummary, type SummaryStats } from '../../src/ui/report/report';
import { fillReviews, starsEl } from '../../src/ui/report/reviews';
import { createWeekEnd, cupRuleText, weekCardData, weekOneHints, weekProfitRule } from '../../src/ui/screens/weekEnd';
import { cardText } from '../../src/ui/share/weekCard';
import { UPGRADE_CHARGE_LABEL } from '../../src/ui/weekGoal';

// #134, report area: with the locale set to English, the Daily Report (its
// three tabs, footer and consent strip), the Reviews panel, the week end and
// the share card show no Vietnamese and no raw catalogue key. Text other
// areas still write (mission titles of src/ui/panels, day event and weather
// labels of src/ui/hud, the week goal and challenge blocks and next-week lines
// of src/ui/weekGoal.ts, highExpiry.ts, seasonHints.ts, the sandbox rules of
// src/sim/custom.ts, review quotes and authors the sim stores, the player's
// shop name) is taken out before the check.

// node:fs through a dynamically named import: the project has no Node types.
const FS_MODULE = 'node:fs';
const fs = (await import(/* @vite-ignore */ FS_MODULE)) as {
  readFileSync(path: string, encoding: 'utf8'): string;
  readdirSync(path: string, options?: { recursive?: boolean }): string[];
};

const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
/** Vietnamese words of the area without tone marks, which VIETNAMESE alone misses. */
const PLAIN_WORDS = /\b(Tem|KN|Tuan|Ngay|Cap|Thu chi)\b/;
const RAW_KEY = /\b(report|data)\.[a-z]\w*\./;
const SHOP = 'Quán Thử Nghiệm';

/** DOM made by other areas, removed before the check. */
const FOREIGN_NODES = [
  '.week-goal', // weekGoalBlock, challengeBlock (src/ui/weekGoal.ts)
  '[data-next="size"]',
  '[data-next="size-hint"]',
  '[data-next$="-ends"]', // highExpiry.ts
  '[data-next^="season-"]', // seasonHints.ts
  '[data-week-sandbox]', // SANDBOX_RULES_TEXT (src/sim/custom.ts)
  '.rpt-debt-hints', // debtHints (src/ui/hud)
  '.rpt-review > p', // the quote the sim stored
  '.rpt-review-name',
  '.rpt-assist', // assistMark (src/ui/core/assist.ts)
];

/** Texts of other areas, read in the current locale. */
function foreignTexts(state: GameState): string[] {
  const level = state.shopLevel;
  const missions = (state.missions ?? []).flatMap((m) => [MISSION_META[m.id].title, MISSION_META[m.id].goal(m.target), missionValueText(m.id, m.progress)]);
  return [
    SHOP,
    ...missions,
    ...Object.values(DAY_EVENT_LABELS),
    ...Object.values(WEATHER_LABELS),
    UPGRADE_CHARGE_LABEL,
    UPGRADE_CHARGE_LABEL.toLowerCase(),
    `${UPGRADE_CHARGE_LABEL.charAt(0).toLowerCase()}${UPGRADE_CHARGE_LABEL.slice(1)}`,
    // The next level's unlocks and the next challenge style (src/ui/hud/events.ts).
    unlockNames(levelUnlocks(state, level + 1)),
    challengeStyleName(state) ?? '',
  ];
}

/** Visible text plus the names screen readers and tooltips read, with other areas' parts taken out. */
function areaText(root: Element, foreign: readonly string[]): string {
  const copy = root.cloneNode(true) as Element;
  for (const el of copy.querySelectorAll(FOREIGN_NODES.join(','))) el.remove();
  const attrs = [copy, ...copy.querySelectorAll('[aria-label],[title],[aria-valuetext]')].flatMap((el) =>
    ['aria-label', 'title', 'aria-valuetext'].map((a) => el.getAttribute(a) ?? ''),
  );
  const text = [...copy.querySelectorAll('*')].map((el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ')).join('\n');
  return strip([text, ...attrs].join('\n'), foreign);
}

function strip(text: string, foreign: readonly string[]): string {
  return [...foreign].filter(Boolean).sort((a, b) => b.length - a.length).reduce((s, f) => s.split(f).join(' '), text);
}

function badLines(text: string): string[] {
  return text.split('\n').filter((l) => VIETNAMESE.test(l) || PLAIN_WORDS.test(l) || RAW_KEY.test(l));
}

function expectEnglish(text: string): void {
  expect(badLines(text)).toEqual([]);
}

/** A played day 3 with every block of the summary filled: missions, tips of every kind, level-up, event, sellers and stock-outs. */
function reportDay(): GameState {
  const s = createNewGame(SHOP, 'normal', 5);
  s.day = 3;
  s.phase = 'report';
  Object.assign(s.today, {
    day: 3,
    revenue: 1_000_000,
    ingredientCost: 450_000,
    ingredientsUsed: 450_000,
    wages: 450_000,
    marketingCost: 50_000,
    rent: 120_000,
    customersArrived: 100,
    customersServed: 70,
    customersLost: 30,
    seatMinutesUsed: 4_600,
    waitMinutesSum: 2_000,
    waitCount: 100,
    wasteCost: 90_000,
    dirtyTableHits: 4,
    sold: { latte: 40, croissant: 30 },
    outOfStock: { latte: 3 },
    moneyStart: 900_000,
  });
  const r = buildDailyReport(s);
  r.levelUp = { level: 3, unlocks: { menu: ['mocha', 'cake'], upgrades: ['grinder'], tools: ['blender'] } } as DailyReport['levelUp'];
  r.event = { id: 'group_booking', decision: 'accepted', money: 320_000, stars: 0 };
  r.xpGained = 120;
  r.missions = (['serve_customers', 'sell_food', 'low_abandon'] as MissionId[]).map((id, i) => ({
    id,
    target: 10,
    progress: 4,
    status: (['completed', 'failed', 'active'] as const)[i]!,
    rewardXp: 20,
    rewardMoney: 50_000,
  })) as DailyReport['missions'];
  s.missions = r.missions!;
  s.lastReport = r;
  s.reviews = [review(3, 5, 'fast_service'), review(3, 2, 'long_wait'), review(2, 3.5, 'dirty_table')];
  return s;
}

function review(day: number, stars: number, reason: Review['reason']): Review {
  return { day, stars, reason, author: 'Bác Hùng', text: 'Cà phê ngon quá' } as Review;
}

function scoreLastDay(state: GameState): void {
  const result = scoreWeek(state)!;
  state.week!.result = result;
  (state.week!.archive ??= []).push(summarizeWeek(state, result)!);
  result.reward = grantWeekReward(state, result);
}

/** Week 1 scored at day 7 (as tests/ui/week-card.test.ts). */
function week1(): GameState {
  const state = createNewGame(SHOP, 'hard', 42);
  for (let d = 1; d < WEEK_LENGTH; d++) {
    const stats = createDayStats(d, 4);
    stats.revenue = d === 3 ? 4_500_000 : 3_000_000;
    stats.customersServed = 40 + d;
    state.history.push(stats);
  }
  state.day = WEEK_LENGTH;
  state.today = createDayStats(WEEK_LENGTH, 4);
  state.today.revenue = 2_000_000;
  state.today.customersServed = 50;
  state.rating = 4.4;
  state.phase = 'report';
  state.money = 50_000_000;
  scoreLastDay(state);
  return state;
}

/** Week `index` scored on its last day, after week 1, so the compare table shows. */
function laterWeek(index: number): GameState {
  const state = week1();
  const archive = state.week!.archive;
  state.history.push(state.today);
  const start = (index - 1) * 7 + 1;
  state.week = { length: 7, index, startedDay: start, plan: rollWeekPlan(state.seed, index), goal: weekGoal('hard', index), archive };
  for (let d = start; d < start + 6; d++) {
    const stats = createDayStats(d, 4);
    stats.revenue = 4_000_000;
    stats.customersServed = 60;
    state.history.push(stats);
  }
  state.day = start + 6;
  state.today = createDayStats(state.day, 4);
  state.today.revenue = 3_000_000;
  state.today.customersServed = 60;
  scoreLastDay(state);
  return state;
}

beforeEach(() => setLocale('en'));
afterEach(() => {
  setLocale('vi');
  document.body.replaceChildren();
});

describe('#134 report area in English: the Daily Report', () => {
  it('the overlay: title, tabs, summary, footer, save line and consent strip', () => {
    const s = reportDay();
    const view = createDailyReport({ dispatch: () => true, consent: { ask: () => true, choose() {} } });
    document.body.append(view.el);
    view.update({ ...s, day: 1, lastReport: { ...s.lastReport!, day: 1 } }, true);
    const failed: SaveStatus = { day: 1, ok: false };
    view.setSaveStatus(failed);
    expect(view.el.querySelector('[data-consent]')).not.toBeNull();
    expectEnglish(areaText(view.el, foreignTexts(s)));
    view.setSaveStatus({ day: 1, ok: true, savedAt: Date.UTC(2026, 11, 9, 9, 30) });
    for (const tab of ['insights', 'reviews', 'summary'] as const) view.showTab(tab);
    expectEnglish(areaText(view.el, foreignTexts(s)));
    expect(view.el.querySelector('[data-action="next-day"]')!.textContent).toBe('Next day');
  });

  it('the summary with debt, week strip, challenge and milestones, before and after the week ends', () => {
    const s = reportDay();
    const stats: SummaryStats = {
      deltas: [
        { id: 'profit', value: 0, vsYesterday: 120_000, vsWeekAvg: -50_000 },
        { id: 'revenue', value: 0, vsYesterday: -1, vsWeekAvg: 0 },
        { id: 'customersServed', value: 0, vsYesterday: 4, vsWeekAvg: null },
        { id: 'stars', value: 0, vsYesterday: 0.3, vsWeekAvg: -0.2 },
      ] as SummaryStats['deltas'],
      week: { index: 2, days: 4, totals: { revenue: 4_000_000 }, goal: { revenue: 10_000_000 }, revenueProgress: 0.4 } as SummaryStats['week'],
      debt: { money: -2_000_000, limit: 3_000_000, daysLeft: 2, hints: [] },
      challenge: { name: 'Busy week', description: '', value: 150, target: 400, done: false, failed: false, tickets: 7, style: null, best: null },
      milestones: [{ name: regularName('co_lan'), milestone: 1, tickets: 1 }],
      tomorrow: { unlocks: { menu: ['mocha'], upgrades: ['paintings', 'lights'], tools: ['dishwasher'] }, plan: { day: 4, weather: 'hot', event: 'supplier_hike' } },
    };
    for (const ended of [false, true]) {
      const root = document.createElement('div');
      root.append(...renderSummary(s.lastReport!, ended, stats));
      expectEnglish(areaText(root, foreignTexts(s)));
    }
    const root = document.createElement('div');
    root.append(...renderSummary(s.lastReport!, false, stats));
    expect(root.querySelector('[data-block="milestones"]')!.textContent).toContain('Lan milestone 1');
    expect(root.querySelector('[data-block="top"]')!.textContent).toContain('Latte 40 cups');
  });

  it('a report from an old save, a quiet day and an empty event', () => {
    const s = reportDay();
    const old = { ...s.lastReport!, missions: undefined, xpGained: undefined, moneyStart: undefined, levelUp: undefined, insights: undefined, customersArrived: 0, topSellers: [], outOfStock: [], suggestions: [] } as unknown as DailyReport;
    const root = document.createElement('div');
    root.append(...renderSummary(old), ...renderInsights(old, null));
    expectEnglish(areaText(root, foreignTexts(s)));
    expect(eventResultText({ id: 'influencer', money: 0, stars: -0.3 })).toBe('−0.3★');
    expect(eventResultText({ id: 'health_inspection', money: 0, stars: 0, tickets: 1 })).toBe('+1 Stamp');
    expect(eventResultText({ id: 'power_cut', money: 0, stars: 0 })).toBe('no change');
  });

  it('the Insights tab: KPI cards, the hour chart, the margin table and the advice with its links', () => {
    const s = reportDay();
    const root = document.createElement('div');
    root.append(...renderInsights(s.lastReport!, () => {}));
    expect(root.querySelectorAll('[data-goto]').length).toBeGreaterThan(0);
    expectEnglish(areaText(root, foreignTexts(s)));
    const noHours = { ...s.lastReport!, insights: { ...s.lastReport!.insights!, arrivalsByHour: undefined, itemProfits: [] } } as DailyReport;
    const empty = document.createElement('div');
    empty.append(...renderInsights(noHours, null));
    expectEnglish(areaText(empty, foreignTexts(s)));
  });

  it('the reviews tab and panel, empty and full', () => {
    const s = reportDay();
    const root = document.createElement('div');
    fillReviews(root, s.reviews);
    expect(root.querySelectorAll('.rpt-review').length).toBe(3);
    expectEnglish(areaText(root, foreignTexts(s)));
    fillReviews(root, []);
    expectEnglish(areaText(root, foreignTexts(s)));
    expect(starsEl(3.5, false, 'End of week: ').getAttribute('aria-label')).toBe('End of week: 3.5 out of 5 stars');
  });
});

describe('#134 report area in English: the week end and the share card', () => {
  function open(state: GameState): HTMLElement {
    const screen = createWeekEnd({ getState: () => state, onNextWeek() {}, onReplay() {}, onMenu() {}, onRetrySave: () => ({ day: state.day, ok: false }) });
    document.body.append(screen.el);
    screen.el.hidden = false;
    screen.onShow!();
    screen.setSaveStatus({ day: state.day, ok: false });
    return screen.el;
  }

  it.each([
    ['week 1 below 3 cups', () => week1()],
    ['week 2 with the compare table', () => laterWeek(2)],
    ['week 6 with a challenge next', () => laterWeek(6)],
  ])('%s', (_, make) => {
    const state = make();
    const el = open(state);
    expectEnglish(areaText(el, foreignTexts(state)));
    // The armed "New game" label too, naming the game it drops (UX-609).
    (el.querySelector('[data-action="replay"]') as HTMLElement).click();
    expect(el.querySelector('[data-action="replay"]')!.textContent).toBe(`Click again to drop ${state.shopName}`);
  });

  it('a sandbox week', () => {
    const state = laterWeek(2);
    state.mode = 'sandbox';
    expectEnglish(areaText(open(state), foreignTexts(state)));
  });

  it('the share card data and every word the card draws', () => {
    const state = laterWeek(2);
    const data = weekCardData(state, 'https://example.test/cafe/')!;
    const words = [cardText(data), data.difficulty, data.level, data.dayRange ?? '', data.reward ?? '', data.shareText, data.fileName, ...data.goals.map((g) => g.label), ...data.days.map((d) => d.short)];
    expectEnglish(strip(words.join('\n'), [SHOP, 'Qu-n-Th-Nghi-m', 'quan-thu-nghiem']));
    expect(data.fileName).toMatch(/^week-2-/);
    expect(data.dayRange).toBe('Days 8–14');
  });

  it('the rule texts and hints', () => {
    const state = week1();
    expectEnglish(strip([cupRuleText(state), weekProfitRule('hard'), ...weekOneHints(state, 3)].join('\n'), foreignTexts(state)));
    expect(cupRuleText(state)).toMatch(/^\d+\+ points earn 2 cups: reward [\d,]+ ₫; \d+\+ points earn 3 cups: reward [\d,]+ ₫\.$/);
  });
});

describe('#134 report area: no Vietnamese left in the code', () => {
  const FILES = [
    ...fs
      .readdirSync('src/ui/report', { recursive: true })
      .map((f) => `src/ui/report/${f}`)
      .filter((f) => f.endsWith('.ts')),
    'src/ui/screens/weekEnd.ts',
    ...fs
      .readdirSync('src/ui/share', { recursive: true })
      .map((f) => `src/ui/share/${f}`)
      .filter((f) => f.endsWith('.ts')),
    'src/ui/core/names.ts',
    'src/sim/report.ts',
    'src/sim/insights.ts',
    'src/sim/messageNames.ts',
  ];

  /** Lines that keep Vietnamese on purpose, each with why. */
  const ALLOWED: Record<string, string> = {
    "src/ui/screens/weekEnd.ts:const verb: MessageKey = /(^|, )Mở /.test(names) ? 'report.wk.opensMore' : 'report.wk.opens';":
      'UX-214: a Vietnamese unlock name that starts with "Mở" takes "có thêm"; the regex never matches an English name',
  };

  /** Code lines (comments removed) holding a Vietnamese letter, as "file:line text". */
  function vietnameseLines(file: string, src: string): string[] {
    const code = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
    return code.split('\n').flatMap((raw) => {
      const line = raw.replace(/(^|[^:'"`])\/\/.*$/, '$1').trim();
      return VIETNAMESE.test(line) ? [`${file}:${line}`] : [];
    });
  }

  it('scans the whole area', () => {
    expect(FILES).toEqual(expect.arrayContaining(['src/ui/report/report.ts', 'src/ui/report/insights.ts', 'src/ui/report/reviews.ts', 'src/ui/share/weekCard.ts']));
  });

  it('every player-facing string of the area comes from the catalogue', () => {
    const found = FILES.flatMap((f) => vietnameseLines(f, fs.readFileSync(f, 'utf8'))).filter((l) => !(l in ALLOWED));
    expect(found).toEqual([]);
  });

  it.each([
    ["h('span', { text: 'Đánh giá' })", 1],
    ['const x = `Ngày ${day}`;', 1],
    ["  label: 'Lãi', // profit", 1],
    ['// Tổng kết', 0],
    ['/* Sang ngày\n mới */', 0],
  ])('finds %s', (src, n) => {
    expect(vietnameseLines('x.ts', src)).toHaveLength(n);
  });
});
