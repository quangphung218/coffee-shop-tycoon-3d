import { expect, it } from 'vitest';
import { cups, rowsOf, streetSuite } from './street-suite';

const TRICKS = ['leave', 'dismiss', 'save_monday', 'save_tuesday'];

streetSuite('tricks on the goal', [['good', 'normal'], ...TRICKS.map((bot) => [bot, 'normal'] as const)], (plays) => {
  it('none gives 3 cups in 5 points more of the weeks', () => {
    for (const [from, to] of [[3, 6], [8, 12], [3, 12]] as const) {
      const good = cups(rowsOf(plays('good'), from, to), 3);
      for (const trick of TRICKS) expect(cups(rowsOf(plays(trick), from, to), 3) - good, `${trick}, weeks ${from}-${to}`).toBeLessThanOrEqual(0.05);
    }
  });
});
