import { getCampaign } from './data/marketing';
import { staffOnFloor } from './dayEvents';
import { payMarketing } from './economy';
import { growthSpeedMult } from './staffGrowth';
import { viName } from './messageNames';
import { messageText, msg, notify, type Message } from './notify';
import type { GameState, MarketingId } from './types';

/** Extra arrivals each marketer brings in at speed 1 (0.12 = +12%). */
export const MARKETER_BONUS = 0.12;

export type CampaignResult = { ok: true; cost: number } | { ok: false; reason: string };

function refuse(state: GameState, reason: Message): CampaignResult {
  notify(state, 'error', reason);
  return { ok: false, reason: messageText(reason) };
}

export function isCampaignActive(state: GameState, id: MarketingId): boolean {
  return state.campaigns.some((c) => c.id === id && c.daysLeft > 0);
}

/**
 * Starts a campaign during preparation: pays for it now and boosts arrivals
 * from today for `days` days. Refused outside preparation, while the same
 * campaign is still running, or when the money does not cover it.
 */
export function runCampaign(state: GameState, id: MarketingId): CampaignResult {
  const def = getCampaign(id);
  if (state.phase !== 'preparation') return refuse(state, msg('campaign.prepOnly'));
  if (isCampaignActive(state, id)) return refuse(state, msg('campaign.running', { campaign: id }));
  if (!payMarketing(state, def.cost)) return refuse(state, msg('campaign.noMoney', { campaign: id }));
  state.campaigns.push({ id, daysLeft: def.days });
  state.events.push({ type: 'spend', kind: 'campaign', label: viName('campaign', id), amount: def.cost, moneyLeft: state.money, id });
  return { ok: true, cost: def.cost };
}

/** Called when a new day starts: yesterday counts as one campaign day; finished campaigns are dropped. */
export function advanceCampaigns(state: GameState): void {
  for (const c of state.campaigns) c.daysLeft -= 1;
  state.campaigns = state.campaigns.filter((c) => c.daysLeft > 0);
}

/**
 * Arrival multiplier of the running campaigns: the strongest one only, they do
 * not add up. `extra` counts one more campaign as running, to show what buying
 * it would change.
 */
export function campaignMultiplier(state: GameState, extra?: MarketingId): number {
  const running = state.campaigns.filter((c) => c.daysLeft > 0).map((c) => c.id);
  return Math.max(1, ...(extra ? [...running, extra] : running).map((id) => getCampaign(id).customerMult));
}

/** Arrival multiplier from the strongest running campaign and staff on the marketer role. */
export function customerMultiplier(state: GameState): number {
  // A marketer at the festival stall (#133) is not promoting the shop today.
  const marketers = staffOnFloor(state)
    .filter((s) => s.role === 'marketer')
    .reduce((sum, s) => sum + MARKETER_BONUS * s.speed * growthSpeedMult(state, s, 'promote'), 0);
  return campaignMultiplier(state) * (1 + marketers);
}
