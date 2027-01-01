/**
 * Mutation check: which tests notice a small wrong change in the code.
 *
 *   node scripts/mutate.mjs --files src/sim/week.ts --tests tests/sim/week-goal.test.ts,tests/sim/economy.test.ts
 *     [--max 60] [--minutes 10] [--only out.json:survived] [--part 1/3]
 *     [--out out.json]
 *
 * Makes one change at a time (an operator, a number, a condition, a dropped
 * call), runs the tests, writes down which failed and puts the file back.
 * --max takes that many changes, spread evenly over the files; --minutes stops
 * the run. --only runs again the changes of an earlier report with that status.
 * --part 1/3 takes every third change: run each part in a checkout of its own.
 * Local tool, two workers at most, never part of `npm run check`.
 */
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import ts from 'typescript-5';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
};
const list = (text) => (text ?? '').split(',').filter(Boolean);
const files = list(arg('files'));
const tests = list(arg('tests'));
const max = Number(arg('max', 60));
const minutes = Number(arg('minutes', 10));
const out = arg('out', join(tmpdir(), 'mutants.json'));
const only = arg('only');
const [part, parts] = arg('part', '1/1').split('/').map(Number);
/** One run past this is a loop that never ends: the change was noticed. */
const RUN_LIMIT_MS = 120_000;

if (!(part >= 1 && part <= parts)) {
  console.error('--part cần dạng 1/3: phần thứ mấy trên tổng số phần.');
  process.exit(2);
}
if (!files.length || !tests.length) {
  console.error('Thiếu --files hoặc --tests. Xem đầu file scripts/mutate.mjs.');
  process.exit(2);
}
if (execFileSync('git', ['status', '--porcelain', '--', ...files], { encoding: 'utf8' }).trim()) {
  console.error('File cần đổi đang có sửa đổi chưa commit. Commit trước rồi chạy lại.');
  process.exit(2);
}

const K = ts.SyntaxKind;
const SWAP = new Map([
  [K.LessThanToken, '<='], [K.LessThanEqualsToken, '<'], [K.GreaterThanToken, '>='], [K.GreaterThanEqualsToken, '>'],
  [K.EqualsEqualsEqualsToken, '!=='], [K.ExclamationEqualsEqualsToken, '==='],
  [K.PlusToken, '-'], [K.MinusToken, '+'], [K.AsteriskToken, '/'], [K.SlashToken, '*'],
  [K.AmpersandAmpersandToken, '||'], [K.BarBarToken, '&&'],
  [K.PlusEqualsToken, '-='], [K.MinusEqualsToken, '+='],
]);

/** Every change of one file: [start, end, new text, what it does]. */
function changesOf(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.ES2022, true);
  const found = [];
  const add = (node, text, what) => found.push({ start: node.getStart(tree), end: node.getEnd(), text, what });
  const isText = (node) => ts.isStringLiteralLike(node) || ts.isTemplateExpression(node) || (ts.isBinaryExpression(node) && (isText(node.left) || isText(node.right)));
  const visit = (node) => {
    if (ts.isTypeNode(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isImportDeclaration(node)) return;
    if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken;
      const to = SWAP.get(op.kind);
      // Text joined with + has no opposite.
      if (to && !(op.kind === K.PlusToken && isText(node))) add(op, to, `${op.getText(tree)} -> ${to}`);
    }
    if (ts.isIfStatement(node) || ts.isConditionalExpression(node)) {
      const test = ts.isIfStatement(node) ? node.expression : node.condition;
      add(test, 'false', `condition ${test.getText(tree).slice(0, 50)} -> false`);
    }
    if (ts.isNumericLiteral(node)) add(node, `(${node.text} + 1)`, `${node.text} -> ${node.text} + 1`);
    if (node.kind === K.TrueKeyword) add(node, 'false', 'true -> false');
    if (node.kind === K.FalseKeyword) add(node, 'true', 'false -> true');
    if (ts.isExpressionStatement(node)) add(node, ';', `drop ${node.getText(tree).replace(/\s+/g, ' ').slice(0, 60)}`);
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found.map((c) => ({ file, line: tree.getLineAndCharacterOfPosition(c.start).line + 1, ...c }));
}

