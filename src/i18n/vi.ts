import { viSim } from './vi/sim';
import { viScreens } from './vi/screens';
import { viHud } from './vi/hud';
import { viPanels } from './vi/panels';
import { viReport } from './vi/report';
import { viData } from './vi/data';
import { viSimNames } from './vi/simNames';
import { viRegulars } from './vi/regulars';
import { viLoadGame } from './vi/loadGame';
import { viStreet } from './vi/street';

/**
 * The Vietnamese string catalogue (#134), the source of truth for the keys.
 * One file per area under ./vi/ so screens can move their strings in parallel;
 * tests/i18n/catalogue-areas.test.ts checks no key is in two areas.
 * ./vi/street.ts is not spread in here: the game chunk adds it
 * (src/ui/core/streetText.ts), so the menu does not download it.
 * Placeholder syntax: see ./vi/sim.ts and ./format.ts.
 */
export const vi = {
  ...viSim,
  ...viScreens,
  ...viHud,
  ...viPanels,
  ...viReport,
  ...viData,
  ...viSimNames,
  ...viRegulars,
  ...viLoadGame,
} as const;

/** Every Vietnamese string: the menu's and the ones the game chunk adds. */
export type ViStrings = typeof vi & typeof viStreet;

export type MessageKey = keyof ViStrings;

/** Each area's keys, for the duplicate check. */
export const VI_AREAS = { sim: viSim, screens: viScreens, hud: viHud, panels: viPanels, report: viReport, data: viData, simNames: viSimNames, regulars: viRegulars, loadGame: viLoadGame, street: viStreet } as const;
