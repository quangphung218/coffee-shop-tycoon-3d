import type { GameState } from '../types';
import { generatedIndex, generatedProfile } from './regularChain';
import { REGULARS, generatedRegular, newRegularOrder, regularById, type Regular } from './regulars';

/**
 * Sổ khách quen (E-18, E-22): each named regular has four visit milestones at
 * visit counts of their own. A milestone is reached when the regular's counted
 * visits (`state.regulars[id].visits`) reach its `visits`, so the book is
 * derived from the counter older saves already keep. Reaching one fires
 * 'regular_milestone' and pays a little Tem; nothing else in the game reads
 * them. Stories and dishes are shown only: the UI reads them from the
 * catalogue (`regulars.*` keys, regularStory and regularDish in
 * src/ui/core/regularNames.ts), so this file keeps ids and numbers.
 */
export interface RegularMilestone {
  /** Counted visits that reach this milestone. */
  visits: number;
  /** Tem paid once, on the visit that reaches it. */
  tickets: number;
}

export interface RegularBookEntry {
  regularId: string;
  milestones: readonly [RegularMilestone, RegularMilestone, RegularMilestone, RegularMilestone];
}

/** Milestones per regular. */
export const MILESTONE_COUNT = 4;
/** Tem of milestones 1–4: small, at most a VIP's 3 and below a week challenge (5–8). */
export const MILESTONE_TICKETS = [1, 2, 3, 3] as const;
/**
 * E-18's book: milestones 1–3 at 10/40/100 visits for every regular. A save
 * from before E-22 keeps what it reached there (RegularVisits.keptMilestones).
 */
export const E18_MILESTONE_VISITS = [10, 40, 100] as const;

type Four<T> = readonly [T, T, T, T];

/**
 * Visits of milestones 1–4 per regular. A regular comes about once a day from
 * day 2, so visit n lands on day n + 1. The 32 milestones are staggered to
 * fall in different weeks: milestone 1 in weeks 2–9, 2 in weeks 10–18, 3 in
 * weeks 19–32 and 4 (235–270 visits) in weeks 34–39, at most 2 a week for
 * b_steady2 on seeds 1 and 42 (tests/integration/e18-regular-milestones.test.ts).
 */
export const MILESTONE_VISITS: Readonly<Record<string, Four<number>>> = {
  co_lan: [10, 90, 195, 245],
  anh_minh: [25, 65, 145, 265],
  chu_tuan: [45, 115, 170, 235],
  chi_hoa: [15, 80, 220, 255],
  em_vy: [30, 110, 130, 270],
  bac_hung: [60, 75, 180, 240],
  chi_thao: [40, 120, 160, 260],
  anh_khoa: [50, 100, 205, 250],
  // Season 2 (E-27, NEW_REGULARS): a new regular moves in once one of the
  // first eight reaches milestone 4. Measured for b_steady2 Normal (seeds 1,
  // 42, 7, 2026): the move-ins land on fixed slot days about 5 days apart
  // (237, 242, ..., 273), only who fills each slot is shuffled by seed, and a
  // new regular then comes every day, so visit v falls on day moveIn + v - 1.
  // Rule (T-97, one re-stagger): visits = 50 + 40·m + OFFSETS[(i + 3·m) % 8]
  // for milestone m = 0..3 of the i-th NEW_REGULARS entry, OFFSETS =
  // [1, 2, 3, 4, 6, 7, 8, 9]. Near-equal thresholds per milestone let the
  // 5-day slot gaps space the milestones whatever the shuffle; 40 visits per
  // milestone is one slot cycle, so milestone m+1 starts after milestone m of
  // the last slot; the rotation stops a clash in one milestone repeating in the
  // next. At most 3 a week for every one of the 8! move-in orders. Milestone 1
  // (51+ visits, day 287+) never falls in weeks 1–40. Offsets are never 0 or 5
  // and 50 and 40 are multiples of 5, so no threshold is a multiple of 5 and
  // none is shared with each other or with the first eight.
  co_mai: [51, 94, 138, 172],
  anh_duc: [52, 96, 139, 173],
  chi_ngoc: [53, 97, 131, 174],
  chu_bay: [54, 98, 132, 176],
  em_nam: [56, 99, 133, 177],
  ba_tu: [57, 91, 134, 178],
  anh_phong: [58, 92, 136, 179],
  chi_linh: [59, 93, 137, 171],
};

function entry(regularId: string): RegularBookEntry {
  const visits = MILESTONE_VISITS[regularId]!;
  const m = (i: 0 | 1 | 2 | 3): RegularMilestone => ({ visits: visits[i], tickets: MILESTONE_TICKETS[i] });
  return { regularId, milestones: [m(0), m(1), m(2), m(3)] };
}

export const REGULAR_BOOK: readonly RegularBookEntry[] = ['co_lan', 'anh_minh', 'chu_tuan', 'chi_hoa', 'em_vy', 'bac_hung', 'chi_thao', 'anh_khoa'].map(entry);

