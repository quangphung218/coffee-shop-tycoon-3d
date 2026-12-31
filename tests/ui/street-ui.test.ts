// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { loadGame, saveGame } from '../../src/save/save';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { createMemoryStorage } from '../../src/save/storage';
import { bestSellWay, dispatch as simDispatch, nextWeekStories, sellWayOptions, step, type SellWayOption } from '../../src/sim';
import { SELL_WAYS, STREET_REASONS } from '../../src/sim/data/street';
import type { Command, GameState, StaffRole, StreetResult, StreetStoryId } from '../../src/sim/types';
import { highPriceDaysLeft } from '../../src/sim/policies';
import { nextWeekGoal } from '../../src/sim/week';
import { setLocale } from '../../src/ui/core/i18n';
import { reasonText } from '../../src/ui/core/streetText';
import { highEndedNow, highEndsNextWeekLines, menuBadge, staffBadge } from '../../src/ui/highExpiry';
import type { PanelContext, PanelHandle, PanelRender } from '../../src/ui/hud/panels';
import { renderInventoryPanel } from '../../src/ui/panels/inventory';
import { renderMenuPanel } from '../../src/ui/panels/menu';
import { renderStaffPanel } from '../../src/ui/panels/staff';
import { WAY_COINS, WAY_COLUMNS, WAY_DOOR_COLUMN, wayLabel, wayRows, type WayRow } from '../../src/ui/panels/street';
import { dayTasks, eventDecisionView, renderTasksPanel } from '../../src/ui/panels/tasks';
import { createShell, type Shell } from '../../src/ui/screens/shell';
import { formatMoney } from '../../src/ui/core/format';
import { sizeGoalHighLeftText, sizeGoalHint, weekGoalView } from '../../src/ui/weekGoal';
import { drawnWay, readWay } from '../longsim/street';
import { monday, mondayWith } from './street-shops';

// #268: the screens of a week with street stories.

let shell: Shell | null = null;
afterEach(() => {
  shell?.dispose();
  shell = null;
  setLocale('vi');
  document.body.replaceChildren();
});

function mount(state: GameState, render: PanelRender = renderTasksPanel): { body: HTMLElement; sent: Command[]; handle: PanelHandle } {
  const body = document.createElement('div');
  document.body.append(body);
  const sent: Command[] = [];
  const ctx: PanelContext = {
    dispatch: (cmd) => {
      sent.push(cmd);
      return simDispatch(state, cmd);
    },
    getState: () => state,
    close: () => {},
  };
  return { body, sent, handle: (render(body, ctx) ?? {}) as PanelHandle };
}

const q = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T => {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el;
};
const box = (body: HTMLElement): HTMLElement => q(body, '[data-block="street"]');
const ways = (body: HTMLElement): HTMLButtonElement[] => [...body.querySelectorAll<HTMLButtonElement>('[data-way]')];

const PAIRS: StreetStoryId[][] = [['rival'], ['rush'], ['feast'], ['rival', 'rush'], ['feast', 'rival'], ['feast', 'rush']];

