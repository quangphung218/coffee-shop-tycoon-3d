import { isAtStall, staffOnFloor } from './dayEvents';
import { growthSpeedMult } from './staffGrowth';
import type { GameState, Staff } from './types';

/**
 * Work speed of the baristas in the shop, fastest first: they share the
 * machines, so the second works at half speed and every further one at a
 * quarter. Without it a full team of baristas served every guest that stacked
 * campaigns brought and beat careful play in week 1
 * (tests/integration/p22-strategies.test.ts).
 */
export const BARISTA_CREW_SPEED: readonly number[] = [1, 0.5, 0.25];

/** Speed multiplier of the `rank`-th fastest barista in the shop (0 is the fastest). */
export function baristaCrewSpeed(rank: number): number {
  return BARISTA_CREW_SPEED[Math.min(rank, BARISTA_CREW_SPEED.length - 1)]!;
}

/**
 * Crew multiplier of this member: 1 for every role but barista, and for a
 * barista away at the festival stall, who shares no machine. The fastest
 * barista in the shop always works at full speed, so hiring one more never
 * slows the best one down; ties go to whoever was hired first (lower id).
 */
export function crewSpeedMult(state: GameState, member: Staff): number {
  if (member.role !== 'barista' || isAtStall(state, member)) return 1;
  const pace = (m: Staff) => m.speed * growthSpeedMult(state, m, 'brew');
  const own = pace(member);
  let rank = 0;
  for (const m of staffOnFloor(state)) {
    if (m.role !== 'barista' || m.id === member.id) continue;
    const other = pace(m);
    if (other > own || (other === own && m.id < member.id)) rank++;
  }
  return baristaCrewSpeed(rank);
}
