import { describe, expect, it } from 'vitest';
import notes from '../../src/data/player-notes.json';
import pkg from '../../package.json';
import { STREET_STORIES } from '../../src/sim/data/street';
import { releaseNotes } from '../../scripts/release.mjs';
import { newestLines, NOTES_SHOWN } from '../../src/ui/core/playerNotes';

// #265: the lines a player reads before taking a new version.

/** Longest line, in characters. */
const MAX_LENGTH = 45;
const numbers = (v: string): number[] => v.split('.').map(Number);
const newer = (a: string, b: string): boolean => {
  const [x, y] = [numbers(a), numbers(b)];
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i]! > y[i]!;
};

describe('src/data/player-notes.json', () => {
  it.each(notes.map((n) => [n.version, n] as const))('%s: one line or more in both languages, at most 45 characters', (_version, note) => {
    expect(Object.keys(note).sort()).toEqual(['en', 'version', 'vi']);
    expect(note.vi.length).toBeGreaterThan(0);
    expect(note.en).toHaveLength(note.vi.length);
    for (const line of [...note.vi, ...note.en]) {
      expect(line.normalize('NFC')).toBe(line);
      expect(line.trim()).toBe(line);
      expect(line).not.toBe('');
      expect([...line].length, line).toBeLessThanOrEqual(MAX_LENGTH);
      // A commit line is not for players.
      expect(line).not.toMatch(/^\w+(\([^)]*\))?: /);
    }
  });

  it('newest version first, each once; "next" only at the top, nothing above the version of the game', () => {
    const versions = notes.map((n) => n.version);
    const released = versions[0] === 'next' ? versions.slice(1) : versions;
    for (const v of released) expect(v).toMatch(/^\d+\.\d+\.\d+$/);
    released.slice(1).forEach((v, i) => expect(newer(released[i]!, v), `${released[i]} before ${v}`).toBe(true));
    expect(newer(released[0]!, pkg.version)).toBe(false);
  });

  // release.mjs renames "next" to its version (#268): from then on the lines are history, and the rule stays green.
  it.each([
    ['now', JSON.stringify(notes)],
    ['after the next release', releaseNotes(JSON.stringify(notes), '99.0.0')],
  ])('%s: "next" tells of the street stories only while their switch is on (#268)', (_when, text) => {
    const aboutStories = (line: string): boolean => /phố.*chuyện|chuyện.*phố/i.test(line) || /street.*stor(y|ies)|stor(y|ies).*street/i.test(line);
    const all = JSON.parse(text) as typeof notes;
    // The lines of 0.62.0 and 0.63.0 have one of the two words each.
    const older = all.filter((n) => ['0.62.0', '0.63.0'].includes(n.version));
    expect(older).toHaveLength(2);
    expect(older.flatMap((n) => [...n.vi, ...n.en]).filter(aboutStories)).toEqual([]);
    const next = all.find((n) => n.version === 'next');
    if ([...(next?.vi ?? []), ...(next?.en ?? [])].some(aboutStories)) expect(STREET_STORIES).toBe(true);
  });
});

describe('newestLines', () => {
  const list = [
    { version: 'next', vi: ['n'], en: ['N'] },
    { version: '0.10.0', vi: ['d'], en: ['D'] },
    { version: '0.9.1', vi: ['b', 'c'], en: ['B', 'C'] },
    { version: '0.9.0', vi: ['a'], en: ['A'] },
  ];

  it('the three newest lines after the version of the page, those of every missed version', () => {
    expect(newestLines(list, '0.9.0', 'vi')).toEqual(['n', 'd', 'b']);
    expect(newestLines(list.slice(1), '0.9.0', 'en')).toEqual(['D', 'B', 'C']);
    expect(newestLines([...list].reverse(), '0.9.1', 'vi')).toEqual(['n', 'd']);
    expect(newestLines(list.slice(1), '0.10.0', 'vi')).toEqual([]);
    expect(newestLines(notes, '0.0.1', 'vi')).toHaveLength(NOTES_SHOWN);
  });

  it.each([undefined, null, true, 'x', {}, [null, 1, 'a', {}, { version: '9' }, { version: '9.0.0' }, { version: '9.0.0', vi: 'x' }, { version: '9.0.0', vi: [1, null, ''] }]])('an answer that is no list of notes (%j) gives no line', (answer) => {
    expect(newestLines(answer, '0.1.0', 'vi')).toEqual([]);
  });

  it('a page without a readable version gets no line', () => {
    expect(newestLines(list, 'dev', 'vi')).toEqual([]);
  });
});
