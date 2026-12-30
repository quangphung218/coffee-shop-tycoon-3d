import { describe, expect, it } from 'vitest';
import type { ShopNow } from '../../src/audio';
import { barSeconds, createComposer, moodOf, type Mood, type Note } from '../../src/audio/music';
import { shopNow } from '../../src/game';
import { step, dispatch } from '../../src/sim/index';
import { createNewGame } from '../../src/sim/state';

/** #276, part 3: which music plays when, and the tune of each group of 8 bars. */

const MOODS: readonly Mood[] = ['morning', 'day', 'rush', 'evening', 'rain', 'rest'];
const SHOP: ShopNow = { guests: 3, skipping: false, phase: 'opening', minute: 480, rain: false, paused: false };
const at = (hour: number, change: Partial<ShopNow> = {}): Mood => moodOf({ ...SHOP, minute: hour * 60, ...change });

describe('the kind of music', () => {
  it('follows the hour', () => {
    expect([7, 9.98, 10, 17.48, 17.5, 20.5].map((h) => at(h))).toEqual(['morning', 'morning', 'day', 'day', 'evening', 'evening']);
    expect(at(20.5, { phase: 'closing' })).toBe('evening');
  });

  it('follows the rush until the evening, also in the rain', () => {
    expect([11, 17.25].map((h) => at(h, { phase: 'peak' }))).toEqual(['rush', 'rush']);
    expect(at(11, { phase: 'peak', rain: true })).toBe('rush');
    expect(at(18, { phase: 'peak' })).toBe('evening');
  });

  it('follows the rain outside the rush, and on a rainy evening', () => {
    expect([8, 14, 18, 20.5].map((h) => at(h, { rain: true }))).toEqual(['rain', 'rain', 'rain', 'rain']);
    expect(at(18, { rain: true, phase: 'peak' })).toBe('rain');
  });

  it('rests on the menu, before and after the day, on a pause and in a skip', () => {
    expect(moodOf(null)).toBe('rest');
    for (const change of [{ phase: 'preparation' }, { phase: 'report' }, { paused: true }, { skipping: true }] as const)
      for (const more of [{}, { rain: true }] as const) expect(at(11, { phase: 'peak', ...change, ...more }), JSON.stringify(change)).toBe('rest');
  });

  it('goes through a played day in order', () => {
    const state = createNewGame('Quán', 'normal', 7);
    state.weather = 'sunny';
    const heard: Mood[] = [];
    const listen = (): void => {
      const mood = moodOf(shopNow(state, false));
      if (mood !== heard.at(-1)) heard.push(mood);
    };
    listen();
    dispatch(state, { type: 'start_day' });
    state.weather = 'sunny';
    while (state.phase !== 'report') {
      listen();
      step(state, 1);
      state.events = [];
    }
    listen();
    expect(heard).toEqual(['rest', 'morning', 'day', 'rush', 'day', 'rush', 'evening', 'rest']);
  });
});

/** The same numbers in every run. */
function numbers(seed: number): () => number {
  let n = seed;
  return () => (n = (n * 48271) % 2147483647) / 2147483647;
}
/** `count` groups of 8 bars of `mood`, each as the text of its tune alone. */
function groups(mood: Mood, random: () => number, count: number): string[] {
  const next = createComposer(random);
  return Array.from({ length: count }, () => JSON.stringify(Array.from({ length: 8 }, () => tuneIn(mood, next(mood)))));
}
/** The tune is written last in a bar, after the chord, the bass and the brush. */
function tuneIn(mood: Mood, notes: Note[]): [number, number][] {
  return notes.slice(BACKING[mood]).map((n) => [n.at, n.midi]);
}
/** Notes of one bar without its tune: 3 for each hit of the chord, the bass, 4 of the brush. */
const BACKING: Record<Mood, number> = { morning: 4, day: 8, rush: 17, evening: 7, rain: 4, rest: 4 };

describe('the tune', () => {
  const EMPTY = JSON.stringify(Array.from({ length: 8 }, () => []));

  for (const mood of MOODS) {
    it(`${mood}: two groups of 8 bars one after the other are never the same`, () => {
      for (let seed = 1; seed <= 40; seed++) {
        const all = groups(mood, numbers(seed), 50);
        all.forEach((g, i) => expect(g === all[i - 1], `seed ${seed}, group ${i}`).toBe(false));
      }
    });
  }

  it('not even when the random numbers are all the same', () => {
    for (const mood of MOODS)
      for (const n of [0, 0.3, 0.5, 0.9999]) {
        const all = groups(mood, () => n, 6);
        all.forEach((g, i) => expect(g === all[i - 1], `${mood}, ${n}`).toBe(false));
      }
  });

  it('is left out of about 45% of the groups that follow one with a tune, never two times in a row', () => {
    const all = groups('day', numbers(5), 4000).map((g) => g === EMPTY);
    const after = all.filter((_, i) => i > 0 && !all[i - 1]);
    expect(after.filter(Boolean).length / after.length).toBeCloseTo(0.45, 1);
    expect(all.some((empty, i) => empty && all[i - 1])).toBe(false);
  });

  it('repeats the rhythm of bars 1 and 2 in 5 and 6, leaves 4 and 8 free, and stays on its seven notes', () => {
    const notes = new Set<number>();
    for (const g of groups('rush', numbers(9), 200)) {
      const bars = JSON.parse(g) as [number, number][][];
      const beats = bars.map((b) => b.map(([beat]) => beat));
      expect([beats[4], beats[5]]).toEqual([beats[0], beats[1]]);
      expect([bars[3], bars[7]]).toEqual([[], []]);
      bars.flat().forEach(([, midi]) => notes.add(midi));
    }
    expect([...notes].sort()).toEqual([67, 69, 72, 74, 76, 79, 81]);
  });
});

