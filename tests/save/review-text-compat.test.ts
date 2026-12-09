// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { migrate } from '../../src/save/save';
import { SAVE_VERSION } from '../../src/save/slots';
import { createNewGame } from '../../src/sim/state';
import type { GameState, Review } from '../../src/sim/types';
import { setLocale } from '../../src/ui/core/i18n';
import { reviewText } from '../../src/ui/core/names';
import { reviewItem } from '../../src/ui/report/reviews';
import { playDay } from '../integration/helpers';

/**
 * #134: a review stores `textId`, the sentence it came from, next to its
 * Vietnamese `text`. A save from before it loads with the id of the sentence
 * its text matches (state.reviews and the last report's), so the review shows
 * in English too; a text that matches no sentence keeps no id and shows as
 * stored in vi and as a neutral sentence in en. No save version bump.
 */

type Raw = Record<string, unknown>;

function loaded(state: unknown): GameState {
  const r = migrate(JSON.parse(JSON.stringify({ version: SAVE_VERSION, savedAt: 1, state })));
  if (!r.ok) throw new Error(r.error.message);
  return r.value.state;
}

/** A played game with reviews, saved as a build before textId would have written it. */
function oldSave(): Raw {
  const s = createNewGame('Quán Cũ', 'normal', 7);
  for (let i = 0; i < 3 && s.reviews.length < 3; i++) playDay(s);
  expect(s.reviews.length).toBeGreaterThan(0);
  expect(s.lastReport?.reviews.length).toBeGreaterThan(0);
  const raw = JSON.parse(JSON.stringify(s)) as Raw & { reviews: Raw[]; lastReport: { reviews: Raw[] } };
  for (const r of [...raw.reviews, ...raw.lastReport.reviews]) delete r.textId;
  return raw;
}

afterEach(() => setLocale('vi'));

describe('#134 review sentence ids in old saves', () => {
  it('the sim writes a textId whose Vietnamese sentence is the stored text', () => {
    const s = createNewGame('Quán Mới', 'normal', 7);
    playDay(s);
    expect(s.reviews.length).toBeGreaterThan(0);
    for (const r of s.reviews) {
      expect(r.textId, r.text).toMatch(/^(general|office|student|regular|connoisseur|family)\.\w+\.\d$/);
      expect(reviewText(r)).toBe(r.text);
    }
  });

  it('gives each old review the id of its sentence, in state.reviews and the last report', () => {
    const raw = oldSave();
    const s = loaded(raw);
    const reviews = [...s.reviews, ...(s.lastReport?.reviews ?? [])];
    for (const r of reviews) expect(r.textId, r.text).toBeDefined();
    // The same sentence ids a new game writes.
    const fresh = createNewGame('Quán Cũ', 'normal', 7);
    for (let i = 0; i < 3 && fresh.reviews.length < 3; i++) playDay(fresh);
    expect(s.reviews.map((r) => r.textId)).toEqual(fresh.reviews.map((r) => r.textId));
  });

  it('shows an old review in vi as stored and in en from the matched sentence', () => {
    const s = loaded(oldSave());
    const review = s.reviews[0]!;
    expect(reviewItem(review).querySelector('p')!.textContent).toBe(`"${review.text}"`);
    setLocale('en');
    const en = reviewItem(review).querySelector('p')!.textContent!;
    expect(en).not.toBe(`"${review.text}"`);
    expect(en).not.toMatch(/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i);
  });

  it('keeps no id for a text that matches no sentence: vi shows it, en shows a neutral sentence', () => {
    const raw = oldSave() as Raw & { reviews: Raw[] };
    raw.reviews[0] = { day: 1, stars: 5, text: 'Một câu cũ không còn trong danh mục.', author: 'Lan' };
    raw.reviews[1] = { day: 1, stars: 2, text: 'Câu cũ khác.', author: 'Minh', reason: 'long_wait' };
    raw.reviews[2] = { day: 1, stars: 4, text: 'Phục vụ nhanh, vừa gọi đã có nước.', author: 'Hoa', textId: 'gone.fast_service.9' };
    const s = loaded(raw);
    const [a, b, c] = s.reviews as [Review, Review, Review];
    expect(a.textId).toBeUndefined();
    expect(b.textId).toBeUndefined();
    // An unknown id is dropped, then the text finds its sentence.
    expect(c.textId).toBe('general.fast_service.0');
    expect([reviewText(a), reviewText(b), reviewText(c)]).toEqual([a.text, b.text, c.text]);
    setLocale('en');
    expect(reviewText(a)).toBe('A pleasant visit.');
    expect(reviewText(b)).toBe('Such a long wait, and still no drink.');
    expect(reviewText(c)).toBe('Quick service: my drink came right after I ordered.');
    // Without the migration (a review built in memory), en still finds the sentence by its text.
    expect(reviewText({ text: 'Quán đẹp, ngồi rất thích.', stars: 5 })).toBe('A lovely shop, a great place to sit.');
  });
});
