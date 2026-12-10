import { formatLocaleMoney } from '../../i18n/format';
import { formatMoney, formatMoneyShort, formatMoneyTight, formatRating, fullMoneyTitle } from './format';
import { currentLocale } from './i18n';

/**
 * Number formats in the current locale (#134), for UI text that shows a
 * value on its own; inside a catalogue string use {x:money} instead.
 */

/** "25.000đ" in vi, "25,000 ₫" in en. */
export function money(dong: number): string {
  return formatLocaleMoney(currentLocale(), dong);
}

/** A star rating with one decimal: "3,8" in vi, "3.8" in en. */
export function rating(value: number): string {
  const vi = formatRating(value);
  return currentLocale() === 'vi' ? vi : vi.replace(',', '.');
}

/**
 * Compact money (formatMoneyShort, UX-513): "110 tr", "16,0 tỷ" in vi,
 * "110M ₫", "16.0B ₫" in en; a sum it does not shorten reads as money().
 */
export function moneyShort(dong: number): string {
  return localShort(formatMoneyShort(dong), dong);
}

/** formatMoneyTight in the current locale: "3,1 tr" in vi, "3.1M ₫" in en (the phone's status bar, #162). */
export function moneyTight(dong: number): string {
  return localShort(formatMoneyTight(dong), dong);
}

/** A Vietnamese compact sum `vi` of `dong` in the current locale. */
function localShort(vi: string, dong: number): string {
  if (currentLocale() === 'vi') return vi;
  if (vi === formatMoney(dong)) return money(dong);
  return `${vi.replace(',', '.').replace(/ tr$/, 'M').replace(/ tỷ$/, 'B')} ₫`;
}

/** The full sum for a `title` beside a moneyShort that shortened it; empty when nothing was shortened. */
export function moneyTitle(dong: number | null | undefined): string {
  return fullMoneyTitle(dong) ? money(dong!) : '';
}
