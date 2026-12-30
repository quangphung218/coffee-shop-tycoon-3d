import type { GameEvent } from '../sim/types';
import { crowd, loudness, minGap, soundsForEvents, type ShopNow, type SoundName } from './cues';
import { INSTRUMENTS, instrumentParts, makeInstrument, type Instrument } from './instruments';
import { barSeconds, beatSeconds, createComposer, moodOf } from './music';
import { createRoom, roomLevels, type Room } from './room';
import { C5, createSounds, vary, varySpeed } from './sounds';

/**
 * The sound of the shop, made with Web Audio, no files: short sounds of
 * events, music that follows the hour, the rush and the rain, and the room.
 *
 * prepare() creates the AudioContext in idle time after the 3D scene is up:
 * the first one of a browser session blocks the main thread for ~145 ms, which
 * the first tap would wait for (#194). It then computes the instruments one
 * part at a time; a sound that comes before its instrument computes it at
 * once. Nothing plays before unlock(), which main.ts calls on the player's
 * first click or key press (browsers block audio before that), and again on
 * any gesture while it is not running (iOS suspends it on a call or the lock
 * screen, #90). A hidden page is silent (#80): setHidden(true) suspends the
 * context and stops the timers and the loops of the room.
 *
 * Which event makes which sound, and how often, is in cues.ts; the notes are
 * in sounds.ts and music.ts, the talk and the rain in room.ts.
 */

export { soundForEvent, soundsForEvents, type ShopNow, type SoundName } from './cues';

export interface Audio {
  /** Creates the AudioContext ahead of the first gesture: no resume, no music. Does nothing while the page is hidden or once it exists. */
  prepare(): void;
  /** Starts or resumes the audio (prepare() first if it did not run); call from a user gesture. Does nothing while the page is hidden. */
  unlock(): void;
  /** True once unlock() was called and while the AudioContext runs. A prepared context may run without a gesture where the browser allows it: that is not it. */
  running(): boolean;
  /** Page hidden: suspend, stop the timers and the room. Shown again: resume and restart the music and the room. */
  setHidden(hidden: boolean): void;
  /** 0..1 each. */
  setVolumes(music: number, sfx: number): void;
  /** Plays one sound now: 'doorbell' is the bell of the door, 'week' the cups of the week (`cups`, 0 to 3). */
  play(name: SoundName, cups?: number): void;
  /** Plays the sounds for one frame of sim events. Call it each frame: `shop` is the shop in that frame, null on the main menu. */
  handleEvents(events: readonly GameEvent[], shop: ShopNow | null): void;
  setMusic(on: boolean): void;
  dispose(): void;
}

const MUSIC_GAIN = 0.4;
const SFX_GAIN = 0.6;
/** The music under a big moment, as a share of its level, and how fast it goes down and comes back, s. */
const DUCKED = 0.25;
const DUCK_DOWN_S = 0.08;
const DUCK_BACK_S = 0.6;
/** Bars are written this long before they play, s: a new kind of music waits this long and one bar at most. */
const SCHEDULE_AHEAD_S = 1;
/** A low note of the music stops after this many beats: slowed down that much, the piano would ring for 8 s. */
const LOW_NOTE_BEATS = 2.4;
/** Notes under C4 are low. */
const C4 = 60;
/** A skip that ends with a level-up: the close sound waits until the level-up is over, s. */
const AFTER_LEVELUP_S = 2.2;
/** A sound asked for while the context resumes plays once it runs, unless that took longer than this, ms. */
const LATE_MS = 1000;
/** The main thread is free this long between two parts of the instruments, ms. */
const WARM_GAP_MS = 40;

type Ctor = typeof AudioContext;

