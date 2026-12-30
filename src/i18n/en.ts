import type { MessageKey } from './vi';
import { enSim } from './en/sim';
import { enScreens } from './en/screens';
import { enHud } from './en/hud';
import { enPanels } from './en/panels';
import { enReport } from './en/report';
import { enData } from './en/data';
import { enSimNames } from './en/simNames';
import { enRegulars } from './en/regulars';
import { enLoadGame } from './en/loadGame';
import { enStreet } from './en/street';

/** The English catalogue (#134): every key of `vi`, no more (a type error otherwise). */
export const en: Record<MessageKey, string> = {
  ...enSim,
  ...enScreens,
  ...enHud,
  ...enPanels,
  ...enReport,
  ...enData,
  ...enSimNames,
  ...enRegulars,
  ...enLoadGame,
  ...enStreet,
};
