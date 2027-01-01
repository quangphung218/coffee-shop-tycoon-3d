// The simulation files import each other in a ring, so which one loads first
// depends on the page or the test that asks. A constant worked out from a file
// that has not finished loading is NaN or undefined: on 01/01/2027 the patio
// tables stood at z NaN when upgrades.ts loaded before state.ts.
import { afterAll, expect, it, vi } from 'vitest';

const MODULES = import.meta.glob<Record<string, unknown>>('../../src/sim/**/*.ts');
const FILES = Object.keys(MODULES).sort();

/** JSON of what does not run: functions left out, NaN and undefined by name, a Map or Set by its entries. */
function plain(value: unknown): string {
  return JSON.stringify(value, (_, v: unknown) => {
    if (typeof v === 'function') return undefined;
    if (v instanceof Map || v instanceof Set) return [...v];
    if (v === undefined || (typeof v === 'number' && !Number.isFinite(v))) return `(${String(v)})`;
    return v;
  });
}

/** Every constant the files export, and the floor of a shop with every upgrade, with `first` loaded before the rest. */
async function loadedAfter(first: string): Promise<Record<string, string>> {
  vi.resetModules();
  await MODULES[first]!();
  const seen: Record<string, string> = {};
  for (const file of FILES) for (const [name, value] of Object.entries(await MODULES[file]!())) if (typeof value !== 'function') seen[`${file} ${name}`] = plain(value);
  const { createNewGame } = await import('../../src/sim/state');
  const { buildShopLayout, buyUpgrade, maxUpgradeLevel, upgradeLevel } = await import('../../src/sim/upgrades');
  const { ensureRetention } = await import('../../src/sim/retention');
  const { UPGRADES } = await import('../../src/sim/data/upgrades');
  const state = createNewGame('Quán', 'normal', 1);
  state.shopLevel = 10;
  state.money = 1e12;
  ensureRetention(state).tickets = 1000;
  // Twice: an upgrade may need another one first.
  for (let round = 0; round < 2; round++) for (const u of UPGRADES) while (upgradeLevel(state, u.id) < maxUpgradeLevel(state, u.id) && buyUpgrade(state, u.id).ok);
  seen.floor = plain(buildShopLayout(state));
  return seen;
}

afterAll(() => vi.resetModules());

it('has the same constants and the same floor whichever simulation file loads first', async () => {
  const usual = await loadedAfter('../../src/sim/index.ts');
  expect(Object.keys(usual).length).toBeGreaterThan(200);
  expect(usual.floor).not.toMatch(/NaN|undefined/);
  const wrong: string[] = [];
  for (const first of FILES) {
    const now = await loadedAfter(first);
    for (const [name, value] of Object.entries(usual)) if (now[name] !== value) wrong.push(`${name} when ${first} loads first`);
  }
  expect(wrong).toEqual([]);
});
