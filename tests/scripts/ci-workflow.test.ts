import { describe, expect, it } from 'vitest';

// #91: every PR and push to main runs the same gate CLAUDE.md requires
// (`npm run check`), with a read-only token, and dependency advisories are
// watched. Text checks: the repo has no YAML parser and needs none for this.

const FS_MODULE = 'node:fs';
const fs = (await import(/* @vite-ignore */ FS_MODULE)) as {
  readFileSync(path: string, encoding: 'utf8'): string;
  existsSync(path: string): boolean;
};

const read = (path: string): string => {
  expect(fs.existsSync(path), `${path} missing`).toBe(true);
  return fs.readFileSync(path, 'utf8');
};
/** The YAML without comments, so a commented-out line does not count. */
const code = (yaml: string): string => yaml.replace(/(^|\s)#.*$/gm, '$1');

describe('CI workflow (.github/workflows/check.yml)', () => {
  it('runs on pull requests and on pushes to main, never pull_request_target', () => {
    const wf = code(read('.github/workflows/check.yml'));
    expect(wf).toMatch(/^on:\n {2}pull_request:\n {2}push:\n {4}branches: \[main\]$/m);
    expect(wf).not.toMatch(/pull_request_target|workflow_run/);
  });

  it('installs from the lockfile and runs npm run check, the documented gate', () => {
    const wf = code(read('.github/workflows/check.yml'));
    const runs = [...wf.matchAll(/- run: (.+)$/gm)].map((m) => m[1]!.trim());
    expect(runs).toEqual(['npm ci', 'npm run check']);
    const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
    expect(pkg.scripts.check).toBe('tsc --noEmit && vitest run && vite build && node scripts/check-dist.mjs');
  });

  it('has a read-only token, no secrets, and actions pinned to a commit', () => {
    const wf = code(read('.github/workflows/check.yml'));
    expect(wf).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(wf).not.toMatch(/write|secrets\./);
    const uses = [...wf.matchAll(/uses: (\S+)/g)].map((m) => m[1]!);
    expect(uses.length).toBeGreaterThan(0);
    for (const u of uses) expect(u, u).toMatch(/^[\w-]+\/[\w-]+@[0-9a-f]{40}$/);
    expect(wf).toMatch(/persist-credentials: false/);
  });

  it('uses a Node version Vite 7 supports (20.19+ or 22.12+)', () => {
    const node = Number(/node-version: (\d+)/.exec(code(read('.github/workflows/check.yml')))?.[1]);
    expect(node).toBeGreaterThanOrEqual(22);
  });
});

describe('dependency advisories', () => {
  it('Dependabot watches npm', () => {
    const cfg = code(read('.github/dependabot.yml'));
    expect(cfg).toMatch(/^version: 2$/m);
    expect(cfg).toMatch(/- package-ecosystem: npm\n {4}directory: \/\n {4}schedule:\n {6}interval: weekly/);
  });

  it('the lockfile has no version named in the advisories of #91', () => {
    const lock = JSON.parse(read('package-lock.json')) as { packages: Record<string, { version: string }> };
    const ver = (name: string) => lock.packages[`node_modules/${name}`]?.version.split('.').map(Number) ?? [];
    const atLeast = (v: number[], min: number[]) => v[0]! > min[0]! || (v[0] === min[0] && (v[1]! > min[1]! || (v[1] === min[1] && v[2]! >= min[2]!)));
    // ws 8.0.0–8.22.2: GHSA-37g9-w4hg-h9qr. @vitest/mocker ≤ 4.1.11: GHSA-qxg6-89mg-rqv8, GHSA-xp26-3454-mjgp.
    expect(atLeast(ver('ws'), [8, 22, 3]), `ws ${ver('ws').join('.')}`).toBe(true);
    expect(atLeast(ver('@vitest/mocker'), [4, 1, 12]), `@vitest/mocker ${ver('@vitest/mocker').join('.')}`).toBe(true);
  });
});
