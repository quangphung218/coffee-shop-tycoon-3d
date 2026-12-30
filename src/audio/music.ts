import type { ShopNow } from './cues';
import type { Instrument } from './instruments';

/**
 * The music of the shop, written bar by bar: which kind the shop asks for, its
 * chords, and a new tune for each group of 8 bars (#276). Pure: no Web Audio
 * here. All of it is in C major or A minor, so the shop's own notes (G A C)
 * fit over every chord.
 */

export type Mood = 'morning' | 'day' | 'rush' | 'evening' | 'rain' | 'rest';

export interface Note {
  id: Instrument;
  /** Beats from the start of the bar. */
  at: number;
  /** C5 is 72. */
  midi: number;
  level: number;
}

interface Style {
  bpm: number;
  /** One a bar, the bass first. */
  chords: readonly (readonly number[])[];
  /** Beats on which the chord is played, and the beats it takes to spread its notes. */
  hits: readonly number[];
  spread: number;
  /** Beats of the bass; none: the root sounds with the chord. */
  bass: readonly number[];
  brush?: true;
  /** Beats where the tune may have a note, and the chance of each. */
  slots: readonly number[];
  tune: number;
}

const C6 = [48, 57, 64, 67];
const CMAJ7 = [48, 59, 64, 67];
const DM7 = [50, 60, 65, 69];
const DM9 = [50, 60, 64, 65];
const EM7 = [52, 59, 62, 67];
const FMAJ7 = [53, 60, 64, 69];
const G6 = [55, 59, 62, 64];
const G7 = [55, 59, 65, 69];
const AM7 = [57, 60, 64, 67];
const AM9 = [57, 59, 60, 64];

const STYLES: Record<Mood, Style> = {
  morning: { bpm: 82, chords: [CMAJ7, AM7, FMAJ7, G6, EM7, AM7, DM7, G7], hits: [0], spread: 0.5, bass: [], slots: [1, 2, 2.5, 3, 3.5], tune: 0.42 },
  day: { bpm: 90, chords: [FMAJ7, EM7, AM7, C6, DM7, G7, CMAJ7, AM7], hits: [0, 2.5], spread: 0.12, bass: [0, 2.5], slots: [0.5, 1, 1.5, 2, 3, 3.5], tune: 0.45 },
  rush: { bpm: 104, chords: [FMAJ7, G6, EM7, AM7, DM7, G7, CMAJ7, C6], hits: [0, 1.5, 3], spread: 0.04, bass: [0, 1.5, 2, 3.5], brush: true, slots: [0.5, 1, 1.5, 2, 2.5, 3.5], tune: 0.5 },
  evening: { bpm: 72, chords: [FMAJ7, EM7, DM9, CMAJ7, AM9, DM7, G7, C6], hits: [0, 2.66], spread: 0.35, bass: [0], slots: [0.66, 1, 1.66, 2, 3, 3.66], tune: 0.38 },
  rain: { bpm: 66, chords: [AM9, FMAJ7, CMAJ7, EM7, DM9, AM9, FMAJ7, G6], hits: [0], spread: 0.75, bass: [0], slots: [1, 2, 2.5, 3], tune: 0.3 },
  rest: { bpm: 66, chords: [CMAJ7, FMAJ7, AM9, G6], hits: [0], spread: 0.6, bass: [], slots: [2, 3], tune: 0.16 },
};

/** Notes of the tune: G4 A4 C5 D5 E5 G5 A5. */
const TUNE = [67, 69, 72, 74, 76, 79, 81] as const;
const MIDDLE = 3;
/** Bars that share one tune. */
const GROUP = 8;
/** Chance that the group after a tune has none, so the room is heard. */
const NO_TUNE = 0.45;
const DAY_FROM = 10 * 60;
const EVENING_FROM = 17 * 60 + 30;
const BEATS = 4;

