// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../src/i18n/en';
import { vi as viText } from '../../src/i18n/vi';
import { createMemoryStorage } from '../../src/save/storage';
import { dispatch } from '../../src/sim/index';
import { createNewGame } from '../../src/sim/state';
import type { Customer, GameEvent, GameState, NamedGuestId, NamedGuestVisits } from '../../src/sim/types';
import { setLocale } from '../../src/ui/core/i18n';
import { TOAST_VISIBLE_MS } from '../../src/ui/core/toast';
import { GUEST_LINE_MS, type LocateGuest } from '../../src/ui/hud/guestTags';
import { registerPrepPanels } from '../../src/ui/panels';
import { renderTasksPanel } from '../../src/ui/panels/tasks';
import { renderSummary, reportGuests } from '../../src/ui/report/report';
import { createShell, type Shell } from '../../src/ui/screens/shell';
import { playDay } from '../integration/helpers';

const memory = (over: Partial<NamedGuestVisits> = {}): NamedGuestVisits => ({ visits: 3, good: 3, item: 'latte', last: 'good', lastDay: 1, nextDay: 9, ...over });
const customer = (id: number, guestId?: NamedGuestId): Customer => ({ id, guestId, state: 'drinking', pos: { x: 0, z: 0 }, target: null, patience: 40, maxPatience: 40, order: 'latte', tableId: null, timer: 60, look: 0 });
const gift = (customerId: number, guestId: NamedGuestId, stage: 1 | 2 = 1): GameEvent => ({ type: 'named_guest_gift', customerId, guestId, stage });

let shell: Shell | null = null;
let now = 1000;
beforeEach(() => {
  now = 1000;
  vi.useFakeTimers();
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  registerPrepPanels();
});
afterEach(() => {
  shell?.dispose();
  shell = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
  setLocale('vi');
  document.body.replaceChildren();
});

/** An open day 2 with Sương (gift just given) and Luân in the shop. */
function boot(locateGuest: LocateGuest | undefined = () => ({ x: 200, y: 200 })) {
  const root = document.createElement('div');
  document.body.append(root);
  const game = (shell = createShell({ root, storage: createMemoryStorage(), seed: () => 7, locateGuest }));
  const s = createNewGame('Quán 257', 'normal', 42);
  s.day = 2;
  dispatch(s, { type: 'start_day' });
  s.namedGuests = { suong: memory({ gift: 1 }), luan: memory({ good: 1, visits: 1, lastDay: 1 }) };
  s.customers = [customer(900, 'suong'), customer(901, 'luan')];
  s.events = [];
  game.startGame(s);
  const line = root.querySelector<HTMLElement>('.guest-line')!;
  return {
    root,
    game,
    s,
    said: () => (line.hidden ? null : line.textContent),
    toasts: () => [...root.querySelectorAll('.toast-title')].map((e) => e.textContent),
    wait(ms: number) {
      now += ms;
      vi.advanceTimersByTime(ms);
      game.update();
    },
  };
}

