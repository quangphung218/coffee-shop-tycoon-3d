// Pure string formatting with no imports, so the sim stays free of DOM.
import { CLOSING_MINUTE } from './clock';
import { DIFFICULTIES } from './data/difficulty';
import { INGREDIENTS, getIngredient } from './data/ingredients';
import { getCampaign } from './data/marketing';
import { getMenuItem } from './data/menu';
import { crewOnFloor, staffOnFloor, stallCupsLeft } from './dayEvents';
import { modelDemand } from './demand';
import { campaignMultiplier } from './marketing';
import { itemDemandMult } from './menuPrice';
import { totalUpgradeEffect } from './data/upgrades';
import { friendDrinks } from './namedGuests';
import { DAY_START_MINUTE } from './state';
import { streetOf } from './street';
import { viName } from './messageNames';
import { messageText, msg, notify, type Message } from './notify';
import type { DayStats, Difficulty, GameState, IngredientId, MenuItemId, StaffRole } from './types';
import { dayIngredientPriceMult } from './week';

/**
 * Unit price of an ingredient today: after equipment discounts (the ice maker
 * cuts ice) and the day event (a supplier hike raises it). Buying and the cost
 * of servings made both use it.
 */
export function effectiveUnitPrice(state: GameState, id: IngredientId): number {
  const base = getIngredient(id).unitPrice * dayIngredientPriceMult(state);
  if (id !== 'ice') return base;
  const cut = Math.min(0.9, totalUpgradeEffect(state.upgrades).iceCostReduction);
  return base * (1 - cut);
}

/** Ingredient cost of one serving at current prices (ice maker lowers ice). */
export function servingCost(state: GameState, itemId: MenuItemId): number {
  return Math.round(getMenuItem(itemId).ingredients.reduce((sum, a) => sum + effectiveUnitPrice(state, a.id) * a.qty, 0));
}

/** Safety margin added on top of the expected usage when restocking. */
export const RESTOCK_BUFFER = 0.2;

/**
 * Servings a player alone plans for on day 1, before there are sales to learn
 * from: the pace of serving by hand, not every guest who comes. A shop with
 * staff plans from modelDemand instead (#195).
 */
export const DAY_ONE_SERVINGS: Readonly<Record<Difficulty, number>> = {
  easy: 60,
  normal: 50,
  hard: 40,
};

export function stockOf(state: GameState, id: IngredientId): number {
  return state.inventory.find((i) => i.id === id)?.qty ?? 0;
}

/** True when the stock covers one serving of the item. */
export function canMake(state: GameState, itemId: MenuItemId): boolean {
  return getMenuItem(itemId).ingredients.every((need) => stockOf(state, need.id) >= need.qty);
}

/**
 * Takes one serving's ingredients out of stock. Call canMake first.
 * Emits `low_stock` when an ingredient drops below its warning level. Adds the
 * serving's cost to today's ingredient use, whether or not it gets sold.
 */
export function consume(state: GameState, itemId: MenuItemId): void {
  const def = getMenuItem(itemId);
  state.today.ingredientsUsed = (state.today.ingredientsUsed ?? 0) + servingCost(state, itemId);
  // An accepted bulk lot (#133) is used before the rest of the stock; read from the state, so no import of dayEvents.
  const lot = state.today.dayEvent;
  for (const need of def.ingredients) {
    const item = state.inventory.find((i) => i.id === need.id);
    if (!item) continue;
    if (lot?.bulkItem === need.id && (lot.bulkLeft ?? 0) > 0) lot.bulkLeft = Math.max(0, (lot.bulkLeft ?? 0) - need.qty);
    const before = item.qty;
    item.qty = Math.max(0, before - need.qty);
    const threshold = getIngredient(need.id).lowStock;
    if (before >= threshold && item.qty < threshold) state.events.push({ type: 'low_stock', ingredientId: need.id });
  }
}

/** Purchase price of `qty` units at the current difficulty, in đồng. */
export function ingredientPrice(state: GameState, id: IngredientId, qty: number): number {
  return Math.round(effectiveUnitPrice(state, id) * qty * DIFFICULTIES[state.difficulty].priceMult);
}

export type BuyResult = { ok: true; cost: number } | { ok: false; reason: string };

