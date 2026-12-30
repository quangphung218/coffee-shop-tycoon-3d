import type { GameEvent } from '../sim/types';
import { loudness, minGap, soundsForEvents, type ShopNow, type SoundName } from './cues';
import { INSTRUMENTS, makeInstrument, type Instrument } from './instruments';
import { createSounds } from './sounds';

/**
 * The sound of the shop, made with Web Audio, no files: short sounds of events
 * and a soft looping chord pad. prepare() creates the AudioContext in idle
 * time after the 3D scene is up: the first one of a browser session blocks the
 * main thread for ~145 ms, which the first tap would wait for (#194). It then
 * computes the instruments one by one; a sound that comes before its
 * instrument computes it at once. Nothing plays before unlock(), which main.ts
 * calls on the player's first click or key press (browsers block audio before
 * that), and again on any gesture while it is not running (iOS suspends it on
 * a call or the lock screen, #90). A hidden page is silent (#80):
 * setHidden(true) suspends the context and stops the timers. Which event makes
 * which sound, and how often, is in cues.ts; the notes are in sounds.ts.
 */

export { soundForEvent, soundsForEvents, type ShopNow, type SoundName } from './cues';

export interface Audio {
  /** Creates the AudioContext ahead of the first gesture: no resume, no music. Does nothing while the page is hidden or once it exists. */
  prepare(): void;
  /** Starts or resumes the audio (prepare() first if it did not run); call from a user gesture. Does nothing while the page is hidden. */
  unlock(): void;
  /** True once unlock() was called and while the AudioContext runs. A prepared context may run without a gesture where the browser allows it: that is not it. */
  running(): boolean;
  /** Page hidden: suspend and stop the timers. Shown again: resume and restart the music. */
  setHidden(hidden: boolean): void;
  /** 0..1 each. */
  setVolumes(music: number, sfx: number): void;
  /** Plays one sound now: 'doorbell' is the bell of the door, 'week' the cups of the week (`cups`, 0 to 3). */
  play(name: SoundName, cups?: number): void;
  /** Plays the sounds for one frame of sim events; `shop` is the shop in that frame. */
  handleEvents(events: readonly GameEvent[], shop?: ShopNow): void;
  setMusic(on: boolean): void;
  dispose(): void;
}

const MUSIC_GAIN = 0.16;
const SFX_GAIN = 0.6;
/** The music under a big moment, as a share of its level, and how fast it goes down and comes back, s. */
const DUCKED = 0.25;
const DUCK_DOWN_S = 0.08;
const DUCK_BACK_S = 0.6;
/** C – Am – F – G, each chord one bar. Frequencies in Hz. */
const CHORDS: readonly (readonly number[])[] = [
  [261.63, 329.63, 392.0],
  [220.0, 261.63, 329.63],
  [174.61, 220.0, 261.63],
  [196.0, 246.94, 293.66],
];
const BAR_S = 3.2;
const SCHEDULE_AHEAD_S = 1.0;
/** A skip that ends with a level-up: the close sound waits until the level-up is over, s. */
const AFTER_LEVELUP_S = 2.2;
/** A sound asked for while the context resumes plays once it runs, unless that took longer than this, ms. */
const LATE_MS = 1000;
/** The main thread is free this long between two instruments, ms. */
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
  let musicTimer: ReturnType<typeof setInterval> | null = null;
  let warmTimer: ReturnType<typeof setTimeout> | null = null;
  let nextBarAt = 0;
  let bar = 0;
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

  /** Computes the instruments still missing, one at a time, while the page shows. */
  function warmUp(): void {
    if (warmTimer) clearTimeout(warmTimer);
    const id = INSTRUMENTS.find((i) => !instruments.has(i));
    warmTimer = null;
    if (!ctx || hidden || !id) return;
    warmTimer = setTimeout(() => {
      instrument(id);
      warmUp();
    }, WARM_GAP_MS);
  }

  function hit(out: AudioNode, id: Instrument, at: number, semitones: number, level: number, pan = 0): void {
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
  }

  function duckMusic(at: number, seconds: number): void {
    const g = duck!.gain;
    g.cancelScheduledValues(at);
    g.setTargetAtTime(DUCKED, at, DUCK_DOWN_S);
    g.setTargetAtTime(1, at + seconds, DUCK_BACK_S);
  }

  function scheduleMusic(): void {
    if (!ctx || !duck || !musicOn) return;
    // Timers are throttled in background tabs: skip missed bars instead of stacking them.
    if (nextBarAt < ctx.currentTime) nextBarAt = ctx.currentTime + 0.05;
    while (nextBarAt < ctx.currentTime + SCHEDULE_AHEAD_S) {
      const chord = CHORDS[bar % CHORDS.length]!;
      for (const f of chord) {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = f;
        env.gain.setValueAtTime(0.0001, nextBarAt);
        env.gain.linearRampToValueAtTime(0.25, nextBarAt + 0.6);
        env.gain.linearRampToValueAtTime(0.18, nextBarAt + BAR_S - 0.6);
        env.gain.linearRampToValueAtTime(0.0001, nextBarAt + BAR_S + 0.3);
        osc.connect(env).connect(duck);
        osc.start(nextBarAt);
        osc.stop(nextBarAt + BAR_S + 0.4);
      }
      // A soft bass root an octave down.
      const bass = ctx.createOscillator();
      const bassEnv = ctx.createGain();
      bass.frequency.value = chord[0]! / 2;
      bassEnv.gain.setValueAtTime(0.0001, nextBarAt);
      bassEnv.gain.exponentialRampToValueAtTime(0.3, nextBarAt + 0.01);
      bassEnv.gain.exponentialRampToValueAtTime(0.0001, nextBarAt + BAR_S);
      bass.connect(bassEnv).connect(duck);
      bass.start(nextBarAt);
      bass.stop(nextBarAt + BAR_S + 0.05);
      nextBarAt += BAR_S;
      bar += 1;
    }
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

  function updateMusic(): void {
    if (!ctx) return;
    const want = musicOn && !hidden && unlocked;
    if (want && !musicTimer) {
      // Bars already scheduled before a stop still play: start after them, not on top.
      nextBarAt = Math.max(nextBarAt, ctx.currentTime + 0.1);
      scheduleMusic();
      musicTimer = setInterval(scheduleMusic, 250);
    } else if (!want && musicTimer) {
      clearInterval(musicTimer);
      musicTimer = null;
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
        updateMusic();
      }
      resume();
    },
    running() {
      return unlocked && ctx?.state === 'running';
    },
    setHidden(h) {
      hidden = h;
      if (hidden) suspend();
      else resume();
      updateMusic();
      warmUp();
    },
    setVolumes(music, sfx) {
      volumes = { music, sfx };
      applyVolumes();
    },
    play: (name, cups) => play(name, cups),
    handleEvents(events, shop = { guests: 0, skipping: false }) {
      const names = soundsForEvents(events, shop.skipping);
      for (const name of names) play(name, 0, shop.guests, name === 'close' && names.includes('levelup') ? AFTER_LEVELUP_S : 0);
    },
    setMusic(on) {
      musicOn = on;
      updateMusic();
    },
    dispose() {
      if (musicTimer) clearInterval(musicTimer);
      musicTimer = null;
      void ctx?.close();
      ctx = null;
      warmUp();
      unlocked = false;
    },
  };
}
