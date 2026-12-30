import { isShopFriend } from '../../sim/namedGuests';
import type { Customer, GameEvent, GameState, NamedGuestId, NamedGuestLine } from '../../sim/types';
import { h, setChildren } from '../core/dom';
import { namedGuestName } from '../core/guestNames';
import { t } from '../core/i18n';
import { icon } from '../core/icons';
import { itemName } from '../core/names';

/**
 * Named guests over the canvas (#246): a small name tag above each one who
 * came back, green with a thumb for a friend of the shop, and one line at the
 * door about the last visit. A first visit shows neither: the player learns
 * the name from the Daily Report. A guest who gives the shop an object, or
 * changes it (#257), says a line too, once served. Plain HTML like serveHints.ts: no draw
 * call, taps go through.
 */

/** Real time one line stays, ms; two guests speak one after the other. */
export const GUEST_LINE_MS = 4000;
/** Least lift of the upper of two tags that touch, CSS px; a stroke joins it to its guest. */
export const TAG_LIFT = 16;
/** Least room between a line and the screen edge, CSS px. */
const EDGE = 8;
/** The door point sits this far from the line's left edge while there is room. */
const TAIL = 28;

export type GuestTarget = { kind: 'customer'; id: number } | { kind: 'door' };
/** Screen point in CSS px of the overlay, or null when the target is not drawn. */
export type LocateGuest = (target: GuestTarget) => { x: number; y: number; perMetre?: number } | null;

/**
 * Room the mood face, patience bar and order bubble over a customer take
 * around the customer's point, metres on the screen (sizes in
 * src/render/actors/labels.ts): to the left of it, to the right, and down.
 */
const OVERHEAD = { left: 0.54, right: 0.3, down: 0.63 };
/** The states with something over the head (labelFor in labels.ts). */
const OVERHEAD_STATES: ReadonlySet<Customer['state']> = new Set(['queueing', 'ordering', 'waiting', 'angry_leave']);

type Arrival = Extract<GameEvent, { type: 'named_guest_arrived' }>;
type Gift = Extract<GameEvent, { type: 'named_guest_gift' }>;

/** Named guests in the shop who came back, in the order they came in. */
export function taggedGuests(state: GameState): Customer[] {
  return state.customers.filter((c) => {
    const seen = c.guestId && state.namedGuests?.[c.guestId];
    return !!seen && seen.visits > (seen.lastDay === state.day ? 1 : 0);
  });
}

/** What a returning guest says. */
export function guestLineText(line: NamedGuestLine, item: Arrival['itemId'], guest: NamedGuestId): string {
  if (line === 'object') return t(`hud.guest.${guest}.later`);
  if (line === 'friend') return t('hud.guest.friend');
  if (line === 'wait') return t('hud.guest.wait');
  return t(line === 'good' ? 'hud.guest.good' : 'hud.guest.soldOut', { item: itemName(item) });
}

/** What a guest says with the object they give, or when they change it. */
export function giftLineText(guest: NamedGuestId, stage: Gift['stage']): string {
  return t(`hud.guest.${guest}.${stage === 1 ? 'gives' : 'touch'}`);
}

/** The line speaks of the guest's object. */
const ofObject = (e: Arrival | Gift): boolean => e.type === 'named_guest_gift' || e.line === 'object';

export interface PlacedTag {
  /** Bottom right corner, CSS px. */
  x: number;
  y: number;
  width: number;
  height: number;
}

/** How far to lift each tag so that no two touch: the one higher on the screen goes up, by TAG_LIFT or more. */
export function tagLifts(tags: readonly PlacedTag[]): number[] {
  const lifts = tags.map(() => 0);
  const order = tags.map((_, i) => i).sort((a, b) => tags[b]!.y - tags[a]!.y || a - b);
  order.forEach((i, k) => {
    const tag = tags[i]!;
    for (const j of order.slice(0, k)) {
      const below = tags[j]!;
      const apart = tag.x <= below.x - below.width || below.x <= tag.x - tag.width;
      const overlap = tag.y - lifts[i]! - (below.y - lifts[j]! - below.height);
      if (!apart && overlap > 0) lifts[i] = Math.max(TAG_LIFT, lifts[i]! + overlap);
    }
  });
  return lifts;
}

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * How far to move a tag to the left so that it covers none of `boxes`, the
 * bubbles over the other customers: with the camera turned, the line stands
 * straight up the screen and the next one's bubble is where the tag goes.
 * 0 when there is no room before the screen edge: a tag half outside says less.
 */