/**
 * Whether `qty` units the money does not cover may be bought on credit: at
 * most one pack of an ingredient below its warning level. A pack always lifts
 * the stock above that level, so each empty shelf gets one pack until it sells
 * down again. Keeps a shop that wages pushed below zero able to restock and
 * sell instead of stuck with an empty store; the debt only warns (checkDebt).
 */
export function canBuyOnCredit(state: GameState, id: IngredientId, qty: number): boolean {
  const def = getIngredient(id);
  return qty <= def.packSize && stockOf(state, id) < def.lowStock;
}

/**
 * Buys `qty` units of an ingredient. Refused when the money does not cover the
 * price, unless canBuyOnCredit allows it.
 */
export function buyIngredient(state: GameState, id: IngredientId, qty: number): BuyResult {
  if (!Number.isInteger(qty) || qty <= 0) return { ok: false, reason: messageText(msg('buy.badQty')) };
  const cost = ingredientPrice(state, id, qty);
  if (state.money < cost && !canBuyOnCredit(state, id, qty)) {
    const reason = msg('buy.noMoneyIngredient', { ingredient: id });
    notify(state, 'error', reason);
    return { ok: false, reason: messageText(reason) };
  }
  state.money -= cost;
  const item = state.inventory.find((i) => i.id === id);
  if (item) item.qty += qty;
  else state.inventory.push({ id, qty });
  state.events.push({ type: 'spend', kind: 'restock', label: viName('ingredient', id), amount: cost, moneyLeft: state.money, id });
  return { ok: true, cost };
}

export interface LowStockItem {
  id: IngredientId;
  qty: number;
  threshold: number;
}

/** Ingredients below their warning level, in catalogue order. */
export function lowStockItems(state: GameState): LowStockItem[] {
  return INGREDIENTS.map((def) => ({ id: def.id, qty: stockOf(state, def.id), threshold: def.lowStock })).filter(
    (i) => i.qty < i.threshold,
  );
}

/** Turns an item on or off for today. Returns the new state, or null for an unknown item. */
export function toggleMenuItem(state: GameState, itemId: MenuItemId): boolean | null {
  const entry = state.menu.find((m) => m.id === itemId);
  if (!entry) return null;
  entry.enabled = !entry.enabled;
  return entry.enabled;
}

export type SellableResult = { ok: true } | { ok: false; reason: Message };

/** Whether customers can buy the item right now, with the reason when not. */
export function sellable(state: GameState, itemId: MenuItemId): SellableResult {
  const entry = state.menu.find((m) => m.id === itemId);
  if (!entry?.enabled) return { ok: false, reason: msg('menu.itemOff') };
  const missing = getMenuItem(itemId).ingredients.filter((need) => stockOf(state, need.id) < need.qty);
  if (missing.length > 0) return { ok: false, reason: msg('menu.missingIngredients', { ingredients: missing.map((n) => n.id).join(',') }) };
  return { ok: true };
}

/** Enabled items that cannot be made with the stock left. */
export function blockedMenuItems(state: GameState): MenuItemId[] {
  return state.menu.filter((m) => m.enabled && !canMake(state, m.id)).map((m) => m.id);
}

export interface RestockLine {
  id: IngredientId;
  /** Units to buy, rounded up to whole packs. */
  qty: number;
  cost: number;
}

export interface RestockSuggestion {
  items: RestockLine[];
  totalCost: number;
}

/**
 * Stats of the day to learn demand from: today once the doors have closed,
 * otherwise the last finished day. Undefined before the first day ends.
 */
function referenceDay(state: GameState): DayStats | undefined {
  if (doorsClosed(state)) return state.today;
  return state.history[state.history.length - 1];
}

/**
 * Servings a day asked for: sold, plus orders lost to empty stock, plus the
 * missed-demand balance (positive for an item that could not be made, negative
 * for the items sold in its place). Never below zero per item.
 */
function observedDemand(day: DayStats): Partial<Record<MenuItemId, number>> {
  const demand: Partial<Record<MenuItemId, number>> = {};
  for (const counts of [day.sold, day.outOfStock, day.missedDemand ?? {}]) {
    for (const [id, n] of Object.entries(counts) as [MenuItemId, number | undefined][]) demand[id] = (demand[id] ?? 0) + (n ?? 0);
  }
  for (const id of Object.keys(demand) as MenuItemId[]) demand[id] = Math.max(0, demand[id]!);
  return demand;
}

/** observedDemand of the reference day; empty before a day has asked for anything. */
function referenceDemand(state: GameState): Partial<Record<MenuItemId, number>> {
  const ref = referenceDay(state);
  return ref ? observedDemand(ref) : {};
}

