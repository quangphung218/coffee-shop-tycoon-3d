/**
 * Startup steps of src/main.ts that do not need the page: they take what they
 * touch as parameters so tests can drive them. Part of the main chunk, so
 * nothing here may import sim, audio, render, HUD, panels or report code
 * (tests/scripts/startup-graph.test.ts).
 */
import type { LoadComponentId } from './loadProgress';
import type { SceneGate } from './sceneGate';

/** Loading-list items that come with the game and 3D scene chunks; one Thử lại redoes them all. */
export const WORLD_COMPONENTS: readonly LoadComponentId[] = ['code', 'world', 'shaders', 'labels'];

/** Camera spin behind the main menu, radians per second. */
export const MENU_SPIN = 0.08;

/** Gestures that browsers accept for starting audio; pointerup too, for touch browsers that only grant it on release. */
const AUDIO_GESTURES = ['pointerdown', 'pointerup', 'keydown'] as const;

/**
 * Browsers only allow audio after a user gesture, and may stop it later (iOS
 * on a call, Siri or the lock screen). Listens (capture) on `target` for
 * every pointerdown, pointerup or keydown and unlocks the audio from
 * `getAudio()` whenever it is not running; a tap before the audio is in, or
 * while it runs, does nothing. Returns a function that stops listening.
 */
export function watchAudioUnlock(target: EventTarget, getAudio: () => { unlock(): void; running(): boolean } | null): () => void {
  const unlock = (): void => {
    const audio = getAudio();
    if (audio && !audio.running()) audio.unlock();
  };
  for (const type of AUDIO_GESTURES) target.addEventListener(type, unlock, true);
  return () => {
    for (const type of AUDIO_GESTURES) target.removeEventListener(type, unlock, true);
  };
}

/**
 * Silences the audio while `doc` is hidden (tab switched, window minimised,
 * phone locked) and brings it back when it shows, on the menu and in game,
 * paused or not. Returns a function that stops listening.
 */
export function watchAudioVisibility(doc: EventTarget & { readonly hidden: boolean }, getAudio: () => { setHidden(hidden: boolean): void } | null): () => void {
  const sync = (): void => getAudio()?.setHidden(doc.hidden);
  doc.addEventListener('visibilitychange', sync);
  return () => doc.removeEventListener('visibilitychange', sync);
}

/** Throws `err` outside any promise, so the page's 'error' event sees it. */
function throwToPage(err: unknown): void {
  setTimeout(() => {
    throw err;
  });
}

/**
 * Runs `go` once the player's language is in: at once when it already is,
 * after `load` otherwise. A language that does not arrive does not stop the
 * game. An error in `go` goes to `raise` in both cases: index.html's loading
 * screen listens to 'error' only, so an error left in the promise would keep
 * an English player on that screen with no Try again (#191).
 */
export function openInLanguage(ready: boolean, load: () => Promise<unknown>, go: () => void, raise: (err: unknown) => void = throwToPage): void {
  if (ready) {
    go();
    return;
  }
  void load()
    .catch((err: unknown) => console.error('Language failed to load', err))
    .then(go)
    .catch(raise);
}

/** Idle work runs at the latest this long after it was asked for, ms. */
const IDLE_TIMEOUT_MS = 2000;
/** Safari has no requestIdleCallback: wait this long instead, past the first frames of the 3D scene, ms. */
const NO_IDLE_API_MS = 500;

type IdleHost = {
  requestIdleCallback?: (fn: () => void, options: { timeout: number }) => unknown;
  setTimeout: (fn: () => void, ms: number) => unknown;
};

/** Runs `fn` once when the main thread is free. */
export function whenIdle(fn: () => void, host: IdleHost = globalThis as unknown as IdleHost): void {
  if (typeof host.requestIdleCallback === 'function') host.requestIdleCallback(() => fn(), { timeout: IDLE_TIMEOUT_MS });
  else host.setTimeout(() => fn(), NO_IDLE_API_MS);
}

/**
 * Creates the AudioContext in idle time, so the first tap does not wait for
 * it (#194). A page opened in a background tab waits until it is shown.
 * A tap that came before the audio was in (#263: the play button waits for the
 * scene) counts: the sound starts here. Where the browser wants a new gesture
 * for it, watchAudioUnlock starts it at the next one.
 */
export function prepareAudioWhenIdle(
  doc: EventTarget & { readonly hidden: boolean },
  getAudio: () => { prepare(): void; unlock(): void; running(): boolean } | null,
  idle: (fn: () => void) => void = whenIdle,
  tapped: () => boolean = () => globalThis.navigator?.userActivation?.hasBeenActive ?? false,
): void {
  const ask = (): void =>
    idle(() => {
      if (doc.hidden) doc.addEventListener('visibilitychange', ask, { once: true });
      else {
        const audio = getAudio();
        audio?.prepare();
        if (audio && tapped() && !audio.running()) audio.unlock();
      }
    });
  ask();
}

