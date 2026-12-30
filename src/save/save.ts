import { ensureWeekChallenge } from '../sim/challenges';
import { normalizeCustom } from '../sim/custom';
import { HISTORY_DAYS } from '../sim/clock';
import { WEEK_CHALLENGE_IDS } from '../sim/data/challenges';
import { levelForXp, xpToReach } from '../sim/data/levels';
import { INGREDIENTS } from '../sim/data/ingredients';
import { MENU } from '../sim/data/menu';
import { clampItemPrice, isValidItemPrice } from '../sim/menuPrice';
import { e18MilestonesReached } from '../sim/data/regularMilestones';
import { namedGuestById } from '../sim/data/namedGuests';
import { REGULARS, isFirstRegular, regularById } from '../sim/data/regulars';
import { SELL_WAYS, STREET_REASONS, STREET_STORY_IDS } from '../sim/data/street';
import { STYLE_SLOTS, styleById } from '../sim/data/styles';
import { DAY_EVENTS, WEEK_LENGTH } from '../sim/data/week';
import { settleActors } from '../sim/index';
import { isMessageKey, reviewTextIdOf, reviewTextKey } from '../sim/messageNames';
import { coverLevel, deriveSeed, historyXp, rollMissions } from '../sim/progression';
import { createDayStats } from '../sim/state';
import { weekStories } from '../sim/street';
import { rebookStreetDays } from '../sim/streetWeek';
import type { DayStats, GameState, MenuEntry, ShopStyles, StreetPart, UpgradeId, WeekSummary } from '../sim/types';
import { relayoutTables } from '../sim/upgrades';
import { retire, type LineParent } from './lines';
import { SAVE_VERSION, isLineSlot, isObject, isValidState, lineSlot, orderSlots, saveKey, saveSlots, type SaveErrorKind, type SaveSlot, type SlotInfo, type WritableSlot } from './slots';
import { defaultStorage, type StorageLike } from './storage';

export { SAVE_KEY_PREFIX, MANUAL_SLOTS, LEGACY_AUTO, SAVE_VERSION, isAutosaveSlot, isLineSlot, lineSlot, saveKey } from './slots';
export type { LineSlot, ManualSlot, SaveErrorKind, SaveSlot, SlotInfo, WritableSlot } from './slots';
export { migrateLayout, newRunId, type LineParent } from './lines';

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
  // #268: street stories. Nothing is rewritten: a week under way has no
  // `week.street`, so it keeps its goal and its price and wage policies to its
  // last day, and the next week is the first that can hold stories. The version
  // is bumped so an older build, which would score such a week without them,
  // refuses the save.
  9: (file) => {
    const state: Raw = isObject(file.state) ? { ...file.state } : {};
    return { ...file, version: 10, state };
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

/**
 * Brings a parsed save of any known version up to SAVE_VERSION. A save whose
 * shape a step cannot read (an old menu of `[null]`) is 'invalid', never a
 * throw: an imported file and a stored slot both come through here (#130).
 */
export function migrate(raw: unknown): Result<SaveFile> {
  try {
    return migrateSteps(raw);
  } catch (e) {
    return fail('invalid', `Save data cannot be read: ${String(e)}`);
  }
}

function migrateSteps(raw: unknown): Result<SaveFile> {
  if (!isObject(raw)) return fail('invalid', 'Save data is not an object');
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
  cleanDayEvents(file.state);
  cleanStreet(file.state);
  cleanStyles(file.state);
  cleanAssist(file.state);
  cleanNewItems(file.state);
  keepE18Milestones(file.state);
  cleanRegularChain(file.state);
  cleanNamedGuests(file.state);
  cleanReviewTexts(file.state);
  // Saves from before E-16 get a challenge on a week's first morning; mid-week they wait for the next week.
  ensureWeekChallenge(file.state);
  // Every copy of a run saved before runId existed shares its seed and name.
  if (typeof file.state.runId !== 'string') file.state.runId = `legacy:${file.state.seed}:${file.state.shopName}`;
  cleanLine(file.state);
  cleanMode(file.state);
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
      state: file.state,
    },
  };
}

/**
 * Keeps a line id readable: a `branchId` that is not text is dropped (a new
 * line gets one when the run starts). `lineage`, which builds from before
 * #120 wrote, is dropped.
 */
function cleanLine(state: GameState): void {
  const raw = state as unknown as Raw;
  if (raw.branchId !== undefined && typeof raw.branchId !== 'string') delete raw.branchId;
  delete raw.lineage;
}

