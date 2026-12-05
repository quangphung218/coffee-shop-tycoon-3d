// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { dispatch as simDispatch } from '../../src/sim';
import { totalUpgradeEffect } from '../../src/sim/data/upgrades';
import { createNewGame } from '../../src/sim/state';
import type { Command, GameState } from '../../src/sim/types';
import { renderUpgradesPanel } from '../../src/ui/panels/upgrades';

// #89: +sao past 0,5 no longer adds to reviews or the day score; it brings
// customers and sell price instead. The Nâng cấp panel says so.
function game(): GameState {
  const s = createNewGame('Quán sao', 'normal', 5);
  delete s.week;
  s.shopLevel = 10;
  s.money = 1_000_000_000;
  return s;
}

function line(state: GameState): HTMLElement | null {
  const body = document.createElement('div');
  document.body.append(body);
  renderUpgradesPanel(body, { dispatch: (cmd: Command) => simDispatch(state, cmd), getState: () => state, close: () => {} });
  return body.querySelector<HTMLElement>('[data-summary="sao"]');
}

afterEach(() => document.body.replaceChildren());

describe('#89 Nâng cấp: what +sao past 0,5 does', () => {
  it('is hidden while the owned +sao is at most 0,5', () => {
    expect(line(game())?.hidden).toBe(true);
  });

  it('names the total +sao and the extra customers and price it brings past 0,5', () => {
    const state = game();
    state.upgrades.better_machine = 3;
    expect(totalUpgradeEffect(state.upgrades).ratingBonus).toBeGreaterThan(0.5);
    const el = line(state)!;
    expect(el.hidden).toBe(false);
    expect(el.textContent).toMatch(/^\+sao từ nâng cấp: \d+,?\d* · phần trên 0,5 thêm \d+% khách và giá bán \+\d+,?\d*%$/);
  });
});
