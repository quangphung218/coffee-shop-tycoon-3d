import { ensureWeekChallenge } from '../sim/challenges';
import { HISTORY_DAYS } from '../sim/clock';
import { WEEK_CHALLENGE_IDS } from '../sim/data/challenges';
import { levelForXp, xpToReach } from '../sim/data/levels';
import { MENU } from '../sim/data/menu';
import { e18MilestonesReached } from '../sim/data/regularMilestones';
import { REGULARS, isFirstRegular, regularById } from '../sim/data/regulars';
import { STYLE_SLOTS, styleById } from '../sim/data/styles';
import { WEEK_LENGTH } from '../sim/data/week';
import { settleActors } from '../sim/index';
import { coverLevel, deriveSeed, historyXp, rollMissions } from '../sim/progression';
import { createDayStats } from '../sim/state';
import type { DayStats, GameState, MenuEntry, ShopStyles, UpgradeId, WeekSummary } from '../sim/types';
import { relayoutTables } from '../sim/upgrades';
import { SAVE_SLOTS, SAVE_VERSION, isObject, isValidState, saveKey, type SaveErrorKind, type SaveSlot, type SlotInfo } from './slots';
import { defaultStorage, type StorageLike } from './storage';

export { SAVE_KEY_PREFIX, SAVE_SLOTS, SAVE_VERSION, saveKey } from './slots';
export type { SaveErrorKind, SaveSlot, SlotInfo } from './slots';

/**
 * Whether the player agreed to anonymous usage analytics (E-23). Kept on the
 * save wrapper, outside GameState, so the sim never sees it.
 */
export type AnalyticsConsent = 'unasked' | 'yes' | 'no';
export const ANALYTICS_CONSENTS: readonly AnalyticsConsent[] = ['unasked', 'yes', 'no'];

function consentOf(v: unknown): AnalyticsConsent {
  return ANALYTICS_CONSENTS.includes(v as AnalyticsConsent) ? (v as AnalyticsConsent) : 'unasked';
}

export interface SaveFile {
  version: number;
  /** Epoch milliseconds. */
  savedAt: number;
  analyticsConsent: AnalyticsConsent;
  /**
   * Set only on a copy keepAutosave made of the 'auto' slot (#112): a later
   * copy of the same run may replace it. A save the player made never has it,
   * so it is never written over. Older builds ignore it.
   */
  rescue?: true;
  state: GameState;
}

export interface SaveError {
  kind: SaveErrorKind;
  message: string;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: SaveError };

function fail<T>(kind: SaveErrorKind, message: string): Result<T> {
  return { ok: false, error: { kind, message } };
}

type Raw = Record<string, unknown>;

/**
 * Upgrades from version N to N+1, keyed by N. Required fields a step always
 * sets are listed in FILLED_BY_MIGRATION (slots.ts), so the Main Menu summary
 * agrees with listSlots.
 * Version 0 is the prototype format: a bare GameState without wrapper and
 * without the events/campaigns/orders/history/reviews fields.
 */
