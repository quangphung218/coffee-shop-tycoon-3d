// @vitest-environment jsdom
// #213: the "Ngày mai" card names what opens the next morning and its weather
// and event, above the restock advice.
import { afterEach, describe, expect, it } from 'vitest';
import { DAY_EVENTS } from '../../src/sim/data/week';
import { createNewGame } from '../../src/sim/state';
import type { DayEventId, DayPlan, GameState } from '../../src/sim/types';
import { scoreWeek } from '../../src/sim/week';
import { setLocale } from '../../src/ui/core/i18n';
import { createDailyReport } from '../../src/ui/report';
import { dayPlanText } from '../../src/ui/report/report';
import { playDay } from '../integration/helpers';

/** The evening of week-1 day `day`, with tomorrow's plan set to `plan`. */
function evening(day: number, plan: Omit<DayPlan, 'day'> = { weather: 'hot', event: 'supplier_hike' }): GameState {
  const s = createNewGame('Quán Thử', 'normal', 42);
  playDay(s, { play: false });
  s.day = s.today.day = s.lastReport!.day = day;
  s.lastReport!.suggestions = [{ kind: 'restock', text: 'Nhập thêm nguyên liệu cho: Trà chanh' }];
  const next = s.week!.plan.findIndex((p) => p.day === day + 1);
  if (next >= 0) s.week!.plan[next] = { day: day + 1, ...plan };
  return s;
}

function card(state: GameState): HTMLElement {
  const view = createDailyReport({ dispatch: () => true, onOpenPanel: () => {} });
  document.body.replaceChildren(view.el);
  view.update(state, true);
  return view.el.querySelector<HTMLElement>('[data-block="tomorrow"]')!;
}

const names = (el: HTMLElement): string[] => [...el.querySelectorAll('[data-block="tomorrow-unlocks"] .rpt-unlock')].map((c) => c.textContent ?? '');
const planLine = (el: HTMLElement): string | undefined => el.querySelector('[data-block="tomorrow-plan"]')?.textContent ?? undefined;

afterEach(() => {
  setLocale('vi');
  document.body.replaceChildren();
});

describe('#213 the "Ngày mai" card', () => {
  it('day 1: the three unlocks with their icons, the plan, then the restock advice and its button', () => {
    const el = card(evening(1));
    expect(el.querySelector('[data-block="tomorrow-unlocks"] b')!.textContent).toBe('Mở khoá');
    expect(names(el)).toEqual(['Cappuccino', 'Máy xay hạt', 'Máy làm đá']);
    expect(el.querySelectorAll('.rpt-unlock .ic')).toHaveLength(3);
    expect(planLine(el)).toBe('Trời nóng, giá nhập +25%');
    const blocks = [...el.querySelectorAll<HTMLElement>('[data-block]')].map((b) => b.dataset.block);
    expect(blocks).toEqual(['tomorrow-unlocks', 'tomorrow-plan', 'tips']);
    expect(el.querySelector('[data-action="tip-panel"]')!.textContent).toBe('Sang ngày 2 và mở Kho');
  });

  it('days 2 to 6 follow the calendar', () => {
    expect(names(card(evening(2)))).toEqual(['Nước cam', 'Tủ bánh']);
    expect(names(card(evening(3)))).toEqual(['Mocha', 'Máy rửa ly', 'Tranh treo tường', 'Đèn trang trí']);
    expect(names(card(evening(4)))).toEqual(['Cà phê đá xay', 'Máy xay sinh tố', 'Khu ngồi ngoài trời']);
    expect(names(card(evening(5)))).toEqual(['Bánh ngọt', 'Quầy bar cửa sổ']);
    expect(names(card(evening(6)))).toEqual(['Mở rộng diện tích']);
  });

  it('a day that opens nothing new has no "Mở khoá" line, only the weather and event', () => {
    const s = evening(2, { weather: 'rainy', event: 'none' });
    s.shopLevel = 3;
    const el = card(s);
    expect(el.querySelector('[data-block="tomorrow-unlocks"]')).toBeNull();
    expect(planLine(el)).toBe('Trời mưa');
  });

  it('after the last week day it names the day, under "Gợi ý cho tuần sau"', () => {
    const s = evening(7);
    s.week!.result = scoreWeek(s)!;
    const el = card(s);
    expect(el.textContent).toContain('Gợi ý cho tuần sau');
    expect(names(el)).toEqual([]);
    expect(planLine(el)).toMatch(/^Ngày 8: Trời /);
  });

  it('a save without a week keeps the card as it was', () => {
    const s = evening(1);
    delete s.week;
    const el = card(s);
    expect([...el.querySelectorAll<HTMLElement>('[data-block]')].map((b) => b.dataset.block)).toEqual(['tips']);
  });

  it('reads in English', () => {
    setLocale('en');
    const el = card(evening(1));
    expect(el.querySelector('[data-block="tomorrow-unlocks"] b')!.textContent).toBe('Unlocks');
    expect(names(el)).toEqual(['Cappuccino', 'Coffee grinder', 'Ice maker']);
    expect(planLine(el)).toBe('Hot weather, stock prices +25%');
  });
});

describe('dayPlanText', () => {
  it('says every event in both languages, with the percent of DAY_EVENTS', () => {
    const events = Object.keys(DAY_EVENTS) as DayEventId[];
    for (const locale of ['vi', 'en'] as const) {
      setLocale(locale);
      const texts = events.map((event) => dayPlanText({ weather: 'sunny', event }));
      expect(new Set(texts).size).toBe(events.length);
      for (const text of texts) expect(text).not.toMatch(/[{}]|report\./);
    }
    setLocale('vi');
    expect(dayPlanText({ weather: 'sunny', event: 'fair' })).toBe('Trời nắng, có hội chợ, lượt ghé tới +40%');
  });
});
