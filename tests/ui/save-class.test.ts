// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveGame, saveKey, type SaveSlot } from '../../src/save/save';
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
