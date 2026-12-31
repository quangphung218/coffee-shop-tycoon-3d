/**
 * `npm run test:changed [-- <base>]`: the tests closest to the files changed
 * since <base> (origin/main), committed or not. For use while coding.
 *
 * It runs a test file that was changed itself, or whose text names a changed
 * file ('sim/week', 'panels.css', 'index.html'). `vitest --changed` follows
 * every import instead, and almost every test imports the simulation: one
 * change in src/sim runs the whole suite. The long games (`// @long-game`) are
 * left out unless changed. `npm run check` before the commit runs everything.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** What a test calls `file`: its last folder and name, no .ts; a file outside src/ by its name. */
export function nameInTests(file) {
  const name = basename(file).replace(/\.(ts|mjs)$/, '');
  if (/\.(css|html|json|js|glb|webmanifest)$/.test(file) || !file.includes('/')) return basename(file);
  return `${basename(dirname(file))}/${name}`;
}

/**
 * Test files to run for `changed`. `tests` maps each test file to its text.
 * `skipped` holds the long games that name a changed file.
 */
export function nearTests(changed, tests) {
  const names = changed.filter((file) => !file.endsWith('.test.ts') && !file.endsWith('.md')).map(nameInTests);
  // 'sim/week' must not match 'sim/weekly': the name ends at a quote, a dot, a space…
  const named = names.map((name) => new RegExp(`(^|[^\\w-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`));
  const run = [];
  const skipped = [];
  for (const [file, text] of tests) {
    if (changed.includes(file)) run.push(file);
    else if (named.some((pattern) => pattern.test(text))) (text.startsWith('// @long-game') ? skipped : run).push(file);
  }
  return { run, skipped };
}

function main() {
  const base = process.argv[2] ?? 'origin/main';
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).split('\n').filter(Boolean);
  const since = git('merge-base', base, 'HEAD')[0];
  const changed = [...new Set([...git('diff', '--name-only', since), ...git('ls-files', '--others', '--exclude-standard')])];
  const files = readdirSync('tests', { recursive: true }).map((file) => `tests/${file.replaceAll('\\', '/')}`).filter((file) => file.endsWith('.test.ts') && existsSync(file));
  const { run, skipped } = nearTests(changed, new Map(files.sort().map((file) => [file, readFileSync(file, 'utf8')])));
  console.log(`${changed.length} file đã đổi so với ${base}: chạy ${run.length} file test, bỏ qua ${skipped.length} file ván dài. Chạy \`npm run check\` trước khi commit.`);
  for (const file of skipped) console.log(`  bỏ qua: ${file}`);
  if (!run.length) {
    console.log('!! Không test nào nhắc tới file đã đổi: chưa kiểm gì cả.');
    return 0;
  }
  return spawnSync('npx', ['vitest', 'run', ...run], { stdio: 'inherit' }).status ?? 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main());
