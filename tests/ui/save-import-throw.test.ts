// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryStorage } from '../../src/save/storage';
import { createLoadGame } from '../../src/ui/screens/loadGame';

// #130 review: a throw while reading the picked file ran inside the first
// callback of `file.text().then(ok, err)`, which `err` never sees: an
// unhandled rejection and an empty status line. Any such throw now says the
// file is broken. readImport itself no longer throws (migrate catches), so
// this file makes it throw to reach that last net.
vi.mock('../../src/save/transfer', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/save/transfer')>();
  return {
    ...real,
    readImport: () => {
      throw new TypeError("Cannot read properties of null (reading 'enabled')");
    },
  };
});

afterEach(() => document.body.replaceChildren());

describe('Nhập file when reading the save throws', () => {
  it('says the file is broken and focuses Nhập file again', async () => {
    const screen = createLoadGame(createMemoryStorage(), { onLoaded: vi.fn(), onBack: vi.fn() });
    document.body.append(screen.el);
    screen.el.hidden = false;
    screen.onShow?.();
    const input = screen.el.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = { name: 'x.cst3d.json', size: 10, text: () => Promise.resolve('{}') } as unknown as File;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    const said = (): string => [...screen.el.querySelectorAll<HTMLElement>('.status-line[role="alert"]')].map((el) => el.textContent ?? '').join('|');
    await vi.waitFor(() => expect(said()).toContain('Không nhập được.'));
    expect(said()).toContain('Bản lưu bị hỏng hoặc thiếu thông tin cần thiết.');
    expect(document.activeElement?.textContent).toContain('Nhập file');
  });
});