export function tagShift(tag: PlacedTag, boxes: readonly Box[]): number {
  let x = tag.x;
  // Each step passes the left edge of one box, so there are at most as many steps as boxes.
  for (let i = 0; i <= boxes.length; i++) {
    const hit = boxes.find((b) => b.left < x && b.right > x - tag.width && b.top < tag.y && b.bottom > tag.y - tag.height);
    if (!hit) break;
    x = hit.left;
  }
  return x >= tag.width ? tag.x - x : 0;
}

/**
 * Where two tags go: moved left off `boxes`, and the upper one lifted off the
 * other. A move left can bring together two tags that stood side by side, so
 * the lifts are measured again after it; a lifted tag has other boxes beside
 * it, so its move is too. The lower tag never lifts: after one more round
 * the two lie apart in height, whatever the moves.
 */
export function placeOffsets(tags: readonly PlacedTag[], boxes: readonly Box[]): { lift: number; shift: number }[] {
  const shifts = (lifts: readonly number[]) => tags.map((tag, i) => Math.ceil(tagShift({ ...tag, y: tag.y - lifts[i]! }, boxes)));
  const first = tagLifts(tags).map(Math.ceil);
  const moved = shifts(first);
  const again = tagLifts(tags.map((tag, i) => ({ ...tag, x: tag.x - moved[i]! })));
  const lifts = first.map((lift, i) => Math.max(lift, Math.ceil(again[i]!)));
  const last = shifts(lifts);
  return tags.map((_, i) => ({ lift: lifts[i]!, shift: last[i]! }));
}

export interface GuestTags {
  /** Holds the tags and the line; takes no room of its own. */
  readonly els: readonly HTMLElement[];
  /** A guest came back: their line waits for its turn. */
  onArrive(event: Arrival): void;
  /** A guest gave or changed an object (#257): their line waits for its turn too. */
  onGift(event: Gift): void;
  /** A run starts or ends, or the day is over: nothing is left to say. */
  reset(): void;
  /** Writes the shown texts again in the current locale. */
  relabel(): void;
  /** Per frame: moves tags and line; `covered` hides them under a screen and stops the line's clock. */
  update(state: GameState | null, covered: boolean): void;
}

interface Tag {
  el: HTMLElement;
  key: string;
}

export interface GiftHooks {
  /** The line that came with a new object has gone (or has no place on the screen): time for its toast. */
  onGiven(guest: NamedGuestId): void;
  /** That toast is up: no line shows, for on a phone held landscape the two share one place. */
  toastUp(): boolean;
}

/** Named guests in the shop at once, at most (NAMED_GUESTS_PER_DAY). */
const TAGS = 2;

