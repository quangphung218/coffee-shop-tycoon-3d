import type { MarketingDef, MarketingId } from '../types';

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
    customerMult: 1.3,
  },
  {
    id: 'social_media',
    icon: '📱',
    cost: 600000,
    days: 3,
    customerMult: 1.4,
  },
  {
    id: 'influencer',
    icon: '🌟',
    cost: 1500000,
    days: 3,
    customerMult: 1.8,
  },
];

const BY_ID = new Map<MarketingId, MarketingDef>(MARKETING.map((m) => [m.id, m]));

export function getCampaign(id: MarketingId): MarketingDef {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`Unknown campaign: ${id}`);
  return def;
}
