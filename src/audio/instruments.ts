/** Instruments of the shop, computed as short mono buffers. No files. */
export type Instrument = 'keys' | 'mallet' | 'bell' | 'cup' | 'coin' | 'steam' | 'tap';

/** In the order a visit needs them: the music starts at the first tap. */
export const INSTRUMENTS: readonly Instrument[] = ['keys', 'mallet', 'bell', 'cup', 'coin', 'steam', 'tap'];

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

/** Fades the last `seconds` to silence, so the end makes no click. */
function fadeOut(out: Float32Array, seconds: number): void {
  const n = Math.min(out.length, Math.floor(seconds * RATE));
  for (let i = 1; i <= n; i++) out[out.length - i]! *= (i - 1) / n;
}

interface Recipe {
  seconds: number;
  /** Highest sample once made. */
  peak: number;
  make(out: Float32Array): void;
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
};

/** Computes one instrument, in a few milliseconds. */
export function makeInstrument(ctx: BaseAudioContext, id: Instrument): AudioBuffer {
  const { seconds, peak, make } = RECIPES[id];
  const buffer = ctx.createBuffer(1, Math.floor(seconds * RATE), RATE);
  const out = buffer.getChannelData(0);
  make(out);
  fadeOut(out, 0.02);
  let max = 0;
  for (const v of out) max = Math.max(max, Math.abs(v));
  if (max > 0) for (let i = 0; i < out.length; i++) out[i]! *= peak / max;
  return buffer;
}
