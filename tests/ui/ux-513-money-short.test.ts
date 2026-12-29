// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dispatch as simDispatch } from '../../src/sim';
import { styleById } from '../../src/sim/data/styles';
import { saveGame } from '../../src/save/save';
import { createMemoryStorage } from '../../src/save/storage';
import { createNewGame } from '../../src/sim/state';
import type { Command, GameState } from '../../src/sim/types';
import { stylePriceText, styleConfirmText } from '../../src/ui/panels/styles';
import { renderTasksPanel } from '../../src/ui/panels/tasks';
import { renderUpgradesPanel } from '../../src/ui/panels/upgrades';
import { createLoadGame } from '../../src/ui/screens/loadGame';

// UX-513: big sums were "16,0 tỷ" in one place and "16.021.873.815đ" or
// "300.000.000đ" in another. Panel prices and Tải game show them compact
// (formatMoneyShort) from 10 triệu, the full sum kept in `title`.

/** A full sum of 10 triệu or more ("15.000.000đ", "16.021.873.815đ"). */
const BIG_FULL = /(^|[^\d.])(\d{2,3}(\.\d{3}){2}|\d{1,3}(\.\d{3}){3,})đ/;

function rich(): GameState {
  const s = createNewGame('Quán 513', 'normal', 5);
  delete s.week;
  s.shopLevel = 10;
  s.money = 16_021_873_815;
  return s;
}

afterEach(() => document.body.replaceChildren());

describe('UX-513 compact big money', () => {
  it('prices a style in tr from 10 triệu and keeps smaller prices full', () => {
    expect(stylePriceText(styleById('wall_wood')!)).toBe('60,0 tr + 30 Tem');
    expect(stylePriceText(styleById('wall_mint')!)).toBe('3.000.000đ + 5 Tem');
    expect(styleConfirmText(rich(), styleById('wall_wood')!)).toContain('Còn lại 16,0 tỷ và');
  });

  it('writes no full sum of 10 triệu or more in the Nâng cấp panel, with the full price in title', () => {
    const s = rich();
    const body = document.createElement('div');
    document.body.append(body);
    renderUpgradesPanel(body, { dispatch: (cmd: Command) => simDispatch(s, cmd), getState: () => s, close: () => {} });
    expect(body.textContent).not.toMatch(BIG_FULL);
    const big = [...body.querySelectorAll<HTMLElement>('.item-meta')].filter((m) => /Giá [\d,]+ (tr|tỷ)/.test(m.textContent!));
    expect(big.length).toBeGreaterThan(0);
    for (const m of big) expect(m.title).toMatch(BIG_FULL);
  });

  it('shows a big Tải game balance compact with the full sum in title', () => {
    const storage = createMemoryStorage();
    saveGame(rich(), '1', storage, 1000);
    const screen = createLoadGame(storage, { onLoaded: vi.fn(), onBack: vi.fn() });
    document.body.append(screen.el);
    screen.onShow?.();
    const meta = screen.el.querySelector<HTMLElement>('[data-slot="1"] .slot-meta')!;
    expect(meta.textContent).toContain('16,0 tỷ');
    expect(meta.textContent).not.toContain('16.021.873.815đ');
    expect(meta.title).toContain('16.021.873.815đ');
  });

  it('counts the Két tiền đầy achievement in compact sums once they pass 10 triệu', () => {
    const s = rich();
    s.retention = {
      tickets: 0,
      login: { lastDate: null, streak: 0, claimed: 0 },
      lifetime: { served: 0, revenue: 120_500_000, fiveStar: 0, perfectDays: 0, threeCupWeeks: 0 },
      achievements: { revenue: 2 },
    };
    const body = document.createElement('div');
    document.body.append(body);
    renderTasksPanel(body, { dispatch: (cmd: Command) => simDispatch(s, cmd), getState: () => s, close: () => {} });
    const meta = body.querySelector('[data-achievement="revenue"] .item-meta')!;
    expect(meta.textContent).toBe('Mốc 2/3 · 121 tr / 150 tr');
    expect(body.textContent).not.toMatch(BIG_FULL);
  });
});