/**
 * Keeps Chơi tự do and custom values readable (#136): a `mode` other than
 * 'sandbox' is dropped (the game loads as a normal one, as a save from before
 * #136 does), and `custom` is brought within CUSTOM_LIMITS, or dropped when
 * it cannot be read.
 */
function cleanMode(state: GameState): void {
  const raw = state as unknown as Raw;
  if (raw.mode !== undefined && raw.mode !== 'sandbox') delete raw.mode;
  if (raw.custom === undefined) return;
  const custom = normalizeCustom(raw.custom);
  if (custom) state.custom = custom;
  else delete raw.custom;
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
 * loads), a known item's price off its band or steps is moved to the nearest
 * valid one (clampItemPrice, #131), an `enabled` that is not true/false becomes false; any field of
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
    // #131: a known item's price is held to its band and steps (an edited or future save); a game-written one passes.
    const known = defaults.has(entry.id);
    const priceOk = isFiniteNumber(entry.price) && (!known || isValidItemPrice(m.id, entry.price));
    if (priceOk && typeof entry.enabled === 'boolean') return m;
    const price = isFiniteNumber(entry.price) ? (known ? clampItemPrice(m.id, entry.price) : entry.price) : (defaults.get(entry.id) ?? 0);
    return { ...m, price, enabled: entry.enabled === true };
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
  // #232: a broken crew or campaignMult is dropped, as in a save that never had it; the restock then follows the sales alone.
  for (const day of [state.today, ...(Array.isArray(state.history) ? state.history : [])] as unknown[]) {
    if (isObject(day) && day.crew !== undefined && !(isObject(day.crew) && Object.values(day.crew).every(isFiniteNumber))) delete day.crew;
    if (isObject(day) && day.campaignMult !== undefined && !isFiniteNumber(day.campaignMult)) delete day.campaignMult;
  }
}

/** DayStats fields createDayStats sets that older saves may lack (optional in the type). */
const OPTIONAL_DAY_FIELDS: ReadonlySet<string> = new Set(['missedDemand', 'arrivalsByHour', 'revenueByHour', 'waitMinutesSum', 'waitCount', 'seatMinutesUsed', 'baristaWaitMinutes', 'wasteCost', 'soldRevenue']);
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

/**
 * #133: keeps the day events readable. A plan day whose event the game does
 * not know becomes 'none' (DAY_EVENTS[event] would be undefined), a decision
 * other than 'accepted' or 'declined' is dropped (the day reads as not
 * answered), and today's event tally is dropped when it is not an object,
 * its numbers set to 0 when they are not finite, and its group fields
 * dropped when the item is not on the menu catalogue. Saves from before #133
 * have none of these and pass through unchanged.
 */
function cleanDayEvents(state: GameState): void {
  const week: unknown = state.week;
  if (isObject(week) && Array.isArray(week.plan)) {
    for (const day of week.plan) {
      if (!isObject(day)) continue;
      if (typeof day.event !== 'string' || !Object.hasOwn(DAY_EVENTS, day.event)) day.event = 'none';
      if (day.decision !== undefined && day.decision !== 'accepted' && day.decision !== 'declined') delete day.decision;
    }
  }
  const today: unknown = state.today;
  if (!isObject(today) || today.dayEvent === undefined) return;
  const run = today.dayEvent;
  if (!isObject(run)) {
    delete today.dayEvent;
    return;
  }
  for (const key of ['money', 'stars']) if (!isFiniteNumber(run[key])) run[key] = 0;
  const counts = ['tickets', 'groupLeft', 'groupServed', 'groupUnit', 'groupHeld', 'groupFailed', 'walkInArrived', 'walkInLost', 'walkInTurnedAway', 'stallFee', 'stallCups', 'stallTried', 'stallSold', 'stallRevenue', 'stallStaffId', 'bulkQty', 'bulkLeft', 'bulkPaid'];
  for (const key of counts) if (run[key] !== undefined && !isFiniteNumber(run[key])) delete run[key];
  if (run.groupInHours !== undefined && !(Array.isArray(run.groupInHours) && run.groupInHours.every((h) => Number.isInteger(h) && h >= 0 && h < 24))) delete run.groupInHours;
  for (const key of ['settled', 'stallOut']) if (run[key] !== undefined && run[key] !== true) delete run[key];
  if (run.stallItem !== undefined && !MENU.some((m) => m.id === run.stallItem)) delete run.stallItem;
  if (run.groupItem !== undefined && !MENU.some((m) => m.id === run.groupItem)) {
    delete run.groupItem;
    delete run.groupLeft;
    delete run.groupHeld;
  }
  if (run.bulkItem !== undefined && !INGREDIENTS.some((i) => i.id === run.bulkItem)) {
    delete run.bulkItem;
    delete run.bulkLeft;
  }
}

