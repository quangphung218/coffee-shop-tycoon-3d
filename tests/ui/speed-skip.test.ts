// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, SETTINGS_KEY, loadSettings, saveSettings } from '../../src/save/settings';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { dispatch as simDispatch, step } from '../../src/sim';
import { createNewGame, generateCandidates, withTraits } from '../../src/sim/state';
import type { GameState, StaffRole } from '../../src/sim/types';
import { uniformUnlockToast } from '../../src/ui/hud/events';
import { createHud, SKIP_LABEL } from '../../src/ui/hud/hud';
import { SKIP_OVERLAY_TEXT } from '../../src/ui/screens/game';
import { createSettings } from '../../src/ui/screens/settings';
import { createShell, type Shell } from '../../src/ui/screens/shell';

let shell: Shell | null = null;

afterEach(() => {
  shell?.dispose();
  shell = null;
  document.body.replaceChildren();
});

function boot(storage: StorageLike = createMemoryStorage()): { root: HTMLElement; shell: Shell; storage: StorageLike } {
  const root = document.createElement('div');
  document.body.append(root);
  shell = createShell({ root, storage, seed: () => 7 });
  return { root, shell, storage };
}

function staffedGame(roles: readonly StaffRole[] = ['barista', 'server', 'cleaner']): GameState {
  const s = createNewGame('Quán Tua', 'normal', 9);
  s.money = 1e9;
  if (roles.length > s.candidates.length) {
    s.candidates = withTraits(s.seed, generateCandidates(s, s.nextId, roles.length, 1));
    s.nextId += roles.length;
  }
  for (const role of roles) expect(simDispatch(s, { type: 'hire_staff', candidateId: s.candidates[0]!.id, role })).toBe(true);
  s.events = [];
  return s;
}

/** Every floor role covered, two Baristas: Tua with no reminder. */
const TWO_BARISTAS: readonly StaffRole[] = ['barista', 'barista', 'server', 'cleaner'];

function q<T extends Element = HTMLElement>(root: ParentNode, sel: string): T {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el;
}

const key = (code: string, k = code): void => {
  window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k }));
};

/** Frames of the loop in main.ts: skipFrame while skipping, then update and events. */
function frames(s: Shell, n: number): void {
  // A clock that moves 1 ms per read: a few chunks per frame, as on a slow phone.
  let t = 0;
  const now = (): number => t++;
  for (let i = 0; i < n; i++) {
    if (s.skipping) s.skipFrame(now);
    s.update();
    s.handleEvents(s.state!.events);
    s.state!.events = [];
  }
}

/** Starts a staffed game and opens the shop. */
function openDay(roles?: readonly StaffRole[]): { root: HTMLElement; shell: Shell; storage: StorageLike } {
  const b = boot();
  b.shell.startGame(staffedGame(roles));
  expect(b.shell.dispatch({ type: 'start_day' })).toBe(true);
  frames(b.shell, 1);
  return b;
}

