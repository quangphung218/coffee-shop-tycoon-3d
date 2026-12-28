import type { StorageLike } from '../../save/storage';
import { isOpen } from '../../sim/clock';
import { autoRestockSuggestion } from '../../sim/inventory';
import { wageMult } from '../../sim/policies';
import type { GameState } from '../../sim/types';
import { ROLE_ICONS } from '../core/iconMap';
import { t } from '../core/i18n';
import type { Toasts } from '../core/toast';

/**
 * #239: on day 1, once the player has done the first four serving lessons, one
 * toast says a Barista can be hired today. It never comes before that (UX-501:
 * day 1 teaches self-service), shows once per browser, and does not pause the
 * game. It goes through the shell's Toasts, so it takes turns with the others.
 */

/** Set once the tip was shown. */
export const HIRE_TIP_KEY = 'cst3d:hint:hire';
/** Key of the tip's toast. */
export const HIRE_TIP_TOAST = 'hire-tip';
/** The tip, and the toast after a day-1 hire, stay this long. */
export const HIRE_TOAST_MS = 12_000;
/** From 13:00 the full-day wage buys too little of the day: no tip. */
export const HIRE_TIP_UNTIL = 13 * 60;

/** Day 1, doors open, before 13:00, nobody hired today (one let go again counts as hired). The tip closes when this ends. */
export function hireTipApplies(state: GameState): boolean {
  const hired = state.staff.length > 0 || (state.today.firedWages ?? 0) > 0;
  return state.day === 1 && isOpen(state) && state.minute < HIRE_TIP_UNTIL && !hired && state.candidates.length > 0;
}

/** Cash the tip asks for: the highest full-day wage in the list, plus the largest restock Nhập gợi ý shows after such a hire. */
export function hireTipCost(state: GameState): number {
  const wage = Math.max(...state.candidates.map((c) => Math.round(c.wagePerDay * wageMult(state))));
  const stock = Math.max(...state.candidates.map((c) => autoRestockSuggestion({ ...state, staff: [{ ...c, role: 'barista' }] }).totalCost));
  return wage + stock;
}

export interface HireTip {
  /**
   * A run starts, new or loaded: the tip may show in it unless this browser
   * has seen it. With the lessons already `learned` before the doors open, the
   * player knows the work from an earlier run: no tip in this one.
   */
  start(state: GameState, learned: boolean): void;
  /** Per frame. `learned`: the first four lessons are done; `busy`: a screen or a panel is up, so the tip waits (a skip needs staff, so it never meets the tip). */
  update(state: GameState | null, learned: boolean, busy: boolean): void;
}

export function createHireTip(storage: StorageLike, toasts: Toasts, onSee: () => void): HireTip {
  /** 'open' from the moment the tip shows until it no longer applies. */
  let phase: 'waiting' | 'open' | 'spent' = 'spent';
  /** Game minute the cash was last checked: the restock sum is not worked out every frame. */
  let checkedAt = -1;

  function seen(): boolean {
    try {
      return storage.getItem(HIRE_TIP_KEY) !== null;
    } catch {
      return true;
    }
  }

  /** Remembers the tip; false when the browser cannot, as a reload would then show it again. */
  function remember(): boolean {
    try {
      storage.setItem(HIRE_TIP_KEY, '1');
      return true;
    } catch {
      return false;
    }
  }

  return {
    start(state, learned) {
      phase = seen() || (learned && state.phase === 'preparation') ? 'spent' : 'waiting';
      checkedAt = -1;
    },
    update(state, learned, busy) {
      if (!state || phase === 'spent') return;
      if (phase === 'open') {
        if (hireTipApplies(state)) return;
        // Also drops it from the toasts that wait for their turn.
        toasts.dismiss(HIRE_TIP_TOAST);
        phase = 'spent';
        return;
      }
      if (!learned || busy || !hireTipApplies(state)) return;
      const minute = Math.floor(state.minute);
      if (minute === checkedAt) return;
      checkedAt = minute;
      if (state.money < hireTipCost(state)) return;
      // Another tab of this browser may have shown it since the run started.
      if (seen() || !remember()) {
        phase = 'spent';
        return;
      }
      phase = 'open';
      toasts.show({
        key: HIRE_TIP_TOAST,
        level: 'info',
        icon: ROLE_ICONS.barista,
        title: t('hud.hireTip.title'),
        action: { label: t('hud.hireTip.action'), name: 'hire-tip', run: onSee },
        visibleMs: HIRE_TOAST_MS,
      });
    },
  };
}