const MIGRATIONS: Record<number, (file: Raw) => Raw> = {
  0: (file) => {
    const state = isObject(file.state) ? { ...file.state } : { ...file };
    delete state.version;
    delete state.savedAt;
    state.events ??= [];
    state.campaigns ??= [];
    state.orders ??= [];
    state.history ??= [];
    state.reviews ??= [];
    state.candidates ??= [];
    state.spawnAccumulator ??= 0;
    state.weather ??= 'sunny';
    state.tickAccumulator ??= 0;
    state.playerTasks ??= [];
    if (!isObject(state.today)) {
      const day = typeof state.day === 'number' ? state.day : 1;
      const rating = typeof state.rating === 'number' ? state.rating : 3;
      state.today = createDayStats(day, rating);
    }
    return { version: 1, savedAt: typeof file.savedAt === 'number' ? file.savedAt : 0, state };
  },
  // Adds shop level, XP and daily missions. The level is taken from the days
  // already played, but never below what keeps every owned upgrade and enabled
  // menu item unlocked, so nothing bought before levelling becomes unusable.
  // XP is raised to at least that level's threshold so the XP bar is not
  // negative and the next level-up is not a level the shop already has.
  1: (file) => {
    const state: Raw = isObject(file.state) ? { ...file.state } : {};
    const shopName = typeof state.shopName === 'string' ? state.shopName : '';
    const menu = Array.isArray(state.menu) ? (state.menu as MenuEntry[]) : [];
    const upgrades = isObject(state.upgrades) ? (state.upgrades as Partial<Record<UpgradeId, number>>) : {};
    const history = Array.isArray(state.history) ? (state.history as { customersServed?: number }[]) : [];
    if (typeof state.seed !== 'number') state.seed = deriveSeed(shopName);
    if (typeof state.xp !== 'number') state.xp = historyXp(history);
    if (typeof state.shopLevel !== 'number') {
      state.shopLevel = Math.max(levelForXp(state.xp as number), coverLevel(menu, upgrades));
    }
    state.xp = Math.max(state.xp as number, xpToReach(state.shopLevel as number));
    if (!Array.isArray(state.missions)) {
      const day = typeof state.day === 'number' ? state.day : 1;
      state.missions = rollMissions(state.seed as number, day, state.shopLevel as number);
    }
    return { version: 2, savedAt: typeof file.savedAt === 'number' ? file.savedAt : 0, state };
  },
  // Weeks roll on instead of stopping after day 7. A week gets its index and
  // an archive; a week 1 that v2 already scored gets its archive row now (its
  // result stays, so the week summary still shows and next_day opens week 2).
  // Saves without a week keep none. History is cut like the sim does.
  // That v2 result gets no `reward`: v2 never paid the cup reward, and paying
  // it now would hand out cash for a week already closed, so the week summary
  // hides the reward line instead of showing money that never landed.
  2: (file) => {
    const state: Raw = isObject(file.state) ? { ...file.state } : {};
    if (isObject(state.week)) {
      const week: Raw = { ...state.week };
      if (typeof week.index !== 'number') week.index = 1;
      const archive: unknown[] = Array.isArray(week.archive) ? [...week.archive] : [];
      if (isObject(week.result) && !archive.some((row) => isObject(row) && row.index === week.index)) {
        archive.push(archivedWeek(state, week, week.result));
      }
      week.archive = archive;
      state.week = week;
    }
    if (Array.isArray(state.history) && state.history.length > HISTORY_DAYS) {
      state.history = state.history.slice(-HISTORY_DAYS);
    }
    return { version: 3, savedAt: typeof file.savedAt === 'number' ? file.savedAt : 0, state };
  },
  // Adds the bankruptcy rule. Days already in debt are not counted back: an
  // old save starts with a clean count and is never bankrupt.
  3: (file) => {
    const state: Raw = isObject(file.state) ? { ...file.state } : {};
    if (typeof state.debtDays !== 'number') state.debtDays = 0;
    if (typeof state.bankrupt !== 'boolean') state.bankrupt = false;
    return { version: 4, savedAt: typeof file.savedAt === 'number' ? file.savedAt : 0, state };
  },
  // Adds the daily rent. Days already closed carry no `rent` and keep their
  // profit (profit() counts it as 0), so played weeks, their archive rows and
  // any week result are not recomputed. Rent is charged from the next close
  // on, including today's if the save was written before closing.
  4: (file) => {
    const state: Raw = isObject(file.state) ? { ...file.state } : {};
    return { version: 5, savedAt: typeof file.savedAt === 'number' ? file.savedAt : 0, state };
  },
  // E-05: extra upgrade levels from shop level 4, their own prices and effects
  // (sell-price bonus) and four premium decor items. Nothing is rewritten:
  // every old cap is at or below the new one at the same shop level, so saved
  // levels stay valid; a level bought under the old ×3 bonus price keeps its
  // level and takes the new effect from the next tick. Money, days, weeks and
  // their archive rows are not recomputed. The version is bumped so an older
  // build refuses a save that may hold upgrades it does not know.
  5: (file) => {
    const state: Raw = isObject(file.state) ? { ...file.state } : {};
    return { version: 6, savedAt: typeof file.savedAt === 'number' ? file.savedAt : 0, state };
  },
  // E-23: analytics consent on the wrapper. Older saves were never asked.
  6: (file) => {
    const state: Raw = isObject(file.state) ? { ...file.state } : {};
    return { version: 7, savedAt: typeof file.savedAt === 'number' ? file.savedAt : 0, analyticsConsent: 'unasked', state };
  },
  // E-28: the High price policy lasts HIGH_PRICE_DAYS days. A save already on
  // High starts its count on the saved day, so it keeps High for 7 days from
  // there; no played day is recomputed.
  7: (file) => {
    const state: Raw = isObject(file.state) ? { ...file.state } : {};
    if (isObject(state.policies) && state.policies.price === 'high' && typeof state.highPriceSinceDay !== 'number') {
      state.highPriceSinceDay = typeof state.day === 'number' ? state.day : 1;
    }
    return { ...file, version: 8, state };
  },
  // E-29: the High wage policy lasts HIGH_WAGE_DAYS days, like the High price.
  // A save already on High wage starts its count on the saved day, so it keeps
  // High for 7 more days; no played day is recomputed.
  8: (file) => {
    const state: Raw = isObject(file.state) ? { ...file.state } : {};
    if (isObject(state.policies) && state.policies.wage === 'high' && typeof state.highWageSinceDay !== 'number') {
      state.highWageSinceDay = typeof state.day === 'number' ? state.day : 1;
    }
    return { ...file, version: 9, state };
  },
};

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/**
 * Archive row of a week a v2 save already scored: revenue, stars, score and
 * cups from the result; profit and customers summed over the week's days in
 * history and today (0 when the save has none of them).
 */
