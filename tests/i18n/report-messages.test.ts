import { afterEach, describe, expect, it } from 'vitest';
import { formatMessage } from '../../src/i18n/format';
import { dailyRent } from '../../src/sim/economy';
import { buildInsights } from '../../src/sim/insights';
import { autoRestockSuggestion } from '../../src/sim/inventory';
import { namedText, nameParams } from '../../src/sim/messageNames';
import { buildDailyReport } from '../../src/sim/report';
import { createDayStats, createNewGame, generateCandidates } from '../../src/sim/state';
import type { DayStats, GameState, InsightMetric, MetricId, Suggestion } from '../../src/sim/types';
import { setLocale } from '../../src/ui/core/i18n';
import { localMessage } from '../../src/ui/core/names';
import { adviceText } from '../../src/ui/report/insights';
import { suggestionText } from '../../src/ui/report/report';
import { viName } from '../../src/sim/messageNames';

// #134: the tips of src/sim/report.ts and the advice of src/sim/insights.ts
// carry a catalogue key whose name params hold data ids. Their Vietnamese
// `text` and `advice` read exactly as before (the templates of 120771e are
// copied below), the UI shows them in the player's language, and a tip or
// advice whose ids the tables no longer have, or one saved before #134 with
// no key, shows the Vietnamese stored with it.

const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

afterEach(() => setLocale('vi'));

/** A calm, fully stocked day after closing (as tests/sim/report.test.ts). */
function quietGoodDay(): GameState {
  const s = createNewGame('A', 'normal', 1);
  s.phase = 'report';
  for (const i of s.inventory) i.qty = 100000;
  s.money = 0;
  Object.assign(s.today, { customersArrived: 60, customersServed: 60, customersLost: 0, sold: { latte: 60 } });
  return s;
}

function tips(s: GameState): Suggestion[] {
  return buildDailyReport(s).suggestions;
}

function hire(s: GameState, role: 'barista' | 'cleaner'): void {
  const [member] = generateCandidates({ rngState: s.nextId }, s.nextId++, 1, 1);
  member!.role = role;
  member!.wagePerDay = 150000;
  s.staff.push(member!);
}

describe('#134 report tips: the Vietnamese text is the text of before', () => {
  it('restock, one item and two items', () => {
    const s = quietGoodDay();
    s.today.outOfStock = { latte: 4 };
    expect(tips(s)[0]!.text).toBe(`Nhập thêm nguyên liệu cho: ${[viName('menu', 'latte')].join(', ')}`);
    s.today.outOfStock = { latte: 4, cold_brew: 1 };
    const out = buildDailyReport(s).outOfStock;
    expect(out.length).toBeGreaterThanOrEqual(2);
    expect(tips(s)[0]!.text).toBe(`Nhập thêm nguyên liệu cho: ${out.map((id) => viName('menu', id)).join(', ')}`);
    expect(tips(s)[0]!.message).toEqual({ key: 'report.tip.restockItems', params: { items: out.join(',') } });
  });

  it('restock from the stock left, by ingredient', () => {
    const s = quietGoodDay();
    s.inventory.find((i) => i.id === 'milk')!.qty = 0;
    s.inventory.find((i) => i.id === 'ice')!.qty = 0;
    // No sell-out today: the tip names the ingredients the auto-restock wants.
    s.today.outOfStock = {};
    const want = autoRestockSuggestion(s).items.map((i) => i.id);
    const tip = tips(s).find((x) => x.kind === 'restock')!;
    const report = buildDailyReport(s);
    const names = report.outOfStock.length > 0 ? report.outOfStock.map((id) => viName('menu', id)) : want.map((id) => viName('ingredient', id));
    expect(tip.text).toBe(`Nhập thêm nguyên liệu cho: ${names.join(', ')}`);
  });

  it('hire a barista, a server, a cleaner; marketing', () => {
    const s = quietGoodDay();
    Object.assign(s.today, { customersServed: 1490, customersArrived: 1500, customersLost: 1010, sold: { latte: 50 } });
    s.today.customersArrived = 2500;
    expect(tips(s).map((x) => x.text)).toContain(`${1010} khách bỏ về vì chờ lâu: tuyển Pha chế để pha nhanh hơn`);
    hire(s, 'barista');
    expect(tips(s).map((x) => x.text)).toContain(`${1010} khách bỏ về vì chờ lâu: tuyển thêm phục vụ`);
    const c = quietGoodDay();
    c.today.dirtyTableHits = 3;
    expect(tips(c)[0]!.text).toBe(`${3} khách không có bàn sạch để ngồi: tuyển nhân viên dọn dẹp`);
    const m = quietGoodDay();
    Object.assign(m.today, { customersArrived: 12, customersServed: 12, sold: { latte: 12 } });
    expect(tips(m)[0]!.text).toBe('Quán vắng khách: chạy marketing để kéo thêm khách');
  });

  it('the cheapest upgrade, and more tables while seats are full', () => {
    const s = quietGoodDay();
    s.money = 300000 + dailyRent(s);
    expect(tips(s)[0]!.text).toBe(`Đủ tiền nâng cấp: ${viName('upgrade', 'plants')}`);
    expect(tips(s)[0]!.message).toEqual({ key: 'report.tip.upgradeAfford', params: { upgrade: 'plants' } });
    s.today.seatMinutesUsed = 100_000;
    s.money = 100_000_000;
    expect(tips(s).find((x) => x.kind === 'upgrade')!.text).toBe(`Ghế hay kín chỗ: nâng cấp ${viName('upgrade', 'tables')}`);
  });
});

