import { nextChallengeStyle } from '../../sim/challenges';
import { styleById } from '../../sim/data/styles';
import { milestoneVisits, milestonesReached } from '../../sim/data/regularMilestones';
import { regularById } from '../../sim/data/regulars';
import { ACHIEVEMENTS } from '../../sim/data/retention';
import { UNIFORMS } from '../../sim/data/uniforms';
import { autoRestockSuggestion, stockOutlook } from '../../sim/inventory';
import { weekDay, weekIndex } from '../../sim/progression';
import { VIP_TICKETS } from '../../sim/specialOrders';
import type { GameEvent, GameState, SpendKind, Unlocks } from '../../sim/types';
import { t } from '../core/i18n';
import { personName } from '../core/personName';
import { regularName } from '../core/regularNames';
import { achievementName, challengeText, ingredientName, ingredientUnit, itemName, levelName, localMessage, spendLabel, styleName, uniformName, upgradeName } from '../core/names';
import { INGREDIENT_ICONS, LEVEL_ICON, MENU_ICONS } from '../core/iconMap';
import type { IconId } from '../core/icons';
import type { ToastInput } from '../core/toast';
import type { MessageKey } from '../../i18n/vi';

/** Verb and icon of a spend toast; the icons are the dock tabs of each kind. */
const SPEND_TOASTS: Readonly<Record<SpendKind, { title: MessageKey; icon: IconId }>> = {
  restock: { title: 'hud.toast.spendRestock', icon: 'i-inventory' },
  upgrade: { title: 'hud.toast.spendUpgrade', icon: 'i-upgrades' },
  campaign: { title: 'hud.toast.spendCampaign', icon: 'i-marketing' },
};

/** "2 món, 1 nâng cấp, 1 dụng cụ" — the non-empty unlock counts of a level-up. */
function unlockSummary(u: Unlocks): string {
  const parts: string[] = [];
  if (u.menu.length) parts.push(t('hud.toast.unlockMenu', { n: u.menu.length }));
  if (u.upgrades.length) parts.push(t('hud.toast.unlockUpgrades', { n: u.upgrades.length }));
  if (u.tools.length) parts.push(t('hud.toast.unlockTools', { n: u.tools.length }));
  return parts.join(', ');
}

/** "Cappuccino, Máy xay hạt" — names of what a calendar day opens: menu items, then upgrades and tools. */
export function unlockNames(u: Unlocks): string {
  return [...u.menu.map((id) => itemName(id)), ...[...u.upgrades, ...u.tools].map((id) => upgradeName(id))].join(', ');
}

/** Second toast of a level-up that opens a uniform ("Mở khoá đồng phục Áo latte, mũ nồi"), or null. */
export function uniformUnlockToast(event: GameEvent): ToastInput | null {
  if (event.type !== 'level_up') return null;
  const opened = UNIFORMS.filter((u) => u.unlockLevel === event.level);
  if (opened.length === 0) return null;
  return {
    level: 'success',
    icon: 'i-sparkle',
    title: t('hud.toast.uniform', { names: opened.map((u) => uniformName(u.id)).join(', ') }),
    text: t('hud.toast.uniformText'),
    key: 'uniform_unlocked',
  };
}

/**
 * #239: "Đã tuyển Minh · khách sẽ đông hơn" for the first hire of day 1 while
 * guests still come and the stock does not cover the larger crew; null for any other event.
 * The shell adds the button that opens the stock step.
 */
export function hiredStockToast(event: GameEvent, state: GameState): ToastInput | null {
  if (event.type !== 'notify' || event.key !== 'staff.hired' || typeof event.params?.person !== 'string') return null;
  if (state.day !== 1 || state.staff.length !== 1 || !moreStockHelps(state)) return null;
  return { level: event.level, title: t('hud.toast.hiredStock', { person: personName(event.params.person) }), key: HIRED_STOCK_TOAST, replace: true };
}

/** Key of the toast above: the shell closes it once moreStockHelps is false. */
export const HIRED_STOCK_TOAST = 'hired-stock';

/** Guests still come today and Nhập gợi ý has something to buy. */
export function moreStockHelps(state: GameState): boolean {
  return (state.phase === 'opening' || state.phase === 'peak') && autoRestockSuggestion(state).items.length > 0;
}

/** Real-time gap between two regular toasts; arrivals inside it get none (the Việc card lists them). */
export const REGULAR_TOAST_GAP_MS = 20_000;

let lastRegularToastAt: number | null = null;

/** Regular milestones toasted on `day`, and their Tem, for the merged toast. */
let milestonesToday = { day: 0, count: 0, tickets: 0 };

/** Forgets the last regular toast and the day's milestones, so the next arrival toasts again; called by the shell's `startGame` (Ván mới, Chơi lại, loading a save) and by tests. */
export function resetRegularToasts(): void {
  lastRegularToastAt = null;
  milestonesToday = { day: 0, count: 0, tickets: 0 };
}

/** "3 khách quen lên mốc · +4 Tem": the merged toast from the day's second milestone on. */
export function mergedMilestoneTitle(count: number, tickets: number): string {
  return t('hud.toast.milestonesMerged', { count, tickets });
}

