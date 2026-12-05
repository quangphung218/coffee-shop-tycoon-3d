// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SAVE_VERSION, saveGame, saveKey, type SaveSlot } from '../../src/save/save';
import { DEFAULT_SETTINGS, saveSettings } from '../../src/save/settings';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { step } from '../../src/sim';
import { scoreWeek } from '../../src/sim/week';
import { WEEK_LENGTH } from '../../src/sim/data/week';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { createShell, type Shell } from '../../src/ui/screens/shell';

/**
 * The save class of bugs (#83–#85): a run is never lost or overwritten
 * without the player being told. Two shells on one storage stand for two tabs
 * of the same browser.
 */

const shells: Shell[] = [];
afterEach(() => {
  for (const s of shells.splice(0)) s.dispose();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function tab(storage: StorageLike): { root: HTMLElement; shell: Shell } {
  const root = document.createElement('div');
  document.body.append(root);
  const shell = createShell({ root, storage, settings: { ...DEFAULT_SETTINGS }, seed: () => 7 });
  shells.push(shell);
  return { root, shell };
}

function button(root: ParentNode, text: string): HTMLButtonElement {
  const b = [...root.querySelectorAll<HTMLButtonElement>('button')].find((x) => x.textContent?.includes(text) && !x.closest('[hidden]'));
  if (!b) throw new Error(`no button "${text}"`);
  return b;
}

function newRun(root: HTMLElement, name: string): void {
  button(root, 'Ván mới').click();
  const input = root.querySelector<HTMLInputElement>('.ui-screen:not([hidden]) input[type="text"]')!;
  input.value = name;
  root.querySelector<HTMLFormElement>('.ui-screen:not([hidden]) form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

/** Ends day `day` of the tab's run (state.day set to it), as the frame loop would. */
function endDay(shell: Shell, day: number): void {
  shell.state!.day = day;
  vi.setSystemTime(Date.now() + 60_000);
  shell.handleEvents([{ type: 'dayEnded', day }]);
}

function slot(storage: StorageLike, s: SaveSlot): { shopName: string; day: number; minute: number } | null {
  const text = storage.getItem(saveKey(s));
  if (text === null) return null;
  const { state } = JSON.parse(text) as { state: GameState };
  return { shopName: state.shopName, day: state.day, minute: state.minute };
}

function allSlots(storage: StorageLike): string[] {
  return (['auto', '1', '2', '3'] as const).flatMap((s) => {
    const v = slot(storage, s);
    return v ? [`${v.shopName}@${v.day}`] : [];
  });
}

const toastText = (root: HTMLElement): string => root.querySelector('.toasts')?.textContent ?? '';

describe('#83 two tabs and the autosave slot', () => {
  it('issue steps: tab A ending day 2 after tab B took the slot keeps Quán B and says so', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
    const storage = createMemoryStorage();
    const a = tab(storage);
    newRun(a.root, 'Quán A');
    endDay(a.shell, 1);
    const b = tab(storage);
    newRun(b.root, 'Quán B');
    endDay(b.shell, 1);
    expect(allSlots(storage)).toEqual(['Quán B@1', 'Quán A@1']);
    endDay(b.shell, 2);
    endDay(a.shell, 2);
    // Quán B's two days are still somewhere, and tab A was told.
    expect(allSlots(storage)).toContain('Quán B@2');
    expect(allSlots(storage)).toContain('Quán A@2');
    expect(toastText(a.root)).toMatch(/tab khác/);
  });

  /** Two tabs that both pressed Tiếp tục on the same day-5 autosave. */
  function twoTabsOfOneRun(): { storage: StorageLike; a: ReturnType<typeof tab>; b: ReturnType<typeof tab> } {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
    const storage = createMemoryStorage();
    const run = createNewGame('Quán Chung', 'normal', 7);
    run.runId = 'run-1';
    run.day = 5;
    saveGame(run, 'auto', storage);
    const a = tab(storage);
    button(a.root, 'Tiếp tục').click();
    const b = tab(storage);
    button(b.root, 'Tiếp tục').click();
    expect(a.shell.state!.runId).toBe('run-1');
    expect(b.shell.state!.runId).toBe('run-1');
    return { storage, a, b };
  }

  it('the tab that is behind does not write its older day over the newer one, and says so', () => {
    const { storage, a, b } = twoTabsOfOneRun();
    endDay(b.shell, 7);
    endDay(a.shell, 5);
    expect(slot(storage, 'auto')?.day).toBe(7);
    expect(allSlots(storage)).not.toContain('Quán Chung@5');
    expect(toastText(a.root)).toMatch(/tab khác/);
    // The tab that is ahead keeps saving in place.
    endDay(b.shell, 8);
    expect(slot(storage, 'auto')?.day).toBe(8);
  });

  it('the tab that is ahead keeps the other tab\'s earlier write in a slot, and says so', () => {
    const { storage, a, b } = twoTabsOfOneRun();
    endDay(b.shell, 6);
    endDay(a.shell, 7);
    expect(slot(storage, 'auto')?.day).toBe(7);
    expect(allSlots(storage)).toContain('Quán Chung@6');
    expect(toastText(a.root)).toMatch(/tab khác/);
    // And B, now behind, does not write day 6 back over day 7.
    endDay(b.shell, 6);
    expect(slot(storage, 'auto')?.day).toBe(7);
  });

  it('the tab-hidden save goes through the same check', () => {
    const { storage, a, b } = twoTabsOfOneRun();
    endDay(b.shell, 7);
    a.shell.state!.day = 5;
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    // Only tab A leaves: B's shell is disposed first so the event reaches A alone.
    shells.splice(shells.indexOf(b.shell), 1);
    b.shell.dispose();
    document.dispatchEvent(new Event('visibilitychange'));
    hidden.mockReturnValue(false);
    expect(slot(storage, 'auto')?.day).toBe(7);
  });

  it('a run loaded from Slot 1 keeps its own further-on autosave in a free slot before the first autosave', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
    const storage = createMemoryStorage();
    const run = createNewGame('Quán Một', 'normal', 7);
    run.runId = 'run-1';
    run.day = 3;
    saveGame(run, '1', storage, Date.now() - 120_000);
    run.day = 8;
    saveGame(run, 'auto', storage, Date.now() - 60_000);
    const { root, shell } = tab(storage);
    button(root, 'Tải game').click();
    button(root.querySelector('[data-slot="1"]')!, 'Tải ô lưu 1').click();
    expect(shell.state?.day).toBe(3);
    endDay(shell, 3);
    expect(slot(storage, 'auto')?.day).toBe(3);
    expect(allSlots(storage)).toContain('Quán Một@8');
  });

  it('a run loaded from Slot 1 never overwrites its own further-on autosave when Slot 2–3 are full', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
    const storage = createMemoryStorage();
    const run = createNewGame('Quán Một', 'normal', 7);
    run.runId = 'run-1';
    run.day = 3;
    saveGame(run, '1', storage, Date.now() - 120_000);
    for (const s of ['2', '3'] as const) saveGame(createNewGame(`Đầy ${s}`, 'normal', 1), s, storage);
    run.day = 8;
    saveGame(run, 'auto', storage, Date.now() - 60_000);
    const { root, shell } = tab(storage);
    button(root, 'Tải game').click();
    button(root.querySelector('[data-slot="1"]')!, 'Tải ô lưu 1').click();
    expect(shell.state?.day).toBe(3);
    endDay(shell, 3);
    expect(slot(storage, 'auto')?.day).toBe(8);
    expect(root.querySelector('.toasts [role="alert"]')?.textContent).toContain('Chưa tự lưu');
  });

  it('holds the save and warns when another run took the slot and Slot 1–3 are full', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
    const storage = createMemoryStorage();
    const a = tab(storage);
    newRun(a.root, 'Quán A');
    endDay(a.shell, 1);
    for (const s of ['1', '2', '3'] as const) saveGame(createNewGame(`Đầy ${s}`, 'normal', 1), s, storage);
    const other = createNewGame('Quán B', 'normal', 9);
    other.runId = 'run-b';
    saveGame(other, 'auto', storage);
    endDay(a.shell, 2);
    expect(slot(storage, 'auto')?.shopName).toBe('Quán B');
    expect(a.root.querySelector('.toasts [role="alert"]')?.textContent).toContain('Chưa tự lưu');
  });
});