describe('#132 HUD skip button', () => {
  function hudFor(state: GameState, onSkip = vi.fn()) {
    const hud = createHud({ dispatch: () => true, getState: () => state, onPause() {}, onSettings() {}, onResetCamera() {}, onSkip });
    document.body.append(hud.el);
    hud.el.hidden = false;
    hud.update(state);
    return { hud, btn: q<HTMLButtonElement>(hud.el, '[data-action="skip"]'), onSkip };
  }

  it('shows only while the shop is open', () => {
    const s = staffedGame(TWO_BARISTAS);
    const { hud, btn } = hudFor(s);
    expect(btn.hidden).toBe(true);
    simDispatch(s, { type: 'start_day' });
    hud.update(s);
    expect(btn.hidden).toBe(false);
    expect(btn.getAttribute('aria-disabled')).toBeNull();
    expect(btn.getAttribute('aria-label')).toBe(SKIP_LABEL);
    hud.dispose();
  });

  it('stays visible but aria-disabled with the reason as tooltip and name when a role has nobody', () => {
    const s = staffedGame(['barista', 'server']);
    simDispatch(s, { type: 'start_day' });
    const { hud, btn, onSkip } = hudFor(s);
    expect(btn.hidden).toBe(false);
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(btn.title).toBe(`${SKIP_LABEL}: Thiếu Dọn dẹp: cần người cho mọi vai mới tua được`);
    expect(btn.getAttribute('aria-label')).toBe(btn.title);
    btn.click();
    expect(onSkip).toHaveBeenCalledTimes(1);
    hud.dispose();
  });

  it('UX-602: day 1 with nobody hired is locked with the self-serve reason, drawn as locked', () => {
    const s = staffedGame([]);
    simDispatch(s, { type: 'start_day' });
    const { hud, btn } = hudFor(s);
    expect(btn.hidden).toBe(false);
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(btn.title).toBe(`${SKIP_LABEL}: Ngày 1 tự phục vụ; tua được khi đã có nhân viên`);
    expect(btn.getAttribute('aria-label')).toBe(btn.title);
    expect(q(btn, '.hud-skip-warn').hidden).toBe(true);
    hud.dispose();
  });

  it('one Barista with every role covered: live, marked "!", the reminder as tooltip and name', () => {
    const s = staffedGame();
    simDispatch(s, { type: 'start_day' });
    const { hud, btn, onSkip } = hudFor(s);
    expect(btn.getAttribute('aria-disabled')).toBeNull();
    expect(btn.hasAttribute('data-skip-warn')).toBe(true);
    expect(q(btn, '.hud-skip-warn').hidden).toBe(false);
    expect(btn.title).toBe(`${SKIP_LABEL}: Chỉ có 1 Pha chế: khi tua, khách chờ đồ uống lâu. Thuê Pha chế thứ hai ở Nhân viên`);
    expect(btn.getAttribute('aria-label')).toBe(btn.title);
    btn.click();
    expect(onSkip).toHaveBeenCalledTimes(1);
    hud.dispose();
  });

  it('drops the reminder once a second Barista is hired', () => {
    const s = staffedGame(['barista', 'server', 'cleaner', 'barista']);
    // Hired after opening: the watcher picks it up on the next update.
    const second = s.staff.pop()!;
    simDispatch(s, { type: 'start_day' });
    const { hud, btn } = hudFor(s);
    expect(btn.hasAttribute('data-skip-warn')).toBe(true);
    s.staff.push(second);
    hud.update(s);
    expect(btn.hasAttribute('data-skip-warn')).toBe(false);
    expect(q(btn, '.hud-skip-warn').hidden).toBe(true);
    expect(btn.getAttribute('aria-label')).toBe(SKIP_LABEL);
    hud.dispose();
  });

  it('brings the reminder back when the shop is down to one Barista again', () => {
    const s = staffedGame(TWO_BARISTAS);
    simDispatch(s, { type: 'start_day' });
    const { hud, btn } = hudFor(s);
    expect(btn.hasAttribute('data-skip-warn')).toBe(false);
    const second = s.staff.filter((m) => m.role === 'barista')[1]!;
    s.staff = s.staff.filter((m) => m !== second);
    hud.update(s);
    expect(btn.hasAttribute('data-skip-warn')).toBe(true);
    expect(btn.title).toContain('Chỉ có 1 Pha chế');
    hud.dispose();
  });

  it('is left out when no onSkip is given', () => {
    const s = staffedGame();
    simDispatch(s, { type: 'start_day' });
    const hud = createHud({ dispatch: () => true, getState: () => s, onPause() {}, onSettings() {}, onResetCamera() {} });
    hud.update(s);
    expect(q<HTMLButtonElement>(hud.el, '[data-action="skip"]').hidden).toBe(true);
    hud.dispose();
  });
});

