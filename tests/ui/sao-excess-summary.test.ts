// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { dispatch as simDispatch } from '../../src/sim';
import { totalUpgradeEffect } from '../../src/sim/data/upgrades';
import { ratingBonusAppeal } from '../../src/sim/policies';
import { ownedPriceBonus } from '../../src/sim/upgrades';
import { createNewGame } from '../../src/sim/state';
import type { Command, GameState } from '../../src/sim/types';
import { renderUpgradesPanel } from '../../src/ui/panels/upgrades';

// #89: +sao past 0,5 no longer adds to reviews or the day score; it brings
// customers and sell price instead. UX-504: the Nâng cấp panel counts that in
// its one "Nâng cấp đang cộng" line, with no "+sao" or "phần trên 0,5" words.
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
  return body.querySelector<HTMLElement>('[data-summary="bonus"]');
}

afterEach(() => document.body.replaceChildren());

describe('#89 Nâng cấp: what +sao past 0,5 does', () => {
  it('is hidden with nothing owned', () => {
    expect(line(game())?.hidden).toBe(true);
  });

  it('adds the customers and price the +sao past 0,5 brings into one line, no inside words', () => {
    const state = game();
    state.upgrades.better_machine = 3;
    const effect = totalUpgradeEffect(state.upgrades);
    expect(effect.ratingBonus).toBeGreaterThan(0.5);
    const el = line(state)!;
    expect(el.hidden).toBe(false);
    const price = String(Math.round(ownedPriceBonus(state) * 1000) / 10).replace('.', ',');
    const guests = Math.round((effect.appeal + ratingBonusAppeal(effect.ratingBonus)) * 100);
    expect(el.textContent).toBe(`Nâng cấp đang cộng: giá bán +${price}%, khách +${guests}%`);
    const panel = el.closest('.prep')!.textContent!;
    expect(panel).not.toContain('+sao');
    expect(panel).not.toContain('phần trên');
  });
});
