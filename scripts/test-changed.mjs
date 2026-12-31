/**
 * `npm run test:changed [-- <base>]`: the tests closest to the files changed
 * since <base> (origin/main), committed or not. For use while coding.
 *
 * It runs a test file that was changed itself, or whose text names a changed
 * file ('sim/week', 'panels.css', 'index.html'). A changed helper in tests/
 * runs every test that imports it, also through another helper; one in
 * tests/setup/ loads before every test, so it runs them all. `vitest --changed` follows
 * every import instead, and almost every test imports the simulation: one
 * change in src/sim runs the whole suite. The long games (`// @long-game`) are
 * left out unless changed. `npm run check` before the commit runs everything.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

/** What a test calls `file`: its last folder and name, no .ts; a file outside src/ by its name. */
export function nameInTests(file) {
  const name = basename(file).replace(/\.(ts|mjs)$/, '');
  if (/\.(css|html|json|js|glb|webmanifest)$/.test(file) || !file.includes('/')) return basename(file);
  return `${basename(dirname(file))}/${name}`;
}

/** The files `file` names by a relative path ('./menuButton', '../setup/page'), from the repo root, no .ts. */
function relativeImports(file, text) {
  return [...text.matchAll(/['"`](\.{1,2}\/[^'"`\n]+)['"`]/g)].map(([, path]) => posix.join(posix.dirname(file), path).replace(/\.ts$/, ''));
}

/** The changed helpers in tests/ and every file of `tests` that reaches one of them, no .ts. */
function helperUsers(changed, tests) {
  const reached = new Set(changed.filter((file) => file.startsWith('tests/') && !file.endsWith('.test.ts')).map((file) => file.replace(/\.ts$/, '')));
  if (!reached.size) return reached;
  const imports = [...tests].map(([file, text]) => [file.replace(/\.ts$/, ''), relativeImports(file, text)]);
  for (let before = -1; before < reached.size; ) {
    before = reached.size;
    for (const [file, paths] of imports) if (paths.some((path) => reached.has(path))) reached.add(file);
  }
  return reached;
}

/**
 * Test files to run for `changed`. `tests` maps each .ts file in tests/, the
 * helpers too, to its text. `skipped` holds the long games that name a changed file.
 */
export function nearTests(changed, tests) {
  const all = changed.some((file) => /^tests\/setup\/.*(?<!\.test)\.ts$/.test(file));
  const users = helperUsers(changed, tests);
  const names = changed.filter((file) => !file.startsWith('tests/') && !file.endsWith('.md')).map(nameInTests);
  // 'sim/week' must not match 'sim/weekly': the name ends at a quote, a dot, a space…
  const named = names.map((name) => new RegExp(`(^|[^\\w-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`));
  const run = [];
  const skipped = [];
  for (const [file, text] of tests) {
    if (!file.endsWith('.test.ts')) continue;
    if (changed.includes(file)) run.push(file);
    else if (all || users.has(file.replace(/\.ts$/, '')) || named.some((pattern) => pattern.test(text))) (text.startsWith('// @long-game') ? skipped : run).push(file);
  }
  return { run, skipped };
}

function main() {
  const base = process.argv[2] ?? 'origin/main';
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).split('\n').filter(Boolean);
  const since = git('merge-base', base, 'HEAD')[0];
  const changed = [...new Set([...git('diff', '--name-only', since), ...git('ls-files', '--others', '--exclude-standard')])];
  const files = readdirSync('tests', { recursive: true }).map((file) => `tests/${file.replaceAll('\\', '/')}`).filter((file) => file.endsWith('.ts') && existsSync(file));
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