/** Plays the open shop until `minute`, handling events like the frame loop. */
function playUntil(s: Shell, minute: number): void {
  while (s.state!.minute < minute) {
    step(s.state!, 1);
    s.handleEvents(s.state!.events);
    s.state!.events = [];
  }
}

describe('#84 Về Main Menu from pause', () => {
  it('autosaves mid-day first, so Tiếp tục returns to the same moment', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
    const storage = createMemoryStorage();
    const { root, shell } = tab(storage);
    newRun(root, 'Quit Test');
    const hire = shell.state!.candidates[0]!;
    expect(shell.dispatch({ type: 'hire_staff', candidateId: hire.id, role: hire.role })).toBe(true);
    expect(shell.dispatch({ type: 'start_day' })).toBe(true);
    shell.handleEvents(shell.state!.events);
    shell.state!.events = [];
    playUntil(shell, 13 * 60);
    const at = { day: shell.state!.day, minute: shell.state!.minute, staff: shell.state!.staff.length, money: shell.state!.money };
    shell.openPause();
    button(root, 'Về màn hình chính').click();
    expect(shell.state).toBeNull();
    expect(shell.screen).toBe('menu');
    button(root, 'Tiếp tục').click();
    const back = shell.state!;
    expect({ day: back.day, minute: back.minute, staff: back.staff.length, money: back.money }).toEqual(at);
  });

  it('does not save a bankrupt run', () => {
    const storage = createMemoryStorage();
    const { root, shell } = tab(storage);
    newRun(root, 'Phá Sản');
    endDay(shell, 1);
    const before = storage.getItem(saveKey('auto'));
    shell.state!.bankrupt = true;
    shell.state!.day = 2;
    shell.openPause();
    button(root, 'Về màn hình chính').click();
    expect(storage.getItem(saveKey('auto'))).toBe(before);
  });

  it('asks before leaving when the save fails; Hủy stays, the second button leaves', () => {
    const storage = createMemoryStorage();
    const { root, shell } = tab(storage);
    newRun(root, 'Lỗi Lưu');
    storage.setItem = () => {
      throw new Error('quota');
    };
    shell.openPause();
    button(root, 'Về màn hình chính').click();
    expect(shell.state).not.toBeNull();
    expect(shell.screen).toBe('pause');
    const box = root.querySelector('.ui-screen:not([hidden]) .confirm')!;
    expect(box.textContent).toContain('Chưa lưu được');
    button(box, 'Huỷ').click();
    expect(shell.screen).toBe('pause');
    expect(root.querySelector('.ui-screen:not([hidden]) .confirm')).toBeNull();
    button(root, 'Về màn hình chính').click();
    button(root.querySelector('.ui-screen:not([hidden]) .confirm')!, 'Vẫn về').click();
    expect(shell.state).toBeNull();
    expect(shell.screen).toBe('menu');
  });

  it('does not overwrite another run that took the slot meanwhile', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
    const storage = createMemoryStorage();
    const { root, shell } = tab(storage);
    newRun(root, 'Cuối Tuần');
    endDay(shell, 1);
    // Another run takes the slot meanwhile; leaving must not overwrite it silently.
    const other = createNewGame('Quán Khác', 'normal', 9);
    other.runId = 'run-x';
    saveGame(other, 'auto', storage);
    shell.openPause();
    button(root, 'Về màn hình chính').click();
    expect(allSlots(storage)).toContain('Quán Khác@1');
    expect(allSlots(storage)).toContain('Cuối Tuần@1');
  });

  it('"Về menu" on the week-end screen saves the same way before leaving', () => {
    const storage = createMemoryStorage();
    const { root, shell } = tab(storage);
    const run = createNewGame('Hết Tuần', 'normal', 7);
    run.day = WEEK_LENGTH;
    run.phase = 'report';
    run.week!.result = scoreWeek(run)!;
    shell.startGame(run);
    shell.report.el.querySelector<HTMLButtonElement>('.rpt-foot .btn-primary')!.click();
    expect(shell.screen).toBe('weekEnd');
    expect(storage.getItem(saveKey('auto'))).toBeNull();
    root.querySelector<HTMLButtonElement>('.ui-screen:not([hidden]) [data-action="menu"]')!.click();
    expect(shell.screen).toBe('menu');
    expect(slot(storage, 'auto')).toMatchObject({ shopName: 'Hết Tuần', day: WEEK_LENGTH });
  });
});

