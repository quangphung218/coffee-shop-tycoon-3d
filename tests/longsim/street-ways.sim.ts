import { expect, it } from 'vitest';
import { cups, rowsOf, streetSuite } from './street-suite';

streetSuite('the good player against one way every week', [['good', 'normal'], ['soft', 'normal'], ['high', 'normal'], ['hands', 'normal']], (plays) => {
  it('picking by the week gives 3 cups in at least 15 points more of weeks 3-12', () => {
    const good = cups(rowsOf(plays('good'), 3, 12), 3);
    for (const way of ['soft', 'high', 'hands']) expect(good - cups(rowsOf(plays(way), 3, 12), 3), way).toBeGreaterThanOrEqual(0.15);
  });
});
