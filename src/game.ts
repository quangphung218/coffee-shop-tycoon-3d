/**
 * Entry of the game chunk: what the player needs in the shop but not to see it
 * (HUD, panels, report, screens, audio), on top of shopScene.ts. main.ts runs
 * it once the 3D scene shows, or at the first press on Ván mới or Tải game.
 */
export * from './shopScene';
export { createAudio } from './audio';
export { registerPrepPanels } from './ui/panels';
export { registerReviewsPanel } from './ui/report';
export { mountGame } from './ui/screens/game';
