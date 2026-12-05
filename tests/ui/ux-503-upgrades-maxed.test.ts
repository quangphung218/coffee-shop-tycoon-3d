// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { dispatch as simDispatch } from '../../src/sim';
import { UPGRADES } from '../../src/sim/data/upgrades';
import { createNewGame } from '../../src/sim/state';
import { ensureRetention } from '../../src/sim/retention';
import { maxUpgradeLevel, nextUpgradeCost } from '../../src/sim/upgrades';
import type { Command, GameState, UpgradeId } from '../../src/sim/types';
import { renderUpgradesPanel } from '../../src/ui/panels/upgrades';

// UX-503: in week 40+ Nâng cấp was 22–25 "Tối đa" cards with the few rows
// still to buy lost among them. Rows still to buy lead each group, maxed rows
// sit in one collapsed "Đã tối đa (N)" group, and one line on top sums it up.

function game(): GameState {
  const s = createNewGame('Quán 503', 'normal', 5);
  delete s.week;
  s.shopLevel = 10;
  s.money = 100_000_000_000;
  ensureRetention(s).tickets = 1008;
  return s;
}

/** Every upgrade at its cap except `open`. */
function maxAllBut(s: GameState, open: readonly UpgradeId[]): void {
  for (const u of UPGRADES) if (!open.includes(u.id)) s.upgrades[u.id] = maxUpgradeLevel(s, u.id);
}

function mount(state: GameState): HTMLElement {
  const body = document.createElement('div');
  document.body.append(body);
  renderUpgradesPanel(body, { dispatch: (cmd: Command) => simDispatch(state, cmd), getState: () => state, close: () => {} });
  return body;
}

const maxedGroup = (body: HTMLElement): HTMLDetailsElement => body.querySelector<HTMLDetailsElement>('details[data-group="maxed"]')!;
const ids = (el: Element): string[] => [...el.querySelectorAll('[data-upgrade]')].map((r) => r.getAttribute('data-upgrade')!);

afterEach(() => document.body.replaceChildren());

describe('UX-503 Nâng cấp with most rows maxed', () => {
  const open: UpgradeId[] = [UPGRADES.at(-1)!.id, UPGRADES[0]!.id, UPGRADES[5]!.id];

  it('puts maxed rows in one collapsed "Đã tối đa (N)" group and keeps the rest in their groups', () => {
    const s = game();
    maxAllBut(s, open);
    const body = mount(s);
    const maxed = maxedGroup(body);
    expect(maxed.open).toBe(false);
    expect(maxed.hidden).toBe(false);
    expect(maxed.querySelector('summary')!.textContent).toBe(`Đã tối đa (${UPGRADES.length - open.length})`);
    expect(ids(maxed).sort()).toEqual(UPGRADES.map((u) => u.id).filter((id) => !open.includes(id)).sort());
    const inGroups = [...body.querySelectorAll('section [data-upgrade]')].map((r) => r.getAttribute('data-upgrade'));
    expect(inGroups.sort()).toEqual([...open].sort());
  });

  it('lists the rows still to buy first in each group', () => {
    const s = game();
    // Every other row at its cap: at shop level 5 a capped row may still wait on a later level ("Cần cấp quán N").
    s.shopLevel = 5;
    UPGRADES.forEach((u, i) => {
      if (i % 2 === 0) s.upgrades[u.id] = maxUpgradeLevel(s, u.id);
    });
    const body = mount(s);
    expect(body.querySelectorAll('section [data-upgrade]').length).toBeGreaterThan(0);
    for (const section of body.querySelectorAll('section')) {
      const rows = ids(section) as UpgradeId[];
      const buyable = rows.map((id) => nextUpgradeCost(s, id) !== null && !body.querySelector(`[data-upgrade="${id}"]`)!.classList.contains('is-locked'));
      const firstNot = buyable.indexOf(false);
      if (firstNot >= 0) expect(buyable.slice(firstNot)).not.toContain(true);
    }
  });

  it('sums up on top: rows still to buy and rows maxed', () => {
    const s = game();
    maxAllBut(s, open);
    const body = mount(s);
    const line = body.querySelector('[data-summary="progress"]')!;
    expect(line.querySelector('span')!.textContent).toBe(`Còn ${open.length} món nâng được · ${UPGRADES.length - open.length} món đã tối đa.`);
    expect(line.querySelector<HTMLElement>('[data-goto]')!.hidden).toBe(true);
  });

  it('with every row maxed says so once, with the Tem left and a link to Phong cách', () => {
    const s = game();
    maxAllBut(s, []);
    const body = mount(s);
    const line = body.querySelector('[data-summary="progress"]')!;
    expect(line.textContent).toContain(`Đã nâng hết ${UPGRADES.length} món. Còn 1008 Tem: tiêu ở Phong cách`);
    expect(line.querySelector('[data-goto="styles"]')).not.toBeNull();
    for (const section of body.querySelectorAll('section')) expect((section as HTMLElement).hidden).toBe(true);
  });

  it('moves a row into the maxed group when its last level is bought, focus staying in the panel', () => {
    const s = game();
    const id = open[0]!;
    maxAllBut(s, open);
    s.upgrades[id] = maxUpgradeLevel(s, id) - 1;
    const body = mount(s);
    const row = body.querySelector<HTMLElement>(`[data-upgrade="${id}"]`)!;
    row.querySelector<HTMLButtonElement>('[data-action="buy"]')!.click();
    row.querySelector<HTMLButtonElement>('.confirm [data-action="confirm"]')!.click();
    expect(maxedGroup(body).contains(row)).toBe(true);
    expect(body.contains(document.activeElement)).toBe(true);
    expect(document.activeElement!.closest('details[data-group="maxed"]')).toBeNull();
  });
});