function totalServings(demand: Partial<Record<MenuItemId, number>>): number {
  return Object.values(demand).reduce<number>((s, n) => s + (n ?? 0), 0);
}

/** True once the doors closed: the next day counts, and its staff and event are not known yet. */
function doorsClosed(state: GameState): boolean {
  return state.phase === 'closing' || state.phase === 'report';
}

/**
 * True when a role that serves guests has more people in the shop than when
 * the reference day opened: hired since, given the role since, or back from the festival stall.
 * That day's sales then say too little (#232). A cleaner adds no guest to
 * serviceCapacity. False for a day saved before DayStats.crew.
 */
function crewGrew(state: GameState): boolean {
  const before = referenceDay(state)?.crew;
  if (!before) return false;
  return (Object.entries(crewOnFloor(state)) as [StaffRole, number][]).some(([role, count]) => role !== 'none' && role !== 'cleaner' && count > (before[role] ?? 0));
}

/**
 * Guests today's campaigns bring for each one those of the reference day did:
 * above 1 for the first campaign or a stronger one, else 1. A campaign that
 * ran that day is in its sales already. 1 for a day saved before
 * DayStats.campaignMult.
 */
function campaignPull(state: GameState): number {
  const before = referenceDay(state)?.campaignMult;
  return before === undefined ? 1 : Math.max(1, campaignMultiplier(state) / before);
}

/**
 * Where the guests' part of the need comes from:
 * - 'sales': the last day with servings;
 * - 'crew': that day's mix, scaled up to the servings of modelDemand when those
 *   are more, as the crew grew since (#232);
 * - 'campaign': that day's mix, scaled up by the guests a new or stronger
 *   campaign adds, at most campaignPull; 'crew_campaign' when the crew grew
 *   too, scaled like 'crew' (demandGrowth);
 * - 'stall': that day or modelDemand, the larger per item, while an accepted
 *   stall takes one drink from the same stock: a few more guests for that
 *   drink empty it (#244);
 * - 'model': modelDemand, before there are sales, with staff (#195), and every
 *   morning of a week with stories (#268): the guests of the day follow the
 *   stories, the way to sell, the weather and the event more than the last
 *   day's sales;
 * - 'solo': DAY_ONE_SERVINGS, before there are sales, alone.
 *
 * modelDemand is not read on every day: buying the larger need each morning
 * gave careful play 3 cups in 88% of Normal weeks (p22-strategies allows 75%).
 */
export type NeedSource = 'sales' | 'crew' | 'campaign' | 'crew_campaign' | 'stall' | 'model' | 'solo';

export function planSource(state: GameState): NeedSource {
  if (totalServings(referenceDemand(state)) > 0) {
    if (doorsClosed(state)) return 'sales';
    if (streetOf(state) && staffOnFloor(state).length > 0) return 'model';
    if (stallCupsLeft(state)) return 'stall';
    if (campaignPull(state) > 1) return crewGrew(state) ? 'crew_campaign' : 'campaign';
    return crewGrew(state) ? 'crew' : 'sales';
  }
  return staffOnFloor(state).length > 0 ? 'model' : 'solo';
}

/** Whether the need from `source` reads modelDemand. */
function readsModel(source: NeedSource): boolean {
  return source !== 'sales' && source !== 'solo';
}

/**
 * How many times the `planned` servings of the reference day today asks for,
 * when the crew, the campaigns or both grew since. Never below 1.
 *
 * A larger crew goes up to modelDemand, as those sales were held down by the
 * hands (#232). A campaign alone stops at campaignPull: the hands are the same,
 * and modelDemand counts the most one person can serve, so a player alone
 * would be told to buy 2–4 times what they sell for +20% guests.
 * With both, modelDemand needs no cap of its own. It is the smaller of the
 * guests who come, which grow by campaignPull, and those the crew can serve,
 * which a campaign does not change: so today's campaigns add at most
 * campaignPull to what the larger crew alone would get.
 */
function demandGrowth(state: GameState, source: NeedSource, planned: number): number {
  if (planned <= 0) return 1;
  const model = Math.max(1, totalServings(modelDemand(state)) / planned);
  return source === 'campaign' ? Math.min(model, campaignPull(state)) : model;
}

