// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { formatMessage } from '../../src/i18n/format';
import { dispatch as simDispatch } from '../../src/sim';
import { autoRestockSuggestion, planSource, restockPlan, restockedFor } from '../../src/sim/inventory';
import { createDayStats, createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { todayPlan } from '../../src/sim/week';
import { setLocale } from '../../src/ui/core/i18n';
import type { PanelHandle, PanelRender } from '../../src/ui/hud/panels';
import { renderInventoryPanel } from '../../src/ui/panels/inventory';
import { renderTasksPanel } from '../../src/ui/panels/tasks';

// The morning a campaign starts: Kho and Việc say what the list counts, and
// how much money is missing for all of it, before the order and after it.

const LOCALES = ['vi', 'en'] as const;

/** Morning of day 2 after a day of 20 cups without staff or a campaign. */
function morning(): GameState {
  const s = createNewGame('Quán Thiếu Tiền', 'normal', 42);
  s.money = 50_000_000;
  s.day = 2;
  s.history.push({ ...createDayStats(1, 3), sold: { espresso: 10, latte: 10 }, crew: {}, campaignMult: 1 });
  return s;
}

const start = (s: GameState): void => expect(simDispatch(s, { type: 'start_campaign', campaignId: 'influencer' })).toBe(true);
const hire = (s: GameState): void => expect(simDispatch(s, { type: 'hire_staff', candidateId: s.candidates[0]!.id, role: 'barista' })).toBe(true);

function mount(render: PanelRender, state: GameState): { body: HTMLElement; update: () => void } {
  const body = document.createElement('div');
  document.body.append(body);
  const handle = (render(body, { dispatch: (cmd) => simDispatch(state, cmd), getState: () => state, close: () => {} }) ?? {}) as PanelHandle;
  return { body, update: () => handle.update?.(state) };
}

const q = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T => {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el;
};

/** The influencer started, with money between the usual list and the whole one. */
function shortMorning(): { s: GameState; missing: number } {
  const s = morning();
  const usual = autoRestockSuggestion(s).totalCost;
  start(s);
  const full = autoRestockSuggestion(s).totalCost;
  s.money = Math.round((usual + full) / 2);
  expect(restockPlan(s).skipped).toEqual([]);
  expect(restockPlan(s).short).toBe(full - s.money);
  return { s, missing: full - s.money };
}

afterEach(() => {
  setLocale('vi');
  document.body.replaceChildren();
});

describe.each(LOCALES)('money short for the whole suggestion (%s)', (locale) => {
  const khoLine = (short: number): string => formatMessage(locale, 'panels.inventory.shortAll', { short });
  const tasksLine = (short: number): string => formatMessage(locale, 'panels.tasks.restockShort', { short });

  it('Kho says how much on opening, with the cut list picked, and after buying it', () => {
    setLocale(locale);
    const { s, missing } = shortMorning();
    const { body } = mount(renderInventoryPanel, s);
    const buy = q<HTMLButtonElement>(body, '[data-action="buy"]');
    const hint = q(body, '.foot-hint');
    expect(hint.textContent).toBe(khoLine(missing));
    q(body, '[data-action="suggest"]').click();
    expect(hint.textContent).toBe(khoLine(missing));
    expect(hint.querySelector<HTMLElement>('.ic')!.dataset.icon).toBe('i-warning');
    expect(buy.getAttribute('aria-disabled')).toBeNull();
    buy.click();
    const left = autoRestockSuggestion(s).totalCost - s.money;
    expect(left).toBeGreaterThan(0);
    expect(hint.textContent).toBe(khoLine(left));
  });

  it('Việc says how much next to a button that still buys, and after the tap', () => {
    setLocale(locale);
    const { s, missing } = shortMorning();
    const { body, update } = mount(renderTasksPanel, s);
    const btn = q<HTMLButtonElement>(body, '[data-action="apply-restock"]');
    const why = q(body, '[data-task="restock"] .step-why');
    expect(why.textContent).toBe(tasksLine(missing));
    expect(btn.getAttribute('aria-disabled')).toBeNull();
    expect(btn.getAttribute('aria-describedby')).toBe(why.id);
    const { money } = s;
    btn.click();
    update();
    expect(s.money).toBeLessThan(money);
    const left = autoRestockSuggestion(s).totalCost - s.money;
    expect(left).toBeGreaterThan(0);
    expect(q(body, '[data-task="restock"] .step-why').textContent).toContain(tasksLine(left));
  });

  it('Kho does not call a shop in debt short when its stock is enough', () => {
    setLocale(locale);
    const s = morning();
    for (const i of s.inventory) i.qty = 1_000_000;
    s.money = -50_000;
    const { body } = mount(renderInventoryPanel, s);
    expect(q(body, '.foot-hint').textContent).toBe(formatMessage(locale, 'panels.inventory.pickHint'));
    q(body, '[data-action="suggest"]').click();
    expect(q(body, '.foot-hint').textContent).toBe(formatMessage(locale, 'panels.inventory.nothingToBuy'));
  });

  it('says nothing about it once the money covers the whole list', () => {
    setLocale(locale);
    const { s, missing } = shortMorning();
    const kho = mount(renderInventoryPanel, s);
    const tasks = mount(renderTasksPanel, s);
    s.money += missing;
    kho.update();
    tasks.update();
    expect(q(kho.body, '.foot-hint').textContent).toBe(formatMessage(locale, 'panels.inventory.pickHint'));
    expect(tasks.body.querySelector('[data-task="restock"] .step-why')).toBeNull();
    q(kho.body, '[data-action="suggest"]').click();
    expect(q(kho.body, '.foot-hint').textContent).toBe(formatMessage(locale, 'panels.inventory.check'));
  });
});

describe('what the list counts, once bought', () => {
  // Written out, so a key that points at the wrong sentence is caught.
  const DONE = {
    vi: {
      campaign: ['Đã nhập đủ gợi ý cho chiến dịch hôm nay.', 'Xong · đã nhập đủ gợi ý cho chiến dịch hôm nay.'],
      crew_campaign: ['Đã nhập đủ gợi ý cho đội và chiến dịch hôm nay.', 'Xong · đã nhập đủ gợi ý cho đội và chiến dịch hôm nay.'],
    },
    en: {
      campaign: ['Suggested stock is in for today’s campaign.', 'Done · suggested stock is in for today’s campaign.'],
      crew_campaign: ['Suggested stock is in for today’s team and campaign.', 'Done · suggested stock is in for today’s team and campaign.'],
    },
  } as const;

  it.each(LOCALES.flatMap((l) => (['campaign', 'crew_campaign'] as const).map((source) => [l, source] as const)))('%s, %s: Kho and Việc name it', (locale, source) => {
    setLocale(locale);
    const s = morning();
    start(s);
    if (source === 'crew_campaign') hire(s);
    simDispatch(s, { type: 'apply_restock' });
    expect(autoRestockSuggestion(s).items).toEqual([]);
    expect(restockedFor(s)).toBe(source);
    const kho = mount(renderInventoryPanel, s).body;
    q(kho, '[data-action="suggest"]').click();
    expect(q(kho, '.foot-hint').textContent).toBe(DONE[locale][source][0]);
    expect(q(mount(renderTasksPanel, s).body, '[data-task="restock"] .item-meta').textContent).toBe(DONE[locale][source][1]);
  });

  it.each([
    ['vi', 'Gợi ý theo khách dự kiến và quầy lễ hội hôm nay, cộng 20% dự phòng.'],
    ['en', 'Based on expected guests and today’s festival stall, plus 20% spare.'],
  ] as const)('%s: Kho names the festival stall it buys for', (locale, text) => {
    setLocale(locale);
    const s = morning();
    hire(s);
    todayPlan(s)!.event = 'street_festival_stall';
    expect(simDispatch(s, { type: 'answer_event', accept: true })).toBe(true);
    expect(planSource(s)).toBe('stall');
    expect(q(mount(renderInventoryPanel, s).body, '.kho-note').textContent).toBe(text);
  });
});
