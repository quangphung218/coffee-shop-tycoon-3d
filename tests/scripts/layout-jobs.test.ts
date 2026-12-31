// #192: check-layout.mjs runs its parts LAYOUT_JOBS at a time. The tables must
// not depend on which part ends first, and no part may go missing from a green run.
import { describe, expect, it } from 'vitest';
import { jobLimit, partOf, pickJobs, runJobs, type Job, type JobOut, type JobRow } from '../../scripts/lib/jobs.mjs';

const FS_MODULE = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, enc: 'utf8'): string };
const SCRIPT = readFileSync(decodeURIComponent(new URL('../../scripts/check-layout.mjs', import.meta.url).pathname), 'utf8');

const row = (screen: string, pass = true): JobRow => ({ viewport: '390×844', screen, pass, detail: '', fails: pass ? [] : ['x'] });
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Keeps the printed lines. */
const printer = () => {
  const lines: string[] = [];
  const out: JobOut = { log: (l) => void lines.push(l), error: (l) => void lines.push(l) };
  return { lines, out };
};
const quiet = () => printer().out;

/** Four jobs that end in the reverse of their order when run together. */
const uneven = (): Job[] =>
  ['a', 'b:1', 'b:2', 'c'].map((name, i) => ({
    name,
    run: async ({ overflow, shift, out }) => {
      out.log(`${name} start`);
      overflow.push(row(`${name} first`));
      await wait((4 - i) * 10);
      overflow.push(row(`${name} last`));
      if (name === 'a') shift.push(row('a CLS'));
      out.log(`${name} end`);
    },
  }));

describe('runJobs', () => {
  it('returns the same rows in the same order at any limit', async () => {
    const one = await runJobs(uneven(), { limit: 1, print: quiet() });
    expect(one.overflow.map((r) => r.screen)).toEqual(['a first', 'a last', 'b:1 first', 'b:1 last', 'b:2 first', 'b:2 last', 'c first', 'c last']);
    expect(one.shift.map((r) => r.screen)).toEqual(['a CLS']);
    for (const limit of [2, 3, 9]) expect(await runJobs(uneven(), { limit, print: quiet() })).toEqual(one);
  });

  it('runs at most `limit` jobs at the same time, and reaches the limit', async () => {
    for (const limit of [1, 2, 3]) {
      let running = 0;
      let most = 0;
      const jobs: Job[] = Array.from({ length: 7 }, (_, i) => ({
        name: `j${i}`,
        run: async ({ overflow }) => {
          most = Math.max(most, ++running);
          await wait(5);
          running--;
          overflow.push(row(`j${i}`));
        },
      }));
      await runJobs(jobs, { limit, print: quiet() });
      expect(most).toBe(limit);
    }
  });

  it.each([1, 3])('turns a job that throws into a FAIL row with its name and still runs the others (limit %i)', async (limit) => {
    const jobs = uneven();
    jobs[1] = {
      name: 'b:1',
      run: async ({ overflow }) => {
        overflow.push(row('b:1 first'));
        await wait(1);
        throw new Error('save broke\nsecond line');
      },
    };
    const { lines, out } = printer();
    const { overflow } = await runJobs(jobs, { limit, print: out });
    expect(overflow.filter((r) => !r.pass)).toEqual([{ viewport: '—', screen: 'Phần b:1', pass: false, detail: 'dừng giữa chừng', fails: ['save broke'] }]);
    expect(overflow.map((r) => r.screen)).toEqual(['a first', 'a last', 'b:1 first', 'Phần b:1', 'b:2 first', 'b:2 last', 'c first', 'c last']);
    expect(lines.some((l) => l.startsWith('b:1: Error: save broke'))).toBe(true);
  });

  it('turns a job that throws before its first await, or throws no Error, into a FAIL row too', async () => {
    const jobs: Job[] = [
      { name: 'sync', run: () => { throw new Error('at once'); } },
      { name: 'odd', run: () => Promise.reject(undefined) },
    ];
    const { overflow } = await runJobs(jobs, { limit: 2, print: quiet() });
    expect(overflow.map((r) => [r.screen, r.pass, r.fails[0]])).toEqual([['Phần sync', false, 'at once'], ['Phần odd', false, 'undefined']]);
  });

  it('fails a job that ends without a check', async () => {
    const { overflow } = await runJobs([{ name: 'empty', run: async () => {} }], { print: quiet() });
    expect(overflow).toHaveLength(1);
    expect(overflow[0]).toMatchObject({ screen: 'Phần empty', pass: false });
  });

  it('prints the lines of a job as one block when jobs run together, and at once when they do not', async () => {
    const together = printer();
    await runJobs(uneven(), { limit: 4, print: together.out });
    const names = together.lines.map((l) => l.split(/ |: /)[0]!);
    // Each name takes one unbroken stretch of lines.
    expect(names.filter((n, i) => n !== names[i - 1])).toHaveLength(4);

    const alone = printer();
    let seen = 0;
    await runJobs([{ name: 'a', run: async ({ overflow, out }) => { out.log('now'); seen = alone.lines.length; overflow.push(row('a')); } }], { limit: 1, print: alone.out });
    expect(seen).toBe(1);
  });

  it('hands `ctx` to every job', async () => {
    const got: string[] = [];
    const job = (name: string): Job<{ browser: string }> => ({ name, run: async ({ browser, overflow }) => { got.push(browser); overflow.push(row(name)); } });
    await runJobs([job('a'), job('b')], { limit: 2, ctx: { browser: 'chrome' }, print: quiet() });
    expect(got).toEqual(['chrome', 'chrome']);
  });
});