/** Servings per enabled item the guests of a whole day ask for, from `source`. */
function guestDemand(state: GameState, source: NeedSource): Partial<Record<MenuItemId, number>> {
  if (source === 'model') return modelDemand(state);
  const enabled = state.menu.filter((m) => m.enabled).map((m) => m.id);
  const observed = referenceDemand(state);
  const servings = totalServings(observed);
  const total = servings > 0 ? servings : DAY_ONE_SERVINGS[state.difficulty];
  // Popularity at the item's own price (#131), as customers pick it.
  const pull = (id: MenuItemId) => getMenuItem(id).popularity * itemDemandMult(state, id);
  const weight = enabled.reduce((s, id) => s + pull(id), 0);
  const demand: Partial<Record<MenuItemId, number>> = {};
  for (const id of enabled) {
    const seen = observed[id] ?? 0;
    demand[id] = seen > 0 ? seen : weight > 0 ? (total * pull(id)) / weight : 0;
  }
  if (!readsModel(source)) return demand;
  if (source === 'stall') {
    const model = modelDemand(state);
    for (const id of enabled) demand[id] = Math.max(demand[id]!, model[id] ?? 0);
    return demand;
  }
  const growth = demandGrowth(state, source, totalServings(demand));
  for (const id of enabled) demand[id] = demand[id]! * growth;
  return demand;
}

/**
 * The need of the day, in servings per item: the one place that says what the
 * day takes from the stock (#244). The amount to buy, the stock levels and
 * the text "kho đủ" all read it, so something new that takes stock is added
 * here, with a line in tests/sim/restock-covers-the-day.test.ts.
 *
 * It is the guests' demand over the share `left` of the open day, plus the
 * cups an accepted festival stall still sells from the same stock and the
 * drink of a friend a named guest brings (#246). An enabled
 * item the reference day did not ask for at all (just switched on, or never
 * offered) gets its popularity share of that day's servings.
 */
export function expectedDemand(state: GameState, left = 1, source: NeedSource = planSource(state)): Partial<Record<MenuItemId, number>> {
  const demand = guestDemand(state, source);
  if (left !== 1) for (const id of Object.keys(demand) as MenuItemId[]) demand[id] = demand[id]! * left;
  // None left once the doors close: the stall sells its last cup by then.
  const stall = stallCupsLeft(state);
  if (stall) demand[stall.item] = (demand[stall.item] ?? 0) + stall.cups;
  // Friends that named guests bring (#246) come on top of the guests above; once the doors close, tomorrow's.
  if (left > 0) for (const item of friendDrinks(state, doorsClosed(state) ? state.day + 1 : state.day)) demand[item] = (demand[item] ?? 0) + 1;
  return demand;
}

/** Units of each ingredient the servings use. */
function ingredientUse(demand: Partial<Record<MenuItemId, number>>): Map<IngredientId, number> {
  const usage = new Map<IngredientId, number>();
  for (const [id, servings] of Object.entries(demand) as [MenuItemId, number][]) {
    for (const need of getMenuItem(id).ingredients) usage.set(need.id, (usage.get(need.id) ?? 0) + need.qty * servings);
  }
  return usage;
}

/** Stock to hold for `used` expected units: plus the safety margin, in whole units. */
function withBuffer(used: number): number {
  return Math.ceil(used * (1 + RESTOCK_BUFFER));
}

/**
 * What an empty suggestion may promise (#195), for the text that says so:
 * - 'guests': the stock covers the guests expected today with the staff on
 *   hand (modelDemand) and the cups an accepted festival stall takes from the
 *   same stock (stallCupsLeft), so it may be called enough;
 * - 'solo': it covers one person's pace, before there are sales (day 1 alone);
 * - 'crew', 'campaign', 'crew_campaign': it covers the last day's mix, scaled
 *   to the larger crew, the stronger campaign, or both;
 * - 'sales': it covers the last day's sales. More guests may come: day 1's
 *   calm is over, or today has an event.
 * Once the doors close the next day counts, and its staff are not known yet.
 */
export function restockedFor(state: GameState): 'guests' | Exclude<NeedSource, 'stall' | 'model'> {
  if (!doorsClosed(state) && [...ingredientUse(expectedDemand(state, 1, 'model'))].every(([id, used]) => stockOf(state, id) >= withBuffer(used))) return 'guests';
  const source = planSource(state);
  return source === 'stall' || source === 'model' ? 'sales' : source;
}

