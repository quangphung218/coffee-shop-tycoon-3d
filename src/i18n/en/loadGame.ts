import type { viLoadGame } from '../vi/loadGame';

/** English strings of Tải game added after the screens area: the same keys as viLoadGame. */
export const enLoadGame: Record<keyof typeof viLoadGame, string> = {
  'loadGame.link.title': 'Game sent from another device',
  'loadGame.link.waiting': 'Game link received',
  'loadGame.link.waitingText': 'Go to the main screen to pick a save slot.',
};
