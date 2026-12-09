import type { ExtraUpgradeLevel, UpgradeDef, UpgradeEffect, UpgradeId } from '../types';

/** A level above maxLevel: the item's own per-level effect plus a sell-price bonus, priced in money (and Tem when given). */
function extra(shopLevel: number, cost: number, priceBonus: number, effect: UpgradeEffect = {}, tickets?: number): ExtraUpgradeLevel {
  return { shopLevel, cost, effect: { ...effect, priceBonus }, ...(tickets ? { tickets } : {}) };
}

export const UPGRADES: readonly UpgradeDef[] = [
  {
    id: 'tables',
    icon: '🪑',
    category: 'space',
    maxLevel: 6,
    baseCost: 400000,
    costGrowth: 1.35,
    effectPerLevel: { capacity: 2 },
    extraLevels: [extra(8, 10_000_000, 0.06, { capacity: 2 })],
  },
  {
    id: 'better_machine',
    icon: '⚙️',
    category: 'equipment',
    maxLevel: 3,
    baseCost: 1500000,
    costGrowth: 1.8,
    effectPerLevel: { ratingBonus: 0.2 },
    extraLevels: [extra(4, 10_000_000, 0.06, { ratingBonus: 0.2 }), extra(7, 12_000_000, 0.07, { ratingBonus: 0.2 }), extra(10, 14_000_000, 0.08, { ratingBonus: 0.2 })],
  },
  {
    id: 'fast_machine',
    icon: '⚡',
    category: 'equipment',
    maxLevel: 3,
    baseCost: 1200000,
    costGrowth: 1.7,
    effectPerLevel: { brewSpeed: 0.2 },
  },
  {
    id: 'big_counter',
    icon: '🧾',
    category: 'equipment',
    maxLevel: 2,
    baseCost: 1000000,
    costGrowth: 1.8,
    effectPerLevel: { brewSpeed: 0.1, appeal: 0.05 },
  },
  {
    id: 'outdoor_seating',
    icon: '⛱️',
    category: 'space',
    maxLevel: 2,
    baseCost: 2000000,
    costGrowth: 1.6,
    effectPerLevel: { capacity: 4, appeal: 0.1 },
  },
  {
    id: 'expand_area',
    icon: '🏗️',
    category: 'space',
    maxLevel: 2,
    baseCost: 5000000,
    costGrowth: 2,
    effectPerLevel: { capacity: 6, appeal: 0.1 },
    extraLevels: [extra(7, 13_000_000, 0.07, { capacity: 6, appeal: 0.1 }), extra(9, 14_000_000, 0.08, { capacity: 6, appeal: 0.1 })],
  },
  {
    id: 'plants',
    icon: '🪴',
    category: 'decor',
    maxLevel: 3,
    baseCost: 300000,
    costGrowth: 1.5,
    effectPerLevel: { appeal: 0.04, ratingBonus: 0.05 },
    ticketCost: [0, 12, 12],
    extraLevels: [extra(4, 3_000_000, 0.02, { appeal: 0.04, ratingBonus: 0.05 }, 15), extra(6, 8_000_000, 0.045, { appeal: 0.04, ratingBonus: 0.05 }, 20)],
  },
  {
    id: 'paintings',
    icon: '🖼️',
    category: 'decor',
    maxLevel: 3,
    baseCost: 400000,
    costGrowth: 1.5,
    effectPerLevel: { appeal: 0.05, ratingBonus: 0.05 },
    ticketCost: [0, 12, 12],
    extraLevels: [extra(4, 5_000_000, 0.03, { appeal: 0.05, ratingBonus: 0.05 }, 15)],
  },
  {
    id: 'lights',
    icon: '💡',
    category: 'decor',
    maxLevel: 2,
    baseCost: 500000,
    costGrowth: 1.6,
    effectPerLevel: { appeal: 0.06, ratingBonus: 0.05 },
    ticketCost: [10, 12],
    extraLevels: [extra(9, 12_500_000, 0.07, { appeal: 0.06, ratingBonus: 0.05 }, 15)],
  },
  {
    id: 'window_bar',
    icon: '🪟',
    category: 'decor',
    maxLevel: 2,
    baseCost: 700000,
    costGrowth: 1.5,
    effectPerLevel: { capacity: 2, appeal: 0.03, ratingBonus: 0.03 },
  },
  {
    id: 'grinder',
    icon: '🫘',
    category: 'equipment',
    maxLevel: 3,
    baseCost: 600000,
    costGrowth: 1.6,
    effectPerLevel: { coffeeBrewSpeed: 0.15, ratingBonus: 0.05, appeal: 0.06 },
    extraLevels: [extra(4, 5_000_000, 0.03, { coffeeBrewSpeed: 0.15, ratingBonus: 0.05, appeal: 0.06 }), extra(7, 9_000_000, 0.05, { coffeeBrewSpeed: 0.15, ratingBonus: 0.05, appeal: 0.06 })],
  },
  {
    id: 'pastry_case',
    icon: '🥐',
    category: 'equipment',
    maxLevel: 2,
    baseCost: 1100000,
    costGrowth: 1.6,
    effectPerLevel: { foodAppeal: 0.3, foodBrewSpeed: 0.2 },
    // Level 3 at 5.1M, not 5M: once a lone barista carries drinks (PO việc 5) it paid back in 0.748 weeks, under E-05's 0.75.
    extraLevels: [extra(5, 5_100_000, 0.03, { foodAppeal: 0.3, foodBrewSpeed: 0.2 }), extra(8, 12_500_000, 0.07, { foodAppeal: 0.3, foodBrewSpeed: 0.2 })],
  },
  {
    id: 'blender',
    icon: '🧃',
    category: 'equipment',
    maxLevel: 2,
    baseCost: 1300000,
    costGrowth: 1.6,
    effectPerLevel: { coldBrewSpeed: 0.25, appeal: 0.06 },
    extraLevels: [extra(5, 6_000_000, 0.035, { coldBrewSpeed: 0.25, appeal: 0.06 }), extra(9, 12_500_000, 0.07, { coldBrewSpeed: 0.25, appeal: 0.06 })],
  },
  {
    id: 'ice_maker',
    icon: '🧊',
    category: 'equipment',
    maxLevel: 2,
    baseCost: 60000,
    costGrowth: 1.6,
    effectPerLevel: { iceCostReduction: 0.45 },
  },
  {
    id: 'dishwasher',
    icon: '🍽️',
    category: 'equipment',
    maxLevel: 2,
    baseCost: 400000,
    costGrowth: 1.6,
    effectPerLevel: { cleanSpeed: 0.2, appeal: 0.06 },
    extraLevels: [extra(6, 10_000_000, 0.055, { cleanSpeed: 0.2, appeal: 0.06 }), extra(10, 14_000_000, 0.08, { cleanSpeed: 0.2, appeal: 0.06 })],
  },
  {
    id: 'cold_brew_tower',
    icon: '🧊',
    category: 'equipment',
    maxLevel: 2,
    baseCost: 1800000,
    costGrowth: 1.6,
    effectPerLevel: { coldBrewSpeed: 0.15, appeal: 0.05 },
  },
  {
    id: 'oven',
    icon: '🔥',
    category: 'equipment',
    maxLevel: 2,
    baseCost: 2000000,
    costGrowth: 1.6,
    effectPerLevel: { foodBrewSpeed: 0.2, foodAppeal: 0.2 },
  },
  {
    id: 'neon_sign',
    icon: '🌟',
    category: 'decor',
    maxLevel: 2,
    baseCost: 600000,
    costGrowth: 1.5,
    effectPerLevel: { appeal: 0.05, ratingBonus: 0.04 },
    extraLevels: [extra(4, 5_000_000, 0.03, { appeal: 0.05, ratingBonus: 0.04 }), extra(6, 10_000_000, 0.055, { appeal: 0.05, ratingBonus: 0.04 })],
  },
  {
    id: 'bookshelf',
    icon: '📚',
    category: 'decor',
    maxLevel: 2,
    baseCost: 800000,
    costGrowth: 1.5,
    effectPerLevel: { appeal: 0.04, ratingBonus: 0.06 },
    extraLevels: [extra(5, 5_000_000, 0.03, { appeal: 0.04, ratingBonus: 0.06 })],
  },
  {
    id: 'record_player',
    icon: '🎶',
    category: 'decor',
    maxLevel: 1,
    baseCost: 1500000,
    costGrowth: 1.5,
    effectPerLevel: { appeal: 0.06, ratingBonus: 0.06 },
    ticketCost: [3],
  },
  {
    id: 'sofa_corner',
    icon: '🛋️',
    category: 'decor',
    maxLevel: 1,
    baseCost: 2500000,
    costGrowth: 1.5,
    effectPerLevel: { appeal: 0.08, ratingBonus: 0.05 },
    ticketCost: [5],
  },
  // E-05 premium decor, opened by shop levels 7..10: dear, but the sell-price bonus pays it back in one to two weeks on Normal.
  {
    id: 'chandelier',
    icon: '✨',
    category: 'decor',
    maxLevel: 2,
    baseCost: 12_000_000,
    costGrowth: 1.1,
    effectPerLevel: { priceBonus: 0.065, appeal: 0.05, ratingBonus: 0.05 },
  },
  {
    id: 'marble_tables',
    icon: '🪨',
    category: 'decor',
    maxLevel: 2,
    baseCost: 12_500_000,
    costGrowth: 1.1,
    effectPerLevel: { priceBonus: 0.07, ratingBonus: 0.06 },
  },
  {
    id: 'art_gallery',
    icon: '🎨',
    category: 'decor',
    maxLevel: 2,
    baseCost: 14_000_000,
    costGrowth: 1.1,
    effectPerLevel: { priceBonus: 0.08, ratingBonus: 0.04 },
  },
  {
    id: 'grand_piano',
    icon: '🎹',
    category: 'decor',
    maxLevel: 1,
    baseCost: 18_000_000,
    costGrowth: 1.1,
    effectPerLevel: { priceBonus: 0.1, appeal: 0.06, ratingBonus: 0.08 },
  },
];

