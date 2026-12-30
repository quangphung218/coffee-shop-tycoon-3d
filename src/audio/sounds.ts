import type { SoundName } from './cues';
import type { Instrument } from './instruments';

/**
 * The short sounds of the shop, written as notes for its instruments (#276).
 * All are in C major, and three notes, G A C, are the shop's own.
 */

/** One note or strike at `at` (context time, s), `semitones` from the instrument's own pitch. `pan` is -1 (left) to 1; `seconds` ends it early. */
export type Hit = (id: Instrument, at: number, semitones: number, level: number, pan?: number, seconds?: number) => void;

/** Plays a sound at `t`; returns how long the music stays down for it, s, or nothing. `cups` is for the week cup only. */
type Sound = (hit: Hit, t: number, cups: number) => number | void;

/** Notes as MIDI numbers: C5 is 72. */
export const C5 = 72;
/** The shop's own notes: G4 A4 C5. */
const SHOP = [67, 69, 72] as const;
/** Notes of the door: G5 A5 B5 D6, from the bell's C6. */
const DOOR = [-5, -3, -1, 2] as const;
/** Coins that follow each other climb these steps from G5, then start again. */
const COIN_STEPS = [0, 2, 4, 7, 9] as const;
/** A coin this long after the last one starts from the bottom, s. */
const COIN_RUN_S = 4;
/** Each cup of the week: how far the shop's notes go up, and its chord: C, F, then C again from its G (G4 C5 E5). */
const WEEK_CUPS = [
  { up: 0, chord: [60, 64, 67] },
  { up: 5, chord: [65, 69, 72] },
  { up: 12, chord: [67, 72, 76] },
] as const;
const WEEK_CUP_S = 0.75;

/** A change of at most `amount` up or down. */
export const vary = (amount: number): number => (Math.random() * 2 - 1) * amount;
/** A change of speed of at most `share`, in semitones. */
export const varySpeed = (share: number): number => 12 * Math.log2(1 + vary(share));

/** Notes one after the other, each a little louder and further to the right than the last. */
function run(hit: Hit, notes: readonly number[], t: number, gap: number, level: number, id: Instrument = 'mallet'): void {
  notes.forEach((n, i) => hit(id, t + i * gap, n - C5, level * (0.85 + (0.15 * i) / notes.length), (i - notes.length / 2) * 0.08));
}

/** The table of sounds, with what the door and the coin remember between two of theirs. */
export function createSounds(): Record<SoundName, Sound> {
  let door = 0;
  let coins = 0;
  let lastCoin = -Infinity;
  return {
    doorbell(hit, t) {
      const others = DOOR.filter((n) => n !== door);
      door = others[Math.floor(Math.random() * others.length)]!;
      hit('bell', t, door, 0.2, -0.35);
    },
    steam: (hit, t) => hit('steam', t, varySpeed(0.14), 0.13, 0.25),
    cup: (hit, t) => hit('cup', t, varySpeed(0.1), 0.22, vary(0.5)),
    coin(hit, t) {
      coins = t - lastCoin < COIN_RUN_S ? coins + 1 : 0;
      lastCoin = t;
      hit('coin', t, COIN_STEPS[coins % COIN_STEPS.length]! - 5, 0.2, 0.15);
    },
    good: (hit, t) => run(hit, SHOP, t, 0.12, 0.34),
    angry: (hit, t) => run(hit, [63, 60], t, 0.17, 0.36),
    notify: (hit, t) => run(hit, [67, 67], t, 0.13, 0.26),
    open(hit, t) {
      hit('bell', t, -5, 0.3, -0.35);
      run(hit, [67, 69, 72, 76], t + 0.25, 0.14, 0.34);
    },
    close(hit, t) {
      run(hit, [76, 72, 69, 67], t, 0.2, 0.32);
      run(hit, [55, 60, 64], t + 0.85, 0.05, 0.22, 'keys');
      return 1.6;
    },
    gift(hit, t) {
      run(hit, [67, 69, 72, 79], t, 0.13, 0.34);
      hit('bell', t + 0.55, 0, 0.12, 0.2);
    },
    upgrade: (hit, t) => run(hit, [67, 74], t, 0.1, 0.34),
    levelup(hit, t) {
      run(hit, [67, 69, 72, 76, 79, 84], t, 0.1, 0.38);
      run(hit, [55, 60, 64, 67], t + 0.6, 0.03, 0.26, 'keys');
      return 2.2;
    },
    // Each cup is set on the table and answers with the shop's notes, higher than the last.
    week(hit, t, cups) {
      const won = WEEK_CUPS.slice(0, cups);
      won.forEach(({ up, chord }, i) => {
        const at = t + 0.1 + i * WEEK_CUP_S;
        hit('cup', at, 12 * Math.log2(0.92 + i * 0.08), 0.34, (i - 1) * 0.3);
        run(hit, SHOP.map((n) => n + up), at + 0.08, 0.1, 0.34 + i * 0.03);
        run(hit, chord, at + 0.28, 0.02, 0.26, 'keys');
      });
      if (won.length === 3) run(hit, [72, 76, 79, 84], t + 2.45, 0.07, 0.36);
      if (won.length === 0) run(hit, [60, 64, 67], t + 0.1, 0.12, 0.28, 'keys');
      return 1.4 + won.length * 0.9;
    },
  };
}
