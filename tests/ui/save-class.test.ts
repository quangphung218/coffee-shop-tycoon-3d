// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveKey, type SaveSlot } from '../../src/save/save';
import { DEFAULT_SETTINGS, saveSettings } from '../../src/save/settings';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { step } from '../../src/sim';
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


const toastText = (root: HTMLElement): string => root.querySelector('.toasts')?.textContent ?? '';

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
    button(root, 'Về Main Menu').click();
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

