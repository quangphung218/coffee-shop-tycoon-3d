// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { dispatch, step } from '../../src/sim';
import { loadGame, saveGame } from '../../src/save/save';
import { createNewGame } from '../../src/sim/state';
import { createMemoryStorage } from '../../src/save/storage';
import { createShell, type Shell } from '../../src/ui/screens/shell';
import { ANGRY_HINT, ANGRY_HINT_DAY1 } from '../../src/ui/screens/game';
import { openTaskCount } from '../../src/ui/panels';
import { dayTasks } from '../../src/ui/panels/tasks';
import { SERVE_HINT_KEY, SERVE_HINT_TEXT } from '../../src/ui/hud/serveHints';

// UX-501: day 1 teaches self-service. Before the first four serving lessons
// are done, nothing pushes the player to hire (open question, Việc, first
// walkout toast, the hire tip of #239), and the serving lessons keep running
// when the player hires someone anyway.

const FRAME = 1 / 60;
let shell: Shell | null = null;

afterEach(() => {
  shell?.dispose();
  shell = null;
  document.body.replaceChildren();
});

function boot(storage = createMemoryStorage()): Shell {
  const root = document.createElement('div');
  document.body.append(root);
  shell = createShell({ root, storage, seed: () => 7, locateHint: () => ({ x: 100, y: 200 }) });
  return shell;
}

function frame(s: Shell): void {
  step(s.state!, FRAME);
  s.update();
  s.handleEvents(s.state!.events);
  s.state!.events = [];
}

describe('UX-501 Việc on day 1', () => {
  it('day 1 with no staff: the staff task is done and says you serve yourself (#163)', () => {
    const s = createNewGame('Quán Một', 'normal', 7);
    const staff = dayTasks(s).find((t) => t.id === 'staff')!;
    expect(staff.done).toBe(true);
    expect(staff.detail).toBe('Hôm nay bạn tự phục vụ.');
    expect(dayTasks(s).filter((t) => !t.done).map((t) => t.id)).not.toContain('staff');
  });

  it('#165: Chơi tự do on day 1 says hiring is open now, never "từ ngày 2"', () => {
    const s = createNewGame('Quán Tự Do', 'normal', 7, { sandbox: true });
    const staff = dayTasks(s).find((t) => t.id === 'staff')!;
    expect(staff.done).toBe(true);
    expect(staff.detail).toBe('Hôm nay bạn tự phục vụ. Chơi tự do cho tuyển ngay ở Nhân viên.');
    expect(staff.detail).not.toMatch(/ngày 2/);
    expect(dayTasks(createNewGame('Quán Một', 'normal', 7)).find((t) => t.id === 'staff')!.detail).not.toMatch(/ngày 2/);
  });

  it('day 2 with no staff: the staff task is open again and asks for a Pha chế', () => {
    const s = createNewGame('Quán Hai', 'normal', 7);
    s.day = 2;
    const staff = dayTasks(s).find((t) => t.id === 'staff')!;
    expect(staff.done).toBe(false);
    expect(staff.detail).toContain('Tuyển ít nhất một Pha chế');
    expect(openTaskCount(s)).toBeGreaterThan(0);
  });
});

