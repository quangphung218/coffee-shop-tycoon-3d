import type { GameEvent, Phase } from '../sim/types';

/**
 * Which sounds the events of a frame ask for, and how often and how loud each
 * may come. Pure: no Web Audio here, so the limits are tested without it.
 */

export type SoundName = 'doorbell' | 'steam' | 'cup' | 'coin' | 'good' | 'angry' | 'notify' | 'open' | 'close' | 'gift' | 'levelup' | 'upgrade' | 'week';

/** The shop in one frame, as its sounds and its music follow it. */
export interface ShopNow {
  /** Guests inside, queue included. */
  guests: number;
  /** "Tua đến lúc đóng cửa" ran this frame (#132). */
  skipping: boolean;
  phase: Phase;
  /** Minutes from midnight. */
  minute: number;
  rain: boolean;
  paused: boolean;
}

/** Shortest real time between two of the same sound, s: game speed does not change it. */
const MIN_GAP_S: Record<SoundName, number> = {
  doorbell: 1.4,
  steam: 3.2,
  cup: 1.3,
  coin: 1.3,
  good: 9,
  angry: 2.5,
  notify: 3,
  open: 2,
  close: 2,
  gift: 2,
  levelup: 2,
  upgrade: 0.25,
  week: 2,
};
/** Sounds that come with every guest: in a full shop the gap is this many times longer. */
const CROWDED: Partial<Record<SoundName, number>> = { doorbell: 2.2, steam: 1.6, cup: 2, coin: 1.7 };
/** Guests inside from which the shop is full. */
const FULL_SHOP = 16;
/** How much softer the sounds of CROWDED are in a full shop. */
const FULL_SOFTER = 0.3;

/** How full the shop is, 0 to 1. */
export const crowd = (guests: number): number => Math.min(1, guests / FULL_SHOP);

export function minGap(name: SoundName, guests: number): number {
  return MIN_GAP_S[name] * (1 + ((CROWDED[name] ?? 1) - 1) * crowd(guests));
}

/** 1, or less for the sounds that come with every guest. */
export function loudness(name: SoundName, guests: number): number {
  return CROWDED[name] ? 1 - FULL_SOFTER * crowd(guests) : 1;
}

export function soundForEvent(event: GameEvent): SoundName | null {
  switch (event.type) {
    case 'level_up':
      return 'levelup';
    case 'spend':
      return event.kind === 'upgrade' ? 'upgrade' : null;
    case 'doorbell':
      return 'doorbell';
    case 'brew':
      return 'steam';
    case 'served':
      return 'cup';
    case 'cash':
      return 'coin';
    case 'review':
      return event.review.stars >= 5 ? 'good' : null;
    case 'angry':
      return 'angry';
    case 'notify':
      // Sent by openShop alone. The phase 'opening' also comes back after each rush.
      if (event.key === 'shop.opened') return 'open';
      return event.level === 'info' ? null : 'notify';
    case 'low_stock':
      return 'notify';
    case 'named_guest_gift':
    case 'regular_milestone':
      return 'gift';
    case 'dayEnded':
      return 'close';
    default:
      return null;
  }
}

/**
 * Sounds for one frame of events, each once. The close sound stands for the
 * notices that come with the end of a day, and a level-up for both. A skip is
 * a day in a few seconds: only its end is heard, the level-up and then always
 * the close sound.
 */
export function soundsForEvents(events: readonly GameEvent[], skipping = false): SoundName[] {
  const names = [...new Set(events.map(soundForEvent).filter((n): n is SoundName => n !== null))];
  if (skipping) return (['levelup', 'close'] as const).filter((n) => names.includes(n));
  const levelUp = names.includes('levelup');
  const quiet = levelUp || names.includes('close');
  return names.filter((n) => !(quiet && n === 'notify') && !(levelUp && n === 'close'));
}