/**
 * The day's first milestone names the regular; from the second one the same
 * toast reads mergedMilestoneTitle with the day's count and Tem, in place.
 */
function milestoneToast(event: Extract<GameEvent, { type: 'regular_milestone' }>, state: GameState): ToastInput | null {
  if (!regularById(event.regularId)) return null;
  const name = regularName(event.regularId);
  if (milestonesToday.day !== state.day) milestonesToday = { day: state.day, count: 0, tickets: 0 };
  milestonesToday.count += 1;
  milestonesToday.tickets += event.tickets;
  if (milestonesToday.count > 1) {
    return { level: 'success', icon: 'i-face-happy', title: mergedMilestoneTitle(milestonesToday.count, milestonesToday.tickets), text: t('hud.toast.milestonesSee'), key: 'regular_milestone', replace: true };
  }
  return {
    level: 'success',
    icon: 'i-face-happy',
    title: t('hud.toast.milestone', { name, milestone: event.milestone }),
    text: t('hud.toast.milestoneText', { visits: event.visits, tickets: event.tickets }),
    key: 'regular_milestone',
  };
}

/** Name of the shop style a challenge opens: the one it unlocked, or else the next one a completed challenge would. */
export function challengeStyleName(state: Pick<GameState, 'styles'>, unlock?: { id: string }): string | null {
  const id = unlock?.id ?? nextChallengeStyle(state);
  return id && styleById(id) ? styleName(id) : null;
}

/** Morning of a week with a side challenge: "Tuần 5 có thử thách: …", what to do and the style it opens; null otherwise. */
export function weekChallengeToast(state: GameState): ToastInput | null {
  const challenge = state.week?.challenge;
  if (!challenge || challenge.status !== 'active' || weekDay(state) !== 1) return null;
  const { name, description } = challengeText(challenge);
  const style = challengeStyleName(state);
  return {
    level: 'info',
    icon: 'i-sparkle',
    title: t('hud.toast.weekChallenge', { week: weekIndex(state), name }),
    text: style
      ? t('hud.toast.weekChallengeTextStyle', { description, tickets: challenge.reward.tickets, style })
      : t('hud.toast.weekChallengeText', { description, tickets: challenge.reward.tickets }),
    key: 'challenge',
  };
}

/** A later visit gets a toast only this close to the next milestone (UX-307). */
export const REGULAR_NEAR_MILESTONE = 2;

/** Visits left to, and number (1–4) of, the regular's next milestone after `visits`; null once all are reached. */
export function nextMilestone(regularId: string, visits: number, kept = 0): { left: number; milestone: number } | null {
  const reached = milestonesReached(regularId, visits, kept);
  const at = milestoneVisits(regularId)[reached];
  return at === undefined ? null : { left: at - visits, milestone: reached + 1 };
}

/**
 * "Khách quen mới: Cô Lan" on a first visit; a later visit only when the next
 * milestone is at most REGULAR_NEAR_MILESTONE visits away ("Anh Minh: còn 1 lần
 * tới mốc 3", UX-307). At most one per REGULAR_TOAST_GAP_MS of real time.
 */
function regularToast(event: Extract<GameEvent, { type: 'regular_arrived' }>, state: GameState, now: number): ToastInput | null {
  if (!regularById(event.regularId)) return null;
  const name = regularName(event.regularId);
  const first = event.visits <= 1;
  const next = first ? null : nextMilestone(event.regularId, event.visits, state.regulars?.[event.regularId]?.keptMilestones);
  if (!first && (!next || next.left <= 0 || next.left > REGULAR_NEAR_MILESTONE)) return null;
  if (lastRegularToastAt !== null && now >= lastRegularToastAt && now - lastRegularToastAt < REGULAR_TOAST_GAP_MS) return null;
  lastRegularToastAt = now;
  return {
    level: 'info',
    icon: 'i-face-happy',
    title: next ? t('hud.toast.regularNear', { name, left: next.left, milestone: next.milestone }) : t('hud.toast.regularNew', { name }),
    text: next ? t('hud.toast.regularVisit', { name, visits: event.visits }) : undefined,
    key: 'regular',
  };
}

/**
 * Toast for a sim event, or null for events that only make a sound or move
 * actors. `now` is real time in ms, used only to space out regular toasts.
 */
