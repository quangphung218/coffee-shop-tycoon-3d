import { describe, expect, it } from 'vitest';
import { QR_MAX_BYTES, dataCodewords, encodeQr } from '../../src/ui/core/qr';

// #176: the QR code of Chuyển sang máy khác, drawn by the game (no package).

/**
 * 'Quán Cà Phê ☕ ngày 30' as encodeQr draws it. Chrome 159's BarcodeDetector
 * read this exact matrix back to the same text on 2026-12-16, as it did codes
 * of 1–2,850 bytes up to version 40.
 */
const GOLDEN = [
  '#######.#.#.#.##..#######',
  '#.....#..####..#..#.....#',
  '#.###.#.###..##.#.#.###.#',
  '#.###.#.###.##..#.#.###.#',
  '#.###.#.#..##.#...#.###.#',
  '#.....#...##.#.##.#.....#',
  '#######.#.#.#.#.#.#######',
  '..........#.#.##.........',
  '####..#.#.##..#.##..###.#',
  '##..#..#..#.##..#....#..#',
  '#..#.###.###.#.#.#..###.#',
  '##.##...###..#..#..#...#.',
  '###...##.##..###.##.#####',
  '.##.....#.....##........#',
  '.###..#...#.#.#.#...####.',
  '#...##.########...#....##',
  '....#.#..#.##..######.##.',
  '........####.#..#...##.#.',
  '#######..##.##..#.#.#####',
  '#.....#..#.#.#..#...#...#',
  '#.###.#...#....######...#',
  '#.###.#.#..##...###..#.##',
  '#.###.#.##.##.#..###...#.',
  '#.....#.###..#..#.#.###..',
  '#######.#..#.##.#.#..#.##',
];

describe('#176 encodeQr', () => {
  it('holds what ISO/IEC 18004 says a version holds in byte mode', () => {
    // [version, level 0–3 = L M Q H, bytes] from the standard's capacity table.
    const table: [number, number, number][] = [
      [1, 0, 17], [1, 1, 14], [1, 2, 11], [1, 3, 7],
      [2, 0, 32], [2, 3, 14], [10, 0, 271], [10, 1, 213], [10, 2, 151], [10, 3, 119],
      [40, 0, 2953], [40, 1, 2331], [40, 2, 1663], [40, 3, 1273],
    ];
    for (const [ver, level, bytes] of table) expect(Math.floor((dataCodewords(ver, level) * 8 - 4 - (ver <= 9 ? 8 : 16)) / 8), `v${ver} level ${level}`).toBe(bytes);
  });

  it('picks the smallest version, then the highest level that still fits it', () => {
    expect(encodeQr('x'.repeat(17))).toMatchObject({ version: 1, level: 'L' });
    expect(encodeQr('x'.repeat(7))).toMatchObject({ version: 1, level: 'H' });
    expect(encodeQr('x'.repeat(18))).toMatchObject({ version: 2 });
    expect(encodeQr('x'.repeat(QR_MAX_BYTES))).toMatchObject({ version: 40, level: 'L', size: 177 });
  });

  it('counts UTF-8 bytes, and gives null past QR_MAX_BYTES', () => {
    expect(encodeQr('x'.repeat(QR_MAX_BYTES + 1))).toBeNull();
    expect(encodeQr('ă'.repeat(1477))).toBeNull();
    expect(encodeQr('ă'.repeat(1476))).not.toBeNull();
  });

  it('draws the finder patterns, the timing lines and the dark module', () => {
    for (const text of ['a', 'x'.repeat(500), 'x'.repeat(QR_MAX_BYTES)]) {
      const { size, modules: m } = encodeQr(text)!;
      for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]] as const) {
        for (let d = -3; d <= 3; d++) {
          expect(m[cy - 3]![cx + d]).toBe(true);
          expect(m[cy + d]![cx - 2]).toBe(Math.abs(d) === 3);
        }
        expect(m[cy]![cx]).toBe(true);
      }
      for (let i = 8; i < size - 8; i++) expect(m[6]![i]).toBe(i % 2 === 0);
      expect(m[size - 8]![8]).toBe(true);
    }
  });

  it('gives the matrix a camera reads back (golden)', () => {
    const qr = encodeQr('Quán Cà Phê ☕ ngày 30')!;
    expect(qr.modules.map((r) => r.map((b) => (b ? '#' : '.')).join(''))).toEqual(GOLDEN);
  });
});