function archivedWeek(state: Raw, week: Raw, result: Raw): WeekSummary {
  const startedDay = num(week.startedDay) || 1;
  const length = num(week.length) || WEEK_LENGTH;
  const days = [...(Array.isArray(state.history) ? state.history : []), state.today].filter(
    (d): d is Raw => isObject(d) && num(d.day) >= startedDay && num(d.day) <= startedDay + length - 1,
  );
  return {
    index: week.index as number,
    startedDay,
    revenue: num(result.revenue),
    profit: days.reduce((s, d) => s + num(d.revenue) - num(d.ingredientCost) - num(d.wages) - num(d.marketingCost) - num(d.rent), 0),
    customersServed: days.reduce((s, d) => s + num(d.customersServed), 0),
    stars: num(result.stars),
    score: num(result.score),
    cups: num(result.cups),
  };
}

/** Brings a parsed save of any known version up to SAVE_VERSION. */
export function migrate(raw: unknown): Result<SaveFile> {
  if (!isObject(raw)) return fail('invalid', 'Save data is not an object');
  // Read before the steps below: the older ones rebuild the wrapper without it.
  const rescue = raw.rescue === true;
  let file: Raw = raw;
  let version = typeof file.version === 'number' ? file.version : 0;
  if (!Number.isInteger(version) || version < 0) return fail('invalid', `Bad save version: ${String(file.version)}`);
  if (version > SAVE_VERSION) return fail('version_unsupported', `Save version ${version} is newer than ${SAVE_VERSION}`);
  while (version < SAVE_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) return fail('version_unsupported', `No migration from version ${version}`);
    file = step(file);
    version = file.version as number;
  }
  if (!isValidState(file.state)) return fail('invalid', 'Save data is missing required game fields');
  repairValues(file.state);
  addMissingMenuItems(file.state);
  dropUnknownItems(file.state);
  dropUnknownChallenge(file.state);
  cleanStyles(file.state);
  keepE18Milestones(file.state);
  cleanRegularChain(file.state);
  // Saves from before E-16 get a challenge on a week's first morning; mid-week they wait for the next week.
  ensureWeekChallenge(file.state);
  // Every copy of a run saved before runId existed shares its seed and name.
  if (typeof file.state.runId !== 'string') file.state.runId = `legacy:${file.state.seed}:${file.state.shopName}`;
  try {
    relayoutTables(file.state);
  } catch {
    // Tables that cannot be read keep their saved spots.
  }
  try {
    settleActors(file.state);
  } catch {
    // Positions are only where people stand; a layout that cannot be read leaves them as saved.
  }
  return {
    ok: true,
    value: {
      version,
      savedAt: typeof file.savedAt === 'number' ? file.savedAt : 0,
      analyticsConsent: consentOf(file.analyticsConsent),
      ...(rescue ? { rescue: true as const } : {}),
      state: file.state,
    },
  };
}