describe('#85 storage that does not last', () => {
  const volatile = (): StorageLike => createMemoryStorage({ persistent: false });

  it('the report footer and the toast do not say the day was saved', () => {
    const { root, shell } = tab(volatile());
    newRun(root, 'Riêng Tư');
    expect(shell.dispatch({ type: 'start_day' })).toBe(true);
    for (let i = 0; i < 2000 && shell.state!.phase !== 'report'; i++) {
      step(shell.state!, 1);
      shell.handleEvents(shell.state!.events);
      shell.state!.events = [];
    }
    shell.update();
    expect(shell.report.visible).toBe(true);
    expect(shell.report.el.textContent).not.toContain('Đã tự lưu');
    expect(shell.report.el.textContent).toContain('Chưa tự lưu được');
    // No "Thử lưu tay" advice: saving by hand does not last either.
    expect(toastText(root)).not.toContain('lưu tay');
  });

  it('saving into a slot by hand says it was not saved', () => {
    const { root, shell } = tab(volatile());
    newRun(root, 'Riêng Tư');
    shell.openPause();
    root.querySelector<HTMLButtonElement>('.ui-screen:not([hidden]) [data-save-slot="1"]')!.click();
    const status = root.querySelector('.ui-screen:not([hidden]) .status-line')!.textContent ?? '';
    expect(status).not.toContain('Đã lưu vào Slot 1');
    expect(status).toContain('Không lưu được');
  });

  it('Về Main Menu leaves at once; Tiếp tục opens the run in this session, and the next day still autosaves', () => {
    const storage = volatile();
    const { root, shell } = tab(storage);
    newRun(root, 'Riêng Tư');
    endDay(shell, 1);
    shell.openPause();
    button(root, 'Về màn hình chính').click();
    expect(shell.screen).toBe('menu');
    button(root, 'Tiếp tục').click();
    expect(shell.state?.shopName).toBe('Riêng Tư');
    shell.dispatch({ type: 'next_day' });
    endDay(shell, 2);
    expect(slot(storage, 'auto')?.day).toBe(2);
    expect(toastText(root)).not.toMatch(/tab khác/);
  });

  it('the main menu and Ván mới warn once that the run will be lost; a normal storage shows no warning', () => {
    const warn = 'Trình duyệt đang chặn bộ nhớ: ván chơi sẽ mất khi đóng tab';
    const shown = (root: HTMLElement): string =>
      [...root.querySelectorAll<HTMLElement>('.ui-screen:not([hidden]) [data-storage-warning]')].filter((el) => !el.hidden).map((el) => el.textContent).join('|');
    const blocked = tab(volatile()).root;
    expect(shown(blocked)).toBe(warn);
    expect(blocked.querySelector('.ui-screen:not([hidden])')?.textContent).not.toContain('Lưu trên trình duyệt này');
    button(blocked, 'Ván mới').click();
    expect(shown(blocked)).toBe(warn);
    const normal = tab(createMemoryStorage()).root;
    expect(shown(normal)).toBe('');
    expect(normal.querySelector('.ui-screen:not([hidden])')?.textContent).toContain('Lưu trên trình duyệt này');
    button(normal, 'Ván mới').click();
    expect(shown(normal)).toBe('');
  });

  it('settings report that they were not saved', () => {
    expect(saveSettings({ ...DEFAULT_SETTINGS }, volatile())).toBe(false);
    expect(saveSettings({ ...DEFAULT_SETTINGS }, createMemoryStorage())).toBe(true);
  });
});