describe('a guest gives an object (#257)', () => {
  it('says the line for 4 seconds, then the toast comes, and the next line waits until it has gone', () => {
    const { game, said, toasts, wait } = boot();
    game.handleEvents([gift(900, 'suong'), { type: 'named_guest_arrived', customerId: 901, guestId: 'luan', line: 'good', itemId: 'latte' }]);
    game.update();
    expect([said(), toasts()]).toEqual(['Chị SươngCây dễ sống lắm, vài hôm tưới một lần là được.', []]);
    wait(GUEST_LINE_MS - 1);
    expect(toasts()).toEqual([]);
    wait(1);
    expect([said(), toasts()]).toEqual([null, ['Chị Sương tặng quán chậu trầu bà']]);
    wait(TOAST_VISIBLE_MS - 1);
    expect([said(), toasts().length]).toEqual([null, 1]);
    wait(1);
    expect([said(), toasts()]).toEqual(['Anh LuânLatte hôm trước ngon lắm!', []]);
  });

  it('"Xem chuyện" opens Việc at that guest, story open, focus on the row', () => {
    const { root, game, wait } = boot();
    game.handleEvents([gift(900, 'suong')]);
    game.update();
    wait(GUEST_LINE_MS);
    root.querySelector<HTMLElement>('[data-action="guest-story"]')!.click();
    expect(game.hud.openPanelId).toBe('tasks');
    const row = root.querySelector<HTMLElement>('[data-friend="suong"]')!;
    expect(row.classList.contains('is-open')).toBe(true);
    expect(row.closest<HTMLElement>('.fold-body')!.hidden).toBe(false);
    expect(row.querySelector('.friend-story')!.textContent).toBe('Chị Sương giâm cành này từ chậu cây trên bàn làm việc của chị.');
    expect(document.activeElement).toBe(row.querySelector('.regular-head'));
    expect(root.querySelector('.toast')).toBeNull();
  });

  it('the toast still comes when the guest has left, or no door is on the screen', () => {
    const gone = boot();
    gone.game.handleEvents([gift(77, 'thinh')]);
    gone.game.update();
    gone.wait(GUEST_LINE_MS);
    expect(gone.toasts()).toEqual(['Bác Thịnh tặng quán tấm biển tiệm cũ']);
    shell!.dispose();
    document.body.replaceChildren();
    const blind = boot(() => null);
    blind.game.handleEvents([gift(900, 'suong')]);
    blind.game.update();
    expect(blind.toasts()).toEqual(['Chị Sương tặng quán chậu trầu bà']);
  });

  it('the second touch is one line, without a toast', () => {
    const { game, said, toasts, wait } = boot();
    game.handleEvents([gift(900, 'suong', 2)]);
    game.update();
    expect(said()).toBe('Chị SươngMới đó mà dây đã dài tới nửa quầy.');
    wait(GUEST_LINE_MS);
    expect([said(), toasts()]).toEqual([null, []]);
  });

  it.each([
    ['given', gift(900, 'suong'), ['Chị Sương tặng quán chậu trầu bà']],
    ['changed', gift(900, 'suong', 2), []],
    ['spoken of', { type: 'named_guest_arrived', customerId: 900, guestId: 'suong', line: 'object', itemId: 'latte' } as GameEvent, []],
  ])('an object %s and put away before the line ends: no line speaks of it', (_name, event, news) => {
    const { game, s, said, toasts, wait } = boot();
    game.handleEvents([event]);
    game.update();
    expect(said()).not.toBeNull();
    wait(1000);
    s.namedGuests!.suong!.away = true;
    wait(0);
    expect([said(), toasts()]).toEqual([null, news]);
  });

  it('the end of the day drops a line not said yet: the report tells it', () => {
    const { game, s, said, toasts, wait } = boot();
    game.handleEvents([gift(900, 'suong'), { type: 'dayEnded', day: s.day }]);
    wait(GUEST_LINE_MS + 1);
    expect([said(), toasts()]).toEqual([null, []]);
  });
});

describe('"Bạn của quán" in Việc', () => {
  function panel(change: (s: GameState) => void) {
    const s = createNewGame('Quán 257', 'normal', 42);
    s.day = 20;
    change(s);
    const body = document.createElement('div');
    document.body.append(body);
    const handle = renderTasksPanel(body, { dispatch: (cmd) => dispatch(s, cmd), getState: () => s, close: () => {} });
    const $ = (sel: string) => body.querySelector<HTMLElement>(sel);
    return { s, body, handle, $ };
  }

  it('is not there before the first object, also with a friend of the shop', () => {
    const { s, handle, $ } = panel((st) => (st.namedGuests = { suong: memory() }));
    expect($('[data-friends]')!.hidden).toBe(true);
    s.namedGuests!.suong!.gift = 1;
    handle.update!(s);
    expect($('[data-friends]')!.hidden).toBe(false);
    // Above Khách quen, in the same folded row.
    expect($('[data-friends]')!.nextElementSibling).toBe($('[data-regulars]'));
  });

  it('puts the object away and out in place, focus stays on the button', () => {
    const { s, $ } = panel((st) => (st.namedGuests = { suong: memory({ gift: 1 }), thinh: memory({ gift: 2 }) }));
    $('[data-fold="more"]')!.click();
    $('[data-friend="thinh"] .regular-head')!.click();
    const btn = () => $('[data-friend="thinh"] [data-action="object-away"]')!;
    const meta = () => $('[data-friend="thinh"] .item-meta')!.textContent!.replace(/\u00a0/g, ' ');
    expect([btn().textContent, meta()]).toEqual(['Cất đi', 'Tấm biển tiệm cũ']);
    btn().focus();
    btn().click();
    expect(s.namedGuests!.thinh!.away).toBe(true);
    expect([btn().textContent, meta()]).toEqual(['Bày ra', 'Tấm biển tiệm cũ · Đang cất']);
    expect(document.activeElement).toBe(btn());
    expect($('[data-friend="thinh"]')!.classList.contains('is-open')).toBe(true);
    btn().click();
    expect('away' in s.namedGuests!.thinh!).toBe(false);
    expect(btn().textContent).toBe('Cất đi');
  });

  it("puts the objects of chị Hoa, bác Hùng and cô Lan away on their own pages, and has none for the others", () => {
    const seen = (visits: number) => ({ visits, firstDay: 2, lastDay: 19, keptMilestones: 0 });
    const { s, body, $ } = panel((st) => (st.regulars = { chi_hoa: seen(220), bac_hung: seen(180), co_lan: seen(194), anh_minh: seen(265) }));
    expect($('[data-friends]')!.hidden).toBe(true);
    expect([...body.querySelectorAll('[data-object] .item-meta')].map((e) => e.textContent).sort()).toEqual(['Lọ hoa tươi', 'Đồng hồ quả lắc']);
    $('[data-fold="more"]')!.click();
    $('[data-book="bac_hung"] .regular-head')!.click();
    $('[data-book="bac_hung"] [data-action="object-away"]')!.click();
    expect(s.regulars!.bac_hung!.away).toBe(true);
    expect($('[data-book="bac_hung"] [data-action="object-away"]')!.textContent).toBe('Bày ra');
    expect($('[data-book="bac_hung"]')!.classList.contains('is-open')).toBe(true);
    expect(document.activeElement).toBe($('[data-book="bac_hung"] [data-action="object-away"]'));
  });
});

