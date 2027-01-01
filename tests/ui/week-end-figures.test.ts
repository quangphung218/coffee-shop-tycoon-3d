// @vitest-environment jsdom
// The figures of the week summary at their edges: a week at a loss, rounding
// points, the change against last week, the next shop level. Each case here
// stayed green when scripts/mutate.mjs changed the line it covers.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../../src/ui/core/i18n';
import { CHALLENGE_FIRST_WEEK } from '../../src/sim/data/challenges';
import { LEVELS, MAX_SHOP_LEVEL, xpToReach } from '../../src/sim/data/levels';
import { UPGRADES } from '../../src/sim/data/upgrades';
import { WEEK_LENGTH, weekGoal } from '../../src/sim/data/week';
import { isUnlocked, levelUnlocks } from '../../src/sim/progression';
import { createDayStats, createNewGame } from '../../src/sim/state';
import type { GameState, Staff, WeekResult, WeekSummary } from '../../src/sim/types';
import { nextUpgradeCost, nextUpgradeTicketCost, upgradeBlockedReason } from '../../src/sim/upgrades';
import { rollWeekPlan } from '../../src/sim/week';
import { upgradeName } from '../../src/ui/core/names';
import { formatMoney } from '../../src/ui/core/format';
import { wayName } from '../../src/ui/core/streetText';
import { REPLAY_CONFIRM_MS, createWeekEnd, gameUrl, scoreRows, weekCardData, weekOneHints, type WeekEndActions, type WeekEndScreen } from '../../src/ui/screens/weekEnd';

const nb = (text: string | null | undefined): string => (text ?? '').replace(/\u00a0/g, ' ');

afterEach(() => {
  setLocale('vi');
  document.body.replaceChildren();
  vi.useRealTimers();
});

const DAYS: WeekResult['days'] = Array.from({ length: WEEK_LENGTH }, (_, i) => ({ day: i + 1, revenue: 1_000_000, customersServed: 40, weather: 'sunny', event: 'none' }));

function result(over: Partial<WeekResult> = {}): WeekResult {
  return { revenue: 7_000_000, revenueTarget: 10_000_000, profit: 1_000_000, profitTarget: 2_000_000, stars: 4, starsTarget: 4.2, score: 64, cups: 1, days: DAYS, ...over };
}

function summary(index: number, over: Partial<WeekSummary> = {}): WeekSummary {
  return { index, startedDay: (index - 1) * WEEK_LENGTH + 1, revenue: 7_000_000, profit: 1_000_000, customersServed: 280, stars: 4, score: 64, cups: 1, upgradeCharge: 0, ...over };
}

/** Week `index` on its scored last-day report. Each day of the run earned `dayRevenue` and nothing else moved money. */
function atWeek(index: number, over: Partial<WeekResult> = {}, archive: WeekSummary[] = [], dayRevenue = 1_000_000): GameState {
  const state = createNewGame('Quán Số', 'normal', 42);
  const startedDay = (index - 1) * WEEK_LENGTH + 1;
  state.day = startedDay + WEEK_LENGTH - 1;
  state.history = Array.from({ length: state.day - 1 }, (_, i) => ({ ...createDayStats(i + 1, 4), revenue: dayRevenue }));
  state.today = { ...createDayStats(state.day, 4), revenue: dayRevenue };
  state.phase = 'report';
  state.week = { length: WEEK_LENGTH, index, startedDay, plan: rollWeekPlan(42, index), goal: weekGoal('normal', index), archive, result: result(over) };
  return state;
}

function open(state: GameState | null, actions: Partial<WeekEndActions> = {}): WeekEndScreen {
  const screen = createWeekEnd({ getState: () => state, onNextWeek: () => {}, onReplay: () => {}, onMenu: () => {}, ...actions });
  document.body.append(screen.el);
  screen.el.hidden = false;
  screen.onShow!();
  return screen;
}