describe('#86 a run whose state went bad', () => {
  it('a NaN money keeps the last good autosave and says the data is wrong, not the storage', () => {
    const storage = createMemoryStorage();
    const { root, shell } = tab(storage);
    newRun(root, 'Hỏng Tiền');
    endDay(shell, 1);
    const before = storage.getItem(saveKey('auto'));
    shell.state!.money = Number.NaN;
    endDay(shell, 2);
    expect(storage.getItem(saveKey('auto'))).toBe(before);
    const alert = root.querySelector('.toasts [role="alert"]')?.textContent ?? '';
    expect(alert).toContain('Không tự lưu được');
    expect(alert).not.toContain('Bộ nhớ trình duyệt');
    shell.openPause();
    root.querySelector<HTMLButtonElement>('.ui-screen:not([hidden]) [data-save-slot="2"]')!.click();
    expect(storage.getItem(saveKey('2'))).toBeNull();
    expect(root.querySelector('.ui-screen:not([hidden]) .status-line')!.textContent).not.toContain('bộ nhớ trình duyệt');
  });
});

describe('#112 switching tabs between runs', () => {
  type Tab = ReturnType<typeof tab>;

  /** Ván mới then Mở cửa, as the issue's steps do. */
  function openRun(t: Tab, name: string): void {
    newRun(t.root, name);
    const hire = t.shell.state!.candidates[0]!;
    expect(t.shell.dispatch({ type: 'hire_staff', candidateId: hire.id, role: hire.role })).toBe(true);
    expect(t.shell.dispatch({ type: 'start_day' })).toBe(true);
    t.shell.handleEvents(t.shell.state!.events);
    t.shell.state!.events = [];
  }

  /**
   * Tab `t` goes to the background, so it autosaves mid-day. Every shell
   * hears the one document's visibilitychange: the other tabs are made to
   * skip their save (a bankrupt run is not saved), as they are not the tab
   * being hidden.
   */
  function switchAway(t: Tab, all: Tab[]): void {
    const others = all.filter((x) => x !== t && x.shell.state);
    for (const o of others) o.shell.state!.bankrupt = true;
    vi.setSystemTime(Date.now() + 60_000);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    hidden.mockRestore();
    for (const o of others) o.shell.state!.bankrupt = false;
  }

  /** Back on tab `t`: Tạm dừng opened when it was hidden; play on. */
  function playOn(t: Tab, minute: number): void {
    if (t.shell.screen === 'pause') button(t.root, 'Tiếp tục').click();
    playUntil(t.shell, minute);
  }

  /** Shop names in Ô lưu 1–3, in slot order. */
  function manual(storage: StorageLike): (string | null)[] {
    return (['1', '2', '3'] as const).map((s) => slot(storage, s)?.shopName ?? null);
  }

  /** The one manual slot holding the run, or fails when it is in none or in more than one. */
  function slotOf(storage: StorageLike, name: string): SaveSlot {
    const found = (['1', '2', '3'] as const).filter((s) => slot(storage, s)?.shopName === name);
    expect(found, `${name} in Ô lưu ${found.join(', ')}`).toHaveLength(1);
    return found[0]!;
  }

  const heldAlert = (t: Tab): string => t.root.querySelector('.toasts [role="alert"]')?.textContent ?? '';

  it('issue steps: five switches between Quán A and Quán B keep one rescue slot per run, each with its latest copy, and both keep autosaving', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
    const storage = createMemoryStorage();
    const a = tab(storage);
    const b = tab(storage);
    const all = [a, b];
    const last: Record<string, number> = {};
    const away = (t: Tab, name: string): void => {
      switchAway(t, all);
      last[name] = t.shell.state!.minute;
      expect(slot(storage, 'auto'), `after ${name} left`).toMatchObject({ shopName: name, minute: last[name] });
    };
    // 1. Tab A: Ván mới, Mở cửa, play to 08:30, switch away.
    openRun(a, 'Quán A');
    playOn(a, 8 * 60 + 30);
    away(a, 'Quán A');
    // 2. Tab B: Ván mới, play to 08:30, switch away: Quán A is copied to Ô lưu 1.
    openRun(b, 'Quán B');
    playOn(b, 8 * 60 + 30);
    away(b, 'Quán B');
    expect(manual(storage)).toEqual(['Quán A', null, null]);
    expect(toastText(b.root)).toContain('Ô lưu 1');
    // 3. Back to A, play to 09:30, switch away: Quán B is copied to Ô lưu 2.
    playOn(a, 9 * 60 + 30);
    away(a, 'Quán A');
    expect(manual(storage)).toEqual(['Quán A', 'Quán B', null]);
    // 4. Back to B, play to 09:30, switch away: Quán A's newer copy replaces its own Ô lưu 1.
    playOn(b, 9 * 60 + 30);
    away(b, 'Quán B');
    expect(manual(storage)).toEqual(['Quán A', 'Quán B', null]);
    expect(slot(storage, '1')).toMatchObject({ shopName: 'Quán A', minute: last['Quán A'] });
    // Updating a run's own rescue copy is not news: no second toast.
    expect(toastText(b.root)).not.toContain('Một tab khác vừa tự lưu');
    // 5. Back to A, play to 10:30, switch away: saved, not held.
    playOn(a, 10 * 60 + 30);
    away(a, 'Quán A');
    expect(heldAlert(a)).not.toContain('Chưa tự lưu');
    expect(slot(storage, slotOf(storage, 'Quán B'))?.minute).toBe(last['Quán B']);
    expect(manual(storage)).toEqual(['Quán A', 'Quán B', null]);

    // And on: ten more switches never fill the slots or hold a save.
    for (let i = 0; i < 10; i++) {
      const [t, name] = i % 2 === 0 ? [b, 'Quán B'] : [a, 'Quán A'];
      playOn(t, t.shell.state!.minute + 20);
      away(t, name);
      expect(heldAlert(t)).not.toContain('Chưa tự lưu');
      const other = name === 'Quán A' ? 'Quán B' : 'Quán A';
      expect(slot(storage, slotOf(storage, other))?.minute).toBe(last[other]);
      expect(manual(storage)).toContain(null);
    }
  });

  it('never writes a rescue copy over the player\'s own save, even one of the same run', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
    const storage = createMemoryStorage();
    const a = tab(storage);
    const b = tab(storage);
    const all = [a, b];
    openRun(a, 'Quán A');
    playOn(a, 8 * 60);
    // The player saves Quán A by hand into Ô lưu 1.
    a.shell.openPause();
    a.root.querySelector<HTMLButtonElement>('.ui-screen:not([hidden]) [data-save-slot="1"]')!.click();
    const own = storage.getItem(saveKey('1'));
    expect(own).toContain('Quán A');
    playOn(a, 8 * 60 + 30);
    switchAway(a, all);
    openRun(b, 'Quán B');
    for (let i = 0; i < 6; i++) {
      const t = i % 2 === 0 ? b : a;
      playOn(t, t.shell.state!.minute + 20);
      switchAway(t, all);
      expect(heldAlert(t)).not.toContain('Chưa tự lưu');
    }
    expect(storage.getItem(saveKey('1'))).toBe(own);
    // One rescue copy each, in Ô lưu 2–3.
    expect(manual(storage).slice(1).sort()).toEqual(['Quán A', 'Quán B']);
  });

  /** Ô lưu `own` hold the player's saves; `names.length` tabs take turns `rounds` times. Nothing is ever held. */
  function turnsWithOwnSaves(own: readonly ('1' | '2' | '3')[], names: readonly string[], rounds: number): StorageLike {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
    const storage = createMemoryStorage();
    for (const s of own) saveGame(createNewGame(`Của tôi ${s}`, 'normal', 1), s, storage);
    const kept = own.map((s) => storage.getItem(saveKey(s)));
    const tabs = names.map(() => tab(storage));
    tabs.forEach((t, i) => {
      openRun(t, names[i]!);
      playOn(t, 8 * 60);
      switchAway(t, tabs);
      expect(heldAlert(t), `${names[i]} first save`).not.toContain('Chưa tự lưu');
    });
    for (let round = 0; round < rounds; round++) {
      tabs.forEach((t, i) => {
        playOn(t, t.shell.state!.minute + 10);
        switchAway(t, tabs);
        expect(heldAlert(t), `${names[i]} round ${round}`).not.toContain('Chưa tự lưu');
        expect(slot(storage, 'auto')).toMatchObject({ shopName: names[i], minute: t.shell.state!.minute });
      });
    }
    expect(own.map((s) => storage.getItem(saveKey(s)))).toEqual(kept);
    return storage;
  }

  it('two runs and two of the player\'s own saves: the last slot is shared, and neither run is ever held', () => {
    const storage = turnsWithOwnSaves(['1', '2'], ['Quán A', 'Quán B'], 5);
    // The run not in the autosave slot is in Ô lưu 3.
    expect(slot(storage, '3')?.shopName).toBe('Quán A');
    // Tải game says which slot is a rescue copy.
    const menu = tab(storage);
    button(menu.root, 'Tải game').click();
    const rescued = (s: string): boolean => menu.root.querySelector(`[data-slot="${s}"] [data-rescue]`) !== null;
    expect(['1', '2', '3'].map(rescued)).toEqual([false, false, true]);
    expect(menu.root.querySelector('[data-slot="3"] [data-rescue]')?.textContent).toContain('ô Tự lưu');
  });

  it('three runs and one of the player\'s own saves: nothing is held, nothing of the player\'s is touched', () => {
    turnsWithOwnSaves(['2'], ['Quán A', 'Quán B', 'Quán C'], 4);
  });

  it('three tabs taking turns use one rescue slot per run and all keep autosaving', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
    const storage = createMemoryStorage();
    const tabs = [tab(storage), tab(storage), tab(storage)];
    const names = ['Quán A', 'Quán B', 'Quán C'];
    tabs.forEach((t, i) => {
      openRun(t, names[i]!);
      playOn(t, 8 * 60);
      switchAway(t, tabs);
    });
    for (let round = 0; round < 4; round++) {
      tabs.forEach((t, i) => {
        playOn(t, t.shell.state!.minute + 15);
        switchAway(t, tabs);
        expect(heldAlert(t), `${names[i]} round ${round}`).not.toContain('Chưa tự lưu');
        expect(slot(storage, 'auto')?.shopName).toBe(names[i]);
        // The two runs not in the autosave slot each sit in exactly one manual slot.
        for (const other of names) if (other !== names[i]) slotOf(storage, other);
      });
    }
  });

  it('loading a run from its own rescue slot does not ask, and its first autosave keeps the other run there', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
    const storage = createMemoryStorage();
    for (const s of ['1', '2'] as const) saveGame(createNewGame(`Của tôi ${s}`, 'normal', 1), s, storage);
    const runA = createNewGame('Quán A', 'normal', 7);
    runA.runId = 'run-a';
    saveGame(runA, 'auto', storage);
    const runB = createNewGame('Quán B', 'normal', 8);
    runB.runId = 'run-b';
    // Quán B takes the slot: Quán A goes to Ô lưu 3 as a rescue copy.
    const b = tab(storage);
    b.shell.startGame(runB);
    endDay(b.shell, 1);
    expect(manual(storage)).toEqual(['Của tôi 1', 'Của tôi 2', 'Quán A']);
    const { root, shell } = tab(storage);
    button(root, 'Tải game').click();
    button(root.querySelector('[data-slot="3"]')!, 'Tải ô lưu 3').click();
    expect(root.querySelector('[data-slot="3"] .confirm')).toBeNull();
    expect(shell.state?.shopName).toBe('Quán A');
    endDay(shell, 1);
    expect(slot(storage, 'auto')?.shopName).toBe('Quán A');
    expect(manual(storage)).toEqual(['Của tôi 1', 'Của tôi 2', 'Quán B']);
    expect(heldAlert({ root, shell })).not.toContain('Chưa tự lưu');
  });

  it('holds the save and says so only when the player\'s own saves fill Ô lưu 1–3', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
    const storage = createMemoryStorage();
    for (const s of ['1', '2', '3'] as const) saveGame(createNewGame(`Của tôi ${s}`, 'normal', 1), s, storage);
    const own = (['1', '2', '3'] as const).map((s) => storage.getItem(saveKey(s)));
    const a = tab(storage);
    const b = tab(storage);
    const all = [a, b];
    // Ván mới warned that the autosave would be replaced; A writes nothing it did not warn about.
    openRun(a, 'Quán A');
    playOn(a, 8 * 60);
    switchAway(a, all);
    openRun(b, 'Quán B');
    playOn(b, 8 * 60);
    switchAway(b, all);
    playOn(a, 8 * 60 + 30);
    switchAway(a, all);
    expect(heldAlert(a)).toContain('Chưa tự lưu');
    expect(slot(storage, 'auto')?.shopName).toBe('Quán B');
    expect((['1', '2', '3'] as const).map((s) => storage.getItem(saveKey(s)))).toEqual(own);
  });
});