const BY_ID = new Map<UpgradeId, UpgradeDef>(UPGRADES.map((u) => [u.id, u]));

export function getUpgrade(id: UpgradeId): UpgradeDef {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`Unknown upgrade: ${id}`);
  return def;
}

/** Number of looks an upgraded object goes through (tier 1..UPGRADE_TIERS; 0 = not bought). */
export const UPGRADE_TIERS = 3;

/**
 * Look tier of an upgrade at `level`: 0 when not bought, else the levels split
 * into UPGRADE_TIERS even steps of ceil(maxLevel / UPGRADE_TIERS). Levels past
 * maxLevel (shop-level bonus) stay at the top tier.
 */
export function upgradeTier(id: UpgradeId, level: number): 0 | 1 | 2 | 3 {
  if (level <= 0) return 0;
  const step = Math.ceil(getUpgrade(id).maxLevel / UPGRADE_TIERS);
  return Math.min(UPGRADE_TIERS, Math.ceil(level / step)) as 1 | 2 | 3;
}

/** Price of buying the next level when `currentLevel` levels are owned; null at max level. */
export function upgradeCost(def: UpgradeDef, currentLevel: number, priceMult = 1): number | null {
  if (currentLevel >= def.maxLevel) return null;
  return Math.round((def.baseCost * Math.pow(def.costGrowth, currentLevel) * priceMult) / 1000) * 1000;
}