describe('the picture of the three ways', () => {
  const option = (way: SellWayOption['way'], guests: number, capacity: number, profitPerGuest: number): SellWayOption => ({ way, guests, capacity, profitPerGuest, served: 0, revenue: 0, profit: 0 });

  it('puts the largest door at column 13 and draws every way on that scale', () => {
    const rows = wayRows([option('soft', 2000, 1000, 50), option('high', 100, 1000, 100), option('hands', 900, 1300, 80)]);
    expect(rows).toEqual([
      { way: 'soft', door: 10, inside: 10, outside: 6, coins: 5 },
      { way: 'high', door: 10, inside: 1, outside: 0, coins: 10 },
      { way: 'hands', door: 13, inside: 9, outside: 0, coins: 8 },
    ]);
    expect([WAY_COLUMNS, WAY_DOOR_COLUMN, WAY_COINS]).toEqual([16, 13, 10]);
  });

  it('measures the coins against the ways that have a guest, from 0 to 10', () => {
    const rows = wayRows([option('soft', 1000, 1000, 50), option('high', 10, 1000, 500), option('hands', 1000, 1300, -5)]);
    expect(rows.map((r) => [r.inside, r.coins])).toEqual([[13 * (1000 / 1300), 10], [0, 0], [10, 0]].map(([a, b]) => [Math.round(a!), b]));
  });

  it('reads out whether the shop is full: heads up to the door, or room left', () => {
    const row = (inside: number, outside: number): string => wayLabel({ way: 'soft', door: 10, inside, outside, coins: 7 }, 'Bán −10%');
    expect(row(9, 0)).toBe('Giá mềm. Bán −10%. 9 nhóm khách vào, quán còn chỗ. 7/10 xu mỗi nhóm khách.');
    expect(row(10, 0)).toBe('Giá mềm. Bán −10%. 10 nhóm khách vào, quán kín. 7/10 xu mỗi nhóm khách.');
    expect(row(10, 3)).toBe('Giá mềm. Bán −10%. 10 nhóm khách vào, quán kín, có khách đứng ngoài. 7/10 xu mỗi nhóm khách.');
  });

  it('draws nothing it cannot measure', () => {
    expect(wayRows([])).toEqual([]);
    expect(wayRows([option('soft', 0, 0, 0)])).toEqual([{ way: 'soft', door: 0, inside: 0, outside: 0, coins: 0 }]);
  });

  it('shows two ways that earn almost the same as blocks of almost the same size, whatever the heads round to', () => {
    // 6.45 and 6.55 heads round to 6 and 7; a stack rounded to whole coins made one block a sixth larger.
    for (const [a, b] of [[645, 655], [349, 351], [851, 849]] as const) {
      const rows = wayRows([option('soft', a, 1300, 50), option('high', b, 1300, (50 * a) / b), option('hands', 1300, 1300, 80)]);
      const [soft, high] = rows.map((r) => r.inside * r.coins);
      expect(rows[0]!.inside).not.toBe(rows[1]!.inside);
      expect(Math.abs(soft! / high! - 1), `${a} and ${b}`).toBeLessThan(0.02);
    }
  });

  it('leads to the way the numbers lead to, or to one that earns within 2% of it', () => {
    for (const stories of PAIRS) {
      for (const roles of [['barista', 'server'], ['barista', 'barista'], ['barista', 'server', 'cleaner', 'barista'], ['barista', 'server', 'cleaner', 'barista', 'server', 'marketer']] as StaffRole[][]) {
        for (const levels of [0, 1, 2, 3]) {
          const s = mondayWith(stories, { roles, levels, rating: 4.7 });
          const options = sellWayOptions(s);
          const money = (way: string) => options.map((o) => (o.way === way ? Math.min(o.guests, o.capacity) * o.profitPerGuest : 0)).reduce((x, y) => x + y);
          expect(money(drawnWay(s)), `${stories.join('+')}, ${roles.length} staff, level ${levels}`).toBeGreaterThanOrEqual(0.98 * money(readWay(s)));
          const rows = wayRows(options);
          const block = (r: WayRow) => r.inside * r.coins;
          const largest = rows.reduce((x, y) => (block(y) > block(x) || (block(y) === block(x) && y.coins > x.coins) ? y : x));
          expect(drawnWay(s)).toBe(largest.way);
        }
      }
    }
  });

  it('the largest gold block is the best way of the model in at least 85% of a fixed set of shops', () => {
    const teams: StaffRole[][] = [['barista', 'server'], ['barista', 'server', 'cleaner'], ['barista', 'server', 'cleaner', 'barista'], ['barista', 'barista'], ['barista', 'server', 'cleaner', 'barista', 'server', 'marketer']];
    const read = (rows: WayRow[]) => [...rows].sort((a, b) => b.inside * b.coins - a.inside * a.coins || b.coins - a.coins)[0]!.way;
    let total = 0;
    let found = 0;
    for (const stories of PAIRS) {
      let of = 0;
      let ok = 0;
      for (const roles of teams) {
        for (const levels of [0, 1, 2, 3]) {
          for (const rating of [3.8, 4.4, 5]) {
            const s = mondayWith(stories, { roles, levels, rating });
            of++;
            if (read(wayRows(sellWayOptions(s))) === bestSellWay(s)) ok++;
          }
        }
      }
      // Each story set too: a pooled share can hide one that cannot be read.
      expect(ok / of, stories.join('+')).toBeGreaterThanOrEqual(0.75);
      total += of;
      found += ok;
    }
    expect(found / total).toBeGreaterThanOrEqual(0.85);
  });
});