describe('#134 report tips in English', () => {
  it('names the items, ingredients and upgrades in English', () => {
    const s = quietGoodDay();
    s.today.outOfStock = { latte: 4, cold_brew: 1 };
    const restock = tips(s)[0]!;
    s.money = 300000 + dailyRent(s);
    s.today.outOfStock = {};
    const upgrade = tips(s).find((x) => x.kind === 'upgrade')!;
    setLocale('en');
    expect(suggestionText(restock)).toMatch(/^Restock ingredients for: Latte, Cold brew/);
    expect(suggestionText(upgrade)).toBe('You can afford an upgrade: Plants');
    expect(localMessage({ key: 'report.tip.restockIngredients', params: { ingredients: 'milk,ice' } })).toBe('Restock: Fresh milk, Ice');
    expect(localMessage({ key: 'report.tip.hireCleaner', params: { n: 1 } })).toBe('1 customer found no clean table: hire a cleaner');
  });

  it('every tip kind reads with no Vietnamese', () => {
    setLocale('en');
    const keys = ['restockItems', 'restockIngredients', 'hireBarista', 'hireServer', 'hireCleaner', 'marketing', 'upgradeSeats', 'upgradeAfford'] as const;
    const params = { items: 'latte,mocha', ingredients: 'milk', n: 3, upgrade: 'tables' };
    for (const k of keys) {
      const text = localMessage({ key: `report.tip.${k}`, params })!;
      expect(text, k).not.toMatch(VIETNAMESE);
      expect(text, k).not.toMatch(/[{}]|report\./);
    }
  });
});

describe('#134 report tips: old saves and ids gone from the tables', () => {
  it('a tip saved before #134 (no key) shows its text in vi; en reads it from its kind (UX-605)', () => {
    const old: Suggestion = { kind: 'marketing', text: 'Quán vắng khách: chạy marketing để kéo thêm khách' };
    expect(suggestionText(old)).toBe(old.text);
    setLocale('en');
    expect(suggestionText(old)).toBe('Quiet day: run marketing to draw more customers');
  });

  it('every tip kind has an English line without names, for tips saved with text alone (UX-605)', () => {
    setLocale('en');
    const kinds = ['restock', 'hire_barista', 'hire_server', 'hire_cleaner', 'marketing', 'upgrade'] as const;
    for (const kind of kinds) {
      const text = suggestionText({ kind, text: 'Chữ tiếng Việt' });
      expect(text, kind).not.toMatch(VIETNAMESE);
      expect(text, kind).not.toMatch(/[{}]|report\./);
    }
  });

  it('a tip whose id the tables no longer have keeps its stored text in vi; en reads it from its kind', () => {
    const gone: Suggestion = { kind: 'restock', text: 'Nhập thêm nguyên liệu cho: Matcha latte', message: { key: 'report.tip.restockItems', params: { items: 'latte,matcha_latte' } } };
    expect(suggestionText(gone)).toBe(gone.text);
    setLocale('en');
    expect(suggestionText(gone)).toBe('Restock the ingredients that are running low');
    expect(namedText(gone.message!)).toBe('Nhập thêm nguyên liệu cho: {items}'.replace('{items}', 'latte,matcha_latte'));
  });

  it('a stored key the catalogue no longer has: vi keeps the stored text, en reads the kind', () => {
    const gone = { kind: 'marketing', text: 'Quán vắng', message: { key: 'report.tip.removed', params: {} } } as unknown as Suggestion;
    expect(suggestionText(gone)).toBe('Quán vắng');
    setLocale('en');
    expect(suggestionText(gone)).toBe('Quiet day: run marketing to draw more customers');
  });

  it('nameParams keeps non-id params, splits lists and refuses unknown ids', () => {
    const vi = (table: string, id: string) => (id === 'x' ? undefined : `${table}:${id}`);
    expect(nameParams({ items: 'a,b', n: 3, upgrade: 'u' }, vi)).toEqual({ items: 'menu:a, menu:b', n: 3, upgrade: 'upgrade:u' });
    expect(nameParams({ item: 'x' }, vi)).toBeNull();
    expect(nameParams(undefined, vi)).toEqual({});
  });
});