describe('#132 skipping a day in the shell', () => {
  it('runs to the Daily Report behind the "Đang tua…" overlay, then hides it', () => {
    const { root, shell: s } = openDay();
    const overlay = q(root, '[data-skip-overlay]');
    expect(overlay.hidden).toBe(true);
    q<HTMLButtonElement>(s.hud.el, '[data-action="skip"]').click();
    expect(s.skipping).toBe(true);
    expect(overlay.hidden).toBe(false);
    expect(overlay.textContent).toContain(SKIP_OVERLAY_TEXT);
    frames(s, 5000);
    expect(s.state!.phase).toBe('report');
    expect(s.skipping).toBe(false);
    expect(overlay.hidden).toBe(true);
    expect(s.report.visible).toBe(true);
  });

  it('refuses with a toast naming the reason when a role has nobody', () => {
    const { shell: s } = openDay(['barista']);
    q<HTMLButtonElement>(s.hud.el, '[data-action="skip"]').click();
    expect(s.skipping).toBe(false);
    expect(s.toasts.el.textContent).toContain('Thiếu Phục vụ, Dọn dẹp');
  });

  it('ignores the speed, camera and serve keys while skipping', () => {
    const { shell: s } = openDay();
    const sent = vi.spyOn(s, 'dispatch');
    expect(s.startSkip()).toBe(true);
    const speed = s.state!.speed;
    for (const code of ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'KeyF', 'Home']) key(code);
    expect(s.state!.speed).toBe(speed);
    expect(s.state!.playerTasks).toEqual([]);
    expect(sent).not.toHaveBeenCalled();
  });

  it('keeps the skip through Pause: nothing runs while paused, Tiếp tục goes on to the report', () => {
    const { root, shell: s } = openDay();
    expect(s.startSkip()).toBe(true);
    frames(s, 2);
    key('Escape', 'Escape');
    expect(s.screen).toBe('pause');
    const minute = s.state!.minute;
    frames(s, 20);
    expect(s.state!.minute).toBe(minute);
    expect(s.skipping).toBe(true);
    // The pause screen comes after the overlay in the DOM, so it paints on top and takes the clicks.
    const overlay = q(root, '[data-skip-overlay]');
    const pause = q(root, '.ui-screen:not([hidden])');
    expect(overlay.compareDocumentPosition(pause) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    key('Escape', 'Escape');
    expect(s.screen).toBeNull();
    frames(s, 5000);
    expect(s.state!.phase).toBe('report');
    expect(s.skipping).toBe(false);
  });

  it('drops the skip when the run leaves for the menu; the next run does not skip', () => {
    const { root, shell: s } = openDay();
    expect(s.startSkip()).toBe(true);
    s.showMenu();
    expect(s.skipping).toBe(false);
    expect(q(root, '[data-skip-overlay]').hidden).toBe(true);
    s.startGame(staffedGame());
    expect(s.skipping).toBe(false);
    expect(s.dispatch({ type: 'start_day' })).toBe(true);
    const minute = s.state!.minute;
    s.skipFrame(() => 0);
    expect(s.state!.minute).toBe(minute);
  });

  it('a new game started mid-skip clears it too', () => {
    const { shell: s } = openDay();
    expect(s.startSkip()).toBe(true);
    s.startGame(staffedGame());
    expect(s.skipping).toBe(false);
  });

  it('ends the skip if the day is over by other means (the shop closed under it)', () => {
    const { shell: s } = openDay();
    expect(s.startSkip()).toBe(true);
    while (s.state!.phase !== 'report') step(s.state!, 1);
    s.update();
    expect(s.skipping).toBe(false);
  });
});

describe('#132 8x speed', () => {
  it('Digit4 sets 8x and keeps it as the next run’s speed', () => {
    const { shell: s, storage } = openDay();
    key('Digit4', '4');
    expect(s.state!.speed).toBe(8);
    expect(loadSettings(storage).gameSpeed).toBe(8);
  });

  it('settings keep 8x and still repair other speeds', () => {
    const storage = createMemoryStorage();
    expect(saveSettings({ ...DEFAULT_SETTINGS, gameSpeed: 8 }, storage)).toBe(true);
    expect(loadSettings(storage).gameSpeed).toBe(8);
    storage.setItem(SETTINGS_KEY, JSON.stringify({ gameSpeed: 16 }));
    expect(loadSettings(storage).gameSpeed).toBe(DEFAULT_SETTINGS.gameSpeed);
  });

  it('Settings offers 8x and marks it when that is the speed', () => {
    const screen = createSettings(createMemoryStorage(), { ...DEFAULT_SETTINGS, gameSpeed: 8 }, { onChange: vi.fn(), onBack: vi.fn() });
    document.body.append(screen.el);
    screen.onShow?.();
    const radios = [...screen.el.querySelectorAll<HTMLInputElement>('input[data-setting="speed"]')];
    expect(radios.map((r) => r.value)).toEqual(['1', '2', '4', '8']);
    expect(radios.find((r) => r.checked)?.value).toBe('8');
  });
});

