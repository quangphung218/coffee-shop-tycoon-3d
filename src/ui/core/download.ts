import type { SlotInfo } from '../../save/slots';
import { h } from './dom';

/** Epoch ms → "20261209" in local time, for file names. */
export function dateStamp(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

/** `"Cà Phê Đêm!"` → `"ca-phe-dem"`: no accents, nothing a file name may not hold. */
export function slug(name: string): string {
  const plain = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return plain.slice(0, 40).replace(/-+$/, '') || 'quan';
}

/** Xuất file (#130): `coffee-shop-<shop>-day<N>-<yyyymmdd>.cst3d.json`, dated by the save (by `now` when it has no time). */
export function saveFileName(info: Pick<SlotInfo, 'shopName' | 'day' | 'savedAt'>, now: number = Date.now()): string {
  return `coffee-shop-${slug(info.shopName ?? '')}-day${info.day ?? 1}-${dateStamp(info.savedAt || now)}.cst3d.json`;
}

/**
 * Downloads `blob` as the file `name` through a blob URL and a hidden
 * `<a download>` appended to `host`. False where blob URLs are missing or
 * refuse the Blob (jsdom, locked-down browsers): the caller says so.
 */
export function downloadBlob(blob: Blob, name: string, host: HTMLElement): boolean {
  if (typeof URL.createObjectURL !== 'function') return false;
  let href: string;
  try {
    href = URL.createObjectURL(blob);
  } catch {
    return false;
  }
  const link = h('a', { attrs: { href, download: name } });
  link.hidden = true;
  host.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 0);
  return true;
}

/** downloadBlob for the JSON text `text` (save files, play log). */
export function downloadText(text: string, name: string, host: HTMLElement): boolean {
  let blob: Blob;
  try {
    blob = new Blob([text], { type: 'application/json' });
  } catch {
    return false;
  }
  return downloadBlob(blob, name, host);
}