describe('UX-501 serving lessons with staff on day 1', () => {
  it('a barista hired on day 1 does not turn the lessons off', () => {
    const s = boot();
    const game = createNewGame('Quán Thuê', 'normal', 7);
    s.startGame(game);
    expect(s.dispatch({ type: 'hire_staff', candidateId: game.candidates[0]!.id, role: 'barista' })).toBe(true);
    s.hud.el.querySelector<HTMLButtonElement>('header.hud [data-action="open"]')!.click();
    expect(s.state!.phase).not.toBe('preparation');
    const hint = document.querySelector<HTMLElement>('.serve-hint')!;
    const seen = new Set<string>();
    const end = s.state!.minute + 120;
    while (s.state!.minute < end && seen.size === 0) {
      frame(s);
      if (!hint.hidden) seen.add(hint.textContent ?? '');
    }
    // #238: the Barista takes the order and brews, so the first lesson is the drink left to carry.
    expect([...seen]).toEqual([SERVE_HINT_TEXT.serve]);
  });

  it('the "hire a server" pill waits for the first four lessons on day 1 (#239)', () => {
    const pillAt = (lessons: string): boolean => {
      shell?.dispose();
      document.body.replaceChildren();
      const storage = createMemoryStorage();
      storage.setItem(SERVE_HINT_KEY, lessons);
      const s = boot(storage);
      const game = createNewGame('Quán Bưng', 'normal', 7);
      dispatch(game, { type: 'hire_staff', candidateId: game.candidates[0]!.id, role: 'barista' });
      s.startGame(game);
      s.hud.el.querySelector<HTMLButtonElement>('header.hud [data-action="open"]')!.click();
      const pill = document.querySelector<HTMLElement>('.carry-hint')!;
      while (s.state!.minute < 10 * 60) {
        frame(s);
        if (!pill.hidden) return true;
      }
      return false;
    };
    expect(pillAt('')).toBe(false);
    expect(pillAt('order,brew,serve,collect')).toBe(true);
  });

  it('a day-1 save that already has a barista still gets the lessons when loaded', () => {
    const storage = createMemoryStorage();
    const saved = createNewGame('Quán Nạp', 'normal', 7);
    expect(dispatch(saved, { type: 'hire_staff', candidateId: saved.candidates[0]!.id, role: 'barista' })).toBe(true);
    expect(saveGame(saved, '1', storage, 1000).ok).toBe(true);
    const loaded = loadGame('1', storage);
    if (!loaded.ok) throw new Error(loaded.error.message);
    expect(loaded.value.day).toBe(1);
    expect(loaded.value.staff.length).toBeGreaterThan(0);

    const s = boot();
    s.startGame(loaded.value);
    s.hud.el.querySelector<HTMLButtonElement>('header.hud [data-action="open"]')!.click();
    expect(s.state!.phase).not.toBe('preparation');
    const hint = document.querySelector<HTMLElement>('.serve-hint')!;
    let seen = '';
    const end = s.state!.minute + 120;
    while (s.state!.minute < end && !seen) {
      frame(s);
      if (!hint.hidden) seen = hint.textContent ?? '';
    }
    expect(seen).toBe(SERVE_HINT_TEXT.serve);
  });
});

describe('UX-501 first walkout toast', () => {
  const texts = (s: Shell): string[] => [...s.toasts.el.querySelectorAll('.toast')].map((t) => t.textContent ?? '');

  it('nothing says hire until the first four lessons are done, on a day-1 morning left to itself', () => {
    // Three of the four learned, and the fifth: the closest a player gets without the tip.
    const storage = createMemoryStorage();
    storage.setItem(SERVE_HINT_KEY, 'order,brew,serve,clean');
    const s = boot(storage);
    s.startGame(createNewGame('Quán Tự Phục Vụ', 'normal', 7));
    s.hud.el.querySelector<HTMLButtonElement>('header.hud [data-action="open"]')!.click();
    const said = new Set<string>();
    while (s.state!.minute < 13 * 60) {
      frame(s);
      for (const text of texts(s)) said.add(text);
      for (const el of document.querySelectorAll<HTMLElement>('.serve-hint, .walkout-count')) if (!el.hidden) said.add(el.textContent ?? '');
      if (said.size > 0) s.toasts.clear();
    }
    expect(said.size).toBeGreaterThan(0);
    expect([...said].filter((x) => /thuê|tuyển|ứng viên/i.test(x))).toEqual([]);
  });

  it('day 1 says tap the customer, never hire; day 2 then gets the hire line once', () => {
    const s = boot();
    s.startGame(createNewGame('Quán Giận', 'normal', 7));
    s.handleEvents([{ type: 'angry', customerId: 1 }]);
    expect(texts(s)[0]).toContain(ANGRY_HINT_DAY1);
    expect(texts(s)[0]).not.toMatch(/thuê|tuyển/i);
    s.toasts.clear();
    s.state!.day = 2;
    s.handleEvents([{ type: 'angry', customerId: 2 }]);
    expect(texts(s).filter((t) => t.includes(ANGRY_HINT))).toHaveLength(1);
  });
});
