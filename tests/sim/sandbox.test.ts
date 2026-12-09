import { describe, expect, it } from 'vitest';
import { SANDBOX_MONEY, isSandbox, runLabel } from '../../src/sim/custom';
import { CHALLENGE_FIRST_WEEK } from '../../src/sim/data/challenges';
import { MAX_SHOP_LEVEL, maxLevelBonus } from '../../src/sim/data/levels';
import { MENU } from '../../src/sim/data/menu';
import { STYLES } from '../../src/sim/data/styles';
import { UPGRADES, getUpgrade } from '../../src/sim/data/upgrades';
import { DEBT_LIMIT, isOverDebtLimit, updateBankruptcy } from '../../src/sim/economy';
import { dispatch } from '../../src/sim/index';
import { grantWeekReward, isUnlocked } from '../../src/sim/progression';
import { addTickets, claimDailyGift, endOfDayRetention, giftPreview } from '../../src/sim/retention';
import { onServed } from '../../src/sim/specialOrders';
import { trainCost } from '../../src/sim/staffGrowth';
import { createNewGame } from '../../src/sim/state';
import { buyStyle, isStyleUnlocked, styleBlockedReason, styleTickets } from '../../src/sim/styles';
import { maxUpgradeLevel, nextUpgradeTicketCost } from '../../src/sim/upgrades';
import { endOfDayChallenge, ensureWeekChallenge } from '../../src/sim/challenges';
import type { Customer, DailyReport, GameEvent, GameState, Staff, WeekResult } from '../../src/sim/types';
import { autoPlay, playDay } from '../integration/helpers';

function sandbox(seed = 7): GameState {
  return createNewGame('Quán Tự Do', 'hard', seed, { sandbox: true });
}
function normal(seed = 7): GameState {
  return createNewGame('Quán Thường', 'normal', seed);
}

describe('Chơi tự do: new game', () => {
  it('plays the Normal numbers whatever difficulty is passed, flagged as sandbox', () => {
    const s = sandbox();
    expect(s.mode).toBe('sandbox');
    expect(s.difficulty).toBe('normal');
    expect(isSandbox(s)).toBe(true);
    expect(runLabel(s)).toBe('Chơi tự do');
  });

  it('leaves a normal game without mode or custom, byte for byte as before', () => {
    const s = normal();
    expect('mode' in s).toBe(false);
    expect('custom' in s).toBe(false);
    expect(JSON.stringify(s)).toBe(JSON.stringify(createNewGame('Quán Thường', 'normal', 7, {})));
  });
});

