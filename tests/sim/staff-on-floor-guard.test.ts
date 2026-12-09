import { describe, expect, it } from 'vitest';

// node:fs through a dynamically named import: the project has no Node types (as in save-writes.test.ts).
const FS_MODULE = 'node:fs';
interface Dirent {
  name: string;
  isDirectory(): boolean;
}
const { readFileSync, readdirSync } = (await import(/* @vite-ignore */ FS_MODULE)) as {
  readFileSync(path: string, encoding: 'utf8'): string;
  readdirSync(path: string, options: { withFileTypes: true }): Dirent[];
};

/**
 * #153 review 🔴1: the festival stall worker (#133) is out of the shop all day.
 * Code that asks "does the shop have someone in role X" reads staffOnFloor,
 * not state.staff. Each exception says why it reads the whole team.
 */
const EXCEPTIONS: Record<string, string> = {
  // End-of-day suggestions are for tomorrow: the stall worker is back then.
  'src/sim/report.ts': 'hasRole',
  // Advice on the day's waits names a role to hire: the stall worker is still on the team.
  'src/sim/insights.ts': 'hasBarista',
};

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = `${dir}/${e.name}`;
    if (e.isDirectory()) return sources(path);
    return e.name.endsWith('.ts') ? [path] : [];
  });
}

describe('staffOnFloor guard', () => {
  it('reads roles in the shop through staffOnFloor in src/sim, except the listed places', () => {
    const offenders: string[] = [];
    for (const file of sources('src/sim')) {
      const lines = readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, i) => {
        // A chain may break after `state.staff` (marketing.ts): read the next line too.
        if (!line.includes('state.staff')) return;
        if (!/state\.staff\s*\.(some|filter|find|every)\(.*\.role\b/.test(`${line} ${(lines[i + 1] ?? '').trim()}`)) return;
        if (EXCEPTIONS[file] && lines.slice(Math.max(0, i - 3), i + 1).some((l) => l.includes(EXCEPTIONS[file]!))) return;
        offenders.push(`${file}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it('still finds the listed exceptions (the list stays current)', () => {
    for (const [file, name] of Object.entries(EXCEPTIONS)) {
      const text = readFileSync(file, 'utf8');
      expect(text, file).toContain(name);
      expect(text, file).toMatch(/state\.staff\s*\.(some|filter|find|every)\(.*\.role\b/);
    }
  });
});