describe('#162 Tua in the pause sheet (game.ts buildPause: skip, onSkip)', () => {
  function pauseOf(root: HTMLElement): HTMLElement {
    key('Escape', 'Escape');
    return q(root, '.ui-screen:not([hidden])');
  }

  it('resumes and runs to the Daily Report behind the overlay', () => {
    const { root, shell: s } = openDay(TWO_BARISTAS);
    const pause = pauseOf(root);
    expect(s.screen).toBe('pause');
    expect(q(pause, '.pause-skip').hidden).toBe(false);
    expect(q(pause, '[data-skip-reason]').hidden).toBe(true);
    expect(q(pause, '[data-skip-warn]').hidden).toBe(true);
    q<HTMLButtonElement>(pause, '[data-action="pause-skip"]').click();
    expect(s.screen).toBeNull();
    expect(s.skipping).toBe(true);
    expect(q(root, '[data-skip-overlay]').hidden).toBe(false);
    frames(s, 5000);
    expect(s.state!.phase).toBe('report');
    expect(s.skipping).toBe(false);
  });

  it('says why when a role has nobody, and the press does nothing', () => {
    const { root, shell: s } = openDay(['barista']);
    const pause = pauseOf(root);
    const btn = q<HTMLButtonElement>(pause, '[data-action="pause-skip"]');
    const reason = q(pause, '[data-skip-reason]');
    expect(reason.hidden).toBe(false);
    expect(reason.textContent).toContain('Thiếu Phục vụ, Dọn dẹp');
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(btn.getAttribute('aria-describedby')).toBe(reason.id);
    btn.click();
    expect(s.screen).toBe('pause');
    expect(s.skipping).toBe(false);
  });

  it('one Barista: the reminder under a button that still skips', () => {
    const { root, shell: s } = openDay();
    const pause = pauseOf(root);
    const btn = q<HTMLButtonElement>(pause, '[data-action="pause-skip"]');
    const warn = q(pause, '[data-skip-warn]');
    expect(warn.hidden).toBe(false);
    expect(warn.textContent).toBe('Chỉ có 1 Pha chế: khi tua, khách chờ đồ uống lâu. Thuê Pha chế thứ hai ở Nhân viên');
    expect(q(pause, '[data-skip-reason]').hidden).toBe(true);
    expect(btn.getAttribute('aria-disabled')).toBeNull();
    expect(btn.getAttribute('aria-describedby')).toBe(warn.id);
    btn.click();
    expect(s.screen).toBeNull();
    expect(s.skipping).toBe(true);
  });

  it('UX-602: day 1 with nobody hired says it is a self-serve day', () => {
    const { root, shell: s } = openDay([]);
    expect(s.state!.day).toBe(1);
    const pause = pauseOf(root);
    const btn = q<HTMLButtonElement>(pause, '[data-action="pause-skip"]');
    expect(q(pause, '[data-skip-reason]').textContent).toBe('Ngày 1 tự phục vụ; tua được khi đã có nhân viên');
    expect(q(pause, '[data-skip-warn]').hidden).toBe(true);
    expect(btn.getAttribute('aria-disabled')).toBe('true');
  });

  it('is left out before the shop opens', () => {
    const { root, shell: s } = boot();
    s.startGame(staffedGame());
    frames(s, 1);
    expect(s.state!.phase).toBe('preparation');
    expect(q(pauseOf(root), '.pause-skip').hidden).toBe(true);
  });
});

describe('#166 a uniform unlocked on the day\'s last tick', () => {
  it('keeps its toast when the day-end clear closes the day\'s toasts', () => {
    const { shell: s } = openDay();
    s.toasts.show({ level: 'info', title: 'Tin trong ngày' });
    s.handleEvents([
      { type: 'level_up', level: 3, unlocks: { menu: [], upgrades: [], tools: [] } },
      { type: 'dayEnded', day: 1 },
    ]);
    const text = s.toasts.el.textContent ?? '';
    expect(text).not.toContain('Tin trong ngày');
    expect(s.toasts.el.querySelector('.toast')).not.toBeNull();
    expect(text).toContain(uniformUnlockToast({ type: 'level_up', level: 3, unlocks: { menu: [], upgrades: [], tools: [] } })!.title);
  });
});
