// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SAVE_VERSION, saveGame, saveKey, type WritableSlot } from '../../src/save/save';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { encodeTransfer } from '../../src/save/transfer';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { createLoadGame } from '../../src/ui/screens/loadGame';
import { createMainMenu } from '../../src/ui/screens/mainMenu';
import { createShell, type Shell } from '../../src/ui/screens/shell';

// #172: Tải game opens with no save, so Nhập file is reachable on a new browser.
// #176: a `#save=` link opens Tải game on its save and asks for Ô lưu 1–3.

const T0 = 1_800_000_000_000;
const shells: Shell[] = [];

afterEach(() => {
  for (const s of shells.splice(0)) s.dispose();
  document.body.replaceChildren();
  vi.useRealTimers();
});

function game(name: string, day: number, extra: Partial<GameState> = {}): GameState {
  const s = createNewGame(name, 'normal', 5);
  Object.assign(s, { runId: `run-${name}`, day, ...extra });
  return s;
}
function seed(storage: StorageLike, slot: WritableSlot, state: GameState): string {
  const r = saveGame(state, slot, storage, T0 - 60_000);
  if (!r.ok) throw new Error(r.error.message);
  return storage.getItem(saveKey(slot))!;
}
function snapshot(storage: StorageLike): Map<string, string> {
  const out = new Map<string, string>();
  for (let i = 0; i < storage.length; i++) out.set(storage.key(i)!, storage.getItem(storage.key(i)!)!);
  return out;
}
const fileOf = (state: GameState, version = SAVE_VERSION): string => JSON.stringify({ version, savedAt: T0 - 3_600_000, analyticsConsent: 'unasked', state: { ...state, events: [] } });
const q = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T | null => root.querySelector<T>(sel);
const importGroup = (root: ParentNode): HTMLElement => q(root, '[data-group="import"]')!;
const status = (root: ParentNode): string => q(importGroup(root), '.status-line')!.textContent ?? '';
const pick = (root: ParentNode, slot: string): HTMLButtonElement => q<HTMLButtonElement>(importGroup(root), `[data-import-slot="${slot}"]`)!;
function button(root: ParentNode, text: string): HTMLButtonElement {
  const b = [...root.querySelectorAll<HTMLButtonElement>('button')].find((x) => x.textContent?.includes(text) && !x.closest('[hidden]'));
  if (!b) throw new Error(`no button "${text}"`);
  return b;
}
/** Waits until the link is read (CompressionStream runs off the task queue). */
async function settle(root: ParentNode): Promise<void> {
  for (let i = 0; i < 50 && status(root).includes('Đang đọc'); i++) await new Promise((r) => setTimeout(r, 5));
}

function boot(storage: StorageLike, transfer: string | null = null) {
  const root = document.createElement('div');
  document.body.append(root);
  const shell = createShell({ root, storage, settings: { ...DEFAULT_SETTINGS }, seed: () => 7, transfer });
  shells.push(shell);
  return { root, shell };
}

describe('#172 Tải game on a browser with no save', () => {
  it('Main Menu: Tải game is not locked; the line under it says a game from another device goes here', () => {
    const onLoad = vi.fn();
    const menu = createMainMenu(createMemoryStorage(), { onContinue: vi.fn(), onNewGame: vi.fn(), onLoad, onSettings: vi.fn() });
    document.body.append(menu.el);
    menu.onShow?.();
    const load = q<HTMLButtonElement>(menu.el, '[data-action="load"]')!;
    expect(load.hasAttribute('aria-disabled')).toBe(false);
    const line = document.getElementById(load.getAttribute('aria-describedby')!)!;
    expect(line.hidden).toBe(false);
    expect(line.textContent).toContain('máy khác');
    expect(line.querySelector<HTMLElement>('.ic')?.dataset.icon).toBe('i-info');
    load.click();
    expect(onLoad).toHaveBeenCalledOnce();
  });

  it('Load Game with nothing to load focuses Nhập file', () => {
    const screen = createLoadGame(createMemoryStorage(), { onLoaded: vi.fn(), onBack: vi.fn() });
    document.body.append(screen.el);
    screen.onShow?.();
    expect(screen.initialFocus?.()).toBe(q(importGroup(screen.el), '[data-action="import"]'));
  });

  it('from an empty localStorage: Main Menu › Tải game › Nhập file writes Ô lưu 1', async () => {
    const storage = createMemoryStorage();
    const { root, shell } = boot(storage);
    button(root, 'Tải game').click();
    expect(shell.screen).toBe('load');
    expect(document.activeElement).toBe(button(root, 'Nhập file'));
    const input = q<HTMLInputElement>(importGroup(root), 'input[type="file"]')!;
    const text = fileOf(game('Quán Máy Cũ', 30));
    Object.defineProperty(input, 'files', { value: [{ name: 'x.json', size: text.length, text: () => Promise.resolve(text) }], configurable: true });
    input.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 0));
    pick(root, '1').click();
    expect(JSON.parse(storage.getItem(saveKey('1'))!).state.shopName).toBe('Quán Máy Cũ');
    expect(q(root, '[data-slot="1"] [data-action="load"]')).toBe(document.activeElement);
  });
});

