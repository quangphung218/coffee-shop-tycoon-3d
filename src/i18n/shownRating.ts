/**
 * The star rating as the player sees it: one decimal. Judge a goal on this,
 * never on the raw value, so a line cannot say "3,6 / 3,6 sao" and missed
 * (#234, #245). No imports: formatRating is on the main chunk, which must not
 * reach src/sim (startup-graph.test.ts); the sim takes it from src/sim/rating.ts.
 */
export function shownRating(rating: number): number {
  return Math.round(rating * 10) / 10;
}
