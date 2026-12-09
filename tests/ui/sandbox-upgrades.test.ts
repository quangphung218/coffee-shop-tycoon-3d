// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { dispatch as simDispatch } from '../../src/sim';
import { upgradeUnlockLevel } from '../../src/sim/data/levels';
import { UPGRADES } from '../../src/sim/data/upgrades';
import { buildSuggestions } from '../../src/sim/report';
import { createNewGame } from '../../src/sim/state';
import { maxUpgradeLevel } from '../../src/sim/upgrades';
import type { Command, GameState, UpgradeId } from '../../src/sim/types';
import { isMaxedForGood, nextBonusShopLevel, renderUpgradesPanel, waitsForLevel } from '../../src/ui/panels/upgrades';
import { viName } from '../../src/sim/messageNames';

// #136 review: Chơi tự do opens every upgrade on day 1 (isUnlocked), but the
// Nâng cấp panel compared the shop level itself, so 23 open rows sat in the
// collapsed "Mở ở cấp sau" group, and a row at its real cap said "Cần cấp quán N".

function sandbox(): GameState {
  const s = createNewGame('Quán Tự Do', 'normal', 7, { sandbox: true });
  s.money = 1_000_000_000;
  return s;
}

function mount(state: GameState): HTMLElement {
  const body = document.createElement('div');
  document.body.append(body);
  renderUpgradesPanel(body, { dispatch: (cmd: Command) => simDispatch(state, cmd), getState: () => state, close: () => {} });
  return body;
}

const ids = (el: Element): string[] => [...el.querySelectorAll('[data-upgrade]')].map((r) => r.getAttribute('data-upgrade')!);
/** Upgrades a level-1 normal shop waits for: the rows the bug put in "Mở ở cấp sau". */
const LATER = UPGRADES.filter((u) => upgradeUnlockLevel(u.id) > 1).map((u) => u.id);

afterEach(() => document.body.replaceChildren());

describe('Nâng cấp in Chơi tự do', () => {
  it('has rows that wait on the shop level in a normal game (the probe has something to check)', () => {
    expect(LATER.length).toBeGreaterThan(10);
  });

  it('puts no row in "Mở ở cấp sau" on day 1: every upgrade is open', () => {
    const s = sandbox();
    expect(s.shopLevel).toBe(1);
    for (const id of LATER) expect(waitsForLevel(s, id), id).toBe(false);
    const later = mount(s).querySelector<HTMLDetailsElement>('details[data-group="later"]')!;
    expect(ids(later)).toEqual([]);
    expect(later.hidden).toBe(true);
  });

  it('a row at its cap says "Tối đa" and goes to "Đã tối đa", never "Cần cấp quán N"', () => {
    const s = sandbox();
    const capped: UpgradeId[] = ['lights', 'tables'];
    for (const id of capped) s.upgrades[id] = maxUpgradeLevel(s, id);
    for (const id of capped) {
      expect(nextBonusShopLevel(s, id), id).toBeNull();
      expect(isMaxedForGood(s, id), id).toBe(true);
    }
    const body = mount(s);
    const maxed = body.querySelector('details[data-group="maxed"]')!;
    expect(ids(maxed).sort()).toEqual([...capped].sort());
    expect(maxed.textContent).not.toContain('Cần cấp quán');
  });

  it('a normal game still waits on the shop level', () => {
    const s = createNewGame('Quán Thường', 'normal', 7);
    delete s.week;
    for (const id of LATER) expect(waitsForLevel(s, id), id).toBe(true);
    s.upgrades.lights = 4;
    expect(nextBonusShopLevel(s, 'lights')).not.toBeNull();
  });

  it('a normal game in week mode: a row its week day opened is on sale, not in "Mở ở cấp sau"', () => {
    const s = createNewGame('Quán Tuần', 'normal', 7);
    // Week 2 and later: every upgrade with a week-day unlock is open whatever the shop level.
    s.week!.index = 2;
    const opened = LATER.filter((id) => !waitsForLevel(s, id));
    expect(opened.length).toBeGreaterThan(0);
  });
});

describe('Daily Report upgrade tip in Chơi tự do (same class: src/sim/report.ts)', () => {
  /** The "Đủ tiền nâng cấp: X" tip of a quiet day with money to spare. */
  function upgradeTip(s: GameState): string | undefined {
    return buildSuggestions(s, []).find((t) => t.kind === 'upgrade')?.text;
  }

  it('suggests an upgrade a normal shop would wait for, when it is the cheapest one left', () => {
    const s = sandbox();
    // Every level-1 upgrade at its cap: what is left needs shop level 2+ in a normal game.
    for (const u of UPGRADES) if (!LATER.includes(u.id)) s.upgrades[u.id] = maxUpgradeLevel(s, u.id);
    const tip = upgradeTip(s);
    expect(tip).toMatch(/^Đủ tiền nâng cấp: /);
    const name = tip!.slice('Đủ tiền nâng cấp: '.length);
    expect(LATER.map((id) => viName('upgrade', id))).toContain(name);
  });

  it('in a normal game never suggests an upgrade the shop level has not opened', () => {
    const s = createNewGame('Quán Thường', 'normal', 7);
    delete s.week;
    s.money = 1_000_000_000;
    for (const u of UPGRADES) if (!LATER.includes(u.id)) s.upgrades[u.id] = maxUpgradeLevel(s, u.id);
    expect(upgradeTip(s)).toBeUndefined();
  });

  it('in a normal game never suggests a level whose Tem the player does not have', () => {
    const s = createNewGame('Quán Thường', 'normal', 7);
    delete s.week;
    s.shopLevel = 10;
    s.money = 1_000_000_000;
    // Only levels that ask for Tem are left.
    const temRow = UPGRADES.find((u) => (u.ticketCost?.[0] ?? 0) > 0)!;
    for (const u of UPGRADES) s.upgrades[u.id] = maxUpgradeLevel(s, u.id);
    s.upgrades[temRow.id] = 0;
    expect(upgradeTip(s)).toBeUndefined();
  });

  it('suggests a level past maxLevel, which Chơi tự do opens from day 1', () => {
    const s = sandbox();
    for (const u of UPGRADES) s.upgrades[u.id] = maxUpgradeLevel(s, u.id);
    const past = UPGRADES.find((u) => maxUpgradeLevel(s, u.id) > u.maxLevel)!;
    s.upgrades[past.id] = past.maxLevel;
    expect(upgradeTip(s)).toBe(`Đủ tiền nâng cấp: ${viName('upgrade', past.id)}`);
  });
});