export function toastForEvent(event: GameEvent, state: GameState, now = performance.now()): ToastInput | null {
  switch (event.type) {
    case 'regular_arrived':
      return regularToast(event, state, now);
    case 'regular_milestone':
      return milestoneToast(event, state);
    case 'notify':
      // endOfDay's "Kết thúc ngày N" lands with the Daily Report, whose heading says "Hết ngày N" already;
      // as a toast it only sat over the report's week strip on a phone (UX-102).
      if (state.phase === 'report' && event.key === 'day.ended') return null;
      // No toast `key` from the message key: two refusals with one key and other
      // names ("Không đủ tiền mua Sữa", "… Cà phê") stay two toasts.
      return { level: event.level, title: localMessage(event) ?? event.text };
    case 'angry':
      return { level: 'error', icon: 'i-face-angry', title: t('hud.toast.angry'), text: t('hud.toast.angryText'), key: 'angry' };
    case 'level_up': {
      const unlocks = unlockSummary(event.unlocks);
      return {
        level: 'success',
        icon: LEVEL_ICON,
        title: t('hud.toast.levelUp', { level: event.level, name: levelName(event.level) }),
        text: unlocks ? t('hud.toast.levelUnlocks', { unlocks }) : t('hud.toast.levelGrow'),
        key: 'level_up',
      };
    }
    case 'week_unlocks': {
      const names = unlockNames(event.unlocks);
      return {
        level: 'success',
        icon: 'i-sparkle',
        title: t('hud.toast.weekUnlocks', { day: event.day }),
        text: names ? `${names}.` : t('hud.toast.weekUnlocksNone'),
        key: 'week_unlocks',
      };
    }
    case 'week_ended': {
      const index = weekIndex(state);
      return {
        level: 'success',
        icon: 'i-trophy',
        title: t('hud.toast.weekEnded', { week: index, score: event.result.score }),
        text: t('hud.toast.weekEndedText', { cups: event.result.cups, next: index + 1 }),
        key: 'week_ended',
      };
    }
    case 'low_stock': {
      // Same level as the Kho badge and the dock count.
      const { qty, level } = stockOutlook(state)[event.ingredientId];
      return {
        level: 'warning',
        icon: INGREDIENT_ICONS[event.ingredientId],
        title: t(level === 'out' ? 'hud.toast.stockOut' : 'hud.toast.stockLow', { name: ingredientName(event.ingredientId) }),
        text: t('hud.toast.stockText', { qty, unit: ingredientUnit(event.ingredientId) }),
        key: `low:${event.ingredientId}`,
      };
    }
    case 'spend': {
      const { title: titleKey, icon } = SPEND_TOASTS[event.kind];
      const title = t(titleKey);
      return {
        level: 'success',
        icon,
        title,
        key: `spend:${event.kind}`,
        merge: { verb: title, label: spendLabel(event), amount: event.amount, moneyLeft: event.moneyLeft },
      };
    }
    case 'gift_claimed':
      return {
        level: 'success',
        icon: 'i-sparkle',
        title: t('hud.toast.gift', { streak: event.streak }),
        text: t('hud.toast.moneyTickets', { money: event.money, tickets: event.tickets }),
        key: 'gift',
      };
    case 'achievement_unlocked': {
      const def = ACHIEVEMENTS[event.id];
      const tickets = def.tiers[event.tier - 1]?.tickets ?? 0;
      return {
        level: 'success',
        icon: 'i-trophy',
        title: t('hud.toast.achievement', { name: achievementName(event.id), tier: event.tier }),
        text: tickets > 0 ? t('hud.toast.tickets', { tickets }) : undefined,
        key: `achievement:${event.id}:${event.tier}`,
      };
    }
    case 'special_order': {
      const name = itemName(event.itemId);
      if (event.status === 'failed') {
        return { level: 'info', icon: MENU_ICONS[event.itemId], title: t('hud.toast.specialMissed', { name }), text: t('hud.toast.specialMissedText'), key: 'special_order' };
      }
      const order = state.specialOrder ?? state.lastReport?.specialOrder;
      return {
        level: 'success',
        icon: MENU_ICONS[event.itemId],
        title: t('hud.toast.specialDone', { name }),
        text: order?.itemId === event.itemId ? t('hud.toast.moneyTickets', { money: order.rewardMoney, tickets: order.rewardTickets }) : undefined,
        key: 'special_order',
      };
    }
    case 'challenge_completed': {
      // The style is already open by now, so only the event's own unlock names it.
      const style = event.challenge.reward.unlock ? challengeStyleName(state, event.challenge.reward.unlock) : null;
      return {
        level: 'success',
        icon: 'i-trophy',
        title: t('hud.toast.challengeDone', { name: challengeText(event.challenge).name }),
        text: style
          ? t('hud.toast.ticketsStyle', { tickets: event.challenge.reward.tickets, style })
          : t('hud.toast.tickets', { tickets: event.challenge.reward.tickets }),
        key: 'challenge',
      };
    }
    case 'vip_arrived':
      return { level: 'info', icon: 'i-star', title: t('hud.toast.vip'), text: t('hud.toast.vipText', { tickets: VIP_TICKETS }), key: 'vip' };
    case 'staff_promoted': {
      const member = state.staff.find((m) => m.id === event.staffId);
      return {
        level: 'success',
        icon: LEVEL_ICON,
        title: t('hud.toast.promoted', { name: (member ? personName(member.name) : t('hud.toast.staffFallback')), level: event.level }),
        key: `promoted:${event.staffId}`,
      };
    }
    // Tickets are already on the gift, achievement, order, VIP, challenge and regular milestone toasts of the same frame.
    case 'tickets_earned':
    default:
      return null;
  }
}
