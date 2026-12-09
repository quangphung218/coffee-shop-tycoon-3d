import type { viPanels } from '../vi/panels';
import { enPanelsShop } from './panels/shop';
import { enPanelsTasks } from './panels/tasks';

/** English strings of the panels area (#134): the same keys as viPanels. */
export const enPanels: Record<keyof typeof viPanels, string> = {
  ...enPanelsTasks,
  ...enPanelsShop,
};