/** Book of the season-2 regulars (E-27), in NEW_REGULARS order. */
export const NEW_REGULAR_BOOK: readonly RegularBookEntry[] = ['co_mai', 'anh_duc', 'chi_ngoc', 'chu_bay', 'em_nam', 'ba_tu', 'anh_phong', 'chi_linh'].map(entry);

/** Every regular's book entry, the first eight then season 2. */
const ALL_BOOK: readonly RegularBookEntry[] = [...REGULAR_BOOK, ...NEW_REGULAR_BOOK];

const generatedBook = new Map<number, RegularBookEntry>();

/** Book entry of the k-th season 3+ regular (E-32): composed stories, Tem 1/2/3/3 like everyone. */
function generatedEntry(k: number): RegularBookEntry {
  let e = generatedBook.get(k);
  if (!e) {
    const p = generatedProfile(k);
    const m = (i: 0 | 1 | 2 | 3): RegularMilestone => ({ visits: p.visits[i], tickets: MILESTONE_TICKETS[i] });
    e = { regularId: p.id, milestones: [m(0), m(1), m(2), m(3)] };
    generatedBook.set(k, e);
  }
  return e;
}

export function regularBookEntry(regularId: string): RegularBookEntry | undefined {
  const k = generatedIndex(regularId);
  if (k >= 0) return generatedEntry(k);
  return ALL_BOOK.find((e) => e.regularId === regularId);
}

/** Visits of milestones 1–4 of a regular; empty for an id the book does not know. */
export function milestoneVisits(regularId: string): readonly number[] {
  const k = generatedIndex(regularId);
  if (k >= 0) return generatedEntry(k).milestones.map((m) => m.visits);
  return MILESTONE_VISITS[regularId] ?? [];
}

/**
 * Milestones (0–4) a regular has reached with `visits` counted visits;
 * `kept` are those a save from before E-22 reached in E-18's book.
 */
export function milestonesReached(regularId: string, visits: number, kept = 0): number {
  return Math.max(kept, milestoneVisits(regularId).filter((v) => visits >= v).length);
}

/** Milestone (1–4) the regular reaches exactly on visit `visits`, or 0; one already kept from E-18 is not reached again. */
export function milestoneAt(regularId: string, visits: number, kept = 0): number {
  const milestone = milestoneVisits(regularId).indexOf(visits) + 1;
  return milestone > kept ? milestone : 0;
}

/** Milestones reached in E-18's book (10/40/100 visits for everyone), for a save from before E-22. */
export function e18MilestonesReached(visits: number): number {
  return E18_MILESTONE_VISITS.filter((v) => visits >= v).length;
}

/** One regular's page of the book, for the UI. */
export interface RegularBookPage {
  regular: Regular;
  /** Counted visits; 0 before the first. */
  visits: number;
  /** Milestones reached, 0–4. */
  reached: number;
  /** Visits of the next milestone, null once all four are reached. */
  nextVisits: number | null;
  milestones: readonly (RegularMilestone & { reached: boolean })[];
}

/**
 * Regulars that have moved in, in the order they did: season 2
 * (NEW_REGULARS, each the `succeededBy` of one of the first eight), then
 * season 3+ (E-32, generated ids, each the `succeededBy` of a season-2 or
 * later regular) by first visit. Only ids reached along a chain from the first eight count.
 */
export function movedInRegulars(state: GameState): Regular[] {
  const seen = state.regulars ?? {};
  const ids = new Set<string>();
  for (const r of REGULARS) {
    let next = seen[r.id]?.succeededBy;
    while (next && !ids.has(next) && regularById(next)) {
      ids.add(next);
      next = seen[next]?.succeededBy;
    }
  }
  const day = (k: number): number => seen[generatedRegular(k).id]?.firstDay ?? Infinity;
  const generated = [...ids].map(generatedIndex).filter((k) => k >= 0).sort((a, b) => day(a) - day(b) || a - b);
  return [...newRegularOrder(state.seed).filter((id) => ids.has(id)).map((id) => regularById(id)!), ...generated.map(generatedRegular)];
}

/** Regulars the book shows: the first eight, then those that moved in (season 2, then 3+). */
export function bookRegulars(state: GameState): Regular[] {
  return [...REGULARS, ...movedInRegulars(state)];
}

/** Every regular's page, REGULARS order then season 2 as they moved in, derived from `state.regulars` (older saves included). */
export function regularBook(state: GameState): RegularBookPage[] {
  return bookRegulars(state).map((regular) => {
    const book = regularBookEntry(regular.id)!;
    const seen = state.regulars?.[regular.id];
    const visits = seen?.visits ?? 0;
    const reached = milestonesReached(regular.id, visits, seen?.keptMilestones);
    return {
      regular,
      visits,
      reached,
      nextVisits: book.milestones[reached]?.visits ?? null,
      milestones: book.milestones.map((m, i) => ({ ...m, reached: i < reached })),
    };
  });
}
