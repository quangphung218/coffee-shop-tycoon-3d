// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STAFF_NAMES, NAMED_GUEST_NAMES, NAMED_REGULARS } from '../../src/i18n/personNames';
import { createNewGame } from '../../src/sim/state';
import type { Customer, GameEvent, GameState, NamedGuestId, NamedGuestVisits } from '../../src/sim/types';
import { namedGuestName } from '../../src/ui/core/guestNames';
import { setLocale } from '../../src/ui/core/i18n';
import { GUEST_LINE_MS, createGuestTags, guestLineText, placeOffsets, taggedGuests, type LocateGuest, type PlacedTag } from '../../src/ui/hud/guestTags';
import { renderSummary, reportGuests } from '../../src/ui/report/report';
import { createMemoryStorage } from '../../src/save/storage';
import { registerPrepPanels } from '../../src/ui/panels';
import { createShell, type Shell } from '../../src/ui/screens/shell';
import { playDay } from '../integration/helpers';
import { dispatch } from '../../src/sim/index';

afterEach(() => {
  setLocale('vi');
  document.body.replaceChildren();
});

const memory = (over: Partial<NamedGuestVisits> = {}): NamedGuestVisits => ({ visits: 1, good: 1, item: 'latte', last: 'good', lastDay: 1, nextDay: 2, ...over });
const customer = (id: number, guestId?: NamedGuestId): Customer => ({ id, guestId, state: 'queueing', pos: { x: 0, z: 0 }, target: null, patience: 40, maxPatience: 40, order: 'latte', tableId: null, timer: 0, look: 0 });
const arrived = (customerId: number, guestId: NamedGuestId, line: Extract<GameEvent, { type: 'named_guest_arrived' }>['line'] = 'good') => ({ type: 'named_guest_arrived', customerId, guestId, line, itemId: 'latte' }) as const;

function shop(guests: GameState['namedGuests'], customers: Customer[], day = 2): GameState {
  const s = createNewGame('Quán 246', 'normal', 42);
  Object.assign(s, { day, namedGuests: guests, customers });
  return s;
}

function mount(locate: LocateGuest = () => ({ x: 200, y: 200 })) {
  let time = 0;
  const tags = createGuestTags(locate, () => time);
  document.body.append(...tags.els);
  const shown = (selector: string): string[] => [...document.querySelectorAll<HTMLElement>(selector)].filter((e) => !e.hidden).map((e) => e.textContent ?? '');
  return { tags, shown, wait: (ms: number) => void (time += ms) };
}

describe('names (#246)', () => {
  it('shows the form of address in Vietnamese and the bare name in English', () => {
    expect(namedGuestName('suong')).toBe('Chị Sương');
    setLocale('en');
    expect((['suong', 'thinh', 'khue', 'luan', 'nguyet', 'triet'] as const).map(namedGuestName)).toEqual(['Suong', 'Thinh', 'Khue', 'Luan', 'Nguyet', 'Triet']);
  });

  it('shares no name with the Sổ khách quen or the staff pool', () => {
    const taken = [...STAFF_NAMES, ...Object.values(NAMED_REGULARS).map((r) => r.given)];
    for (const { given } of Object.values(NAMED_GUEST_NAMES)) expect(taken).not.toContain(given);
  });
});

