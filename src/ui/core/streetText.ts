import '../../i18n/viStreet';
import { FEAST_HIGH_PRICE_MULT, SELL_WAY_DEFS, storySet, wayPriceMult, type WayOrUsual } from '../../sim/data/street';
import type { StreetReasonCode, StreetResult, StreetStoryId, WeekResult } from '../../sim/types';
import type { IconId } from './icons';
import { h } from './dom';
import { icon } from './icons';
import { currentLocale, t } from './i18n';

/**
 * Words and icons of the street stories (#268), for the Monday box, the
 * panels and the week summary. Its Vietnamese strings come with this file, so
 * only the game chunk may import it.
 */

export const STORY_ICONS: Readonly<Record<StreetStoryId, IconId>> = { rival: 'i-trend-down', rush: 'i-people', feast: 'i-coin' };
export const WAY_ICONS: Readonly<Record<WayOrUsual, IconId>> = { soft: 'i-face-happy', high: 'i-coin', hands: 'i-role-server', usual: 'i-equal' };

export const storyText = (id: StreetStoryId): string => t(`street.story.${id}`);
export const wayName = (way: WayOrUsual): string => t(`street.way.${way}`);

const signedPct = (v: number): string => `${v < 0 ? '−' : '+'}${Math.round(Math.abs(v) * 100)}%`;

/** The one number of a way: "Bán −10%", "Bán +60%", "Lương +50%"; empty for the usual price. */
export function wayEffect(way: WayOrUsual, stories: readonly StreetStoryId[]): string {
  const wage = SELL_WAY_DEFS[way].wageMult - 1;
  if (wage !== 0) return t('street.effect.wage', { pct: signedPct(wage) });
  const price = wayPriceMult(way, stories) - 1;
  return price === 0 ? '' : t('street.effect.price', { pct: signedPct(price) });
}

/** One story, one line: its icon and its text. */
export function storyLine(id: StreetStoryId, size: 16 | 24 = 24): HTMLElement {
  return h('p', { class: 'street-story', attrs: { 'data-story': id } }, icon(STORY_ICONS[id], { size }), h('span', { text: storyText(id) }));
}

/** Why High adds less than with `feast` alone, in a week with `feast` and `rush`; empty in any other. */
export function highLessText(stories: readonly StreetStoryId[]): string {
  if (storySet(stories) !== 'feast+rush') return '';
  return t('street.feastRush', { pct: signedPct(wayPriceMult('high', stories) - 1), usual: signedPct(FEAST_HIGH_PRICE_MULT - 1) });
}

/** Guests a day for a sentence: "390", "1.600" (to the ten, as the model is no finer). */
export function guestCount(n: number): string {
  return (n >= 100 ? Math.round(n / 10) * 10 : Math.round(n)).toLocaleString(currentLocale() === 'vi' ? 'vi-VN' : 'en-US');
}

/** Reasons that open with "Chọn đúng cách bán": they have a second wording for a player who picked none. */
const RIGHT_WAY: ReadonlySet<StreetReasonCode> = new Set(['stockout', 'underserved', 'profit_short']);

/** Share of the target missing up to which the report says "chỉ còn thiếu". */
const NEAR_SHARE = 0.1;

/** The one sentence that says why the week ended as it did (streetResult's reason). */
export function reasonText(street: StreetResult, result: Pick<WeekResult, 'revenue' | 'revenueTarget' | 'profitTarget'>): string {
  // The week can miss 3 cups on revenue alone: "thiếu 0đ lãi" would say nothing.
  const onRevenue = street.reason === 'profit_short' && street.profitShort === 0;
  const code = onRevenue ? 'revenue_short' : street.reason;
  const params = {
    way: wayName(street.way ?? 'usual'),
    capacity: guestCount(street.capacity),
    wanted: guestCount(street.wanted),
    served: guestCount(street.served),
    n: street.stockouts,
    short: onRevenue ? Math.max(0, result.revenueTarget - result.revenue) : street.profitShort,
  };
  if (street.way === null && RIGHT_WAY.has(street.reason)) return t(`street.reason.${code as 'stockout' | 'underserved' | 'profit_short' | 'revenue_short'}.noWay`, params);
  const target = onRevenue ? result.revenueTarget : (result.profitTarget ?? 0);
  if ((code === 'profit_short' || code === 'revenue_short') && params.short > NEAR_SHARE * target) return t(`street.reason.${code}.far`, params);
  return t(`street.reason.${code}`, params);
}