/** Lists of records: an entry that is not an object (null, a number) would throw wherever the game reads it. */
const RECORD_LISTS = ['customers', 'staff', 'candidates', 'tables', 'orders', 'inventory', 'missions', 'playerTasks', 'campaigns', 'history', 'reviews'] as const;

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Repairs values inside a save that isValidState let through, so a damaged or
 * hand-edited save loads into a run that plays on (#86): entries of the record
 * lists that are not objects are dropped; a menu price that is not a finite
 * number goes back to the item's default (a text price would turn money into
 * NaN at the first sale, and the next autosave into a save that no longer
 * loads), an `enabled` that is not true/false becomes false; any field of
 * today that is missing or of the wrong kind is taken from a fresh day. Saves
 * the game wrote itself pass through unchanged.
 */
function repairValues(state: GameState): void {
  const raw = state as unknown as Raw;
  for (const key of RECORD_LISTS) {
    const list = raw[key];
    if (Array.isArray(list) && !list.every(isObject)) raw[key] = list.filter(isObject);
  }
  const defaults = new Map<unknown, number>(MENU.map((m) => [m.id, m.price]));
  state.menu = state.menu.filter(isObject).map((m) => {
    const entry: Raw = m as unknown as Raw;
    if (isFiniteNumber(entry.price) && typeof entry.enabled === 'boolean') return m;
    return { ...m, price: isFiniteNumber(entry.price) ? entry.price : (defaults.get(entry.id) ?? 0), enabled: entry.enabled === true };
  });
  const fresh = createDayStats(state.day, state.rating) as unknown as Raw;
  const today: Raw = { ...(state.today as unknown as Raw) };
  for (const [key, value] of Object.entries(fresh)) {
    const saved = today[key];
    // A field older saves never had stays absent: the report reads its absence as "no data".
    if (saved === undefined && OPTIONAL_DAY_FIELDS.has(key)) continue;
    const fits = Array.isArray(value)
      ? Array.isArray(saved) && saved.length === value.length && saved.every(isFiniteNumber)
      : isObject(value)
        ? isObject(saved)
        : isFiniteNumber(saved);
    if (!fits) today[key] = value;
  }
  for (const key of OPTIONAL_DAY_NUMBERS) if (today[key] !== undefined && !isFiniteNumber(today[key])) delete today[key];
  state.today = today as unknown as DayStats;
}

/** DayStats fields createDayStats sets that older saves may lack (optional in the type). */
const OPTIONAL_DAY_FIELDS: ReadonlySet<string> = new Set(['missedDemand', 'arrivalsByHour', 'revenueByHour', 'waitMinutesSum', 'waitCount', 'seatMinutesUsed', 'wasteCost', 'soldRevenue']);
/** Optional DayStats numbers createDayStats does not set; a broken one is dropped, as in a save that never had it. */
const OPTIONAL_DAY_NUMBERS = ['firedWages', 'rent', 'ingredientsUsed', 'waitShareSum', 'dirtyTableHits', 'regularsServed'] as const;

/**
 * Adds the menu items the game gained after the save was written (the frappe
 * came with v2), switched off at their default price, so they can be enabled
 * once the shop level allows. Runs on every load, so a v2 save written before
 * an item existed gets it too. Entries keep the order of MENU; entries for
 * items the game no longer knows stay at the end, switched off: the sim looks
 * up every enabled item and would throw on them.
 */
function addMissingMenuItems(state: GameState): void {
  const saved = new Map(state.menu.filter(isObject).map((m) => [m.id, m]));
  const known = new Set<unknown>(MENU.map((m) => m.id));
  state.menu = [
    ...MENU.map((item) => saved.get(item.id) ?? { id: item.id, enabled: false, price: item.price }),
    ...state.menu.filter((m) => !isObject(m) || !known.has(m.id)).map((m) => (isObject(m) ? { ...m, enabled: false } : m)),
  ];
}

/** Day stats keyed by menu item id. */
const ITEM_KEYED_STATS = ['sold', 'outOfStock', 'missedDemand', 'soldRevenue'] as const;

/**
 * Drops menu items the game no longer knows from today, the history and the
 * last Daily Report: the report and insights look up every item they list and
 * would throw on them. The menu entry itself stays, switched off
 * (addMissingMenuItems).
 */