/** The kind of music for the shop now; null on the main menu. A skip plays that of the report, where it ends. */
export function moodOf(shop: ShopNow | null): Mood {
  if (!shop || shop.paused || shop.skipping || shop.phase === 'preparation' || shop.phase === 'report') return 'rest';
  const evening = shop.minute >= EVENING_FROM;
  const rush = shop.phase === 'peak' && !evening;
  if (rush) return 'rush';
  if (shop.rain) return 'rain';
  if (evening) return 'evening';
  return shop.minute < DAY_FROM ? 'morning' : 'day';
}

export const beatSeconds = (mood: Mood): number => 60 / STYLES[mood].bpm;
export const barSeconds = (mood: Mood): number => BEATS * beatSeconds(mood);

/** A note of the tune before it has a pitch: its beat, and how many steps of TUNE it moves. */
interface Step {
  at: number;
  move: number;
}
type TuneNote = Pick<Note, 'at' | 'midi'>;

/** Writes one bar after another, each call the next one. `random` is the audio's own, never the sim's. */
export function createComposer(random: () => number): (mood: Mood) => Note[] {
  let bar = 0;
  let mood: Mood | null = null;
  /** The tune of this group, bar by bar; empty for a group without one. */
  let tune: TuneNote[][] = [];
  /** The last tune played. */
  let before = '';

  const phrase = (style: Style): Step[] => style.slots.filter(() => random() < style.tune).map((at) => ({ at, move: Math.round((random() - 0.5) * 4) }));

  /** Gives the steps their notes. Two bars start near the middle; bar 5 goes on from bar 3, so the repeat is not note for note. */
  function pitched(steps: readonly Step[][]): TuneNote[][] {
    let note = MIDDLE;
    return steps.map((inBar, i) => {
      if (i % 2 === 0 && i !== 4) note = MIDDLE;
      return inBar.map(({ at, move }) => {
        note = Math.max(0, Math.min(TUNE.length - 1, note + move));
        return { at, midi: TUNE[note]! };
      });
    });
  }

  /** A tune with at least one note, never that of the group before. Bars 5 and 6 repeat 1 and 2; 4 and 8 are free. */
  function newTune(style: Style): TuneNote[][] {
    const [a, b, c, d] = [phrase(style), phrase(style), phrase(style), phrase(style)];
    if (![a, b, c, d].some((p) => p.length > 0)) a.push({ at: style.slots[0]!, move: 0 });
    const steps = [a, b, c, [], a, b, d, []];
    if (JSON.stringify(pitched(steps)) === before) {
      const first = steps.find((p) => p.length > 0)![0]!;
      first.move = first.move === 2 ? 1 : first.move + 1;
    }
    const notes = pitched(steps);
    before = JSON.stringify(notes);
    return notes;
  }

  return (now) => {
    const style = STYLES[now];
    const changed = now !== mood;
    if (changed) bar = 0;
    mood = now;
    const inGroup = bar % GROUP;
    if (inGroup === 0) tune = !changed && tune.length > 0 && random() < NO_TUNE ? [] : newTune(style);
    const [root, ...upper] = style.chords[bar % style.chords.length]! as [number, ...number[]];
    const notes: Note[] = [];
    const keys = (at: number, midi: number, level: number): void => void notes.push({ id: 'keys', at, midi, level });
    style.hits.forEach((at, h) => upper.forEach((midi, i) => keys(at + (i * style.spread) / upper.length + random() * 0.02, midi, (h === 0 ? 0.34 : 0.22) * (0.9 + random() * 0.2))));
    // A quiet bass: a phone speaker plays nothing this low, and headphones do not need more.
    if (style.bass.length === 0) keys(0, root, 0.2);
    style.bass.forEach((at, i) => keys(at, i % 2 ? root + 7 : root, i === 0 ? 0.25 : 0.17));
    if (style.brush) for (const at of [1, 2, 3, 3.5]) notes.push({ id: 'tap', at, midi: 72, level: at === 3.5 ? 0.05 : 0.09 });
    for (const { at, midi } of tune[inGroup] ?? []) keys(at, midi, 0.24 + random() * 0.08);
    bar += 1;
    return notes;
  };
}
