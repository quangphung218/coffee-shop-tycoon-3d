/** Instruments of the shop, and the loops of its room, computed as mono buffers. No files. */
export type Instrument = 'keys' | 'mallet' | 'bell' | 'cup' | 'coin' | 'steam' | 'tap' | 'talk' | 'rain';

/** In the order a visit needs them: the music starts at the first tap. */
export const INSTRUMENTS: readonly Instrument[] = ['keys', 'mallet', 'bell', 'cup', 'coin', 'steam', 'tap', 'talk', 'rain'];

const TAU = Math.PI * 2;
/** Samples a second, Hz: nothing above 12 kHz is needed, and it is half the memory of 48 kHz. */
const RATE = 24000;
/** The mallet and the piano sound C5 at speed 1; the bell and the coin an octave above. */
const C5_HZ = 523.25;

/** A tone that dies away: its pitch as a multiple of the strike's, its level and the time it takes to fall to 37%, s. */
type Tone = readonly [ratio: number, level: number, decay: number];

/** Adds one strike: a sum of dying tones. Each is a two-step recurrence, so a sample costs two products and no sin or exp. */
function strike(out: Float32Array, hz: number, tones: readonly Tone[], attack: number, at = 0, level = 1): void {
  const from = Math.floor(at * RATE);
  for (const [ratio, amp, decay] of tones) {
    const w = (TAU * hz * ratio) / RATE;
    const r = Math.exp(-1 / (decay * RATE));
    const a = 2 * r * Math.cos(w);
    const b = r * r;
    let y1 = 0;
    let y = amp * level * r * Math.sin(w);
    for (let i = from + 1; i < out.length; i++) {
      out[i]! += y * Math.min(1, (i - from) / (attack * RATE));
      const next = a * y - b * y1;
      y1 = y;
      y = next;
    }
  }
}

/** The end of a loop goes over into its start for this long, samples: no click where it repeats. */
const SEAM = 6000;
/** The talk: this many voices, computed for half the RATE and played at half speed. It has nothing above 6 kHz, so that is half the work. */
const TALK = { voices: 6, rate: RATE / 2 };