describe('name tags', () => {
  it('names a guest who came back, not one on the first visit or a stranger', () => {
    const s = shop({ suong: memory(), thinh: memory({ lastDay: 2, nextDay: 3 }), luan: memory({ visits: 2, lastDay: 2, nextDay: 4 }) }, [customer(1, 'suong'), customer(2, 'thinh'), customer(3, 'luan'), customer(4, 'khue'), customer(5)]);
    expect(taggedGuests(s).map((c) => c.id)).toEqual([1, 3]);
  });

  it('shows the name, and a thumb on green for a friend of the shop', () => {
    const { tags, shown } = mount();
    tags.update(shop({ suong: memory(), luan: memory({ visits: 3, good: 3 }) }, [customer(1, 'suong'), customer(2, 'luan')]), false);
    expect(shown('.guest-tag')).toEqual(['Chị Sương', 'Anh Luân']);
    expect([...document.querySelectorAll('.guest-tag')].map((e) => e.classList.contains('is-friend'))).toEqual([false, true]);
    expect(document.querySelectorAll('.guest-tag.is-friend [data-icon="i-thumb-up"]')).toHaveLength(1);
  });

  it('hides under a screen, off the view and once the guest is gone', () => {
    const { tags, shown } = mount((target) => (target.kind === 'customer' && target.id === 2 ? null : { x: 200, y: 200 }));
    const s = shop({ suong: memory(), luan: memory() }, [customer(1, 'suong'), customer(2, 'luan')]);
    tags.update(s, false);
    expect(shown('.guest-tag')).toEqual(['Chị Sương']);
    tags.update(s, true);
    expect(shown('.guest-tag')).toEqual([]);
    tags.update({ ...s, customers: [] }, false);
    expect(shown('.guest-tag')).toEqual([]);
  });

  const at = (tag: PlacedTag, o: { lift: number; shift: number }) => ({ left: tag.x - o.shift - tag.width, right: tag.x - o.shift, top: tag.y - o.lift - tag.height, bottom: tag.y - o.lift });
  const hit = (a: ReturnType<typeof at>, b: ReturnType<typeof at>): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

  it('lifts only the upper one of two tags that touch, and leaves tags alone that do not', () => {
    const box = (x: number, y: number, height = 20): PlacedTag => ({ x, y, width: 70, height });
    const lifts = (...tags: PlacedTag[]) => placeOffsets(tags, []).map((o) => [o.lift, o.shift]);
    expect(lifts(box(200, 290), box(180, 300))).toEqual([[10, 0], [0, 0]]);
    expect(lifts(box(180, 300), box(200, 290))).toEqual([[0, 0], [10, 0]]);
    expect(lifts(box(200, 300), box(200, 300))).toEqual([[0, 0], [20, 0]]);
    expect(lifts(box(200, 290), box(100, 300))).toEqual([[0, 0], [0, 0]]);
    expect(lifts(box(200, 270), box(180, 300))).toEqual([[0, 0], [0, 0]]);
  });

  it('takes the nearest free place: left of a bubble, over it, or right of it at the edge of the screen', () => {
    const tag: PlacedTag = { x: 200, y: 300, width: 70, height: 20 };
    const box = (left: number, top = 285, bottom = 400) => ({ left, right: left + 40, top, bottom });
    const one = (t: PlacedTag, ...boxes: ReturnType<typeof box>[]) => placeOffsets([t], boxes, 360)[0];
    expect(one(tag)).toEqual({ lift: 0, shift: 0 });
    expect(one(tag, box(200))).toEqual({ lift: 0, shift: 0 });
    expect(one(tag, box(190, 200))).toEqual({ lift: 0, shift: 10 });
    expect(one(tag, box(150))).toEqual({ lift: 15, shift: 0 });
    // Bubbles up to the top of the screen, no room to the left (#277, 360 × 640).
    expect(one({ ...tag, x: 99 }, box(60, 0))).toEqual({ lift: 0, shift: 99 - 170 });
    // Nowhere at all: it stays.
    expect(one({ ...tag, x: 99 }, { left: 0, right: 360, top: 0, bottom: 640 })).toEqual({ lift: 0, shift: 0 });
  });

  it('covers no bubble and no other tag at any turn and zoom, anywhere on the screen', () => {
    const bubble = (x: number, y: number, m: number) => ({ left: Math.floor(x - 0.54 * m), right: Math.ceil(x + 0.3 * m), top: y, bottom: Math.ceil(y + 0.63 * m) });
    const width = 70;
    for (const m of [30, 60, 110]) for (const x0 of [20, 99, 200, 340]) for (let deg = 0; deg < 360; deg += 9) {
      const line = Array.from({ length: 6 }, (_, i) => ({ x: Math.round(x0 + Math.cos((deg * Math.PI) / 180) * 0.6 * m * i), y: Math.round(320 + Math.sin((deg * Math.PI) / 180) * 0.4 * m * i) }));
      const boxes = line.map((p) => bubble(p.x, p.y, m));
      const seen = line.filter((p) => p.x > 0 && p.x < 360 && p.y > 0 && p.y < 640);
      for (let i = 0; i < seen.length; i++) for (let j = i + 1; j < seen.length; j++) {
        const two = [seen[i]!, seen[j]!].map((p) => ({ x: Math.max(p.x, width), y: p.y, width, height: 20 }));
        const rects = placeOffsets(two, boxes, 360).map((o, k) => at(two[k]!, o));
        const where = `${m} px a metre, from ${x0}, ${deg}°, places ${i + 1} and ${j + 1}`;
        expect(hit(rects[0]!, rects[1]!), where).toBe(false);
        for (const r of rects) {
          expect(boxes.some((b) => hit(r, b)), where).toBe(false);
          expect(r.left >= 0 && r.right <= 360 && r.top >= 0, where).toBe(true);
        }
      }
    }
  });

  it('reads the size again when Nunito takes over in the shop', () => {
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(70);
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(20);
    try {
      const { tags } = mount(() => ({ x: 30, y: 200, perMetre: 50 }));
      const el = document.querySelector<HTMLElement>('.guest-tag')!;
      const s = shop({ suong: memory() }, [customer(1, 'suong')]);
      tags.update(s, false);
      const before = parseFloat(el.style.left);
      width.mockReturnValue(74);
      document.documentElement.classList.add('nunito-late');
      tags.update(s, false);
      // At the left edge of the screen the tag's right end is its width away.
      expect(parseFloat(el.style.left) - before).toBe(4);
    } finally {
      document.documentElement.classList.remove('nunito-late');
      width.mockRestore();
      height.mockRestore();
    }
  });

  it('reads the bubbles of the others in line from the scene', () => {
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(70);
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(20);
    try {
      const next = customer(2);
      const { tags } = mount((target) => (target.kind !== 'customer' ? null : target.id === 1 ? { x: 200, y: 200, perMetre: 50 } : { x: 205, y: 185, perMetre: 50 }));
      const el = document.querySelector<HTMLElement>('.guest-tag')!;
      tags.update(shop({ suong: memory() }, [customer(1, 'suong'), next]), false);
      // Over the other one's bubble, which starts at 185: nearer than 178, the left edge of the face.
      expect([el.style.left, el.style.top, el.hasAttribute('data-lift')]).toEqual(['200px', '185px', true]);
      // At a table there is nothing over the head.
      next.state = 'drinking';
      tags.update(shop({ suong: memory() }, [customer(1, 'suong'), next]), false);
      expect([el.style.left, el.style.top, el.hasAttribute('data-lift')]).toEqual(['200px', '200px', false]);
    } finally {
      width.mockRestore();
      height.mockRestore();
    }
  });
});