describe('#176 opening a #save= link', () => {
  it('opens Tải game on the save summary (shop, day, money) and writes nothing before a slot is picked', async () => {
    const storage = createMemoryStorage();
    const before = snapshot(storage);
    const { root, shell } = boot(storage, await encodeTransfer(fileOf(game('Quán Điện Thoại', 30, { money: 12_500_000 }))));
    expect(shell.screen).toBe('load');
    await settle(root);
    const ask = q(importGroup(root), '.save-row')!;
    expect(ask.textContent).toMatch(/Link có ván Quán Điện Thoại \(ngày 30, 12,5\s?tr/);
    expect(document.activeElement).toBe(pick(root, '1'));
    expect(snapshot(storage)).toEqual(before);
    pick(root, '2').click();
    const written = JSON.parse(storage.getItem(saveKey('2'))!);
    expect(written.state.shopName).toBe('Quán Điện Thoại');
    expect(written.state.day).toBe(30);
    expect(status(root)).toContain('Đã nhập ván Quán Điện Thoại vào Ô lưu 2');
  });

  it('over a filled slot asks first, and Huỷ keeps the slot as it was', async () => {
    const storage = createMemoryStorage();
    const mine = seed(storage, '1', game('Quán Của Tôi', 9));
    const { root } = boot(storage, await encodeTransfer(fileOf(game('Quán Bạn', 30))));
    await settle(root);
    pick(root, '1').click();
    const box = q(importGroup(root), '.confirm')!;
    expect(box).not.toBeNull();
    expect(storage.getItem(saveKey('1'))).toBe(mine);
    button(box, 'Huỷ').click();
    expect(storage.getItem(saveKey('1'))).toBe(mine);
    expect(q(importGroup(root), '.save-row')!.textContent).toContain('Link có ván Quán Bạn');
  });

  it('asks again when the slot changed between the question and the click (same name, same day, other bytes)', async () => {
    const storage = createMemoryStorage();
    seed(storage, '1', game('Quán Của Tôi', 9));
    const { root } = boot(storage, await encodeTransfer(fileOf(game('Quán Bạn', 30))));
    await settle(root);
    pick(root, '1').click();
    // Another tab saves the same game again into Ô lưu 1 while the question is up.
    const later = seed(storage, '1', game('Quán Của Tôi', 9, { money: 1 }));
    button(q(importGroup(root), '.confirm')!, 'Ghi đè').click();
    expect(storage.getItem(saveKey('1'))).toBe(later);
    expect(q(importGroup(root), '.confirm')).not.toBeNull();
    button(q(importGroup(root), '.confirm')!, 'Ghi đè').click();
    expect(JSON.parse(storage.getItem(saveKey('1'))!).state.shopName).toBe('Quán Bạn');
  });

  it('upgrades an old save version from a link', async () => {
    const storage = createMemoryStorage();
    const old = game('Quán Cũ', 4) as unknown as Record<string, unknown>;
    for (const k of ['seed', 'shopLevel', 'xp', 'missions']) delete old[k];
    const { root } = boot(storage, await encodeTransfer(fileOf(old as unknown as GameState, 1)));
    await settle(root);
    pick(root, '3').click();
    const written = JSON.parse(storage.getItem(saveKey('3'))!);
    expect(written.version).toBe(SAVE_VERSION);
    expect(written.state.shopName).toBe('Quán Cũ');
    expect(typeof written.state.shopLevel).toBe('number');
  });

  for (const [name, payload, reason] of [
    ['a cut-short link', async () => (await encodeTransfer(fileOf(game('Quán', 3)))).slice(0, 40), 'Link bị hỏng'],
    ['an empty #save=', async () => '', 'Link bị hỏng'],
    ['a link to JSON that is not a save', async () => encodeTransfer('{"hello":1}'), 'không phải bản lưu'],
    ['a link to a broken save', async () => encodeTransfer(JSON.stringify({ version: SAVE_VERSION, savedAt: 1, state: { shopName: 'X' } })), 'bị hỏng hoặc thiếu'],
    ['a link from a newer game version', async () => encodeTransfer(JSON.stringify({ version: 99, savedAt: 1, state: { shopName: 'X' } })), 'phiên bản game mới hơn'],
  ] as const) {
    it(`refuses ${name}, says why, and changes no slot`, async () => {
      const storage = createMemoryStorage();
      seed(storage, '1', game('Quán Của Tôi', 9));
      const before = snapshot(storage);
      const { root, shell } = boot(storage, await payload());
      expect(shell.screen).toBe('load');
      await settle(root);
      expect(status(root)).toContain('Không nhận được ván từ link.');
      expect(status(root)).toContain(reason);
      expect(q(importGroup(root), '.status-line')!.getAttribute('role')).toBe('alert');
      expect(q(importGroup(root), '[data-import-slot]')).toBeNull();
      expect(document.activeElement).toBe(button(root, 'Nhập file'));
      expect(snapshot(storage)).toEqual(before);
    });
  }

  it('a file picked while the link is still read wins', async () => {
    const storage = createMemoryStorage();
    const { root } = boot(storage, await encodeTransfer(fileOf(game('Quán Link', 30))));
    const input = q<HTMLInputElement>(importGroup(root), 'input[type="file"]')!;
    const text = fileOf(game('Quán File', 5));
    Object.defineProperty(input, 'files', { value: [{ name: 'x.json', size: text.length, text: () => Promise.resolve(text) }], configurable: true });
    input.dispatchEvent(new Event('change'));
    await settle(root);
    await new Promise((r) => setTimeout(r, 20));
    expect(q(importGroup(root), '.save-row')!.textContent).toContain('Quán File');
  });

  it('without a link the shell opens on the Main Menu as before', () => {
    const { shell } = boot(createMemoryStorage());
    expect(shell.screen).toBe('menu');
  });
});