/**
 * What to buy: the usage of expectedDemand plus a 20% buffer, minus current
 * stock, rounded up to whole packs.
 */
export function autoRestockSuggestion(state: GameState): RestockSuggestion {
  return suggestionFor(state, expectedDemand(state));
}

/** What to buy for `demand` servings: see autoRestockSuggestion. */
function suggestionFor(state: GameState, demand: Partial<Record<MenuItemId, number>>): RestockSuggestion {
  const usage = ingredientUse(demand);
  const items: RestockLine[] = [];
  for (const def of INGREDIENTS) {
    const used = usage.get(def.id) ?? 0;
    const missing = withBuffer(used) - stockOf(state, def.id);
    if (missing <= 0) continue;
    const qty = Math.ceil(missing / def.packSize) * def.packSize;
    items.push({ id: def.id, qty, cost: ingredientPrice(state, def.id, qty) });
  }
  return { items, totalCost: items.reduce((s, i) => s + i.cost, 0) };
}

export type StockLevel = 'ok' | 'low' | 'out';

export interface StockOutlook {
  qty: number;
  /** Units today's remaining expected sales will use (whole day before opening). */
  need: number;
  level: StockLevel;
  /** Rough servings of today's expected mix this stock still covers; null when the menu does not use it. */
  cups: number | null;
}

/** Share of the open day (07:00–20:00) still ahead: 1 outside service, 0 once the doors close. */
function dayLeft(state: GameState): number {
  if (state.phase === 'preparation' || state.phase === 'report') return 1;
  if (state.phase === 'closing') return 0;
  const left = (CLOSING_MINUTE - state.minute) / (CLOSING_MINUTE - DAY_START_MINUTE);
  return Math.min(1, Math.max(0, left));
}

/** Clock bucket of the outlook cache, in game minutes. */
const OUTLOOK_BUCKET = 15;
const outlookCache = new WeakMap<GameState, { key: string; value: Readonly<Record<IngredientId, StockOutlook>> }>();

/**
 * Stock level per ingredient against the demand left today: "out" at zero,
 * "low" below that demand or below the fixed warning level, else "ok".
 * Cached per state until stock, menu, the 15-minute clock bucket, planSource
 * or, where the need reads modelDemand, the guests' demand changes, so callers
 * can ask every frame.
 */
export function stockOutlook(state: GameState): Readonly<Record<IngredientId, StockOutlook>> {
  const enabled = state.menu.filter((m) => m.enabled).map((m) => m.id);
  const source = planSource(state);
  const key = [
    state.inventory.map((i) => `${i.id}:${i.qty}`).join(','),
    enabled.join(','),
    state.phase,
    state.day,
    state.history.length,
    state.difficulty,
    Math.floor(state.minute / OUTLOOK_BUCKET),
    source,
    // Not modelDemand itself: a stronger campaign can raise the need while the crew already caps the model.
    readsModel(source) ? Object.values(guestDemand(state, source)).join(',') : '',
    friendDrinks(state, doorsClosed(state) ? state.day + 1 : state.day).join(','),
  ].join('|');
  const hit = outlookCache.get(state);
  if (hit?.key === key) return hit.value;

  const demand = expectedDemand(state, 1, source);
  const use = ingredientUse(expectedDemand(state, dayLeft(state), source));
  // Mix of one average serving: by expected demand, or by popularity when there is none.
  const weights: Partial<Record<MenuItemId, number>> =
    totalServings(demand) > 0 ? demand : Object.fromEntries(enabled.map((id) => [id, getMenuItem(id).popularity * itemDemandMult(state, id)]));
  const weightSum = totalServings(weights);
  const mixUse = ingredientUse(weights);

  const value = {} as Record<IngredientId, StockOutlook>;
  for (const def of INGREDIENTS) {
    const qty = stockOf(state, def.id);
    const need = Math.ceil(use.get(def.id) ?? 0);
    const unit = weightSum > 0 ? (mixUse.get(def.id) ?? 0) / weightSum : 0;
    const level: StockLevel = qty <= 0 ? 'out' : qty < need || qty < def.lowStock ? 'low' : 'ok';
    value[def.id] = { qty, need, level, cups: unit > 0 ? Math.floor(qty / unit) : null };
  }
  outlookCache.set(state, { key, value });
  return value;
}

export interface RestockResult {
  bought: RestockLine[];
  skipped: IngredientId[];
  spent: number;
}

