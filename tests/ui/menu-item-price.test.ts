// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { dispatch as simDispatch } from '../../src/sim';
import { sellPrice } from '../../src/sim/customers';
import { itemCost } from '../../src/sim/insights';
import { itemPriceBand } from '../../src/sim/menuPrice';
import { createNewGame } from '../../src/sim/state';
import type { Command, Difficulty, GameState } from '../../src/sim/types';
import { formatMoney } from '../../src/ui/core/format';
import type { PanelContext, PanelHandle } from '../../src/ui/hud/panels';
import { ITEM_PRICE_DEAR_TEXT, ITEM_PRICE_LOCKED_HINT, renderMenuPanel } from '../../src/ui/panels/menu';
import { playDay } from '../integration/helpers';

function q<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`missing ${selector}`);
  return el;
}

function game(difficulty: Difficulty = 'normal'): GameState {
  const s = createNewGame('Quán Giá', difficulty, 7);
  for (const i of s.inventory) i.qty = 1_000_000;
  return s;
}

function mount(state: GameState): { body: HTMLElement; sent: Command[]; handle: PanelHandle } {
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
  return { body, sent, handle: renderMenuPanel(body, ctx) };
}

const row = (body: ParentNode, id: string) => q(body, `[data-list="item-prices"] [data-price-item="${id}"]`);
const parts = (el: HTMLElement) => [...el.querySelectorAll('.item-meta .meta-part')].map((p) => p.textContent);

afterEach(() => {
  document.body.replaceChildren();
});

describe('#131 Giá từng món in the Menu panel', () => {
  it('lists only the items on sale, each with its price, cost, profit per cup and yesterday\'s cups', () => {
    const s = game();
    const { body } = mount(s);
    const shown = [...body.querySelectorAll<HTMLElement>('[data-list="item-prices"] li')].filter((li) => !li.hidden).map((li) => li.dataset.priceItem);
    expect(shown).toEqual(s.menu.filter((m) => m.enabled).map((m) => m.id));
    const espresso = row(body, 'espresso');
    expect(q(espresso, '.step-value').textContent).toBe('25.000đ');
    const cost = itemCost(s, 'espresso');
    expect(parts(espresso)).toEqual([`Vốn ${formatMoney(cost)}`, `lãi ${formatMoney(25_000 - cost)}/ly`, 'hôm qua chưa bán']);
    // The line may wrap after a "·", never before it (no-break space ahead of the dot).
    const line = q(espresso, '.item-meta').textContent!;
    expect(line.match(/\u00a0· /g)).toHaveLength(2);
    expect(line).not.toMatch(/ ·/);
    // Off the menu: no row.
    expect(row(body, 'mocha').hidden).toBe(true);
  });

  it('+ and − send set_item_price one 1.000đ step away and the row follows', () => {
    const s = game();
    const { body, sent } = mount(s);
    q<HTMLButtonElement>(row(body, 'espresso'), '[data-step="up"]').click();
    expect(sent).toEqual([{ type: 'set_item_price', itemId: 'espresso', price: 26_000 }]);
    expect(q(row(body, 'espresso'), '.step-value').textContent).toBe('26.000đ');
    q<HTMLButtonElement>(row(body, 'espresso'), '[data-step="down"]').click();
    q<HTMLButtonElement>(row(body, 'espresso'), '[data-step="down"]').click();
    expect(sent.at(-1)).toEqual({ type: 'set_item_price', itemId: 'espresso', price: 24_000 });
    expect(s.menu.find((m) => m.id === 'espresso')!.price).toBe(24_000);
  });

  it('locks + at the top of the band and − at the bottom; a locked button sends nothing', () => {
    const s = game();
    const { min, max } = itemPriceBand('espresso');
    s.menu.find((m) => m.id === 'espresso')!.price = max;
    const { body, sent } = mount(s);
    const up = q<HTMLButtonElement>(row(body, 'espresso'), '[data-step="up"]');
    const down = q<HTMLButtonElement>(row(body, 'espresso'), '[data-step="down"]');
    expect(up.getAttribute('aria-disabled')).toBe('true');
    expect(down.getAttribute('aria-disabled')).toBeNull();
    up.click();
    expect(sent).toEqual([]);
    simDispatch(s, { type: 'set_item_price', itemId: 'espresso', price: min });
    const { body: again } = mount(s);
    expect(q(row(again, 'espresso'), '[data-step="down"]').getAttribute('aria-disabled')).toBe('true');
  });

  it('shows "Đắt" past 130% of the base price only', () => {
    const s = game();
    s.menu.find((m) => m.id === 'latte')!.price = 52_000; // 130%
    const { body, handle } = mount(s);
    expect(q(row(body, 'latte'), '[data-badge="dear"]').hidden).toBe(true);
    s.menu.find((m) => m.id === 'latte')!.price = 53_000;
    handle.update!(s);
    const dear = q(row(body, 'latte'), '[data-badge="dear"]');
    expect(dear.hidden).toBe(false);
    expect(dear.textContent).toBe(ITEM_PRICE_DEAR_TEXT);
  });

  it('locks every button with the reason once the shop opens, and unlocks them the next morning with yesterday\'s cups', () => {
    const s = game();
    const { body, sent, handle } = mount(s);
    const why = q(body, '[data-section="item-prices"] .reason');
    expect(why.hidden).toBe(true);
    simDispatch(s, { type: 'start_day' });
    handle.update!(s);
    expect(why.hidden).toBe(false);
    expect(why.textContent).toBe(ITEM_PRICE_LOCKED_HINT);
    const up = q<HTMLButtonElement>(row(body, 'latte'), '[data-step="up"]');
    expect(up.getAttribute('aria-disabled')).toBe('true');
    expect(up.getAttribute('aria-describedby')).toBe(why.id);
    up.click();
    expect(sent).toEqual([]);
    // Play a day out for real so yesterday has sales.
    const fresh = game();
    playDay(fresh);
    simDispatch(fresh, { type: 'next_day' });
    const { body: next } = mount(fresh);
    const sold = fresh.history.at(-1)!.sold.latte ?? 0;
    expect(parts(row(next, 'latte'))[2]).toBe(`hôm qua ${sold} ly`);
    expect(q(row(next, 'latte'), '[data-step="up"]').getAttribute('aria-disabled')).toBeNull();
    expect(q(next, '[data-section="item-prices"] .reason').hidden).toBe(true);
  });

  it('profit per cup is on what a cup sells for (Mức giá included) and the same cost as the report, on Hard too', () => {
    const s = game('hard');
    simDispatch(s, { type: 'set_policy', policy: 'price', level: 'high' });
    const { body } = mount(s);
    const cost = itemCost(s, 'latte');
    expect(parts(row(body, 'latte'))).toEqual([`Vốn ${formatMoney(cost)}`, `lãi ${formatMoney(sellPrice(s, 'latte') - cost)}/ly`, 'hôm qua chưa bán']);
    // The stepper keeps the price the player sets, before Mức giá.
    expect(q(row(body, 'latte'), '.step-value').textContent).toBe('40.000đ');
  });
});
