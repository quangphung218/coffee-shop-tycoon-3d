// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { dispatch } from '../../src/sim/index';
import { createNewGame } from '../../src/sim/state';
import type { DailyReport, DayEventId, GameState } from '../../src/sim/types';
import { DAY_EVENT_ICONS } from '../../src/ui/core/iconMap';
import { DAY_EVENT_LABELS, createHud, dayEventEffect } from '../../src/ui/hud/hud';
import { eventDecisionView, renderTasksPanel, weekTodayLines } from '../../src/ui/panels/tasks';
import { eventResultText, renderSummary } from '../../src/ui/report/report';
import { playDay } from '../integration/helpers';

/** #133 in the UI: the Nhận / Bỏ qua block of the Task Board, the HUD chip and the report line. */

const NEW: DayEventId[] = ['power_cut', 'influencer', 'health_inspection', 'group_booking', 'street_festival_stall', 'bulk_offer'];

function gameOn(event: DayEventId): GameState {
  const state = createNewGame('Quán Thử', 'normal', 42);
  state.week!.plan[0] = { day: 1, weather: 'rainy', event };
  state.weather = 'rainy';
  for (const item of state.inventory) item.qty = Math.max(item.qty, 5000);
  return state;
}

function mountTasks(state: GameState) {
  const body = document.createElement('div');
  document.body.append(body);
  const handle = renderTasksPanel(body, { dispatch: (cmd) => dispatch(state, cmd), getState: () => state, close() {} });
  return { body, handle };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('#133 labels', () => {
  it('gives every new event a short label, an icon and its one-line effect', () => {
    for (const id of NEW) {
      expect(DAY_EVENT_LABELS[id], id).toMatch(/\S/);
      expect(DAY_EVENT_ICONS[id], id).toMatch(/^i-/);
      expect(dayEventEffect(id), id).toMatch(/\S/);
    }
  });

  it('shows the event in the Hôm nay lines and the HUD chip', () => {
    const state = gameOn('power_cut');
    expect(weekTodayLines(state).find((l) => l.id === 'event')?.text).toContain('Cúp điện');
    const hud = createHud({ dispatch: () => true, getState: () => state, onPause() {}, onSettings() {}, onResetCamera() {} });
    document.body.append(hud.el);
    hud.el.hidden = false;
    hud.update(state);
    const chip = hud.el.querySelector<HTMLElement>('[data-chip="event"]')!;
    expect(chip.hidden).toBe(false);
    expect(chip.textContent).toContain('Cúp điện');
  });
});

// node:fs through a dynamically named import: the project has no Node types.
const FS_MODULE = 'node:fs';
const fs = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, encoding: 'utf8'): string };

describe('#133 layout check event', () => {
  it('measures the HUD on the event with the longest label', () => {
    const src = fs.readFileSync('scripts/check-layout.mjs', 'utf8');
    const event = /^const EVENT = '([a-z_]+)';/m.exec(src)?.[1] as DayEventId | undefined;
    expect(event).toBeDefined();
    const longest = Math.max(...Object.values(DAY_EVENT_LABELS).map((l) => l.length));
    expect(DAY_EVENT_LABELS[event!].length).toBe(longest);
  });
});

describe('#133 Hôm nay lines', () => {
  it('keeps the " · " of "Ngày mai" with the weather before it, so a wrap never starts a line with it', () => {
    const state = gameOn('power_cut');
    state.week!.plan[1] = { day: 2, weather: 'rainy', event: 'health_inspection' };
    const { body } = mountTasks(state);
    const line = body.querySelector<HTMLElement>('[data-week="tomorrow"]')!;
    expect(line.textContent).toBe('Ngày mai: Mưa · Kiểm tra vệ sinh.');
    expect(line.querySelector('.dot-keep')?.textContent).toBe('Mưa ·');
  });
});

