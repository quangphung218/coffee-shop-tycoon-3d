import type { GameEvent } from '../sim/types';

/**
 * Sounds synthesised with Web Audio, no files: doorbell, coffee machine,
 * cash, notification, angry customer, level-up, upgrade bought and a soft
 * looping chord pad. prepare() creates the AudioContext in idle time after the
 * 3D scene is up: the first one of a browser session blocks the main thread
 * for ~145 ms, which the first tap would wait for (#194). Nothing plays before
 * unlock(), which main.ts calls on the player's first click or key press
 * (browsers block audio before that), and again on any gesture while it is not
 * running (iOS suspends it on a call or the lock screen). A hidden page is silent:
 * setHidden(true) suspends the context and stops the music timer.
 */

export type SoundName = 'doorbell' | 'brew' | 'cash' | 'notify' | 'angry' | 'levelup' | 'upgrade';

export interface Audio {
  /** Creates the AudioContext ahead of the first gesture: no resume, no music. Does nothing while the page is hidden or once it exists. */
  prepare(): void;
  /** Starts or resumes the audio (prepare() first if it did not run); call from a user gesture. Does nothing while the page is hidden. */
  unlock(): void;
  /** True once unlock() was called and while the AudioContext runs. A prepared context may run without a gesture where the browser allows it: that is not it. */
  running(): boolean;
  /** Page hidden: suspend and stop the music timer. Shown again: resume and restart the music. */
  setHidden(hidden: boolean): void;
  /** 0..1 each. */
  setVolumes(music: number, sfx: number): void;
  play(name: SoundName): void;
  /** Plays the sounds for one frame of sim events. */
  handleEvents(events: readonly GameEvent[]): void;
  setMusic(on: boolean): void;
  dispose(): void;
}

/** Same sound again within this window is skipped, so 4x speed does not stack dozens of bells. */
const MIN_GAP_S: Record<SoundName, number> = { doorbell: 0.25, brew: 1.2, cash: 0.12, notify: 0.3, angry: 0.4, levelup: 1.0, upgrade: 0.2 };

export function soundForEvent(event: GameEvent): SoundName | null {
  switch (event.type) {
    case 'level_up':
      return 'levelup';
    case 'spend':
      return event.kind === 'upgrade' ? 'upgrade' : null;
    case 'doorbell':
      return 'doorbell';
    case 'brew':
      return 'brew';
    case 'cash':
      return 'cash';
    case 'angry':
      return 'angry';
    case 'notify':
    case 'low_stock':
    case 'dayEnded':
      return 'notify';
    default:
      return null;
  }
}

/** Sounds for one frame of events; a level-up drowns the end-of-day 'notify' that comes with it. */
export function soundsForEvents(events: readonly GameEvent[]): SoundName[] {
  const names = events.map(soundForEvent).filter((n): n is SoundName => n !== null);
  return names.includes('levelup') ? names.filter((n) => n !== 'notify') : names;
}

const MUSIC_GAIN = 0.16;
const SFX_GAIN = 0.5;
/** C – Am – F – G, each chord one bar. Frequencies in Hz. */
const CHORDS: readonly (readonly number[])[] = [
  [261.63, 329.63, 392.0],
  [220.0, 261.63, 329.63],
  [174.61, 220.0, 261.63],
  [196.0, 246.94, 293.66],
];
const BAR_S = 3.2;
const SCHEDULE_AHEAD_S = 1.0;

type Ctor = typeof AudioContext;

