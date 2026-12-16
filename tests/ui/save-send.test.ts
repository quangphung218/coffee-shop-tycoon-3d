// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveGame, saveKey, type WritableSlot } from '../../src/save/save';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { decodeTransfer } from '../../src/save/transfer';
import { TRANSFER_HASH } from '../../src/save/transferLink';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { QR_MAX_BYTES } from '../../src/ui/core/qr';
import { createLoadGame } from '../../src/ui/screens/loadGame';

// #176 Chuyển sang máy khác on Tải game: a `#save=` link of the slot's bytes
// at the click. Web Share opens the share sheet, else Chép link. A QR code
// only when the link fits one code; else one line: chat app or Xuất file.

const T0 = 1_800_000_000_000;

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  for (const k of ['share', 'canShare', 'clipboard'] as const) delete (navigator as unknown as Record<string, unknown>)[k];
});

function game(name: string, day = 3): GameState {
  const s = createNewGame(name, 'normal', 5);
  Object.assign(s, { runId: `run-${name}`, day });
  return s;
}

/** A game whose save does not compress into one QR code: 400 reviews of random text. */
function longGame(name: string): GameState {
  const s = game(name, 30);
  let seed = 9;
  const word = () => {
    let w = '';
    for (let i = 0; i < 12; i++) w += String.fromCharCode(97 + ((seed = (seed * 1103515245 + 12345) % 2147483648) % 26));
    return w;
  };
  s.reviews = Array.from({ length: 400 }, (_, i) => ({ day: 1 + (i % 30), stars: 3, text: word(), author: word() }));
  return s;
}

function seed(storage: StorageLike, slot: WritableSlot, state: GameState, at = T0 - 60_000): string {
  const r = saveGame(state, slot, storage, at);
  if (!r.ok) throw new Error(r.error.message);
  return storage.getItem(saveKey(slot))!;
}

function open(storage: StorageLike) {
  const screen = createLoadGame(storage, { onLoaded: vi.fn(), onBack: vi.fn() });
  document.body.append(screen.el);
  screen.el.hidden = false;
  screen.onShow?.();
  return screen.el;
}

function stubShare(impl: (data: ShareData) => Promise<void> = () => Promise.resolve()) {
  const share = vi.fn(impl);
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  return share;
}
function stubClipboard(impl: (text: string) => Promise<void>) {
  const writeText = vi.fn(impl);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  return writeText;
}

const q = <T extends Element = HTMLElement>(root: ParentNode, sel: string): T | null => root.querySelector<T>(sel as never) as T | null;
const panelOf = (el: ParentNode, slot: string): HTMLElement | null => q(el, `[data-slot="${slot}"] [data-note="transfer"]`);
async function waitPanel(el: ParentNode, slot: string): Promise<HTMLElement> {
  for (let i = 0; i < 100 && !panelOf(el, slot); i++) await new Promise((r) => setTimeout(r, 5));
  const p = panelOf(el, slot);
  if (!p) throw new Error('no transfer panel');
  await Promise.resolve();
  return p;
}
const send = (el: ParentNode, slot: string): void => q<HTMLButtonElement>(el, `[data-slot="${slot}"] [data-action="transfer"]`)!.click();

async function bytesIn(url: string): Promise<string> {
  expect(url.startsWith(`${location.origin}${location.pathname}${TRANSFER_HASH}`)).toBe(true);
  const r = await decodeTransfer(url.slice(url.indexOf(TRANSFER_HASH) + TRANSFER_HASH.length));
  if (!r.ok) throw new Error(r.kind);
  return r.text;
}