describe('#133 decision on the Task Board', () => {
  it('shows nothing on a day without a decision event', () => {
    for (const id of ['none', 'fair', 'power_cut'] as DayEventId[]) {
      const state = gameOn(id);
      expect(eventDecisionView(state), id).toBeNull();
      const { body } = mountTasks(state);
      expect(body.querySelector<HTMLElement>('[data-block="event-decision"]')!.hidden, id).toBe(true);
    }
  });

  it('accepts with Nhận: the buttons give way to "Đã nhận"', () => {
    const state = gameOn('street_festival_stall');
    const { body } = mountTasks(state);
    const block = body.querySelector<HTMLElement>('[data-block="event-decision"]')!;
    expect(block.hidden).toBe(false);
    expect(block.textContent).toContain('Quầy lễ hội');
    expect(block.textContent).toContain('lượt ghé +25%');
    body.querySelector<HTMLButtonElement>('[data-action="event-accept"]')!.click();
    expect(state.week!.plan[0]!.decision).toBe('accepted');
    expect(block.querySelector('[data-action="event-accept"]')).toBeNull();
    expect(block.querySelector('[data-decision="accepted"]')?.textContent).toBe('Đã nhận');
  });

  it('declines with Bỏ qua', () => {
    const state = gameOn('bulk_offer');
    const { body } = mountTasks(state);
    body.querySelector<HTMLButtonElement>('[data-action="event-decline"]')!.click();
    expect(state.week!.plan[0]!.decision).toBe('declined');
    expect(body.querySelector('[data-decision="declined"]')?.textContent).toBe('Bỏ qua');
  });

  it('reads "Bỏ qua" once the shop opens without an answer', () => {
    const state = gameOn('group_booking');
    const { body, handle } = mountTasks(state);
    expect(body.querySelector('[data-action="event-accept"]')).not.toBeNull();
    expect(dispatch(state, { type: 'start_day' })).toBe(true);
    handle.update?.(state);
    expect(body.querySelector('[data-action="event-accept"]')).toBeNull();
    expect(body.querySelector('[data-decision="declined"]')?.textContent).toBe('Bỏ qua');
  });

  it('names the group\'s drink and prepaid sum, and the bulk ingredient and prices', () => {
    expect(eventDecisionView(gameOn('group_booking'))!.offer).toMatch(/^Đoàn gọi 12 ly .+, thu trước .+đ/);
    expect(eventDecisionView(gameOn('bulk_offer'))!.offer).toMatch(/^5 gói .+ thay vì /);
  });
});

describe('#133 report line', () => {
  it('reads money, stars and Tem joined by " / "', () => {
    expect(eventResultText({ id: 'group_booking', decision: 'accepted', money: 1_200_000, stars: 0 })).toMatch(/^\+1\.200\.000/);
    expect(eventResultText({ id: 'influencer', money: 0, stars: -0.3 })).toBe('\u22120,3★');
    expect(eventResultText({ id: 'health_inspection', money: 0, stars: 0, tickets: 2 })).toBe('+2 Tem');
    expect(eventResultText({ id: 'street_festival_stall', decision: 'accepted', money: -200_000, stars: 0 })).toMatch(/^\u2212200\.000/);
    expect(eventResultText({ id: 'power_cut', money: 0, stars: 0 })).toBe('không đổi');
    expect(eventResultText({ id: 'influencer', money: 5000, stars: 0.3, tickets: 1 }).split(' / ')).toHaveLength(3);
  });

  it('shows "Sự kiện: … (Đã nhận) → …" in the summary, and nothing on other days', () => {
    const state = gameOn('street_festival_stall');
    expect(dispatch(state, { type: 'answer_event', accept: true })).toBe(true);
    playDay(state);
    const root = document.createElement('div');
    root.append(...renderSummary(state.lastReport!));
    const line = root.querySelector<HTMLElement>('[data-block="event"]')!;
    expect(line.textContent).toContain('Sự kiện:');
    expect(line.textContent).toContain('Quầy lễ hội (Đã nhận) → \u2212200.000');
    const plain = gameOn('fair');
    playDay(plain);
    const other = document.createElement('div');
    other.append(...renderSummary(plain.lastReport as DailyReport));
    expect(other.querySelector('[data-block="event"]')).toBeNull();
  });
});
