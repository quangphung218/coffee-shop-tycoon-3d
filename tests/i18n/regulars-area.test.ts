// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { STAFF_NAMES } from '../../src/i18n/personNames';
import { MENU } from '../../src/sim/data/menu';
import { BEAT_VARIANTS, TEMPLATE_IDS, generatedId, generatedProfile, generatedVisits } from '../../src/sim/data/regularChain';
import { MILESTONE_COUNT, MILESTONE_VISITS } from '../../src/sim/data/regularMilestones';
import { NEW_REGULARS, REGULARS, regularById } from '../../src/sim/data/regulars';
import { dispatch } from '../../src/sim/index';
import { buildDailyReport } from '../../src/sim/report';
import { createNewGame } from '../../src/sim/state';
import type { GameState, RegularVisits, Review } from '../../src/sim/types';
import { setLocale } from '../../src/ui/core/i18n';
import { regularDish, regularName, regularProfession, regularStory, reviewAuthorName } from '../../src/ui/core/regularNames';
import { toastForEvent } from '../../src/ui/hud/events';
import { renderTasksPanel } from '../../src/ui/panels/tasks';
import { renderSummary, reportMilestones } from '../../src/ui/report/report';
import { fillReviews } from '../../src/ui/report/reviews';
import fixture from '../fixtures/regulars-vi.json';

// #134 stream C: the regulars' book and every person name in both locales.
// The fixture holds the Vietnamese texts as the code wrote them before the
// catalogue move (commit 1be94f2): vi must stay byte-identical.

const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const RAW_KEY = /\b(regulars|data|panels|hud|report)\.\w/;
const SHOP = 'Quán Thử Nghiệm';
const sentences = (story: string): string[] => story.split(/(?<=[.!?])\s+/).filter(Boolean);
const NAMED = [...REGULARS, ...NEW_REGULARS];

afterEach(() => {
  setLocale('vi');
  document.body.replaceChildren();
});

function expectEnglishText(text: string, label = text): void {
  expect(text, label).not.toMatch(VIETNAMESE);
  expect(text, label).not.toMatch(/[{}]|undefined|  /);
  expect(text, label).not.toMatch(RAW_KEY);
}

describe('#134 regulars in Vietnamese: the same text as before the catalogue', () => {
  it('keeps the staff pool, its order and so every RNG draw', () => {
    expect(STAFF_NAMES).toEqual(fixture.staffNames);
  });

  it('writes the 16 named regulars: name, dish and four stories', () => {
    expect(fixture.named.map((e) => e.id)).toEqual(NAMED.map((r) => r.id));
    for (const e of fixture.named) {
      expect(regularById(e.id)!.name).toBe(e.name);
      expect(regularName(e.id)).toBe(e.name);
      expect(regularDish(e.id)).toBe(e.favoriteDish);
      expect([1, 2, 3, 4].map((m) => regularStory(e.id, m))).toEqual(e.stories);
    }
  });

  it('composes generated regulars exactly as generatedProfile did', () => {
    for (const g of fixture.generated) {
      const p = generatedProfile(g.k);
      expect([p.id, p.name, p.look, p.visits], g.id).toEqual([g.id, g.name, g.look, g.visits]);
      expect(regularName(g.id)).toBe(g.name);
      expect(regularProfession(g.id), g.id).toBe(g.profession);
      expect(regularDish(g.id), g.id).toBe(g.favoriteDish);
      expect([1, 2, 3, 4].map((m) => regularStory(g.id, m)), g.id).toEqual(g.stories);
    }
  });

  it('reads an unknown id or milestone as nothing, never a raw key', () => {
    expect(regularName('nobody')).toBe('nobody');
    expect(regularDish('nobody')).toBe('');
    expect(regularStory('nobody', 1)).toBe('');
    expect(regularStory('co_lan', 0)).toBe('');
    expect(regularStory('co_lan', 5)).toBe('');
    expect(regularProfession('co_lan')).toBe('');
  });
});

