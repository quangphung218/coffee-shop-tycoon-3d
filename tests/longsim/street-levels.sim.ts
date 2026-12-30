import { expect, it } from 'vitest';
import { cups, rowsOf, streetSuite } from './street-suite';

streetSuite('Easy and Hard', [['good', 'normal'], ['good', 'easy'], ['casual', 'easy'], ['good', 'hard'], ['casual', 'hard']], (plays) => {
  it('Easy gives at least the cups of Normal, Hard fewer', () => {
    for (const [from, to] of [[3, 6], [8, 12]] as const) {
      const normal = cups(rowsOf(plays('good'), from, to), 3);
      expect(cups(rowsOf(plays('good', 'easy'), from, to), 3)).toBeGreaterThanOrEqual(normal);
      expect(cups(rowsOf(plays('good', 'hard'), from, to), 3)).toBeLessThan(normal);
    }
    expect(cups(rowsOf(plays('casual', 'easy'), 3, 12), 1)).toBeGreaterThanOrEqual(0.9);
  });

  it('nobody goes bankrupt', () => {
    for (const [bot, difficulty] of [['good', 'easy'], ['casual', 'easy'], ['good', 'hard'], ['casual', 'hard']] as const) {
      expect(plays(bot, difficulty).runs.filter((r) => r.bankruptDay), `${bot}, ${difficulty}`).toEqual([]);
    }
  });
});