function dropUnknownItems(state: GameState): void {
  const known = new Set<unknown>(MENU.map((m) => m.id));
  for (const day of [state.today, ...(Array.isArray(state.history) ? state.history : [])]) {
    if (!isObject(day)) continue;
    for (const key of ITEM_KEYED_STATS) {
      const byItem = day[key];
      if (!isObject(byItem)) continue;
      for (const id of Object.keys(byItem)) if (!known.has(id)) delete (byItem as Raw)[id];
    }
  }
  const r: unknown = state.lastReport;
  if (!isObject(r)) return;
  const keepKnown = (list: unknown, id: (x: Raw) => unknown = (x) => x.id): unknown =>
    Array.isArray(list) ? list.filter((x) => (isObject(x) ? known.has(id(x)) : known.has(x))) : list;
  r.topSellers = keepKnown(r.topSellers);
  r.outOfStock = keepKnown(r.outOfStock);
  if (isObject(r.insights)) {
    r.insights.itemMargins = keepKnown(r.insights.itemMargins);
    r.insights.itemProfits = keepKnown(r.insights.itemProfits);
  }
  if (isObject(r.levelUp) && isObject(r.levelUp.unlocks)) r.levelUp.unlocks.menu = keepKnown(r.levelUp.unlocks.menu);
  if (isObject(r.specialOrder) && !known.has(r.specialOrder.itemId)) delete r.specialOrder;
}

/** Drops a week challenge the game cannot read (unknown template or item); the next week draws a new one. */
function dropUnknownChallenge(state: GameState): void {
  const week: unknown = state.week;
  if (!isObject(week) || week.challenge === undefined) return;
  const c = week.challenge;
  const known =
    isObject(c) &&
    (WEEK_CHALLENGE_IDS as unknown[]).includes(c.id) &&
    typeof c.target === 'number' &&
    typeof c.progress === 'number' &&
    isObject(c.reward) &&
    (c.minServed === undefined || typeof c.minServed === 'number') &&
    (c.itemId === undefined || MENU.some((m) => m.id === c.itemId));
  if (!known) delete week.challenge;
}

/**
 * Keeps the shop styles readable: saves from before E-17 have none (every slot
 * on its default, no version bump needed); a malformed block is reset and
 * ids this build does not know are dropped, so styleOf falls back to defaults.
 */