/**
 * Watches the 3D canvas for a WebGL context the browser takes away (GPU
 * reset, low memory on a phone) and gives back (#205). preventDefault on the
 * loss is what allows the browser to restore it. Returns a function that
 * stops listening.
 */
export function watchContextLoss(canvas: EventTarget, on: { lost(): void; restored(): void }): () => void {
  const lost = (e: Event): void => {
    e.preventDefault();
    on.lost();
  };
  const restored = (): void => on.restored();
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);
  return () => {
    canvas.removeEventListener('webglcontextlost', lost);
    canvas.removeEventListener('webglcontextrestored', restored);
  };
}

/** One menu frame of the camera spin; none with reduced motion (setting or OS), so the background holds still. */
export function spinMenuCamera(world: { rotateCamera(dYaw: number): void; reducedMotion(): boolean } | null, dt: number): void {
  if (!world || world.reducedMotion()) return;
  world.rotateCamera(MENU_SPIN * dt);
}

/**
 * One animation frame that always schedules the next, so an exception in the
 * sim, the world or the UI shows in the console instead of freezing the page.
 * Reports the first error of each run of failing frames, not one per frame.
 */
export function guardFrame(
  body: (now: number) => void,
  schedule: (next: (now: number) => void) => void,
  report: (error: unknown) => void = (e) => console.error(e),
): (now: number) => void {
  let failing = false;
  const frame = (now: number): void => {
    try {
      body(now);
      failing = false;
    } catch (e) {
      if (!failing) report(e);
      failing = true;
    } finally {
      schedule(frame);
    }
  };
  return frame;
}

/**
 * Runs each step of a frame that reads `queue` (the state's events), each on
 * its own so one that throws does not skip the others, then empties the queue
 * even on a throw: an event is never handled again next frame (no repeated
 * autosave, toast or sound). Rethrows the first error for guardFrame to log.
 */
export function runEvents(queue: unknown[], steps: readonly (() => void)[]): void {
  let failed = false;
  let error: unknown;
  try {
    for (const step of steps) {
      try {
        step();
      } catch (e) {
        if (!failed) error = e;
        failed = true;
      }
    }
  } finally {
    queue.length = 0;
  }
  if (failed) throw error;
}

/** What one in-game frame of main.ts drives. Kept free of sim and render types (this file is in the main chunk). */
export interface GameFrameParts<E> {
  /** The running game's state: its event queue is read when each step runs, as the steps may replace it. */
  state: { events: E[] };
  game: {
    /** "Tua đến lúc đóng cửa" is running (#132). */
    readonly skipping: boolean;
    skipFrame(): void;
    update(): void;
    handleEvents(events: readonly E[]): void;
  };
  /** Advances the sim by this frame's game minutes. */
  step(): void;
  /** Draws the 3D world at the state's tick fraction. */
  drawWorld(): void;
  /** Audio and the "Mới" marks, in that order, before the game's own handler; `skipping` is that of this frame. */
  handlers: readonly ((events: readonly E[], skipping: boolean) => void)[];
}

/**
 * One in-game frame: the sim, the world, the game UI, then each handler of
 * the frame's events, all through runEvents (one throwing step skips no other
 * and the events go out once). While a skip runs (#132) the frame calls
 * skipFrame (a time budget of sim work) in place of the frame's minutes and
 * leaves the world alone: the overlay hides it and it catches up afterwards.
 * `skipping` is read once, so the frame whose skipFrame ends the skip still
 * draws no world; the next one does.
 */
export function gameFrame<E>(p: GameFrameParts<E>): void {
  const skipping = p.game.skipping;
  runEvents(p.state.events, [
    () => (skipping ? p.game.skipFrame() : p.step()),
    () => (skipping ? undefined : p.drawWorld()),
    () => p.game.update(),
    ...p.handlers.map((handle) => () => handle(p.state.events, skipping)),
    () => p.game.handleEvents(p.state.events),
  ]);
}

/**
 * Imports a lazy chunk again after a failure. Browsers may keep a failed
 * module fetch for the life of the page (whatwg/html#6768), so when the
 * import fails again but `online()` says the site answers, `reload()`: the
 * menu is cached and no game is running yet (the play buttons wait for the
 * scene). The error is thrown either way.
 */
export async function retryModule<T>(load: () => Promise<T>, online: () => Promise<boolean>, reload: () => void): Promise<T> {
  try {
    return await load();
  } catch (err) {
    if (await online()) reload();
    throw err;
  }
}

/** `fn` run on the first call that returns; later calls get that result without running it. */
export function once<A, R>(fn: (arg: A) => R): (arg: A) => R {
  let done = false;
  let result: R;
  return (arg) => {
    if (!done) {
      result = fn(arg);
      done = true;
    }
    return result;
  };
}

/** Puts the world items back to waiting, with the code item loading, before a (re)load. */
export function restartWorldLoad(scene: Pick<SceneGate, 'set' | 'setComponent'>): void {
  for (const id of WORLD_COMPONENTS) scene.setComponent(id, { status: 'waiting', progress: 0 });
  scene.setComponent('code', { status: 'loading' });
  scene.set({ slow: false });
}