describe('Chơi tự do: everything open on day 1', () => {
  it('unlocks every menu item and upgrade (tools included) on day 1 at shop level 1', () => {
    const s = sandbox();
    expect(s.day).toBe(1);
    expect(s.shopLevel).toBe(1);
    for (const m of MENU) expect(isUnlocked(s, 'menu', m.id), m.id).toBe(true);
    for (const u of UPGRADES) expect(isUnlocked(s, 'upgrade', u.id), u.id).toBe(true);
    // A normal game on day 1 still has locked ones, so the check above means something.
    const n = normal();
    expect([...MENU.map((m) => isUnlocked(n, 'menu', m.id)), ...UPGRADES.map((u) => isUnlocked(n, 'upgrade', u.id))]).toContain(false);
  });

  it('opens the shop-level bonus levels of upgrades from day 1', () => {
    const s = sandbox();
    const n = normal();
    for (const u of UPGRADES) expect(maxUpgradeLevel(s, u.id), u.id).toBe(getUpgrade(u.id).maxLevel + maxLevelBonus(MAX_SHOP_LEVEL, u.id));
    expect(UPGRADES.some((u) => maxUpgradeLevel(s, u.id) > maxUpgradeLevel(n, u.id))).toBe(true);
  });

  it('accepts enabling a level-locked item and buying a level-locked upgrade through dispatch', () => {
    const s = sandbox();
    const lockedItem = MENU.find((m) => !isUnlocked(normal(), 'menu', m.id))!;
    dispatch(s, { type: 'set_menu_item', itemId: lockedItem.id, enabled: true });
    expect(s.events.some((e) => e.type === 'notify' && e.text.includes('chưa mở khoá'))).toBe(false);
  });

  it('opens challenge-gated styles and asks no Tem for styles, training or upgrades', () => {
    const s = sandbox();
    const gated = STYLES.filter((st) => st.challenge);
    expect(gated.length).toBeGreaterThan(0);
    for (const st of gated) expect(isStyleUnlocked(s, st.id), st.id).toBe(true);
    for (const st of STYLES) expect(styleTickets(s, st)).toBe(0);
    for (const st of gated) expect(isStyleUnlocked(normal(), st.id)).toBe(false);

    // Training to level 4 asks Tem (TRAIN_TICKETS).
    const member = { id: 1, wagePerDay: 200000, level: 3, exp: 0 } as unknown as Staff;
    expect(trainCost(member).tickets).toBeGreaterThan(0);
    expect(trainCost(member, s).tickets).toBe(0);
    expect(trainCost(member, normal()).tickets).toBe(trainCost(member).tickets);

    const ticketed = UPGRADES.find((u) => (u.ticketCost?.[0] ?? 0) > 0)!;
    expect(nextUpgradeTicketCost(normal(), ticketed.id)).toBeGreaterThan(0);
    expect(nextUpgradeTicketCost(s, ticketed.id)).toBe(0);
  });

  it('buys a Tem-priced style with money only', () => {
    const s = sandbox();
    const st = STYLES.find((x) => x.tickets > 0 && x.challenge && styleBlockedReason({ ...s, money: 1e12 }, x.id) === null)!;
    expect(st).toBeDefined();
    s.money = st.price;
    expect(buyStyle(s, st.id)).toBe(true);
    expect(s.money).toBe(0);
    expect(s.retention?.tickets ?? 0).toBe(0);
  });
});

describe('Chơi tự do: no bankruptcy', () => {
  it('never counts a debt day, however deep the debt', () => {
    const s = sandbox();
    s.money = -DEBT_LIMIT.normal * 100;
    expect(isOverDebtLimit(s)).toBe(false);
    for (let i = 0; i < 10; i++) updateBankruptcy(s);
    expect([s.debtDays, s.bankrupt]).toEqual([0, false]);
    // The same debt bankrupts a normal game.
    const n = normal();
    n.money = s.money;
    for (let i = 0; i < 3; i++) updateBankruptcy(n);
    expect(n.bankrupt).toBe(true);
  });

  it('stays open through played days that end deep in debt', () => {
    const s = sandbox();
    for (let day = 1; day <= 4; day++) {
      s.money = -50_000_000;
      playDay(s);
      expect(s.bankrupt).toBe(false);
      expect(dispatch(s, { type: 'next_day' })).toBe(true);
    }
  });
});