describe('the line at the door', () => {
  it.each([
    ['good', 'Latte hôm trước ngon lắm!', 'The Latte last time was great!'],
    ['wait', 'Lần trước chờ hơi lâu đấy.', 'I waited quite a while last time.'],
    ['sold_out', 'Lần trước quán hết Latte rồi.', 'You were out of Latte last time.'],
    ['friend', 'Hôm nay dẫn thêm bạn tới đây!', 'I brought a friend today!'],
  ] as const)('%s', (line, vi, en) => {
    expect(guestLineText(line, 'latte', 'suong')).toBe(vi);
    setLocale('en');
    expect(guestLineText(line, 'latte', 'suong')).toBe(en);
  });

  it('two guests speak one after the other, 4 seconds each, then only the names stay', () => {
    const { tags, shown, wait } = mount();
    const s = shop({ suong: memory(), luan: memory() }, [customer(1, 'suong'), customer(2, 'luan')]);
    tags.onArrive(arrived(1, 'suong'));
    tags.onArrive(arrived(2, 'luan', 'wait'));
    tags.update(s, false);
    expect(shown('.guest-line')).toEqual(['Chị SươngLatte hôm trước ngon lắm!']);
    expect(shown('.guest-tag')).toEqual(['Anh Luân']);
    wait(GUEST_LINE_MS - 1);
    tags.update(s, false);
    expect(shown('.guest-line')[0]).toContain('Chị Sương');
    wait(1);
    tags.update(s, false);
    expect(shown('.guest-line')).toEqual(['Anh LuânLần trước chờ hơi lâu đấy.']);
    wait(GUEST_LINE_MS);
    tags.update(s, false);
    expect(shown('.guest-line')).toEqual([]);
    expect(shown('.guest-tag')).toEqual(['Chị Sương', 'Anh Luân']);
  });

  it('keeps its time while a screen covers the shop, and changes language', () => {
    const { tags, shown, wait } = mount();
    const s = shop({ suong: memory() }, [customer(1, 'suong')]);
    tags.onArrive(arrived(1, 'suong'));
    tags.update(s, false);
    tags.update(s, true);
    expect(shown('.guest-line')).toEqual([]);
    wait(60_000);
    setLocale('en');
    tags.relabel();
    tags.update(s, false);
    expect(shown('.guest-line')).toEqual(['SuongThe Latte last time was great!']);
  });

  it('a guest who left, or a day that ended, says nothing more', () => {
    const { tags, shown } = mount();
    const s = shop({ suong: memory() }, [customer(1, 'suong')]);
    tags.onArrive(arrived(9, 'thinh'));
    tags.onArrive(arrived(1, 'suong'));
    tags.update(s, false);
    expect(shown('.guest-line')[0]).toContain('Chị Sương');
    tags.reset();
    tags.update(s, false);
    expect(shown('.guest-line')).toEqual([]);
  });
});

