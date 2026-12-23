import { afterEach, describe, expect, it, vi } from 'vitest';
import { SAVE_VERSION, openSave, saveGame } from '../../src/save/save';
import { createMemoryStorage } from '../../src/save/storage';
import { IMPORT_MAX_BYTES, decodeTransfer, encodeTransfer, readImport } from '../../src/save/transfer';
import { TRANSFER_HASH, clearTransfer, keepTransfer, readTransfer } from '../../src/save/transferLink';
import { createNewGame } from '../../src/sim/state';
import { playDay } from '../integration/helpers';

// #176: a save in a `#save=` link, deflate-raw then base64url, read back
// through readImport like Nhập file (#130).

// No @types/node here: deflate-raw and base64url by the web APIs the game uses.
const b64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const out = await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
  return new Uint8Array(out);
}
const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('#176 save link payload', () => {
  it('gives back the exact save text, and only URL-safe characters on the way', async () => {
    const s = createNewGame('Cà Phê Gió Mùa ☕', 'normal', 42);
    playDay(s);
    const storage = createMemoryStorage();
    expect(saveGame(s, '1', storage, 1_000).ok).toBe(true);
    const opened = openSave('1', storage);
    if (!opened.ok) throw new Error(opened.error.message);
    const payload = await encodeTransfer(opened.value.text);
    expect(payload).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(payload.length).toBeLessThan(opened.value.text.length / 2);
    const back = await decodeTransfer(payload);
    expect(back).toEqual({ ok: true, text: opened.value.text });
    // Plain deflate-raw and base64url: another encoder's payload reads the same.
    expect(await decodeTransfer(b64url(await deflateRaw(bytesOf(opened.value.text))))).toEqual({ ok: true, text: opened.value.text });
  });

  it('reads every base64url length (no padding) back', async () => {
    for (const text of ['a', 'ab', 'abc', 'abcd', 'abcde', '{"x":1}']) expect(await decodeTransfer(await encodeTransfer(text))).toEqual({ ok: true, text });
  });

  it('says bad_link for a payload that is not base64url, cut short, not deflate, not UTF-8, or empty', async () => {
    const good = await encodeTransfer(JSON.stringify({ version: SAVE_VERSION, state: createNewGame('Quán', 'normal', 1) }));
    for (const payload of ['', 'abc+/=', 'ab cd', good.slice(0, Math.floor(good.length / 2)), good.slice(0, -1) + '!', 'x', b64url(bytesOf('plain text, not deflate')), b64url(await deflateRaw(new Uint8Array([0xff, 0xfe, 0xc0])))]) {
      expect(await decodeTransfer(payload), payload.slice(0, 20)).toEqual({ ok: false, kind: 'bad_link' });
    }
  });

  it('stops reading past IMPORT_MAX_BYTES, as Nhập file refuses a larger file', async () => {
    const bomb = await encodeTransfer(' '.repeat(IMPORT_MAX_BYTES + 1));
    expect(bomb.length).toBeLessThan(10_000);
    // ok and kind apart: a failing toEqual would diff 5 MB of text.
    const r = await decodeTransfer(bomb);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.kind).toBe('bad_link');
    const fits = await encodeTransfer(' '.repeat(IMPORT_MAX_BYTES));
    expect((await decodeTransfer(fits)).ok).toBe(true);
  });

  it('says unsupported when the browser has no DecompressionStream', async () => {
    const good = await encodeTransfer('{}');
    vi.stubGlobal('DecompressionStream', undefined);
    expect(await decodeTransfer(good)).toEqual({ ok: false, kind: 'unsupported' });
  });

  it('feeds readImport: an old save upgrades, a newer one is refused', async () => {
    const state = createNewGame('Quán Cũ', 'normal', 3) as unknown as Record<string, unknown>;
    for (const k of ['seed', 'shopLevel', 'xp', 'missions']) delete state[k];
    const v1 = await decodeTransfer(await encodeTransfer(JSON.stringify({ version: 1, savedAt: 1, state: { ...state, events: [] } })));
    if (!v1.ok) throw new Error(v1.kind);
    const r = readImport(v1.text);
    expect(r.ok && r.value.version).toBe(SAVE_VERSION);
    const v99 = await decodeTransfer(await encodeTransfer(JSON.stringify({ version: 99, savedAt: 1, state })));
    if (!v99.ok) throw new Error(v99.kind);
    expect(readImport(v99.text)).toEqual({ ok: false, kind: 'newer' });
  });
});

describe('#176 readTransfer, clearTransfer', () => {
  function page(hash: string) {
    const replaceState = vi.fn();
    return { loc: { hash, pathname: '/coffee-shop-tycoon-3d/', search: '?lang=en' }, history: { state: { k: 1 }, replaceState }, replaceState };
  }

  it('reads the payload without touching the address; clear takes the fragment off, keeping path and query', () => {
    const p = page(`${TRANSFER_HASH}AbC-_9`);
    expect(readTransfer(p.loc)).toBe('AbC-_9');
    expect(p.replaceState).not.toHaveBeenCalled();
    clearTransfer(p.loc, p.history);
    expect(p.replaceState).toHaveBeenCalledWith({ k: 1 }, '', '/coffee-shop-tycoon-3d/?lang=en');
  });

  it('keepTransfer puts the payload back as readTransfer reads it, keeping path and query (#193)', () => {
    const p = page('');
    keepTransfer(p.loc, p.history, 'AbC-_9');
    expect(p.replaceState).toHaveBeenCalledWith({ k: 1 }, '', '/coffee-shop-tycoon-3d/?lang=en#save=AbC-_9');
  });

  it('reads an empty payload for a bare #save= (Tải game says the link is broken)', () => {
    expect(readTransfer(page(TRANSFER_HASH).loc)).toBe('');
  });

  it('leaves any other address alone', () => {
    for (const hash of ['', '#', '#settings', '#Save=abc', '#xsave=abc']) {
      const p = page(hash);
      expect(readTransfer(p.loc)).toBeNull();
      clearTransfer(p.loc, p.history);
      expect(p.replaceState).not.toHaveBeenCalled();
    }
  });
});
