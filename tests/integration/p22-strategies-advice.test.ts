// @long-game
import { describe, expect, it } from 'vitest';
import type { Difficulty, StaffRole } from '../../src/sim/types';
import { teamWeek, type Campaign } from './p22-advice';
import { DIFFICULTIES, SEEDS, k } from './p22-week';

describe('P22 the advice of the game still pays', { timeout: 300_000 }, () => {
  const avg = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

  const profits = new Map<string, number>();
  /** The week's profit of a team with level 1 tools, with one campaign on day 4 or none; each week is played once. */
  function teamProfit(d: Difficulty, seed: number, team: readonly StaffRole[], campaignId: Campaign | null): number {
    const key = `${d}/${seed}/${team.join()}/${campaignId}`;
    let profit = profits.get(key);
    if (profit === undefined) profits.set(key, (profit = teamWeek(d, seed, team, campaignId, 'level1').profit));
    return profit;
  }
  /** Change of the week's profit from one campaign on day 4, per seed. */
  const campaignGains = (d: Difficulty, campaignId: Campaign, team: readonly StaffRole[]) =>
    SEEDS.map((seed) => teamProfit(d, seed, team, campaignId) - teamProfit(d, seed, team, null));
  const campaignGain = (d: Difficulty, campaignId: Campaign, team: readonly StaffRole[]) => avg(campaignGains(d, campaignId, team));

  it('one campaign alone earns back more than it costs: social media from day 4', () => {
    for (const d of DIFFICULTIES) {
      const gains = campaignGains(d, 'social_media', ['barista']);
      console.log(`${d}: social media on day 4 changes the week's profit by ${gains.map(k).join(' / ')}`);
      expect(avg(gains), d).toBeGreaterThan(0);
    }
  });

  // At 1.500.000đ it lost 2.12 million on Hard with one barista: three seeds could not pay for the next restock.
  it('the influencer pays on every difficulty; social media wins for a lone barista, the influencer for a crew on Easy and Normal', () => {
    const crew = ['barista', 'server', 'barista'] as const;
    for (const d of DIFFICULTIES) {
      const alone = { social: campaignGain(d, 'social_media', ['barista']), influencer: campaignGain(d, 'influencer', ['barista']) };
      const full = { social: campaignGain(d, 'social_media', crew), influencer: campaignGain(d, 'influencer', crew) };
      console.log(`${d}: from day 4, lone barista social ${k(alone.social)} / influencer ${k(alone.influencer)}; crew social ${k(full.social)} / influencer ${k(full.influencer)}`);
      expect(alone.influencer, d).toBeGreaterThan(0);
      expect(full.influencer, d).toBeGreaterThan(0);
      expect(alone.social, d).toBeGreaterThan(alone.influencer);
      if (d !== 'hard') expect(full.influencer, d).toBeGreaterThan(full.social);
    }
  });

  it('hiring one a day in the order the game suggests, a second barista last, scores above hiring nobody', () => {
    const ORDER = ['barista', 'server', 'cleaner', 'barista'] as const;
    for (const d of DIFFICULTIES) {
      const alone = SEEDS.map((seed) => teamWeek(d, seed, [], null, 'none').score);
      const team = SEEDS.map((seed) => teamWeek(d, seed, ORDER, null, 'none').score);
      console.log(`${d}: mean score hiring nobody ${avg(alone).toFixed(1)}, four in the suggested order ${avg(team).toFixed(1)}`);
      expect(avg(team), d).toBeGreaterThan(avg(alone));
    }
  });
});