const STREET_PART_WAYS = ['soft', 'high', 'hands', 'usual'] as const;

/** Whether a day's part of a street week (StreetPart) can be read. */
function isStreetPart(v: unknown): v is StreetPart {
  if (!isObject(v) || !isObject(v.ways)) return false;
  const ways = v.ways;
  return [v.capacity, v.revenue, v.profit].every(isFiniteNumber) && STREET_PART_WAYS.every((way) => isObject(ways[way]) && isFiniteNumber(ways[way].guests) && isFiniteNumber(ways[way].profit));
}

/**
 * Keeps the week's street stories (#268) readable; saves from before them have
 * none. Each broken field is mended alone: the stories come back from the seed
 * and the week, an unknown way reads as not picked, today's largest size is
 * looked at again, and finished days that cannot be read are booked anew at
 * the shop's size of now. The reason of a scored week is dropped when broken.
 */
function cleanStreet(state: GameState): void {
  const raw = state as unknown as Raw;
  if (raw.streetStories !== undefined && typeof raw.streetStories !== 'boolean') delete raw.streetStories;
  const week = raw.week;
  if (!isObject(week)) return;
  const known = (list: unknown): boolean => Array.isArray(list) && list.length >= 1 && list.length <= 2 && new Set(list).size === list.length && list.every((id) => (STREET_STORY_IDS as readonly unknown[]).includes(id));
  const knownWay = (way: unknown): boolean => way === null || (SELL_WAYS as readonly unknown[]).includes(way);
  const result = week.result;
  if (isObject(result) && result.street !== undefined) {
    const s = result.street;
    const numbers = ['capacity', 'wanted', 'served', 'profitPerGuest', 'stockouts', 'stockoutShare', 'rainDays', 'profitShort'];
    const ok = isObject(s) && known(s.stories) && knownWay(s.way) && s.best !== null && knownWay(s.best) && (STREET_REASONS as readonly unknown[]).includes(s.reason) && numbers.every((key) => isFiniteNumber(s[key]));
    if (!ok) delete result.street;
  }
  const street = week.street;
  if (street === undefined) return;
  const stories = isFiniteNumber(week.index) ? weekStories(state.seed, week.index) : [];
  if (!isObject(street) && stories.length === 0) {
    delete week.street;
    return;
  }
  const block: Raw = isObject(street) ? street : {};
  week.street = block;
  if (!known(block.stories)) block.stories = stories;
  if (!known(block.stories)) {
    delete week.street;
    return;
  }
  if (block.way === undefined || !knownWay(block.way)) block.way = null;
  if (block.peak !== undefined && !isStreetPart(block.peak)) delete block.peak;
  if (!isStreetPart(block.booked)) rebookStreetDays(state);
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
 * Keeps the patience assist (#137) readable: saves from before it have none
 * (off, no version bump: the field is optional). A malformed `assist` turns
 * it off, and an `assisted` mark that is not `true` (customers, today, the
 * kept days, the last report, the week result) is dropped, so no screen shows
 * "Có hỗ trợ" for a hand-edited value.
 */
function cleanAssist(state: GameState): void {
  const raw = state as unknown as Raw;
  const assist = raw.assist;
  if (assist !== undefined && !(isObject(assist) && typeof assist.patience === 'boolean')) delete raw.assist;
  else if (isObject(assist)) raw.assist = { patience: assist.patience };
  const marked: unknown[] = [raw.today, raw.lastReport, isObject(raw.week) ? raw.week.result : undefined];
  if (Array.isArray(raw.customers)) marked.push(...raw.customers);
  if (Array.isArray(raw.history)) marked.push(...raw.history);
  for (const m of marked) if (isObject(m) && m.assisted !== undefined && m.assisted !== true) delete m.assisted;
}

/**
 * Keeps the answered "Bán thử" offers (#214) readable: saves from before it
 * have none (no version bump: the field is optional). Anything but a list is
 * dropped, and so are ids the menu catalogue does not know.
 */
function cleanNewItems(state: GameState): void {
  const answered: unknown = state.newItemsAnswered;
  if (answered === undefined) return;
  if (Array.isArray(answered)) state.newItemsAnswered = [...new Set(answered)].filter((id) => MENU.some((m) => m.id === id));
  else delete state.newItemsAnswered;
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

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

/** A visit record of a named guest the sim can go on from. */
function isNamedVisits(v: unknown): boolean {
  return (
    isObject(v) &&
    isCount(v.visits) &&
    v.visits >= 1 &&
    isCount(v.good) &&
    v.good <= v.visits &&
    (['good', 'wait', 'sold_out'] as unknown[]).includes(v.last) &&
    MENU.some((m) => m.id === v.item) &&
    isCount(v.lastDay) &&
    isCount(v.nextDay) &&
    v.nextDay > v.lastDay &&
    (v.broughtFriend === undefined || v.broughtFriend === true)
  );
}

/**
 * Keeps the named guests (#246) readable: saves from before them have none
 * and start with nobody known (no version bump: the field is optional). A
 * guest this build does not know, or whose record is broken, is dropped alone,
 * and so is such a name on a customer in the shop. A broken `gift` or `away`
 * (#257) is dropped without the guest.
 */
function cleanNamedGuests(state: GameState): void {
  const raw = state as unknown as Raw;
  if (raw.namedGuests !== undefined) {
    if (isObject(raw.namedGuests)) raw.namedGuests = Object.fromEntries(Object.entries(raw.namedGuests).filter(([id, v]) => namedGuestById(id) && isNamedVisits(v)));
    else delete raw.namedGuests;
  }
  // #257: a broken object or its broken state goes alone; the guest stays, and so does a regular.
  for (const seen of isObject(raw.namedGuests) ? Object.values(raw.namedGuests) : []) {
    if (!isObject(seen)) continue;
    if (seen.gift !== undefined && seen.gift !== 1 && seen.gift !== 2) delete seen.gift;
    // Without an object nothing is put away: the next one must come on show.
    if (seen.gift === undefined) delete seen.away;
  }
  for (const group of [raw.namedGuests, raw.regulars]) {
    for (const seen of isObject(group) ? Object.values(group) : []) if (isObject(seen) && seen.away !== undefined && seen.away !== true) delete seen.away;
  }
  for (const day of [raw.today, ...(Array.isArray(raw.history) ? raw.history : [])] as unknown[]) {
    if (isObject(day) && day.guestGift !== undefined && !(typeof day.guestGift === 'string' && namedGuestById(day.guestGift))) delete day.guestGift;
  }
  if (!Array.isArray(raw.customers)) return;
  for (const c of raw.customers as unknown[]) {
    if (!isObject(c)) continue;
    for (const key of ['guestId', 'friendOf']) if (c[key] !== undefined && !(typeof c[key] === 'string' && namedGuestById(c[key]))) delete c[key];
  }
}

/**
 * Gives each review a sentence id (#134) so the UI shows it in the player's
 * language: a review saved before `textId` (state.reviews and the last
 * report's) gets the id of the sentence whose Vietnamese text it holds, and
 * keeps none when no sentence matches (the UI then shows its text in vi and
 * a neutral sentence in en). A `textId` the catalogue does not know is
 * dropped. No version bump: the field is optional and `text` stays.
 */
function cleanReviewTexts(state: GameState): void {
  const lists: unknown[] = [state.reviews, isObject(state.lastReport) ? (state.lastReport as unknown as Raw).reviews : undefined];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const review of list) {
      if (!isObject(review)) continue;
      if (review.textId !== undefined && !(typeof review.textId === 'string' && isMessageKey(reviewTextKey(review.textId)))) delete review.textId;
      if (review.textId === undefined && typeof review.text === 'string') {
        const id = reviewTextIdOf(review.text);
        if (id !== undefined) review.textId = id;
      }
    }
  }
}

/** Reads a slot: the save, and the exact text it was parsed from. */
function readSlotText(slot: SaveSlot, storage: StorageLike): Result<{ file: SaveFile; text: string }> {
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
  const r = migrate(parsed);
  return r.ok ? { ok: true, value: { file: r.value, text } } : r;
}

function readSlot(slot: SaveSlot, storage: StorageLike): Result<SaveFile> {
  const r = readSlotText(slot, storage);
  return r.ok ? { ok: true, value: r.value.file } : r;
}

/** A browser's "storage full" error (QuotaExceededError; code 22, or 1014 in older Firefox). */
function isQuotaError(e: unknown): boolean {
  if (!isObject(e) && !(e instanceof Error)) return false;
  const { name, code } = e as { name?: unknown; code?: unknown };
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014;
}

/**
 * Writes the state to a slot. Transient events are not saved. Without
 * `analyticsConsent` the slot keeps the consent it already holds ('unasked'
 * when empty or unreadable).
 */
export function saveGame(
  state: GameState,
  slot: WritableSlot,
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
    return fail(isQuotaError(e) ? 'quota' : 'storage', `Cannot write storage: ${String(e)}`);
  }
  return { ok: true, value: file };
}