describe('LAYOUT_JOBS and LAYOUT_ONLY', () => {
  it('runs one part at a time unless LAYOUT_JOBS says more', () => {
    expect(jobLimit(undefined)).toBe(1);
    expect(jobLimit('')).toBe(1);
    expect(jobLimit('3')).toBe(3);
  });

  it.each(['0', '-1', '2.5', 'three', ' 3', '1e3'])('refuses LAYOUT_JOBS=%s', (value) => {
    expect(() => jobLimit(value)).toThrow('LAYOUT_JOBS');
  });

  it('takes every job of a part, in list order, and refuses a part that does not exist', () => {
    const jobs = uneven();
    expect(pickJobs(jobs, undefined)).toEqual(jobs);
    expect(pickJobs(jobs, ['c', 'b']).map((j) => j.name)).toEqual(['b:1', 'b:2', 'c']);
    expect(() => pickJobs(jobs, ['a', 'd'])).toThrow('no part "d"');
  });
});

describe('check-layout.mjs', () => {
  it('runs the picked parts with the LAYOUT_JOBS limit', () => {
    expect(SCRIPT).toMatch(/const LIMIT = jobLimit\(process\.env\.LAYOUT_JOBS \?\? \(CHANGED_FILES \? '3' : undefined\)\);/);
    expect(SCRIPT).toMatch(/const jobs = pickJobs\(JOBS, ONLY\);/);
    expect(SCRIPT).toMatch(/runJobs\(jobs, \{ limit: LIMIT,/);
  });

  const jobs = SCRIPT.slice(SCRIPT.indexOf('\nconst JOBS = ['), SCRIPT.indexOf('\nasync function main('));

  it('has a job for each part its header names', () => {
    const names = [...jobs.matchAll(/^ {2}job\('([^']+)'/gm)].map((m) => m[1]!);
    const documented = /^\/\/ LAYOUT_ONLY \(([a-z0-9, ]+), comma-separated\)/m.exec(SCRIPT)![1]!.split(', ');
    expect(new Set(names).size).toBe(names.length);
    expect([...new Set(names.map(partOf))].sort()).toEqual([...documented].sort());
  });

  // A row list or a console shared between jobs would mix the parts up again.
  it('gives each job its own rows and prints only through `out`', () => {
    expect(jobs).not.toMatch(/\bconsole\./);
    const blocks = jobs.split(/^ {2}job\(/m).slice(1);
    for (const b of blocks) {
      const args = /async \(\{ ([^}]+) \}\)/.exec(b)![1]!.split(', ');
      expect(args).toContain('overflow');
      expect(args.includes('shift')).toBe(/\bshift\b/.test(b.slice(b.indexOf('=>'))));
    }
    expect(SCRIPT).not.toMatch(/const (overflow|shift) = \[\]/);
  });
});