describe('a visit while the player is on a row', () => {
  it.each([
    ['the button of the object', '[data-book="chi_hoa"] [data-action="object-away"]'],
    ['a milestone cell', '[data-book="chi_hoa"] [data-milestone="2"]'],
    ['the name', '[data-book="chi_hoa"] .regular-head'],
  ])('keeps the focus on %s', (_name, sel) => {
    const s = createNewGame('Quán 257', 'normal', 42);
    s.day = 20;
    s.regulars = { chi_hoa: { visits: 20, firstDay: 2, lastDay: 19, keptMilestones: 0 }, bac_hung: { visits: 5, firstDay: 2, lastDay: 19, keptMilestones: 0 } };
    const body = document.createElement('div');
    document.body.append(body);
    const handle = renderTasksPanel(body, { dispatch: (cmd) => dispatch(s, cmd), getState: () => s, close: () => {} });
    body.querySelector<HTMLElement>('[data-fold="more"]')!.click();
    body.querySelector<HTMLElement>('[data-book="chi_hoa"] .regular-head')!.click();
    const old = body.querySelector<HTMLElement>(sel)!;
    old.focus();
    s.regulars.bac_hung!.visits += 1;
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    handle.update!(s);
    expect(old.isConnected).toBe(false);
    expect(document.activeElement).toBe(body.querySelector(sel));
    // The panel stays where the player reads.
    expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
    focus.mockRestore();
  });

  it('keeps the focus on the button of a friend when another friend brings an object', () => {
    const s = createNewGame('Quán 257', 'normal', 42);
    s.day = 20;
    const friend: NamedGuestVisits = { visits: 3, good: 3, item: 'latte', last: 'good', lastDay: 19, nextDay: 22 };
    s.namedGuests = { suong: { ...friend, gift: 1 }, thinh: friend };
    const body = document.createElement('div');
    document.body.append(body);
    const handle = renderTasksPanel(body, { dispatch: (cmd) => dispatch(s, cmd), getState: () => s, close: () => {} });
    body.querySelector<HTMLElement>('[data-fold="more"]')!.click();
    body.querySelector<HTMLElement>('[data-friend="suong"] .regular-head')!.click();
    const sel = '[data-friend="suong"] [data-action="object-away"]';
    const old = body.querySelector<HTMLElement>(sel)!;
    old.focus();
    s.namedGuests.thinh = { ...friend, gift: 1 };
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    handle.update!(s);
    expect(old.isConnected).toBe(false);
    expect(document.activeElement).toBe(body.querySelector(sel));
    expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
    focus.mockRestore();
  });
});

describe('texts', () => {
  it('the Daily Report names the object on its day, in both languages', () => {
    const s = createNewGame('Quán 257', 'normal', 42);
    dispatch(s, { type: 'apply_restock' });
    playDay(s);
    const lines = (over: Partial<NamedGuestVisits>): string => {
      s.namedGuests = { suong: memory({ gift: 1, lastDay: 1, ...over }) };
      s.today.guestGift = 'suong';
      const root = document.createElement('div');
      root.append(...renderSummary(s.lastReport!, false, { deltas: null, week: null, guests: reportGuests(s, 1) }));
      return root.querySelector('[data-block="guests"]')!.textContent!;
    };
    expect(lines({})).toBe('Chị Sương tặng quán chậu trầu bà. Sắp tới sẽ dẫn thêm một người.');
    expect(lines({ broughtFriend: true })).toBe('Chị Sương tặng quán chậu trầu bà.');
    setLocale('en');
    expect(lines({})).toBe('Suong gave the shop a pothos plant. Suong will bring someone soon.');
  });

  it('no text of an object has a number or a count', () => {
    for (const table of [viText, en] as Record<string, string>[]) {
      const texts = Object.entries(table).filter(([key]) => /^(data\.object|hud\.guest\.(suong|thinh|khue|luan|nguyet|triet)|hud\.toast\.guestGift|report\.guests\.gift|panels\.tasks\.(friends|object))/.test(key));
      expect(texts.length).toBeGreaterThanOrEqual(6 * 6 + 4 + 1 + 2 + 4);
      for (const [key, text] of texts) expect(text, key).not.toMatch(/[\d%+]/);
    }
  });
});