function audioContextCtor(): Ctor | null {
  const g = globalThis as { AudioContext?: Ctor; webkitAudioContext?: Ctor };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

export function createAudio(initial: { music: number; sfx: number }): Audio {
  let ctx: AudioContext | null = null;
  let musicBus: GainNode | null = null;
  let sfxBus: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let volumes = { ...initial };
  let musicOn = false;
  let hidden = false;
  /** unlock() was called with a context: a gesture allowed sound. */
  let unlocked = false;
  /** setHidden(true)'s suspend() until it settles; state stays 'running' meanwhile. */
  let suspending: Promise<void> | null = null;
  let musicTimer: ReturnType<typeof setInterval> | null = null;
  let nextBarAt = 0;
  let bar = 0;
  const lastPlayed = new Map<SoundName, number>();

  function applyVolumes(): void {
    if (!ctx || !musicBus || !sfxBus) return;
    const t = ctx.currentTime;
    musicBus.gain.setTargetAtTime(volumes.music * MUSIC_GAIN, t, 0.05);
    sfxBus.gain.setTargetAtTime(volumes.sfx * SFX_GAIN, t, 0.02);
  }

  function tone(freq: number, start: number, dur: number, type: OscillatorType, peak: number, bus: AudioNode, endFreq?: number): void {
    const c = ctx!;
    const osc = c.createOscillator();
    const env = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, start + dur);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(peak, start + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(env).connect(bus);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  function noiseBurst(start: number, dur: number, filterFreq: number, peak: number): void {
    const c = ctx!;
    if (!noise) {
      noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const src = c.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, start);
    filter.Q.value = 0.8;
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(peak, start + 0.15);
    env.gain.setValueAtTime(peak, start + dur - 0.3);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(filter).connect(env).connect(sfxBus!);
    src.start(start);
    src.stop(start + dur + 0.05);
  }

  const SOUNDS: Record<SoundName, (t: number) => void> = {
    // Ding-dong: two bell partials each.
    doorbell: (t) => {
      tone(1318.5, t, 0.7, 'sine', 0.5, sfxBus!);
      tone(2637, t, 0.35, 'sine', 0.12, sfxBus!);
      tone(1046.5, t + 0.28, 0.9, 'sine', 0.5, sfxBus!);
      tone(2093, t + 0.28, 0.4, 'sine', 0.12, sfxBus!);
    },
    // Machine hum plus a steam hiss.
    brew: (t) => {
      tone(110, t, 1.4, 'sawtooth', 0.05, sfxBus!);
      noiseBurst(t + 0.1, 1.3, 2600, 0.25);
    },
    // Coin "ka-ching".
    cash: (t) => {
      tone(1975.5, t, 0.12, 'square', 0.12, sfxBus!);
      tone(2637, t + 0.07, 0.35, 'triangle', 0.3, sfxBus!);
    },
    notify: (t) => {
      tone(659.25, t, 0.18, 'triangle', 0.3, sfxBus!);
      tone(987.77, t + 0.12, 0.3, 'triangle', 0.3, sfxBus!);
    },
    // Grumble: falling low sawtooth.
    angry: (t) => {
      tone(220, t, 0.45, 'sawtooth', 0.18, sfxBus!, 110);
      tone(233, t + 0.05, 0.45, 'sawtooth', 0.12, sfxBus!, 98);
    },
    // Rising C–E–G–C' arpeggio, the top note held with a soft octave shimmer.
    levelup: (t) => {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => tone(f, t + i * 0.09, i === notes.length - 1 ? 0.45 : 0.2, 'triangle', 0.32, sfxBus!));
      tone(2093, t + 0.27, 0.4, 'sine', 0.08, sfxBus!);
    },
    // Two-note bell, G then D, each with a faint upper partial.
    upgrade: (t) => {
      tone(783.99, t, 0.2, 'sine', 0.35, sfxBus!);
      tone(2351.97, t, 0.12, 'sine', 0.06, sfxBus!);
      tone(1174.66, t + 0.1, 0.25, 'sine', 0.35, sfxBus!);
      tone(3523.96, t + 0.1, 0.15, 'sine', 0.06, sfxBus!);
    },
  };

  function scheduleMusic(): void {
    if (!ctx || !musicBus || !musicOn) return;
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
        osc.connect(env).connect(musicBus);
        osc.start(nextBarAt);
        osc.stop(nextBarAt + BAR_S + 0.4);
      }
      // A soft bass root an octave down.
      tone(chord[0]! / 2, nextBarAt, BAR_S, 'sine', 0.3, musicBus);
      nextBarAt += BAR_S;
      bar += 1;
    }
  }

  function play(name: SoundName): void {
    if (!ctx || !sfxBus || !unlocked || ctx.state !== 'running' || volumes.sfx <= 0) return;
    const now = ctx.currentTime;
    if (now - (lastPlayed.get(name) ?? -Infinity) < MIN_GAP_S[name]) return;
    lastPlayed.set(name, now);
    SOUNDS[name](now + 0.01);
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
    if (ctx && unlocked && ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => undefined);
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
    musicBus = ctx.createGain();
    sfxBus = ctx.createGain();
    musicBus.gain.value = 0;
    sfxBus.gain.value = 0;
    musicBus.connect(ctx.destination);
    sfxBus.connect(ctx.destination);
    applyVolumes();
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
    },
    setVolumes(music, sfx) {
      volumes = { music, sfx };
      applyVolumes();
    },
    play,
    handleEvents(events) {
      for (const name of soundsForEvents(events)) play(name);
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
      unlocked = false;
    },
  };
}
