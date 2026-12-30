import { expect, it } from 'vitest';
import { STORY_KEYS, cups, rowsOf, shareError, streetSuite } from './street-suite';

streetSuite('Easy and Hard', [['good', 'normal'], ['good', 'easy'], ['casual', 'easy'], ['good', 'hard'], ['casual', 'hard']], (plays) => {
  it('Easy gives at least the cups of Normal, Hard fewer', () => {
    for (const [from, to] of [[3, 6], [8, 12]] as const) {
      const normal = cups(rowsOf(plays('good'), from, to), 3);
      expect(cups(rowsOf(plays('good', 'easy'), from, to), 3)).toBeGreaterThanOrEqual(normal);
      expect(cups(rowsOf(plays('good', 'hard'), from, to), 3)).toBeLessThan(normal);
    }
    expect(cups(rowsOf(plays('casual', 'easy'), 3, 12), 1)).toBeGreaterThanOrEqual(0.9);
  });

  it('Easy gives at least the 3-cup weeks of Normal, and Normal those of Hard, over weeks 3-12', () => {
    const share = (difficulty: 'easy' | 'normal' | 'hard') => cups(rowsOf(plays('good', difficulty), 3, 12), 3);
    expect(share('easy')).toBeGreaterThanOrEqual(share('normal'));
    expect(share('normal')).toBeGreaterThanOrEqual(share('hard'));
  });

  it('Hard is no easier than Normal with any story or pair, within the error of the measurement', () => {
    for (const key of STORY_KEYS) {
      const [normal, hard] = (['normal', 'hard'] as const).map((difficulty) => rowsOf(plays('good', difficulty), 3, 12, (r) => r.key === key));
      const [a, b] = [cups(normal!, 3), cups(hard!, 3)];
      // One-sided, 95%.
      expect.soft(b - a, key).toBeLessThanOrEqual(1.64 * shareError(a, normal!.length, b, hard!.length));
    }
  });

  it('casual player on Hard: no cup in less than 22% of weeks 3-6', () => {
    expect(1 - cups(rowsOf(plays('casual', 'hard'), 3, 6), 1)).toBeLessThan(0.22);
  });

  it('nobody goes bankrupt', () => {
    for (const [bot, difficulty] of [['good', 'easy'], ['casual', 'easy'], ['good', 'hard'], ['casual', 'hard']] as const) {
      expect(plays(bot, difficulty).runs.filter((r) => r.bankruptDay), `${bot}, ${difficulty}`).toEqual([]);
    }
  });
});
