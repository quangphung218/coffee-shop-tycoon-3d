import { vi } from './vi';
import { viRegulars } from './vi/regulars';

/**
 * Puts the regulars' texts in the Vietnamese catalogue: 7 KB of stories the
 * Main Menu has no use for, so they come with the game chunk (#277). Whatever
 * reads a `regulars.*` key imports this file (src/ui/core/regularNames.ts).
 */
Object.assign(vi, viRegulars);
