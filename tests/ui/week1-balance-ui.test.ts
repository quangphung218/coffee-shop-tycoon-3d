// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { loadLocale } from '../../src/i18n/format';
import { dispatch } from '../../src/sim';
import { MARKETING } from '../../src/sim/data/marketing';
import { createNewGame } from '../../src/sim/state';
import type { GameState, MarketingId } from '../../src/sim/types';
import { setLocale } from '../../src/ui/core/i18n';
import type { PanelContext, PanelHandle, PanelRender } from '../../src/ui/hud/panels';
import { renderMarketingPanel } from '../../src/ui/panels/marketing';
import { renderStaffPanel } from '../../src/ui/panels/staff';
import { weekGoalView } from '../../src/ui/weekGoal';

// The player reads the new rules before paying: only the strongest campaign
// counts, and baristas share the machines (src/sim/crew.ts).

await loadLocale('en');

function game(): GameState {
  const state = createNewGame('Quán Thử', 'normal', 42);
  state.money = 50_000_000;
  return state;
}

function mount(render: PanelRender, state: GameState): { body: HTMLElement; handle: PanelHandle | void } {
  const body = document.createElement('div');
  document.body.append(body);
  const ctx: PanelContext = { dispatch: (cmd) => dispatch(state, cmd), getState: () => state, close: () => {} };
  return { body, handle: render(body, ctx) };
}

const reason = (body: HTMLElement, id: MarketingId): HTMLElement => body.querySelector<HTMLElement>(`[data-campaign="${id}"] .reason`)!;
const shown = (el: HTMLElement): string => (el.hidden ? '' : el.textContent!.trim());

afterEach(() => {
  setLocale('vi');
  document.body.replaceChildren();
});

describe('Marketing panel with a campaign running', () => {
  it('says nothing extra while none runs', () => {
    const { body } = mount(renderMarketingPanel, game());
    expect(MARKETING.map((c) => shown(reason(body, c.id)))).toEqual(MARKETING.map(() => ''));
  });

  it('says what a stronger one changes, and that a weaker one adds nothing, before either is paid', () => {
    const state = game();
    const { body, handle } = mount(renderMarketingPanel, state);
    state.campaigns = [{ id: 'happy_hour', daysLeft: 2 }];
    handle!.update!(state);
    expect(shown(reason(body, 'influencer'))).toBe('Không cộng dồn: khách tăng từ +25% lên +40%.');
    expect(shown(reason(body, 'flyers'))).toBe('Hôm nay không thêm khách: chiến dịch +25% đang chạy mạnh hơn.');
    for (const id of ['influencer', 'flyers'] as const) {
      expect(reason(body, id).classList.contains('reason-danger'), id).toBe(false);
      const run = body.querySelector<HTMLElement>(`[data-campaign="${id}"] [data-action="run"]`)!;
      expect(run.getAttribute('aria-disabled'), id).not.toBe('true');
    }
  });

  it('keeps the reason a campaign cannot be started, in the danger colour', () => {
    const state = game();
    state.campaigns = [{ id: 'flyers', daysLeft: 1 }];
    state.money = 0;
    const { body } = mount(renderMarketingPanel, state);
    expect(shown(reason(body, 'influencer'))).not.toContain('cộng dồn');
    expect(reason(body, 'influencer').classList.contains('reason-danger')).toBe(true);
  });

  it('says so in English too', () => {
    setLocale('en');
    const state = game();
    state.campaigns = [{ id: 'happy_hour', daysLeft: 2 }];
    const { body } = mount(renderMarketingPanel, state);
    expect(body.textContent).toContain('only the strongest counts');
    expect(shown(reason(body, 'influencer'))).toBe('No stacking: guests go from +25% to +40%.');
    expect(shown(reason(body, 'flyers'))).toBe('No extra guests today: the +25% campaign running is stronger.');
  });
});

describe('Staff panel and a second barista', () => {
  const rule = (body: HTMLElement): HTMLElement => body.querySelector<HTMLElement>('[data-hint="crew"]')!;
  const hire = (state: GameState): void => void dispatch(state, { type: 'hire_staff', candidateId: state.candidates[0]!.id, role: 'barista' });

  it('states the rule above the candidates once one barista is hired', () => {
    const state = game();
    const { body, handle } = mount(renderStaffPanel, state);
    expect(rule(body).hidden).toBe(true);
    hire(state);
    handle!.update!(state);
    expect(rule(body).hidden).toBe(false);
    expect(rule(body).textContent).toBe('Pha chế dùng chung máy: người thứ hai làm ở 50% tốc độ, từ người thứ ba còn 25%.');
    expect(rule(body).nextElementSibling!.querySelector('[data-action="hire"]')).toBeTruthy();
  });

  it('warns on the Pha chế choice of another member, and shows the share of the slower barista', () => {
    const state = game();
    hire(state);
    dispatch(state, { type: 'hire_staff', candidateId: state.candidates[0]!.id, role: 'server' });
    const { body, handle } = mount(renderStaffPanel, state);
    const [first, second] = state.staff.map((m) => body.querySelector<HTMLElement>(`[data-staff="${m.id}"]`)!);
    expect(second!.textContent).toContain('đang làm, thêm người thì chậm hơn');
    expect(second!.querySelector('.item-meta')!.textContent).not.toContain('chung máy');
    dispatch(state, { type: 'assign_role', staffId: state.staff[1]!.id, role: 'barista' });
    handle!.update!(state);
    const shared = () => [first!, second!].filter((row) => row.querySelector('.item-meta')!.textContent!.includes('chung máy nên còn 50%'));
    expect(shared()).toHaveLength(1);
    // Training the slower one past the other moves the note to the other row.
    const slower = shared()[0]!;
    state.staff.find((m) => String(m.id) === slower.dataset.staff)!.level = 5;
    state.staff.find((m) => String(m.id) !== slower.dataset.staff)!.speed = 0.8;
    handle!.update!(state);
    expect(shared()).toHaveLength(1);
    expect(shared()[0]).not.toBe(slower);
  });

  it('says so in English too', () => {
    setLocale('en');
    const state = game();
    hire(state);
    const { body } = mount(renderStaffPanel, state);
    expect(rule(body).textContent).toBe('Baristas share the machines: the second works at 50% speed, any more at 25%.');
  });
});

describe('week 1 goal', () => {
  it('shows its profit target without the shop-size block of later weeks', () => {
    const view = weekGoalView(createNewGame('A', 'normal', 1))!;
    expect(view.bars.find((b) => b.id === 'profit')!.target).toBe(21_000_000);
    expect(view.size).toBeUndefined();
  });
});