describe('#176 Chuyển sang máy khác', () => {
  it('is on every entry that loads, next to Xuất file, named for screen readers; not on empty or broken ones', () => {
    const storage = createMemoryStorage();
    seed(storage, '1', game('Quán Một', 9));
    storage.setItem(saveKey('3'), '{not json');
    const el = open(storage);
    const row = [...el.querySelectorAll('[data-slot="1"] .slot-actions button')].map((b) => b.getAttribute('data-action'));
    expect(row).toEqual(['load', 'export', 'transfer', 'delete']);
    expect(q(el, '[data-slot="1"] [data-action="transfer"]')!.getAttribute('aria-label')).toBe('Chuyển sang máy khác Quán Một, ngày 9, Ô lưu 1');
    expect(el.querySelectorAll('[data-action="transfer"]')).toHaveLength(1);
  });

  it('small save, no Web Share: QR code, the scan line and Chép link, which copies a link to the bytes at the click', async () => {
    const storage = createMemoryStorage();
    seed(storage, '1', game('Quán Nhỏ'));
    const el = open(storage);
    // Another tab saves a later moment after the list was drawn.
    const later = seed(storage, '1', game('Quán Nhỏ', 4), T0);
    const writeText = stubClipboard(() => Promise.resolve());
    send(el, '1');
    const panel = await waitPanel(el, '1');
    expect(panel.dataset.link).toBe('qr');
    const svg = q(panel, 'svg[role="img"]')!;
    expect(svg.getAttribute('aria-label')).toContain('Quán Nhỏ');
    expect(panel.textContent).toContain('Quét mã này bằng camera của máy kia');
    expect(q(panel, '[data-action="share-link"]')).toBeNull();
    const copy = q<HTMLButtonElement>(panel, '[data-action="copy-link"]')!;
    expect(document.activeElement).toBe(copy);
    copy.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(writeText).toHaveBeenCalledOnce();
    const url = writeText.mock.calls[0]![0];
    expect(new TextEncoder().encode(url).length).toBeLessThanOrEqual(QR_MAX_BYTES);
    expect(await bytesIn(url)).toBe(later);
    expect(q(panel, '.status-line')!.textContent).toContain('Đã chép link');
  });

  it('long save, no Web Share: no QR code, one line (chat app or Xuất file), Chép link', async () => {
    const storage = createMemoryStorage();
    const text = seed(storage, '2', longGame('Quán Lớn'));
    const el = open(storage);
    const writeText = stubClipboard(() => Promise.resolve());
    send(el, '2');
    const panel = await waitPanel(el, '2');
    expect(panel.dataset.link).toBe('long');
    expect(q(panel, 'svg')).toBeNull();
    expect(q(panel, '.slot-meta')!.textContent).toBe('Gửi link qua app chat sang máy kia, hoặc dùng Xuất file.');
    expect(panel.textContent).not.toMatch(/byte|QR/i);
    q<HTMLButtonElement>(panel, '[data-action="copy-link"]')!.click();
    await new Promise((r) => setTimeout(r, 0));
    const url = writeText.mock.calls[0]![0];
    expect(new TextEncoder().encode(url).length).toBeGreaterThan(QR_MAX_BYTES);
    expect(await bytesIn(url)).toBe(text);
  });

  it('long save, Web Share: opens the share sheet at once with the link; Chia sẻ link opens it again', async () => {
    const storage = createMemoryStorage();
    const text = seed(storage, '1', longGame('Quán Lớn'));
    const share = stubShare();
    const el = open(storage);
    send(el, '1');
    const panel = await waitPanel(el, '1');
    expect(share).toHaveBeenCalledOnce();
    const data = share.mock.calls[0]![0];
    expect(data.title).toBe('Quán Lớn');
    expect(await bytesIn(data.url!)).toBe(text);
    expect(q(panel, 'svg')).toBeNull();
    expect(q(panel, '[data-action="copy-link"]')).toBeNull();
    q<HTMLButtonElement>(panel, '[data-action="share-link"]')!.click();
    expect(share).toHaveBeenCalledTimes(2);
  });

  it('small save, Web Share: the share sheet and the QR code both', async () => {
    const storage = createMemoryStorage();
    seed(storage, '1', game('Quán Nhỏ'));
    const share = stubShare();
    const el = open(storage);
    send(el, '1');
    const panel = await waitPanel(el, '1');
    expect(share).toHaveBeenCalledOnce();
    expect(panel.dataset.link).toBe('qr');
    expect(q(panel, 'svg[role="img"]')).not.toBeNull();
  });

  it('a share sheet closed or refused leaves the panel and its button as they were', async () => {
    const storage = createMemoryStorage();
    seed(storage, '1', game('Quán Nhỏ'));
    stubShare(() => Promise.reject(new DOMException('no activation', 'NotAllowedError')));
    const el = open(storage);
    send(el, '1');
    const panel = await waitPanel(el, '1');
    await new Promise((r) => setTimeout(r, 0));
    expect(panel.isConnected).toBe(true);
    expect(q(panel, '[data-action="share-link"]')).not.toBeNull();
    expect(q(panel, '.status-line')!.textContent).toBe('');
  });

  it('Web Share that cannot take this link (canShare false) falls back to Chép link', async () => {
    const storage = createMemoryStorage();
    seed(storage, '1', game('Quán Nhỏ'));
    const share = stubShare();
    Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true });
    const el = open(storage);
    send(el, '1');
    const panel = await waitPanel(el, '1');
    expect(share).not.toHaveBeenCalled();
    expect(q(panel, '[data-action="copy-link"]')).not.toBeNull();
  });

  it('Chép link that fails, or no clipboard at all, says to use Xuất file', async () => {
    for (const fail of [() => stubClipboard(() => Promise.reject(new Error('denied'))), () => undefined]) {
      document.body.replaceChildren();
      delete (navigator as unknown as Record<string, unknown>).clipboard;
      fail();
      const storage = createMemoryStorage();
      seed(storage, '1', game('Quán Nhỏ'));
      const el = open(storage);
      send(el, '1');
      const panel = await waitPanel(el, '1');
      q<HTMLButtonElement>(panel, '[data-action="copy-link"]')!.click();
      await new Promise((r) => setTimeout(r, 0));
      const status = q(panel, '.status-line')!;
      expect(status.textContent).toContain('Không chép được link. Dùng Xuất file.');
      expect(status.getAttribute('role')).toBe('alert');
    }
  });

  it('Đóng closes the panel and gives the focus back; a second send replaces the first panel', async () => {
    const storage = createMemoryStorage();
    seed(storage, '1', game('Quán Một'));
    seed(storage, '2', game('Quán Hai'));
    const el = open(storage);
    send(el, '1');
    await waitPanel(el, '1');
    send(el, '2');
    await waitPanel(el, '2');
    expect(el.querySelectorAll('[data-note="transfer"]')).toHaveLength(1);
    const panel = panelOf(el, '2')!;
    [...panel.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'Đóng')!.click();
    expect(panelOf(el, '2')).toBeNull();
    expect(document.activeElement).toBe(q(el, '[data-slot="2"] [data-action="transfer"]'));
  });

  it('a slot that no longer opens says why in place and sends nothing', async () => {
    const storage = createMemoryStorage();
    seed(storage, '1', game('Quán Một'));
    const share = stubShare();
    const el = open(storage);
    storage.setItem(saveKey('1'), '{broken');
    send(el, '1');
    await new Promise((r) => setTimeout(r, 20));
    expect(panelOf(el, '1')).toBeNull();
    expect(share).not.toHaveBeenCalled();
    expect(q(el, '[data-slot="1"] [role="alert"]')).not.toBeNull();
  });
});