describe('the bars', () => {
  it('last as long as in the table of #276', () => {
    expect(MOODS.map((m) => +(barSeconds(m) * 8).toFixed(1))).toEqual([23.4, 21.3, 18.5, 26.7, 29.1, 29.1]);
  });

  it('stay in C major, inside their four beats, at the levels of #276', () => {
    for (const mood of MOODS) {
      const next = createComposer(numbers(3));
      for (let bar = 0; bar < 64; bar++) {
        const notes = next(mood);
        for (const n of notes) {
          expect([0, 2, 4, 5, 7, 9, 11], `${mood}: ${n.midi}`).toContain(n.midi % 12);
          expect(n.at).toBeGreaterThanOrEqual(0);
          expect(n.at).toBeLessThan(4);
          expect(n.level).toBeLessThan(0.34 * 1.1 + 1e-9);
        }
        for (const n of notes.slice(BACKING[mood])) {
          expect(n.level).toBeGreaterThanOrEqual(0.24);
          expect(n.level).toBeLessThanOrEqual(0.32);
        }
        expect(notes.some((n) => n.id === 'tap')).toBe(mood === 'rush');
      }
    }
  });

  it('go through the chords of the table of #276', () => {
    const CHORDS: Record<Mood, string> = {
      morning: 'Cmaj7 Am7 Fmaj7 G6 Em7 Am7 Dm7 G7',
      day: 'Fmaj7 Em7 Am7 C6 Dm7 G7 Cmaj7 Am7',
      rush: 'Fmaj7 G6 Em7 Am7 Dm7 G7 Cmaj7 C6',
      evening: 'Fmaj7 Em7 Dm9 Cmaj7 Am9 Dm7 G7 C6',
      rain: 'Am9 Fmaj7 Cmaj7 Em7 Dm9 Am9 Fmaj7 G6',
      rest: 'Cmaj7 Fmaj7 Am9 G6 Cmaj7 Fmaj7 Am9 G6',
    };
    /** Notes of each, from the bass up. */
    const NOTES: Record<string, string> = {
      Cmaj7: 'C3 B3 E4 G4', C6: 'C3 A3 E4 G4', Dm7: 'D3 C4 F4 A4', Dm9: 'D3 C4 E4 F4', Em7: 'E3 B3 D4 G4',
      Fmaj7: 'F3 C4 E4 A4', G6: 'G3 B3 D4 E4', G7: 'G3 B3 F4 A4', Am7: 'A3 C4 E4 G4', Am9: 'A3 B3 C4 E4',
    };
    const name = (midi: number): string => `${'C C# D D# E F F# G G# A A# B'.split(' ')[midi % 12]}${Math.floor(midi / 12) - 1}`;
    for (const mood of Object.keys(CHORDS) as Mood[]) {
      // Never a tune note in the first beat: 0.99 is over every chance, and the one note that a tune must have comes later.
      const next = createComposer(() => 0.99);
      const chords = Array.from({ length: 8 }, () => {
        const first = next(mood).filter((n) => n.id === 'keys' && n.at < 0.05 + 0.75);
        const low = first.reduce((a, b) => (b.midi < a.midi ? b : a)).midi;
        const played = [low, ...first.filter((n) => n.midi !== low && n.level > 0.32).map((n) => n.midi)];
        return played.map(name).join(' ');
      });
      expect(chords, mood).toEqual(CHORDS[mood].split(' ').map((c) => NOTES[c]));
    }
  });

  it('a new kind of music starts from its first chord, with a tune', () => {
    const next = createComposer(numbers(3));
    for (let i = 0; i < 5; i++) next('day');
    // Fmaj7: its root F3 is the bass.
    const first = next('rush');
    expect(first.some((n) => n.midi === 53)).toBe(true);
    const bars = [first, ...Array.from({ length: 7 }, () => next('rush'))];
    expect(bars.flatMap((b) => tuneIn('rush', b)).length).toBeGreaterThan(0);
  });
});
