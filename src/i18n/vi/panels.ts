import { viPanelsShop } from './panels/shop';
import { viPanelsTasks } from './panels/tasks';

/**
 * Vietnamese strings of the panels area (#134), one file per group of panels
 * so they can move in parallel; tests/i18n/panels-area.test.ts checks no key
 * is in both.
 */
export const viPanels = {
  ...viPanelsTasks,
  ...viPanelsShop,
} as const;

export const VI_PANEL_GROUPS = { tasks: viPanelsTasks, shop: viPanelsShop } as const;