describe('#112 lines of one run: each time a run is opened it is a new line', () => {
  /** Writes `state` into `s` as the game would; `rescue` marks it a rescue copy. */
  function put(storage: StorageLike, s: SaveSlot, state: GameState, savedAt: number, rescue = false): void {
    storage.setItem(saveKey(s), JSON.stringify({ version: SAVE_VERSION, savedAt, analyticsConsent: 'unasked', ...(rescue ? { rescue: true } : {}), state }));
  }
  const money = (storage: StorageLike): (number | null)[] =>
    (['1', '2', '3'] as const).map((s) => {
      const text = storage.getItem(saveKey(s));
      return text === null ? null : (JSON.parse(text) as { state: GameState }).state.money;
    });
  const texts = (storage: StorageLike) => (['1', '2', '3'] as const).map((s) => storage.getItem(saveKey(s)));
  const alert = (root: HTMLElement): string => root.querySelector('.toasts [role="alert"]')?.textContent ?? '';
  function close(...ts: { shell: Shell }[]): void {
    for (const t of ts) {
      shells.splice(shells.indexOf(t.shell), 1);
      t.shell.dispose();
    }
  }
  function run(name: string, runId: string, day: number, extra: Partial<GameState> = {}): GameState {
    const s = createNewGame(name, 'normal', 7);
    Object.assign(s, { runId, day, ...extra });
    return s;
  }

  it('two tabs on Tiếp tục of one autosave: after both close and a new run saves, both tabs\' games are still kept', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
    const storage = createMemoryStorage();
    saveGame(run('Quán Chung', 'run-1', 4), 'auto', storage);
    const a = tab(storage);
    button(a.root, 'Tiếp tục').click();
    const b = tab(storage);
    button(b.root, 'Tiếp tục').click();
    a.shell.state!.money = 111_000;
    b.shell.state!.money = 222_000;
    endDay(a.shell, 5);
    endDay(b.shell, 5);
    endDay(a.shell, 6);
    endDay(a.shell, 7);
    close(a, b);
    const s = tab(storage);
    newRun(s.root, 'Quán S');
    endDay(s.shell, 1);
    expect(slot(storage, 'auto')?.shopName).toBe('Quán S');
    expect(money(storage)).toContain(222_000);
    expect(allSlots(storage)).toContain('Quán Chung@7');
  });

  it('loading a rescue copy while its line played on elsewhere keeps that further-on copy', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
    const storage = createMemoryStorage();
    put(storage, '1', run('Quán Q', 'run-q', 5, { branchId: 'q-b' }), Date.now() - 120_000, true);
    put(storage, 'auto', run('Quán Q', 'run-q', 8, { branchId: 'q-b', money: 888_000 }), Date.now() - 60_000);
    const { root, shell } = tab(storage);
    button(root, 'Tải game').click();
    button(root.querySelector('[data-slot="1"]')!, 'Tải ô lưu 1').click();
    expect(shell.state?.day).toBe(5);
    endDay(shell, 9);
    expect(slot(storage, 'auto')?.day).toBe(9);
    expect(money(storage)).toContain(888_000);
  });

  it('a run loaded from the player\'s own save never writes over another line\'s rescue copy; the load warning names the game that goes', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
    const storage = createMemoryStorage();
    put(storage, '1', run('Của tôi', 'own-1', 1), Date.now() - 300_000);
    put(storage, '2', run('Quán W', 'run-w', 2, { branchId: 'w-0' }), Date.now() - 240_000);
    put(storage, '3', run('Quán W', 'run-w', 5, { branchId: 'w-a', money: 555_000, lineage: [{ branchId: 'w-0', day: 2, minute: 420 }] }), Date.now() - 180_000, true);
    put(storage, 'auto', run('Quán X', 'run-x', 1), Date.now() - 60_000);
    const rescue = storage.getItem(saveKey('3'));
    const { root, shell } = tab(storage);
    button(root, 'Tải game').click();
    button(root.querySelector('[data-slot="2"]')!, 'Tải ô lưu 2').click();
    expect(root.querySelector('[data-slot="2"] .confirm')?.textContent).toContain('Quán X');
    button(root.querySelector('[data-slot="2"]')!, 'Vẫn tải').click();
    endDay(shell, 6);
    expect(slot(storage, 'auto')).toMatchObject({ shopName: 'Quán W', day: 6 });
    expect(storage.getItem(saveKey('3'))).toBe(rescue);
  });

  /** Ô lưu 1 = the player's save of a run at 5/09:00; the autosave = the end of day 4 of that same line; Ô lưu 2–3 full. */
  function reloadSetup(): StorageLike {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
    const storage = createMemoryStorage();
    put(storage, 'auto', run('Quán R', 'run-r', 4, { branchId: 'r-1', minute: 22 * 60 }), Date.now() - 300_000);
    put(storage, '1', run('Quán R', 'run-r', 5, { branchId: 'r-1', minute: 9 * 60 }), Date.now() - 60_000);
    for (const s of ['2', '3'] as const) put(storage, s, run(`Của tôi ${s}`, `own-${s}`, 1), Date.now() - 200_000);
    return storage;
  }
  const reloadPaths: [string, (t: ReturnType<typeof tab>) => void][] = [
    ['Tải game', (t) => {
      button(t.root, 'Tải game').click();
      button(t.root.querySelector('[data-slot="1"]')!, 'Tải ô lưu 1').click();
      expect(t.root.querySelector('[data-slot="1"] .confirm')).toBeNull();
    }],
    ['Tiếp tục', (t) => button(t.root, 'Tiếp tục').click()],
    ['Tải bản lưu gần nhất after going bankrupt', (t) => {
      const broke = run('Quán Nợ', 'run-n', 9, { bankrupt: true, phase: 'report' });
      t.shell.startGame(broke);
      t.root.querySelector<HTMLElement>('[data-action="load-latest"]')!.click();
    }],
  ];
  for (const [path, open] of reloadPaths) {
    it(`reloading the player's own save over an earlier autosave of that line (${path}) asks nothing, copies nothing, and keeps autosaving`, () => {
      const storage = reloadSetup();
      const before = texts(storage);
      const t = tab(storage);
      open(t);
      expect(t.shell.state).toMatchObject({ shopName: 'Quán R', day: 5 });
      endDay(t.shell, 5);
      expect(slot(storage, 'auto')).toMatchObject({ shopName: 'Quán R', day: 5 });
      expect(texts(storage)).toEqual(before);
      expect(alert(t.root)).not.toContain('Chưa tự lưu');
    });
  }

  it('switching tabs between two runs over three sessions of Tiếp tục and Tải game never fills Ô lưu 1–3', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
    const storage = createMemoryStorage();
    let a = tab(storage);
    newRun(a.root, 'Quán A');
    let b = tab(storage);
    newRun(b.root, 'Quán B');
    endDay(a.shell, 1);
    endDay(b.shell, 1);
    endDay(a.shell, 2);
    close(a, b);
    for (let session = 0; session < 3; session++) {
      const where = (name: string) => (['auto', '1', '2', '3'] as const).find((s) => slot(storage, s)?.shopName === name)!;
      const open = (name: string) => {
        const t = tab(storage);
        button(t.root, 'Tải game').click();
        const from = where(name);
        button(t.root.querySelector(`[data-slot="${from}"]`)!, from === 'auto' ? 'Tải tự lưu' : `Tải ô lưu ${from}`).click();
        expect(t.shell.state?.shopName).toBe(name);
        return t;
      };
      a = open('Quán A');
      b = open('Quán B');
      const d = a.shell.state!.day;
      endDay(b.shell, b.shell.state!.day + 1);
      endDay(a.shell, d + 1);
      endDay(b.shell, b.shell.state!.day + 1);
      expect(alert(a.root) + alert(b.root)).not.toContain('Chưa tự lưu');
      close(a, b);
      expect(slot(storage, '3'), `session ${session}`).toBeNull();
    }
  });
});
