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
    name: 'Dễ',
    startMoney: 3000000,
    customerMult: 1.2,
    patienceMult: 1.3,
    priceMult: 0.9,
    startRating: 3.5,
    xpMult: 1.25,
  },
  normal: {
    id: 'normal',
    name: 'Thường',
    startMoney: 2000000,
    customerMult: 1,
    patienceMult: 1,
    priceMult: 1,
    startRating: 3,
    xpMult: 1,
  },
  hard: {
    id: 'hard',
    name: 'Khó',
    startMoney: 1200000,
    customerMult: 0.8,
    patienceMult: 0.75,
    priceMult: 1.15,
    startRating: 2.5,
    xpMult: 0.8,
  },
};
