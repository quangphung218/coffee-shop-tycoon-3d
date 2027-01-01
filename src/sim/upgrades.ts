import { isSandbox, ticketPrice } from './custom';
import { DOOR_POS, PICKUP_POS, totalSeats } from './customers';
import { DIFFICULTIES } from './data/difficulty';
import { MAX_SHOP_LEVEL, maxLevelBonus } from './data/levels';
import { UPGRADES, getUpgrade, levelEffect, upgradeCost, upgradeLevelsKey, upgradeTier } from './data/upgrades';
import { BOOKSHELF_SIZE, CHAIR_OFFSET, PIANO_SIZE, SOFA_SIZE } from './nav/footprints';
import { upgradePriceMult } from './policies';
import { isUnlocked } from './progression';
import { ensureRetention } from './retention';
import { SEATS_PER_TABLE, TABLE_PITCH, TABLE_ROW_PITCH, TABLE_ROW_Z } from './data/floor';
import { tablePosition } from './state';
import { messageText, msg, notify, reasonText, type Message } from './notify';
import type { GameState, MenuItemId, Table, ToolId, UpgradeId, Vec2 } from './types';

/** Axis-aligned floor area in world units. */
export interface Area {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type TableZone = 'indoor' | 'expansion' | 'outdoor';

export interface LayoutTable {
  id: number;
  pos: Vec2;
  seats: number;
  zone: TableZone;
}

/** espresso and fast brew coffee; the rest are equipment that change the sim. */
export type MachineKind =
  | 'espresso'
  | 'fast'
  | 'grinder'
  | 'pastry_case'
  | 'blender'
  | 'ice_maker'
  | 'dishwasher'
  | 'cold_brew_tower'
  | 'oven';

export interface LayoutMachine {
  pos: Vec2;
  kind: MachineKind;
  /** better_machine level: shinier model, better drinks. */
  quality: number;
  /** Look tier 0..3 (upgradeTier): better_machine for espresso and fast, the machine's own level otherwise. */
  tier: number;
}

/** Decor on the floor plan; neon signs hang on a wall and the record player stands on the back counter, so neither has a footprint. */
export type DecorKind = 'plant' | 'painting' | 'light' | 'neon' | 'bookshelf' | 'record_player' | 'sofa';

export interface LayoutDecor {
  kind: DecorKind;
  pos: Vec2;
}

/**
 * E-05 premium decor, drawn from shop level 7: the chandelier hangs over the
 * main aisle, the art gallery hangs on the left wall, the upright piano stands
 * against the front wall right of the door (the only one with a footprint) and
 * the marble tops lie on every table (no spot of their own, see `premiumLevel`).
 */
export type PremiumKind = 'chandelier' | 'marble_tables' | 'art_gallery' | 'grand_piano';

export interface LayoutPremium {
  kind: Exclude<PremiumKind, 'marble_tables'>;
  pos: Vec2;
}

/** Everything the renderer needs to place the shop's furniture. */
export interface ShopLayout {
  indoor: Area;
  /** Side room from expand_area; null until bought. */
  expansion: Area | null;
  /** Sidewalk seating from outdoor_seating; null until bought. */
  outdoor: Area | null;
  door: Vec2;
  pickup: Vec2;
  /** `tier` is the big_counter look tier (upgradeTier). */
  counter: { pos: Vec2; width: number; level: number; tier: number };
  machines: LayoutMachine[];
  tables: LayoutTable[];
  decor: LayoutDecor[];
  /** Premium decor items in slot order; empty until one is bought. */
  premium: LayoutPremium[];
  /** Owned level of each premium decor item (0 when not owned). */
  premiumLevel: Record<PremiumKind, number>;
  totalSeats: number;
  /** Look tiers 0..3 (upgradeTier) of the tables, the outdoor seating, each decor kind and the window bar. */
  furnitureTier: number;
  outdoorTier: number;
  decorTier: Record<DecorKind, number>;
  windowBarTier: number;
}

/** The front wall (with the door) is at z = 6. */
export const INDOOR_AREA: Area = { minX: -4.5, maxX: 4.5, minZ: -4.5, maxZ: 6 };
const COUNTER_POS: Vec2 = { x: 0, z: -2 };
const COUNTER_WIDTH = 3;
const COUNTER_WIDTH_PER_LEVEL = 1.5;
const MACHINE_POS: Vec2 = { x: -1, z: -3.3 };
/**
 * Where each equipment unit stands on the back counter: the oven, the grinder
 * and the pastry case left of the espresso machine, the cold brew tower
 * between the espresso machine and the first fast machine, the rest in the
 * gaps between the fast machines. No two machine tops (MACHINE_SIZE) overlap
 * at any combination of owned machines, and the back counter (backCounterSpan,
 * which stops at BACK_COUNTER_MIN_X on the left) still clears the back-left
 * planter and both side walls. Shown only when owned.
 */
const EQUIPMENT_SPOTS: Readonly<Record<Exclude<MachineKind, 'espresso' | 'fast'>, Vec2>> = {
  grinder: { x: -2.45, z: MACHINE_POS.z },
  pastry_case: { x: -1.92, z: MACHINE_POS.z },
  blender: { x: 0.8, z: MACHINE_POS.z },
  ice_maker: { x: 2, z: MACHINE_POS.z },
  dishwasher: { x: 3.24, z: MACHINE_POS.z },
  // P31, listed last so the older machines keep their order in ShopLayout.machines.
  cold_brew_tower: { x: -0.32, z: MACHINE_POS.z },
  oven: { x: -2.97, z: MACHINE_POS.z },
};
const OUTDOOR_TABLE_X: readonly number[] = [-2.5, 2.5, -2.5 - TABLE_PITCH, 2.5 + TABLE_PITCH];
const OUTDOOR_TABLE_Z = 7.8;
/** First expansion column; each expand_area level adds a column of three tables on the indoor rows. */
const EXPANSION_TABLE_X = 6.25;
const EXPANSION_ROWS = 3;
const DECOR_SLOTS: Readonly<Record<DecorKind, readonly Vec2[]>> = {
  plant: [
    { x: -4, z: -4 },
    // The front corners, between the last table row and the front wall.
    { x: 4, z: 5.55 },
    { x: -4, z: 5.55 },
  ],
  painting: [
    { x: -3, z: -4.4 },
    { x: 3, z: -4.4 },
    // Left wall, at the cross aisle between the first two rows.
    { x: -4.4, z: TABLE_ROW_Z + TABLE_ROW_PITCH / 2 },
  ],
  // Pendants over the two inner tables of the middle row; the third (shop level 9) over the first inner table.
  light: [
    { x: -1.5, z: TABLE_ROW_Z + TABLE_ROW_PITCH },
    { x: 1.5, z: TABLE_ROW_Z + TABLE_ROW_PITCH },
    { x: -1.5, z: TABLE_ROW_Z },
  ],
  // Inside the front wall, either side of the door.
  neon: [
    { x: -2.6, z: 5.9 },
    { x: 2.6, z: 5.9 },
  ],
  // Against the left wall beside the counter, clear of the back-left planter and the walk around the counter end.
  bookshelf: [
    { x: INDOOR_AREA.minX + 0.02 + BOOKSHELF_SIZE.depth / 2, z: -2.85 },
    { x: INDOOR_AREA.minX + 0.02 + BOOKSHELF_SIZE.depth / 2, z: -1.65 },
  ],
  // Right end of the back counter, past the dishwasher; backCounterSpan runs the counter under it.
  record_player: [{ x: 3.95, z: MACHINE_POS.z }],
  // Against the back wall of the side room, behind its first column of tables.
  sofa: [{ x: INDOOR_AREA.maxX + 1.3, z: INDOOR_AREA.minZ + 0.02 + SOFA_SIZE.depth / 2 }],
};
const DECOR_UPGRADE: Readonly<Record<DecorKind, UpgradeId>> = {
  plant: 'plants',
  painting: 'paintings',
  light: 'lights',
  neon: 'neon_sign',
  bookshelf: 'bookshelf',
  record_player: 'record_player',
  sofa: 'sofa_corner',
};

/**
 * Spots of the premium decor per level, clear of every table, chair, machine
 * and walkway at any combination of upgrades (tests/sim/p27-decor-layout.test.ts).
 */
const PREMIUM_SLOTS: Readonly<Record<LayoutPremium['kind'], readonly Vec2[]>> = {
  // Over the main aisle (x = 0) between the inner table columns, above head height: the middle row, then the front row
  // (the ceiling fan hangs over the first row).
  chandelier: [
    { x: 0, z: TABLE_ROW_Z + TABLE_ROW_PITCH },
    { x: 0, z: TABLE_ROW_Z + 2 * TABLE_ROW_PITCH },
  ],
  // On the left wall, between the side painting and the front plant, then between the bookshelves and that painting.
  art_gallery: [
    { x: INDOOR_AREA.minX + 0.03, z: TABLE_ROW_Z + 1.5 * TABLE_ROW_PITCH },
    { x: INDOOR_AREA.minX + 0.03, z: TABLE_ROW_Z - 0.35 * TABLE_ROW_PITCH },
  ],
  // Against the front wall right of the door (DOOR_POS.x = 0; customers.ts imports this module, so not read here), clear of
  // the door post and in front of the front row's chairs.
  grand_piano: [{ x: 1.6, z: INDOOR_AREA.maxZ - 0.02 - PIANO_SIZE.depth / 2 }],
};
const PREMIUM_KINDS: readonly PremiumKind[] = ['chandelier', 'marble_tables', 'art_gallery', 'grand_piano'];

/** Upgrades that need another one owned first: the sofa corner stands in the side room. */
const UPGRADE_REQUIRES: Partial<Record<UpgradeId, { id: UpgradeId; level: number }>> = {
  sofa_corner: { id: 'expand_area', level: 1 },
};

/** Menu items made on a piece of equipment: they can be put on the menu once it is owned. */
export const MENU_REQUIRES: Partial<Record<MenuItemId, { id: ToolId; level: number }>> = {
  cold_brew: { id: 'cold_brew_tower', level: 1 },
  cookie: { id: 'oven', level: 1 },
};

function expansionArea(level: number): Area {
  return { minX: INDOOR_AREA.maxX, maxX: 5.5 + 2 * level, minZ: INDOOR_AREA.minZ, maxZ: INDOOR_AREA.maxZ };
}

function outdoorArea(): Area {
  return { minX: -6, maxX: 6, minZ: INDOOR_AREA.maxZ + 0.5, maxZ: 9 };
}

/** Zone of a table, read from its position. */
export function tableZone(pos: Vec2): TableZone {
  if (pos.z > INDOOR_AREA.maxZ) return 'outdoor';
  if (pos.x > INDOOR_AREA.maxX) return 'expansion';
  return 'indoor';
}

/** Spot for the `index`-th table of a zone (0-based within the zone). */
export function zoneTablePosition(zone: TableZone, index: number): Vec2 {
  switch (zone) {
    case 'indoor':
      return tablePosition(index);
    case 'expansion':
      // One column of three tables per expansion level, on the indoor rows so the cross aisles run through.
      return {
        x: EXPANSION_TABLE_X + Math.floor(index / EXPANSION_ROWS) * TABLE_PITCH,
        z: TABLE_ROW_Z + (index % EXPANSION_ROWS) * TABLE_ROW_PITCH,
      };
    case 'outdoor':
      return { x: OUTDOOR_TABLE_X[index % OUTDOOR_TABLE_X.length]!, z: OUTDOOR_TABLE_Z + Math.floor(index / OUTDOOR_TABLE_X.length) };
  }
}

function zoneFor(id: UpgradeId): TableZone {
  if (id === 'outdoor_seating') return 'outdoor';
  if (id === 'expand_area') return 'expansion';
  return 'indoor';
}

/** Adds the tables that the `level`-th level of a seating upgrade brings, at the next free spots of its zone. */
function addTables(state: GameState, id: UpgradeId, level: number): void {
  const seats = levelEffect(getUpgrade(id), level).capacity ?? 0;
  const zone = zoneFor(id);
  let index = state.tables.filter((t) => tableZone(t.pos) === zone).length;
  for (let added = 0; added < seats; added += SEATS_PER_TABLE) {
    const table: Table = {
      id: state.nextId++,
      seats: Math.min(SEATS_PER_TABLE, seats - added),
      cash: 0,
      trash: 0,
      pos: zoneTablePosition(zone, index++),
      occupants: [],
    };
    state.tables.push(table);
  }
}

/**
 * Puts every table on the spot of the current floor plan: the n-th table of
 * a zone, by id, takes the zone's n-th spot. Customers who sit at or head for
 * a table keep their chair side but move onto the current chair offset, even
 * when the table itself does not move (an older save may have used a different
 * offset). Used on load, so saves from an older floor plan get the current one.
 */
export function relayoutTables(state: GameState): void {
  const counts: Record<TableZone, number> = { indoor: 0, expansion: 0, outdoor: 0 };
  for (const t of [...state.tables].sort((a, b) => a.id - b.id)) {
    const zone = tableZone(t.pos);
    const pos = zoneTablePosition(zone, counts[zone]++);
    for (const c of state.customers) {
      if (c.tableId !== t.id || !c.target) continue;
      const chair = { x: pos.x + (c.target.x < t.pos.x ? -CHAIR_OFFSET : CHAIR_OFFSET), z: pos.z };
      const seated = c.pos.x === c.target.x && c.pos.z === c.target.z;
      c.target = chair;
      if (seated) c.pos = { ...chair };
    }
    t.pos = pos;
  }
  layoutChanged(state);
}

export function upgradeLevel(state: GameState, id: UpgradeId): number {
  return state.upgrades[id] ?? 0;
}

/**
 * Highest level of an upgrade at the shop's level: its maxLevel plus the bonus
 * of shop levels 7..10. Chơi tự do has every level open from day 1 (#136).
 */
export function maxUpgradeLevel(state: GameState, id: UpgradeId): number {
  return getUpgrade(id).maxLevel + maxLevelBonus(isSandbox(state) ? MAX_SHOP_LEVEL : state.shopLevel, id);
}

/**
 * Price the `level`-th level (from 1) of an upgrade costs at this difficulty,
 * cap aside; levels above the upgrade's maxLevel take their own cost from
 * extraLevels, times the difficulty's price multiplier.
 */
export function upgradeLevelPrice(state: GameState, id: UpgradeId, level: number): number {
  const base = getUpgrade(id);
  const mult = DIFFICULTIES[state.difficulty].priceMult;
  const extra = level > base.maxLevel ? base.extraLevels?.[level - base.maxLevel - 1] : undefined;
  if (extra) return Math.round((extra.cost * mult) / 1000) * 1000;
  return upgradeCost({ ...base, maxLevel: Infinity }, level - 1, mult)!;
}

/** Price of the next level at this difficulty; null at max level (maxUpgradeLevel). */
export function nextUpgradeCost(state: GameState, id: UpgradeId): number | null {
  const level = upgradeLevel(state, id);
  return level >= maxUpgradeLevel(state, id) ? null : upgradeLevelPrice(state, id, level + 1);
}

/** Tickets ('Tem') the next level costs on top of the money (0 when none, and in Chơi tự do); null at max level. */
export function nextUpgradeTicketCost(state: GameState, id: UpgradeId): number | null {
  const level = upgradeLevel(state, id);
  if (level >= maxUpgradeLevel(state, id)) return null;
  const def = getUpgrade(id);
  if (level >= def.maxLevel) return ticketPrice(state, def.extraLevels?.[level - def.maxLevel]?.tickets ?? 0);
  return ticketPrice(state, def.ticketCost?.[level] ?? 0);
}

/**
 * Sell-price bonus of every owned upgrade level together (0.1 = +10%), before
 * the price policy: their priceBonus and the +sao past saturation (#89), as sellPrice charges it.
 */
export function ownedPriceBonus(state: GameState): number {
  return upgradePriceMult(state) - 1;
}

/**
 * The open upgrade whose next level costs Tem, the fewest Tem first, then the
 * least money; null when none does. Upgrades waiting on another one
 * (upgradeBlockedReason) are left out.
 */
export function nextTicketUpgrade(state: GameState): { id: UpgradeId; tickets: number; cost: number } | null {
  let best: { id: UpgradeId; tickets: number; cost: number } | null = null;
  for (const def of UPGRADES) {
    if (!isUnlocked(state, 'upgrade', def.id) || upgradeBlockedReason(state, def.id)) continue;
    const tickets = nextUpgradeTicketCost(state, def.id) ?? 0;
    const cost = nextUpgradeCost(state, def.id);
    if (tickets <= 0 || cost === null) continue;
    if (!best || tickets < best.tickets || (tickets === best.tickets && cost < best.cost)) best = { id: def.id, tickets, cost };
  }
  return best;
}

/** Why the upgrade cannot be bought whatever the money and tickets (an upgrade it needs is missing), or null. */
export function upgradeBlockedMessage(state: GameState, id: UpgradeId): Message | null {
  const need = UPGRADE_REQUIRES[id];
  if (!need || upgradeLevel(state, need.id) >= need.level) return null;
  return msg('upgrade.needsFirst', { need: need.id, upgrade: id });
}

/** upgradeBlockedMessage as Vietnamese text. */
export function upgradeBlockedReason(state: GameState, id: UpgradeId): string | null {
  return reasonText(upgradeBlockedMessage(state, id));
}

/** Why the menu item cannot go on the menu whatever the shop level (the equipment it needs is missing), or null. */
export function menuBlockedMessage(state: GameState, itemId: MenuItemId): Message | null {
  const need = MENU_REQUIRES[itemId];
  if (!need || upgradeLevel(state, need.id) >= need.level) return null;
  return msg('menu.needsTool', { upgrade: need.id });
}

/** menuBlockedMessage as Vietnamese text. */
export function menuBlockedReason(state: GameState, itemId: MenuItemId): string | null {
  return reasonText(menuBlockedMessage(state, itemId));
}

/** Puts the menu items that the upgrade just made possible on the menu, when they are unlocked and still off. */
function enableMadePossible(state: GameState, id: UpgradeId, level: number): void {
  for (const [itemId, need] of Object.entries(MENU_REQUIRES) as [MenuItemId, { id: ToolId; level: number }][]) {
    if (need.id !== id || need.level !== level || !isUnlocked(state, 'menu', itemId)) continue;
    const entry = state.menu.find((m) => m.id === itemId);
    if (!entry || entry.enabled) continue;
    entry.enabled = true;
    notify(state, 'info', msg('menu.newItem', { item: itemId }));
  }
}

/**
 * Raises an upgrade one level without charging for it, adding the tables a
 * seating upgrade brings. Returns the new level. The caller checks the max level.
 */
export function grantUpgradeLevel(state: GameState, id: UpgradeId): number {
  const level = upgradeLevel(state, id) + 1;
  state.upgrades[id] = level;
  if (levelEffect(getUpgrade(id), level).capacity) addTables(state, id, level);
  layoutChanged(state);
  return level;
}

export type UpgradeResult = { ok: true; cost: number; level: number } | { ok: false; reason: string };

function refuse(state: GameState, reason: Message): UpgradeResult {
  notify(state, 'error', reason);
  return { ok: false, reason: messageText(reason) };
}

/**
 * Buys the next level of an upgrade. Upgrades with capacity (seating, and
 * decor such as the window bar) add tables to `state.tables`; rating, appeal and brew speed take effect through the upgrade
 * levels. Refused at max level, while an upgrade it needs is missing
 * (upgradeBlockedReason), or when the money or the tickets (ticketCost) do
 * not cover the price. The first level of a tool in MENU_REQUIRES also puts
 * its menu item on the menu when the shop has unlocked it.
 */
export function buyUpgrade(state: GameState, id: UpgradeId): UpgradeResult {
  const cost = nextUpgradeCost(state, id);
  if (cost === null) return refuse(state, msg('upgrade.maxLevel', { upgrade: id }));
  const blocked = upgradeBlockedMessage(state, id);
  if (blocked) return refuse(state, blocked);
  if (state.money < cost) return refuse(state, msg('buy.noMoney', { upgrade: id }));
  const tickets = nextUpgradeTicketCost(state, id) ?? 0;
  if (tickets > 0) {
    // Only upgrades priced in tickets create the retention state of an older save.
    const retention = ensureRetention(state);
    if (retention.tickets < tickets) return refuse(state, msg('tickets.short', { n: tickets - retention.tickets }));
    retention.tickets -= tickets;
  }
  state.money -= cost;
  state.today.upgradeCost += cost;
  const level = grantUpgradeLevel(state, id);
  state.events.push({ type: 'spend', kind: 'upgrade', label: messageText(msg('spend.upgradeLevel', { upgrade: id, level })), amount: cost, moneyLeft: state.money, id, level });
  enableMadePossible(state, id, level);
  return { ok: true, cost, level };
}

/** Share of a level's price given back when the decor is taken down. */
export const DECOR_REFUND_SHARE = 0.5;

/** Decor without seats (plants, paintings, lights, the P27 furniture) can be taken down; the window bar has tables. */
export function isRemovableDecor(id: UpgradeId): boolean {
  const def = getUpgrade(id);
  return def.category === 'decor' && !def.effectPerLevel.capacity;
}

export type RemoveDecorResult = { ok: true; refund: number; level: number } | { ok: false; reason: string };

/**
 * Takes down one level of a removable decor item and refunds half of what
 * that level cost. Its rating bonus, appeal and layout slot go with the level.
 * Refused for other upgrades or when none is owned.
 */
export function removeDecor(state: GameState, id: UpgradeId): RemoveDecorResult {
  const level = upgradeLevel(state, id);
  if (!isRemovableDecor(id) || level <= 0) {
    const reason = msg(!isRemovableDecor(id) ? 'decor.cannotRemove' : 'decor.noneToRemove', { upgrade: id });
    notify(state, 'error', reason);
    return { ok: false, reason: messageText(reason) };
  }
  const paid = upgradeLevelPrice(state, id, level);
  const refund = Math.round(paid * DECOR_REFUND_SHARE);
  state.upgrades[id] = level - 1;
  layoutChanged(state);
  state.money += refund;
  notify(state, 'info', msg('decor.removed', { upgrade: id, level: level - 1 }));
  return { ok: true, refund, level: level - 1 };
}

function decorFor(state: GameState): LayoutDecor[] {
  const out: LayoutDecor[] = [];
  for (const kind of Object.keys(DECOR_SLOTS) as DecorKind[]) {
    // The sofa's spot is in the side room; without it (an edited save) it is not placed.
    if (upgradeBlockedReason(state, DECOR_UPGRADE[kind])) continue;
    const level = upgradeLevel(state, DECOR_UPGRADE[kind]);
    for (const pos of DECOR_SLOTS[kind].slice(0, level)) out.push({ kind, pos: { ...pos } });
  }
  return out;
}

function premiumFor(state: GameState): LayoutPremium[] {
  const out: LayoutPremium[] = [];
  for (const kind of Object.keys(PREMIUM_SLOTS) as LayoutPremium['kind'][]) {
    for (const pos of PREMIUM_SLOTS[kind].slice(0, upgradeLevel(state, kind))) out.push({ kind, pos: { ...pos } });
  }
  return out;
}

/** Most layouts getShopLayout keeps; the cache starts over past this. */
const LAYOUT_CACHE_SIZE = 16;
const layoutCache = new Map<string, ShopLayout>();

/**
 * Layout version of each state, raised by layoutChanged. Kept beside the
 * state, not in it: the save schema does not change, and a loaded or cloned
 * state starts without one. One map for every copy of this module (a test
 * with vi.resetModules loads a second one), so a write seen by one copy
 * reaches the cache of the other.
 */
const LAYOUT_VERSIONS = Symbol.for('cst3d.layoutVersions');
const layoutVersions: WeakMap<GameState, number> = ((globalThis as { [LAYOUT_VERSIONS]?: WeakMap<GameState, number> })[LAYOUT_VERSIONS] ??= new WeakMap());

/** The layout getShopLayout last gave a state, and what it was built from. */
interface LayoutEntry {
  version: number;
  upgrades: GameState['upgrades'];
  tables: GameState['tables'];
  tableCount: number;
  layout: ShopLayout;
}
const layoutByState = new WeakMap<GameState, LayoutEntry>();

/**
 * Tells getShopLayout that what the layout reads changed: an upgrade level,
 * or a table added, removed, moved or given other seats. Every such write
 * calls it (buy, sell, relayout; tests/sim/layout-writes.test.ts checks src).
 * A write in place without it keeps the old layout.
 */
export function layoutChanged(state: GameState): void {
  layoutVersions.set(state, (layoutVersions.get(state) ?? 0) + 1);
}

/** Everything buildShopLayout reads from the state: upgrade levels and the tables' ids, spots and seats. */
function layoutSignature(state: GameState): string {
  let key = upgradeLevelsKey(state.upgrades);
  for (const t of state.tables) key += `|${t.id},${t.pos.x},${t.pos.z},${t.seats}`;
  return key;
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

/**
 * Positions of the shop's areas, counter, machines, tables and decor for the
 * renderer and the sim. The sim reads it several times a tick, and it changes
 * only with upgrades and tables, so it is kept:
 * - per state, until layoutChanged or a new `upgrades` object or `tables`
 *   array: an O(1) lookup (#165);
 * - per layout signature, so a loaded or cloned state shares the layout.
 * The layout is deep-frozen and shared, so copy it before changing it.
 */
export function getShopLayout(state: GameState): ShopLayout {
  const version = layoutVersions.get(state) ?? 0;
  const known = layoutByState.get(state);
  if (known && known.version === version && known.upgrades === state.upgrades && known.tables === state.tables && known.tableCount === state.tables.length) {
    return known.layout;
  }
  const key = layoutSignature(state);
  let layout = layoutCache.get(key);
  if (!layout) {
    if (layoutCache.size >= LAYOUT_CACHE_SIZE) layoutCache.clear();
    layout = deepFreeze(buildShopLayout(state));
    layoutCache.set(key, layout);
  }
  layoutByState.set(state, { version, upgrades: state.upgrades, tables: state.tables, tableCount: state.tables.length, layout });
  return layout;
}

/** getShopLayout without the cache: a fresh, unfrozen layout each call. */
export function buildShopLayout(state: GameState): ShopLayout {
  const counterLevel = upgradeLevel(state, 'big_counter');
  const quality = upgradeLevel(state, 'better_machine');
  const tier = (id: UpgradeId): number => upgradeTier(id, upgradeLevel(state, id));
  const brewTier = tier('better_machine');
  const machines: LayoutMachine[] = [{ pos: { ...MACHINE_POS }, kind: 'espresso', quality, tier: brewTier }];
  for (let i = 0; i < upgradeLevel(state, 'fast_machine'); i++) {
    machines.push({ pos: { x: MACHINE_POS.x + 1.2 * (i + 1), z: MACHINE_POS.z }, kind: 'fast', quality, tier: brewTier });
  }
  for (const kind of Object.keys(EQUIPMENT_SPOTS) as (keyof typeof EQUIPMENT_SPOTS)[]) {
    const level = upgradeLevel(state, kind);
    if (level > 0) machines.push({ pos: { ...EQUIPMENT_SPOTS[kind] }, kind, quality: level, tier: tier(kind) });
  }
  const expandLevel = upgradeLevel(state, 'expand_area');
  const decorTier = {} as Record<DecorKind, number>;
  for (const kind of Object.keys(DECOR_UPGRADE) as DecorKind[]) decorTier[kind] = tier(DECOR_UPGRADE[kind]);
  const premiumLevel = {} as Record<PremiumKind, number>;
  for (const kind of PREMIUM_KINDS) premiumLevel[kind] = upgradeLevel(state, kind);
  return {
    indoor: { ...INDOOR_AREA },
    expansion: expandLevel > 0 ? expansionArea(expandLevel) : null,
    outdoor: upgradeLevel(state, 'outdoor_seating') > 0 ? outdoorArea() : null,
    door: { ...DOOR_POS },
    pickup: { ...PICKUP_POS },
    counter: {
      pos: { ...COUNTER_POS },
      width: COUNTER_WIDTH + COUNTER_WIDTH_PER_LEVEL * counterLevel,
      level: counterLevel,
      tier: tier('big_counter'),
    },
    machines,
    tables: state.tables.map((t) => ({ id: t.id, pos: { ...t.pos }, seats: t.seats, zone: tableZone(t.pos) })),
    decor: decorFor(state),
    premium: premiumFor(state),
    premiumLevel,
    totalSeats: totalSeats(state),
    furnitureTier: tier('tables'),
    outdoorTier: tier('outdoor_seating'),
    decorTier,
    windowBarTier: tier('window_bar'),
  };
}
