import type { MarketingDef, MarketingId } from '../types';

/**
 * customerMult: only the strongest running campaign counts
 * (campaignMultiplier in src/sim/marketing.ts), so a pricier campaign has to
 * beat a cheaper one by itself, not on top of it.
 */
export const MARKETING: readonly MarketingDef[] = [
  {
    id: 'flyers',
    icon: '📄',
    cost: 150000,
    days: 1,
    customerMult: 1.2,
  },
  {
    id: 'happy_hour',
    icon: '⏰',
    cost: 300000,
    days: 2,
    customerMult: 1.25,
  },
  {
    id: 'social_media',
    icon: '📱',
    cost: 600000,
    days: 3,
    customerMult: 1.3,
  },
  {
    id: 'influencer',
    icon: '🌟',
    cost: 1200000,
    days: 3,
    customerMult: 1.4,
  },
];

const BY_ID = new Map<MarketingId, MarketingDef>(MARKETING.map((m) => [m.id, m]));

export function getCampaign(id: MarketingId): MarketingDef {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`Unknown campaign: ${id}`);
  return def;
}