describe('#134 regulars in English', () => {
  it('names regulars by their given name, without tone marks or form of address', () => {
    setLocale('en');
    expect(NAMED.map((r) => regularName(r.id))).toEqual(['Lan', 'Minh', 'Tuan', 'Hoa', 'Vy', 'Hung', 'Thao', 'Khoa', 'Mai', 'Duc', 'Ngoc', 'Bay', 'Nam', 'Tu', 'Phong', 'Linh']);
    expect(regularName(generatedId(0))).toBe('Hang');
    expect(regularName(generatedId(60))).toBe('Thanh Hang');
    expect(regularName(generatedId(6000))).toBe(generatedProfile(6000).given.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D'));
  });

  it('writes the named regulars: dish and two-sentence stories in English', () => {
    setLocale('en');
    for (const r of NAMED) {
      expectEnglishText(regularDish(r.id), r.id);
      expect(regularDish(r.id).length).toBeGreaterThan(0);
      for (let m = 1; m <= MILESTONE_COUNT; m++) {
        const story = regularStory(r.id, m);
        expectEnglishText(story, `${r.id} ${m}`);
        expect(sentences(story), story).toHaveLength(2);
      }
    }
  });

  it('composes every template in every beat variant and round in English', () => {
    setLocale('en');
    const variants = new Set<string>();
    // k = 0..47 is each of the 16 templates in rounds 0, 1 and 2; k up to 95 covers every beat variant of each.
    for (let k = 0; k < 96; k++) {
      const id = generatedId(k);
      const p = generatedProfile(k);
      const name = regularName(id);
      expectEnglishText(name, id);
      expectEnglishText(regularProfession(id), id);
      expectEnglishText(regularDish(id), id);
      expect(regularProfession(id).length).toBeGreaterThan(0);
      if (p.round > 0) expect(regularProfession(id)).toContain(`on Street ${p.round + 1}`);
      for (let m = 1; m <= MILESTONE_COUNT; m++) {
        const story = regularStory(id, m);
        expectEnglishText(story, `${id} ${m}`);
        expect(sentences(story), story).toHaveLength(2);
        expect(story.startsWith(name), story).toBe(true);
        variants.add(`${p.template}:${m}:${(k + m - 1) % BEAT_VARIANTS}`);
      }
    }
    expect(variants.size).toBe(TEMPLATE_IDS.length * MILESTONE_COUNT * BEAT_VARIANTS);
    // Professions stay unique in English too.
    const professions = Array.from({ length: 96 }, (_, k) => regularProfession(generatedId(k)));
    expect(new Set(professions).size).toBe(professions.length);
  });

  it('shows review authors without form of address or tone marks, and keeps the avatar', () => {
    const reviews = ['Chị Thảo', 'Bình', 'Anh Đức', generatedProfile(60).name, 'An'].map((author, i) => ({ day: 1, stars: 4, reason: 'tasty', author, text: 'x' + i }) as Review);
    const render = (): HTMLElement => {
      const root = document.createElement('div');
      fillReviews(root, reviews);
      return root;
    };
    const english: Record<string, string> = { 'Chị Thảo': 'Thao', Bình: 'Binh', 'Anh Đức': 'Duc', [generatedProfile(60).name]: 'Thanh Hang', An: 'An' };
    const vi = render();
    const shown = [...vi.querySelectorAll('.rpt-review-name')].map((e) => e.textContent!);
    expect([...shown].sort()).toEqual(reviews.map((r) => r.author).sort());
    setLocale('en');
    const en = render();
    expect([...en.querySelectorAll('.rpt-review-name')].map((e) => e.textContent)).toEqual(shown.map((n) => english[n]));
    expect([...en.querySelectorAll('.rpt-review-av')].map((e) => e.outerHTML)).toEqual([...vi.querySelectorAll('.rpt-review-av')].map((e) => e.outerHTML));
    expect(reviewAuthorName('Anh')).toBe('Anh');
  });

  it('names regulars and staff in the toasts', () => {
    const state = createNewGame(SHOP, 'normal', 42);
    state.day = 3;
    setLocale('en');
    expect(toastForEvent({ type: 'regular_arrived', customerId: 1, regularId: 'chu_tuan', visits: 1 }, state, 1e9)!.title).toContain('Tuan');
    expect(toastForEvent({ type: 'regular_milestone', regularId: 'anh_duc', milestone: 1, visits: 52, tickets: 1 }, state)!.title).toContain('Duc');
    expect(dispatch(state, { type: 'hire_staff', candidateId: state.candidates[0]!.id, role: 'barista' })).toBe(true);
    const member = state.staff[0]!;
    member.name = 'Ngọc';
    const promoted = toastForEvent({ type: 'staff_promoted', staffId: member.id, level: 2 }, state)!.title;
    expect(promoted).toContain('Ngoc');
    expect(promoted).not.toMatch(VIETNAMESE);
  });
});

/** A game with the first eight, a season-2 regular and generated ones of rounds 0 and 1 in the book, with milestones reached. */
function bookGame(): GameState {
  const state = createNewGame(SHOP, 'normal', 42);
  state.day = 400;
  const seen = (visits: number, lastDay: number, succeededBy?: string): RegularVisits => ({ visits, firstDay: 2, lastDay, keptMilestones: 0, ...(succeededBy ? { succeededBy } : {}) });
  const regulars: Record<string, RegularVisits> = {};
  for (const r of REGULARS) regulars[r.id] = seen(MILESTONE_VISITS[r.id]![1]!, 300);
  // Chain: Cô Lan → Cô Mai → gen_0 → gen_8 → gen_16 (template 0, round 1).
  regulars.co_lan = seen(MILESTONE_VISITS.co_lan![3]!, 250, 'co_mai');
  regulars.co_mai = seen(MILESTONE_VISITS.co_mai![3]!, 320, generatedId(0));
  regulars[generatedId(0)] = seen(generatedVisits(0)[3], 360, generatedId(8));
  regulars[generatedId(8)] = seen(generatedVisits(8)[3], 390, generatedId(16));
  regulars[generatedId(16)] = seen(generatedVisits(16)[1], 399);
  state.regulars = regulars;
  return state;
}

/** Text of every regular row of the Việc panel, each reached cell opened in turn, with the names screen readers read. */
function bookText(state: GameState): string {
  const body = document.createElement('div');
  document.body.append(body);
  renderTasksPanel(body, { dispatch: (cmd) => dispatch(state, cmd), getState: () => state, close() {} });
  const lines: string[] = [];
  const read = (): void => {
    for (const row of body.querySelectorAll('[data-book]')) {
      lines.push(row.textContent ?? '');
      for (const el of row.querySelectorAll('[aria-label]')) lines.push(el.getAttribute('aria-label') ?? '');
    }
  };
  const ids = [...body.querySelectorAll<HTMLElement>('[data-book]')].map((r) => r.dataset.book!);
  expect(ids).toEqual(expect.arrayContaining(['co_lan', 'co_mai', generatedId(0), generatedId(8), generatedId(16)]));
  for (const id of ids) {
    body.querySelector<HTMLElement>(`[data-book="${id}"] [data-action="regular-page"]`)?.click();
    for (let m = 1; m <= MILESTONE_COUNT; m++) {
      body.querySelector<HTMLElement>(`[data-book="${id}"] [data-milestone="${m}"]`)?.click();
      read();
    }
  }
  body.remove();
  return lines.join('\n');
}

/** Drink names come from the menu table (another area); take them out. */
function withoutMenu(text: string): string {
  return [...MENU.map((m) => m.name)].sort((a, b) => b.length - a.length).reduce((s, n) => s.split(n).join(' '), text);
}

describe('#134 the regulars book, report milestones and reviews on screen', () => {
  it('Việc: the book in English has no Vietnamese and no raw key', () => {
    setLocale('en');
    const text = withoutMenu(bookText(bookGame()));
    const bad = text.split('\n').filter((l) => VIETNAMESE.test(l.split(SHOP).join(' ')) || RAW_KEY.test(l));
    expect(bad).toEqual([]);
    expect(text).toContain(regularStory('co_lan', 4));
    expect(text).toContain(regularStory(generatedId(16), 2));
    expect(text).toContain('Hang');
  });

  it('Việc: the book in Vietnamese shows the stories as before', () => {
    const text = bookText(bookGame());
    const lan = fixture.named.find((e) => e.id === 'co_lan')!;
    const g16 = fixture.generated.find((g) => g.k === 16)!;
    for (const s of lan.stories) expect(text).toContain(s);
    expect(text).toContain(g16.stories[1]);
    expect(text).toContain(g16.name);
    expect(text).toContain(lan.favoriteDish);
  });

  it('Tổng kết: the milestone list names regulars in the locale', () => {
    const state = createNewGame(SHOP, 'normal', 42);
    state.regulars = {
      chi_thao: { visits: MILESTONE_VISITS.chi_thao![0]!, firstDay: 2, lastDay: 5, keptMilestones: 0 },
      [generatedId(3)]: { visits: generatedVisits(3)[2], firstDay: 2, lastDay: 5, keptMilestones: 0 },
    };
    const vi = reportMilestones(state, 5);
    expect(vi.map((m) => m.name).sort()).toEqual(['Chị Thảo', generatedProfile(3).name].sort());
    setLocale('en');
    const en = reportMilestones(state, 5);
    expect(en.map((m) => m.name).sort()).toEqual(['Thao', regularName(generatedId(3))].sort());
    const root = document.createElement('div');
    root.append(...renderSummary(buildDailyReport(state), false, { deltas: null, week: null, milestones: en }));
    const block = root.querySelector('[data-block="milestones"]')?.textContent ?? '';
    expect(block).toContain('Thao');
    expect(block).not.toMatch(VIETNAMESE);
  });
});