describe('#134 insight advice', () => {
  const stressed = (over: Partial<DayStats> = {}): DayStats => ({
    ...createDayStats(1, 3),
    revenue: 1_000_000,
    ingredientCost: 450_000,
    ingredientsUsed: 450_000,
    wages: 450_000,
    customersArrived: 100,
    customersServed: 70,
    customersLost: 30,
    seatMinutesUsed: 4_600,
    waitMinutesSum: 2_000,
    waitCount: 100,
    wasteCost: 90_000,
    ...over,
  });
  const metric = (s: GameState, stats: DayStats, id: MetricId): InsightMetric => buildInsights(s, stats).metrics.find((m) => m.id === id)!;

  it('reads as before in Vietnamese', () => {
    const s = createNewGame('A', 'normal', 1);
    const stats = stressed();
    const food = metric(s, stats, 'food_cost');
    const worst = buildInsights(s, stats).itemMargins.reduce((w, m) => (m.marginPct < w.marginPct ? m : w));
    expect(food.advice).toBe(`Chi phí nguyên liệu cao: tăng giá hoặc tắt ${viName('menu', worst.id)} (biên ${Math.round(worst.marginPct)}%).`);
    expect(food.adviceMessage).toEqual({ key: 'report.advice.foodCostItem', params: { item: worst.id, margin: Math.round(worst.marginPct) } });
    expect(metric(s, stats, 'labor_cost').advice).toBe('Chi phí lương cao so với doanh thu: cân đối số nhân viên theo lượng khách.');
    expect(metric(s, stats, 'prime_cost').advice).toBe('Prime cost cao: siết cả chi phí nguyên liệu lẫn nhân công.');
    expect(metric(s, stats, 'seat_fill').advice).toBe('Ghế gần kín trong giờ mở cửa: thêm bàn để nhận thêm khách.');
    expect(metric(s, stats, 'avg_wait').advice).toBe('Khách chờ lâu: tuyển Pha chế để pha nhanh hơn.');
    expect(metric(s, stats, 'waste').advice).toBe('Nhiều đồ đã pha bị bỏ: phục vụ nhanh hơn để khách không bỏ về sau khi gọi.');
    expect(metric(s, stats, 'abandon_rate').advice).toBe('Nhiều khách bỏ về: tuyển thêm nhân viên hoặc nhập đủ nguyên liệu để phục vụ kịp.');
    hire(s, 'barista');
    expect(metric(s, stats, 'avg_wait').advice).toBe('Khách chờ lâu: tuyển thêm phục vụ hoặc nâng máy espresso 2 group.');
    // A margin below zero keeps its minus sign as String() wrote it.
    expect(formatMessage('vi', 'report.advice.foodCostItem', { item: 'Latte', margin: -12 })).toBe(`Chi phí nguyên liệu cao: tăng giá hoặc tắt Latte (biên ${-12}%).`);
  });

  it('reads in English', () => {
    const s = createNewGame('A', 'normal', 1);
    const metrics = buildInsights(s, stressed()).metrics.filter((m) => m.advice !== '');
    expect(metrics.length).toBeGreaterThanOrEqual(7);
    setLocale('en');
    for (const m of metrics) {
      expect(adviceText(m), m.id).not.toMatch(VIETNAMESE);
      expect(adviceText(m), m.id).not.toMatch(/[{}]|report\./);
    }
    expect(adviceText(metrics.find((m) => m.id === 'food_cost')!)).toMatch(/^High ingredient cost: raise the price of Lemon tea or turn it off \(margin -?\d+%\)\.$/);
  });

  it('a good or info metric has no advice and no key', () => {
    const s = createNewGame('A', 'normal', 1);
    const calm = stressed({ ingredientCost: 100_000, ingredientsUsed: 100_000, wages: 100_000, customersServed: 100, customersLost: 0, seatMinutesUsed: 100, waitMinutesSum: 100, wasteCost: 0 });
    for (const m of buildInsights(s, calm).metrics.filter((x) => x.status !== 'watch' && x.status !== 'bad')) {
      expect(m.advice, m.id).toBe('');
      expect(m.adviceMessage, m.id).toBeUndefined();
    }
  });

  it('advice saved before #134 keeps its text in vi; en reads it from the metric (UX-605)', () => {
    const old: InsightMetric = { id: 'waste', value: 1, status: 'bad', advice: 'Nhiều đồ đã pha bị bỏ' };
    expect(adviceText(old)).toBe('Nhiều đồ đã pha bị bỏ');
    setLocale('en');
    expect(adviceText(old)).toBe('Many drinks went to waste: serve faster so customers do not leave after ordering.');
    for (const id of ['food_cost', 'labor_cost', 'prime_cost', 'seat_fill', 'avg_wait', 'waste', 'abandon_rate'] as const) {
      const text = adviceText({ id, value: 1, status: 'bad', advice: 'Chữ tiếng Việt' });
      expect(text, id).not.toMatch(VIETNAMESE);
      expect(text, id).not.toMatch(/[{}]|report\./);
    }
    // No advice stays no advice.
    expect(adviceText({ id: 'waste', value: 1, status: 'good', advice: '' })).toBe('');
  });
});
