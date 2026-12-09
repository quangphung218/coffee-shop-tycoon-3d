import type { GameState, Review, ReviewReason } from '../../sim/types';
import type { MessageKey } from '../../i18n/vi';
import { h, setChildren, Watcher } from '../core/dom';
import { t } from '../core/i18n';
import { reviewText } from '../core/names';
import { rating } from '../core/l10n';
import { avatarIcon, REVIEW_REASON_ICONS } from '../core/iconMap';
import { icon } from '../core/icons';
import { reviewAuthorName } from '../core/regularNames';
import { registerPanel, type PanelContext, type PanelHandle } from '../hud/panels';

/** A reason chip: its text, read in the current locale, and whether it is the green chip. */
function reason(key: MessageKey, good: boolean): { readonly label: string; readonly good: boolean } {
  return {
    get label() {
      return t(key);
    },
    good,
  };
}

/** Chip text for the main reason behind a review; `good` picks the green or red chip. */
export const REASON_INFO: Readonly<Record<ReviewReason, { readonly label: string; readonly good: boolean }>> = {
  fast_service: reason('report.reason.fast_service', true),
  tasty: reason('report.reason.tasty', true),
  nice_decor: reason('report.reason.nice_decor', true),
  long_wait: reason('report.reason.long_wait', false),
  out_of_stock: reason('report.reason.out_of_stock', false),
  dirty_table: reason('report.reason.dirty_table', false),
};

const MAX_STARS = 5;

/**
 * Read as "4 trên 5 sao". `row` draws five star icons (filled, then empty) for
 * a review; otherwise one star and the rating with one decimal ("3,8").
 */
export function starsEl(stars: number, row = true, prefix = ''): HTMLElement {
  const full = Math.max(0, Math.min(MAX_STARS, Math.round(stars)));
  const num = Number.isInteger(stars) ? String(stars) : rating(stars);
  const attrs = { role: 'img', 'aria-label': t('report.stars.aria', { prefix, stars: num }) };
  if (!row) return h('span', { class: 'rpt-stars', attrs }, icon('i-star'), h('b', { class: 'rpt-stars-num', text: num }));
  return h(
    'span',
    { class: 'rpt-stars is-row', attrs },
    ...Array.from({ length: MAX_STARS }, (_, i) => icon(i < full ? 'i-star' : 'i-star-empty', { size: 16, class: i < full ? 'star' : 'star-empty' })),
  );
}

function reasonChip(reason: ReviewReason): HTMLElement {
  const info = REASON_INFO[reason];
  return h('span', { class: `rpt-chip ${info.good ? 'is-good' : 'is-bad'}`, attrs: { 'data-reason': reason } }, icon(REVIEW_REASON_ICONS[reason], { size: 16 }), info.label);
}

/** Same author → same avatar look; give it the stored (Vietnamese) name, so the avatar is the same in every locale. */
function authorLook(author: string): number {
  let n = 0;
  for (const ch of author) n = (n * 31 + (ch.codePointAt(0) ?? 0)) % 9973;
  return n;
}

/** One review card: avatar, author, stars, day, quote and the reason chip. */
export function reviewItem(review: Review): HTMLLIElement {
  return h(
    'li',
    { class: 'rpt-review', attrs: { 'data-stars': review.stars } },
    avatarIcon(authorLook(review.author), { size: 32, class: 'rpt-review-av' }),
    h('div', { class: 'rpt-review-head' }, h('span', { class: 'rpt-review-name', text: reviewAuthorName(review.author) }), starsEl(review.stars), h('span', { class: 'rpt-review-time', text: t('report.review.day', { day: review.day }) })),
    h('p', { text: `"${reviewText(review)}"` }),
    review.reason ? h('div', { class: 'rpt-chips' }, reasonChip(review.reason)) : null,
  );
}

/** Newest first. */
export function newestFirst(reviews: readonly Review[], limit = reviews.length): Review[] {
  return reviews.slice(-limit).reverse();
}

/** "Đồ uống ngon · 7" chips for the reasons customers gave, most mentioned first. */
export function reasonSummary(reviews: readonly Review[]): { reason: ReviewReason; count: number }[] {
  const counts = new Map<ReviewReason, number>();
  for (const r of reviews) if (r.reason) counts.set(r.reason, (counts.get(r.reason) ?? 0) + 1);
  return [...counts].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
}

/** Empty state that says how reviews appear, with an optional action button. */
export function reviewsEmpty(action?: HTMLElement): HTMLElement {
  return h(
    'div',
    { class: 'rpt-empty', attrs: { 'data-empty': 'reviews' } },
    icon('i-reviews', { size: 48, class: 'rpt-empty-icon' }),
    h('p', { class: 'rpt-strong', text: t('report.reviews.emptyTitle') }),
    h('p', { class: 'rpt-muted', text: t('report.reviews.emptyText') }),
    action ?? null,
  );
}

/** Fills `el` with the reason summary and the newest reviews, or the empty state. */
export function fillReviews(el: HTMLElement, reviews: readonly Review[], emptyAction?: HTMLElement): void {
  if (reviews.length === 0) {
    setChildren(el, reviewsEmpty(emptyAction));
    return;
  }
  const themes = reasonSummary(reviews);
  setChildren(
    el,
    themes.length > 0
      ? h(
          'div',
          {},
          h('p', { class: 'rpt-h4', text: t('report.reviews.themes') }),
          h(
            'div',
            { class: 'rpt-chips' },
            ...themes.map(({ reason, count }) => {
              const chip = reasonChip(reason);
              chip.append(` · ${count}`);
              return chip;
            }),
          ),
        )
      : null,
    h('ul', { class: 'rpt-list', attrs: { 'aria-label': t('report.reviews.list') } }, ...newestFirst(reviews).map(reviewItem)),
  );
}

/** Dock panel "Đánh giá": every kept review, newest first. */
export function renderReviewsPanel(body: HTMLElement, ctx: PanelContext): PanelHandle {
  const list = h('div', { class: 'rpt-reviews' });
  const w = new Watcher<GameState>().watch(
    // Reviews are only appended (oldest dropped), so the newest one tells when the list changed.
    (s) => s.reviews[s.reviews.length - 1],
    (_, s) => fillReviews(list, s.reviews),
  );
  body.append(list);
  const state = ctx.getState();
  if (state) w.run(state);
  else setChildren(list, h('p', { class: 'rpt-muted', text: t('report.reviews.noGame') }));
  return { update: (s) => w.run(s) };
}

export const REVIEWS_PANEL_ID = 'reviews';

/**
 * Dock group of the Reviews button: its own group after "Phát triển", so a
 * divider keeps it out of Marketing/Nâng cấp (design/p20 §5).
 */
export const REVIEWS_DOCK_GROUP = 'feedback';

/** Adds the Reviews button to the dock. Returns a function that removes it. */
export function registerReviewsPanel(): () => void {
  return registerPanel(REVIEWS_PANEL_ID, () => t('report.reviews.panel'), 'i-reviews', renderReviewsPanel, undefined, REVIEWS_DOCK_GROUP);
}
