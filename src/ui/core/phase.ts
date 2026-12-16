/** Day phase names, kept free of sim values so Settings can load without the HUD. */
import type { MessageKey } from '../../i18n/vi';
import type { Phase } from '../../sim/types';
import { t } from './i18n';

const PHASE_KEYS: Record<Phase, MessageKey> = {
  preparation: 'screens.phase.preparation',
  opening: 'screens.phase.opening',
  peak: 'screens.phase.peak',
  closing: 'screens.phase.closing',
  report: 'screens.phase.report',
};

/** One step of the phase strip; `label` is read in the current locale. */
function step(phase: Phase): { phase: Phase; readonly label: string } {
  return {
    phase,
    get label() {
      return t(PHASE_KEYS[phase]);
    },
  };
}

/** The four phases of a day, in order, as the HUD phase strip shows them. */
export const PHASE_STEPS: readonly { phase: Phase; readonly label: string }[] = [step('preparation'), step('opening'), step('peak'), step('closing')];

export function phaseLabel(phase: Phase): string {
  const key = PHASE_KEYS[phase] as MessageKey | undefined;
  return key ? t(key) : phase;
}

/**
 * Peak starts and closing time in game minutes, as PEAK_WINDOWS and CLOSING_MINUTE
 * in sim/clock.ts. Copied: Settings is on the main chunk, which must not load
 * src/sim (tests/scripts/startup-graph.test.ts); tests/ui/phase-next.test.ts
 * keeps the copy equal.
 */
export const OPEN_PEAK_STARTS: readonly number[] = [11 * 60, 17 * 60];
export const OPEN_CLOSING_MINUTE = 20 * 60;

/**
 * While open outside a peak, the next named mark (UX-606): "cao điểm lúc 17:00"
 * before a peak, "đóng cửa lúc 20:00" after the last one; null in other phases.
 * "Mở cửa · tới 11:00" read as the shop closing at 11:00.
 */
export function openingNext(phase: Phase, minute: number): string | null {
  if (phase !== 'opening') return null;
  const peak = OPEN_PEAK_STARTS.find((start) => start > minute);
  if (peak !== undefined) return t('screens.phase.rushAt', { at: peak });
  return minute < OPEN_CLOSING_MINUTE ? t('screens.phase.closesAt', { at: OPEN_CLOSING_MINUTE }) : null;
}

/** The phase with its next mark when open ("Mở cửa · cao điểm lúc 11:00"), else the phase name alone. */
export function phaseLabelAt(phase: Phase, minute: number): string {
  const next = openingNext(phase, minute);
  return next ? t('screens.phase.withNext', { phase: phaseLabel(phase), next }) : phaseLabel(phase);
}
