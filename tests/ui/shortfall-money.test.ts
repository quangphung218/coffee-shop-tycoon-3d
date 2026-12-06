// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { dispatch as simDispatch } from '../../src/sim';
import { UPGRADES } from '../../src/sim/data/upgrades';
import { styleById } from '../../src/sim/data/styles';
import { createNewGame } from '../../src/sim/state';
import { nextUpgradeCost, nextUpgradeTicketCost, upgradeBlockedReason } from '../../src/sim/upgrades';
import type { Command, GameState } from '../../src/sim/types';
import { formatMoney, formatMoneyShort, SHORT_MONEY_FROM } from '../../src/ui/core/format';
import { styleBuyReason } from '../../src/ui/panels/styles';
import { renderUpgradesPanel } from '../../src/ui/panels/upgrades';
import { shortOfMoney } from '../../src/ui/panels/widgets';

// The "Thiếu …" line under a dimmed Mua: compact sums (UX-513) read
// "Thiếu 400.000đ (cần 300 tr, có 300 tr)" when need and have round alike, so
// then the whole line uses full sums; a big gap keeps the compact ones.

afterEach(() => document.body.replaceChildren());

function rich(money: number): GameState {
  const s = createNewGame('Quán Thiếu', 'normal', 5);
  delete s.week;
  s.shopLevel = 10;
  s.money = money;
  return s;
}

describe('shortOfMoney', () => {
  it('keeps compact sums when they show the gap', () => {
    expect(shortOfMoney(350_000_000, 300_000_000, formatMoneyShort)).toBe('Thiếu 50,0 tr (cần 350 tr, có 300 tr).');
    expect(shortOfMoney(1_850_000, 1_740_000, formatMoneyShort)).toBe('Thiếu 110.000đ (cần 1.850.000đ, có 1.740.000đ).');
  });

  it('writes the whole line in full sums when need and have read the same compact', () => {
    expect(shortOfMoney(300_000_000, 299_600_000, formatMoneyShort)).toBe('Thiếu 400.000đ (cần 300.000.000đ, có 299.600.000đ).');
    expect(shortOfMoney(16_021_873_815, 15_990_000_000, formatMoneyShort)).toBe(
      'Thiếu 31.873.815đ (cần 16.021.873.815đ, có 15.990.000.000đ).',
    );
  });

  it('leaves a full-sum format as it is', () => {
    expect(shortOfMoney(300_000_000, 299_600_000, formatMoney)).toBe('Thiếu 400.000đ (cần 300.000.000đ, có 299.600.000đ).');
  });
});

describe('Kiểu dáng short of money and Tem', () => {
  const style = styleById('floor_marble')!; // 350 tr + 90 Tem

  it('keeps compact sums for a big gap', () => {
    const s = rich(300_000_000);
    expect(styleBuyReason(s, style)).toMatch(/^Thiếu 50,0 tr và 90 Tem \(cần 350 tr \+ 90 Tem, có 300 tr \+ 0 Tem\)\./);
  });

  it('writes full sums when need and have read the same compact', () => {
    const s = rich(349_600_000);
    expect(styleBuyReason(s, style)).toMatch(/^Thiếu 400\.000đ và 90 Tem \(cần 350\.000\.000đ \+ 90 Tem, có 349\.600\.000đ \+ 0 Tem\)\./);
  });

  it('writes full sums when only money is short and need and have read the same compact', () => {
    const s = rich(349_600_000);
    s.retention = { tickets: 90, login: { lastDate: null, streak: 0, claimed: 0 }, lifetime: { served: 0, revenue: 0, fiveStar: 0, perfectDays: 0, threeCupWeeks: 0 }, achievements: {} };
    expect(styleBuyReason(s, style)).toBe('Thiếu 400.000đ (cần 350.000.000đ, có 349.600.000đ).');
  });
});

describe('Nâng cấp short of money', () => {
  function reasonFor(money: (cost: number) => number): string {
    const probe = rich(0);
    const id = UPGRADES.map((d) => d.id).find(
      (u) => (nextUpgradeCost(probe, u) ?? 0) >= SHORT_MONEY_FROM && (nextUpgradeTicketCost(probe, u) ?? 0) === 0 && !upgradeBlockedReason(probe, u),
    );
    expect(id, 'an upgrade costing 10 triệu or more, no Tem').toBeDefined();
    const cost = nextUpgradeCost(probe, id!)!;
    const s = rich(money(cost));
    const body = document.createElement('div');
    document.body.append(body);
    renderUpgradesPanel(body, { dispatch: (cmd: Command) => simDispatch(s, cmd), getState: () => s, close: () => {} });
    return body.querySelector(`[data-upgrade="${id}"] .reason`)!.textContent!;
  }

  it('keeps compact sums for a big gap', () => {
    expect(reasonFor((cost) => cost - 5_000_000)).toMatch(/^Thiếu 5\.000\.000đ \(cần [\d,]+ tr, có [\d.,]+( tr|đ)\)\.$/);
  });

  it('writes full sums when need and have read the same compact', () => {
    // Within 0,05 tr of a cost of 10–100 triệu: both read the same "NN,N tr".
    const text = reasonFor((cost) => cost - 10_000);
    expect(text).toMatch(/^Thiếu 10\.000đ \(cần [\d.]+đ, có [\d.]+đ\)\.$/);
    expect(text).not.toMatch(/tr|tỷ/);
  });
});