const folder = mkdtempSync(join(tmpdir(), 'mutate-'));
const report = join(folder, 'run.json');
let child = null;

function runTests() {
  rmSync(report, { force: true });
  return new Promise((done) => {
    child = spawn('npx', ['vitest', 'run', ...tests, '--reporter=json', `--outputFile=${report}`], {
      stdio: 'ignore',
      detached: true,
      env: { ...process.env, VITEST_MAX_WORKERS: String(Math.min(2, Number(process.env.VITEST_MAX_WORKERS) || 2)) },
    });
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      process.kill(-child.pid, 'SIGKILL');
    }, RUN_LIMIT_MS);
    child.on('close', () => {
      clearTimeout(timer);
      child = null;
      if (late) return done({ late, failed: ['(hết giờ)'], ran: 0 });
      const { testResults } = JSON.parse(readFileSync(report, 'utf8'));
      const failed = [];
      let ran = 0;
      for (const f of testResults) {
        const name = relative(process.cwd(), f.name);
        const bad = f.assertionResults.filter((t) => t.status === 'failed');
        ran += f.assertionResults.length;
        for (const t of bad) failed.push(`${name} > ${t.fullName}`);
        if (f.status === 'failed' && !bad.length) failed.push(`${name} (không nạp được)`);
      }
      done({ late, failed, ran });
    });
  });
}

const sources = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
const restore = () => {
  for (const [file, source] of sources) writeFileSync(file, source);
  rmSync(folder, { recursive: true, force: true });
};
process.on('exit', restore);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    if (child) process.kill(-child.pid, 'SIGKILL');
    process.exit(130);
  });
}

const key = (c) => `${c.file}:${c.start}:${c.what}`;
let changes = files.flatMap((file) => changesOf(file, sources.get(file)));
const all = changes.length;
if (only) {
  const [path, status] = only.split(':');
  const wanted = new Set(JSON.parse(readFileSync(path, 'utf8')).mutants.filter((m) => m.status === status).map(key));
  changes = changes.filter((c) => wanted.has(key(c)));
} else if (changes.length > max) {
  changes = Array.from({ length: max }, (_, i) => changes[Math.floor((i * all) / max)]);
}
changes = changes.filter((_, i) => i % parts === part - 1);

const started = Date.now();
const clean = await runTests();
if (clean.failed.length || !clean.ran) {
  console.error(clean.ran ? `Test đỏ khi chưa đổi gì: ${clean.failed.slice(0, 5).join(', ')}` : 'Không có test nào chạy. Xem lại đường dẫn --tests.');
  process.exit(1);
}
console.log(`${changes.length} trong ${all} thay đổi, ${clean.ran} test, mỗi lượt khoảng ${Math.round((Date.now() - started) / 1000)} giây`);
const mutants = [];
for (const c of changes) {
  if (Date.now() - started > minutes * 60_000) {
    console.log(`Hết ${minutes} phút, còn ${changes.length - mutants.length} thay đổi chưa chạy.`);
    break;
  }
  const source = sources.get(c.file);
  writeFileSync(c.file, source.slice(0, c.start) + c.text + source.slice(c.end));
  const { failed } = await runTests();
  writeFileSync(c.file, source);
  const status = failed.length ? 'killed' : 'survived';
  mutants.push({ ...c, status, killedBy: failed });
  console.log(`${status === 'killed' ? 'bắt  ' : 'SÓT  '} ${c.file}:${c.line} ${c.what} (${failed.length})`);
  writeFileSync(out, JSON.stringify({ tests, mutants }, null, 1));
}
const killed = mutants.filter((m) => m.status === 'killed').length;
console.log(`Bắt được ${killed}/${mutants.length}. Chi tiết: ${out}`);
