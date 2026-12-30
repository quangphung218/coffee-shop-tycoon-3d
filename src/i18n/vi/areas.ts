import { viSim } from './sim';
import { viScreens } from './screens';
import { viHud } from './hud';
import { viPanels } from './panels';
import { viReport } from './report';
import { viData } from './data';
import { viSimNames } from './simNames';
import { viRegulars } from './regulars';
import { viLoadGame } from './loadGame';
import { viStreet } from './street';

/** Each area's keys, for the duplicate check. Tests only: it brings every area in. */
export const VI_AREAS = { sim: viSim, screens: viScreens, hud: viHud, panels: viPanels, report: viReport, data: viData, simNames: viSimNames, regulars: viRegulars, loadGame: viLoadGame, street: viStreet } as const;