describe('Monday on Việc', () => {
  it('shows each story once and three buttons read out in words, none marked', () => {
    const { body } = mount(mondayWith(['rival', 'rush']));
    expect(box(body).hidden).toBe(false);
    expect([...body.querySelectorAll('[data-story]')].map((e) => e.textContent)).toEqual(['Quán đối diện giảm giá', 'Phố có hội, rất đông khách']);
    expect(ways(body).map((b) => b.dataset.way)).toEqual([...SELL_WAYS]);
    expect(ways(body).map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false']);
    expect(ways(body)[0]!.getAttribute('aria-label')).toMatch(/^Giá mềm\. Bán −10%\. \d+ nhóm khách vào, quán kín, có khách đứng ngoài\. \d+(,\d)?\/10 xu mỗi nhóm khách\.$/);
    expect(ways(body)[1]!.getAttribute('aria-label')).toBe('Giá cao. Bán +15%. Gần như không có khách vào.');
    expect(ways(body)[2]!.getAttribute('aria-label')).toMatch(/^Thêm người phụ\. Lương \+50%\. /);
    expect(new Set(ways(body).map((b) => b.className)).size).toBe(1);
    expect(q(body, '.street-ads').textContent).toBe('Khi có quảng cáo');
  });

  it('draws the heads and coins of the model, and High at +50% with feast and rush, +60% with feast', () => {
    const s = mondayWith(['feast', 'rush']);
    const { body } = mount(s);
    const rows = wayRows(sellWayOptions(s));
    for (const [i, btn] of ways(body).entries()) {
      expect(btn.querySelectorAll('.way-head:not(.is-out)')).toHaveLength(rows[i]!.inside);
      expect(btn.querySelectorAll('.way-head.is-out')).toHaveLength(rows[i]!.outside);
      expect(q(btn, '.way-pic').style.getPropertyValue('--coins')).toBe(String(rows[i]!.coins));
    }
    expect(q(ways(body)[1]!, '.way-effect').textContent).toBe('Bán +50%');
    for (const stories of [['feast'], ['feast', 'rival']] as const) expect(q(ways(mount(mondayWith([...stories])).body)[1]!, '.way-effect').textContent).toBe('Bán +60%');
  });

  it('says why High adds less with feast and rush, while the way can be picked, and in no other week', () => {
    const line = (stories: StreetStoryId[]) => mount(mondayWith(stories)).body.querySelector('[data-line="high-less"]')?.textContent;
    const why = 'Hội có nhiều hàng quán, nên Giá cao tuần này chỉ +50% (tuần lĩnh thưởng khác: +60%).';
    expect(line(['feast', 'rush'])).toBe(why);
    expect(line(['rush', 'feast'])).toBe(why);
    for (const stories of [['feast'], ['rush'], ['rival'], ['feast', 'rival'], ['rival', 'rush']] as StreetStoryId[][]) expect(line(stories)).toBeUndefined();
  });

  it('says that the picture counts the weather of the week, then that the goal does, and nothing of a goal in Chơi tự do', () => {
    const picture = 'Số khách và lãi đã tính thời tiết, hội chợ và giá nhập của tuần này.';
    const goal = 'Mục tiêu đã tính thời tiết, hội chợ và giá nhập của tuần này. Mục tiêu chỉ đổi theo cỡ quán và số sao.';
    const times = (state: GameState) => {
      const text = mount(state).body.textContent!;
      return [picture, goal].map((line) => text.split(line).length - 1);
    };
    const s = mondayWith(['rival']);
    expect(times(s)).toEqual([1, 0]);
    simDispatch(s, { type: 'set_sell_way', way: 'soft' });
    expect(times(s)).toEqual([0, 1]);
    expect(times(monday(3, { on: false }))).toEqual([0, 0]);
    const free = mondayWith(['rival']);
    free.mode = 'sandbox';
    expect(times(free)).toEqual([1, 0]);
  });

  it('the goal block has no such line once the week is scored', () => {
    const s = mondayWith(['rival']);
    simDispatch(s, { type: 'set_sell_way', way: 'soft' });
    expect(weekGoalView(s)!.moves).toBe(true);
    s.week!.result = { revenue: 0, revenueTarget: 1, stars: 4, starsTarget: 4, score: 0, cups: 0, days: [] };
    expect(weekGoalView(s)!.moves).toBeUndefined();
  });

  it('closes to the stories and the way, moves the focus to Đổi, and can change on day 1', () => {
    const s = mondayWith(['rush']);
    const { body, sent, handle } = mount(s);
    ways(body)[2]!.click();
    expect(sent).toEqual([{ type: 'set_sell_way', way: 'hands' }]);
    expect(ways(body)).toHaveLength(0);
    expect(q(body, '[data-chosen]').textContent).toBe('Thêm người phụ');
    const change = q(body, '[data-action="change-way"]');
    expect(document.activeElement).toBe(change);
    handle.update!(s);
    expect(document.activeElement?.getAttribute('data-action')).toBe('change-way');
    q(body, '[data-action="change-way"]').click();
    expect(ways(body).map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
    expect(document.activeElement?.getAttribute('data-way')).toBe('hands');
    handle.update!(s);
    expect(document.activeElement?.getAttribute('data-way')).toBe('hands');
    // The same way again closes the box too.
    ways(body)[2]!.click();
    expect(ways(body)).toHaveLength(0);
    q(body, '[data-action="change-way"]').click();
    ways(body)[0]!.click();
    expect(s.week!.street!.way).toBe('soft');
    simDispatch(s, { type: 'start_day' });
    handle.update!(s);
    expect(body.querySelector('[data-action="change-way"]')).toBeNull();
  });

  it('lets a player who picks nothing open the shop, and then says Giá thường', () => {
    const s = mondayWith(['rush']);
    const { body, handle } = mount(s);
    expect(dayTasks(s).some((t) => /way/.test(t.id))).toBe(false);
    expect(simDispatch(s, { type: 'start_day' })).toBe(true);
    handle.update!(s);
    expect(ways(body)).toHaveLength(0);
    expect(q(body, '[data-chosen="usual"]').textContent).toBe('Giá thường');
    for (let i = 0; i < 60; i++) step(s, 1);
    expect(s.phase).not.toBe('preparation');
  });

  it('says at the foot that no way is picked yet, with or without steps left, and never that all is done', () => {
    const s = mondayWith(['rush']);
    const { body, handle } = mount(s);
    const foot = (): string => q(body, '.panel-foot .reason').textContent!;
    expect(foot()).toMatch(/^Chưa chọn cách bán tuần này\. Còn (các )?bước .+\. Vẫn mở cửa được\.$/);
    simDispatch(s, { type: 'apply_restock' });
    for (const id of ['restock', 'staff'] as const) expect(dayTasks(s).find((t) => t.id === id)?.done ?? true, id).toBe(true);
    handle.update!(s);
    expect(foot()).toBe('Chưa chọn cách bán tuần này. Vẫn mở cửa được.');
    simDispatch(s, { type: 'set_sell_way', way: 'soft' });
    // Low prices bring more guests, so the stock is short again.
    simDispatch(s, { type: 'apply_restock' });
    handle.update!(s);
    expect(foot()).toBe('Mọi việc đã xong. Sẵn sàng đón khách!');
    // The next day there is nothing left to pick, so nothing to say.
    const late = mondayWith(['rush']);
    late.day = late.today.day = late.day + 1;
    expect(q(mount(late).body, '.panel-foot .reason').textContent).not.toContain('cách bán');
  });

  it('says why nothing can be picked while a group prepaid, and sends no command', () => {
    const s = mondayWith(['rush']);
    s.today.dayEvent = { ...s.today.dayEvent, groupItem: 'latte' } as NonNullable<GameState['today']['dayEvent']>;
    const { body, sent } = mount(s);
    const why = q(body, '.street-box .reason');
    expect(why.textContent).toContain('mai mới chọn được cách bán');
    for (const b of ways(body)) {
      expect(b.getAttribute('aria-disabled')).toBe('true');
      expect(b.getAttribute('aria-describedby')).toBe(why.id);
      b.click();
    }
    expect(sent).toEqual([]);
    // Picked before the group paid: the price of the day stands, so no Đổi.
    const t = mondayWith(['rush']);
    t.week!.street!.way = 'soft';
    t.today.dayEvent = s.today.dayEvent;
    expect(mount(t).body.querySelector('[data-action="change-way"]')).toBeNull();
  });

  it('keeps the focus on a way when the shop grows', () => {
    const s = mondayWith(['rival']);
    const { body, handle } = mount(s);
    ways(body)[2]!.focus();
    s.staff.push({ ...structuredClone(s.staff[0]!), id: 777, role: 'server' });
    s.staff.push({ ...structuredClone(s.staff[0]!), id: 778, role: 'barista' });
    handle.update!(s);
    expect(document.activeElement?.getAttribute('data-way')).toBe('hands');
    expect(document.activeElement?.isConnected).toBe(true);
  });
});

describe('the general price and wage in a week with stories', () => {
  it('give way to the way to sell on Menu and Nhân viên', () => {
    for (const [render, policy] of [[renderMenuPanel, 'price'], [renderStaffPanel, 'wage']] as const) {
      const s = mondayWith(['feast']);
      s.week!.street!.way = 'high';
      const { body, sent } = mount(s, render);
      expect(q(body, `[data-policy="${policy}"]`).hidden).toBe(true);
      const row = q(body, '[data-block="sell-way"]');
      expect(row.hidden).toBe(false);
      expect(row.textContent).toContain('Giá cao: Bán +60%');
      expect(q(row, '[data-goto="tasks"]').hidden).toBe(false);
      expect(sent).toEqual([]);
      // Once the doors open the way stands for the week: nothing to change on Việc.
      simDispatch(s, { type: 'start_day' });
      expect(q(mount(s, render).body, '[data-block="sell-way"] [data-goto="tasks"]').hidden).toBe(true);
    }
    expect(mount(mondayWith(['feast']), renderMenuPanel).body.querySelector('[data-hint="item-price"]')!.textContent).not.toContain('Mức giá');
  });

  it('leaves no High to set again: no task, badge, week-end line or goal hint', () => {
    const s = mondayWith(['rival']);
    s.highPriceEndedDay = s.highWageEndedDay = s.day;
    expect(highEndedNow(s, 'price') || highEndedNow(s, 'wage')).toBe(false);
    expect([menuBadge(s), staffBadge(s)]).toEqual([0, 0]);
    expect(dayTasks(s).map((t) => t.id)).not.toContain('price-ended');
    // Nor on what would be High's last day.
    const last = mondayWith(['rival']);
    last.policies = { ...last.policies!, price: 'high' };
    last.highPriceSinceDay = last.day - 6;
    expect(highPriceDaysLeft(last)).toBe(1);
    expect(menuBadge(last)).toBe(0);
    expect(weekGoalView(s)!.size).toBeUndefined();
    const before = monday(2);
    before.policies = { ...before.policies!, price: 'high' };
    before.highPriceSinceDay = before.day - 6;
    expect(nextWeekStories(before).length).toBeGreaterThan(0);
    expect(highEndsNextWeekLines(before, 3)).toEqual([]);
    before.streetStories = false;
    expect(highEndsNextWeekLines(before, 3)).toHaveLength(1);
  });

  it('Kho and Việc say the stock is for the guests of the way', () => {
    const s = mondayWith(['rush']);
    s.week!.street!.way = 'soft';
    simDispatch(s, { type: 'apply_restock' });
    expect(dayTasks(s).find((t) => t.id === 'restock')!.detail).toBe('Xong · kho đủ cho lượng khách dự kiến với Giá mềm.');
    const { body } = mount(s, renderInventoryPanel);
    q(body, '[data-action="suggest"]').click();
    expect(body.textContent).toContain('Kho đủ cho lượng khách dự kiến với Giá mềm.');
  });
});

describe('the week before the first stories', () => {
  it('says High lasts to the Sunday at most, and does not ask to set it again', () => {
    for (const [render, policy] of [[renderMenuPanel, 'price'], [renderStaffPanel, 'wage']] as const) {
      const badge = policy === 'price' ? menuBadge : staffBadge;
      for (const [weekday, since, on, off] of [[6, 6, 2, 7], [7, 6, 1, 6], [7, 1, 1, 1]] as const) {
        for (const stories of [true, false]) {
          const s = monday(2, { on: stories });
          const start = s.week!.startedDay;
          s.day = s.today.day = start + weekday - 1;
          s.policies = { ...s.policies!, [policy]: 'high' };
          if (policy === 'price') s.highPriceSinceDay = start + since - 1;
          else s.highWageSinceDay = start + since - 1;
          const { body } = mount(s, render);
          expect(q(body, `[data-hint="${policy}-left"]`).textContent, `${policy} ${weekday} ${since} ${stories}`).toContain(`${stories ? on : off} ngày`);
          expect(badge(s)).toBe(!stories && off === 1 ? 1 : 0);
        }
      }
    }
  });
});

describe('the goal hint in the week before the first stories', () => {
  it('counts the days of High to the Sunday, not past it', () => {
    for (const [stories, days] of [[true, 2], [false, 7]] as const) {
      const s = monday(2, { on: stories });
      s.day = s.today.day = s.week!.startedDay + 5;
      s.policies = { ...s.policies!, price: 'high' };
      s.highPriceSinceDay = s.day;
      s.week!.result = { revenue: 0, revenueTarget: 1, stars: 4, starsTarget: 4, score: 80, cups: 2, days: [] };
      expect(sizeGoalHint(s)).toEqual({ text: sizeGoalHighLeftText(days) });
    }
  });
});

describe('a group booking on Monday', () => {
  const offer = (s: GameState): string => {
    s.week!.plan.find((p) => p.day === 1)!.event = 'group_booking';
    return eventDecisionView(s)!.offer;
  };
  it('says to pick the way first, only while there is one to pick', () => {
    const s = mondayWith(['rush']);
    expect(offer(s)).toMatch(/^Hãy chọn cách bán tuần này trước khi nhận đoàn\. Nhận rồi thì mai mới chọn được\. /);
    setLocale('en');
    expect(offer(s)).toMatch(/^Pick how to sell this week before you accept the group\. Once you accept, you can only pick tomorrow\. /);
    setLocale('vi');
    simDispatch(s, { type: 'set_sell_way', way: 'soft' });
    expect(offer(s)).not.toContain('chọn cách bán');
    expect(offer(monday(5, { on: false }))).not.toContain('chọn cách bán');
  });

  it('drops that line once the group is answered, accepted or declined', () => {
    for (const [accept, status] of [[true, 'accepted'], [false, 'declined']] as const) {
      const s = mondayWith(['rush']);
      simDispatch(s, { type: 'apply_restock' });
      expect(offer(s)).toContain('trước khi nhận đoàn');
      expect(simDispatch(s, { type: 'answer_event', accept })).toBe(true);
      const view = eventDecisionView(s)!;
      expect([view.status, s.week!.street!.way]).toEqual([status, null]);
      expect(view.offer).not.toContain('trước khi nhận đoàn');
      expect(mount(s).body.textContent).not.toContain('trước khi nhận đoàn');
    }
  });
});

describe('a save opened in the middle of a week', () => {
  it('keeps the way that was picked, and an old save of week 3 keeps Mức giá', () => {
    const s = mondayWith(['rival', 'rush']);
    simDispatch(s, { type: 'set_sell_way', way: 'hands' });
    const storage = createMemoryStorage();
    expect(saveGame(s, '1', storage, 0).ok).toBe(true);
    const back = loadGame('1', storage);
    if (!back.ok) throw back.error;
    expect(q(mount(back.value).body, '[data-chosen]').textContent).toBe('Thêm người phụ');
    // Started its week before the stories were on: the block is not there, the switch is.
    const old = monday(3, { on: false });
    old.streetStories = true;
    expect(box(mount(old).body).hidden).toBe(true);
    expect(q(mount(old, renderMenuPanel).body, '[data-policy="price"]').hidden).toBe(false);
  });
});

/** A played Monday, then the week scored that evening with `street` as its result. */
function weekEnd(state: GameState): HTMLElement {
  const root = document.createElement('div');
  document.body.append(root);
  shell = createShell({ root, storage: createMemoryStorage(), settings: { ...DEFAULT_SETTINGS }, seed: () => 99 });
  shell.startGame(state);
  shell.report.el.querySelector<HTMLButtonElement>('.rpt-foot .btn-primary')!.click();
  return q(root, '[data-screen="weekEnd"]');
}

/** The report of day 7 of a week that starts as `s`, the days played by the staff alone. */
function playWeek(s: GameState): GameState {
  for (let d = 0; d < 7; d++) {
    if (d > 0) simDispatch(s, { type: 'next_day' });
    simDispatch(s, { type: 'apply_restock' });
    simDispatch(s, { type: 'start_day' });
    for (let i = 0; i < 3000 && s.phase !== 'report'; i++) step(s, 1);
    s.events = [];
  }
  expect(s.week!.result).toBeDefined();
  return s;
}

const RESULT: StreetResult = { stories: ['rush'], way: 'hands', best: 'hands', reason: 'full_best', capacity: 393, wanted: 1604, served: 370, profitPerGuest: 68_000, stockouts: 12, stockoutShare: 0.06, profitShort: 3_200_000 };
const WEEK = { revenue: 90_000_000, revenueTarget: 95_000_000 };

describe('the week summary', () => {
  it('has one sentence for every reason of the sim, in both languages, with or without a way', () => {
    for (const locale of ['vi', 'en'] as const) {
      setLocale(locale);
      for (const way of ['hands', null] as const) {
        const texts = STREET_REASONS.map((reason) => reasonText({ ...RESULT, reason, way }, WEEK));
        expect(new Set(texts).size).toBe(STREET_REASONS.length);
        for (const text of texts) expect(text).toMatch(/^[^{}]+\.$/);
        if (way === null) for (const text of texts) expect(text).not.toMatch(/Chọn đúng|right way/);
      }
    }
  });

  it('reads the numbers of the result', () => {
    const say = (r: Partial<StreetResult>) => reasonText({ ...RESULT, ...r }, WEEK);
    expect(say({})).toBe('Thêm người phụ hợp với tuần này nên quán đủ 3 cúp.');
    expect(say({ reason: 'wrong_need_hands', way: 'soft' })).toBe('Mỗi ngày khoảng 1.600 người muốn vào, mà quán chỉ làm kịp 390.');
    expect(say({ reason: 'stockout' })).toBe('Chọn đúng cách bán, nhưng quán hết hàng 12 lần.');
    expect(say({ reason: 'profit_short' })).toContain('3.200.000đ lãi');
    // The profit is there and the revenue is not: never "thiếu 0đ lãi".
    expect(say({ reason: 'profit_short', profitShort: 0 })).toContain('5.000.000đ doanh thu');
  });

  it('says "chỉ còn thiếu" only up to a tenth of the target', () => {
    const say = (profitShort: number, week: Parameters<typeof reasonText>[1]) => reasonText({ ...RESULT, reason: 'profit_short', profitShort }, week);
    const near = { ...WEEK, profitTarget: 32_000_000 };
    const far = { ...WEEK, profitTarget: 31_900_000 };
    for (const [locale, only] of [['vi', 'chỉ còn thiếu'], ['en', 'by only']] as const) {
      setLocale(locale);
      expect(say(3_200_000, near)).toContain(only);
      expect(say(3_200_000, far)).not.toContain(only);
      expect(say(0, near)).toContain(only);
      expect(say(0, { ...near, revenue: 85_000_000 })).not.toContain(only);
    }
    setLocale('vi');
    expect(say(3_200_000, far)).toBe('Chọn đúng cách bán, còn thiếu 3.200.000đ lãi so với mục tiêu.');
  });

  it('shows the reason, the two figures and next week’s stories, no upgrade line, and one main button', () => {
    const s = mondayWith(['rival', 'rush'], { roles: ['barista', 'server', 'cleaner'] });
    s.week!.archive = [{ index: 4, startedDay: 22, revenue: 30_000_000, profit: 14_000_000, customersServed: 1000, stars: 4, score: 80, cups: 2, upgradeCharge: 9_000_000 }];
    simDispatch(s, { type: 'set_sell_way', way: 'soft' });
    playWeek(s);
    const r = s.week!.result!;
    const el = weekEnd(s);
    const block = q(el, '[data-block="street"]');
    expect(block.querySelectorAll('[data-story]')).toHaveLength(2);
    expect(q(block, '[data-line="reason"]').textContent).toBe(reasonText(r.street!, r));
    expect(q(block, '[data-stat="guests"] .rpt-strong').textContent).toBe(String(r.street!.served));
    // Last week's profit a guest is before its upgrade charge, as this week's.
    const previous = s.week!.archive!.at(-2);
    if (!previous) throw new Error('last week is missing from the archive');
    expect(q(block, '[data-stat="profit-each"] .rpt-muted').textContent).toBe(formatMoney(Math.round(previous.profit / previous.customersServed / 1000) * 1000));
    // Guests of a day, not of the week.
    expect(q(block, '[data-stat="guests"] .rpt-muted').textContent).toBe(String(Math.round(previous.customersServed / 7)));
    expect([...el.querySelectorAll('[data-block="next-week"] [data-story]')].map((e) => e.getAttribute('data-story'))).toEqual(nextWeekStories(s));
    expect(el.querySelector('[data-block="profit-rule"], [data-line="profit-formula"], [data-next="size"], [data-next="size-hint"]')).toBeNull();
    expect(el.textContent).not.toMatch(/trừ dần|giá Cao/i);
    expect(el.querySelectorAll('.btn-primary')).toHaveLength(1);
    expect(nextWeekGoal(s).street).toBeDefined();
  });
});

describe('the figures against last week', () => {
  it('are red with the arrow when they fell, and plain when they rose', () => {
    const s = playWeek(mondayWith(['rush']));
    const now = s.week!.result!.street!.served;
    expect(now).toBeGreaterThan(5);
    for (const [before, fell] of [[now + 5, true], [now - 5, false], [now, false]] as const) {
      const t = structuredClone(s);
      const last = t.week!.archive!.at(-1)!;
      t.week!.archive = [{ ...last, index: last.index - 1, startedDay: last.startedDay - 7, customersServed: before * 7 }, last];
      const cell = q(weekEnd(t), '[data-stat="guests"] .rpt-strong');
      expect(cell.classList.contains('is-down'), `${before} → ${now}`).toBe(fell);
      expect(cell.querySelector('[data-icon="i-trend-down"]') !== null, `${before} → ${now}`).toBe(fell);
      shell!.dispose();
      shell = null;
      document.body.replaceChildren();
    }
  });

  it('says in English how many were willing to come in, as the table below counts who did', () => {
    setLocale('en');
    expect(reasonText({ ...RESULT, reason: 'wrong_few_guests', wanted: 150, served: 110 }, WEEK)).toContain('only about 150 were willing to come in');
  });
});

describe('with the rule off', () => {
  it('every screen is the one without stories', () => {
    const s = monday(5, { on: false });
    expect(s.week!.street).toBeUndefined();
    const tasks = mount(s).body;
    expect(box(tasks).hidden).toBe(true);
    expect(box(tasks).childElementCount).toBe(0);
    for (const [render, policy] of [[renderMenuPanel, 'price'], [renderStaffPanel, 'wage']] as const) {
      const { body } = mount(s, render);
      expect(q(body, `[data-policy="${policy}"]`).hidden).toBe(false);
      expect(q(body, '[data-block="sell-way"]').hidden).toBe(true);
    }
    expect(weekGoalView(s)!.size === undefined).toBe(s.week!.goal.profit === undefined);
    const el = weekEnd(playWeek(s));
    expect(el.querySelector('[data-block="street"], [data-story]')).toBeNull();
    expect(q(el, '[data-block="profit-rule"]')).toBeTruthy();
    expect(q(el, '[data-line="profit-formula"]')).toBeTruthy();
  });
});
