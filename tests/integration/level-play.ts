import { dailyRent, totalWages } from '../../src/sim/economy';
import { dispatch } from '../../src/sim/index';
import { autoRestockSuggestion } from '../../src/sim/inventory';
import { isUnlocked } from '../../src/sim/progression';
import type { GameState } from '../../src/sim/types';

/** Morning steps shared by level-balance.test.ts and level-balance-tools.test.ts. */

export function enableUnlocked(state: GameState): void {
  for (const m of state.menu) {
    if (!m.enabled && isUnlocked(state, 'menu', m.id)) dispatch(state, { type: 'set_menu_item', itemId: m.id, enabled: true });
  }
}

/** Cash to keep back for tomorrow: wages and rent plus the suggested restock once today's stock is used up. */
export function reserve(state: GameState): number {
  const drained = structuredClone(state);
  for (const item of drained.inventory) item.qty = 0;
  return totalWages(state) + dailyRent(state) + autoRestockSuggestion(drained).totalCost;
}

export function hireBarista(state: GameState): void {
  if (state.staff.some((s) => s.role === 'barista')) return;
  const candidate = state.candidates[0];
  if (candidate) dispatch(state, { type: 'hire_staff', candidateId: candidate.id, role: 'barista' });
}