function q(root: ParentNode, sel: string): HTMLElement {
  const el = root.querySelector<HTMLElement>(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el;
}

describe('points of each criterion', () => {
  const points = (over: Partial<WeekResult>) => scoreRows(result(over))!.map((r) => r.points);

  it('gives the point left by rounding to the largest remainder', () => {
    // 8.33 + 18.33 + 6.67: the stars get the 33rd point.
    expect(points({ revenue: 10, revenueTarget: 30, profit: 10, profitTarget: 30, stars: 1, starsTarget: 3, score: 33 })).toEqual([8, 18, 7]);
  });

  it('never gives a criterion more than its most', () => {
    expect(points({ revenue: 30, revenueTarget: 30, profit: 10, profitTarget: 30, stars: 4, starsTarget: 4, score: 65 })).toEqual([25, 19, 20]);
  });

  it('gives a loss 0 points and a target of 0 all of them', () => {
    expect(points({ revenue: 0, revenueTarget: 0, profit: -5_000_000, profitTarget: 2_000_000, stars: 4, starsTarget: 4, score: 45 })).toEqual([25, 0, 20]);
  });

  it('needs both the profit and its target', () => {
    expect(scoreRows(result({ profit: undefined }))).toBeNull();
    expect(scoreRows(result({ profitTarget: undefined }))).toBeNull();
  });
});

describe('a week at a loss', () => {
  it('shows the loss with a minus sign, an empty bar and 0% in the card, the formula and the picture', () => {
    const state = atWeek(1, { profit: -1_500_000 }, [], -200_000);
    const { el } = open(state);
    const card = q(el, '[data-block="profit"]');
    expect(q(card, '.wk-goal-num b').textContent).toBe(`−${formatMoney(1_500_000)}`);
    expect(q(card, '[role="progressbar"]').getAttribute('aria-valuenow')).toBe('0');
    expect(q(card, '.rpt-bar-fill').getAttribute('style')).toBe('width:0%');
    expect(card.textContent).toContain('0% mục tiêu');
    expect(nb(q(el, '[data-line="profit-formula"]').textContent)).toBe(
      nb(`Lãi các ngày −${formatMoney(1_400_000)} − trừ dần tiền nâng cấp ${formatMoney(100_000)} = −${formatMoney(1_500_000)}`),
    );
    expect(weekCardData(state, 'x')!.goals[1]).toMatchObject({ value: `−${formatMoney(1_500_000)}`, pct: 0, reached: false });
  });

  it('a profit of 0 has no sign', () => {
    expect(q(open(atWeek(1, { profit: 0 })).el, '[data-block="profit"] .wk-goal-num b').textContent).toBe(formatMoney(0));
  });
});

describe('the goals of the week', () => {
  it('counts a figure equal to its target as reached, on the screen and on the picture', () => {
    const state = atWeek(1, { revenue: 10_000_000, profit: 2_000_000, stars: 4.2 });
    const { el } = open(state);
    for (const id of ['revenue', 'profit', 'stars']) expect(q(el, `[data-block="${id}"] .badge`).className, id).toBe('badge badge-ok');
    const card = weekCardData(state, 'x')!;
    expect([...card.goals.map((g) => g.reached), card.stars.reached]).toEqual([true, true, true]);
  });

  it('fills the bar by the share of the target and stops at 100%', () => {
    const { el } = open(atWeek(1, { revenue: 7_000_000, profit: 5_000_000 }));
    const fill = (id: string) => q(el, `[data-block="${id}"] .rpt-bar-fill`).getAttribute('style');
    expect(fill('revenue')).toBe('width:70%');
    expect(fill('profit')).toBe('width:100%');
    expect(q(el, '[data-block="profit"]').textContent).toContain('250% mục tiêu');
  });

  it('sums only the days of this week in the formula', () => {
    expect(nb(q(open(atWeek(2)).el, '[data-line="profit-formula"]').textContent)).toContain(nb(`Lãi các ngày ${formatMoney(7_000_000)} −`));
  });
});

describe('against the week before', () => {
  const cell = (el: HTMLElement, id: string) => q(el, `[data-block="compare"] [data-stat="${id}"] .wk-delta`);

  it('reads each change with its sign, its arrow, its colour and its unit', () => {
    const now = summary(2, { revenue: 9_000_000, profit: 400_000, customersServed: 300, abandonRate: 12, stars: 4.3 } as Partial<WeekSummary>);
    const { el } = open(atWeek(2, {}, [summary(1, { abandonRate: 15 } as Partial<WeekSummary>), now]));
    const rows = Object.fromEntries(
      [...q(el, '[data-block="compare"]').querySelectorAll<HTMLElement>('tbody tr')].map((tr) => {
        const d = tr.querySelector<HTMLElement>('.wk-delta');
        return [tr.dataset.stat, d && [nb(d.textContent), d.dataset.delta, d.dataset.tone, nb(d.getAttribute('aria-label'))]];
      }),
    );
    expect(rows).toMatchObject({
      revenue: [nb(`+${formatMoney(2_000_000)}`), 'up', 'up', nb(`Tăng ${formatMoney(2_000_000)}, tốt hơn`)],
      profit: [nb(`−${formatMoney(600_000)}`), 'down', 'down', nb(`Giảm ${formatMoney(600_000)}, kém hơn`)],
      customersServed: ['+20', 'up', 'up', 'Tăng 20, tốt hơn'],
      stars: ['+0,3', 'up', 'up', 'Tăng 0,3, tốt hơn'],
    });
  });

  it('a smaller share of guests walking out is better, a larger one worse; unknown days show a dash', () => {
    const rate = (lostBefore: number, lostNow: number) => {
      const state = atWeek(2, {}, [summary(1), summary(2)]);
      for (const d of [...state.history, state.today]) Object.assign(d, { customersArrived: 100, customersLost: d.day <= WEEK_LENGTH ? lostBefore : lostNow });
      return state;
    };
    const read = (state: GameState) => {
      const d = cell(open(state).el, 'abandonRate');
      return [d.textContent, d.dataset.delta, d.dataset.tone, d.getAttribute('aria-label')];
    };
    expect(read(rate(15, 12))).toEqual(['−3 điểm %', 'down', 'up', 'Giảm 3 điểm %, tốt hơn']);
    document.body.replaceChildren();
    expect(read(rate(12, 15))).toEqual(['+3 điểm %', 'up', 'down', 'Tăng 3 điểm %, kém hơn']);
    expect([...q(document, '[data-stat="abandonRate"]').querySelectorAll('.is-num')].slice(0, 2).map((td) => td.textContent)).toEqual(['15%', '12%']);
    document.body.replaceChildren();
    const old = atWeek(2, {}, [summary(1), summary(2)]);
    old.history = old.history.filter((d) => d.day > WEEK_LENGTH);
    const cells = [...q(open(old).el, '[data-stat="abandonRate"]').querySelectorAll('.is-num')].map((td) => td.textContent);
    expect(cells.slice(1)).toEqual(['—', '—']);
  });

  it('writes the stars with one decimal and the money in full', () => {
    const { el } = open(atWeek(2, {}, [summary(1), summary(2, { stars: 4.3 })]));
    const cells = (id: string) => [...q(el, `[data-block="compare"] [data-stat="${id}"]`).querySelectorAll('.is-num')].slice(0, 2).map((td) => td.textContent);
    expect(cells('stars')).toEqual(['4,3', '4,0']);
    expect(cells('revenue')).toEqual([formatMoney(7_000_000), formatMoney(7_000_000)]);
    expect(cells('customersServed')).toEqual(['280', '280']);
  });

  it('shows no change as 0 and flat', () => {
    const { el } = open(atWeek(2, {}, [summary(1), summary(2)]));
    expect([cell(el, 'revenue').textContent, cell(el, 'revenue').dataset.delta, cell(el, 'revenue').getAttribute('aria-label')]).toEqual(['0', 'flat', 'Không đổi']);
  });

  it('is left out when the last row of the archive is another week', () => {
    const { el } = open(atWeek(3, {}, [summary(1), summary(2)]));
    expect(el.querySelector('[data-block="compare"]')).toBeNull();
  });
});

describe('the columns of the days', () => {
  it('writes millions with one decimal from 1,000,000 and thousands below, in each language', () => {
    const revenues = [2_350_000, 1_000_000, 999_000, 850_000, 0, 1_040_000, 4_700_000];
    const state = atWeek(1, { days: DAYS.map((d, i) => ({ ...d, revenue: revenues[i]! })) });
    const texts = () => [...open(state).el.querySelectorAll('.wk-col-value')].map((e) => e.textContent);
    expect(texts()).toEqual(['2,4tr', '1,0tr', '999k', '850k', '0k', '1,0tr', '4,7tr']);
    expect([...document.querySelectorAll<HTMLElement>('.wk-bar')].map((b) => b.getAttribute('style'))).toEqual(
      ['50%', '21%', '21%', '18%', '0%', '22%', '100%'].map((h) => `height:${h}`),
    );
    document.body.replaceChildren();
    setLocale('en');
    expect(texts()[0]).toContain('2.4');
  });
});

describe('the next shop level', () => {
  const line = (state: GameState) => nb(q(open(state).el, '[data-next="level"]').textContent);

  it('says how many points are left, with the separator of the language', () => {
    const state = atWeek(1);
    state.shopLevel = 9;
    state.xp = xpToReach(10) - 1_234;
    expect(line(state)).toContain('Còn 1.234 KN.');
    document.body.replaceChildren();
    setLocale('en');
    expect(line(state)).toContain('1,234');
  });

  it('never shows fewer than 0 points left', () => {
    const state = atWeek(1);
    state.xp = xpToReach(state.shopLevel + 1) + 50;
    expect(line(state)).toContain('Còn 0 KN.');
  });

  it('names the upgrades that get one more level when the level opens nothing new', () => {
    const state = atWeek(3);
    // From week 2 the calendar has opened most of what the level table lists.
    const level = LEVELS.findIndex((def, i) => {
      state.shopLevel = i;
      return i > 0 && !!def.maxLevelBonus && Object.values(levelUnlocks(state, i + 1)).every((ids) => ids.length === 0);
    });
    expect(level).toBeGreaterThan(0);
    state.shopLevel = level;
    const names = UPGRADES.filter((u) => LEVELS[level]!.maxLevelBonus![u.id]).map((u) => upgradeName(u.id));
    const text = line(state);
    expect(text).toContain('thêm 1 cấp cho ');
    for (const name of names) expect(text).toContain(name);
  });

  it('says so at the last level', () => {
    const state = atWeek(3);
    state.shopLevel = MAX_SHOP_LEVEL;
    expect(line(state)).toBe('Quán đã ở cấp cao nhất.');
  });
});

describe('the hint to buy an upgrade', () => {
  const HINT = 'Mua nâng cấp, tiền chia ra các tuần';
  const open1 = (state: GameState) => UPGRADES.filter((u) => isUnlocked(state, 'upgrade', u.id) && !upgradeBlockedReason(state, u.id));
  const staffed = (money: number): GameState => {
    const state = atWeek(1);
    state.staff = [{ ...(state.candidates[0] as unknown as Staff), role: 'barista' }];
    state.money = money;
    return state;
  };

  it('comes at the exact price of the cheapest upgrade open now, and not one đồng below', () => {
    const costs = open1(staffed(0)).filter((u) => !nextUpgradeTicketCost(staffed(0), u.id)).map((u) => nextUpgradeCost(staffed(0), u.id)!);
    const cheapest = Math.min(...costs);
    expect(weekOneHints(staffed(cheapest))).toEqual([HINT]);
    expect(weekOneHints(staffed(cheapest - 1))).toEqual([]);
  });

  it('does not count an upgrade that is still locked', () => {
    const state = staffed(0);
    // Every upgrade open now is bought out; the locked ones stay, with money for all of them.
    state.money = 1_000_000_000;
    for (let guard = 0; guard < 500; guard++) {
      const next = open1(state).find((u) => nextUpgradeCost(state, u.id) !== null);
      if (!next) break;
      state.upgrades[next.id] = (state.upgrades[next.id] ?? 0) + 1;
    }
    expect(UPGRADES.some((u) => !isUnlocked(state, 'upgrade', u.id))).toBe(true);
    expect(weekOneHints(state)).toEqual([]);
  });
});

describe('the hire hint', () => {
  const withStaff = (...roles: Staff['role'][]): GameState => {
    const state = atWeek(2, { cups: 1 });
    state.money = 0;
    state.staff = roles.map((role, i) => ({ ...(state.candidates[0] as unknown as Staff), id: 9000 + i, role }));
    return state;
  };

  it('asks for the one the shop lacks: a barista first, then a server', () => {
    expect(weekOneHints(withStaff(), 2)).toEqual(['Thuê pha chế']);
    expect(weekOneHints(withStaff('server'), 2)).toEqual(['Thuê pha chế']);
    expect(weekOneHints(withStaff('barista'), 2)).toEqual(['Thuê người phục vụ']);
    expect(weekOneHints(withStaff('barista', 'server'), 2)).toEqual([]);
  });

  it('shows from week 2 under 2 cups and under 2 staff, and not at either limit', () => {
    const block = (state: GameState) => open(state).el.querySelector('[data-block="week-hints"]');
    expect(block(withStaff('barista'))).not.toBeNull();
    expect(block(withStaff('barista', 'server'))).toBeNull();
    const twoCups = withStaff('barista');
    twoCups.week!.result!.cups = 2;
    expect(block(twoCups)).toBeNull();
  });
});

describe('the line about the autosave', () => {
  const ok = { ok: true as const, day: 7, savedAt: 1_700_000_000_000 };
  const failed = { ok: false as const, day: 7 };
  const line = (s: WeekEndScreen) => q(s.el, '[data-save]');

  it('moves from the alert to a status and hands the focus on once the retry worked', () => {
    const screen = open(atWeek(1), { onRetrySave: () => ok });
    screen.setSaveStatus(failed);
    expect(line(screen).getAttribute('role')).toBe('alert');
    q(screen.el, '[data-action="retry-save"]').click();
    expect([line(screen).getAttribute('role'), line(screen).className]).toEqual(['status', 'rpt-save wk-save']);
    expect(document.activeElement).toBe(q(screen.el, '[data-action="next-week"]'));
  });

  it('keeps the focus while the retry fails again', () => {
    const screen = open(atWeek(1), { onRetrySave: () => failed });
    screen.setSaveStatus(failed);
    q(screen.el, '[data-action="retry-save"]').click();
    expect(line(screen).getAttribute('role')).toBe('alert');
    expect(document.activeElement).not.toBe(q(screen.el, '[data-action="next-week"]'));
  });

  it('goes away, its alert too, when it is cleared, about another day, or about a save nobody retried', () => {
    const screen = open(atWeek(1), { onRetrySave: () => ok });
    for (const status of [null, { ...failed, day: 6 }, ok]) {
      screen.setSaveStatus(failed);
      q(screen.el, '[data-action="retry-save"]').click();
      screen.setSaveStatus(failed);
      screen.setSaveStatus(status);
      expect([line(screen).textContent, line(screen).getAttribute('role'), line(screen).className]).toEqual(['', null, 'rpt-save wk-save']);
    }
  });

  it('has no "Thử lại" where nothing can retry', () => {
    const screen = open(atWeek(1));
    screen.setSaveStatus(failed);
    expect(line(screen).textContent).toContain('Chưa tự lưu được ngày 7');
    expect(screen.el.querySelector('[data-action="retry-save"]')).toBeNull();
  });
});

describe('"Ván mới"', () => {
  it('is armed by the first click for REPLAY_CONFIRM_MS, counted from that click, and disarmed when the screen opens again', () => {
    vi.useFakeTimers();
    const onReplay = vi.fn();
    const screen = open(atWeek(1), { onReplay });
    const button = q(screen.el, '[data-action="replay"]');
    const armed = () => [button.hasAttribute('data-armed'), button.getAttribute('aria-label')];
    button.click();
    expect(armed()).toEqual([true, 'Bấm lần nữa để bỏ ván Quán Số']);
    screen.onShow!();
    expect(armed()).toEqual([false, 'Ván mới']);
    vi.advanceTimersByTime(REPLAY_CONFIRM_MS - 10);
    button.click();
    // The timer of the first click is gone: it would disarm this one 10 ms later.
    vi.advanceTimersByTime(20);
    expect(armed()[0]).toBe(true);
    button.click();
    expect(onReplay).toHaveBeenCalledTimes(1);
    expect(armed()).toEqual([false, 'Ván mới']);
  });
});

describe('the screen around the figures', () => {
  it('is named by its title, and Esc leaves it', () => {
    const onMenu = vi.fn();
    const screen = open(atWeek(2), { onMenu });
    expect(screen.el.hasAttribute('aria-label')).toBe(false);
    expect(document.getElementById(screen.el.getAttribute('aria-labelledby')!)!.textContent).toBe('Tổng kết tuần 2');
    expect(screen.onEscape!()).toBe(true);
    expect(onMenu).toHaveBeenCalledTimes(1);
  });

  it('has no figures without a game or before the week is scored', () => {
    const state = atWeek(1);
    const screen = createWeekEnd({ getState: () => game, onNextWeek: () => {}, onReplay: () => {}, onMenu: () => {} });
    let game: GameState | null = state;
    document.body.append(screen.el);
    screen.onShow!();
    expect(q(screen.el, '.rpt-body').children.length).toBeGreaterThan(3);
    game = null;
    screen.onShow!();
    expect(q(screen.el, '.rpt-body').children.length).toBe(0);
    expect(q(screen.el, '.rpt-sub').textContent).toBe('');
    delete state.week!.result;
    game = state;
    screen.onShow!();
    expect(q(screen.el, '.rpt-body').children.length).toBe(0);
  });

  it('says that the week was played with the assist, only when it was', () => {
    const mark = (over: Partial<WeekResult>) => q(open(atWeek(1, over)).el, '[data-assist]').hidden;
    expect([mark({}), mark({ assisted: true })]).toEqual([true, false]);
  });
});

describe('the address on the picture', () => {
  it('is og:url, else the page itself', () => {
    const doc = document.implementation.createHTMLDocument();
    expect(gameUrl(doc)).toBe('');
    const meta = doc.createElement('meta');
    meta.setAttribute('property', 'og:url');
    meta.content = 'https://example.test/cafe/';
    doc.head.append(meta);
    expect(gameUrl(doc)).toBe('https://example.test/cafe/');
    expect(gameUrl()).toBe(`${location.origin}${location.pathname}`);
  });
});

describe('Chơi tự do', () => {
  it('shows how the week went, and no points, goals, cups or next goal', () => {
    const state = atWeek(2, {}, [summary(1), summary(2)]);
    state.mode = 'sandbox';
    const { el } = open(state);
    expect(q(el, '[data-week-sandbox]').textContent).not.toBe('');
    const blocks = [...el.querySelectorAll<HTMLElement>('.rpt-body [data-block]')].map((b) => b.dataset.block);
    expect(blocks).toEqual(['compare', 'days']);
    expect(el.textContent).toContain('Ngày8');
    document.body.replaceChildren();
    // No row of this week in the archive yet: last week's table would read as this week's.
    const early = atWeek(3, {}, [summary(1), summary(2)]);
    early.mode = 'sandbox';
    expect(open(early).el.querySelector('[data-block="compare"]')).toBeNull();
  });
});

describe('the story of the week', () => {
  const street: NonNullable<WeekResult['street']> = {
    stories: ['rival'], way: null, best: 'soft', reason: 'full_best', capacity: 50, wanted: 50, served: 40, profitPerGuest: 12_400, stockouts: 0, stockoutShare: 0, profitShort: 0,
  };
  const heads = (el: HTMLElement) => [...q(el, '[data-block="street"] thead').querySelectorAll('th')].map((th) => th.textContent);
  const cells = (el: HTMLElement, id: string) => [...q(el, `[data-block="street"] [data-stat="${id}"]`).querySelectorAll('.is-num')].map((td) => td.textContent);

  it('has one column when there is no week before to compare with, and says that no way was picked', () => {
    const { el } = open(atWeek(3, { street }));
    expect(heads(el)).toEqual(['Tuần này']);
    expect(cells(el, 'guests')).toEqual(['40']);
    expect(cells(el, 'profit-each')).toEqual([formatMoney(12_000)]);
    expect(q(el, '[data-line="way"]').textContent).toBe('Quán không chọn cách bán nên bán giá thường.');
    // Nothing is taken off the profit of such a week, so nothing explains it.
    expect(el.querySelector('[data-line="profit-formula"], [data-block="profit-rule"]')).toBeNull();
  });

  it('sets last week beside it, a day and a guest at a time, and marks what fell', () => {
    const { el } = open(atWeek(3, { street: { ...street, way: 'high' } }, [summary(2, { customersServed: 350, profit: 3_500_000 }), summary(3)]));
    expect(heads(el)).toEqual(['Tuần này', 'Tuần trước']);
    expect(q(el, '[data-line="way"]').textContent).toBe(`Quán chọn: ${wayName('high')}`);
    expect(cells(el, 'guests')).toEqual(['40', '50']);
    expect(cells(el, 'profit-each')).toEqual([formatMoney(12_000), formatMoney(10_000)]);
    expect(q(el, '[data-stat="guests"] .rpt-strong').classList.contains('is-down')).toBe(true);
    expect(q(el, '[data-stat="profit-each"] .rpt-strong').classList.contains('is-down')).toBe(false);
  });

  it('shows no profit for each guest after a week without a single guest', () => {
    const { el } = open(atWeek(3, { street }, [summary(2, { customersServed: 0, profit: -700_000 }), summary(3)]));
    expect(cells(el, 'guests')).toEqual(['40', '0']);
    expect(cells(el, 'profit-each')).toEqual([formatMoney(12_000)]);
  });
});

describe('what a day column says', () => {
  it('names the event only on a day that had one, and the best day only once', () => {
    const state = atWeek(1, { days: DAYS.map((d) => ({ ...d, event: d.day === 3 ? 'fair' : 'none' })) });
    state.history[1]!.revenue = 5_000_000;
    const labels = [...open(state).el.querySelectorAll('.wk-col')].map((c) => nb(c.getAttribute('aria-label')));
    expect(labels.map((l) => l.split(' · ').length)).toEqual([4, 5, 5, 4, 4, 4, 4]);
    expect(labels.map((l) => l.endsWith('ngày tốt nhất'))).toEqual([false, true, false, false, false, false, false]);
    expect([...document.querySelectorAll('.wk-col-day')].map((c) => c.querySelectorAll('.ic').length)).toEqual([1, 1, 2, 1, 1, 1, 1]);
    expect([...document.querySelectorAll('.wk-col-value')].map((c) => c.querySelectorAll('.ic').length)).toEqual([0, 1, 0, 0, 0, 0, 0]);
  });
});

describe('the block of next week', () => {
  it('numbers the week it prepares, after week 1 and later', () => {
    const title = (state: GameState, name: string) => q(open(state).el, `[data-block="${name}"]`).closest('section')!.querySelector('h4, h3, .rpt-section-title')!.textContent;
    expect(title(atWeek(1), 'week-one')).toBe('Chuẩn bị tuần 2');
    document.body.replaceChildren();
    const later = atWeek(4);
    later.staff = [];
    expect(title(later, 'week-hints')).toBe('Chuẩn bị tuần 5');
    expect(title(later, 'next-week')).toBe('Tuần 5');
  });

  it('announces the first challenge the week before it comes', () => {
    const challenge = (week: number) => open(atWeek(week)).el.querySelector('[data-next="challenge"]')?.textContent ?? null;
    expect(challenge(CHALLENGE_FIRST_WEEK - 2)).toBeNull();
    document.body.replaceChildren();
    expect(challenge(CHALLENGE_FIRST_WEEK - 1)).toContain(`Tuần ${CHALLENGE_FIRST_WEEK} có thử thách`);
  });

  it('does not write "mở Mở …" for a name that starts with the verb', () => {
    const state = atWeek(1);
    // On day 1 the calendar of week 1 has opened nothing yet: the level table names everything.
    state.day = 1;
    const texts: string[] = [];
    for (let level = 1; level < MAX_SHOP_LEVEL; level++) {
      state.shopLevel = level;
      texts.push(nb(q(open(state).el, '[data-next="level"]').textContent));
      document.body.replaceChildren();
    }
    expect(texts.some((text) => /có thêm .*Mở /.test(text))).toBe(true);
    for (const text of texts) expect(text).not.toMatch(/mở (.*, )?Mở /);
  });
});

describe('opening the summary again', () => {
  it('drops the line about a save of another day', () => {
    const state = atWeek(1);
    const screen = open(state);
    screen.setSaveStatus({ ok: false, day: 7 });
    expect(q(screen.el, '[data-save]').textContent).not.toBe('');
    Object.assign(state, atWeek(2));
    screen.onShow!();
    expect(q(screen.el, '[data-save]').textContent).toBe('');
  });
});
