// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SAVE_VERSION, saveGame, saveKey, type WritableSlot } from '../../src/save/save';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { encodeTransfer } from '../../src/save/transfer';
import { TRANSFER_HASH, clearTransfer } from '../../src/save/transferLink';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { createLoadGame } from '../../src/ui/screens/loadGame';
import { mountGame } from '../../src/ui/screens/game';
import { createMainMenu } from '../../src/ui/screens/mainMenu';
import { createMenuShell, type ShellOptions } from '../../src/ui/screens/menuShell';
import { createShell, type Shell } from '../../src/ui/screens/shell';
import { menuButton } from './menuButton';

// #172: Tải game opens with no save, so Nhập file is reachable on a new browser.
// #176: a `#save=` link opens Tải game on its save and asks for Ô lưu 1–3.

const T0 = 1_800_000_000_000;
const shells: { dispose(): void }[] = [];

afterEach(() => {
  for (const s of shells.splice(0)) s.dispose();
  history.replaceState(null, '', '/');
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
const importStatus = status;
const pick = (root: ParentNode, slot: string): HTMLButtonElement => q<HTMLButtonElement>(importGroup(root), `[data-import-slot="${slot}"]`)!;
// UX-608: the link's save is asked about in its own block at the top of Tải game.
const linkGroup = (root: ParentNode): HTMLElement => q(root, '[data-group="link"]')!;
const linkStatus = (root: ParentNode): string => q(linkGroup(root), '.status-line')!.textContent ?? '';
const linkPick = (root: ParentNode, slot: string): HTMLButtonElement => q<HTMLButtonElement>(linkGroup(root), `[data-import-slot="${slot}"]`)!;
/** The line under a slot that says what the import did (UX-608). */
const slotNote = (root: ParentNode, slot: string): HTMLElement | null => q(root, `[data-slot="${slot}"] [data-note="import"]`);
function button(root: ParentNode, text: string): HTMLButtonElement {
  const b = menuButton(root, text) ?? [...root.querySelectorAll<HTMLButtonElement>('button')].find((x) => x.textContent?.includes(text) && !x.closest('[hidden]'));
  if (!b) throw new Error(`no button "${text}"`);
  return b;
}
/** Waits until the link is read (CompressionStream runs off the task queue). */
async function settle(root: ParentNode): Promise<void> {
  for (let i = 0; i < 50 && linkStatus(root).includes('Đang đọc'); i++) await new Promise((r) => setTimeout(r, 5));
}

function boot(storage: StorageLike, transfer: string | null = null, onTransferTaken = vi.fn()) {
  const root = document.createElement('div');
  document.body.append(root);
  const shell: Shell = createShell({ root, storage, settings: { ...DEFAULT_SETTINGS }, seed: () => 7, transfer, onTransferTaken });
  shells.push(shell);
  return { root, shell, onTransferTaken };
}

/** The menu first and the game part later, as main.ts does: `before` runs while the game chunk is still loading. */
function bootLate(storage: StorageLike, transfer: string, before: (menu: ReturnType<typeof createMenuShell>, root: HTMLElement) => void) {
  const root = document.createElement('div');
  document.body.append(root);
  const onTransferTaken = vi.fn();
  const options: ShellOptions = { root, storage, settings: { ...DEFAULT_SETTINGS }, seed: () => 7, transfer, onTransferTaken };
  const menu = createMenuShell(options);
  shells.push(menu);
  before(menu, root);
  const game = mountGame(menu, options);
  menu.attachGame(game);
  return { root, menu, game, onTransferTaken };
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
    const ask = q(linkGroup(root), '.save-row')!;
    expect(ask.textContent).toMatch(/Link có ván Quán Điện Thoại \(ngày 30, 12,5\s?tr/);
    expect(document.activeElement).toBe(linkPick(root, '1'));
    expect(snapshot(storage)).toEqual(before);
    linkPick(root, '2').click();
    const written = JSON.parse(storage.getItem(saveKey('2'))!);
    expect(written.state.shopName).toBe('Quán Điện Thoại');
    expect(written.state.day).toBe(30);
    // UX-608: what happened is said under Ô lưu 2, and the link's block is gone.
    expect(slotNote(root, '2')!.textContent).toContain('Đã nhập ván Quán Điện Thoại vào Ô lưu 2');
    expect(linkGroup(root).hidden).toBe(true);
    expect(document.activeElement).toBe(q(root, '[data-slot="2"] [data-action="load"]'));
    // Written: Tải game opened again does not offer it a second time.
    button(root, 'Quay lại').click();
    button(root, 'Tải game').click();
    await settle(root);
    expect(q(linkGroup(root), '.save-row')).toBeNull();
  });

  it('over a filled slot asks first, and Huỷ keeps the slot as it was', async () => {
    const storage = createMemoryStorage();
    const mine = seed(storage, '1', game('Quán Của Tôi', 9));
    const { root } = boot(storage, await encodeTransfer(fileOf(game('Quán Bạn', 30))));
    await settle(root);
    linkPick(root, '1').click();
    const box = q(linkGroup(root), '.confirm')!;
    expect(box).not.toBeNull();
    expect(storage.getItem(saveKey('1'))).toBe(mine);
    button(box, 'Huỷ').click();
    expect(storage.getItem(saveKey('1'))).toBe(mine);
    expect(q(linkGroup(root), '.save-row')!.textContent).toContain('Link có ván Quán Bạn');
  });

  it('asks again when the slot changed between the question and the click (same name, same day, other bytes)', async () => {
    const storage = createMemoryStorage();
    seed(storage, '1', game('Quán Của Tôi', 9));
    const { root } = boot(storage, await encodeTransfer(fileOf(game('Quán Bạn', 30))));
    await settle(root);
    linkPick(root, '1').click();
    // Another tab saves the same game again into Ô lưu 1 while the question is up.
    const later = seed(storage, '1', game('Quán Của Tôi', 9, { money: 1 }));
    button(q(linkGroup(root), '.confirm')!, 'Ghi đè').click();
    expect(storage.getItem(saveKey('1'))).toBe(later);
    expect(q(linkGroup(root), '.confirm')).not.toBeNull();
    button(q(linkGroup(root), '.confirm')!, 'Ghi đè').click();
    expect(JSON.parse(storage.getItem(saveKey('1'))!).state.shopName).toBe('Quán Bạn');
  });

  it('upgrades an old save version from a link', async () => {
    const storage = createMemoryStorage();
    const old = game('Quán Cũ', 4) as unknown as Record<string, unknown>;
    for (const k of ['seed', 'shopLevel', 'xp', 'missions']) delete old[k];
    const { root } = boot(storage, await encodeTransfer(fileOf(old as unknown as GameState, 1)));
    await settle(root);
    linkPick(root, '3').click();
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
      expect(linkStatus(root)).toContain('Không nhận được ván từ link.');
      expect(linkStatus(root)).toContain(reason);
      expect(q(linkGroup(root), '.status-line')!.getAttribute('role')).toBe('alert');
      expect(q(linkGroup(root), '[data-import-slot]')).toBeNull();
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
    expect(linkGroup(root).hidden).toBe(true);
  });

  it('not JSON in the link: refused with the Nhập file reason', async () => {
    const storage = createMemoryStorage();
    const { root } = boot(storage, await encodeTransfer('not json at all'));
    await settle(root);
    expect(linkStatus(root)).toContain('Không nhận được ván từ link. File này không phải bản lưu');
    expect(storage.length).toBe(0);
  });

  it('a slot write that fails says so and keeps the slot choice', async () => {
    const storage = createMemoryStorage();
    const { root } = boot(storage, await encodeTransfer(fileOf(game('Quán Bạn', 30))));
    await settle(root);
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    linkPick(root, '1').click();
    expect(linkStatus(root)).toContain('Không lưu được');
    expect(q(linkGroup(root), '.save-row')!.textContent).toContain('Link có ván Quán Bạn');
  });

  it('Quay lại keeps the link save on offer: Tải game opened again asks again; Huỷ drops it', async () => {
    const storage = createMemoryStorage();
    const { root, shell } = boot(storage, await encodeTransfer(fileOf(game('Quán Bạn', 30))));
    await settle(root);
    button(root, 'Quay lại').click();
    expect(shell.screen).toBe('menu');
    button(root, 'Tải game').click();
    await settle(root);
    expect(q(linkGroup(root), '.save-row')!.textContent).toContain('Link có ván Quán Bạn');
    expect(document.activeElement).toBe(linkPick(root, '1'));
    button(linkGroup(root), 'Huỷ').click();
    button(root, 'Quay lại').click();
    button(root, 'Tải game').click();
    await settle(root);
    expect(q(linkGroup(root), '.save-row')).toBeNull();
    expect(storage.length).toBe(0);
  });

  it('a refused link is not offered again', async () => {
    const { root } = boot(createMemoryStorage(), 'not*base64');
    await settle(root);
    expect(linkStatus(root)).toContain('Link bị hỏng');
    button(root, 'Quay lại').click();
    button(root, 'Tải game').click();
    await settle(root);
    expect(linkStatus(root)).toBe('');
    expect(linkGroup(root).hidden).toBe(true);
    expect(q(linkGroup(root), '.save-row')).toBeNull();
  });

  it('a file picked over a link save on offer replaces it for good', async () => {
    const storage = createMemoryStorage();
    const { root } = boot(storage, await encodeTransfer(fileOf(game('Quán Link', 30))));
    await settle(root);
    const input = q<HTMLInputElement>(importGroup(root), 'input[type="file"]')!;
    const text = fileOf(game('Quán File', 5));
    Object.defineProperty(input, 'files', { value: [{ name: 'x.json', size: text.length, text: () => Promise.resolve(text) }], configurable: true });
    input.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 0));
    expect(linkGroup(root).hidden).toBe(true);
    button(importGroup(root), 'Huỷ').click();
    button(root, 'Quay lại').click();
    button(root, 'Tải game').click();
    await settle(root);
    expect(q(linkGroup(root), '.save-row')).toBeNull();
  });

  describe('the game part arriving after the menu (main.ts)', () => {
    it('on the menu: opens Tải game on the link, then the address drops it', async () => {
      const { root, menu, onTransferTaken } = bootLate(createMemoryStorage(), await encodeTransfer(fileOf(game('Quán Bạn', 30))), (m) => {
        expect(m.screens.current).toBe('menu');
      });
      expect(menu.screens.current).toBe('load');
      expect(onTransferTaken).toHaveBeenCalledOnce();
      await settle(root);
      expect(q(linkGroup(root), '.save-row')!.textContent).toContain('Quán Bạn');
    });

    for (const pressed of ['Ván mới', 'Tải game'] as const) {
      it(`the link wins over ${pressed} pressed while loading`, async () => {
        const { root, menu } = bootLate(createMemoryStorage(), await encodeTransfer(fileOf(game('Quán Bạn', 30))), (_m, r) => button(r, pressed).click());
        expect(menu.screens.current).toBe('load');
        await settle(root);
        expect(q(linkGroup(root), '.save-row')!.textContent).toContain('Quán Bạn');
      });
    }

    it.each([
      ['a link', 'v1.x', null],
      ['Ván mới', null, 'Ván mới'],
      ['Tải game', null, 'Tải game'],
      ['Cài đặt, which needs no game part', null, 'Cài đặt'],
    ])('%s asks for the game part ahead of its turn', async (what, transfer, pressed) => {
      const root = document.createElement('div');
      document.body.append(root);
      const onGameWanted = vi.fn();
      const menu = createMenuShell({ root, storage: createMemoryStorage(), settings: { ...DEFAULT_SETTINGS }, transfer, onGameWanted });
      shells.push(menu);
      await Promise.resolve();
      if (pressed) button(root, pressed).click();
      expect(onGameWanted.mock.calls.length > 0).toBe(!what.startsWith('Cài đặt'));
    });

    it('a new language keeps the link save on offer', async () => {
      const { root, menu, game: g } = bootLate(createMemoryStorage(), await encodeTransfer(fileOf(game('Quán Bạn', 30))), () => undefined);
      await settle(root);
      menu.screens.show('menu');
      g.relocalize();
      button(root, 'Tải game').click();
      await settle(root);
      expect(q(linkGroup(root), '.save-row')!.textContent).toContain('Quán Bạn');
    });

    it('in Cài đặt: stays there, the address keeps the link; Xong opens Tải game on it', async () => {
      const { root, menu, onTransferTaken } = bootLate(createMemoryStorage(), await encodeTransfer(fileOf(game('Quán Bạn', 30))), (m) => m.openSettings());
      expect(menu.screens.current).toBe('settings');
      expect(onTransferTaken).not.toHaveBeenCalled();
      button(menu.screens.get('settings')!.el, 'Xong').click();
      expect(menu.screens.current).toBe('load');
      expect(onTransferTaken).toHaveBeenCalledOnce();
      await settle(root);
      expect(q(linkGroup(root), '.save-row')!.textContent).toContain('Quán Bạn');
    });
  });

  describe('UX-608 the link block at the top of Tải game', () => {
    it('is the first block of the screen, under its own heading, above the slots and Nhập từ file', async () => {
      const storage = createMemoryStorage();
      const { root } = boot(storage, await encodeTransfer(fileOf(game('Quán Bạn', 30))));
      await settle(root);
      const block = linkGroup(root);
      expect(block.hidden).toBe(false);
      expect(q(block, '.section-title')!.textContent).toBe('Ván gửi từ máy khác');
      expect(q(block, '.save-row')!.textContent).toContain('Link có ván Quán Bạn');
      const card = block.closest('.card')!;
      const groups = [...card.querySelectorAll<HTMLElement>('.slot-group')].filter((g) => !g.hidden);
      expect(groups[0]).toBe(block);
      expect(block.compareDocumentPosition(q(card, '[data-group="manual"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(block.compareDocumentPosition(importGroup(root)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // Nhập từ file stays as it is: its hint and button, no question.
      expect(q(importGroup(root), '.save-row')).toBeNull();
      expect(q(importGroup(root), '[data-action="import"]')).not.toBeNull();
    });

    it('hides with no link, and after Huỷ', async () => {
      const { root } = boot(createMemoryStorage(), await encodeTransfer(fileOf(game('Quán Bạn', 30))));
      await settle(root);
      button(linkGroup(root), 'Huỷ').click();
      expect(linkGroup(root).hidden).toBe(true);
      expect(document.activeElement).toBe(button(root, 'Nhập file'));
      const plain = createLoadGame(createMemoryStorage(), { onLoaded: vi.fn(), onBack: vi.fn() });
      document.body.append(plain.el);
      plain.onShow?.();
      expect(linkGroup(plain.el).hidden).toBe(true);
    });

    it('over a filled slot: the question to overwrite is in the link block; the done line sits under the slot', async () => {
      const storage = createMemoryStorage();
      seed(storage, '1', game('Quán Của Tôi', 9));
      const { root } = boot(storage, await encodeTransfer(fileOf(game('Quán Bạn', 30))));
      await settle(root);
      linkPick(root, '1').click();
      button(q(linkGroup(root), '.confirm')!, 'Ghi đè').click();
      expect(slotNote(root, '1')!.textContent).toContain('Đã nhập ván Quán Bạn vào Ô lưu 1');
      expect(slotNote(root, '1')!.getAttribute('role')).toBe('status');
      expect(slotNote(root, '2')).toBeNull();
      expect(linkGroup(root).hidden).toBe(true);
      expect(importStatus(root)).toBe('');
    });

    it('scrolls the "Đã nhập" line on screen after focusing the slot (360×640 at Lớn)', async () => {
      const scrolled: Element[] = [];
      const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
      const had = Object.getOwnPropertyDescriptor(proto, 'scrollIntoView');
      Object.defineProperty(proto, 'scrollIntoView', {
        configurable: true,
        value(this: Element) {
          scrolled.push(this);
        },
      });
      try {
        const { root } = boot(createMemoryStorage(), await encodeTransfer(fileOf(game('Quán Bạn', 30))));
        await settle(root);
        scrolled.length = 0;
        linkPick(root, '1').click();
        expect(scrolled.at(-1)).toBe(slotNote(root, '1'));
      } finally {
        if (had) Object.defineProperty(proto, 'scrollIntoView', had);
        else delete proto['scrollIntoView'];
      }
    });

    it('a refused link says why in the link block, not under Nhập từ file', async () => {
      const { root } = boot(createMemoryStorage(), 'not*base64');
      await settle(root);
      expect(linkGroup(root).hidden).toBe(false);
      expect(linkStatus(root)).toContain('Link bị hỏng');
      expect(importStatus(root)).toBe('');
    });
  });

  it('without a link the shell opens on the Main Menu as before', () => {
    const { shell } = boot(createMemoryStorage());
    expect(shell.screen).toBe('menu');
  });
});

describe('#198 a #save= link pasted into the tab that already runs the game', () => {
  const linkOf = (name: string): Promise<string> => encodeTransfer(fileOf(game(name, 30)));
  /** As the address bar does: only the fragment changes, so the page gets a hashchange and no load. */
  async function paste(fragment: string): Promise<void> {
    const changed = new Promise((r) => window.addEventListener('hashchange', r, { once: true }));
    location.hash = fragment;
    await changed;
    await new Promise((r) => setTimeout(r, 0));
  }
  /** The shell with the address wired as in main.ts. */
  const open = (storage: StorageLike) => boot(storage, null, vi.fn(() => clearTransfer(location, history)));
  /** The toast that says a link waits for the Main Menu. */
  const told = (root: ParentNode): number => [...root.querySelectorAll('.toast-title')].filter((e) => e.textContent === 'Đã nhận link ván' && e.nextElementSibling?.textContent === 'Về màn hình chính để chọn ô lưu.').length;
  const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
  const shown = (root: ParentNode): HTMLElement => q(root, '.ui-screen:not([hidden])')!;
  const asked = (root: ParentNode): string => q(linkGroup(root), '.save-row')?.textContent ?? '';

  it('on the Main Menu: opens Tải game on the save, drops the fragment, writes nothing', async () => {
    const storage = createMemoryStorage();
    seed(storage, '1', game('Quán Của Tôi', 9));
    const before = snapshot(storage);
    const { root, shell, onTransferTaken } = open(storage);
    expect(shell.screen).toBe('menu');
    await paste(TRANSFER_HASH + (await linkOf('Quán Bạn')));
    expect(shell.screen).toBe('load');
    await settle(root);
    expect(asked(root)).toContain('Link có ván Quán Bạn (ngày 30');
    expect(document.activeElement).toBe(linkPick(root, '1'));
    expect(onTransferTaken).toHaveBeenCalledOnce();
    expect(location.hash).toBe('');
    expect(snapshot(storage)).toEqual(before);
    // Offered already: a game started from here is not told about it.
    shell.startGame(game('Quán Của Tôi', 9));
    await tick();
    expect(told(root)).toBe(0);
  });

  it('the same link pasted again after Huỷ is offered again', async () => {
    const { root, shell } = open(createMemoryStorage());
    const link = TRANSFER_HASH + (await linkOf('Quán Bạn'));
    await paste(link);
    await settle(root);
    button(linkGroup(root), 'Huỷ').click();
    button(root, 'Quay lại').click();
    await paste(link);
    expect(shell.screen).toBe('load');
    await settle(root);
    expect(asked(root)).toContain('Quán Bạn');
  });

  it('on Tải game: a second link replaces the first at once', async () => {
    const { root, shell } = open(createMemoryStorage());
    await paste(TRANSFER_HASH + (await linkOf('Quán Một')));
    await settle(root);
    await paste(TRANSFER_HASH + (await linkOf('Quán Hai')));
    expect(shell.screen).toBe('load');
    await settle(root);
    expect(asked(root)).toContain('Quán Hai');
    expect(location.hash).toBe('');
  });

  it('in a running day: the game goes on untouched, the address keeps the link; back on the Main Menu it is offered', async () => {
    const storage = createMemoryStorage();
    const { root, shell } = open(storage);
    shell.startGame(game('Quán Của Tôi', 9));
    const playing = shell.state;
    const before = snapshot(storage);
    await paste(TRANSFER_HASH + (await linkOf('Quán Bạn')));
    expect(shell.screen).toBeNull();
    expect(shell.state).toBe(playing);
    expect(shell.state!.paused).toBe(false);
    expect(snapshot(storage)).toEqual(before);
    expect(location.hash).toContain(TRANSFER_HASH);
    expect(told(root)).toBe(1);
    shell.openPause();
    expect(shell.screen).toBe('pause');
    button(root.querySelector('.ui-screen:not([hidden])')!, 'Về').click();
    await new Promise((r) => setTimeout(r, 0));
    expect(shell.screen).toBe('load');
    expect(location.hash).toBe('');
    await settle(root);
    expect(asked(root)).toContain('Quán Bạn');
    // The run was saved on the way out, into its own line, and the link into no slot.
    expect([...snapshot(storage).values()].filter((v) => v.includes('Quán Của Tôi'))).toHaveLength(1);
    expect([...snapshot(storage).values()].some((v) => v.includes('Quán Bạn'))).toBe(false);
  });

  it('on Ván mới: the form stays; Quay lại opens Tải game on the link', async () => {
    const { root, shell } = open(createMemoryStorage());
    button(root, 'Ván mới').click();
    await paste(TRANSFER_HASH + (await linkOf('Quán Bạn')));
    expect(shell.screen).toBe('newGame');
    button(root, 'Quay lại').click();
    await new Promise((r) => setTimeout(r, 0));
    expect(shell.screen).toBe('load');
    await settle(root);
    expect(asked(root)).toContain('Quán Bạn');
    expect(document.activeElement).toBe(linkPick(root, '1'));
  });

  it('shows the Main Menu to every listener first, then Tải game', async () => {
    const root = document.createElement('div');
    document.body.append(root);
    const options: ShellOptions = { root, storage: createMemoryStorage(), settings: { ...DEFAULT_SETTINGS } };
    const menu = createMenuShell(options);
    shells.push(menu);
    menu.attachGame(mountGame(menu, options));
    menu.screens.show('newGame');
    await paste(TRANSFER_HASH + (await linkOf('Quán Bạn')));
    const shown: (string | null)[] = [];
    menu.screens.onChange((name) => shown.push(name));
    button(root, 'Quay lại').click();
    await new Promise((r) => setTimeout(r, 0));
    expect(shown).toEqual(['menu', 'load']);
  });

  it('on Ván mới, then a game is started: the shop says the link waits, once', async () => {
    const { root, shell } = open(createMemoryStorage());
    button(root, 'Ván mới').click();
    await paste(TRANSFER_HASH + (await linkOf('Quán Bạn')));
    expect(told(root)).toBe(0);
    shell.startGame(game('Quán Của Tôi', 1));
    await tick();
    expect(told(root)).toBe(1);
    q<HTMLButtonElement>(root, '.toast-close')!.click();
    shell.openPause();
    button(shown(root), 'Tiếp tục').click();
    await tick();
    expect(shell.screen).toBeNull();
    expect(told(root)).toBe(0);
  });

  it('on Tạm dừng, and in Cài đặt opened from it: the screens stay, the notice shows back in the shop', async () => {
    const { root, shell } = open(createMemoryStorage());
    shell.startGame(game('Quán Của Tôi', 9));
    shell.openPause();
    button(shown(root), 'Cài đặt').click();
    expect(shell.screen).toBe('settings');
    await paste(TRANSFER_HASH + (await linkOf('Quán Bạn')));
    expect(shell.screen).toBe('settings');
    button(shown(root), 'Xong').click();
    await tick();
    expect(shell.screen).toBe('pause');
    expect(told(root)).toBe(0);
    button(shown(root), 'Tiếp tục').click();
    await tick();
    expect(told(root)).toBe(1);
    expect(location.hash).toContain(TRANSFER_HASH);
  });

  it('in Cài đặt opened from the Main Menu: Xong opens Tải game on the link', async () => {
    const { root, shell } = open(createMemoryStorage());
    button(root, 'Cài đặt').click();
    await paste(TRANSFER_HASH + (await linkOf('Quán Bạn')));
    expect(shell.screen).toBe('settings');
    button(shown(root), 'Xong').click();
    expect(shell.screen).toBe('load');
    await settle(root);
    expect(asked(root)).toContain('Quán Bạn');
  });

  for (const over of ['weekEnd', 'bankrupt'] as const) {
    it(`on the ${over} screen: stays there; back on the Main Menu it is offered`, async () => {
      const root = document.createElement('div');
      document.body.append(root);
      const options: ShellOptions = { root, storage: createMemoryStorage(), settings: { ...DEFAULT_SETTINGS } };
      const menu = createMenuShell(options);
      shells.push(menu);
      const shell = mountGame(menu, options);
      menu.attachGame(shell);
      shell.startGame(game('Quán Của Tôi', 7));
      menu.screens.show(over);
      await paste(TRANSFER_HASH + (await linkOf('Quán Bạn')));
      expect(shell.screen).toBe(over);
      shell.showMenu();
      await tick();
      expect(shell.screen).toBe('load');
      await settle(root);
      expect(asked(root)).toContain('Quán Bạn');
    });
  }

  it('on Tải game: a later link, even a broken one, replaces the question of a picked file and writes nothing', async () => {
    const storage = createMemoryStorage();
    const { root } = open(storage);
    button(root, 'Tải game').click();
    const input = q<HTMLInputElement>(importGroup(root), 'input[type="file"]')!;
    const text = fileOf(game('Quán File', 5));
    Object.defineProperty(input, 'files', { value: [{ name: 'x.json', size: text.length, text: () => Promise.resolve(text) }], configurable: true });
    input.dispatchEvent(new Event('change'));
    await tick();
    expect(q(importGroup(root), '.save-row')).not.toBeNull();
    await paste(`${TRANSFER_HASH}not*base64`);
    await settle(root);
    expect(linkStatus(root)).toContain('Link bị hỏng');
    expect(q(importGroup(root), '.save-row')).toBeNull();
    expect(q(linkGroup(root), '.save-row')).toBeNull();
    expect(storage.length).toBe(0);
  });

  it('while the game chunk is loading: waits for it, the last link wins', async () => {
    const root = document.createElement('div');
    document.body.append(root);
    const options: ShellOptions = { root, storage: createMemoryStorage(), settings: { ...DEFAULT_SETTINGS }, transfer: await linkOf('Quán Một'), onTransferTaken: () => clearTransfer(location, history) };
    const menu = createMenuShell(options);
    shells.push(menu);
    await paste(TRANSFER_HASH + (await linkOf('Quán Hai')));
    expect(menu.screens.current).toBe('menu');
    expect(location.hash).toContain(TRANSFER_HASH);
    menu.attachGame(mountGame(menu, options));
    expect(menu.screens.current).toBe('load');
    await settle(root);
    expect(asked(root)).toContain('Quán Hai');
  });

  it('a broken link says why, as at start', async () => {
    const { root, shell } = open(createMemoryStorage());
    await paste(`${TRANSFER_HASH}not*base64`);
    expect(shell.screen).toBe('load');
    await settle(root);
    expect(linkStatus(root)).toContain('Không nhận được ván từ link. Link bị hỏng');
    expect(location.hash).toBe('');
  });

  it('any other fragment does nothing', async () => {
    const { shell, onTransferTaken } = open(createMemoryStorage());
    await paste('#about');
    expect(shell.screen).toBe('menu');
    expect(onTransferTaken).not.toHaveBeenCalled();
    expect(location.hash).toBe('#about');
  });

  it('another fragment does not drop a link that waits for the Main Menu', async () => {
    const { root, shell } = open(createMemoryStorage());
    button(root, 'Ván mới').click();
    await paste(TRANSFER_HASH + (await linkOf('Quán Bạn')));
    await paste('#about');
    button(root, 'Quay lại').click();
    await new Promise((r) => setTimeout(r, 0));
    expect(shell.screen).toBe('load');
    await settle(root);
    expect(asked(root)).toContain('Quán Bạn');
    expect(location.hash).toBe('#about');
  });

  it('stops listening once disposed', async () => {
    const { shell, onTransferTaken } = open(createMemoryStorage());
    shell.dispose();
    shells.splice(0);
    await paste(TRANSFER_HASH + (await linkOf('Quán Bạn')));
    expect(onTransferTaken).not.toHaveBeenCalled();
  });
});