function cleanStyles(state: GameState): void {
  const raw: unknown = state.styles;
  if (raw === undefined) return;
  if (!isObject(raw)) {
    delete state.styles;
    return;
  }
  const ids = (list: unknown): string[] => (Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string' && !!styleById(id)) : []);
  const chosen: ShopStyles['chosen'] = {};
  if (isObject(raw.chosen)) {
    for (const slot of STYLE_SLOTS) {
      const id = raw.chosen[slot];
      if (typeof id === 'string' && styleById(id)?.slot === slot) chosen[slot] = id;
    }
  }
  state.styles = { chosen, owned: ids(raw.owned), unlocked: ids(raw.unlocked) };
}

/**
 * Saves from before E-22 counted visits against E-18's book (10/40/100 for
 * every regular). Each regular they counted keeps the milestones reached there
 * (no version bump: regulars counted since E-22 carry keptMilestones 0), so
 * nothing reached is lost and none of it is paid again.
 */
function keepE18Milestones(state: GameState): void {
  const regulars: unknown = state.regulars;
  if (!isObject(regulars)) return;
  for (const seen of Object.values(regulars)) {
    if (isObject(seen) && seen.keptMilestones === undefined && typeof seen.visits === 'number') seen.keptMilestones = e18MilestonesReached(seen.visits);
  }
}

/**
 * E-32 follows `succeededBy` from each first-eight regular as far as it goes,
 * so a hand-edited or damaged save could loop. Keeps each chain from the
 * first eight while it names a known regular (not one of the first eight)
 * that no other chain claimed; drops any other `succeededBy`. Saves written
 * by the game are left as they are (no version bump: the field is optional),
 * visits and reached milestones are untouched and no Tem is paid or refunded.
 */
function cleanRegularChain(state: GameState): void {
  const regulars: unknown = state.regulars;
  if (!isObject(regulars)) return;
  const kept = new Set<object>();
  const claimed = new Set<string>();
  for (const r of REGULARS) {
    let seen: unknown = regulars[r.id];
    while (isObject(seen) && seen.succeededBy !== undefined) {
      const next = seen.succeededBy;
      if (typeof next !== 'string' || claimed.has(next) || !regularById(next) || isFirstRegular(next)) break;
      claimed.add(next);
      kept.add(seen);
      seen = regulars[next];
    }
  }
  for (const seen of Object.values(regulars)) {
    if (isObject(seen) && seen.succeededBy !== undefined && !kept.has(seen)) delete seen.succeededBy;
  }
}

function readSlot(slot: SaveSlot, storage: StorageLike): Result<SaveFile> {
  let text: string | null;
  try {
    text = storage.getItem(saveKey(slot));
  } catch (e) {
    return fail('storage', `Cannot read storage: ${String(e)}`);
  }
  if (text === null) return fail('not_found', `Save slot ${slot} is empty`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return fail('corrupt', `Save slot ${slot} contains invalid JSON`);
  }
  return migrate(parsed);
}

/**
 * Writes the state to a slot. Transient events are not saved. Without
 * `analyticsConsent` the slot keeps the consent it already holds ('unasked'
 * when empty or unreadable).
 */
export function saveGame(
  state: GameState,
  slot: SaveSlot,
  storage: StorageLike = defaultStorage(),
  now: number = Date.now(),
  analyticsConsent?: AnalyticsConsent,
): Result<SaveFile> {
  // A state the loader would refuse (NaN money, unknown phase) is not written: the slot keeps its last good save (#86).
  if (!isValidState(state)) return fail('invalid', 'Game state has values a save cannot hold');
  const consent = analyticsConsent ?? slotConsent(slot, storage);
  const file: SaveFile = { version: SAVE_VERSION, savedAt: now, analyticsConsent: consent, state: { ...state, events: [] } };
  try {
    storage.setItem(saveKey(slot), JSON.stringify(file));
  } catch (e) {
    return fail('storage', `Cannot write storage: ${String(e)}`);
  }
  return { ok: true, value: file };
}

/** Analytics consent stored in a slot; 'unasked' when it is empty or does not load. */
export function slotConsent(slot: SaveSlot, storage: StorageLike = defaultStorage()): AnalyticsConsent {
  const r = readSlot(slot, storage);
  return r.ok ? r.value.analyticsConsent : 'unasked';
}

/** Saves into the 'auto' slot; called at the end of every day. */
export function autosave(state: GameState, storage: StorageLike = defaultStorage(), now: number = Date.now()): Result<SaveFile> {
  return saveGame(state, 'auto', storage, now);
}

/** Slots a player saves into by hand, where an older run's autosave is kept. */
const MANUAL_SLOTS = SAVE_SLOTS.filter((slot) => slot !== 'auto');

/**
 * What keepAutosave did: 'none' when the autosave slot is empty, 'same_run'
 * when it holds the running game's own run (overwrite it), 'kept' with the
 * slot that now holds another run's autosave (copied: false when a slot
 * already had it, or that run further on; replaced when the copy went over a
 * rescue copy rather than into an empty slot), 'no_room' when there is
 * nowhere to keep it, 'failed' when storage threw.
 */
export type KeptAutosave =
  | { kind: 'none' }
  | { kind: 'same_run' }
  | { kind: 'kept'; slot: SaveSlot; copied: boolean; replaced?: true }
  | { kind: 'no_room' }
  | { kind: 'failed' };

/** runId of the game in a slot (derived for older saves), or null when it does not load. */
export function slotRunId(slot: SaveSlot, storage: StorageLike = defaultStorage()): string | null {
  const r = readSlot(slot, storage);
  return r.ok ? (r.value.state.runId ?? null) : null;
}

/** The run about to write the 'auto' slot, at the moment it writes. */
type Writer = Pick<GameState, 'runId' | 'day' | 'minute'>;

/** Where the 'auto' slot's game is kept: already in `slot`, to be written there, nowhere, or nothing to keep. */
type RescuePlan =
  | { kind: 'none' }
  | { kind: 'have'; slot: SaveSlot }
  | { kind: 'write'; slot: SaveSlot; text: string; replaced: boolean }
  | { kind: 'no_room' };

/** The file text marked as a rescue copy, the rest as written; null when it is not a JSON object. */
function rescueText(text: string): string | null {
  try {
    const raw: unknown = JSON.parse(text);
    return isObject(raw) ? JSON.stringify({ ...raw, rescue: true }) : null;
  } catch {
    return null;
  }
}

/**
 * Where to keep the 'auto' slot's game X before it is overwritten (#83, #112).
 * A slot is a rescue slot only by the `rescue` mark in its file, never by
 * where it is. In order:
 * 1. a manual slot already holds X (as is, or marked): kept there;
 * 2. a rescue slot holds X's run: X replaces it, unless that copy is further
 *    on in the run (then X, an earlier moment of it, is not copied);
 * 3. the first empty manual slot gets X, marked when it loads (data that does
 *    not load is copied byte for byte, unmarked, and so never replaced);
 * 4. a rescue slot of the writing run no further on than `writer`: X replaces
 *    it, as the writer's newer moment goes into the 'auto' slot;
 * 5. otherwise no room. A slot the player saved, or another run's rescue
 *    copy, is never written over.
 * Throws when storage does.
 */
function rescuePlan(storage: StorageLike, writer?: Writer): RescuePlan {
  const text = storage.getItem(saveKey('auto'));
  if (text === null) return { kind: 'none' };
  const held = readSlot('auto', storage);
  const marked = held.ok ? rescueText(text) : null;
  const slots = MANUAL_SLOTS.map((slot) => {
    const r = readSlot(slot, storage);
    return { slot, text: storage.getItem(saveKey(slot)), rescued: r.ok && r.value.rescue === true ? r.value.state : null };
  });
  const have = slots.find((s) => s.text !== null && (s.text === text || s.text === marked));
  if (have) return { kind: 'have', slot: have.slot };
  const rescueOf = (runId: string | undefined) => (runId === undefined ? undefined : slots.find((s) => s.rescued?.runId === runId));
  if (held.ok && marked !== null) {
    const own = rescueOf(held.value.state.runId);
    // A rescue copy further on is another branch of this run (the player loaded
    // an older save and played on): it stays, and this autosave goes on to an
    // empty slot or is held, never dropped in silence.
    if (own?.rescued && !isFurther(own.rescued, held.value.state)) {
      return { kind: 'write', slot: own.slot, text: marked, replaced: true };
    }
  }
  const copy = marked ?? text;
  const empty = slots.find((s) => s.text === null);
  if (empty) return { kind: 'write', slot: empty.slot, text: copy, replaced: false };
  const mine = writer ? rescueOf(writer.runId) : undefined;
  if (writer && mine?.rescued && !isFurther(mine.rescued, writer)) return { kind: 'write', slot: mine.slot, text: copy, replaced: true };
  return { kind: 'no_room' };
}

/** Carries out rescuePlan. */
function keepFor(storage: StorageLike, writer?: Writer): KeptAutosave {
  try {
    const plan = rescuePlan(storage, writer);
    if (plan.kind === 'have') return { kind: 'kept', slot: plan.slot, copied: false };
    if (plan.kind !== 'write') return plan;
    storage.setItem(saveKey(plan.slot), plan.text);
    return plan.replaced ? { kind: 'kept', slot: plan.slot, copied: true, replaced: true } : { kind: 'kept', slot: plan.slot, copied: true };
  } catch {
    return { kind: 'failed' };
  }
}

/**
 * Call before a run first autosaves: unless the 'auto' slot holds this run
 * (`runId`), keeps whatever it holds (another run's game, even data that no
 * longer loads) in a manual slot under rescuePlan, so it is not overwritten.
 */
export function keepAutosave(storage: StorageLike = defaultStorage(), runId?: string): KeptAutosave {
  try {
    if (storage.getItem(saveKey('auto')) === null) return { kind: 'none' };
    if (runId !== undefined && slotRunId('auto', storage) === runId) return { kind: 'same_run' };
  } catch {
    return { kind: 'failed' };
  }
  return keepFor(storage);
}

/** Raw text a slot holds (what was written, byte for byte); null when empty or storage cannot be read. */
export function slotText(slot: SaveSlot, storage: StorageLike = defaultStorage()): string | null {
  try {
    return storage.getItem(saveKey(slot));
  } catch {
    return null;
  }
}

/**
 * What a run may do with the 'auto' slot right before it autosaves (#83):
 * 'write' (with `kept` when the slot's game was first copied to a manual
 * slot), or hold the save: 'no_room' (a game this run must not overwrite and
 * Slot 1–3 are full), 'newer' (another tab played this same run further on),
 * 'failed' (storage threw).
 */
export type AutosaveCheck =
  | { kind: 'write'; kept?: { slot: SaveSlot; copied: boolean; replaced?: true } }
  | { kind: 'no_room' }
  | { kind: 'newer' }
  | { kind: 'failed' };

/** Whether `a` is further on in its run than `b`: a later day, or later in the same day. */
function isFurther(a: Pick<GameState, 'day' | 'minute'>, b: Pick<GameState, 'day' | 'minute'>): boolean {
  return a.day > b.day || (a.day === b.day && a.minute > b.minute);
}

/**
 * Call before EVERY write of the 'auto' slot. `seen` is the slot's text this
 * tab last wrote or loaded (null when it never did): any other text means
 * another tab, or another run, wrote there since.
 *
 * - Empty, or still what this tab saw: write.
 * - This tab never held the slot (a new run, or one loaded from Slot 1–3):
 *   the same run no further on is overwritten in place; anything else (another
 *   run, data that does not load, this run further on) is first kept in a
 *   manual slot (rescuePlan); this run further on with nowhere to keep it is
 *   held ('newer'), never overwritten.
 * - This tab held the slot and someone wrote since: this same run further on
 *   is never overwritten ('newer'); anything else is kept in a manual slot
 *   first, even this run at an earlier moment, so the two tabs never
 *   overwrite each other in silence. Each run has one rescue slot at most, so
 *   switching between tabs does not fill Ô lưu 1–3 (#112).
 */
export function checkAutosave(storage: StorageLike, game: Pick<GameState, 'runId' | 'day' | 'minute'>, seen: string | null): AutosaveCheck {
  let text: string | null;
  try {
    text = storage.getItem(saveKey('auto'));
  } catch {
    return { kind: 'failed' };
  }
  if (text === null || text === seen) return { kind: 'write' };
  const held = readSlot('auto', storage);
  const sameRun = held.ok && game.runId !== undefined && held.value.state.runId === game.runId;
  const further = sameRun && isFurther(held.value.state, game);
  if (sameRun) {
    if (seen === null && !further) return { kind: 'write' };
    if (seen !== null && further) return { kind: 'newer' };
  }
  const kept = keepFor(storage, game);
  if (kept.kind === 'kept') return { kind: 'write', kept: { slot: kept.slot, copied: kept.copied, ...(kept.replaced ? { replaced: true as const } : {}) } };
  if (kept.kind === 'none') return { kind: 'write' };
  // This run further on with nowhere to copy it: never overwritten, whatever
  // the player was warned about (that warning covers other runs only).
  if (kept.kind === 'no_room') return further ? { kind: 'newer' } : { kind: 'no_room' };
  return { kind: 'failed' };
}

/**
 * The autosave the run `runId` (none for a new run), at moment `at`, would
 * overwrite with nothing to keep it in: another run's game in the 'auto' slot
 * that rescuePlan finds no room for. Null when it is this run's own,
 * rescuePlan can keep it, or there is nothing to keep.
 */
export function autosaveAtRisk(storage: StorageLike = defaultStorage(), runId?: string, at?: Pick<GameState, 'day' | 'minute'>): SlotInfo | null {
  try {
    if (storage.getItem(saveKey('auto')) === null) return null;
    if (runId !== undefined && slotRunId('auto', storage) === runId) return null;
    if (rescuePlan(storage, runId !== undefined && at ? { runId, day: at.day, minute: at.minute } : undefined).kind !== 'no_room') return null;
  } catch {
    return null;
  }
  return listSlots(storage).find((info) => info.slot === 'auto') ?? null;
}

/** Reads a slot. Never throws and never modifies the stored data, even when it is broken. */
export function loadGame(slot: SaveSlot, storage: StorageLike = defaultStorage()): Result<GameState> {
  const r = readSlot(slot, storage);
  return r.ok ? { ok: true, value: r.value.state } : r;
}

export function deleteSave(slot: SaveSlot, storage: StorageLike = defaultStorage()): Result<true> {
  try {
    storage.removeItem(saveKey(slot));
  } catch (e) {
    return fail('storage', `Cannot write storage: ${String(e)}`);
  }
  return { ok: true, value: true };
}

export function listSlots(storage: StorageLike = defaultStorage()): SlotInfo[] {
  return SAVE_SLOTS.map((slot) => {
    const r = readSlot(slot, storage);
    if (r.ok) {
      const { state, savedAt } = r.value;
      return { slot, empty: false, shopName: state.shopName, day: state.day, money: state.money, savedAt, ...(r.value.rescue ? { rescue: true } : {}) };
    }
    if (r.error.kind === 'not_found') return { slot, empty: true };
    return { slot, empty: false, error: r.error.kind };
  });
}
