import { migrate, saveGame, type Result, type SaveFile } from './save';
import { isObject, type ManualSlot } from './slots';
import { defaultStorage, type StorageLike } from './storage';

/*
 * A save as a file (#130): Xuất file writes a slot's exact bytes, Nhập file
 * reads one back into Ô lưu 1–3 through saveGame, the same write as Tạm dừng
 * › Lưu vào Ô N, so the multi-tab and line rules (#83, #112, #120) still hold.
 */

/** A file larger than this is not a save (one is 20–60 kB at week 40). */
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;

/** Why a file was not taken: not JSON, JSON that is not a save, a newer game's save, or a save missing what a game needs. */
export type ImportErrorKind = 'not_json' | 'not_save' | 'newer' | 'broken';

export type ImportResult = { ok: true; value: SaveFile } | { ok: false; kind: ImportErrorKind };

/**
 * Reads a file's text as a save and brings it to SAVE_VERSION (migrate, the
 * same gate as loading a slot). A save is an object with a `state` object, or
 * a bare version-0 state, which has a shop name; anything else is not_save.
 */
export function readImport(text: string): ImportResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, kind: 'not_json' };
  }
  if (!isObject(raw) || !(isObject(raw.state) || typeof raw.shopName === 'string')) return { ok: false, kind: 'not_save' };
  const r = migrate(raw);
  if (r.ok) return r;
  return { ok: false, kind: r.error.kind === 'version_unsupported' ? 'newer' : 'broken' };
}

/**
 * Writes an imported save into a manual slot through saveGame. What the
 * wrapper held beyond the game belongs to the other browser: its analytics
 * consent is not taken ('unasked', so loading the slot keeps this browser's
 * choice), a `rescue` flag is dropped, and a save time ahead of this clock
 * becomes now, so the slot is never "Mới nhất" over a game played since.
 */
export function importSave(file: SaveFile, slot: ManualSlot, storage: StorageLike = defaultStorage(), now: number = Date.now()): Result<SaveFile> {
  const savedAt = Math.min(file.savedAt || now, now);
  return saveGame(file.state, slot, storage, savedAt, 'unasked');
}

/*
 * A save in a link (#176): `…/#save=<payload>`, where the payload is the save
 * text, deflate-raw (CompressionStream) then base64url. A fragment never goes
 * to the server. transferLink.ts takes it off the address at start; Tải game
 * reads it here, then through readImport like Nhập file.
 */

/** Why a link gave no save text: damaged or cut short, or the browser has no DecompressionStream. */
export type TransferErrorKind = 'bad_link' | 'unsupported';

export type TransferText = { ok: true; text: string } | { ok: false; kind: TransferErrorKind };

const BASE64URL = /^[A-Za-z0-9_-]+$/;

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Null when `s` is not unpadded base64url. */
function fromBase64Url(s: string): Uint8Array | null {
  if (!BASE64URL.test(s) || s.length % 4 === 1) return null;
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** `bytes` through a (de)compression stream; null when the output passes `max` bytes. Rejects on broken input. */
async function through(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, max: number): Promise<Uint8Array | null> {
  const source = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(bytes);
      c.close();
    },
  });
  const reader = source.pipeThrough(stream as ReadableWritablePair<Uint8Array, Uint8Array>).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The `#save=` payload of a save text. */
export async function encodeTransfer(text: string): Promise<string> {
  const packed = await through(new TextEncoder().encode(text), new CompressionStream('deflate-raw'), Infinity);
  return toBase64Url(packed!);
}

/** The save text in a `#save=` payload; never more than IMPORT_MAX_BYTES, as Nhập file. */
export async function decodeTransfer(payload: string): Promise<TransferText> {
  if (typeof DecompressionStream !== 'function') return { ok: false, kind: 'unsupported' };
  const packed = fromBase64Url(payload);
  if (!packed) return { ok: false, kind: 'bad_link' };
  try {
    const bytes = await through(packed, new DecompressionStream('deflate-raw'), IMPORT_MAX_BYTES);
    if (!bytes) return { ok: false, kind: 'bad_link' };
    return { ok: true, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    // Not deflate-raw, cut short, or not UTF-8.
    return { ok: false, kind: 'bad_link' };
  }
}
