import { shownRating } from '../../i18n/shownRating';

/** Display formats from design/NOTES.md: 25.000đ, 3,8, 07:00. */

function groupThousands(n: number): string {
  return String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** 25000 → "25.000đ", −450000 → "−450.000đ". */
export function formatMoney(dong: number): string {
  return `${dong < 0 ? '−' : ''}${groupThousands(dong)}đ`;
}

/** Sums from this many đồng show compact in formatMoneyShort. */
export const SHORT_MONEY_FROM = 10_000_000;

/** Debts from this many đồng show compact in formatMoneyShort (debts are rarely past SHORT_MONEY_FROM). */
export const SHORT_DEBT_FROM = 1_000_000;

/** "99,9" below 100 of the unit, whole from there ("110"): three figures either way. */
function threeFigures(units: number): string {
  const one = Math.round(units * 10) / 10;
  return one < 100 ? one.toFixed(1).replace('.', ',') : String(Math.round(units));
}

/**
 * Compact money, one way wherever a big sum shows (UX-513): 109582093 →
 * "110 tr", 16021873815 → "16,0 tỷ", 300000000 → "300 tr"; one decimal below
 * 100 of the unit, whole from 100, a space before "tr" / "tỷ". Below
 * SHORT_MONEY_FROM the same as formatMoney, except debts from
 * SHORT_DEBT_FROM: −2150000 → "−2,15 tr", two decimals.
 */
export function formatMoneyShort(dong: number): string {
  const abs = Math.abs(Math.round(dong));
  if (dong < 0 && abs >= SHORT_DEBT_FROM && abs < SHORT_MONEY_FROM) {
    const tr = Math.round(abs / 10_000) / 100;
    if (tr < 10) return `−${tr.toFixed(2).replace('.', ',')} tr`;
  } else if (abs < SHORT_MONEY_FROM) return formatMoney(dong);
  const sign = dong < 0 ? '−' : '';
  const tr = threeFigures(abs / 1_000_000);
  if (tr.length < 4 || tr.includes(',')) return `${sign}${tr} tr`;
  return `${sign}${threeFigures(abs / 1_000_000_000)} tỷ`;
}

/**
 * The phone's status bar (#162): formatMoneyShort, and also compact from
 * 1 tr up ("3,1 tr"), so the sum fits the one 52 px row at 320 px.
 * Debts keep formatMoneyShort's two decimals.
 */
export function formatMoneyTight(dong: number): string {
  const abs = Math.abs(Math.round(dong));
  if (dong < 0 || abs < SHORT_DEBT_FROM || abs >= SHORT_MONEY_FROM) return formatMoneyShort(dong);
  return `${threeFigures(abs / 1_000_000)} tr`;
}

/** The full sum for a `title` beside a formatMoneyShort that shortened it (UX-513); empty when nothing was shortened. */
export function fullMoneyTitle(dong: number | null | undefined): string {
  return dong != null && formatMoneyShort(dong) !== formatMoney(dong) ? formatMoney(dong) : '';
}

/** 702 → "11:42". */
export function formatClock(minute: number): string {
  const m = Math.max(0, Math.floor(minute));
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** 3.84 → "3,8". */
export function formatRating(rating: number): string {
  return shownRating(rating).toFixed(1).replace('.', ',');
}

/** Epoch ms → "21:00, 13/10/2026" in local time. */
export function formatSavedAt(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}
