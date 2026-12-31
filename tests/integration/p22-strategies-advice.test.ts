import { describe, expect, it } from 'vitest';
import { WEEK_LENGTH } from '../../src/sim/data/week';
import { dispatch } from '../../src/sim/index';
import { createNewGame } from '../../src/sim/state';
import type { Difficulty, GameState } from '../../src/sim/types';
import { playDay } from './helpers';
import { DIFFICULTIES, SEEDS, STRATEGIES, buyTools, k, type Strategy } from './p22-week';

describe('P22 the advice of the game still pays', { timeout: 300_000 }, () => {
  /** Plays a Normal or other week with one extra step each morning, after hiring one barista and buying level 1 tools. */
  function weekWith(d: Difficulty, seed: number, morning: (state: GameState, weekDay: number) => void, tools: Strategy['tools'] = 'level1'): { profit: number; score: number } {
    const state = createNewGame('Quán P22', d, seed);
    let total = 0;
    for (let weekDay = 1; weekDay <= WEEK_LENGTH; weekDay++) {
      if (weekDay > 1) expect(dispatch(state, { type: 'next_day' })).toBe(true);
      morning(state, weekDay);
      dispatch(state, { type: 'apply_restock' });
      if (tools !== 'none') buyTools(state, { ...STRATEGIES.c_tools!, tools }, [], weekDay, () => {});
      playDay(state);
      const t = state.today;
      total += t.revenue - t.ingredientCost - t.wages - (t.rent ?? 0) - t.upgradeCost - t.marketingCost;
    }
    return { profit: total, score: state.week!.result!.score };
  }
  const hire = (state: GameState, role: 'barista' | 'server' | 'cleaner') => {
    const pick = [...state.candidates].sort((a, b) => a.wagePerDay - b.wagePerDay || a.id - b.id)[0]!;
    expect(dispatch(state, { type: 'hire_staff', candidateId: pick.id, role })).toBe(true);
  };
  const avg = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

  type Campaign = 'social_media' | 'influencer';
  const profits = new Map<string, number>();
  /** The week's profit hiring `team` one a day from day 1, with one campaign on day 4 or none; each week is played once. */
  function teamProfit(d: Difficulty, seed: number, team: readonly ('barista' | 'server')[], campaignId: Campaign | null): number {
    const key = `${d}/${seed}/${team.join()}/${campaignId}`;
    let profit = profits.get(key);
    if (profit === undefined) {
      ({ profit } = weekWith(d, seed, (state, weekDay) => {
        if (team[weekDay - 1]) hire(state, team[weekDay - 1]!);
        if (campaignId && weekDay === 4) expect(dispatch(state, { type: 'start_campaign', campaignId })).toBe(true);
      }));
      profits.set(key, profit);
    }
    return profit;
  }
  /** Change of the week's profit from one campaign on day 4, per seed. */
  const campaignGains = (d: Difficulty, campaignId: Campaign, team: readonly ('barista' | 'server')[]) =>
    SEEDS.map((seed) => teamProfit(d, seed, team, campaignId) - teamProfit(d, seed, team, null));
  const campaignGain = (d: Difficulty, campaignId: Campaign, team: readonly ('barista' | 'server')[]) => avg(campaignGains(d, campaignId, team));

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
      const alone = SEEDS.map((seed) => weekWith(d, seed, () => {}, 'none').score);
      const team = SEEDS.map((seed) => weekWith(d, seed, (state, weekDay) => void (ORDER[weekDay - 1] && hire(state, ORDER[weekDay - 1]!)), 'none').score);
      console.log(`${d}: mean score hiring nobody ${avg(alone).toFixed(1)}, four in the suggested order ${avg(team).toFixed(1)}`);
      expect(avg(team), d).toBeGreaterThan(avg(alone));
    }
  });
});
