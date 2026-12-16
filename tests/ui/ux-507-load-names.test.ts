// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveGame } from '../../src/save/save';
import { saveKey } from '../../src/save/slots';
import { createMemoryStorage } from '../../src/save/storage';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { createLoadGame } from '../../src/ui/screens/loadGame';

// UX-507: Tải game listed every autosave as "Tự lưu" with buttons all named
// "Tải tự lưu" / "Xoá Tự lưu", so neither the eye nor a screen reader could
// tell them apart. Each entry is named by its shop, the list splits into
// "Tự lưu" and "Ô lưu", every button's name holds the shop and day, and
// Xoá is a plain text button (the in-place confirm keeps the red one).

function game(name: string, day: number): GameState {
  const s = createNewGame(name, 'normal', 5);
  s.day = day;
  return s;
}

function open() {
  const storage = createMemoryStorage();
  saveGame(game('Cà Phê Gió Mùa', 284), 'line:a', storage, 3000);
  saveGame(game('Cà Phê Gió Mùa', 67), 'line:b', storage, 2000);
  saveGame(game('Quán Nhỏ', 9), '1', storage, 1000);
  storage.setItem(saveKey('3'), '{not json');
  const onLoaded = vi.fn();
  const screen = createLoadGame(storage, { onLoaded, onBack: vi.fn() });
  document.body.append(screen.el);
  screen.el.hidden = false;
  screen.onShow?.();
  return { screen, storage, onLoaded };
}

const names = (root: ParentNode, sel: string): string[] => [...root.querySelectorAll<HTMLElement>(sel)].map((b) => b.getAttribute('aria-label') ?? b.textContent!.trim());

afterEach(() => document.body.replaceChildren());

describe('UX-507 Tải game names', () => {
  it('splits the list under "Tự lưu" and "Ô lưu" headings', () => {
    const { screen } = open();
    const heads = [...screen.el.querySelectorAll('h3')].filter((x) => !x.closest('[hidden]')).map((x) => x.textContent!.trim());
    // #130 adds Nhập từ file below the two save groups; the link block (UX-608) hides with no #save= link.
    expect(heads).toEqual(['Tự lưu', 'Ô lưu', 'Nhập từ file']);
    const auto = screen.el.querySelector('[data-group="autosave"]')!;
    const manual = screen.el.querySelector('[data-group="manual"]')!;
    expect([...auto.querySelectorAll('[data-slot]')].map((x) => x.getAttribute('data-slot'))).toEqual(['line:a', 'line:b']);
    expect([...manual.querySelectorAll('[data-slot]')].map((x) => x.getAttribute('data-slot'))).toEqual(['1', '2', '3']);
  });

  it('titles an entry with its shop name and says the kind and day under it', () => {
    const { screen } = open();
    const a = screen.el.querySelector('[data-slot="line:a"]')!;
    expect(a.querySelector('.slot-title')!.textContent).toContain('Cà Phê Gió Mùa');
    expect(a.querySelector('.slot-title')!.textContent).not.toContain('Tự lưu');
    expect(a.textContent).toContain('Tự lưu · Ngày 284');
    const one = screen.el.querySelector('[data-slot="1"]')!;
    expect(one.querySelector('.slot-title')!.textContent).toContain('Quán Nhỏ');
    expect(one.textContent).toContain('Ô lưu 1 · Ngày 9');
  });

  it('gives every Tải and Xoá button a name of its own, with shop and day', () => {
    const { screen } = open();
    const load = names(screen.el, '[data-action="load"]');
    const del = names(screen.el, '[data-action="delete"]');
    expect(load).toContain('Tải Cà Phê Gió Mùa, ngày 284, tự lưu');
    expect(load).toContain('Tải Cà Phê Gió Mùa, ngày 67, tự lưu');
    expect(load).toContain('Tải Quán Nhỏ, ngày 9, Ô lưu 1');
    expect(del).toContain('Xoá Cà Phê Gió Mùa, ngày 284, tự lưu');
    expect(new Set(load).size).toBe(load.length);
    expect(new Set(del).size).toBe(del.length);
    // Label in name (WCAG 2.5.3): the drawn word starts the spoken name.
    for (const b of screen.el.querySelectorAll<HTMLElement>('[data-action="load"], [data-action="delete"]'))
      expect(b.getAttribute('aria-label')!.startsWith(b.textContent!.trim())).toBe(true);
  });

  it('draws Xoá as a plain text button and keeps the red one for the confirm', () => {
    const { screen, storage } = open();
    const del = screen.el.querySelector<HTMLButtonElement>('[data-slot="1"] [data-action="delete"]')!;
    expect(del.classList.contains('btn-danger')).toBe(false);
    expect(del.classList.contains('btn-ghost')).toBe(true);
    del.click();
    const confirm = screen.el.querySelector('[data-slot="1"] .confirm')!;
    expect(confirm.textContent).toContain('Xoá Quán Nhỏ (Ô lưu 1)?');
    expect(confirm.querySelector('.btn-danger')!.textContent).toContain('Xoá vĩnh viễn');
    const cancel = confirm.querySelector<HTMLButtonElement>('.btn-secondary')!;
    expect(document.activeElement).toBe(cancel);
    cancel.click();
    expect(document.activeElement).toBe(screen.el.querySelector('[data-slot="1"] [data-action="delete"]'));
    expect(storage.getItem(saveKey('1'))).not.toBeNull();
  });

  it('loads the entry whose button was pressed', () => {
    const { screen, onLoaded } = open();
    screen.el.querySelector<HTMLButtonElement>('[aria-label="Tải Cà Phê Gió Mùa, ngày 67, tự lưu"]')!.click();
    expect(onLoaded).toHaveBeenCalledOnce();
    expect(onLoaded.mock.calls[0]![0].day).toBe(67);
  });
});