/** Analytics consent stored in a slot; 'unasked' when it is empty or does not load. */
export function slotConsent(slot: SaveSlot, storage: StorageLike = defaultStorage()): AnalyticsConsent {
  const r = readSlot(slot, storage);
  return r.ok ? r.value.analyticsConsent : 'unasked';
}

/** What writeLine did after writing the line: dropped its parent, left it, or had none. */
export interface LineWrite {
  file: SaveFile;
  parent: 'removed' | 'kept' | 'failed' | 'none';
}

/**
 * Autosaves a line into its own slot (`cst3d:save:line:<branchId>`, #120),
 * the only key it writes. In order:
 * 0. reads that slot: storage that cannot be read gets no write at all;
 * 1. writes the new moment (saveGame: a state a save cannot hold, or a full
 *    storage, fails here and no other key is touched);
 * 2. only once that write went through, retires `parent` (the autosave the
 *    line was opened from) while it still holds the bytes opened.
 * The caller drops `parent` after a write, whatever retire did: one try per line.
 */
export function writeLine(
  state: GameState,
  parent: LineParent | undefined,
  storage: StorageLike = defaultStorage(),
  now: number = Date.now(),
  analyticsConsent?: AnalyticsConsent,
): Result<LineWrite> {
  if (typeof state.branchId !== 'string' || state.branchId === '') return fail('invalid', 'Game state has no line id');
  const slot = lineSlot(state.branchId);
  try {
    storage.getItem(saveKey(slot));
  } catch (e) {
    return fail('storage', `Cannot read storage: ${String(e)}`);
  }
  const r = saveGame(state, slot, storage, now, analyticsConsent);
  if (!r.ok) return r;
  return { ok: true, value: { file: r.value, parent: parent ? retire(storage, parent) : 'none' } };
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
 * Analytics consent of the newest autosave that loads (the game the player
 * played last); 'unasked' when there is none.
 */
export function latestLineConsent(storage: StorageLike = defaultStorage()): AnalyticsConsent {
  let best: SaveFile | null = null;
  for (const slot of saveSlots(storage)) {
    if (!isLineSlot(slot) && slot !== 'auto') continue;
    const r = readSlot(slot, storage);
    if (r.ok && (!best || r.value.savedAt > best.savedAt)) best = r.value;
  }
  return best?.analyticsConsent ?? 'unasked';
}

/**
 * Reads a slot to open it: the game, and the exact text it came from (the
 * bytes a line opened from an autosave compares before retiring it).
 */
export function openSave(slot: SaveSlot, storage: StorageLike = defaultStorage()): Result<{ state: GameState; text: string }> {
  const r = readSlotText(slot, storage);
  return r.ok ? { ok: true, value: { state: r.value.file.state, text: r.value.text } } : r;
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

/**
 * What one slot holds, as Tải game shows it: the game's name and day, empty,
 * or the error that keeps it from loading (storage that cannot be read is an
 * error, not empty). Tạm dừng names the game here before writing over it.
 */
export function slotInfo(slot: SaveSlot, storage: StorageLike = defaultStorage()): SlotInfo {
  const r = readSlot(slot, storage);
  if (r.ok) {
    const { state, savedAt } = r.value;
    return { slot, empty: false, shopName: state.shopName, day: state.day, money: state.money, savedAt, ...(state.mode === 'sandbox' ? { sandbox: true as const } : {}) };
  }
  if (r.error.kind === 'not_found') return { slot, empty: true };
  return { slot, empty: false, error: r.error.kind };
}

/** Every line's autosave newest first (the older builds' one while it is there), then Ô 1–3, as Tải game lists them. */
export function listSlots(storage: StorageLike = defaultStorage()): SlotInfo[] {
  return orderSlots(saveSlots(storage).map((slot) => slotInfo(slot, storage)));
}
