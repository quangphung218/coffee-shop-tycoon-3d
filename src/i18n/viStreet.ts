import { vi } from './vi';
import { viStreet } from './vi/street';

/**
 * Puts the street stories' texts (#268) in the Vietnamese catalogue: they come
 * with the game chunk, as viRegulars.ts. Whatever reads a `street.*` key
 * imports this file (src/ui/core/streetText.ts).
 */
Object.assign(vi, viStreet);