export interface RestockPlan {
  /** Lines bought, in catalogue order; a line bought on credit is cut to one pack. */
  buy: RestockLine[];
  /** Suggested lines neither the money nor credit covers, at their suggested size. */
  skipped: RestockLine[];
  /** Money missing to buy the whole suggestion (restockShort); above 0 also when `buy` was cut to fit and nothing is skipped. */
  short: number;
}

/** Money missing to buy all of autoRestockSuggestion; 0 when the money covers it, and when there is nothing to buy, even in debt. */
export function restockShort(state: GameState): number {
  const { items, totalCost } = autoRestockSuggestion(state);
  return items.length > 0 ? Math.max(0, totalCost - state.money) : 0;
}

/** Steps the campaign's share of the need is cut in when the money is short. */
const CAMPAIGN_CUTS = 20;

/**
 * What applyRestockSuggestion buys, without buying: the suggested lines in
 * order, paid while the money lasts (payLines). Kho's "Gợi ý" fills its
 * steppers from this, so a broke shop can restock too.
 *
 * When the money does not cover a list that this morning's campaign made
 * longer, the extra for the campaign shrinks on every line until it does.
 * Paying in order would drop whole lines instead: a shop that just paid for
 * the campaign then opened without cups. What is left out stays in
 * autoRestockSuggestion, and `short` says the money it needs.
 */
export function restockPlan(state: GameState): RestockPlan {
  const { items, totalCost } = autoRestockSuggestion(state);
  const short = restockShort(state);
  const earlier = state.campaigns.filter((c) => c.daysLeft < getCampaign(c.id).days);
  // A week with stories (#268) asks for the guests of the day, often far more than yesterday's: every line is cut alike there too.
  const stories = planSource(state) === 'model' && streetOf(state) !== null;
  if (totalCost <= state.money || doorsClosed(state) || (!stories && earlier.length === state.campaigns.length)) return { ...payLines(state, items), short };
  const full = expectedDemand(state);
  const base = stories ? {} : expectedDemand({ ...state, campaigns: earlier });
  for (let cut = 1; cut <= CAMPAIGN_CUTS; cut++) {
    const share = 1 - cut / CAMPAIGN_CUTS;
    const demand: Partial<Record<MenuItemId, number>> = {};
    for (const id of Object.keys(full) as MenuItemId[]) demand[id] = (base[id] ?? 0) + share * (full[id]! - (base[id] ?? 0));
    const less = suggestionFor(state, demand);
    if (less.items.length > 0 && less.totalCost <= state.money) return { buy: less.items, skipped: [], short };
  }
  const least = suggestionFor(state, base).items;
  return { ...payLines(state, least.length > 0 ? least : items), short };
}

/**
 * Pays `lines` in order while the money lasts. A line the money cannot cover
 * is cut to one pack bought on credit when canBuyOnCredit allows it, else
 * skipped.
 */
function payLines(state: GameState, lines: readonly RestockLine[]): Pick<RestockPlan, 'buy' | 'skipped'> {
  const plan: Pick<RestockPlan, 'buy' | 'skipped'> = { buy: [], skipped: [] };
  let money = state.money;
  for (const line of lines) {
    if (money >= line.cost) {
      plan.buy.push(line);
      money -= line.cost;
      continue;
    }
    const pack = getIngredient(line.id).packSize;
    if (!canBuyOnCredit(state, line.id, pack)) {
      plan.skipped.push(line);
      continue;
    }
    const cost = ingredientPrice(state, line.id, pack);
    plan.buy.push({ id: line.id, qty: pack, cost });
    money -= cost;
  }
  return plan;
}

/**
 * Buys restockPlan's lines; the notice names the skipped lines with the money
 * still short.
 */
export function applyRestockSuggestion(state: GameState): RestockResult {
  const plan = restockPlan(state);
  const result: RestockResult = { bought: [], skipped: plan.skipped.map((l) => l.id), spent: 0 };
  const skippedCost = plan.skipped.reduce((s, l) => s + l.cost, 0);
  for (const line of plan.buy) {
    const r = buyIngredient(state, line.id, line.qty);
    if (r.ok) {
      result.bought.push(line);
      result.spent += r.cost;
    }
  }
  if (result.skipped.length > 0) {
    notify(state, 'warning', msg('restock.short', { short: Math.max(0, skippedCost - state.money), ingredients: result.skipped.join(',') }));
  }
  return result;
}
