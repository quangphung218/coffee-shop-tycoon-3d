/**
 * The way from the street into the shop (#263): the door swings, the camera
 * goes in, then the HUD slides in. Part of the shop chunk (shopScene.ts), so the menu
 * does not wait for it. It knows the 3D world only through `show`. The sim waits while `moving` (main.ts).
 */

/** Seconds of each step, for a new game and for a saved one. The move starts `wait` after the tap. */
export interface OpeningTimes {
  door: number;
  wait: number;
  move: number;
  hud: number;
}
export const NEW_GAME: OpeningTimes = { door: 0.6, wait: 0.35, move: 2, hud: 0.5 };
export const RETURN: OpeningTimes = { door: 0.4, wait: 0.2, move: 1, hud: 0.3 };
/** The fade in place of the move with less motion, ms. */
export const STILL_FADE_MS = 200;
/** On the street the view comes a little closer over this time, s. */
const GROW_S = 3;
const GROW = 0.04;

export interface StreetPose {
  /** 0 on the street, 1 in the shop. */
  k: number;
  /** 0 shut, 1 open; past 1 while it swings over. */
  door: number;
  grow: number;
  /** Nothing moves on the street: drawn once. */
  still?: boolean;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
/** Goes past the end and comes back. */
export const backEase = (v: number): number => {
  const t = clamp01(v) - 1;
  return 1 + 2.7 * t * t * t + 1.7 * t * t;
};

export interface OpeningParts {
  html: HTMLElement;
  /** Draws the street view from the next frame; null: the normal view. */
  show(pose: StreetPose | null): void;
  /** Less motion is asked for, in the game or by the system. */
  still(): boolean;
  /** Fades the scene in over `ms`, in place of the move. */
  fade(ms: number): void;
  /** Rings the door bell; false while the sound is not running yet. */
  ring(): boolean;
  /** The street stands as in the still picture until then: the bulbs of the page lie on those of the scene. Defaults to at once. */
  settled?(): boolean;
  /** The shop is the player's now. */
  arrived(): void;
  now?(): number;
}

export interface Opening {
  /** On the way in: the sim waits, a tap or key skips. */
  readonly moving: boolean;
  /** Behind the menu: the shop from outside. */
  street(): void;
  /** Between two days, when a newer build waits (#265): the same view, standing still, with no HUD. */
  night(): void;
  /** At night: main.ts draws the shop in the evening. */
  readonly nightly: boolean;
  /** A game or, after the night, a day starts. False when the player was not on the street (Chơi lại): no move. */
  enter(returning: boolean): boolean;
  /** Ends the move at once: a second tap, another screen, a lost WebGL context. */
  finish(): void;
  /** Once a frame, before the world is drawn. */
  frame(): void;
}

export function createOpening(p: OpeningParts): Opening {
  const now = p.now ?? (() => performance.now());
  let mode: 'street' | 'night' | 'moving' | 'shop' = 'shop';
  let since = 0;
  let times = NEW_GAME;
  let rung = false;
  let grow = 1;
  const seconds = (): number => (now() - since) / 1000;

  function finish(): void {
    if (mode !== 'moving') return;
    mode = 'shop';
    p.show(null);
    p.html.classList.remove('is-opening');
    p.html.style.setProperty('--hud-in', `${times.hud}s`);
    p.html.classList.add('hud-in');
    since = now();
    p.arrived();
  }

  return {
    get moving() {
      return mode === 'moving';
    },
    get nightly() {
      return mode === 'night';
    },
    night() {
      mode = 'night';
      grow = 1;
      p.html.classList.remove('hud-in');
      p.html.classList.add('is-opening');
      p.show({ k: 0, door: 0, grow, still: true });
    },
    street() {
      mode = 'street';
      since = now();
      grow = 1;
      p.html.classList.remove('is-opening', 'hud-in');
      p.show({ k: 0, door: 0, grow });
    },
    enter(returning) {
      if (mode !== 'street' && mode !== 'night') return false;
      rung = p.ring();
      if (p.still()) {
        mode = 'shop';
        p.show(null);
        p.html.classList.remove('is-opening');
        p.fade(STILL_FADE_MS);
        return true;
      }
      mode = 'moving';
      since = now();
      times = returning ? RETURN : NEW_GAME;
      p.html.classList.add('is-opening');
      return true;
    },
    finish,
    frame() {
      const t = seconds();
      if (mode === 'street') {
        if (p.settled && !p.settled()) since = now();
        grow = p.still() ? 1 : 1 + GROW * clamp01(seconds() / GROW_S);
        p.show({ k: 0, door: 0, grow });
      } else if (mode === 'night') {
        // The screen may have turned: the view follows, and is drawn again only then.
        p.show({ k: 0, door: 0, grow, still: true });
      } else if (mode === 'moving') {
        // Also when less motion is asked for on the way.
        if (t >= times.wait + times.move || p.still()) return finish();
        // The first tap of a visit starts the sound too: it may need a moment.
        if (!rung && t < times.door) rung = p.ring();
        // Just over 0 from the tap on: the traffic leaves the door free.
        p.show({ k: Math.max(1e-4, clamp01((t - times.wait) / times.move)), door: backEase(t / times.door), grow });
      } else if (t > times.hud) {
        // Off again, or a HUD built anew (another language) would slide in.
        p.html.classList.remove('hud-in');
      }
    },
  };
}

/**
 * One frame of the page (main.ts): on the way in the world is drawn and the
 * sim waits (`wait`), then the game goes on (`play`); without a game there is
 * no `wait` and the menu has the frame. Another screen over the shop ends the way in: a hidden tab
 * pauses the game.
 */
export function openingFrame(p: { opening: Opening | null; covered: boolean; wait: (() => void) | undefined; play(): void; menu(): void }): void {
  if (p.covered) p.opening?.finish();
  p.opening?.frame();
  if (!p.wait) p.menu();
  else if (p.opening?.moving) p.wait();
  else p.play();
}

/**
 * While the camera goes in, a tap or key anywhere ends the move and does
 * nothing else: it reaches neither the scene nor the HUD that appears under
 * it. A key held down since the tap that started the game does not count.
 */
export function watchSkip(target: EventTarget, opening: Pick<Opening, 'moving' | 'finish'>): () => void {
  /** The event that ends the tap or key which skipped: swallowed too, as the HUD is under it by then. */
  let rest: 'click' | 'keyup' | null = null;
  const swallow = (e: Event): void => {
    e.stopPropagation();
    if (e.cancelable) e.preventDefault();
  };
  const on = (e: Event): void => {
    const down = e.type === 'pointerdown' || e.type === 'keydown';
    if (!opening.moving) {
      if (e.type === rest) swallow(e);
      if (down || e.type === rest) rest = null;
      return;
    }
    swallow(e);
    if (!down) return;
    const key = e as KeyboardEvent;
    if (e.type === 'keydown' && (key.repeat || ['Shift', 'Control', 'Alt', 'Meta'].includes(key.key))) return;
    rest = e.type === 'keydown' ? 'keyup' : 'click';
    opening.finish();
  };
  const types = ['pointerdown', 'click', 'keydown', 'keyup'];
  for (const type of types) target.addEventListener(type, on, true);
  return () => {
    for (const type of types) target.removeEventListener(type, on, true);
  };
}
