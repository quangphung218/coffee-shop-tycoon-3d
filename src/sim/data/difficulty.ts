import type { Difficulty, DifficultyDef } from '../types';

/**
 * "Khách kiên nhẫn hơn" (#137): customers who come in while the assist is on
 * wait this many times longer. Unlike the difficulty it can change mid-run and
 * leaves the stars a wait earns as they were (reviews.ts experienceOf).
 */
export const ASSIST_PATIENCE_MULT = 1.5;

export const DIFFICULTIES: Readonly<Record<Difficulty, DifficultyDef>> = {
  easy: {
    id: 'easy',
    startMoney: 3000000,
    customerMult: 1.2,
    patienceMult: 1.3,
    priceMult: 0.9,
    startRating: 3.5,
    xpMult: 1.25,
    // One slow barista (speed 0.8) held a whole game below 3 cups. From 0.9 up, bots that must stay near 2 cups get 3 too often (docs/reports/steady-30.md).
    minCandidateSpeed: 0.85,
  },
  normal: {
    id: 'normal',
    startMoney: 2000000,
    customerMult: 1,
    patienceMult: 1,
    priceMult: 1,
    startRating: 3,
    xpMult: 1,
  },
  hard: {
    id: 'hard',
    startMoney: 1200000,
    customerMult: 0.8,
    patienceMult: 0.75,
    priceMult: 1.15,
    startRating: 2.5,
    xpMult: 0.8,
  },
};
