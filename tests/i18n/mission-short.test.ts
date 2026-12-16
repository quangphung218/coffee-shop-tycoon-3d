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

describe('mission tiles on a phone at a larger text size (UX-613)', () => {
  // Two-line goals plus the reward pushed Quà hằng ngày's Nhận below 360×640 at Lớn:
  // there the tile keeps the goal only (the reward is in its aria-label and its card).
  const FS_MODULE = 'node:fs';

  it('hides the tile reward and shrinks the goal under 480 px at a larger "Cỡ chữ"', async () => {
    const { readFileSync } = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, encoding: 'utf8'): string };
    const src = readFileSync('src/ui/panels/panels.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const block = src.match(/@media \(max-width: 480px\) \{\s*html\[data-text-size\] \.mission-tile \{[^}]*\}\s*html\[data-text-size\] \.mission-goal \{[^}]*\}\s*html\[data-text-size\] \.mission-tile-reward \{([^}]*)\}/);
    expect(block, 'phone + larger text rule for the mission tiles').not.toBeNull();
    expect(block![0]).toMatch(/\.mission-goal \{\s*font-size: var\(--font-size-caption\)/);
    expect(block![1]).toMatch(/display: none/);
  });
});