/** Numbers from 0 to 1, the same on every device: the loudness of a loop depends on them. */
function numbers(seed: number): () => number {
  // Seeds next to each other would give almost the same first number.
  let n = seed * 1e6;
  return () => ((n = (Math.imul(n, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
}

/** A resonance of the mouth at `hz`: feed it the voice, it gives the tone. */
function resonance(): { tune(hz: number, r: number): void; next(v: number): number } {
  let a = 0;
  let b = 0;
  let y1 = 0;
  let y2 = 0;
  return {
    tune(hz, r) {
      a = 2 * r * Math.cos((TAU * hz) / TALK.rate);
      b = r * r;
    },
    next(v) {
      const y = v + a * y1 - b * y2;
      y2 = y1;
      y1 = y;
      return y;
    },
  };
}

/** Adds one person who talks, with pauses and without words: a buzz through two resonances that move with each syllable. */
function talker(out: Float32Array, seed: number): void {
  const random = numbers(seed);
  const between = (from: number, to: number): number => from + random() * (to - from);
  const samples = (from: number, to: number): number => between(from, to) * TALK.rate;
  const low = resonance();
  const high = resonance();
  const pitch = between(105, 220);
  let glide = 1;
  let wave = 0;
  let loud = 0;
  let level = 0;
  /** Where the pause, the phrase and the syllable of now end. */
  let silentTo = samples(0, 1.5);
  let phraseTo = 0;
  let syllableTo = 0;
  for (let i = 0; i < out.length; i++) {
    if (phraseTo && i >= phraseTo) {
      phraseTo = 0;
      loud = 0;
      silentTo = i + samples(0.4, 2.2);
    } else if (!phraseTo && i >= silentTo) {
      phraseTo = i + samples(0.8, 3);
      syllableTo = i;
    }
    if (phraseTo && i >= syllableTo) {
      syllableTo = i + samples(0.13, 0.29);
      loud = between(0.35, 1);
      glide = between(0.9, 1.12);
      low.tune(between(300, 720), 0.985);
      high.tune(between(850, 1950), 0.97);
    }
    // A syllable opens fast and closes before the next one.
    const open = phraseTo && syllableTo - i > 0.045 * TALK.rate ? loud : 0.08 * loud;
    level += (open - level) * 0.004;
    wave += (pitch * glide) / TALK.rate;
    if (wave >= 1) wave -= 1;
    const voice = ((wave * 2 - 1) * 0.6 + (random() * 2 - 1) * 0.25) * 0.03;
    out[i]! += (low.next(voice) + high.next(voice) * 0.7) * level;
  }
}

/** Fades the last `seconds` to silence, so the end makes no click. */
function fadeOut(out: Float32Array, seconds: number): void {
  const n = Math.min(out.length, Math.floor(seconds * RATE));
  for (let i = 1; i <= n; i++) out[out.length - i]! *= (i - 1) / n;
}

interface Recipe {
  seconds: number;
  /** Highest sample once made. */
  peak: number;
  /** Plays round and round: its end goes over into its start. */
  loop?: true;
  /** Fills `out`; long work stops at each yield, so the page can draw between two parts. */
  make(out: Float32Array): void | Generator<void>;
}

const RECIPES: Record<Instrument, Recipe> = {
  // A wooden bar: the shop's own voice.
  mallet: { seconds: 1.1, peak: 0.8, make: (out) => strike(out, C5_HZ, [[1, 1, 0.32], [2, 0.12, 0.2], [3.93, 0.22, 0.07], [9.2, 0.04, 0.02]], 0.003) },
  // A small brass bell on the door, struck twice.
  bell: {
    seconds: 1.1,
    peak: 0.7,
    make(out) {
      strike(out, C5_HZ * 2, [[1, 1, 0.28], [2.42, 0.3, 0.12], [3.9, 0.08, 0.05]], 0.002);
      strike(out, C5_HZ * 2, [[1, 1, 0.24], [2.42, 0.3, 0.1]], 0.002, 0.11, 0.45);
    },
  },
  // A cup set on a saucer.
  cup: {
    seconds: 0.35,
    peak: 0.7,
    make(out) {
      strike(out, 1720, [[1, 1, 0.045], [1.73, 0.5, 0.03], [2.6, 0.18, 0.015]], 0.001);
      strike(out, 1905, [[1, 1, 0.035], [1.73, 0.4, 0.02]], 0.001, 0.055, 0.35);
    },
  },
  coin: {
    seconds: 0.4,
    peak: 0.7,
    make(out) {
      strike(out, C5_HZ * 2, [[1, 1, 0.09], [2.02, 0.35, 0.05], [3.4, 0.12, 0.02]], 0.001);
      strike(out, C5_HZ * 3, [[1, 1, 0.07], [2.02, 0.2, 0.03]], 0.001, 0.05, 0.5);
    },
  },
  // Milk under steam: air that gets darker as the milk warms.
  steam: {
    seconds: 1.5,
    peak: 0.7,
    make(out) {
      let low = 0;
      let high = 0;
      let wobble = 0;
      for (let i = 0; i < out.length; i++) {
        const k = i / out.length;
        low += (Math.random() * 2 - 1 - low) * (0.62 - 0.38 * k);
        high += (low - high) * 0.16;
        wobble += (Math.random() * 2 - 1 - wobble) * 0.004;
        out[i] = (low - high) * (1 + 5 * wobble) * Math.min(1, i / (0.12 * RATE)) * Math.pow(1 - k, 0.7);
      }
    },
  },
  // The brush of the rush music.
  tap: {
    seconds: 0.12,
    peak: 0.7,
    make(out) {
      let low = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / RATE;
        low += (Math.random() * 2 - 1 - low) * 0.35;
        out[i] = low * Math.exp(-t / 0.025) * Math.min(1, t / 0.004);
      }
    },
  },
  // A soft electric piano: a sine bent by itself, and a short tine two octaves up.
  keys: {
    seconds: 2.4,
    peak: 0.8,
    make(out) {
      for (let i = 0; i < out.length; i++) {
        const t = i / RATE;
        const p = TAU * C5_HZ * t;
        out[i] = Math.sin(p + (0.9 * Math.exp(-t / 0.35) + 0.25) * Math.sin(p)) * Math.exp(-t / 0.75) * Math.min(1, t / 0.006);
      }
      strike(out, C5_HZ * 4, [[1, 0.12, 0.06]], 0.006);
      fadeOut(out, 0.1);
    },
  },
  // Six people who talk, 9 s at half speed.
  talk: {
    seconds: 4.5,
    peak: 0.8,
    loop: true,
    *make(out) {
      for (let n = 0; n < TALK.voices; n++) {
        talker(out, 101 + n * 37);
        yield;
      }
    },
  },
  // Rain on the awning: soft air and single drops.
  rain: {
    seconds: 7,
    peak: 0.7,
    loop: true,
    *make(out) {
      const random = numbers(11);
      let low = 0;
      let slow = 0;
      for (let i = 0; i < out.length; i++) {
        low += (random() * 2 - 1 - low) * 0.3;
        slow += (low - slow) * 0.05;
        out[i] = (low - slow) * 0.5;
      }
      yield;
      for (let n = 0; n < 90; n++) {
        const from = Math.floor(random() * (out.length - 1000));
        const w = (TAU * (700 + random() * 1500)) / RATE;
        const level = 0.12 + random() * random() * 0.5;
        for (let i = 0; i < 900; i++) out[from + i]! += level * Math.exp(-i / 170) * Math.min(1, i / 12) * Math.sin(w * i);
      }
    },
  },
};

/** Computes one instrument; stops between two parts of a long one. */
export function* instrumentParts(ctx: BaseAudioContext, id: Instrument): Generator<void, AudioBuffer> {
  const { seconds, peak, loop, make } = RECIPES[id];
  const buffer = ctx.createBuffer(1, Math.floor(seconds * RATE), RATE);
  const out = buffer.getChannelData(0);
  if (loop) {
    const longer = new Float32Array(out.length + SEAM);
    const work = make(longer);
    if (work) yield* work;
    out.set(longer.subarray(0, out.length));
    for (let i = 0; i < SEAM; i++) out[i] = longer[i]! * Math.sqrt(i / SEAM) + longer[out.length + i]! * Math.sqrt(1 - i / SEAM);
  } else {
    make(out);
    fadeOut(out, 0.02);
  }
  let max = 0;
  for (const v of out) max = Math.max(max, Math.abs(v));
  if (max > 0) for (let i = 0; i < out.length; i++) out[i]! *= peak / max;
  return buffer;
}

/** The whole of one instrument now, in a few milliseconds: for a sound that comes before the idle time made it. */
export function makeInstrument(ctx: BaseAudioContext, id: Instrument): AudioBuffer {
  const work = instrumentParts(ctx, id);
  for (;;) {
    const part = work.next();
    if (part.done) return part.value;
  }
}
