import { describe, expect, it } from 'vitest';
import { nextVersion, parseCommit } from '../../scripts/release.mjs';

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

  /** One job of the workflow, from its name to the next job. */
  const jobOf = (name: string): string => new RegExp(`^ {2}${name}:\\n(?:(?: {4}.*)?\\n)+`, 'm').exec(`${code(read('.github/workflows/check.yml'))}\n`)?.[0] ?? '';
  const runsOf = (name: string): string[] => [...jobOf(name).matchAll(/run: (.+)$/gm)].map((m) => m[1]!.trim());

  it('installs from the lockfile and runs every step of npm run check, the documented gate', () => {
    const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
    expect(pkg.scripts.check).toBe('tsc --noEmit && vitest run && vite build && node scripts/check-dist.mjs');
    expect(runsOf('build')).toEqual(['npm ci', 'npx tsc --noEmit', 'npx vite build', 'node scripts/check-dist.mjs']);
    expect(runsOf('test')).toEqual(['npm ci', 'npx vitest run --shard=${{ matrix.part }}/4']);
    // Each part once, and as many parts as the command divides by: no test is left out.
    expect(jobOf('test')).toMatch(/^ {8}part: \[1, 2, 3, 4\]$/m);
    expect(jobOf('build') + jobOf('test')).not.toMatch(/continue-on-error|\bif:|exclude:/);
  });

  it('is red as `check`, the name main requires, unless the build and every test part passed', () => {
    const check = jobOf('check');
    expect(check).toMatch(/^ {4}if: always\(\)\n {4}needs: \[build, test\]$/m);
    expect(check).toMatch(/^ {6}- if: needs\.build\.result != 'success' \|\| needs\.test\.result != 'success'\n {8}run: exit 1$/m);
    expect(check).not.toMatch(/continue-on-error/);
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

  // #184: text size Lớn broke 6 layout checks on phones and no CI run saw it.
  // #196 and #204 broke in English only; #175: a red layout run blocks the merge; #192: several parts at a time.
  it('runs the layout suite in vi and en, at Nhỏ and at Lớn, and a failure is not ignored', () => {
    const wf = code(read('.github/workflows/check.yml'));
    const layout = wf.slice(wf.indexOf('\n  layout:'));
    expect(layout).toMatch(/^ {4}strategy:\n {6}fail-fast: false\n {6}matrix:\n {8}locale: \[vi, en\]\n {8}text-size: \[small, large\]$/m);
    expect(layout).toMatch(/^ {8}run: node scripts\/check-layout\.mjs\n {8}env:\n(?: {10}.+\n)* {10}LAYOUT_TEXT_SIZE: \$\{\{ matrix\.text-size \}\}$/m);
    expect(layout).toMatch(/^ {10}LAYOUT_LOCALE: \$\{\{ matrix\.locale \}\}$/m);
    expect(layout).toMatch(/^ {10}LAYOUT_JOBS: '6'$/m);
    expect(layout).not.toMatch(/continue-on-error/);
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

  // #113: Dependabot titles its commits `<prefix>(deps): …` for runtime
  // packages and `<prefix-development>(deps-dev): …` for dev ones (with
  // `include: scope`); scripts/release.mjs reads those types. A runtime bump
  // changes what players download, so it must cut a patch; a dev bump not.
  it('titles runtime bumps as a patch for release.mjs and dev bumps as no release', () => {
    const npm = /- package-ecosystem: npm\n([\s\S]*?)(?=\n {2}- package-ecosystem:|$)/.exec(code(read('.github/dependabot.yml')))?.[1] ?? '';
    const option = (key: string): string | undefined => new RegExp(`^ {6}${key}: (\\S+)$`, 'm').exec(npm)?.[1];
    expect(npm).toMatch(/^ {4}commit-message:$/m);
    expect(option('include')).toBe('scope');
    const prefix = option('prefix');
    const devPrefix = option('prefix-development') ?? prefix;
    const runtime = parseCommit(`${prefix}(deps): bump three from 0.180.0 to 0.181.0`);
    const dev = parseCommit(`${devPrefix}(deps-dev): bump the dev-dependencies group with 3 updates`);
    expect(nextVersion('0.46.0', [runtime])).toBe('0.46.1');
    expect(nextVersion('0.46.0', [dev])).toBe('0.46.0');
  });

  it('the lockfile has no version named in the advisories of #91', () => {
    const lock = JSON.parse(read('package-lock.json')) as { packages: Record<string, { version: string }> };
    const ver = (name: string) => lock.packages[`node_modules/${name}`]?.version.split('.').map(Number) ?? [];
    const atLeast = (v: number[], min: number[]) => v[0]! > min[0]! || (v[0] === min[0] && (v[1]! > min[1]! || (v[1] === min[1] && v[2]! >= min[2]!)));
    // ws 8.0.0–8.22.2: GHSA-37g9-w4hg-h9qr. @vitest/mocker ≤ 4.1.11: GHSA-qxg6-89mg-rqv8, GHSA-xp26-3454-mjgp.
    // jsdom 31 dropped ws: no copy in the lockfile is also safe.
    expect(ver('ws').length === 0 || atLeast(ver('ws'), [8, 22, 3]), `ws ${ver('ws').join('.')}`).toBe(true);
    expect(atLeast(ver('@vitest/mocker'), [4, 1, 12]), `@vitest/mocker ${ver('@vitest/mocker').join('.')}`).toBe(true);
  });
});
