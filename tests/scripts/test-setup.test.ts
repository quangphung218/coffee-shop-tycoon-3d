import { describe, expect, it } from 'vitest';
import { nameInTests, nearTests } from '../../scripts/test-changed.mjs';
import { sharedTestFiles, sharesModules } from '../setup/projects';

/** How `npm test` splits the files (tests/setup) and what `npm run test:changed` picks. */

const { readFileSync, readdirSync } = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as {
  readFileSync(path: string, encoding: 'utf8'): string;
  readdirSync(path: string, options: { recursive: true }): string[];
};
const FILES = readdirSync('tests', { recursive: true })
  .filter((file) => file.endsWith('.test.ts'))
  .map((file) => `tests/${file}`);

describe('files that share modules', () => {
  it('keeps a file apart when it leaves something behind for the next one', () => {
    for (const line of [
      "vi.mock('../../src/sim/week');",
      'vi\n  .useFakeTimers();',
      "vi.spyOn(console, 'log');",
      "setLocale('en');",
      'globalThis.localStorage = storage;',
      "const m = await import('../../src/save/save');",
      "Object.defineProperty(document, 'hidden', {});",
      "process.env.TZ = 'UTC';",
      'HTMLElement.prototype.animate = () => animation;',
    ]) {
      expect(sharesModules(`import { it } from 'vitest';\n${line}\n`), line).toBe(false);
    }
    expect(sharesModules("// @vitest-environment jsdom\nimport { it, vi } from 'vitest';\nconst onBuy = vi.fn();\n")).toBe(true);
    expect(sharesModules("import { step } from '../../src/sim/index';\nit('steps', () => step(state, 1));\n")).toBe(true);
  });

  it('puts every test file in exactly one of the two groups', () => {
    const shared = sharedTestFiles();
    expect(new Set(shared).size).toBe(shared.length);
    expect(shared.every((file) => FILES.includes(file))).toBe(true);
    expect(shared.length).toBeGreaterThan(0);
    expect(shared.length).toBeLessThan(FILES.length);
  });

  it('uses no mock and no import.meta in a long game, which runs as one bundled module', () => {
    const long = FILES.filter((file) => readFileSync(file, 'utf8').startsWith('// @long-game\n'));
    expect(long.length).toBeGreaterThan(0);
    for (const file of long) expect(readFileSync(file, 'utf8'), file).not.toMatch(/vi\.(mock|doMock|hoisted)|import\.meta/);
  });
});

describe('npm run test:changed', () => {
  it('runs every test that imports a changed helper, from its own folder, another one or through a helper', () => {
    const tests = new Map([
      ['tests/ui/menuButton.ts', 'export const press = 1;'],
      ['tests/ui/menuPage.ts', "import { press } from './menuButton';"],
      ['tests/ui/near.test.ts', "import { press } from './menuButton';"],
      ['tests/ui/far.test.ts', "import { open } from './menuPage';"],
      ['tests/save/away.test.ts', "import { press } from '../ui/menuButton.ts';"],
      ['tests/save/menuButton.test.ts', "import { x } from './menuButton';"],
      ['tests/integration/long.test.ts', "// @long-game\nimport { press } from '../ui/menuButton';"],
    ]);
    expect(nearTests(['tests/ui/menuButton.ts'], tests)).toEqual({
      run: ['tests/ui/near.test.ts', 'tests/ui/far.test.ts', 'tests/save/away.test.ts'],
      skipped: ['tests/integration/long.test.ts'],
    });
  });

  it('names a file the way tests do', () => {
    expect(nameInTests('src/sim/week.ts')).toBe('sim/week');
    expect(nameInTests('src/ui/panels/panels.css')).toBe('panels.css');
    expect(nameInTests('index.html')).toBe('index.html');
    expect(nameInTests('scripts/lib/saves.mjs')).toBe('lib/saves');
  });

  it('runs changed tests and tests that name a changed file, and leaves long games out', () => {
    const tests = new Map([
      ['tests/sim/week.test.ts', "import { weekScore } from '../../src/sim/week';"],
      ['tests/sim/weekly.test.ts', "import { x } from '../../src/sim/weekly';"],
      ['tests/ui/other.test.ts', "import { y } from '../../src/ui/hud/hud';"],
      ['tests/integration/long.test.ts', "// @long-game\nimport { weekScore } from '../../src/sim/week';"],
      ['tests/integration/long2.test.ts', '// @long-game\n'],
    ]);
    expect(nearTests(['src/sim/week.ts', 'docs/deploy.md'], tests)).toEqual({ run: ['tests/sim/week.test.ts'], skipped: ['tests/integration/long.test.ts'] });
    expect(nearTests(['tests/integration/long2.test.ts'], tests)).toEqual({ run: ['tests/integration/long2.test.ts'], skipped: [] });
    expect(nearTests([], tests)).toEqual({ run: [], skipped: [] });
    // What loads before every test runs them all; its own test does not.
    expect(nearTests(['tests/setup/locales.ts'], tests).run).toEqual(['tests/sim/week.test.ts', 'tests/sim/weekly.test.ts', 'tests/ui/other.test.ts']);
    expect(nearTests(['tests/setup/page.test.ts'], tests).run).toEqual([]);
  });
});
