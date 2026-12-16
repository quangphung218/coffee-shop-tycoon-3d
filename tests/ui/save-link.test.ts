// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SAVE_VERSION, saveGame, saveKey, type WritableSlot } from '../../src/save/save';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { encodeTransfer } from '../../src/save/transfer';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { createLoadGame } from '../../src/ui/screens/loadGame';
import { mountGame } from '../../src/ui/screens/game';
import { createMainMenu } from '../../src/ui/screens/mainMenu';
import { createMenuShell, type ShellOptions } from '../../src/ui/screens/menuShell';
import { createShell, type Shell } from '../../src/ui/screens/shell';

// #172: Tải game opens with no save, so Nhập file is reachable on a new browser.
// #176: a `#save=` link opens Tải game on its save and asks for Ô lưu 1–3.

const T0 = 1_800_000_000_000;
const shells: { dispose(): void }[] = [];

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
const importStatus = status;
const pick = (root: ParentNode, slot: string): HTMLButtonElement => q<HTMLButtonElement>(importGroup(root), `[data-import-slot="${slot}"]`)!;
// UX-608: the link's save is asked about in its own block at the top of Tải game.
const linkGroup = (root: ParentNode): HTMLElement => q(root, '[data-group="link"]')!;
const linkStatus = (root: ParentNode): string => q(linkGroup(root), '.status-line')!.textContent ?? '';
const linkPick = (root: ParentNode, slot: string): HTMLButtonElement => q<HTMLButtonElement>(linkGroup(root), `[data-import-slot="${slot}"]`)!;
/** The line under a slot that says what the import did (UX-608). */
const slotNote = (root: ParentNode, slot: string): HTMLElement | null => q(root, `[data-slot="${slot}"] [data-note="import"]`);
function button(root: ParentNode, text: string): HTMLButtonElement {
  const b = [...root.querySelectorAll<HTMLButtonElement>('button')].find((x) => x.textContent?.includes(text) && !x.closest('[hidden]'));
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