export function createGuestTags(locate?: LocateGuest, now: () => number = () => performance.now(), gifts?: GiftHooks): GuestTags {
  const tags: Tag[] = Array.from({ length: TAGS }, () => ({ el: h('div', { class: 'guest-tag', hidden: true }), key: '' }));
  const line = h('div', { class: 'guest-line', hidden: true, attrs: { role: 'status', 'aria-live': 'polite' } });
  const queue: (Arrival | Gift)[] = [];
  let left = GUEST_LINE_MS;
  let last: number | null = null;
  let lineKey = '';
  const sizes = new WeakMap<HTMLElement, { key: string; width: number; height: number }>();

  /** Size of an element with this text, read again only when the text or the text size changes. */
  function sizeOf(el: HTMLElement): { width: number; height: number } {
    const key = `${el.className}|${el.textContent}|${document.documentElement.dataset.textSize ?? ''}|${document.fonts?.status ?? ''}|${el.parentElement?.clientWidth ?? 0}`;
    let size = sizes.get(el);
    if (size?.key !== key) {
      size = { key, width: el.offsetWidth, height: el.offsetHeight };
      sizes.set(el, size);
    }
    return size;
  }

  function hideAll(): void {
    for (const tag of tags) tag.el.hidden = true;
    line.hidden = true;
  }

  /** The first line is over: the next one's turn, or the toast of the object first. */
  function endLine(): void {
    const said = queue.shift();
    left = GUEST_LINE_MS;
    if (said?.type === 'named_guest_gift' && said.stage === 1) gifts?.onGiven(said.guestId);
  }

  /**
   * The line of the guest whose turn it is; a guest who has left says nothing
   * more, but still gives the object. No line speaks of an object the player
   * has put away since.
   */
  function speaker(state: GameState): Arrival | Gift | undefined {
    const at = now();
    if (!line.hidden && last !== null) left -= at - last;
    last = at;
    if (left <= 0) endLine();
    for (;;) {
      const first = queue[0];
      if (!first || gifts?.toastUp()) return undefined;
      const gone = first.type === 'named_guest_arrived' && !state.customers.some((c) => c.id === first.customerId);
      if (!gone && !(ofObject(first) && state.namedGuests?.[first.guestId]?.away)) return first;
      endLine();
    }
  }

  function placeLine(event: Arrival | Gift | undefined): void {
    const at = event && locate?.({ kind: 'door' });
    if (!event || !at) {
      line.hidden = true;
      return;
    }
    const gift = event.type === 'named_guest_gift';
    const key = `${event.customerId}|${gift ? `gift${event.stage}` : event.line}`;
    if (key !== lineKey) {
      lineKey = key;
      setChildren(line, h('b', { text: namedGuestName(event.guestId) }), gift ? giftLineText(event.guestId, event.stage) : guestLineText(event.line, event.itemId, event.guestId));
    }
    line.hidden = false;
    const { width, height } = sizeOf(line);
    const room = line.parentElement?.clientWidth ?? 0;
    const x = room > 0 ? Math.max(EDGE, Math.min(at.x - TAIL, room - width - EDGE)) : at.x - TAIL;
    line.style.left = `${Math.round(x)}px`;
    // Between the HUD and the dock (or a phone's notice band), wherever the door is.
    line.style.top = `max(var(--line-ceil), min(${Math.round(at.y)}px, calc(100% - var(--line-floor) - ${height}px)))`;
    line.style.setProperty('--tail', `${Math.round(Math.max(EDGE, Math.min(at.x - x - 7, width - 3 * EDGE)))}px`);
  }

  function placeTags(state: GameState, speaking: NamedGuestId | undefined): void {
    const shown: { el: HTMLElement; place: PlacedTag }[] = [];
    const guests = taggedGuests(state).filter((c) => c.guestId !== speaking);
    tags.forEach((tag, i) => {
      const id = guests[i]?.guestId;
      const at = id && locate?.({ kind: 'customer', id: guests[i]!.id });
      const view = tag.el.parentElement;
      // Off the screen (a zoomed or turned camera) there is nobody to name.
      const seen = at && (!view?.clientWidth || (at.x > 0 && at.x < view.clientWidth && at.y > 0 && at.y < view.clientHeight));
      tag.el.hidden = !seen;
      if (!id || !at || !seen) return;
      const friend = isShopFriend(state.namedGuests?.[id]);
      const key = `${id}|${friend}`;
      if (key !== tag.key) {
        tag.key = key;
        tag.el.dataset.guest = id;
        tag.el.classList.toggle('is-friend', friend);
        setChildren(tag.el, friend ? icon('i-thumb-up', { size: 16 }) : null, namedGuestName(id));
      }
      const { width, height } = sizeOf(tag.el);
      // The tag hangs to the left of its guest; by the left edge it moves in.
      shown.push({ el: tag.el, place: { x: Math.max(at.x, width), y: at.y, width, height } });
    });
    if (shown.length === 0) return;
    const boxes: Box[] = [];
    for (const c of state.customers) {
      if (!OVERHEAD_STATES.has(c.state)) continue;
      const at = locate?.({ kind: 'customer', id: c.id });
      const m = at?.perMetre;
      if (at && m) boxes.push({ left: at.x - OVERHEAD.left * m, right: at.x + OVERHEAD.right * m, top: at.y, bottom: at.y + OVERHEAD.down * m });
    }
    const offsets = placeOffsets(shown.map((s) => s.place), boxes);
    shown.forEach(({ el, place }, i) => {
      const { lift, shift } = offsets[i]!;
      el.style.left = `${Math.round(place.x) - shift}px`;
      el.toggleAttribute('data-shift', shift > 0);
      el.style.setProperty('--shift', `${shift}px`);
      el.style.top = `${Math.round(place.y) - lift}px`;
      el.toggleAttribute('data-lift', lift > 0);
      el.style.setProperty('--lift', `${lift}px`);
    });
  }

  return {
    els: [...tags.map((tag) => tag.el), line],
    onArrive(event) {
      queue.push(event);
    },
    onGift(event) {
      queue.push(event);
    },
    reset() {
      queue.length = 0;
      left = GUEST_LINE_MS;
      last = null;
      lineKey = '';
      hideAll();
    },
    relabel() {
      // The next update writes them again, in the new language (#134).
      lineKey = '';
      for (const tag of tags) tag.key = '';
    },
    update(state, covered) {
      if (!state || covered) {
        last = null;
        return hideAll();
      }
      const event = speaker(state);
      placeLine(event);
      // No door on the screen to speak at: the news does not wait for one.
      if (event?.type === 'named_guest_gift' && line.hidden) endLine();
      placeTags(state, line.hidden ? undefined : event?.guestId);
    },
  };
}
