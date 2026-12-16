import { describe, expect, it } from 'vitest';
import { enPanelsTasks } from '../../src/i18n/en/panels/tasks';
import { viPanelsTasks } from '../../src/i18n/vi/panels/tasks';

// The tile of a today's mission shows only its `.short` goal (UX-604): it must read as a whole
// sentence ("Bán 10 phần ăn", "No stock-outs"), not a sign or a number first ("≥ 10 food", "0 run out").
const shorts = (cat: Record<string, string>): [string, string][] => Object.entries(cat).filter(([k]) => /^panels\.tasks\.mission\.[a-z_]+\.short$/.test(k));

describe('mission tile goals in words (UX-604)', () => {
  it.each([
    ['vi', viPanelsTasks as Record<string, string>],
    ['en', enPanelsTasks as Record<string, string>],
  ])('%s: every goal starts with a word, not a sign or a number', (_, cat) => {
    const list = shorts(cat);
    expect(list).toHaveLength(6);
    for (const [key, text] of list) expect(text, key).toMatch(/^\p{Lu}\p{Ll}/u);
  });

  it('names food cost as such, not as "Vốn" or "Cost"', () => {
    expect(viPanelsTasks['panels.tasks.mission.food_cost.short']).toMatch(/^Giá vốn /);
    expect(enPanelsTasks['panels.tasks.mission.food_cost.short']).toMatch(/^Food cost /);
  });
});