function audioContextCtor(): Ctor | null {
  const g = globalThis as { AudioContext?: Ctor; webkitAudioContext?: Ctor };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

export function createAudio(initial: { music: number; sfx: number }): Audio {
  let ctx: AudioContext | null = null;
  let musicBus: GainNode | null = null;
  let sfxBus: GainNode | null = null;
  /** Between the music and its bus: goes down for a big moment. */
  let duck: GainNode | null = null;
  const instruments = new Map<Instrument, AudioBuffer>();
  let volumes = { ...initial };
  let musicOn = false;
  let hidden = false;
  /** unlock() was called with a context: a gesture allowed sound. */
  let unlocked = false;
  /** setHidden(true)'s suspend() until it settles; state stays 'running' meanwhile. */
  let suspending: Promise<void> | null = null;
  let tickTimer: ReturnType<typeof setInterval> | null = null;
  let warmTimer: ReturnType<typeof setTimeout> | null = null;
  /** The instrument the idle time works on. */
  let warming: { id: Instrument; work: Generator<void, AudioBuffer> } | null = null;
  let nextBarAt = 0;
  /** The shop of the last frame; null on the main menu. */
  let shop: ShopNow | null = null;
  let room: Room | null = null;
  /** When the next guest puts a cup on a table; 0 while nobody is there. */
  let nextCupAt = 0;
  const nextBar = createComposer(Math.random);
  const lastPlayed = new Map<SoundName, number>();
  /** The last sound asked for between a gesture and the context running. */
  let waiting: { name: SoundName; cups: number; guests: number; at: number } | null = null;
  /** The last close sound: it may still ring, or wait for a level-up to end. */
  let closing: GainNode | null = null;
  const SOUNDS = createSounds();

  function applyVolumes(): void {
    if (!ctx || !musicBus || !sfxBus) return;
    const t = ctx.currentTime;
    musicBus.gain.setTargetAtTime(volumes.music * MUSIC_GAIN, t, 0.05);
    sfxBus.gain.setTargetAtTime(volumes.sfx * SFX_GAIN, t, 0.02);
  }

  function instrument(id: Instrument): AudioBuffer {
    let buffer = instruments.get(id);
    if (!buffer) {
      buffer = makeInstrument(ctx!, id);
      instruments.set(id, buffer);
    }
    return buffer;
  }

  /** Computes the instruments still missing, one part at a time, while the page shows. */
  function warmUp(): void {
    if (warmTimer) clearTimeout(warmTimer);
    const id = INSTRUMENTS.find((i) => !instruments.has(i));
    warmTimer = null;
    if (!ctx || hidden || !id) return;
    if (warming?.id !== id) warming = { id, work: instrumentParts(ctx, id) };
    const { work } = warming;
    warmTimer = setTimeout(() => {
      const part = work.next();
      if (part.done) instruments.set(id, part.value);
      warmUp();
    }, WARM_GAP_MS);
  }

  function hit(out: AudioNode, id: Instrument, at: number, semitones: number, level: number, pan = 0, seconds = 0): void {
    const c = ctx!;
    const src = c.createBufferSource();
    const gain = c.createGain();
    src.buffer = instrument(id);
    src.playbackRate.value = Math.pow(2, semitones / 12);
    gain.gain.value = level;
    src.connect(gain);
    // Safari before 14.1 has no panner.
    if (pan && typeof c.createStereoPanner === 'function') {
      const panner = c.createStereoPanner();
      panner.pan.value = pan;
      gain.connect(panner).connect(out);
    } else gain.connect(out);
    src.start(at);
    if (seconds) {
      gain.gain.setValueAtTime(level, at + seconds * 0.7);
      gain.gain.linearRampToValueAtTime(0, at + seconds);
      src.stop(at + seconds);
    }
  }

  function duckMusic(at: number, seconds: number): void {
    const g = duck!.gain;
    g.cancelScheduledValues(at);
    g.setTargetAtTime(DUCKED, at, DUCK_DOWN_S);
    g.setTargetAtTime(1, at + seconds, DUCK_BACK_S);
  }

  function scheduleMusic(): void {
    if (!ctx || !duck || !musicOn || volumes.music <= 0) return;
    // Timers are throttled in background tabs: skip missed bars instead of stacking them.
    if (nextBarAt < ctx.currentTime) nextBarAt = ctx.currentTime + 0.05;
    while (nextBarAt < ctx.currentTime + SCHEDULE_AHEAD_S) {
      const mood = moodOf(shop);
      const beat = beatSeconds(mood);
      for (const { id, at, midi, level } of nextBar(mood)) {
        const when = nextBarAt + at * beat;
        if (id === 'tap') hit(duck, id, when, varySpeed(0.1), level, 0.3);
        // Low notes to the left, high ones to the right, as at a piano.
        else hit(duck, id, when, midi - C5, level, (midi - 64) / 60, midi < C4 ? beat * LOW_NOTE_BEATS : 0);
      }
      nextBarAt += barSeconds(mood);
    }
  }

  /** Brings the talk and the rain to the shop of now. Before a gesture and on a hidden page nothing starts. */
  function followRoom(): void {
    if (room && unlocked && !hidden) room.follow(roomLevels(volumes.sfx > 0 ? shop : null));
  }

  /** Guests put cups on tables in real time, more often in a full shop. */
  function tableCups(): void {
    if (!ctx || !sfxBus) return;
    if (volumes.sfx <= 0 || roomLevels(shop).near === 0) {
      nextCupAt = 0;
      return;
    }
    const now = ctx.currentTime;
    if (now < nextCupAt) return;
    if (nextCupAt > 0) hit(sfxBus, 'cup', now + 0.05 + Math.random() * 0.2, varySpeed(0.18), 0.05 + Math.random() * 0.06, vary(0.8));
    nextCupAt = now + (1.2 + Math.random() * 7) * (1.4 - crowd(shop!.guests));
  }

  function tick(): void {
    tableCups();
    scheduleMusic();
  }

  function play(name: SoundName, cups = 0, guests = 0, delay = 0): void {
    if (!ctx || !sfxBus || !unlocked || volumes.sfx <= 0) return;
    if (ctx.state !== 'running') {
      if (!hidden) waiting = { name, cups, guests, at: performance.now() };
      return;
    }
    const now = ctx.currentTime;
    if (now - (lastPlayed.get(name) ?? -Infinity) < minGap(name, guests)) return;
    lastPlayed.set(name, now);
    const out = ctx.createGain();
    out.gain.value = loudness(name, guests);
    out.connect(sfxBus);
    // The cups do not play over the end of the day, nor before it.
    if (name === 'week') closing?.gain.setTargetAtTime(0, now, 0.05);
    if (name === 'close') closing = out;
    const at = now + 0.01 + delay;
    const down = SOUNDS[name]((...note) => hit(out, ...note), at, cups);
    if (down) duckMusic(at, down);
  }

  function playWaiting(): void {
    const w = waiting;
    waiting = null;
    if (w && performance.now() - w.at < LATE_MS) play(w.name, w.cups, w.guests);
  }

  function updateTimer(): void {
    if (!ctx) return;
    const want = !hidden && unlocked;
    if (want && !tickTimer) {
      // Bars already scheduled before a stop still play: start after them, not on top.
      nextBarAt = Math.max(nextBarAt, ctx.currentTime + 0.1);
      tick();
      tickTimer = setInterval(tick, 250);
    } else if (!want && tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  }

  /** Resumes a context the browser or setHidden stopped ('suspended', or iOS 'interrupted'). */
  function resume(): void {
    if (suspending) {
      // Showing again before suspend() settles: resume after it, unless hidden again by then.
      void suspending.then(() => {
        if (!hidden) resume();
      });
      return;
    }
    if (ctx && unlocked && ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().then(playWaiting, () => undefined);
  }

  function suspend(): void {
    if (!ctx) return;
    const pending: Promise<void> = ctx
      .suspend()
      .catch(() => undefined)
      .then(() => {
        if (suspending === pending) suspending = null;
      });
    suspending = pending;
  }

  function prepare(): void {
    if (hidden || ctx) return;
    const AC = audioContextCtor();
    if (!AC) return;
    try {
      ctx = new AC();
    } catch {
      return;
    }
    // Many sounds at once get lower before they reach the speaker's limit. The
    // node also makes everything under the threshold about 4 dB louder: the
    // specification gives it a make-up gain that cannot be turned off.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    limiter.connect(ctx.destination);
    musicBus = ctx.createGain();
    sfxBus = ctx.createGain();
    duck = ctx.createGain();
    musicBus.gain.value = 0;
    sfxBus.gain.value = 0;
    duck.connect(musicBus).connect(limiter);
    sfxBus.connect(limiter);
    room = createRoom(ctx, sfxBus, (id) => instruments.get(id));
    applyVolumes();
    warmUp();
  }

  return {
    prepare,
    unlock() {
      if (hidden) return;
      prepare();
      if (!ctx) return;
      if (!unlocked) {
        unlocked = true;
        updateTimer();
        followRoom();
      }
      resume();
    },
    running() {
      return unlocked && ctx?.state === 'running';
    },
    setHidden(h) {
      hidden = h;
      if (hidden) {
        room?.stop();
        suspend();
      } else resume();
      updateTimer();
      followRoom();
      warmUp();
    },
    setVolumes(music, sfx) {
      volumes = { music, sfx };
      applyVolumes();
      followRoom();
    },
    play: (name, cups) => play(name, cups),
    handleEvents(events, now) {
      shop = now;
      followRoom();
      const names = soundsForEvents(events, shop?.skipping);
      for (const name of names) play(name, 0, shop?.guests, name === 'close' && names.includes('levelup') ? AFTER_LEVELUP_S : 0);
    },
    setMusic(on) {
      musicOn = on;
      if (tickTimer) scheduleMusic();
    },
    dispose() {
      if (tickTimer) clearInterval(tickTimer);
      tickTimer = null;
      void ctx?.close();
      ctx = null;
      room = null;
      warmUp();
      unlocked = false;
    },
  };
}