describe('in the game', () => {
  let shell: Shell | null = null;
  afterEach(() => {
    shell?.dispose();
    shell = null;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ['a phone', true, false],
    ['a desktop', false, true],
  ])('%s: with a panel open the line is shown: %s → %s', (_name, isPhone, shownBehind) => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: isPhone && q === '(max-width: 640px)', addEventListener() {}, removeEventListener() {} }));
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    registerPrepPanels();
    const root = document.createElement('div');
    document.body.append(root);
    shell = createShell({ root, storage: createMemoryStorage(), seed: () => 7, locateGuest: () => ({ x: 200, y: 200 }) });
    const game = shell;
    const s = shop({ suong: memory() }, []);
    dispatch(s, { type: 'start_day' });
    s.customers = [customer(900, 'suong')];
    game.startGame(s);
    const line = root.querySelector<HTMLElement>('.guest-line')!;
    game.handleEvents([arrived(900, 'suong')]);
    game.update();
    expect(line.hidden).toBe(false);
    game.hud.openPanel('inventory');
    expect(game.hud.openPanelId).toBe('inventory');
    game.update();
    expect(!line.hidden).toBe(shownBehind);
    now += GUEST_LINE_MS + 1;
    game.update();
    game.hud.closePanel();
    game.update();
    // Behind a phone's panel the 4 seconds had not begun to run out; beside a desktop panel they are over.
    expect(!line.hidden).toBe(isPhone);
  });
});

describe('the Daily Report', () => {
  const lines = (guests: GameState['namedGuests'], day = 4): string[] => {
    const s = createNewGame('Quán 246', 'normal', 42);
    dispatch(s, { type: 'apply_restock' });
    playDay(s);
    const root = document.createElement('div');
    root.append(...renderSummary(s.lastReport!, false, { deltas: null, week: null, guests: reportGuests({ namedGuests: guests, today: s.today }, day) }));
    return [...root.querySelectorAll('[data-block="guests"] p')].map((p) => p.textContent ?? '');
  };

  it('promises tomorrow only when the guest is booked for tomorrow', () => {
    const guests = { suong: memory({ lastDay: 4, nextDay: 5 }), luan: memory({ lastDay: 4, nextDay: 7, item: 'americano' }) };
    expect(lines(guests)).toEqual(['Chị Sương thích Latte, mai quay lại.', 'Anh Luân thích Americano, sẽ quay lại.']);
    setLocale('en');
    expect(lines(guests)).toEqual(['Suong liked Latte, back tomorrow.', 'Luan liked Americano, back soon.']);
  });

  it('says once that a guest became a friend of the shop', () => {
    expect(lines({ thinh: memory({ visits: 3, good: 3, lastDay: 4, nextDay: 6 }) })).toEqual(['Bác Thịnh đã thành bạn của quán. Sắp tới sẽ dẫn thêm một người.']);
    expect(lines({ thinh: memory({ visits: 4, good: 4, lastDay: 4, nextDay: 6, item: 'espresso' }) })).toEqual(['Bác Thịnh thích Espresso, sẽ quay lại.']);
    setLocale('en');
    expect(lines({ thinh: memory({ visits: 3, good: 3, lastDay: 4, nextDay: 6 }) })).toEqual(['Thinh is now a friend of the shop. Thinh will bring someone soon.']);
  });

  it('says gently that a bad visit is not the last one', () => {
    const guests = { suong: memory({ lastDay: 4, last: 'wait', nextDay: 8 }), thinh: memory({ lastDay: 4, last: 'sold_out', item: 'espresso', nextDay: 9 }) };
    expect(lines(guests)).toEqual(['Chị Sương chờ hơi lâu, vài hôm nữa sẽ ghé lại.', 'Bác Thịnh tới lúc quán hết Espresso, vài hôm nữa sẽ ghé lại.']);
    setLocale('en');
    expect(lines(guests)).toEqual(['Suong had a long wait, back in a few days.', 'Thinh found no Espresso left, back in a few days.']);
  });

  it('adds no line for a guest of another day', () => {
    expect(lines({ thinh: memory({ lastDay: 3, nextDay: 5 }) })).toEqual([]);
    expect(lines(undefined)).toEqual([]);
  });

  it('day 1 played well promises Sương for tomorrow', () => {
    const s = createNewGame('Quán 246', 'normal', 42);
    dispatch(s, { type: 'apply_restock' });
    playDay(s);
    expect(reportGuests(s, s.lastReport!.day)).toEqual([{ id: 'suong', item: s.namedGuests!.suong!.item, next: 'tomorrow' }]);
  });
});