/**
 * What the `level`-th level (from 1) of an upgrade adds: effectPerLevel up to
 * maxLevel, then the level's own effect from extraLevels.
 */
export function levelEffect(def: UpgradeDef, level: number): UpgradeEffect {
  return level > def.maxLevel ? (def.extraLevels?.[level - def.maxLevel - 1]?.effect ?? def.effectPerLevel) : def.effectPerLevel;
}

const EFFECT_KEYS = [
  'capacity',
  'ratingBonus',
  'appeal',
  'brewSpeed',
  'coffeeBrewSpeed',
  'coldBrewSpeed',
  'foodBrewSpeed',
  'foodAppeal',
  'cleanSpeed',
  'iceCostReduction',
  'priceBonus',
] as const satisfies readonly (keyof UpgradeEffect)[];

/** Most signatures totalUpgradeEffect keeps; the cache starts over past this. */
const EFFECT_CACHE_SIZE = 64;
const effectCache = new Map<string, Readonly<Required<UpgradeEffect>>>();

/** The levels of every upgrade in UPGRADES order: what totalUpgradeEffect reads. */
export function upgradeLevelsKey(levels: Partial<Record<UpgradeId, number>>): string {
  let key = '';
  for (const def of UPGRADES) key += `${levels[def.id] ?? 0},`;
  return key;
}

/**
 * Sum of effects over all owned upgrade levels, extra levels with their own
 * effect. Read several times a tick while levels change only between days,
 * so the sum is kept per levels signature; the object is frozen and shared.
 */
export function totalUpgradeEffect(levels: Partial<Record<UpgradeId, number>>): Readonly<Required<UpgradeEffect>> {
  const key = upgradeLevelsKey(levels);
  let total = effectCache.get(key);
  if (!total) {
    if (effectCache.size >= EFFECT_CACHE_SIZE) effectCache.clear();
    total = Object.freeze(sumUpgradeEffect(levels));
    effectCache.set(key, total);
  }
  return total;
}

/** totalUpgradeEffect without the cache: a fresh sum each call. */
export function sumUpgradeEffect(levels: Partial<Record<UpgradeId, number>>): Required<UpgradeEffect> {
  const total = Object.fromEntries(EFFECT_KEYS.map((key) => [key, 0])) as Required<UpgradeEffect>;
  for (const def of UPGRADES) {
    const level = levels[def.id] ?? 0;
    if (level <= 0) continue;
    const plain = Math.min(level, def.maxLevel);
    for (const key of EFFECT_KEYS) total[key] += (def.effectPerLevel[key] ?? 0) * plain;
    for (let l = def.maxLevel + 1; l <= level; l++) {
      const e = levelEffect(def, l);
      for (const key of EFFECT_KEYS) total[key] += e[key] ?? 0;
    }
  }
  return total;
}
