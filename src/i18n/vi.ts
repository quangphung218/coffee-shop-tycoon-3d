import { viSim } from './vi/sim';
import { viScreens } from './vi/screens';
import { viHud } from './vi/hud';
import { viPanels } from './vi/panels';
import { viReport } from './vi/report';
import { viData } from './vi/data';
import { viSimNames } from './vi/simNames';
import type { viRegulars } from './vi/regulars';
import { viLoadGame } from './vi/loadGame';
import type { viStreet } from './vi/street';

/**
 * The Vietnamese string catalogue (#134), the source of truth for the keys.
 * One file per area under ./vi/ so screens can move their strings in parallel;
 * tests/i18n/catalogue-areas.test.ts checks no key is in two areas.
 * Placeholder syntax: see ./vi/sim.ts and ./format.ts.
 */
const strings = {
  ...viSim,
  ...viScreens,
  ...viHud,
  ...viPanels,
  ...viReport,
  ...viData,
  ...viSimNames,
  ...viLoadGame,
} as const;

/** With the `regulars.*` and `street.*` keys, which are in it once viRegulars.ts and viStreet.ts have run: they are not the menu's to load. */
export const vi = strings as typeof strings & typeof viRegulars & typeof viStreet;

export type MessageKey = keyof typeof vi;
