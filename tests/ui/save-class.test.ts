// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveKey } from '../../src/save/save';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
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