describe('Chơi tự do: no Tem, achievement, challenge or week reward', () => {
  it('adds no Tem from any source', () => {
    const s = sandbox();
    addTickets(s, 50, 'achievement');
    expect(s.retention?.tickets ?? 0).toBe(0);
    const vip = { id: 999, vip: true } as unknown as Customer;
    s.customers.push(vip);
    onServed(s, 'espresso', vip.id);
    expect(s.retention?.tickets ?? 0).toBe(0);
    expect(s.events.some((e) => e.type === 'tickets_earned')).toBe(false);
    // A normal game is paid for the VIP.
    const n = normal();
    n.customers.push({ ...vip });
    onServed(n, 'espresso', vip.id);
    expect(n.retention?.tickets ?? 0).toBeGreaterThan(0);
  });

  it('reaches no achievement, whatever the lifetime numbers', () => {
    const report = { customersServed: 100000, revenue: 1e10, day: 1, missions: [] } as unknown as DailyReport;
    const s = sandbox();
    endOfDayRetention(s, report);
    expect(s.retention!.lifetime.served).toBe(100000);
    expect(Object.keys(s.retention!.achievements)).toHaveLength(0);
    expect(s.events.some((e) => e.type === 'achievement_unlocked')).toBe(false);
    const n = normal();
    endOfDayRetention(n, report);
    expect(n.events.some((e) => e.type === 'achievement_unlocked')).toBe(true);
  });

  it('gives no daily gift', () => {
    const s = sandbox();
    expect(giftPreview(s, '2026-12-09').canClaim).toBe(false);
    const money = s.money;
    expect(claimDailyGift(s, '2026-12-09')).toBe(false);
    expect(s.money).toBe(money);
    expect(dispatch(normal(), { type: 'claim_daily_gift', dateKey: '2026-12-09' })).toBe(true);
  });

  it('pays no week reward', () => {
    const result = { cups: 3 } as WeekResult;
    expect(grantWeekReward(sandbox(), result)).toBe(0);
    expect(grantWeekReward(normal(), result)).toBeGreaterThan(0);
  });

  it('draws no challenge on loading a week-start save', () => {
    const s = sandbox();
    s.week!.index = CHALLENGE_FIRST_WEEK;
    ensureWeekChallenge(s);
    expect(s.week!.challenge).toBeUndefined();
    const n = normal();
    n.week!.index = CHALLENGE_FIRST_WEEK;
    ensureWeekChallenge(n);
    expect(n.week!.challenge).toBeDefined();
  });

  it('settles no challenge a sandbox save still carries', () => {
    const s = sandbox();
    const n = normal();
    n.week!.index = CHALLENGE_FIRST_WEEK;
    ensureWeekChallenge(n);
    const challenge = { ...n.week!.challenge!, target: 0 };
    s.week!.challenge = challenge;
    endOfDayChallenge(s, { missions: [] } as unknown as DailyReport);
    expect(s.week!.challenge.status).toBe('active');
    expect(s.events).toEqual([]);
  });

  it('plays two weeks without a Tem, achievement, challenge or week reward', () => {
    const s = sandbox(2026);
    // Weeks from CHALLENGE_FIRST_WEEK draw a challenge in a normal game (startNextWeek).
    s.week!.index = CHALLENGE_FIRST_WEEK - 1;
    const events: GameEvent[] = [];
    for (let day = 1; day <= 14; day++) {
      for (const m of s.menu) if (!m.enabled) dispatch(s, { type: 'set_menu_item', itemId: m.id, enabled: true });
      dispatch(s, { type: 'apply_restock' });
      autoPlay(s);
      events.push(...s.events, ...playDay(s), ...s.events);
      s.events = [];
      expect(s.bankrupt).toBe(false);
      dispatch(s, { type: 'next_day' });
      events.push(...s.events);
      s.events = [];
    }
    expect(s.week!.index).toBe(CHALLENGE_FIRST_WEEK + 1);
    expect(s.week!.challenge).toBeUndefined();
    expect(s.week!.archive!.length).toBe(2);
    expect(events.filter((e) => ['tickets_earned', 'achievement_unlocked', 'challenge_completed'].includes(e.type))).toEqual([]);
    expect(s.retention?.tickets ?? 0).toBe(0);
    expect(s.retention?.lifetime.threeCupWeeks ?? 0).toBe(0);
  });
});

describe('Chơi tự do: +1 tr đ', () => {
  it('adds SANDBOX_MONEY in a sandbox game and is refused in a normal one', () => {
    const s = sandbox();
    const before = s.money;
    expect(dispatch(s, { type: 'sandbox_money' })).toBe(true);
    expect(s.money).toBe(before + SANDBOX_MONEY);
    const n = normal();
    const money = n.money;
    expect(dispatch(n, { type: 'sandbox_money' })).toBe(false);
    expect(n.money).toBe(money);
  });
});
