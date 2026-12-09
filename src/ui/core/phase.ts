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
